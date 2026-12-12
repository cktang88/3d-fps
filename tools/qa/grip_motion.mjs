// node tools/qa/grip_motion.mjs
// Measure the rendered glove and carried prop in world space during the authored clip.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Triangle, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, tap } = await inputFixture(['m4', 'scar', 'ak', 'mp5', 'vss', 'rpk', 'awm', 'p226', 'm1911', 'm870']);
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
g.viewmodel.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
g.inventory[0].setLoadout({ ...g.inventory[0].loadout, underbarrel: 'vgrip' });
const plain = { ...g.inventory[0].loadout };
delete plain.underbarrel;
g.inventory.push(new Weapon('m4', plain, p));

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

const failures = [], dt = 1 / 60;
let samples = 0, maxThumb = 0, maxFinger = 0;
for (const mode of ['tac', 'empty']) for (let slot = 0; slot < g.inventory.length; slot++) {
  const w = equip(slot), rig = g.viewmodel.rig, mesh = rig.fp.mesh;
  const variant = w.id === 'm4' ? 'm4/' + (w.loadout.underbarrel || 'plain') : w.id;
  const label = variant + ' ' + mode;
  const tube = !!w.stats.tube;
  const tips = fingertips(mesh, tube);
  for (let i = 0; i < 75; i++) g.update(dt);
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.reloadType, tube ? 'shell' : mode, label + ' wrong animation');
  // The shorter sidearm carry transitions out before the final sample.
  const phases = tube ? [0.44, 0.47, 0.54, 0.62] : rig.sidearm ? [0.44, 0.46, 0.47] : [0.44, 0.46, 0.47, 0.49];
  for (const phase of phases) {
    const target = w.stateDur * phase;
    for (let i = 0; i < Math.ceil(target / dt) && w.stateTime < target - 1e-8; i++) {
      g.update(Math.min(dt, target - w.stateTime));
    }
    assert(w.state === 'reload' && Math.abs(w.stateTime - target) < 1e-7, label + ' missed clip time');
    const prop = tube ? g.viewmodel.shell : rig.magazine;
    assert(prop?.visible && (tube || prop.position.distanceTo(rig.magHome.p) > 0.001), label + ' missing carry');
    g.viewmodel.viewCam.updateMatrixWorld(true);
    mesh.skeleton.update();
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
console.log(`${samples} carry poses. Maximum gaps: thumb ${maxThumb.toFixed(2)} mm, nearest fingertip ${maxFinger.toFixed(2)} mm.`);
assert.equal(failures.length, 0, 'Expected both thumb and opposing fingertip gaps below 4 mm.\n' + failures.join('\n'));
