// node tools/qa/rpk_unwind_motion.mjs
// The wrist position can be exact while the glove twists the cuff shut.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';
import { measureGlove, surface } from './glove_surface.mjs';

const { g, equip, tap, move } = await inputFixture(['rpk', 'p226']);
const view = g.viewmodel;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const degrees = 180 / Math.PI;
function sample(rig) {
  view.viewCam.updateMatrixWorld(true);
  const { mesh, ik } = rig.fp, { hand, end, fo } = ik.L;
  // Compare the two skinning transforms in the same rest basis. Project
  // the relative rotation onto the forearm to exclude ordinary wrist bend.
  const skin = bone => {
    const bind = mesh.skeleton.boneInverses[mesh.skeleton.bones.indexOf(bone)];
    const matrix = new Matrix4().multiplyMatrices(bone.matrixWorld, bind);
    return new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(matrix));
  };
  const at = bone => new Vector3().setFromMatrixPosition(bone.matrixWorld);
  assert(at(end).distanceTo(at(hand)) < 0.0001, 'detached wrist');
  const axis = at(end).sub(at(fo)).normalize();
  const q = skin(hand).multiply(skin(end.parent).invert());
  const twist = 2 * Math.atan2(Math.abs(axis.dot(new Vector3(q.x, q.y, q.z))), Math.abs(q.w)) * degrees;
  return { twist, palm: hand.getWorldQuaternion(new Quaternion()) };
}

// At 60 Hz, 0.745 lands on the last held frame. Check both sides of the
// transition because a switch can freeze the hold or advance the return.
const contacts = [0.685, 0.745, 0.765];
const cases = [60, 240].flatMap(hz => [0, 0.745, 0.75, 0.765, 0.82].map(cancel => ({ hz, cancel })));
for (const cancel of contacts) cases.push({ hz: 60, cancel, laser: 'laser' });
for (const optic of ['reddot', 'acog']) cases.push({ hz: 60, cancel: 0.745, laser: 'laser', optic });
for (const { hz, cancel, laser, optic = 'holo' } of cases) {
  const primary = g.inventory[0];
  primary.setLoadout({ ...primary.loadout, laser, optic });
  const w = equip(), rig = view.rig;
  assert.equal(rig.weapon.loadout.laser, laser);
  assert.equal(rig.weapon.loadout.optic, optic);
  const tick = n => { for (let i = 0; i < n; i++) g.update(1 / hz); };
  tick(hz);
  w.ammo = 0;
  assert(w.reload());
  tick(Math.floor(hz * w.stateDur * (cancel || 0.8)));
  assert(view.reloading && rig.contactPose && !rig.fp.variant);
  let previous = sample(rig), peak = previous.twist, turn = 0, overlap = 0;
  const frames = Math.ceil(hz * (cancel ? 0.17 : w.stateDur * 0.12));
  if (cancel) tap('Digit2');
  for (let i = 0; i < frames; i++) {
    if (cancel && i === Math.round(0.05 * hz)) tap('Digit1');
    if (cancel) move(1);
    tick(1);
    assert.equal(g.slot, 0);
    const current = sample(rig);
    // A straight blend can keep the wrist attached but bury the glove.
    if (hz === 60 && contacts.includes(cancel)) {
      overlap = Math.max(overlap, measureGlove(rig, surface(rig), ['L']).overlap);
    }
    peak = Math.max(peak, current.twist);
    turn = Math.max(turn, current.palm.angleTo(previous.palm) * degrees * hz / 60);
    previous = current;
  }
  const label = optic + ' ' + hz + ' Hz ' + (laser ? 'laser ' : '') + (cancel ? 'reversal at ' + cancel : 'full return');
  console.log(label, 'peak axial twist', peak.toFixed(1), 'peak turn per 60 Hz interval', turn.toFixed(1));
  assert(overlap < 2, label + ' crossed the mesh by ' + overlap + ' mm');
  assert(peak < 80, label + ' cuff folded');
  assert(turn < (cancel ? 31 : 12), label + ' hand rotation jumped');
  if (cancel) assert(!view.holstering && !view.reloading && w.state === 'idle', label + ' failed to settle');
  assert.equal(rig.fp.cuffWeight, 0, label + ' sleeve failed to settle');
  for (const { bone, rest } of rig.fp.cuffPose) assert(bone.quaternion.equals(rest), label + ' left a twist behind');
}
