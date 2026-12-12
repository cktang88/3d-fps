// node tools/qa/smg_grip_motion.mjs
// Exercise the actual support glove, including the optional grip meshes, at
// both ends of the animation. A detached or stationary hand must also fail.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Quaternion, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { measureGlove, surface } from './glove_surface.mjs';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, tap } = await inputFixture(['mp5', 'vss']);
const view = g.viewmodel, camera = view.viewCam;
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };
let contactSamples = 0, transitions = 0, steps = 0;
let worstGap = 0, worstDepth = 0, largestStep = 0, largestTurn = 0;

function checkRest(rig, label) {
  camera.updateMatrixWorld(true);
  const { overlap, gaps } = measureGlove(rig, surface(rig), ['L']);
  assert(overlap < 1, label + ' glove buried at rest by ' + overlap.toFixed(2) + ' mm');
  assert(Math.max(...gaps) < 4, label + ' detached fingertip at rest');
  worstGap = Math.max(worstGap, ...gaps);
  contactSamples++;
}

function checkMotion(w, rig, label, mode) {
  const { hand, end } = rig.fp.ik.L;
  const wrist = new Vector3(), previous = new Vector3(), turn = new Quaternion(), last = new Quaternion();
  const near = new Vector3(), home = hand.getWorldPosition(new Vector3());
  rig.root.worldToLocal(home).multiplyScalar(1000 * rig.scale);
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  tick(1);
  assert.equal(w.reloadType, mode);
  const lateReach = mode === 'empty' && w.id === 'mp5';
  const phases = lateReach ? [0.017, 0.052, 0.083, 0.865, 0.882] : [0.017, 0.055, 0.68, 0.723, 0.77];
  let phase = 0, away = 0, tracking = false;
  for (let i = 0; i < 300 && w.state === 'reload'; i++) {
    const u = w.stateTime / w.stateDur;
    if (u < 0.12 || (u > 0.62 && u < 0.92)) {
      camera.updateMatrixWorld(true);
      hand.getWorldPosition(wrist);
      assert(wrist.distanceTo(end.getWorldPosition(near)) < 0.0001, label + ' detached wrist');
      rig.root.worldToLocal(wrist).multiplyScalar(1000 * rig.scale);
      hand.getWorldQuaternion(turn);
      if (u < 0.12) away = Math.max(away, wrist.distanceTo(home));
      if (tracking) {
        const step = wrist.distanceTo(previous), angle = turn.angleTo(last) * 180 / Math.PI;
        assert(step < 42 && angle < 22, label + ' sudden wrist movement at ' + u.toFixed(3));
        largestStep = Math.max(largestStep, step);
        largestTurn = Math.max(largestTurn, angle);
        steps++;
      }
      previous.copy(wrist);
      last.copy(turn);
      tracking = true;
      if (phase < phases.length && u >= phases[phase]) {
        const { overlap } = measureGlove(rig, surface(rig), ['L']);
        assert(overlap < 4, `${label} at ${u.toFixed(3)} overlap ${overlap.toFixed(2)} mm`);
        worstDepth = Math.max(worstDepth, overlap);
        transitions++;
        phase++;
      }
    } else tracking = false;
    tick(1);
  }
  assert.equal(phase, phases.length);
  assert(away > 110, label + ' glove did not leave its resting pose');
  assert.equal(w.state, 'idle');
  tick(35);
  checkRest(rig, label + ' return');
}

// Interrupt at the close-up, then check the visible glove vertices rather
// than just the wrist, which can already be offscreen at this point.
function checkExit(slot, hz) {
  const w = equip(slot), { mesh } = view.rig.fp;
  const indices = mesh.geometry.attributes.skinIndex;
  const glove = [];
  for (let i = 0; i < indices.count; i++) {
    if (/^(Hand|Bone)_L/.test(mesh.skeleton.bones[indices.getX(i)].name)) glove.push(i);
  }
  const p = new Vector3();
  function visible() {
    camera.updateMatrixWorld(true);
    mesh.skeleton.update();
    let count = 0;
    for (const i of glove) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1) count++;
    }
    return count;
  }
  tick(80);
  w.ammo--;
  tap('KeyR');
  g.update(1 / hz);
  const time = 0.46 * w.stateDur - w.stateTime;
  const n = Math.ceil(time * hz);
  for (let i = 0; i < n; i++) g.update(time / n);
  assert.equal(w.state, 'reload');
  const initial = visible(), label = w.id + ' ' + hz + ' Hz';
  assert(initial > 1000, label + ' missing close-up glove');
  let count = initial;
  tap(slot ? 'Digit1' : 'Digit2');
  for (let i = 1; i <= hz / 4; i++) {
    g.update(1 / hz);
    if (g.slot !== slot) break;
    count = visible();
    if (i / hz < 0.06) assert(count > initial * 0.5, label + ' glove vanished on slot switch');
  }
  assert.equal(g.slot, 1 - slot);
  assert(count < initial * 0.05, label + ' outgoing glove remained on screen');
}

for (const [slot, w] of g.inventory.entries()) {
  const base = w.loadout;
  const configurations = [undefined, 'agrip', 'vgrip'].flatMap(underbarrel =>
    [undefined, 'laser'].map(laser => ({ underbarrel, laser })));
  configurations.push({ magazine: 'extmag' });
  for (const variant of configurations) {
    w.setLoadout({ ...base, ...variant });
    equip(slot);
    tick(80);
    const rig = view.rig, label = [w.id, ...Object.values(variant)].filter(Boolean).join('/');
    checkRest(rig, label);
    for (const mode of ['tac', 'empty']) checkMotion(w, rig, label + ' ' + mode, mode);
  }
  w.setLoadout(base);
  for (const hz of [30, 60, 120]) checkExit(slot, hz);
}
console.log(`${contactSamples} rest poses and ${transitions} transition samples. Maximum fingertip gap ${worstGap.toFixed(2)} mm, overlap ${worstDepth.toFixed(2)} mm.`);
console.log(`${steps} wrist steps at 60 Hz. Largest movement ${largestStep.toFixed(1)} mm and turn ${largestTurn.toFixed(1)} degrees.`);
