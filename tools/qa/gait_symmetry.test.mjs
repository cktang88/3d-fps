// node --test tools/qa/gait_symmetry.test.mjs
// Limp detector for the third-person bot gait. Drives the shipped rig through each locomotion mode and
// compares the legs over the bot's own gait clock: a healthy gait repeats the left leg's curves on the
// right leg half a cycle later (sidesteps: the opposite sidestep's mirror image), keeps each planted
// boot still and puts both on the floor for the same share of the cycle.
// The upper-body tests hold the trunk, head and rifle to published gait data (see the UPPER table).
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { LoadingManager, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { characterTemplate } from './character_fixture.mjs';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

const tpl = await characterTemplate();
{
  const { model } = WEAPONS.m4;
  const bytes = await readFile(new URL(`../../public/assets/models/fp/${model}.glb`, import.meta.url));
  const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
  const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
  tpl.gunModels = { src: { [model]: parseFP(gltf, model).gun } };
}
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
// The ankle's neutral (0°): shin vertical over a flat boot. The ankle → ball line of a boot standing flat
// (the idle's soles are level) pitches this far below the horizontal.
const flatBall = (() => {
  const ch = tpl.instance(1), bot = { position: V(), velocity: V(), alive: true, yaw: 0, pitch: 0, crouch: 0 };
  ch.onSpawn(bot);
  for (let i = 0; i < 30; i++) ch.update(1 / 60, bot);
  ch.root.updateMatrixWorld(true);
  return ['l', 'r'].map((s) => { const d = at(ch, s + 'Toe').sub(at(ch, s + 'Foot')); return Math.atan2(-d.y, Math.hypot(d.x, d.z)) * DEG; });
})();

/**
 * Run a bot along `velocity(t)` (world, aim yaw 0 looks down -Z) and record both legs every frame.
 * armed: carry an M4 (aimUp false = low ready); fire: shots per second; upper: record trunk, head and rifle.
 */
function drive({ velocity, yaw = () => 0, crouch = 0, seconds = 5, armed = false, aimUp = false, fire = 0, upper = false }) {
  const ch = tpl.instance(1);
  ch.stanceYaw = -30 / DEG;
  const weapon = armed ? { id: 'm4', stats: WEAPONS.m4, state: 'idle', stateTime: 0, stateDur: 1 } : undefined;
  const bot = { position: V(), velocity: V(), alive: true, yaw: yaw(0), pitch: 0, crouch, weapon, aimUp };
  ch.onSpawn(bot);
  if (armed) ch.attachWeapon(bot);
  ch.gaitPhase = 0.2;
  const feet = boots(ch), frames = [];
  let shot = 0;
  for (let f = 0; f < seconds * HZ; f++) {
    const t = f / HZ;
    bot.velocity.copy(velocity(t));
    bot.yaw = yaw(t);
    bot.position.addScaledVector(bot.velocity, 1 / HZ);
    if (fire && (shot -= 1 / HZ) <= 0) { ch.onFire(bot); shot += 1 / fire; }
    ch.update(1 / HZ, bot);
    ch.root.updateMatrixWorld(true);
    const hipLine = at(ch, 'rUp').sub(at(ch, 'lUp')).setY(0).normalize();
    const forward = V(hipLine.z, 0, -hipLine.x); // pelvis forward (right × up)
    frames.push({
      t, phase: ch.gaitPhase, root: bot.position.clone(), hipLine,
      legs: ['l', 'r'].map((s, i) => {
        const hip = at(ch, s + 'Up'), knee = at(ch, s + 'Leg'), ankle = at(ch, s + 'Foot'), ball = at(ch, s + 'Toe');
        const thigh = knee.clone().sub(hip), shank = ankle.clone().sub(knee);
        return {
          ankle, ball, sole: sole(feet[i]), knee: thigh.angleTo(shank) * DEG, hip: Math.atan2(thigh.dot(forward), -thigh.y) * DEG,
          footX: V().setFromMatrixColumn(ch.bones[s + 'Foot'].matrixWorld, 0).normalize(), // lateral (Mixamo foot X points right)
          shinX: V().setFromMatrixColumn(ch.bones[s + 'Leg'].matrixWorld, 0).normalize(), // the knee's hinge axis
          plantar: 90 - flatBall[i] - shank.angleTo(ball.clone().sub(ankle)) * DEG, // ankle: + plantarflexed from neutral
        };
      }),
      up: upper ? upperBody(ch, bot) : null,
    });
  }
  return frames;
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const lineYaw = (l, r) => Math.atan2(-(r.z - l.z), r.x - l.x); // yaw of a left → right line, 0 along +X
/** Trunk, head and rifle angles (degrees, about the aim) for one frame. */
function upperBody(ch, bot) {
  const lArm = at(ch, 'lArm'), rArm = at(ch, 'rArm'), hips = at(ch, 'hips');
  const head = ch.bones.head.matrixWorld.elements, chest = ch.bones.spine2.matrixWorld.elements;
  const face = V(head[8], head[9], head[10]).normalize(); // Mixamo head +Z
  const bore = V().setFromMatrixColumn(ch.weaponObj.matrixWorld, 2).normalize().negate();
  const mid = lArm.clone().add(rArm).multiplyScalar(0.5).sub(hips);
  const aimF = V(-Math.sin(bot.yaw), 0, -Math.cos(bot.yaw));
  return {
    pelvis: wrap(lineYaw(at(ch, 'lUp'), at(ch, 'rUp')) - bot.yaw) * DEG,
    shoulders: wrap(lineYaw(lArm, rArm) - bot.yaw) * DEG,
    chest: wrap(Math.atan2(chest[8], chest[10]) - bot.yaw - Math.PI) * DEG, // chest forward is +Z in the rig
    // Shoulder girdle roll from the chest's left axis (Mixamo +X), + = the left shoulder dips. (The line
    // between the shoulder joints also carries the arms' reach onto the rifle.)
    roll: -Math.asin(chest[1] / Math.hypot(chest[0], chest[1], chest[2])) * DEG,
    headYaw: wrap(Math.atan2(face.x, face.z) - bot.yaw - Math.PI) * DEG, headPitch: Math.asin(face.y) * DEG,
    lean: Math.atan2(mid.dot(aimF), mid.y) * DEG, // pelvis → shoulder midpoint against vertical
    gunYaw: wrap(Math.atan2(-bore.x, -bore.z) - bot.yaw) * DEG, gunPitch: Math.asin(bore.y) * DEG,
    gaitGun: ch.gu ? Math.hypot(ch.gu.gunYaw, ch.gu.gunPitch) * DEG : 0,
  };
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

// ---------------------------------------------------------------- upper body
// Semi-amplitudes (degrees) of a rifleman at low ready, from:
//  - shoulder (thorax) yaw: Pontzer et al. 2009, J Exp Biol 212:523 — peak-to-peak 8.1° walking 1.5 m/s,
//    running 3 m/s 23.8° with free arms, 17.5° with weighted arms, 35.7° with the arms held to the chest;
//    pelvis-to-shoulder phase difference 149° walking, 94° running (74-158° across conditions). Arellano &
//    Kram 2014: without arm swing the shoulders turn 10-44% more. A rifle ties both arms to ~3.5 kg in front.
//  - roll (shoulders dipping to the stance side): CMU cycles in super-shot's stride.js, ±1.7° walking, ±2.9°
//    running.
//  - forward trunk lean: 7.3 ± 3.6° self-selected at 3.4 m/s (Teng & Powers 2014), more when sprinting.
//  - head: yaw 5-6° peak to peak walking or running, well under the shoulders (Pontzer 2009); head pitch
//    compensates vertical bob to hold the gaze (Pozzo et al. 1990, Hirasaki et al. 1999).
const UPPER = [
  // name, velocity, crouch, shoulder yaw, shoulder roll, trunk lean (all low ready)
  ['walk', V(0, 0, -1.2), 0, [2.5, 6], [1, 3], [1, 8]],
  ['jog', V(0, 0, -2.0), 0, [3, 8], [1.2, 3.5], [3, 10]],
  ['run', V(0, 0, -3.3), 0, [5, 12], [2, 4.5], [5, 12]],
  ['sprint', V(0, 0, -5.5), 0, [6, 14], [1.5, 5], [10, 18]],
  ['crouch walk', V(0, 0, -1.2), 1, [1, 5], [0.5, 3], null],
  ['sidestep', V(1.4, 0, 0), 0, [1, 6], [0.8, 4], null],
  ['backpedal', V(0, 0, 1.2), 0, [1.5, 6], [0.8, 3], null],
];
const UKEYS = ['pelvis', 'shoulders', 'chest', 'roll', 'headYaw', 'headPitch', 'lean', 'gunYaw', 'gunPitch'];
function upperCycle(frames) {
  const acc = Array.from({ length: BINS }, () => Object.fromEntries([['n', 0], ...UKEYS.map((k) => [k, 0])]));
  for (let i = 1.5 * HZ; i < frames.length; i++) {
    const a = acc[Math.floor(frames[i].phase * BINS) % BINS];
    a.n++; for (const k of UKEYS) a[k] += frames[i].up[k];
  }
  const curve = {};
  for (const k of UKEYS) {
    curve[k] = acc.map((a) => (a.n ? a[k] / a.n : NaN));
    for (let i = 0; i < BINS; i++) if (!Number.isFinite(curve[k][i])) curve[k][i] = curve[k][(i + 1) % BINS];
  }
  return curve;
}
const semi = (c) => (Math.max(...c) - Math.min(...c)) / 2;
const mean = (c) => c.reduce((s, x) => s + x, 0) / c.length;
/** k-th harmonic over the cycle: c ≈ amp · cos(2πk(φ − ph)). */
function harmonic(c, k = 1) {
  let a = 0, b = 0;
  c.forEach((x, i) => { const t = 2 * Math.PI * k * (i + 0.5) / c.length; a += x * Math.cos(t); b += x * Math.sin(t); });
  return { amp: 2 * Math.hypot(a, b) / c.length, ph: Math.atan2(b, a) / (2 * Math.PI * k) };
}
const cycDist = (a, b) => { const d = (((a - b) % 1) + 1) % 1; return Math.min(d, 1 - d); };
// Left/right sameness of an odd channel (yaw, roll): x(φ) = −x(φ + ½).
const oddRms = (c) => { const m = mean(c); return Math.sqrt(c.reduce((e, x, i) => e + ((x - m) + (c[(i + BINS / 2) % BINS] - m)) ** 2, 0) / BINS / 4); };
const wobble = (frames) => {
  const f = frames.slice(1.5 * HZ).map((x) => x.up), my = mean(f.map((u) => u.gunYaw)), mp = mean(f.map((u) => u.gunPitch));
  return Math.sqrt(f.reduce((e, u) => e + (u.gunYaw - my) ** 2 + (u.gunPitch - mp) ** 2, 0) / f.length);
};

for (const [name, v, crouch, yawR, rollR, leanR] of UPPER) {
  test(`${name}: shoulders turn against the pelvis, dip over the stance leg and steady when aiming`, () => {
    const low = drive({ velocity: () => v, crouch, armed: true, upper: true });
    const aim = drive({ velocity: () => v, crouch, armed: true, aimUp: true, upper: true });
    const c = upperCycle(low), ca = upperCycle(aim), [L] = cycle(low, v.clone().normalize());
    const yaw = semi(c.shoulders), roll = semi(c.roll), yawAim = semi(ca.shoulders);
    const pel = harmonic(c.pelvis), ch = harmonic(c.chest), rl = harmonic(c.roll);
    const opposed = cycDist(ch.ph, pel.ph) * 360;
    const r = (x) => x.toFixed(1);
    const report = `${name}: shoulder yaw ±${r(yaw)}° (aiming ±${r(yawAim)}°) vs pelvis ±${r(semi(c.pelvis))}° at ${opposed.toFixed(0)}°, roll ±${r(roll)}°, `
      + `head yaw ±${r(semi(c.headYaw))}° pitch ±${r(semi(c.headPitch))}°, lean ${r(mean(c.lean))}°, gun yaw ±${r(semi(c.gunYaw))}°, wobble ${wobble(low).toFixed(2)}° (aiming ${wobble(aim).toFixed(2)}°)`;
    assert(yaw > yawR[0] && yaw < yawR[1], 'shoulder yaw out of the reference range: ' + report);
    assert(roll > rollR[0] && roll < rollR[1], 'shoulder roll out of the reference range: ' + report);
    // Turning against the pelvis (antiphase leads by up to 80°), never with it.
    assert(opposed > 100 && opposed < 175, 'shoulders do not counter-rotate the pelvis: ' + report);
    // The dip follows the stance leg: left shoulder lowest at the left foot's mid-support.
    assert(cycDist(rl.ph, supportMid(L)) < 0.12, `shoulder dip not over the stance leg (dip at ${rl.ph.toFixed(2)}, left mid-support ${supportMid(L).toFixed(2)}): ` + report);
    assert(oddRms(c.chest) < 1 && oddRms(c.roll) < 0.8, `trunk motion differs between left and right steps (yaw ${r(oddRms(c.chest))}°, roll ${r(oddRms(c.roll))}°): ` + report);
    // A shouldered rifle steadies the trunk but does not freeze it.
    assert(yawAim < 0.85 * yaw && yawAim > 0.4 * yaw, 'aiming should steady the shoulders: ' + report);
    // Head: stabilised against the trunk's rotation.
    assert(semi(c.headYaw) < 0.4 * yaw && semi(ca.headYaw) < 0.4 * yawAim + 0.3 && semi(c.headPitch) < 1.5, 'head not stabilised: ' + report);
    if (leanR) assert(mean(c.lean) > leanR[0] && mean(c.lean) < leanR[1], 'trunk lean out of range: ' + report);
    // Rifle: the arms absorb most of the trunk's turn (the sprint carry, slung across the chest, swings
    // more); shouldered, the muzzle nearly stops.
    assert(semi(c.gunYaw) < (name === 'sprint' ? 0.75 : 0.6) * yaw, 'the rifle swings with the trunk: ' + report);
    assert(wobble(low) > 0.2 && wobble(low) < (name === 'sprint' ? 6 : 3), 'muzzle wobble out of bounds: ' + report);
    assert(wobble(aim) < 0.35 * wobble(low), 'aiming should steady the muzzle: ' + report);
  });
}

test('trunk leans further forward with speed', () => {
  const lean = (z) => mean(upperCycle(drive({ velocity: () => V(0, 0, z), armed: true, upper: true })).lean);
  const walk = lean(-1.2), run = lean(-3.3), sprint = lean(-5.5);
  assert(walk < run && run < sprint, `lean walk ${walk.toFixed(1)}° run ${run.toFixed(1)}° sprint ${sprint.toFixed(1)}°`);
});

test('running muzzle traces a figure-8 at low ready and holds still while firing', () => {
  const c = upperCycle(drive({ velocity: () => V(0, 0, -3.3), armed: true, upper: true }));
  // Yaw swings once per stride, pitch dips once per step: a 1:2 Lissajous figure.
  assert(harmonic(c.gunYaw, 1).amp > 2 * harmonic(c.gunYaw, 2).amp, 'muzzle yaw not once per stride');
  assert(harmonic(c.gunPitch, 2).amp > 2 * harmonic(c.gunPitch, 1).amp, 'muzzle pitch not once per step');
  const firing = drive({ velocity: () => V(0, 0, -3.3), armed: true, aimUp: true, fire: 8, upper: true });
  const sway = Math.max(...firing.slice(2 * HZ).map((f) => f.up.gaitGun));
  assert(sway < 0.1, `gait sway on the rifle while firing: ${sway.toFixed(2)}°`);
});

// ---------------------------------------------------------------- feet
// User report: "bots feet look like ducks feet ... all splayed out and flapping". References:
//  - foot progression angle (planted foot against the line of travel), adults walking: mean ~+5 to +10°
//    toe-out, range about -3..+20° (Staheli et al. 1985, J Bone Joint Surg Am 67:39); it narrows as the
//    pace rises (runners land close to the line of travel).
//  - swing: the foot travels rigidly with the shin about the ankle's hinge; it neither spins about the
//    vertical nor rolls about its length (the boots here twisted up to 150° before the fix).
//  - ankle (sagittal, from standing neutral): walking ~10° dorsiflexion in late stance to ~15-20°
//    plantarflexion after push-off (Perry & Burnfield, Gait Analysis, 2010); running ~20° dorsiflexion at
//    mid-stance to ~25-30° plantarflexion at toe-off (Novacheck 1998, Gait Posture 7:77). The source cycles
//    are a rifleman's flexed-knee walk: the shin leans ~25° over the flat boot before the heel lifts, so
//    they sit ~15° more dorsiflexed than an upright walk, inside the ~40° a loaded ankle allows. The bounds
//    catch a boot slapping or pointing (the old retarget) rather than grade the push-off.
const yawOfX = (x) => Math.atan2(-x.x, -x.z); // heading of a lateral axis (+ = turned left)
/** Per boot over the cycle; toe-out against `travelYaw` (null: against the pelvis, frame by frame). */
function feetCycle(frames, travelYaw) {
  const out = [0, 1].map(() => ({ stance: [], swingYaw: [], swingRoll: [], twist: 0, plantar: [] }));
  for (let i = 1.5 * HZ; i < frames.length; i++) {
    for (let s = 0; s < 2; s++) {
      const leg = frames[i].legs[s], o = out[s], sgn = s ? -1 : 1;
      const ref = travelYaw === null ? yawOfX(frames[i].hipLine) : yawOfX(V(Math.cos(travelYaw), 0, -Math.sin(travelYaw)));
      const toeOut = sgn * wrap(yawOfX(leg.footX) - ref) * DEG;
      const roll = -sgn * Math.asin(leg.footX.y) * DEG; // + = outer edge up
      if (support(frames, i, s)) o.stance.push({ toeOut, roll });
      else if (!support(frames, i - 1, s) && i + 1 < frames.length && !support(frames, i + 1, s)) {
        o.swingYaw.push(toeOut); o.swingRoll.push(roll);
        o.twist = Math.max(o.twist, leg.footX.angleTo(leg.shinX) * DEG); // the free boot off the ankle's hinge
      }
      o.plantar.push(leg.plantar);
    }
  }
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const rng = (a) => (a.length ? Math.max(...a) - Math.min(...a) : 0);
  return out.map((o) => ({
    toeOut: med(o.stance.map((x) => x.toeOut)), stanceRoll: med(o.stance.map((x) => x.roll)),
    swingYaw: rng(o.swingYaw), swingRoll: rng(o.swingRoll), twist: o.twist,
    dorsi: -Math.min(...o.plantar), plantar: Math.max(...o.plantar),
  }));
}
const FEET = [
  // name, velocity, crouch, planted toe-out, dorsiflexion, plantarflexion (degrees)
  ['walk', V(0, 0, -1.2), 0, [3, 10], [5, 35], [0, 30]],
  ['slow walk', V(0, 0, -0.8), 0, [2, 11], [5, 35], [0, 30]],
  ['jog', V(0, 0, -2.0), 0, [0, 10], [10, 42], [0, 40]],
  ['run', V(0, 0, -3.3), 0, [0, 9], [10, 42], [5, 40]],
  ['sprint', V(0, 0, -5.5), 0, [0, 9], [10, 42], [5, 40]],
  ['crouch walk', V(0, 0, -1.2), 1, [3, 12], null, null], // (a squatting walk: the shin folds far over the boot)
  ['backpedal', V(0, 0, 1.2), 0, [0, 12], [5, 35], [0, 35]],
];
for (const [name, v, crouch, toeR, dorsiR, plantarR] of FEET) {
  test(`${name}: boots point along the line of travel, swing on the ankle's hinge and roll heel to toe`, () => {
    const frames = drive({ velocity: () => v, crouch });
    const travel = v.z > 0 ? 0 : Math.atan2(-v.x, -v.z); // (a backpedal against the body's forward)
    const sides = feetCycle(frames, travel), r = (x) => x.toFixed(1);
    const report = `${name}: ` + sides.map((m, s) => `${s ? 'R' : 'L'} toe-out ${r(m.toeOut)}° stance roll ${r(m.stanceRoll)}° swing yaw ${r(m.swingYaw)}° roll ${r(m.swingRoll)}° off-hinge ${r(m.twist)}° ankle ${r(m.dorsi)}° dorsi..${r(m.plantar)}° plantar`).join('; ');
    for (const m of sides) {
      assert(m.toeOut > toeR[0] && m.toeOut < toeR[1], 'planted boot splayed (duck feet) or turned in: ' + report);
      assert(Math.abs(m.stanceRoll) < 4, 'planted boot on its edge: ' + report);
      assert(m.swingYaw < 35 && m.swingRoll < 25 && m.twist < 35, 'swinging boot flaps: ' + report);
      if (dorsiR) assert(m.dorsi > dorsiR[0] && m.dorsi < dorsiR[1] && m.plantar > plantarR[0] && m.plantar < plantarR[1], 'ankle out of range: ' + report);
    }
    assert(Math.abs(sides[0].toeOut - sides[1].toeOut) < 3, 'one boot splays more than the other: ' + report);
  });
}

test('sidestepping boots swing on the ankle\'s hinge, planted flat and pointing ahead', () => {
  for (const [name, v, crouch] of [['sidestep', V(1.4, 0, 0), 0], ['sidestep left', V(-1.4, 0, 0), 0], ['crouched sidestep', V(1.2, 0, 0), 1], ['fast sidestep', V(2.8, 0, 0), 0]]) {
    const sides = feetCycle(drive({ velocity: () => v, crouch }), null), r = (x) => x.toFixed(1); // (toe-out against the pelvis)
    const report = `${name}: ` + sides.map((m, s) => `${s ? 'R' : 'L'} toe-out ${r(m.toeOut)}° stance roll ${r(m.stanceRoll)}° swing roll ${r(m.swingRoll)}° off-hinge ${r(m.twist)}°`).join('; ');
    for (const m of sides) {
      assert(m.toeOut > -8 && m.toeOut < 25, 'planted boot splayed: ' + report);
      // (The crouched sidestep's trailing knee turns in ~40° over its still-level boot as it lifts.)
      assert(Math.abs(m.stanceRoll) < 4 && m.swingRoll < 25 && m.twist < 50, 'boot rolls or flaps: ' + report);
    }
  }
});

test('standing bots plant both boots flat, about shoulder width apart, toes turned out a little', () => {
  for (const crouch of [0, 1]) {
    const f = drive({ velocity: () => V(), crouch, seconds: 2 }).at(-1), [l, r] = f.legs;
    const right = V(1, 0, 0).applyAxisAngle(V(0, 1, 0), -30 / DEG), pelvisYaw = yawOfX(right); // (stanceYaw -30°)
    const out = [l, r].map((leg, s) => (s ? -1 : 1) * wrap(yawOfX(leg.footX) - pelvisYaw) * DEG);
    const roll = [l, r].map((leg, s) => -(s ? -1 : 1) * Math.asin(leg.footX.y) * DEG);
    const width = r.ankle.clone().sub(l.ankle).dot(right); // ankle centres, across the body
    const report = `${crouch ? 'crouched' : 'standing'}: toe-out ${out.map((x) => x.toFixed(1))}° roll ${roll.map((x) => x.toFixed(1))}° ankles ${(width * 100).toFixed(0)} cm apart`;
    for (const x of out) assert(x > -3 && x < 15, 'standing boot splayed or turned in: ' + report);
    for (const x of roll) assert(Math.abs(x) < 4, 'standing boot on its edge: ' + report);
    if (!crouch) assert(width > 0.25 && width < 0.45, 'stance not about shoulder width: ' + report);
  }
});
