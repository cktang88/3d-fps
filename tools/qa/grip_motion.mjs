// node tools/qa/grip_motion.mjs
// Measure the rendered glove and carried prop in world space during the authored clip.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { SEAT_E, TPL_SEAT } from '../../src/game/weapons/ReloadChoreo.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, tap } = await inputFixture(['m4', 'scar', 'ak', 'mp5', 'vss', 'rpk', 'awm', 'p226', 'm1911', 'm870']);
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
g.viewmodel.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
g.inventory[0].setLoadout({ ...g.inventory[0].loadout, underbarrel: 'vgrip' });
const plain = { ...g.inventory[0].loadout };
delete plain.underbarrel;
g.inventory.push(new Weapon('m4', plain, p));
for (const w of [...g.inventory]) {
  if (!w.stats.pistol && w.stats.attachments.includes('extmag')) {
    g.inventory.push(new Weapon(w.id, { ...w.loadout, magazine: 'extmag' }, p));
  }
}

// Classify by the strongest skin weight on the shipped distal bones, independently
// of animation targets, fingertip sockets and the runtime pose solver.
function fingertips(mesh, separate) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = ['Bone_L022', 'Bone_L007', 'Bone_L011', 'Bone_L015', 'Bone_L019'];
  const tips = names.map(() => []);
  for (let i = 0; i < skinIndex.count; i++) {
    let k = 0;
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j;
    const digit = names.indexOf(mesh.skeleton.bones[skinIndex.getComponent(i, k)].name);
    if (digit >= 0) tips[digit].push(i);
  }
  assert(tips.every(group => group.length), 'Missing distal finger skin weights');
  return separate ? tips : [tips[0], tips.slice(1).flat()];
}

function gaps(mesh, tips, prop) {
  const groups = tips.map(indices => {
    const points = indices.map(i => mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
    return { points, bounds: new Box3().setFromPoints(points), gap: Infinity };
  });
  const tri = new Triangle(), box = new Box3(), search = new Box3(), nearest = new Vector3();
  prop.traverseVisible(o => {
    if (!o.isMesh || o.material.visible === false) return;
    const { index, attributes } = o.geometry;
    const vertices = Array.from({ length: attributes.position.count }, (_, i) =>
      o.getVertexPosition(i, new Vector3()).applyMatrix4(o.matrixWorld));
    const vertex = j => vertices[index ? index.getX(j) : j];
    for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
      tri.set(vertex(i), vertex(i + 1), vertex(i + 2));
      if (!tri.getArea()) continue;
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      // Boxes only prune candidates. Always measure against a triangle, including edges.
      for (const group of groups) {
        if (!search.copy(group.bounds).expandByScalar(group.gap).intersectsBox(box)) continue;
        for (const point of group.points) {
          if (box.distanceToPoint(point) >= group.gap) continue;
          group.gap = Math.min(group.gap, tri.closestPointToPoint(point, nearest).distanceTo(point));
        }
      }
    }
  });
  return groups.map(group => group.gap * 1000);
}

// The nearest fingertip can be touching while the rest of the digit is buried.
// At the seated frame, check the depth of individual skin vertices against
// both meshes. Trace across the width in model space to bracket interior points.
function seatedDepth(rig, tips) {
  const { mesh } = rig.fp;
  const model = rig.root.matrixWorld.clone().invert();
  const hand = new Matrix4().multiplyMatrices(model, mesh.matrixWorld);
  const samples = tips.flat().map(i => ({
    p: mesh.getVertexPosition(i, new Vector3()).applyMatrix4(hand),
    left: -Infinity, right: Infinity, gap: Infinity,
  }));
  const ray = new Ray(new Vector3(), new Vector3(1, 0, 0));
  const tri = new Triangle(), hit = new Vector3(), normal = new Vector3(), box = new Box3();
  const margin = 0.003 / rig.scale;
  const bounds = new Box3().setFromPoints(samples.map(x => x.p)).expandByScalar(margin);
  // Keep both sides of the model in the search even if the fingers lie on one side.
  bounds.min.x = -Infinity;
  bounds.max.x = Infinity;
  rig.gun.traverseVisible(o => {
    if (!o.isMesh || o.material.visible === false) return;
    const { index, attributes } = o.geometry;
    const frame = new Matrix4().multiplyMatrices(model, o.matrixWorld);
    const points = Array.from({ length: attributes.position.count }, (_, i) =>
      o.getVertexPosition(i, new Vector3()).applyMatrix4(frame));
    const at = i => points[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? points.length); i += 3) {
      tri.set(at(i), at(i + 1), at(i + 2));
      box.makeEmpty().expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
      if (!box.intersectsBox(bounds) || !tri.getArea()) continue;
      tri.getNormal(normal);
      box.expandByScalar(margin);
      for (const s of samples) {
        const p = s.p;
        if (p.y < box.min.y || p.y > box.max.y || p.z < box.min.z || p.z > box.max.z) continue;
        s.gap = Math.min(s.gap, tri.closestPointToPoint(p, hit).distanceTo(p));
        ray.origin.set(box.min.x, p.y, p.z);
        if (!ray.intersectTriangle(tri.a, tri.b, tri.c, false, hit)) continue;
        // Require outward normals on both nearest faces to ignore gaps between meshes.
        if (hit.x < p.x && hit.x > s.left) { s.left = hit.x; s.exitLeft = normal.x < 0; }
        if (hit.x > p.x && hit.x < s.right) { s.right = hit.x; s.exitRight = normal.x > 0; }
      }
    }
  });
  return Math.max(0, ...samples.filter(s => s.exitLeft && s.exitRight).map(s => s.gap)) * rig.scale * 1000;
}

const failures = [], dt = 1 / 60;
let samples = 0, maxThumb = 0, maxFinger = 0, maxDepth = 0;
for (const mode of ['tac', 'empty']) for (let slot = 0; slot < g.inventory.length; slot++) {
  const w = equip(slot), rig = g.viewmodel.rig, mesh = rig.fp.mesh;
  const variant = w.id === 'm4' ? 'm4/' + (w.loadout.underbarrel || 'plain') : w.id;
  const label = variant + (w.loadout.magazine === 'extmag' ? '/ext' : '') + ' ' + mode;
  const tube = !!w.stats.tube;
  const tips = fingertips(mesh, tube);
  for (let i = 0; i < 75; i++) g.update(dt);
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.reloadType, tube ? 'shell' : mode, label + ' wrong animation');
  // The shorter sidearm carry transitions out before the final sample.
  const seated = mode === 'empty' && g.viewmodel._emptyAction(rig) ? SEAT_E : TPL_SEAT;
  const phases = tube ? [0.44, 0.47, 0.54, 0.62] : rig.sidearm ? [0.44, 0.46, 0.47] : [0.44, 0.46, 0.47, 0.49, seated];
  for (const phase of phases) {
    const target = w.stateDur * phase;
    for (let i = 0; i < Math.ceil(target / dt) && w.stateTime < target - 1e-8; i++) {
      g.update(Math.min(dt, target - w.stateTime));
    }
    assert(w.state === 'reload' && Math.abs(w.stateTime - target) < 1e-7, label + ' missed clip time');
    const prop = tube ? g.viewmodel.shell : rig.magazine;
    const atSeat = !tube && phase === seated;
    assert(prop?.visible && (tube || atSeat || prop.position.distanceTo(rig.magHome.p) > 0.001), label + ' missing carry');
    g.viewmodel.viewCam.updateMatrixWorld(true);
    mesh.skeleton.update();
    if (atSeat) {
      const depth = seatedDepth(rig, tips);
      maxDepth = Math.max(maxDepth, depth);
      assert(depth < 1.5, label + ' fingertip buried by ' + depth.toFixed(2) + ' mm at seat');
    }
    const [thumb, ...other] = gaps(mesh, tips, prop);
    const fingers = Math.min(...other);
    // All four fingers wrap the small prop. The larger meshes use different grasp shapes.
    if (tube) assert(Math.max(thumb, ...other) < 2,
      `${label} ${phase * 100}% shell fingertip gaps (mm) ${[thumb, ...other].map(n => n.toFixed(2))}`);
    samples++;
    maxThumb = Math.max(maxThumb, thumb);
    maxFinger = Math.max(maxFinger, fingers);
    if (!(thumb < 4 && fingers < 4)) {
      failures.push(`${label} ${phase * 100}% thumb ${thumb.toFixed(2)} mm, fingers ${fingers.toFixed(2)} mm`);
    }
  }
}
console.log(`${samples} carry poses. Maximum thumb gap ${maxThumb.toFixed(2)} mm, nearest fingertip gap ${maxFinger.toFixed(2)} mm, seated overlap ${maxDepth.toFixed(2)} mm.`);
assert.equal(failures.length, 0, 'Expected both thumb and opposing fingertip gaps below 4 mm.\n' + failures.join('\n'));
