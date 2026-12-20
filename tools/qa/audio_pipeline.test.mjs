// node --test tools/qa/audio_pipeline.test.mjs
// The sound pipeline under load: the voice budget, node cleanup, non-finite
// input, context interruptions and the load-time bake. The graph is a test
// double that behaves like the browser where it matters: AudioParams throw on
// non-finite values, nodes record their connections, a buffer source with an
// offset plays only to the end of its buffer.
import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { Audio, BLAST, THUMP, TIER, VOICE_LIMITS, VOICING } from '../../src/core/Audio.js';
import { brownNoise, impactVariants, spaceIR, thump, THUMP_BANK } from '../../src/core/AudioBake.js';
import { computeStats, PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { reloadCues, stepCues } from '../../src/game/weapons/ReloadCues.js';

let seed = 7;
Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

class Param {
  constructor(name) { this.name = name; this._v = 1; this.events = []; }
  get value() { return this._v; }
  set value(v) { this._check(v); this._v = v; }
  _check(...values) {
    // Like WebIDL `float`: a non-finite value is a TypeError.
    for (const v of values) if (!Number.isFinite(v)) throw new TypeError(`${this.name}: The provided float value is non-finite.`);
  }
  setValueAtTime(v, t) { this._check(v, t); this.events.push(['set', v, t]); this._v = v; return this; }
  setTargetAtTime(v, t, c) { this._check(v, t, c); this.events.push(['target', v, t]); this._v = v; return this; }
  linearRampToValueAtTime(v, t) { this._check(v, t); this.events.push(['linear', v, t]); return this; }
  exponentialRampToValueAtTime(v, t) {
    this._check(v, t);
    if (v === 0) throw new RangeError('exponential ramp to 0');
    this.events.push(['exp', v, t]); return this;
  }
  cancelScheduledValues(t) { this.events.push(['cancel', 0, t]); return this; }
  cancelAndHoldAtTime(t) { this.events.push(['hold', 0, t]); return this; }
}

const take = (duration = .3) => ({ duration, length: Math.round(duration * 48000), numberOfChannels: 1 });

function graph({ sampleRate = 4000 } = {}) {
  const nodes = [];
  const counts = { buffer: 0, decode: 0 };
  class Node extends EventTarget {
    constructor(type, ...params) {
      super();
      this.type = type;
      this.outputs = new Set();
      for (const p of params) this[p] = new Param(`${type}.${p}`);
      nodes.push(this);
    }
    connect(target) { this.outputs.add(target); return target; }
    disconnect() { this.outputs.clear(); }
  }
  class Source extends Node {
    start(...args) { this.startArgs = args; this.started = true; }
    stop(when = 0) { if (!this.started) throw new Error('InvalidStateError'); this.stopAt = when; }
  }
  const listener = {};
  for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) listener[k] = new Param(k);
  const ctx = {
    state: 'running', currentTime: 0, sampleRate, listener,
    destination: new Node('destination'),
    resumes: 0,
    resume() { this.resumes++; this.state = 'running'; this.onstatechange?.(); return Promise.resolve(); },
    createGain: () => new Node('gain', 'gain'),
    createBiquadFilter: () => new Node('biquad', 'frequency', 'Q', 'gain'),
    createDynamicsCompressor: () => new Node('comp', 'threshold', 'knee', 'ratio', 'attack', 'release'),
    createWaveShaper: () => new Node('shaper'),
    createConvolver: () => new Node('convolver'),
    createDelay: () => new Node('delay', 'delayTime'),
    createStereoPanner: () => new Node('stereo', 'pan'),
    createPanner: () => new Node('panner', 'positionX', 'positionY', 'positionZ'),
    createBufferSource: () => new Source('source', 'playbackRate'),
    createOscillator: () => new Source('osc', 'frequency'),
    createBuffer(channels, length, rate) {
      counts.buffer++;
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { length, numberOfChannels: channels, sampleRate: rate, duration: length / rate, getChannelData: i => data[i], copyToChannel(d, i) { data[i].set(d); } };
    },
    decodeAudioData() { counts.decode++; return Promise.resolve(take(1)); },
  };
  return { ctx, nodes, counts };
}

// A running engine on the test graph, its bake finished and its banks filled.
async function engine(opts) {
  const g = graph(opts);
  const saved = globalThis.window;
  globalThis.window = { AudioContext: function () { return g.ctx; } };
  const audio = new Audio(.8);
  audio.init();
  globalThis.window = saved;
  audio.lineOfSight = () => true;
  audio.urls = [];
  audio.load = (name, url) => { audio.urls.push(url); return Promise.resolve(); };
  for (const [name, duration] of [['ak74_near', 1.5], ['ak74_world', .84], ['ak74_far', 2.4], ['m4a1_near', 1.4],
    ['step_concrete', .1], ['imp_flesh', .2], ['ui_tick', .05], ['expl_crunch', 1.3], ['expl_low', 2], ['ak_magin', .24], ['ak_magout', .2], ['call_a', 1.2]]) {
    audio.buffers.set(name, [take(duration), take(duration)]);
  }
  for (const bank of ['concrete', 'metal_light', 'metal', 'metal_heavy', 'ping', 'wood', 'splinter', 'dirt', 'flesh', 'glass']) {
    audio.buffers.set('imp_' + bank, [take(.14), take(.17), take(.15)]);
  }
  await audio.ready();
  await audio.loadImpacts('/i/');
  const camera = new PerspectiveCamera();
  camera.position.set(0, 1.6, 0);
  camera.updateMatrixWorld();
  const frame = (dt = 1 / 60) => { g.ctx.currentTime += dt; audio.updateListener(camera); };
  frame();
  await new Promise(setImmediate); // the background warm-up's requests
  return { audio, ...g, camera, frame };
}

const ak = { sample: 'ak74', samplePitch: 1, punch: 140, crack: 1400, body: 1, tail: .25 };
const at = (x, z, y = 1.6) => new Vector3(x, y, z);
const up = new Vector3(0, 1, 0), graze = new Vector3(.9, -.3, 0).normalize();
// Nodes the audio thread still renders: those with a path to the output.
// (A disconnected chain's inner links are left to the garbage collector.)
function audible(nodes, destination, from = 0) {
  const memo = new Map([[destination, true]]);
  const reaches = n => {
    if (memo.has(n)) return memo.get(n);
    memo.set(n, false);
    let r = false;
    for (const o of n.outputs) if (reaches(o)) { r = true; break; }
    memo.set(n, r);
    return r;
  };
  let count = 0;
  for (let i = from; i < nodes.length; i++) count += reaches(nodes[i]);
  return count;
}

// A fight: own full auto, eight bots firing from 6-146 m, impacts, steps,
// near misses, hit confirms, reload cues and a grenade every 20 s.
function fightFrame(audio, frame, i) {
  const t = i / 60;
  if (i % 6 === 0 && (t % 4) < 2.5) audio.play('ak74_near', { volume: .95, pitchVar: .04, reverb: .4 });
  for (let b = 0; b < 8; b++) if ((i + b * 3) % 8 === 0 && ((t + b) % 5) < 3) audio.shot(ak, at(6 + b * 20, -10 + b * 3));
  for (let k = 0; k < 2; k++) audio.bulletImpact(at(Math.random() * 40 - 20, Math.random() * 40 - 20, .4), ['concrete', 'metal', 'wood', 'dirt'][(i + k) % 4], { normal: up, dir: graze });
  if (i % 20 === 0) audio.footstep(at(4, 3, 0), 'concrete', .6);
  if (i % 45 === 0) audio.whiz(at(1, -1));
  if (i % 90 === 0) audio.ui('hit');
  if (i % 300 === 0) { audio.play('ak_magout', { volume: .6, when: .4, actionActive: () => true }); audio.play('ak_magin', { volume: .7, when: 1.2, actionActive: () => true }); }
  if (i % 1200 === 600) audio.explosion(at(10, -6, .3));
  frame();
}

test('five minutes of combat leave no voices or connected nodes behind', async () => {
  const { audio, nodes, frame, ctx } = await engine();
  const base = nodes.length;
  let peakVoices = 0, peakNodes = 0;
  for (let i = 0; i < 60 * 300; i++) {
    fightFrame(audio, frame, i);
    peakVoices = Math.max(peakVoices, audio.voiceCount());
    if (i % 600 === 300) peakNodes = Math.max(peakNodes, audible(nodes, ctx.destination, base));
  }
  const made = nodes.length - base;
  assert(made > 50000, `${made} nodes made`);
  assert(peakVoices <= VOICE_LIMITS.voices, `${peakVoices} voices at once`);
  // A voice is a dozen nodes or so: the rendered graph tracks what is sounding.
  console.log(`${made} nodes made, at most ${peakVoices} voices and ${peakNodes} nodes rendered at once`);
  assert(peakNodes < VOICE_LIMITS.voices * 20, `${peakNodes} nodes rendered at once`);
  // Three seconds of quiet: everything is disconnected and forgotten.
  for (let i = 0; i < 180; i++) frame();
  assert.equal(audio._voices.size, 0);
  assert.equal(audible(nodes, ctx.destination, base), 0, 'nodes still rendered after the fight');
  // Every source and every voice's output chain is explicitly disconnected.
  const left = nodes.slice(base).filter(n => n.outputs.size && (n.type === 'source' || n.type === 'osc' || n.type === 'panner' || n.type === 'delay'));
  assert.equal(left.length, 0, `${left.length} sources or panners still connected`);
  assert.equal(audio._moving.size + audio._pendingActions.size + audio._heldActions.length, 0);
  assert(audio._impacts.length < 20 && audio._ricochets.length <= 2);
  assert.equal(audio.stats.faults, 0);
  assert(audio.stats.reaped > 10000, `${audio.stats.reaped} voices reaped`);
  assert(ctx.currentTime > 300);
});

test('the player\'s own shots are never dropped or stolen under a heavy load', async () => {
  const { audio, frame } = await engine();
  const own = [];
  for (let i = 0; i < 60 * 20; i++) {
    // Twenty bots on full auto and a hail of impacts every frame.
    for (let b = 0; b < 20; b++) if ((i + b) % 6 === 0) audio.shot(ak, at(8 + b * 7, 5 - b));
    for (let k = 0; k < 12; k++) audio.bulletImpact(at(Math.random() * 30 - 15, Math.random() * 30 - 15, .3), 'concrete');
    if (i % 2 === 0) audio.footstep(at(3, 2, 0), 'concrete', .6);
    if (i % 6 === 0) own.push(audio.play('ak74_near', { volume: .95, pitchVar: .04, reverb: .4 }));
    frame();
  }
  assert(audio.stats.stolen > 100 && audio.stats.refused > 100, `budget not saturated: ${JSON.stringify(audio.stats)}`);
  assert.equal(own.length, 200);
  assert(own.every(Boolean), 'an own shot was refused');
  assert(own.every(src => src._voice.tier === TIER.own && !src._voice.released), 'an own shot was stolen');
});

test('a stolen voice fades out over 5-15 ms instead of being cut, then disconnects', async () => {
  const { audio, frame, ctx } = await engine();
  // Fill the budget with distant fire, then bring in near sounds.
  for (let i = 0; i < VOICE_LIMITS.voices; i++) audio.shot(ak, at(120 + i, 40));
  assert.equal(audio.voiceCount(), VOICE_LIMITS.voices);
  const victims = [...audio._voices];
  for (let i = 0; i < 6; i++) audio.footstep(at(2, 1 + i * .3, 0), 'concrete', .7);
  const stolen = victims.filter(v => v.released);
  assert.equal(stolen.length, 6);
  for (const v of stolen) {
    const [kind, value, end] = v.out.gain.events.at(-1);
    const fade = end - ctx.currentTime;
    assert.equal(kind, 'linear');
    assert.equal(value, 0);
    assert(fade >= .005 && fade <= .015, `fade ${fade}`);
    assert(v.sources.length && v.sources.every(src => src.stopAt >= ctx.currentTime + fade), 'stopped before its fade ended');
  }
  // A farther shot ranks below everything playing: it is not built at all.
  const refused = audio.stats.refused;
  audio.shot(ak, at(300, 0));
  assert.equal(audio.stats.refused, refused + 1);
  for (let i = 0; i < 60; i++) frame();
  for (const v of stolen) {
    assert(!audio._voices.has(v));
    assert(v.nodes.every(n => n.outputs.size === 0));
  }
});

test('non-finite positions, gains and cameras are dropped without touching the bus', async () => {
  const { audio, frame, camera, ctx, nodes } = await engine();
  for (const p of [at(NaN, 0), at(Infinity, 1), new Vector3(0, -Infinity, 0)]) {
    assert.doesNotThrow(() => {
      audio.shot(ak, p);
      audio.bulletImpact(p, 'metal', { normal: up, dir: graze, ricochet: true });
      audio.bulletImpact(at(1, -2), 'metal', { normal: p, dir: p, ricochet: true });
      audio.whiz(p);
      audio.footstep(p);
      audio.click('shell', p);
      audio.impact(p, 'metal');
      audio.explosion(p);
      audio.play('imp_flesh', { pos: p, volume: .35 });
      audio.play('call_a', { pos: at(2, 2), kind: 'voice', follow: () => p });
      audio.play('ak74_near', { volume: NaN });
      audio.play('ak74_near', { pitch: NaN, when: NaN });
      audio.setMuffle(NaN, NaN);
      audio.setVolume(NaN);
      audio.concussion(NaN);
      frame();
    });
  }
  // A camera with a broken matrix: keep last frame's ears.
  camera.matrixWorld.elements[12] = NaN;
  assert.doesNotThrow(() => frame());
  camera.updateMatrixWorld();
  // Nothing failed: every bad value was caught before an AudioParam.
  assert.equal(audio.stats.faults, 0);
  assert(audio.stats.dropped > 10);
  assert(Number.isFinite(audio.listener.pos.x) && Number.isFinite(audio.master.gain.value) && Number.isFinite(audio.volume));
  for (const n of nodes) for (const key of Object.keys(n)) if (n[key] instanceof Param) assert(Number.isFinite(n[key].value), n[key].name);
  // Later frames and sounds work. A single NaN shot used to make every
  // following frame throw from updateListener (its HRTF slot kept a NaN
  // position), and three failed frames in a row stop the game.
  for (let i = 0; i < 60; i++) assert.doesNotThrow(() => frame());
  assert(audio.play('ak74_near', { volume: .95 }));
  assert(audio.bulletImpact(at(2, -2), 'concrete') > 0);
  assert.equal(audio.stats.faults, 0);
  assert.equal(ctx.state, 'running');
});

test('an exception inside one sound is contained and the next sound plays', async () => {
  const { audio, ctx } = await engine();
  const real = ctx.createBufferSource;
  ctx.createBufferSource = () => { throw new Error('the browser refused a node'); };
  const warn = console.warn;
  let warned = 0;
  console.warn = () => warned++;
  try {
    assert.doesNotThrow(() => {
      assert.equal(audio.play('ak74_near'), null);
      assert.equal(audio.bulletImpact(at(1, -2), 'concrete'), 0);
      audio.shot(ak, at(10, 0));
      audio.ui('hurt');
      audio.explosion(at(5, 5));
      audio.play('ak74_near');
    });
  } finally { console.warn = warn; ctx.createBufferSource = real; }
  assert(audio.stats.faults >= 5);
  assert(warned >= 1 && warned <= 5, `${warned} warnings: one per entry point`);
  assert(audio.play('ak74_near'));
  assert(audio.bulletImpact(at(1, -3), 'concrete') > 0);
});

test('a suspended or interrupted context resumes on visibility and on the next gesture', async () => {
  const saved = { document: globalThis.document, add: globalThis.addEventListener };
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const listeners = {};
  globalThis.document = doc;
  globalThis.addEventListener = (type, fn) => { (listeners[type] ??= []).push(fn); };
  try {
    const { audio, ctx } = await engine();
    for (const state of ['suspended', 'interrupted']) {
      ctx.state = state;
      ctx.onstatechange?.();
      // Sounds are dropped while the clock is stopped, never queued.
      assert.equal(audio.play('ak74_near'), null);
      doc.hidden = true;
      doc.dispatchEvent(new Event('visibilitychange'));
      assert.equal(ctx.state, state, 'no resume while hidden');
      doc.hidden = false;
      const before = ctx.resumes;
      doc.dispatchEvent(new Event('visibilitychange'));
      await new Promise(setImmediate);
      assert.equal(ctx.resumes, before + 1);
      assert.equal(ctx.state, 'running');
      assert(audio.play('ak74_near'), 'plays again once resumed');
    }
    // A gesture resumes too (a browser that refuses without one).
    ctx.state = 'suspended';
    for (const type of ['pointerdown', 'keydown', 'touchend']) assert(listeners[type]?.length, type);
    listeners.pointerdown[0]({ type: 'pointerdown' });
    await new Promise(setImmediate);
    assert.equal(ctx.state, 'running');
    assert(audio.stats.resumes >= 3);
  } finally {
    globalThis.document = saved.document;
    globalThis.addEventListener = saved.add;
  }
});

test('after load nothing is decoded, fetched or synthesised on the hot path', async () => {
  const { audio, ctx, counts, frame } = await engine({ sampleRate: 8000 });
  // Once the context runs, the warm-up has asked for every remaining bank.
  assert(audio.urls.some(u => u.includes('impact_metal_bong_')), 'rare impact sets preloaded');
  assert(audio.urls.some(u => u.includes('ak74_suppressed')) && audio.urls.some(u => u.includes('m4a1_world')), 'remote gun takes preloaded');
  for (let i = 0; i < 300; i++) frame(); // let the warm-up finish its queue
  await new Promise(setImmediate);
  const urls = audio.urls.length;
  assert.equal(audio.stats.hotBakes, 0);
  for (const kind of ['crack', 'grit', 'puff', 'plop', 'ricochet']) assert(audio._impactSynths.get(kind)?.length >= 3, kind);
  assert(audio._space.verbs.room.buffer && audio._space.verbs.open.buffer, 'space impulse responses installed');
  assert(audio.brownNoise(), 'ambience noise baked');
  const before = { ...counts };
  for (let i = 0; i < 600; i++) {
    for (const surface of ['concrete', 'metal', 'wood', 'dirt', 'glass', 'water', 'flesh', 'gravel', 'fabric']) {
      audio.bulletImpact(at(Math.random() * 10 - 5, -2), surface, { normal: new Vector3(0, 0, 1), dir: new Vector3(1, 0, -.1).normalize(), ricochet: i % 3 === 0, weight: ['light', 'medium', 'heavy'][i % 3] });
    }
    audio.shot(ak, at(30, -20));
    audio.play('ak74_near');
    if (i % 100 === 0) audio.explosion(at(8, 3));
    frame();
  }
  await new Promise(setImmediate);
  assert.deepEqual(counts, before, 'buffers created or decoded during play');
  assert.equal(audio.urls.length, urls, 'requests during play');
  assert.equal(audio.stats.hotBakes + audio.stats.bakeMisses, 0);
  assert(ctx.currentTime > 9);
});

test('the bake matches the inline synthesis and loops seamlessly', async () => {
  const { audio } = await engine({ sampleRate: 8000 });
  for (const kind of ['crack', 'grit', 'ricochet']) {
    const inline = [...impactVariants(kind, 8000)];
    const baked = audio._impactSynths.get(kind).map(b => b.getChannelData(0));
    assert.equal(baked.length, inline.length);
    for (let i = 0; i < inline.length; i++) assert.deepEqual(baked[i], inline[i], `${kind} ${i}`);
  }
  // The ambience's rumble loops end into start without a step: the jump is
  // no bigger than an ordinary sample-to-sample step of the noise. The old
  // loop jumped by ~0.2 of full scale every 9 s (a thump through the low-pass).
  for (const sr of [44100, 48000]) {
    const d = brownNoise(9, sr), steps = [];
    for (let i = 1; i < d.length; i += 13) steps.push(Math.abs(d[i] - d[i - 1]));
    steps.sort((a, b) => a - b);
    assert(Math.abs(d[0] - d[d.length - 1]) <= steps[Math.floor(steps.length * .99)], `seam at ${sr}`);
  }
});

test('noise bursts never run past the end of the noise buffer', async () => {
  const { audio, nodes } = await engine();
  const base = nodes.length;
  for (let i = 0; i < 200; i++) { audio.explosion(at(10, 0)); audio.ctx.currentTime += 3; audio._reap(audio.ctx.currentTime); }
  const noise = nodes.slice(base).filter(n => n.type === 'source' && n.buffer === audio._noise);
  assert(noise.length >= 200);
  // start(when, offset, duration): the 1.8 s explosion tail used to start
  // up to 1.5 s into a 2 s buffer and stop dead at its end.
  const cut = noise.filter(n => !n.loop && n.startArgs[1] + n.startArgs[2] > audio._noise.duration + 1e-9);
  assert.equal(cut.length, 0);
});

test('a blast rides its own gain stage under the bus limiter', async () => {
  const { audio } = await engine();
  audio.explosion(at(6, -2, .3));
  const layers = [...audio._voices].filter(v => v.tier === TIER.local && v.out.gain.events.length >= 3);
  assert.equal(layers.length, 3, 'crunch, low boom and synth tail');
  for (const v of layers) {
    const [[, peak, t0], [, held, t1], [kind, body, t2]] = v.out.gain.events;
    assert.equal(held, peak);
    assert.equal(kind, 'linear');
    assert(Math.abs(body / peak - BLAST.body / BLAST.peak) < 1e-9);
    assert(Math.abs(t1 - t0 - BLAST.hold) < 1e-9 && Math.abs(t2 - t1 - BLAST.release) < 1e-9);
  }
  assert(BLAST.peak < BLAST.body && BLAST.body <= 1);
});

test('a call cut short fades instead of clicking', async () => {
  const { audio, ctx } = await engine();
  const src = audio.play('call_a', { pos: at(3, 2), kind: 'voice', follow: () => at(3, 2) });
  assert(audio.fadeOut(src));
  const [kind, value, end] = src._voice.out.gain.events.at(-1);
  assert.equal(kind, 'linear');
  assert.equal(value, 0);
  assert(end - ctx.currentTime > .01 && end - ctx.currentTime <= .05);
  assert.equal(audio._moving.size, 0, 'no longer follows its speaker');
});

test('an impact costs well under a millisecond once loaded', async () => {
  const { audio, frame } = await engine({ sampleRate: 8000 });
  for (let i = 0; i < 200; i++) { audio.bulletImpact(at(i % 7, -3), 'concrete', { normal: up, dir: graze }); frame(); }
  const t0 = performance.now();
  let n = 0;
  for (let i = 0; i < 2000; i++) {
    n += audio.bulletImpact(at((i % 9) * 3 - 12, -3 - (i % 4)), ['concrete', 'metal', 'wood'][i % 3], { normal: up, dir: graze }) > 0;
    if (i % 4 === 3) frame();
  }
  const each = (performance.now() - t0) / 2000;
  assert(n > 100, `${n} impacts sounded`);
  console.log(`${each.toFixed(3)} ms per impact call`);
  assert(each < .25, `${each.toFixed(3)} ms per impact`);
});

// The space around the listener, as the probe sees it (true: the sight line is clear).
const SPACES = {
  open: () => true,
  // A 6 m wide lane between long facades, open above.
  alley: (a, b) => Math.abs(b.x) <= 3,
  // An 8 x 6 m room with a 3 m ceiling.
  indoor: (a, b) => Math.abs(b.x) <= 4 && Math.abs(b.z) <= 3 && b.y <= 3,
};
async function spaceAt(name) {
  const e = await engine();
  e.audio.lineOfSight = SPACES[name];
  for (let i = 0; i < 150; i++) e.frame(); // 2.5 s: the probe sweeps every direction twice
  const s = e.audio._space;
  return { ...e, room: s.room.gain.value, open: s.open.gain.value, taps: s.taps.map(t => ({ gain: t.gain.gain.value, delay: t.delay.delayTime.value })) };
}

test('in the open the own shot stays dry: no room, no slaps, a faint late roll', async () => {
  const { room, open, taps } = await spaceAt('open');
  assert.equal(room, 0, 'no room send outdoors');
  assert(taps.every(t => t.gain === 0), 'no slap without a wall');
  // Own shot send .4 into the roll: its whole wet stays 20 dB under the shot.
  const [L] = spaceIR('open', 48000);
  let early = 0;
  for (let i = 0; i < .04 * 48000; i++) early += L[i] * L[i];
  assert(20 * Math.log10(.4 * open) < -20, `outdoor wet ${(20 * Math.log10(.4 * open)).toFixed(1)} dB`);
  assert(early < 1e-4, 'nothing in the first 40 ms outdoors: no short-room colour');
});

test('an alley gives two distinct, fading slaps; a room gives a room', async () => {
  const alley = await spaceAt('alley');
  assert(alley.room < .1, `alley room ${alley.room}`);
  assert(alley.taps.every(t => t.gain > 0 && t.gain < .3), 'one slap per wall, below the shot');
  assert(Math.abs(alley.taps[0].delay - alley.taps[1].delay) > .002, 'two equal walls do not fuse into one comb');
  const room = await spaceAt('indoor');
  assert(room.room > .45, `indoor room ${room.room}`);
  assert(room.open < alley.open, 'indoors the outdoor roll gives way');
});

// The comb behind the "firing in a hollow cylinder" sound: the right ear used
// to be the left through a fixed all-pass chain, so the ears shared a few
// short delays, and the mono sum notched like a pipe.
test('the space impulse responses carry no comb and no short-lag ringing', () => {
  const sr = 48000;
  const hp = x => {
    const w = 2 * Math.PI * 500 / sr, al = Math.sin(w) / 1.414, a0 = 1 + al, c = Math.cos(w);
    const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
    const y = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  };
  const fft = (re, im) => {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
        const cr = Math.cos(a * k), ci = Math.sin(a * k), p = i + k, q = p + len / 2, vr = re[q] * cr - im[q] * ci, vi = re[q] * ci + im[q] * cr;
        re[q] = re[p] - vr; im[q] = im[p] - vi; re[p] += vr; im[p] += vi;
      }
    }
  };
  const power = x => { const n = 1 << Math.ceil(Math.log2(x.length)), re = new Float64Array(n), im = new Float64Array(n); re.set(x); fft(re, im); return re.map((v, i) => v * v + im[i] * im[i]); };
  const n = Math.round(.3 * sr);
  const corr = (a, b, lag) => { let s = 0; for (let i = Math.max(0, -lag); i < n && i + lag < n; i++) s += a[i] * b[i + lag]; return s; };
  for (const kind of ['room', 'open']) {
    const [L, R] = spaceIR(kind, sr);
    const l = hp(L), r = hp(R), m = l.map((v, i) => v + r[i]);
    const el = corr(l, l, 0), er = corr(r, r, 0), em = corr(m, m, 0);
    let ears = 0, ring = 0;
    for (let lag = -Math.round(.04 * sr); lag <= Math.round(.04 * sr); lag += 2) ears = Math.max(ears, Math.abs(corr(l, r, lag)) / Math.sqrt(el * er));
    for (let lag = Math.round(.0015 * sr); lag <= Math.round(.04 * sr); lag++) ring = Math.max(ring, Math.abs(corr(m, m, lag)) / em);
    assert(ears < .25, `${kind}: the ears share a delay (${ears.toFixed(2)})`);
    assert(ring < .11, `${kind}: short-lag peak ${ring.toFixed(3)}`);
    // Mono sum against the two ears' power, per 1/24 octave: no notch series.
    const pl = power(L), pr = power(R), pm = power(L.map((v, i) => v + R[i])), N = pm.length;
    let deepest = 0;
    for (let f = 200; f < 8000; f *= 2 ** (1 / 24)) {
      let a = 0, b = 0;
      for (let i = Math.round(f * 2 ** (-1 / 48) * N / sr); i <= Math.round(f * 2 ** (1 / 48) * N / sr); i++) { a += pm[i]; b += pl[i] + pr[i]; }
      deepest = Math.min(deepest, 10 * Math.log10(a / b));
    }
    assert(deepest > -8, `${kind}: mono notch ${deepest.toFixed(1)} dB`);
  }
});

// The first-person body layer (the "thud" under the crack).
// Speaker models for the body layer: a laptop speaker (2nd-order high-pass
// at 200 Hz) and an RBJ band split. The body must survive small speakers.
function biquad(type, f, q, sr) {
  const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
  const [b0, b1, b2] = type === 'hp' ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [(1 - c) / 2, 1 - c, (1 - c) / 2];
  const a1 = -2 * c, a2 = 1 - al;
  return x => {
    const y = new Float64Array(x.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
    return y;
  };
}
const energy = (x, a = 0, b = x.length) => { let e = 0; for (let i = a; i < Math.min(b, x.length); i++) e += x[i] * x[i]; return e; };

test('the baked body is a chest thud a laptop speaker can play: 150-500 Hz, 60-150 ms, bounded', () => {
  const sr = 48000, ring = [];
  for (const f of THUMP_BANK) {
    const d = thump(f, sr);
    let peak = 0;
    for (const v of d) { assert(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
    assert(Math.abs(peak - .9) < 1e-6, `${f} Hz peak ${peak}`);
    assert(d.length <= .75 * sr && d[d.length - 1] === 0, 'short, and fades out without a click');
    const all = energy(d);
    // Most of it in the chest band, little sub that small speakers drop and the limiter pays for.
    const chest = energy(biquad('lp', 500, .707, sr)(biquad('hp', 150, .707, sr)(d)));
    const sub = energy(biquad('lp', 120, .707, sr)(d));
    assert(chest / all > .45, `${f} Hz: ${(100 * chest / all).toFixed(0)} % at 150-500 Hz`);
    assert(sub / all < .25, `${f} Hz: ${(100 * sub / all).toFixed(0)} % under 120 Hz`);
    assert(10 * Math.log10(energy(biquad('hp', 200, .707, sr)(d)) / all) > -4, `${f} Hz: lost on a laptop speaker`);
    // A rifle's body rings on after the crack: under half its energy in the
    // first 25 ms. SMGs and pistols (175 Hz) are tighter.
    if (f <= 130) assert(energy(d, 0, .025 * sr) / all < .5, `${f} Hz: all transient, no body`);
    let e = 0, i90 = 0;
    while (e < .9 * all) e += d[i90] * d[i90++];
    ring.push(i90 / sr);
    // The take's crack leads: the thump is still swelling for its first 2 ms.
    assert(energy(d, 0, .002 * sr) / all < .04, `${f} Hz: loud in its first 2 ms`);
  }
  // Heavier (lower) bodies ring longer: 90 % of the energy by 60-150 ms.
  for (let i = 1; i < ring.length; i++) assert(ring[i] < ring[i - 1], `body length ${ring.map(r => (r * 1000).toFixed(0)).join(' > ')} ms`);
  assert(ring[0] > .1 && ring[0] < .2 && ring.at(-1) > .04, `${ring.map(r => (r * 1000).toFixed(0))} ms`);
});

test('the own take is voiced by weight: chest up and fizz down for rifles, untouched for SMGs and remote shots', async () => {
  const { audio, nodes } = await engine();
  const eq = audio._ownEq;
  assert(eq, 'voicing EQ built');
  // The near take goes through the voicing EQ, a remote take does not.
  const reaches = (from, target) => { const seen = new Set(); const go = n => n === target || (!seen.has(n) && (seen.add(n), [...n.outputs].some(go))); return go(from); };
  const own = audio.play('ak74_near', { volume: .95, reverb: .4 });
  assert(reaches(own._voice.out, eq.input), 'own near take voiced');
  const from = nodes.length;
  audio.play('ak74_world', { pos: at(0, -30) });
  const remote = nodes.slice(from).find(n => n.type === 'source');
  assert(!reaches(remote._voice.out, eq.input), 'remote takes are not voiced');
  for (const id of [...PRIMARY_LIST, ...SECONDARY_LIST]) {
    const { sample } = computeStats(id, {}).sound;
    if (!audio.has(`${sample}_near`)) audio.buffers.set(`${sample}_near`, [take(1.2)]);
  }
  const voicing = id => { audio.gunshot({ ...computeStats(id, {}).sound, volume: .35 }, null); return { chest: eq.chest.gain.value, fizz: eq.fizz.gain.value, trim: eq.trim.gain.value }; };
  const ak = voicing('ak'), rpk = voicing('rpk'), m4 = voicing('m4'), mp5 = voicing('mp5'), p226 = voicing('p226');
  assert(ak.chest > 3 && ak.fizz < 0 && ak.trim < 1, `AK voiced ${JSON.stringify(ak)}`);
  assert(rpk.chest >= ak.chest && ak.chest > m4.chest && m4.chest > 0, 'heavier guns get more chest');
  assert(mp5.chest === 0 && p226.chest === 0 && mp5.fizz === 0, 'SMGs and light pistols keep their take');
  assert(ak.chest <= VOICING.chest.gain && ak.fizz >= VOICING.fizz.gain, 'within the voicing range');
  // The trim keeps the voiced take near its old level: at most 1.5 dB down.
  assert(20 * Math.log10(rpk.trim) >= -1.5);
  const sup = voicing('m4');
  audio.gunshot({ ...computeStats('m4', {}).sound, suppressed: true, volume: .6 }, null);
  assert.equal(eq.chest.gain.value, 0, 'a suppressor takes the voicing off');
  assert(sup.chest > 0);
});

test('the own shot gets a body scaled to the gun, behind the crack and under the limiter', async () => {
  const { audio, ctx, nodes } = await engine();
  const bodyOf = (sound) => {
    const from = nodes.length;
    audio.gunshot({ ...sound, volume: .35, mech: .6 }, null);
    const src = nodes.slice(from).find(n => n.type === 'source');
    if (!src) return null;
    const base = [...audio._thumps].find(([, b]) => b === src.buffer)?.[0];
    return { gain: src._voice.out.gain.value, pitch: base * src.playbackRate.value, start: src.startArgs[0], voice: src._voice };
  };
  // m4a1 and ak74 have near takes in the test bank; give the rest one.
  for (const id of [...PRIMARY_LIST, ...SECONDARY_LIST]) {
    const s = computeStats(id, {}).sound;
    if (!audio.has(`${s.sample}_near`)) audio.buffers.set(`${s.sample}_near`, [take(1.2)]);
  }
  const heard = {};
  for (const id of [...PRIMARY_LIST, ...SECONDARY_LIST]) {
    const s = computeStats(id, {}).sound;
    const b = bodyOf(s);
    assert(b, `${id} has a body layer`);
    assert.equal(b.voice.tier, TIER.own, 'never stolen by the fight around');
    assert(b.gain > 0 && b.gain <= THUMP.gain * THUMP.most + 1e-9, `${id} body gain ${b.gain}`);
    // Its peak stays 6 dB under the take's (mastered to -1 dBTP), and it
    // starts past the limiter's look-ahead: in the offline bus render the
    // crack moves by under 0.5 dB on the rifles.
    assert(20 * Math.log10(.9 * b.gain) < -6, `${id}: body peak ${(20 * Math.log10(.9 * b.gain)).toFixed(1)} dBFS`);
    assert(b.start - ctx.currentTime >= .006 - 1e-9, 'starts behind the crack, past the limiter look-ahead');
    assert(b.pitch > 0, `${id}: the body comes from the baked bank`);
    heard[id] = b;
    if (s.suppressed) continue;
    const quiet = bodyOf({ ...s, suppressed: true });
    assert(quiet.gain < .5 * b.gain, `${id}: a suppressor takes most of the body`);
  }
  // Long barrels and big calibres: deepest and heaviest. SMGs and pistols: tighter and higher.
  // Weight is judged against the gun's own take: both carry its level (gainDb).
  const weight = id => heard[id].gain / 10 ** ((computeStats(id, {}).sound.gainDb ?? 0) / 20);
  for (const deep of ['awm', 'm24', 'rpk']) for (const light of ['mp5', 'p226', 'm4']) {
    assert(heard[deep].pitch < heard[light].pitch, `${deep} deeper than ${light}`);
    assert(weight(deep) >= weight(light), `${deep} heavier than ${light}`);
  }
  assert(heard.ak.pitch < heard.m4.pitch && heard.m4.pitch < heard.mp5.pitch);
  // Remote shooters get no first-person thud: no mud on the distant takes.
  const from = nodes.length;
  audio.shot(computeStats('ak', {}).sound, at(0, -40));
  const bank = new Set(audio._thumps.values());
  assert(!nodes.slice(from).some(n => n.type === 'source' && bank.has(n.buffer)));
});

// Loudness of each gun's own single shot at gainDb 0: K-weighted LUFS over
// the first 300 ms, the near take and its thump rendered offline through the
// real bus (limiter all but idle). Re-measure when a take, the thump or the
// voicing changes, and retune gainDb in WeaponDefs.
const RAW_LUFS = { m4: -13.3, ak: -13.0, scar: -12.7, mp5: -14.3, vss: -24.3, rpk: -13.0, m870: -10.6, m24: -11.9, awm: -10.3, p226: -14.9, m1911: -13.5 };
const CLASSES = { ar: ['m4', 'ak', 'scar'], smg: ['mp5'], lmg: ['rpk'], shotgun: ['m870'], sniper: ['m24', 'awm'], pistol: ['p226', 'm1911'] };

test('guns of a class fire at one level: ARs together, pistols and SMGs under them, heavies at most 1.5 dB over', () => {
  const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
  assert.deepEqual(Object.keys(RAW_LUFS).sort(), [...ids].sort(), 'every gun measured');
  const gain = id => computeStats(id, {}).sound.gainDb ?? 0;
  const level = id => RAW_LUFS[id] + gain(id);
  const mean = list => list.reduce((a, id) => a + level(id), 0) / list.length;
  for (const [name, list] of Object.entries(CLASSES)) {
    const l = list.map(level);
    assert(Math.max(...l) - Math.min(...l) <= 1, `${name} within 1 dB: ${list.map((id, i) => `${id} ${l[i].toFixed(1)}`).join(', ')}`);
  }
  const ar = mean(CLASSES.ar);
  for (const light of ['smg', 'pistol']) {
    const l = mean(CLASSES[light]);
    assert(l < ar - .5 && l > ar - 3, `${light} a step under the ARs: ${l.toFixed(1)} vs ${ar.toFixed(1)}`);
  }
  for (const heavy of ['lmg', 'shotgun', 'sniper']) for (const id of CLASSES[heavy]) {
    assert(level(id) >= ar && level(id) <= ar + 1.5, `${id} level with the ARs up to +1.5 dB: ${level(id).toFixed(1)} vs ${ar.toFixed(1)}`);
  }
  // The integrally suppressed VSS stays well under the open SMGs.
  assert(level('vss') <= level('mp5') - 6, 'VSS well below the MP5');
  // Normalising only ever brought guns down; the M4 and SCAR came down at least 2.5 dB.
  for (const id of ids) assert(gain(id) <= 0, `${id} no louder than before`);
  for (const id of ['m4', 'scar']) assert(gain(id) <= -2.5, `${id} at least 2.5 dB down`);
});

test('the gun level scales the own near take (dry and reverb alike) and its thump', async () => {
  const { audio, nodes } = await engine();
  const shot = (sound) => {
    const from = nodes.length;
    const near = audio.play('ak74_near', { volume: .95, reverb: .4 });
    audio.gunshot({ ...sound, volume: .35, mech: .6 }, null);
    const body = nodes.slice(from).find(n => n.type === 'source' && n !== near);
    return { near: near._voice.out.gain.value, body: body._voice.out.gain.value };
  };
  const s = computeStats('ak', {}).sound;
  const flat = shot({ ...s, gainDb: 0 }), down = shot({ ...s, gainDb: -6 });
  assert(Math.abs(flat.near - .95) < 1e-6, 'no gainDb, no change');
  assert(Math.abs(down.near / flat.near - 10 ** (-6 / 20)) < 1e-6, `near take ${down.near}`);
  assert(Math.abs(down.body / flat.body - 10 ** (-6 / 20)) < .05, `thump ${down.body} vs ${flat.body}`);
  // The reverb send hangs off the scaled voice gain, so the room does not grow.
  const near = audio.play('ak74_near', { volume: .95, reverb: .4 });
  audio.gunshot({ ...s, gainDb: -6 }, null);
  const out = near._voice.out;
  assert([...out.outputs].some(n => n.gain?.value === .4), 'the send taps the scaled voice gain');
});

// Reload foley levels, measured offline through the real bus (master 0.8, every variant): the loudest
// 400 ms (LUFS-M) of each event type solo, and the gated integrated loudness of the whole tactical and
// empty reload (m870: three shells, then the pump on empty; m24 and awm: then a bolt cycle).
// Measured with the cue volumes in RELOAD_VOLUMES; change a GAIN or TRIM_DB and this table must be
// re-measured.
const RELOAD_LUFS = {
  m4: {out: -22.4, in: -22.2, handle: -18.5, tactical: -21.6, empty: -21.1},
  ak: {out: -22.5, in: -22.2, handle: -18.0, tactical: -21.5, empty: -20.6},
  scar: {out: -22.4, in: -22.1, handle: -18.0, tactical: -21.8, empty: -20.2},
  mp5: {out: -22.7, in: -22.2, handle: -18.0, tactical: -21.1, empty: -20.3},
  vss: {out: -22.5, in: -22.2, tactical: -21.4, empty: -21.7},
  rpk: {out: -22.4, in: -22.2, handle: -18.0, tactical: -22.6, empty: -21.2},
  m870: {in: -22.1, handle: -18.0, tactical: -22.9, empty: -21.0},
  m24: {out: -22.4, in: -22.2, handle: -18.0, tactical: -22.1, empty: -21.3},
  awm: {out: -22.4, in: -22.2, handle: -18.1, tactical: -21.7, empty: -20.4},
  p226: {out: -22.5, in: -22.2, slide: -20.3, tactical: -22.4, empty: -22.0},
  m1911: {out: -22.4, in: -22.2, slide: -18.8, tactical: -22.4, empty: -21.6},
};
const RELOAD_VOLUMES = {rl_ar_out: 0.3533, rl_pouch: 0.66, rl_ar_tap: 0.6167, rl_ar_seat: 0.5286, rl_ar_release: 1.7104, rl_ak_out: 1.2679, rl_ak_tap: 0.7501, rl_ak_seat: 0.8093, rl_ak_rack_back: 0.6371, rl_ak_rack_fwd: 0.6888, rl_scar_out: 0.3657, rl_scar_tap: 0.6311, rl_scar_seat: 0.5165, rl_scar_rack_back: 0.7067, rl_scar_rack_fwd: 0.764, rl_smg_out: 1.6714, rl_smg_tap: 0.7163, rl_smg_seat: 0.8, rl_smg_rack_back: 1.4596, rl_smg_rack_fwd: 1.5779, rl_vss_out: 1.3125, rl_vss_tap: 0.8612, rl_vss_seat: 0.8377, rl_rpk_out: 1.6147, rl_rpk_tap: 0.7764, rl_rpk_seat: 0.7466, rl_rpk_rack_back: 0.6226, rl_rpk_rack_fwd: 0.6731, rl_sg_shell: 0.9596, rl_sg_pump_back: 0.6015, rl_sg_pump_fwd: 0.6503, rl_bolt_out: 0.593, rl_bolt_tap: 0.6762, rl_bolt_seat: 0.9956, rl_bolt_bolt_up: 0.4893, rl_bolt_bolt_back: 0.5486, rl_bolt_bolt_fwd: 0.593, rl_bolt_bolt_down: 0.4893, rl_awm_out: 0.6139, rl_awm_tap: 0.6841, rl_awm_seat: 0.8186, rl_awm_bolt_fwd: 0.7552, rl_awm_bolt_up: 0.6231, rl_awm_bolt_back: 0.6986, rl_awm_bolt_down: 0.6231, rl_pistol_out: 1.3125, rl_pistol_seat: 0.5535, rl_pistol_slide: 1.5962, rl_m1911_out: 0.6503, rl_m1911_seat: 0.5347, rl_m1911_slide: 1.0668};

test('reloads sound alike across guns: each event type within 1 dB, whole reloads within 1.5 dB', () => {
  const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
  assert.deepEqual(Object.keys(RELOAD_LUFS).sort(), [...ids].sort(), 'every gun measured');
  // The table still describes what the game schedules.
  for (const id of ids) {
    const st = computeStats(id, {});
    const cues = st.tube ? [...stepCues(st, 'shell', st.shellReload), ...stepCues(st, 'pump', st.rackTime)]
      : [...reloadCues(st, 'tactical', st.tacReload), ...reloadCues(st, 'empty', st.emptyReload), ...(st.boltTime ? stepCues(st, 'bolt', st.boltTime) : [])];
    for (const c of cues) assert(Math.abs(c.volume - RELOAD_VOLUMES[c.name]) < 2e-3, `${id} ${c.name} volume ${c.volume} was measured at ${RELOAD_VOLUMES[c.name]}: re-measure`);
  }
  const median = v => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const of = k => ids.filter(id => RELOAD_LUFS[id][k] !== undefined).map(id => [id, RELOAD_LUFS[id][k]]);
  for (const [k, tol] of [['out', 1], ['in', 1], ['handle', 1], ['tactical', 1.5], ['empty', 1.5]]) {
    const rows = of(k), mid = median(rows.map(r => r[1]));
    for (const [id, l] of rows) assert(Math.abs(l - mid) <= tol, `${id} ${k} ${l} vs median ${mid}`);
  }
  // Pistol slides sit a little under the rifle handles, never above them.
  const handle = median(of('handle').map(r => r[1]));
  for (const [id, l] of of('slide')) assert(l <= handle && l >= handle - 2.5, `${id} slide ${l} vs handle ${handle}`);
  // The AK (once 5-9 dB under the M4 on the magazine) now matches it.
  assert(Math.abs(RELOAD_LUFS.ak.out - RELOAD_LUFS.m4.out) <= 1 && Math.abs(RELOAD_LUFS.ak.tactical - RELOAD_LUFS.m4.tactical) <= 1);
});
