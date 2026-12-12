// node tools/qa/long_grip_motion.mjs
// Check the shipped, skinned gloves against visible model triangles while the
// regular camera, IK, sprint and finger animation layers are all running.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, key, mouse, tap } = await inputFixture(['ak', 'rpk']);
const view = g.viewmodel, camera = view.viewCam;
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
const tick = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };

// Keep the millimetre scale of world space but rotate into the model's axes.
function toModel(rig) {
  const mm = rig.scale * 1000;
  return new Matrix4().makeScale(mm, mm, mm).multiply(rig.root.matrixWorld.clone().invert());
}

const cell = x => Math.floor(x / 8);
const keyOf = (y, z) => y * 1000 + z;
function surface(rig) {
  const grid = new Map(), frame = toModel(rig), box = new Box3();
  rig.gun.traverseVisible(o => {
    if (!o.isMesh || !o.material.visible) return;
    const { index, attributes } = o.geometry;
    const transform = new Matrix4().multiplyMatrices(frame, o.matrixWorld);
    const vertices = Array.from({ length: attributes.position.count }, (_, i) =>
      o.getVertexPosition(i, new Vector3()).applyMatrix4(transform));
    const at = i => vertices[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
      const t = new Triangle(at(i), at(i + 1), at(i + 2));
      if (t.getArea() < 1e-8) continue;
      // A bin contains all triangles across the model's width, plus a margin
      // for measuring the actual gap to an edge in the neighbouring bin.
      box.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c).expandByScalar(4);
      for (let y = cell(box.min.y); y <= cell(box.max.y); y++) {
        for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
          const k = keyOf(y, z);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(t);
        }
      }
    }
  });
  return grid;
}

const ray = new Ray(new Vector3(), new Vector3(1, 0, 0)), hit = new Vector3();
const tips = ['L', 'R'].flatMap(side => ['007', '011', '015', '019', '022'].map(n => 'Bone_' + side + n));
let samples = 0, worstOverlap = 0, worstGap = 0;
function check(rig, grid, variant, phase) {
  const label = variant + ' ' + phase;
  camera.updateMatrixWorld(true);
  const { mesh } = rig.fp, { skinIndex, skinWeight } = mesh.geometry.attributes;
  mesh.skeleton.update();
  const frame = toModel(rig).multiply(mesh.matrixWorld);
  const gaps = tips.map(() => Infinity);
  let overlap = 0, above = -Infinity;
  const p = new Vector3();
  for (let i = 0; i < skinIndex.count; i++) {
    let j = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k;
    const bone = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name;
    if (!/^(Hand|Bone)_[LR]/.test(bone)) continue;
    const tip = tips.indexOf(bone);
    mesh.getVertexPosition(i, p).applyMatrix4(frame);
    const triangles = grid.get(keyOf(cell(p.y), cell(p.z)));
    if (triangles) {
      // A point between two opposing surfaces can be buried in the model.
      // Ignore submillimetre seams and measure the distance to the nearest face.
      let left = false, right = false;
      ray.origin.set(-200, p.y, p.z);
      for (const t of triangles) {
        if (!ray.intersectTriangle(t.a, t.b, t.c, false, hit)) continue;
        if (hit.x < p.x) left = true;
        else right = true;
      }
      if (tip >= 0 || (left && right)) {
        let gap = Infinity;
        for (const t of triangles) gap = Math.min(gap, t.closestPointToPoint(p, hit).distanceToSquared(p));
        if (tip >= 0) gaps[tip] = Math.min(gaps[tip], Math.sqrt(gap));
        if (left && right) overlap = Math.max(overlap, Math.sqrt(gap));
      }
    }
    if (phase === 'aim' && bone.includes('_L')) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.abs(p.z) < 1) above = Math.max(above, p.y);
    }
  }
  if (phase === 'aim') assert(Number.isFinite(above) && above < -0.08, label + ' glove above the sight line');
  for (const ik of Object.values(rig.fp.ik)) {
    const wrist = ik.hand.getWorldPosition(new Vector3());
    assert(wrist.distanceTo(ik.end.getWorldPosition(p)) < 0.0001, label + ' detached wrist');
  }
  for (let i = 0; i < tips.length; i++) {
    // The right index deliberately straightens during sprint.
    if (tips[i] === 'Bone_R007' && phase.startsWith('sprint')) continue;
    assert(gaps[i] < 3, label + ' gap at ' + tips[i] + ' was ' + gaps[i].toFixed(2) + ' mm');
    worstGap = Math.max(worstGap, gaps[i]);
  }
  assert(overlap < 1, label + ' glove buried by ' + overlap.toFixed(2) + ' mm');
  worstOverlap = Math.max(worstOverlap, overlap);
  samples++;
}

for (let slot = 0; slot < 2; slot++) {
  const w = g.inventory[slot], base = w.loadout;
  for (const variant of [undefined, 'vgrip', slot ? 'bipod' : 'agrip']) {
    for (const laser of [undefined, 'laser']) {
      w.setLoadout({ ...base, underbarrel: variant, laser });
      equip(slot);
      tick(85);
      const rig = view.rig, label = [w.id, variant, laser].filter(Boolean).join('/');
      camera.updateMatrixWorld(true);
      const grid = surface(rig);
      check(rig, grid, label, 'hip');
      mouse(2, true);
      tick(60);
      assert.equal(w.adsT, 1);
      check(rig, grid, label, 'aim');
      mouse(2, false);
      key('KeyW', true);
      key('ShiftLeft', true);
      tick(12);
      check(rig, grid, label, 'sprint transition');
      tick(48);
      assert(view.sprintBlend > 0.98);
      check(rig, grid, label, 'sprint');
      key('KeyW', false);
      key('ShiftLeft', false);
      if (!laser && variant === base.underbarrel) {
        tick(45);
        w.ammo -= 2;
        tap('KeyR');
        tick(1);
        assert.equal(w.state, 'reload');
        tick(Math.ceil(60 * w.stateDur) + 60);
        assert.equal(w.state, 'idle');
        check(rig, grid, label, 'return to hip');
      }
    }
  }
}
console.log(`${samples} poses. Largest fingertip gap ${worstGap.toFixed(2)} mm, deepest overlap ${worstOverlap.toFixed(2)} mm.`);
