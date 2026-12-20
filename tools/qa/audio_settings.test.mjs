// node --test tools/qa/audio_settings.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Boot through audio construction without creating a WebGL context or loading the map.
globalThis.window = {};
const hooks = registerHooks({ load(url, ctx, next) {
  const stub = source => ({ format: 'module', source, shortCircuit: true });
  if (url.endsWith('.css')) return stub('');
  if (url.endsWith('/render/Renderer.js')) return stub(
    "export * from './Renderer.js?real'; export class Renderer { renderer = { shadowMap: {}, capabilities: { getMaxAnisotropy: () => 1 } }; }");
  if (url.endsWith('/render/Perf.js')) return stub('export class Perf { mark() {} }');
  if (url.endsWith('/render/ShadowCache.js')) return stub('export class StaticShadowCache {}');
  return next(url, ctx);
} });
const { Game } = await import('../../src/game/Game.js');
const { Physics } = await import('../../src/core/Physics.js');
const { loadSettings, DEFAULT_SETTINGS } = await import('../../src/ui/Menu.js');
hooks.deregister();

// Record the signal path without producing sound.
class AudioNode {
  constructor(...params) {
    for (const key of params) this[key] = {
      setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    };
  }
  connect(target) { this.output = target; return target; }
  start() {}
  stop() {}
}
class AudioContext {
  state = 'running';
  sampleRate = 100;
  currentTime = 0;
  destination = new AudioNode();
  createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
  createGain() { return new AudioNode('gain'); }
  createBiquadFilter() { return new AudioNode('frequency', 'Q'); }
  createDynamicsCompressor() { return new AudioNode('threshold', 'knee', 'ratio', 'attack', 'release'); }
  createConvolver() { return new AudioNode(); }
  createBufferSource() { return this.wind = new AudioNode(); }
  createOscillator() { return this.lastOscillator = new AudioNode('frequency'); }
}

test('saved volume applies from the first interaction and master mute covers every bus', async t => {
  window.AudioContext = AudioContext;
  globalThis.document = new EventTarget();
  globalThis.addEventListener = () => {};
  const stop = new Error('stop before loading physics');
  t.mock.method(Physics, 'create', async () => { throw stop; });
  for (const [volume, expected] of [[0, 0], [0.13, 0.13], [1, 1], [-1, 0], [2, 1], ['bad', DEFAULT_SETTINGS.volume]]) {
    globalThis.localStorage = { getItem: () => JSON.stringify({ volume }) };
    const game = new Game(new EventTarget(), loadSettings());
    await assert.rejects(game.init(), error => error === stop);
    const audio = game.audio;
    audio.init();
    assert.equal(audio.master.gain.value, expected);
    audio.concussion(1);
    audio.setVolume(0);
    assert.equal(audio.master.gain.value, 0);
    const ring = audio.ctx.lastOscillator;
    for (const source of [audio.sfx, audio.reverb, audio.ctx.wind, ring]) {
      const path = new Set();
      for (let node = source; node && !path.has(node); node = node.output) path.add(node);
      assert(path.has(audio.ctx.destination) && path.has(audio.master));
      assert.equal(path.has(audio.muffleLP), source !== ring);
    }
    audio.setVolume(0.45);
    assert.equal(audio.master.gain.value, 0.45);
  }
});

test('one partial sound can finish after boot and context activation without replaying the bank', async t => {
  const { Assets } = await import('../../src/core/Assets.js');
  const { Materials } = await import('../../src/world/Materials.js');
  const { Level } = await import('../../src/world/Level.js');
  const { GunModels } = await import('../../src/game/weapons/GunModels.js');
  for (const [owner, key] of [[Physics, 'create'], [Assets.prototype, 'hdri'], [Assets.prototype, 'model'],
    [Materials.prototype, 'load'], [Level.prototype, 'loadProps'], [GunModels.prototype, 'load']]) {
    t.mock.method(owner, key, async () => {});
  }
  globalThis.document = new EventTarget();
  globalThis.addEventListener = () => {};
  const response = Promise.withResolvers(), decoded = Promise.withResolvers();
  let requests = 0, decoders = 0;
  t.mock.method(globalThis, 'fetch', async url => {
    // Lighting and model data preload alongside the audio bank, with
    // or without a cache key. Neither counts as a sample request.
    if (/\.bin(?:[?#]|$)/.test(url)) return { ok: false };
    requests++;
    return { ok: true, arrayBuffer: async () => url.endsWith('/click_001.ogg') ? response.promise : url };
  });
  globalThis.OfflineAudioContext = class {
    constructor(channels, length, rate) { decoders++; this.rate = rate; }
    async decodeAudioData(url) { return url; }
  };
  t.after(() => { delete globalThis.OfflineAudioContext; });
  window.AudioContext = class extends AudioContext {
    async decodeAudioData(data) { decoded.resolve(data); return data; }
  };
  const game = new Game(new EventTarget(), DEFAULT_SETTINGS);
  const stop = new Error('stop before building level');
  await assert.rejects(game.init((_, label) => {
    if (label === 'Building level') throw stop;
  }), error => error === stop);
  const count = () => [...game.audio.buffers.values()].reduce((n, list) => n + list.length, 0);
  await new Promise(setImmediate);
  assert(!game.audio.has('ui_click'));
  assert.equal(count(), requests - 1);
  assert.equal(decoders, 1);
  assert.equal(game.audio._decoder.rate, 44100);
  assert.ok(game.audio.has('m4a1_near'));
  assert.ok(![...game.audio.buffers.keys()].some(key => /_(world|far)$/.test(key)));
  const before = requests;
  game.audio.init();
  assert.ok(!game.audio._decoder);
  response.resolve('late click');
  assert.equal(await decoded.promise, 'late click');
  await new Promise(setImmediate);
  assert.deepEqual(game.audio.buffers.get('ui_click'), ['late click']);
  assert.equal(count(), requests);
  assert.equal(requests, before);
});

test('a late decoder failure is handled once without retrying the sample', async t => {
  const { Audio } = await import('../../src/core/Audio.js');
  const audio = new Audio(0);
  const failure = Promise.withResolvers();
  audio.ctx = { decodeAudioData: () => failure.promise };
  const requests = t.mock.method(globalThis, 'fetch', async () => new Response('broken'));
  const warnings = t.mock.method(console, 'warn', () => {});
  const pending = audio.load('ui_click', 'sample.ogg');
  await new Promise(setImmediate);
  failure.reject(new Error('decode failed'));
  await pending;
  assert(!audio.has('ui_click'));
  assert.equal(requests.mock.callCount(), 1);
  assert.equal(warnings.mock.callCount(), 1);
});

test('positioned sounds keep their timing without a fixed two-second delay budget', async () => {
  const { Audio } = await import('../../src/core/Audio.js');
  const audio = new Audio(), delays = [];
  audio.ctx = new AudioContext();
  audio.ctx.createPanner = () => new AudioNode('positionX', 'positionY', 'positionZ');
  audio.ctx.createDelay = max => {
    const delay = Object.assign(new AudioNode('delayTime'), { max });
    delays.push(delay);
    return delay;
  };
  for (const distance of [1, 7, 25, 100, 1000]) {
    audio._out({ x: distance, y: 0, z: 0, distanceTo: () => distance });
  }
  assert.equal(delays.length, 4);
  for (const [i, distance] of [7, 25, 100, 1000].entries()) {
    const expected = Math.min(distance / 343, 1.9);
    assert.equal(delays[i].delayTime.value, expected);
    assert.ok(delays[i].max >= expected && delays[i].max <= expected + 0.02);
  }
});
