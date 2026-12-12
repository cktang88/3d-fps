// node tools/qa/hand_depth_motion.mjs
// A wall against the eye leaves ViewModelPass's 56 cm foreground band. Test
// skinned vertices, since a wrist can be inside the band while its glove is cut.
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, mouse, tap } = await inputFixture(['p226', 'm1911']);
const camera = g.viewmodel.viewCam;
const point = new Vector3(), modelView = new Matrix4();
const foreground = 0.56, dt = 1 / 60;

function measure(mesh, support, sample) {
  modelView.multiplyMatrices(camera.matrixWorldInverse, mesh.matrixWorld);
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    mesh.getVertexPosition(i, point).applyMatrix4(modelView);
    const depth = -point.z;
    point.applyMatrix4(camera.projectionMatrix);
    if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) > 1) continue;
    sample.depth = Math.max(sample.depth, depth);
    if (!support) sample.prop++;
    else if (support[i]) sample.left++;
  }
}

for (const slot of [0, 1]) for (const empty of [false, true]) {
  const w = equip(slot), rig = g.viewmodel.rig, mesh = rig.fp.mesh;
  const label = w.id + (empty ? ' empty' : ' tactical');
  const indices = mesh.geometry.attributes.skinIndex;
  const support = Array.from({ length: indices.count }, (_, i) =>
    /^(Hand|Bone)_L/.test(mesh.skeleton.bones[indices.getX(i)].name));
  mouse(2, true);
  for (let i = 0; i < 90; i++) g.update(dt);
  assert.equal(w.adsT, 1, label + ' did not aim');
  w.ammo = empty ? 0 : w.stats.mag - 2;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.state, 'reload');
  let maximum = 0, carried = false;
  for (let i = 0; i < 300 && w.state === 'reload'; i++, g.update(dt)) {
    if (i % 3) continue;
    const u = w.stateTime / w.stateDur;
    assert.equal(w.adsT, 1, label + ' released aim');
    camera.updateMatrixWorld(true);
    mesh.skeleton.update();
    const sample = { depth: 0, left: 0, prop: 0 };
    measure(mesh, support, sample);
    rig.magazine.traverseVisible((o) => {
      if (o.isMesh && o.material.visible) measure(o, null, sample);
    });
    if (u >= 0.43 && u <= 0.53 && sample.left > 500 && sample.prop) carried = true;
    maximum = Math.max(maximum, sample.depth);
    assert(sample.depth <= foreground,
      label + ' at ' + u.toFixed(3) + ' crosses foreground at ' + sample.depth.toFixed(4) + ' m');
  }
  assert.equal(w.state, 'idle', label + ' did not finish');
  assert(carried, label + ' missing support glove or carried prop');
  console.log(label, 'maximum visible hand or prop depth', maximum.toFixed(4), 'm');
}
