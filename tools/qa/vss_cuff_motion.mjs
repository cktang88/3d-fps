// node tools/qa/vss_cuff_motion.mjs
// A wrist can line up while the triangles joining the glove and cuff fold.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';
import { measureGlove, surface } from './glove_surface.mjs';

// Maximum change in a triangle corner, in degrees, for each fitted cuff.
// The angled AK uses its original hand pose, covered by long_grip_motion.
const limits = {
  vss: { plain: 45, agrip: 45, vgrip: 45 },
  ak: { plain: 60, vgrip: 40 },
  rpk: { plain: 60, bipod: 60, vgrip: 40 },
  m24: { plain: 75, bipod: 75 },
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
  const { mesh } = rig.fp;
  const { index, attributes: { position, skinIndex } } = mesh.geometry;
  const { gaps, overlap } = measureGlove(rig, grid, ['L']);
  const maxGap = rig.stats.id === 'vss' ? 4 : 3;
  assert(overlap < 1 && Math.max(...gaps) < maxGap, label + ' resting contact');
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
}
