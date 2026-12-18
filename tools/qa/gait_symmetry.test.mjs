// node --test tools/qa/gait_symmetry.test.mjs
// Limp detector for the third-person bot gait. Drives the shipped rig through each locomotion mode and
// compares the legs over the bot's own gait clock: a healthy gait repeats the left leg's curves on the
// right leg half a cycle later (sidesteps: the opposite sidestep's mirror image), keeps each planted
// boot still and puts both on the floor for the same share of the cycle.
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { characterTemplate } from './character_fixture.mjs';

const tpl = await characterTemplate();
const HZ = 120, BINS = 40, DEG = 180 / Math.PI;
const V = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);

function boots(ch) {
  const out = [[], []];
  ch.model.traverse((o) => {
    if (!o.isSkinnedMesh || o.layers.mask !== 1) return;
    const idx = o.geometry.attributes.skinIndex, wt = o.geometry.attributes.skinWeight;
    for (let i = 0; i < idx.count; i += 3) {
      const name = o.skeleton.bones[idx.getX(i)].name;
      if (wt.getX(i) > 0.5 && /Foot|Toe/.test(name)) out[/Left/.test(name) ? 0 : 1].push([o, i]);
    }
  });
  return out;
}
const _s = V();
function sole(verts) {
  let low = Infinity;
  for (const [o, i] of verts) low = Math.min(low, o.getVertexPosition(i, _s).applyMatrix4(o.matrixWorld).y);
  return low;
}
const at = (ch, k) => V().setFromMatrixPosition(ch.bones[k].matrixWorld);

/** Run a bot along `velocity(t)` (world, aim yaw 0 looks down -Z) and record both legs every frame. */
function drive({ velocity, yaw = () => 0, crouch = 0, seconds = 5 }) {
  const ch = tpl.instance(1);
  ch.stanceYaw = -30 / DEG;
  const bot = { position: V(), velocity: V(), alive: true, yaw: yaw(0), pitch: 0, crouch };
  ch.onSpawn(bot);
  ch.gaitPhase = 0.2;
  const feet = boots(ch), frames = [];
  for (let f = 0; f < seconds * HZ; f++) {
    const t = f / HZ;
    bot.velocity.copy(velocity(t));
    bot.yaw = yaw(t);
    bot.position.addScaledVector(bot.velocity, 1 / HZ);
    ch.update(1 / HZ, bot);
    ch.root.updateMatrixWorld(true);
    const hipLine = at(ch, 'rUp').sub(at(ch, 'lUp')).setY(0).normalize();
    const forward = V(hipLine.z, 0, -hipLine.x); // pelvis forward (right × up)
    frames.push({
      t, phase: ch.gaitPhase, root: bot.position.clone(),
      legs: ['l', 'r'].map((s, i) => {
        const hip = at(ch, s + 'Up'), knee = at(ch, s + 'Leg'), ankle = at(ch, s + 'Foot'), ball = at(ch, s + 'Toe');
        const thigh = knee.clone().sub(hip), shank = ankle.clone().sub(knee);
        return { ankle, ball, sole: sole(feet[i]), knee: thigh.angleTo(shank) * DEG, hip: Math.atan2(thigh.dot(forward), -thigh.y) * DEG };
      }),
    });
  }
  return frames;
}

// A boot is in support when its sole is on the floor and its heel or ball is (nearly) still.
function support(frames, i, s) {
  const a = frames[i].legs[s], b = frames[Math.max(0, i - 1)].legs[s];
  const v = Math.min(a.ankle.clone().sub(b.ankle).setY(0).length(), a.ball.clone().sub(b.ball).setY(0).length()) * HZ;
  return a.sole < 0.012 && v < 0.6;
}

/** Horizontal travel of the supporting point (heel while flat, ball once the heel lifts) per support. */
function slides(frames, from = 0) {
  const out = [];
  for (let s = 0; s < 2; s++) {
    const heelFlat = Math.min(...frames.map((f) => f.legs[s].ankle.y)) + 0.025;
    let run = 0;
    for (let i = from + 1; i < frames.length; i++) {
      if (!support(frames, i, s) || !support(frames, i - 1, s)) { if (run) out.push(run); run = 0; continue; }
      const k = frames[i].legs[s].ankle.y > heelFlat ? 'ball' : 'ankle';
      run += frames[i].legs[s][k].clone().sub(frames[i - 1].legs[s][k]).setY(0).length();
    }
  }
  return out;
}

/** Average both legs over the gait clock after the start-up transient. */
function cycle(frames, dir) {
  const acc = [0, 1].map(() => Array.from({ length: BINS }, () => ({ n: 0, knee: 0, hip: 0, reach: 0, on: 0 })));
  for (let i = 1.5 * HZ; i < frames.length; i++) {
    const f = frames[i], b = Math.floor(f.phase * BINS) % BINS;
    for (let s = 0; s < 2; s++) {
      const a = acc[s][b], leg = f.legs[s];
      a.n++; a.knee += leg.knee; a.hip += leg.hip; a.on += support(frames, i, s) ? 1 : 0;
      a.reach += leg.ankle.clone().sub(f.root).dot(dir);
    }
  }
  for (const side of acc) {
    for (const a of side) if (a.n) for (const k of ['knee', 'hip', 'reach', 'on']) a[k] /= a.n;
    for (let i = 0; i < BINS; i++) if (!side[i].n) side[i] = side[(i + 1) % BINS].n ? side[(i + 1) % BINS] : side[(i + BINS - 1) % BINS];
  }
  return acc;
}

const rms = (a, b, key, shift) => Math.sqrt(a.reduce((e, x, i) => e + (x[key] - b[(i + shift) % BINS][key]) ** 2, 0) / BINS);
// Circular centre of a leg's support.
function supportMid(side) {
  let x = 0, y = 0;
  side.forEach((b, i) => { const on = b.on > 0.5 ? 1 : 0; x += on * Math.cos(2 * Math.PI * i / BINS); y += on * Math.sin(2 * Math.PI * i / BINS); });
  return (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
}

function symmetry(frames, dir) {
  const [L, R] = cycle(frames, dir), h = BINS / 2;
  const duty = [L, R].map((side) => side.filter((b) => b.on > 0.5).length / BINS);
  return {
    knee: rms(L, R, 'knee', h), hip: rms(L, R, 'hip', h), reach: 100 * rms(L, R, 'reach', h),
    offset: ((supportMid(R) - supportMid(L)) % 1 + 1) % 1, duty,
    kneePeak: [L, R].map((side) => Math.max(...side.map((b) => b.knee))),
  };
}

const GAITS = [
  // name, velocity (m/s, world), crouch, swing knee range (deg)
  ['walk', V(0, 0, -1.2), 0, [55, 85]],
  ['slow walk', V(0, 0, -0.8), 0, [55, 85]],
  ['jog', V(0, 0, -2.0), 0, [70, 100]],
  ['run', V(0, 0, -3.3), 0, [80, 120]],
  ['sprint', V(0, 0, -5.5), 0, [80, 120]],
  ['crouch walk', V(0, 0, -1.2), 1, [100, 150]],
  ['backpedal', V(0, 0, 1.2), 0, [50, 85]],
  ['fast backpedal', V(0, 0, 2.4), 0, [60, 95]],
  ['crouch backpedal', V(0, 0, 1.0), 1, [100, 150]],
];

for (const [name, v, crouch, swing] of GAITS) {
  test(`${name}: both legs share one gait half a cycle apart`, () => {
    const frames = drive({ velocity: () => v, crouch });
    const m = symmetry(frames, v.clone().normalize());
    const report = `${name}: knee ${m.knee.toFixed(1)}° hip ${m.hip.toFixed(1)}° ankle path ${m.reach.toFixed(1)} cm offset ${m.offset.toFixed(2)} duty ${m.duty.map((d) => d.toFixed(2))}`;
    assert(m.knee < 4.5, 'knee curves differ (limp): ' + report);
    assert(m.hip < 3, 'hip curves differ (limp): ' + report);
    assert(m.reach < 2, 'one foot reaches further than the other: ' + report);
    assert(Math.abs(m.offset - 0.5) < 0.05, 'footfalls are not half a cycle apart: ' + report);
    assert(Math.abs(m.duty[0] - m.duty[1]) < 0.06, 'one foot stays down longer: ' + report);
    for (const peak of m.kneePeak) assert(peak > swing[0] && peak < swing[1], 'swing knee flexion out of range: ' + report);
    const slide = slides(frames, 1.5 * HZ);
    assert(slide.length > 4, name + ' never planted a boot');
    assert(Math.max(...slide) < 0.035, `${name}: planted boot slid ${(Math.max(...slide) * 100).toFixed(1)} cm`);
  });
}

for (const [name, speed, crouch] of [['sidestep', 1.4, 0], ['crouched sidestep', 1.2, 1], ['fast sidestep', 2.8, 0]]) {
  test(`${name}: left and right sidesteps mirror each other`, () => {
    const L = cycle(drive({ velocity: () => V(-speed, 0, 0), crouch }), V(-1, 0, 0));
    const R = cycle(drive({ velocity: () => V(speed, 0, 0), crouch }), V(1, 0, 0));
    // The left leg leading to the left should match the right leg leading to the right.
    let best = { knee: Infinity };
    for (let shift = 0; shift < BINS; shift++) {
      const m = { knee: 0, hip: 0, reach: 0 };
      for (const [a, b] of [[L[0], R[1]], [L[1], R[0]]]) for (const k in m) m[k] += rms(a, b, k, shift) ** 2 / 2;
      for (const k in m) m[k] = Math.sqrt(m[k]);
      if (m.knee < best.knee) best = m;
    }
    const report = `${name}: knee ${best.knee.toFixed(1)}° hip ${best.hip.toFixed(1)}° ankle path ${(100 * best.reach).toFixed(1)} cm`;
    assert(best.knee < 5 && best.hip < 4 && best.reach < 0.04, 'sidesteps are not mirror images: ' + report);
  });
}

test('starting, stopping and turning on the spot keep planted boots still and end square', () => {
  const ramp = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));
  const speed = (t) => 1.4 * ramp(t, 0.5, 0.9) * (1 - ramp(t, 2.6, 3.0));
  const frames = drive({ velocity: (t) => V(0, 0, -speed(t)), yaw: (t) => (t > 4 ? Math.PI / 2 : 0), seconds: 6.5 });
  const slide = slides(frames);
  assert(Math.max(...slide) < 0.04, `a planted boot skated ${(Math.max(...slide) * 100).toFixed(1)} cm`);
  // The turn on the spot is taken in steps: each boot leaves the floor at least once.
  for (let s = 0; s < 2; s++) assert(frames.some((f) => f.t > 4 && f.legs[s].sole > 0.02), 'turned on a planted boot');
  const last = frames.at(-1);
  for (const leg of last.legs) assert(Math.abs(leg.sole) < 0.02, 'a boot is off the floor after stopping');
  const width = last.legs[0].ankle.distanceTo(last.legs[1].ankle);
  assert(width > 0.12 && width < 0.5, 'unbalanced stance after stopping: ' + width.toFixed(2) + ' m');
});
