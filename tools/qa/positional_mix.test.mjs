import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, PerspectiveCamera, Vector3 } from 'three';
import { Audio } from '../../src/core/Audio.js';

// Record the production connections, initial values and automation targets.
// The browser render tests exercise the actual binaural filters.
class Node extends EventTarget {
  outputs = [];
  constructor(...names) {
    super();
    for (const name of names) this[name] = {
      setValueAtTime(value) { this.value = value; },
      setTargetAtTime(value, t, timeConstant) { this.value = value; this.timeConstant = timeConstant; },
      linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    };
  }
  connect(output) { this.outputs.push(output); return output; }
  start() {}
  stop() {}
}

function fixture() {
  const audio = new Audio();
  const panners = [], rays = [], starts = [];
  const position = ['positionX', 'positionY', 'positionZ'];
  const ctx = audio.ctx = {
    state: 'running', currentTime: 2,
    listener: new Node(...position, 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'),
    createGain: () => new Node('gain'),
    createDelay: () => new Node('delayTime'),
    createBiquadFilter: () => new Node('Q', 'frequency'),
    createPanner() {
      const pan = new Node(...position);
      panners.push(pan);
      return pan;
    },
    createStereoPanner: () => new Node('pan'),
    createBufferSource() {
      const src = new Node('playbackRate');
      src.start = t => starts.push(t);
      return src;
    },
    createOscillator: () => new Node('frequency'),
  };
  audio.buffers.set('step_concrete', [{ duration: .14, numberOfChannels: 2 }]);
  audio.buffers.set('call', [{ duration: 1.6 }]);
  audio.sfx = new Node();
  audio.reverb = new Node();
  audio.lineOfSight = (from, to) => {
    rays.push([from.clone(), to.clone()]);
    return !ctx.blocked;
  };
  return { audio, ctx, panners, rays, starts };
}

function vector(node, prefix) {
  return new Vector3(...['X','Y','Z'].map(axis => node[prefix + axis].value));
}

test('ears follow a rolled, pitched camera in world coordinates, including the legacy API', () => {
  const { audio, ctx } = fixture();
  const rig = new Group(), camera = new PerspectiveCamera();
  rig.position.set(19, 4, -7);
  rig.rotateY(-Math.PI / 2);
  rig.add(camera);
  camera.position.set(.3, 1.6, 0);
  camera.rotateX(1.4);
  camera.rotateZ(.28);
  audio.updateListener(camera);
  const l = ctx.listener;
  assert.deepEqual(vector(l, 'position'), camera.getWorldPosition(new Vector3()));
  assert(vector(l, 'forward').distanceTo(camera.getWorldDirection(new Vector3())) < 1e-6);
  const right = vector(l, 'forward').cross(vector(l, 'up'));
  assert(right.distanceTo(new Vector3(1, 0, 0).transformDirection(camera.matrixWorld)) < 1e-6);
  let position, orientation;
  ctx.listener = {
    setPosition(...p) { position = p; },
    setOrientation(...o) { orientation = o; },
  };
  audio.updateListener(camera);
  assert.deepEqual(position, vector(l, 'position').toArray());
  assert.deepEqual(orientation, [...vector(l, 'forward'), ...vector(l, 'up')]);
});

test('spatial samples fold to mono before delay, then share one world panner for dry and wet', () => {
  const { audio, panners, rays } = fixture();
  const pos = new Vector3(12, .1, 0);
  const source = audio.footstep(pos, 'concrete', .9);
  const [input] = source.outputs;
  assert.equal(input.channelCountMode, 'explicit');
  assert.equal(input.channelCount, 1);
  const [filter] = input.outputs;
  const [delay] = filter.outputs;
  assert.equal(delay.delayTime.value, pos.length() / 343);
  const [pan] = panners;
  const [focus] = delay.outputs;
  assert.equal(focus.outputs[0], pan);
  assert.deepEqual(vector(pan, 'position'), pos);
  assert.equal(pan.outputs[0], audio.sfx);
  assert.equal(pan.outputs[1].outputs[0], audio.reverb);
  const local = audio.footstep(null, 'concrete', .9);
  assert.equal(local.buffer, source.buffer);
  assert.equal(local.outputs[0].channelCountMode, undefined);
  assert.equal(local.outputs[0].outputs[0], audio.sfx);
  assert.equal(local.outputs[0].gain.value, .9);
  audio.gunshot({}, null);
  assert.equal(rays.length, 1);
  assert.equal(panners.length, 1);
});

test('an in-flight cue changes ears after a head turn, without moving the source', () => {
  const { audio, ctx, panners, rays } = fixture();
  const camera = new PerspectiveCamera();
  const pos = new Vector3(0, 1.6, 21);
  camera.position.set(0, 1.6, 1);
  camera.rotateY(-Math.PI / 2); // Facing +X, so +Z is on the right.
  audio.updateListener(camera);
  const source = audio.footstep(pos);
  const [filter] = source.outputs[0].outputs;
  const [focus] = filter.outputs[0].outputs;
  assert(focus.pan.value > 0);
  ctx.currentTime += .016;
  camera.rotateY(Math.PI);
  audio.updateListener(camera);
  assert(focus.pan.value < 0);
  assert.deepEqual(vector(panners[0], 'position'), pos);
  assert.equal(rays.length, 1, 'turning should not retrace transient sounds');
});

for (const kind of ['shot', 'step', 'voice']) {
  test(`${kind} fades and loses highs over distance, with softer sound through a wall`, () => {
    const { audio, ctx, rays, panners } = fixture();
    const mix = (d, blocked = false) => {
      ctx.blocked = blocked;
      const input = audio._out(new Vector3(d, 0, 0), .7, { kind });
      const pan = panners.at(-1);
      const { refDistance: ref, rolloffFactor: rolloff } = pan;
      assert.equal(pan.distanceModel, 'inverse');
      const level = input.gain.value * ref / (ref + rolloff * Math.max(0, d - ref));
      return { level, cutoff: input.outputs[0].frequency.value, wet: pan.outputs[1].gain.value };
    };
    const near = mix(2), mid = mix(6), far = mix(24), behind = mix(6, true);
    assert(near.level > mid.level && mid.level > 2 * far.level);
    assert(near.cutoff > mid.cutoff && mid.cutoff > far.cutoff);
    assert(near.wet < far.wet && near.wet * near.level > far.wet * far.level);
    assert(behind.level < .7 * mid.level && behind.cutoff < .5 * mid.cutoff);
    assert.equal(rays.length, 4);
    assert.deepEqual(rays[1], [audio.listener.pos, new Vector3(6, 0, 0)]);
    if (kind === 'step') assert(mix(29).level < .05 * far.level);
  });
}

test('only the call follows a moving emitter, with bounded wall checks until ended', () => {
  const { audio, panners, rays, ctx } = fixture();
  const camera = new PerspectiveCamera();
  const pos = new Vector3(8, 1, 0);
  audio.gunshot({}, pos);
  audio.footstep(pos, 'dirt');
  const call = audio.play('call', { pos, kind: 'voice', follow: () => pos });
  const initial = call.outputs[0].gain.value;
  const [shot, step, voice] = panners;
  pos.x = -8;
  ctx.blocked = true;
  for (let i = 0; i < 5; i++) {
    ctx.currentTime += .016;
    audio.updateListener(camera);
  }
  assert.equal(shot.positionX.value, 8);
  assert.equal(step.positionX.value, 8);
  assert.equal(voice.positionX.value, -8);
  assert(voice.positionX.timeConstant > 0);
  assert.equal(rays.length, 3);
  ctx.currentTime += .05;
  audio.updateListener(camera);
  assert.equal(rays.length, 4);
  assert(call.outputs[0].gain.value < initial);
  call.dispatchEvent(new Event('ended'));
  ctx.currentTime += .2;
  pos.x = 6;
  audio.updateListener(camera);
  assert.equal(rays.length, 4);
  assert.equal(voice.positionX.value, -8);
});

test('heavy overlap keeps direction, reserves footfall and call capacity, and expires on audio time', () => {
  const { audio, panners, ctx } = fixture();
  const pos = new Vector3(4, 0, 0);
  for (let n = 0; n < 32; n++) audio.gunshot({}, pos);
  assert.equal(panners[0].panningModel, 'HRTF');
  assert.equal(panners.at(-1).panningModel, 'equalpower');
  for (const p of panners) assert.deepEqual(vector(p, 'position'), pos);
  audio.footstep(pos);
  assert.equal(panners.at(-1).panningModel, 'HRTF');
  audio.play('call', { kind: 'voice', pos });
  assert.equal(panners.at(-1).panningModel, 'HRTF');
  ctx.currentTime += 1;
  audio.gunshot({}, pos);
  assert.equal(panners.at(-1).panningModel, 'HRTF');
});

test('out-of-range steps and interrupted playback allocate no spatial nodes or queries', () => {
  const { audio, panners, ctx, rays, starts } = fixture();
  audio.footstep(new Vector3(30, 0, 0));
  ctx.state = 'interrupted';
  const pos = new Vector3(1, 0, 0);
  audio.gunshot({}, pos);
  audio.footstep(pos);
  assert.equal(audio.play('call', { kind: 'voice', pos }), null);
  assert.equal(starts.length + rays.length + panners.length, 0);
});
