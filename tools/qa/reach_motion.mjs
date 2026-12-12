// node tools/qa/reach_motion.mjs
// Measure the late contact against rendered triangles, independently of the
// IK socket and the fitted pose keys. The GLB parent scales differ between rigs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Triangle, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, tap, mouse } = await inputFixture(['ak', 'rpk', 'mp5', 'scar', 'm4', 'awm', 'ak']);
const raised = g.inventory.at(-1);
raised.setLoadout({ ...raised.loadout, optic: 'reddot' });
const view = g.viewmodel, camera = view.viewCam;
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
const at = node => node.getWorldPosition(new Vector3());

function indexTip(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes, tip = [];
  for (let i = 0; i < skinIndex.count; i++) {
    let j = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k;
    if (mesh.skeleton.bones[skinIndex.getComponent(i, j)].name === 'Bone_L007') tip.push(i);
  }
  assert(tip.length > 100, 'Missing skinned fingertip');
  return tip;
}

function gapToSurface(rig, tip, moving) {
  const mesh = rig.fp.mesh;
  const points = tip.map(i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
  const region = new Box3().setFromPoints(points).expandByScalar(0.005);
  const screen = region.getCenter(new Vector3()).project(camera);
  assert(Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) < 1,
    rig.stats.id + ' fingertip offscreen during contact');
  const triangle = new Triangle(), bounds = new Box3(), nearest = new Vector3();
  let gap = Infinity;
  (moving ? rig.charging : rig.gun).traverseVisible(o => {
    if (!o.isMesh || !o.material.visible) return;
    if (!moving && (o.parent === rig.charging || o.parent === rig.magazine)) return;
    const { index, attributes } = o.geometry;
    const vertices = Array.from({ length: attributes.position.count }, (_, i) =>
      o.getVertexPosition(i, new Vector3()).applyMatrix4(o.matrixWorld));
    const point = i => vertices[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
      triangle.set(point(i), point(i + 1), point(i + 2));
      bounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
      if (!region.intersectsBox(bounds) || !triangle.getArea()) continue;
      for (const p of points) {
        if (bounds.distanceToPoint(p) < gap) gap = Math.min(gap, triangle.closestPointToPoint(p, nearest).distanceTo(p));
      }
    }
  });
  return gap * 1000;
}

const dt = 1 / 60;
for (let slot = 0; slot < g.inventory.length; slot++) {
  const w = equip(slot), rig = view.rig, { mesh, fingers, ik } = rig.fp;
  const moving = w.id !== 'm4' && w.id !== 'awm', tip = indexTip(mesh);
  const { hand, end, fo } = ik.L;
  mouse(2, slot % 2 === 0);
  for (let i = 0; i < 75; i++) g.update(dt);
  w.ammo = 0;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.reloadType, 'empty');
  let samples = 0, maximum = 0, start, offset, travel = 0, bend = 0;
  for (let i = 0; i < 360 && w.state === 'reload'; i++, g.update(dt)) {
    const u = w.stateTime / w.stateDur;
    if (u < 0.56 || u > 0.91) continue;
    camera.updateMatrixWorld(true);
    const wrist = at(hand);
    assert(wrist.distanceTo(at(end)) < 0.0001, w.id + ' detached wrist');
    const knuckles = at(fingers.L.index[0].b).lerp(at(fingers.L.others[6].b), 0.5);
    bend = Math.max(bend, wrist.clone().sub(at(fo)).angleTo(knuckles.sub(wrist)) * 180 / Math.PI);
    if (moving ? u < 0.655 || u > 0.71 : u < 0.667 || u > 0.681) continue;
    mesh.skeleton.update();
    const gap = gapToSurface(rig, tip, moving);
    maximum = Math.max(maximum, gap);
    if (moving) {
      const target = rig.root.worldToLocal(at(rig.charging));
      const delta = rig.root.worldToLocal(wrist).sub(target);
      start ??= target;
      offset ??= delta;
      travel = Math.max(travel, target.distanceTo(start) * rig.scale);
      assert(delta.distanceTo(offset) * rig.scale < 0.0001, w.id + ' wrist drifted from the moving mesh');
    }
    samples++;
  }
  assert.equal(w.state, 'idle');
  assert(samples > 0 && (!moving || travel > 0.05), w.id + ' missing late animation');
  console.log(w === raised ? 'ak/reddot' : w.id, samples, 'contact samples, max gap (mm)', maximum.toFixed(2), 'max wrist bend (deg)', bend.toFixed(1));
  assert(maximum < (moving ? 1 : 4), w.id + ' floating fingertip');
  assert(bend < 85, w.id + ' unnatural wrist angle');
  mouse(2, false);
}
