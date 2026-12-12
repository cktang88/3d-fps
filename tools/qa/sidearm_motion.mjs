// node tools/qa/sidearm_motion.mjs
// Check the actual glove skin in the moving model frame through zoom and both reload clips.
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, mouse, tap } = await inputFixture(['p226', 'm1911']);
const dt = 1 / 60, point = new Vector3(), toModel = new Matrix4();

function digits(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = ['Bone_R022', 'Bone_R007', 'Bone_L022'];
  const groups = names.map(() => []);
  for (let i = 0; i < skinIndex.count; i++) {
    let k = 0;
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j;
    const group = names.indexOf(mesh.skeleton.bones[skinIndex.getComponent(i, k)].name);
    if (group >= 0) groups[group].push(i);
  }
  assert(groups.every(group => group.length), 'Missing skinned fingertips');
  return groups;
}

for (const slot of [0, 1]) {
  const w = equip(slot), rig = g.viewmodel.rig, mesh = rig.fp.mesh;
  const groups = digits(mesh);
  let frames = 0, widestThumb = 0, minIndex = Infinity, maxStep = 0, previous;
  function sample() {
    g.update(dt);
    g.viewmodel.viewCam.updateMatrixWorld(true);
    mesh.skeleton.update();
    toModel.copy(rig.root.matrixWorld).invert().multiply(mesh.matrixWorld);
    const [thumb, index, support] = groups.map(indices => {
      const box = new Box3();
      for (const i of indices) box.expandByPoint(
        mesh.getVertexPosition(i, point).applyMatrix4(toModel).multiplyScalar(1000 * rig.scale));
      return box;
    });
    // The old distal thumb swept sideways to 59 mm. The other model's
    // index crossed the centre plane and emerged on the thumb side.
    widestThumb = Math.max(widestThumb, -thumb.min.x);
    minIndex = Math.min(minIndex, index.min.x);
    const tip = support.getCenter(new Vector3());
    if (previous) maxStep = Math.max(maxStep, tip.distanceTo(previous));
    previous = tip;
    frames++;
    return tip;
  }
  for (let i = 0; i < 70; i++) g.update(dt);
  for (const zoom of [false, true]) {
    mouse(2, zoom);
    for (let i = 0; i < 30; i++) sample();
    assert.equal(w.adsT, +zoom);
    const home = sample();
    for (const empty of [false, true]) {
      w.ammo = empty ? 0 : w.stats.mag - 2;
      tap('KeyR');
      sample();
      assert.equal(w.reloadType, empty ? 'empty' : 'tac');
      let excursion = 0;
      for (let i = 0; i < 240 && w.state === 'reload'; i++) {
        excursion = Math.max(excursion, sample().distanceTo(home));
      }
      assert.equal(w.state, 'idle');
      assert(excursion > 100, w.id + ' support hand did not leave the pose');
      for (let i = 0; i < 60; i++) sample();
      assert(sample().distanceTo(home) < 0.5, w.id + ' support thumb failed to return');
    }
  }
  console.log(w.id, frames, 'frames, thumb extent', widestThumb.toFixed(1),
    'mm, index distance from centre', minIndex.toFixed(1), 'mm, largest support step', maxStep.toFixed(1), 'mm');
  assert(widestThumb < 44, w.id + ' thumb projects sideways');
  assert(minIndex > 10, w.id + ' fingertip crosses the centre of the model');
  assert(maxStep < 40, w.id + ' support thumb jumps during a transition');
}
