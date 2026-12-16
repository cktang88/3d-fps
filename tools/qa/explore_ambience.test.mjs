import assert from 'node:assert/strict';
import test from 'node:test';
import { Color, PerspectiveCamera, Scene, Vector3 } from 'three';
import { Audio } from '../../src/core/Audio.js';
import { AmbAudio } from '../../src/world/ambience/AmbAudio.js';
import { DistantBattle } from '../../src/world/ambience/DistantBattle.js';
import { Flyover } from '../../src/world/ambience/Flyover.js';
import { canvasDocument } from './depot_fixture.mjs';

// Record future Web Audio starts as well as sounds already playing.
function audioFixture() {
  const started = [];
  class Node {
    constructor(...params) {
      for (const key of params) this[key] = {
        setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {},
      };
    }
    connect(target) { return target; }
    disconnect() {}
    start(when) { this.startAt = when; started.push(this); }
    stop(when = 0) { this.stopAt = when; }
  }
  const audio = new Audio();
  const ctx = audio.ctx = {
    state: 'running', currentTime: 1, sampleRate: 100,
    createBuffer: (_, n) => ({ duration: n / 100, getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => new Node(), createOscillator: () => new Node('frequency'),
    createGain: () => new Node('gain'), createStereoPanner: () => new Node('pan'),
    createBiquadFilter: () => new Node('frequency', 'Q'),
  };
  audio._noise = ctx.createBuffer(1, 200);
  audio.ambient();
  return { ctx, started, audio: new AmbAudio(audio) };
}

for (const state of ['running', 'suspended']) test('Explore clears Depot combat effects with audio ' + state, t => {
  globalThis.document = canvasDocument();
  t.after(() => { delete globalThis.document; });
  const { ctx, started, audio } = audioFixture();
  const mode = { key: 'tdm' };
  const amb = {
    game: { mode, fpcam: { addTrauma() { assert.fail('delayed blast shook the camera'); } } },
    scene: new Scene(), camera: new PerspectiveCamera(), wind: new Vector3(),
    light: { ambient: new Color(), sun: new Color(), sunDir: new Vector3(0, 1, 0) },
    quality: 2, particleScale: 1, audio, unify() {},
  };
  const sky = new DistantBattle(amb), flight = new Flyover(amb);
  const step = () => { sky.update(.25, amb); flight.update(.25); };
  audio.update(0);
  audio.thunder(1);
  const environment = started.splice(0);
  sky.bigExplosion();
  sky.artillery(3);
  sky.tracerBurst();
  sky.launchFlare();
  audio.crackle(new Vector3(343, 0, 0));
  flight.start('heli');
  const combat = started.splice(0);
  assert.ok(combat.some(s => s.startAt > ctx.currentTime));
  assert.ok(sky.queue.length && sky.flares.length && sky.flashes.count && flight.active);

  // Make every scheduler due immediately, including on the first normal frame back.
  for (const key in sky.next) sky.next[key] = 0;
  flight.nextJet = 0;
  mode.key = 'explore';
  ctx.state = state;
  step();
  assert.ok(combat.every(s => s.stopAt <= ctx.currentTime));
  assert.ok(!sky.queue.length && !sky.flares.length && !flight.active);
  assert.ok(!flight.heli.group.visible && flight.jets.every(j => !j.group.visible));
  for (const p of [sky.flashes, sky.tracers, sky.fireballs, sky.blasts]) assert.equal(p.geo.instanceCount, 0);
  ctx.state = 'running';
  for (let i = 0; i < 720; i++) step();
  assert.equal(started.length, 0);
  assert.ok(environment.every(s => s.stopAt === undefined));
  assert.ok(sky.smoke.count > 0);
  audio.thunder(1);
  assert.ok(started.length > 0);
  started.length = 0;

  mode.key = 'tdm';
  step();
  assert.ok(sky.queue.length && sky.flares.length && flight.active && started.length);
});
