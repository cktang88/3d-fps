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
    "export * from './Renderer.js?real'; export class Renderer { renderer = { shadowMap: {} }; }");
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
