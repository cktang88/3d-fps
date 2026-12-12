import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Audio } from '../../src/core/Audio.js';
import { AmbAudio } from '../../src/world/ambience/AmbAudio.js';

// A suspended Web Audio clock still accepts start() calls. Record sources at
// scheduling time so even a future cue queued during an outage is visible.
function fixture() {
  const started = [];
  class Node extends EventTarget {
    constructor(...params) {
      super();
      for (const key of params) this[key] = {
        setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
      };
    }
    connect(target) { return target; }
    disconnect() {}
    start(when) { this.when = when; started.push(this); }
    stop(when) { this.stopped = true; this.stopAt = when; }
  }
  const audio = new Audio();
  const ctx = audio.ctx = {
    state: 'running', currentTime: 2, sampleRate: 100,
    createBuffer: (_, length) => ({ duration: length / 100, getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => new Node('playbackRate'),
    createOscillator: () => new Node('frequency'),
    createGain: () => new Node('gain'),
    createBiquadFilter: () => new Node('frequency', 'Q'),
    createStereoPanner: () => new Node('pan'),
  };
  audio._noise = ctx.createBuffer(1, 200);
  audio.buffers.set('sample', [audio._noise]);
  audio.ambient();
  const ambient = new AmbAudio(audio);
  ambient.update(0);
  const loops = started.filter(source => source.loop);
  assert.equal(loops.length, 4); // wind, two fire layers and rain
  started.length = 0;
  return { audio, ambient, ctx, started, loops };
}

const cues = {
  core(audio) {
    audio.play('sample', { when: 0.25, actionActive: () => true });
    audio.heartbeat();
    audio.concussion(1);
  },
  ambience(audio, ambient) {
    ambient.crackle(new Vector3(343, 0, 0), 3);
    ambient.update(0.1, { fireDist: 1 }); // 100 ms at this distance always emits one crackle
  },
};

for (const state of ['suspended', 'interrupted']) {
  for (const [name, emit] of Object.entries(cues)) {
    test(`${name} drops transient sounds while ${state} and resumes without a burst`, () => {
      const { audio, ambient, ctx, started, loops } = fixture();
      ctx.state = state;
      for (let i = 0; i < 12; i++) emit(audio, ambient);
      assert.equal(started.length, 0, 'sources scheduled against the frozen clock');
      assert.equal(audio._pendingActions.size, 0);
      assert.equal(audio._rings.size, 0);

      ctx.state = 'running';
      ctx.currentTime += 0.1;
      audio.updatePendingActions();
      ambient.update(0.1);
      assert.equal(started.length, 0, 'stale sounds replayed or loops restarted');
      emit(audio, ambient);
      assert.equal(started.length, 4);
      assert(loops.every(source => !source.stopped));
    });
  }
}

test('synthetic UI, direct effects and distant sounds recover after interruption', () => {
  const { audio, ambient, ctx, started } = fixture();
  const pos = new Vector3(100, 0, 0);
  for (const play of [() => audio.ui('click'), () => audio.explosion(null),
    () => ambient.boom(pos), () => ambient.thunder(1)]) {
    ctx.state = 'interrupted';
    play();
    assert.equal(started.length, 0);
    ctx.state = 'running';
    ctx.currentTime += 0.1;
    play();
    assert(started.length > 0);
    started.length = 0;
  }
});

for (const outcome of ['active', 'invalidated', 'reset']) {
  test(`paused cue waits for a running clock and respects its lifetime (${outcome})`, () => {
    const { audio, ctx, started } = fixture();
    let active = true;
    const original = audio.play('sample', { when: 0.5, actionActive: () => active });
    ctx.currentTime += 0.25;
    audio.pausePendingActions();
    assert(original.stopped);
    started.length = 0;
    ctx.state = 'interrupted';
    audio.updatePendingActions();
    if (outcome === 'invalidated') active = false;
    if (outcome === 'reset') audio.cancelPendingActions();
    audio.updatePendingActions();
    assert.equal(started.length, 0);

    active = true; // Re-entering the same action must not revive a cancelled cue.
    ctx.state = 'running';
    ctx.currentTime += 0.25;
    audio.updatePendingActions();
    audio.updatePendingActions();
    assert.deepEqual(started.map(source => source.when), outcome === 'active' ? [ctx.currentTime + 0.25] : []);
  });
}

test('finished flyovers cannot fade back in after an interruption', () => {
  for (const state of ['running', 'suspended', 'interrupted']) {
    const { ambient, ctx } = fixture();
    for (const kind of ['heli', 'jet']) {
      ctx.state = 'running';
      const voice = ambient.vehicle(kind);
      ctx.state = state;
      voice.stop();
      const deadline = ctx.currentTime + (state === 'running' ? 2 : 0);
      assert(voice.nodes.length > 0);
      for (const source of voice.nodes) assert.equal(source.stopAt, deadline);
    }
  }
});
