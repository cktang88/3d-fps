// node tools/qa/vss_cuff_motion.mjs
// A wrist can line up while the triangles joining the glove and cuff fold.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';
import { measureGlove, surface } from './glove_surface.mjs';

// Maximum change in a triangle corner, in degrees, for each fitted cuff.
const limits = {
  vss: { plain: 45, agrip: 45, vgrip: 45 },
  ak: { plain: 60, agrip: 78, vgrip: 40 },
  rpk: { plain: 60, bipod: 60, vgrip: 40 },
  m24: { plain: 75, bipod: 75 },
  mp5: { plain: 40 },
};
const { g, equip, tap } = await inputFixture(Object.keys(limits));
const view = g.viewmodel;
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
function advance(n) {
  for (let i = 0; i < n; i++) g.update(1 / 60);
  view.viewCam.updateMatrixWorld(true);
}
function corners([a, b, c]) {
  const ab = b.clone().sub(a), bc = c.clone().sub(b), ca = a.clone().sub(c);
  return [ab.angleTo(bc), bc.angleTo(ca), ca.angleTo(ab)];
}
function check(rig, grid, label, limit) {
  const { gaps, overlap } = measureGlove(rig, grid, ['L']);
  const maxGap = rig.stats.id === 'vss' ? 4 : 3;
  assert(overlap < 1 && Math.max(...gaps) < maxGap, label + ' resting contact');
  checkSeam(rig, label, limit);
}
function checkSeam(rig, label, limit) {
  const { mesh } = rig.fp;
  const { index, attributes: { position, skinIndex } } = mesh.geometry;
  // The export stores the dominant weight first. Sample faces crossing
  // from the little finger metacarpal onto the last forearm twist bone.
  const joint = i => mesh.skeleton.bones[skinIndex.getX(i)].name;
  let faces = 0, worst = 0;
  for (let i = 0; i < index.count; i += 3) {
    const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    const bones = ids.map(joint);
    if (!bones.includes('Bone_L016') || !bones.includes('BoneTwist_01L')) continue;
    const rest = corners(ids.map(j => new Vector3().fromBufferAttribute(position, j)));
    const posed = corners(ids.map(j => mesh.getVertexPosition(j, new Vector3())));
    for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(rest[k] - posed[k]) * 180 / Math.PI);
    faces++;
  }
  assert(faces >= 20, label + ' missing cuff seam');
  assert(worst < limit, label + ' corner changed ' + worst.toFixed(1) + ' degrees, limit ' + limit);
  console.log(label, faces, 'faces, max angle change', worst.toFixed(1), 'degrees');
}
// The thumb web and adjacent palm can fold in half even when the cuff stays straight.
function checkCompression(rig, label, includePalm = false) {
  const { mesh } = rig.fp;
  const { index, attributes: { position, skinIndex } } = mesh.geometry;
  const { bones, boneInverses } = mesh.skeleton;
  // The exported rest coordinates include the armature scale.
  const scale = new Vector3().setFromMatrixScale(boneInverses[bones.indexOf(rig.fp.ik.L.fo)]);
  const inPatch = i => {
    const name = bones[skinIndex.getX(i)].name;
    return name === 'Bone_L020' || (includePalm && (name === 'Hand_L' || name === 'Bone_L016'));
  };
  const a = new Vector3(), b = new Vector3();
  let count = 0, worst = 0;
  for (let i = 0; i < index.count; i += 3) {
    for (let j = 0; j < 3; j++) {
      const p = index.getX(i + j), q = index.getX(i + (j + 1) % 3);
      if (!inPatch(p) || !inPatch(q)) continue;
      a.fromBufferAttribute(position, p).multiply(scale);
      b.fromBufferAttribute(position, q).multiply(scale);
      const rest = a.distanceTo(b);
      const posed = mesh.getVertexPosition(p, a).distanceTo(mesh.getVertexPosition(q, b));
      worst = Math.max(worst, rest / posed);
      count++;
    }
  }
  assert(count > (includePalm ? 1500 : 100) && worst > 0 && worst < 2, label + ' edge compression ' + worst.toFixed(2));
  console.log(label, 'edge compression', worst.toFixed(2));
}
function inspect(slot, label, limit) {
  const w = equip(slot);
  advance(85);
  const rig = view.rig, grid = surface(rig);
  assert.equal(Boolean(rig.fp.variant), w.loadout.underbarrel === 'vgrip', label + ' bind pose');
  check(rig, grid, label + ' idle', limit);
  tap('KeyI');
  advance(1);
  for (const phase of [0.32, 0.65]) {
    for (let i = 0; i < 180 && w.state === 'inspect' && view.inspectT < phase; i++) advance(1);
    assert(w.state === 'inspect' && Math.abs(view.inspectT - phase) < 0.02, label);
    check(rig, grid, label + ' inspect ' + phase, limit);
  }
  for (let i = 0; i < 180 && w.state === 'inspect'; i++) advance(1);
  assert.equal(w.state, 'idle', label);
  if (w.id !== 'mp5') return;
  advance(35);
  // The deepest fold appeared just as the hand rolled through the close-up.
  // Sample both approaches, the handoff and the return to the original fit.
  for (const mode of ['tac', 'empty']) {
    w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
    tap('KeyR');
    advance(1);
    assert.equal(w.reloadType, mode);
    for (const phase of mode === 'tac' ? [0.60, 0.63] : [0.56, 0.573, 0.586]) {
      for (let i = 0; i < 180 && w.state === 'reload' && w.stateTime < phase * w.stateDur; i++) advance(1);
      assert(w.state === 'reload' && Math.abs(w.stateTime / w.stateDur - phase) < 0.01, label);
      checkSeam(rig, label + ' ' + mode + ' ' + phase, 35);
    }
    if (mode === 'tac') {
      // Sample the same part of the return even if the animation is retimed.
      for (const phase of [0.684, 0.693, 0.702]) {
        const tick = Math.round(phase * w.stateDur * 60);
        advance(tick - Math.round(w.stateTime * 60));
        assert(w.state === 'reload' && Math.abs(w.stateTime * 60 - tick) < 0.01, label);
        checkCompression(rig, label + ' tac ' + tick);
      }
    }
    for (let i = 0; i < 180 && w.state === 'reload'; i++) advance(1);
    assert.equal(w.state, 'idle', label);
    advance(35);
    checkSeam(rig, label + ' ' + mode + ' return', limit);
  }
}
for (const [slot, w] of g.inventory.entries()) {
  const base = w.loadout;
  for (const [variant, limit] of Object.entries(limits[w.id])) {
    const underbarrel = variant === 'plain' ? undefined : variant;
    for (const laser of [undefined, 'laser']) {
      w.setLoadout({ ...base, underbarrel, laser });
      inspect(slot, [w.id, variant, laser].filter(Boolean).join('/'), limit);
    }
  }
  // The two angled MP5 poses differ at the palm and thumb.
  if (w.id !== 'mp5') continue;
  for (const laser of [undefined, 'laser']) {
    w.setLoadout({ ...base, underbarrel: 'agrip', laser });
    equip(slot);
    advance(85);
    const name = laser ? 'mp5/agrip/laser' : 'mp5/agrip';
    checkSeam(view.rig, name + ' idle', 70);
    for (const [mode, phase] of [['tac', 0.632], ['empty', 0.573]]) {
      w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
      tap('KeyR');
      advance(1);
      const tick = Math.round(phase * w.stateDur * 60);
      advance(tick);
      const label = name + '/' + mode + '/' + tick;
      assert(w.state === 'reload' && w.reloadType === mode && Math.round(w.stateTime * 60) === tick, label);
      checkSeam(view.rig, label, 35);
      if (mode === 'tac') {
        const returning = Math.round(0.763 * w.stateDur * 60);
        advance(returning - tick);
        assert.equal(Math.round(w.stateTime * 60), returning, name);
        checkSeam(view.rig, name + ' tac return ' + returning, 65);
      }
      advance(120);
      assert.equal(w.state, 'idle', label);
    }
    if (laser) {
      // The thumb web folded just before the returning palm
      // fills the lower edge at 40°. Include the skin on both sides of the seam.
      const fov = g.settings.viewmodelFov;
      for (const angle of [40, 52, 70]) {
        g.settings.viewmodelFov = angle;
        advance(85);
        w.ammo = w.stats.mag - 2;
        tap('KeyR');
        advance(1);
        const first = Math.round(0.675 * w.stateDur * 60);
        const last = Math.round(0.746 * w.stateDur * 60);
        advance(first - 1);
        for (let tick = first; tick <= last; tick++) {
          advance(1);
          assert(w.state === 'reload' && w.reloadType === 'tac' && Math.round(w.stateTime * 60) === tick, name);
          checkCompression(view.rig, name + ' ' + angle + '° tac ' + tick, true);
        }
        advance(120);
      }
      g.settings.viewmodelFov = fov;
    }
  }
}
