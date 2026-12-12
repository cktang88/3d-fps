// node tools/qa/sidearm_motion.mjs
// Check the actual glove skin through inspection, zoom and both reload clips.
import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { measureGlove, surface } from './glove_surface.mjs';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, mouse, tap } = await inputFixture(['p226', 'm1911']);
const dt = 1 / 60, point = new Vector3(), toModel = new Matrix4();

function gloveGroups(mesh) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const names = ['Bone_R022', 'Bone_R007', 'Bone_L022', 'BoneTwist_03L'];
  const groups = names.map(() => []);
  for (let i = 0; i < skinIndex.count; i++) {
    let k = 0;
    for (let j = 1; j < 4; j++) if (skinWeight.getComponent(i, j) > skinWeight.getComponent(i, k)) k = j;
    const group = names.indexOf(mesh.skeleton.bones[skinIndex.getComponent(i, k)].name);
    if (group >= 0) groups[group].push(i);
  }
  assert(groups.every(group => group.length), 'Missing glove or sleeve vertices');
  return { sleeve: groups.pop(), digits: groups };
}

for (const slot of [0, 1]) {
  const w = equip(slot), rig = g.viewmodel.rig, mesh = rig.fp.mesh;
  const { sleeve, digits } = gloveGroups(mesh);
  const wrist = new Vector3(), camera = g.viewmodel.viewCam;
  let frames = 0, widestThumb = 0, minIndex = Infinity, maxStep = 0, previous;
  let worstOverlap = 0, sleeveTop = -Infinity;
  function sample() {
    g.update(dt);
    camera.updateMatrixWorld(true);
    for (const ik of Object.values(rig.fp.ik)) {
      wrist.setFromMatrixPosition(ik.hand.matrixWorld);
      assert(wrist.distanceTo(point.setFromMatrixPosition(ik.end.matrixWorld)) < 0.0001, w.id + ' detached wrist');
    }
    mesh.skeleton.update();
    toModel.copy(rig.root.matrixWorld).invert().multiply(mesh.matrixWorld);
    const [thumb, index, support] = digits.map(indices => {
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
  camera.updateMatrixWorld(true);
  const grid = surface(rig);
  // The P226 support thumb used to cross the other glove in both holds,
  // leaving the tip about 9 mm off the model even with the wrist attached.
  const holds = w.id === 'p226' ? [0.32, 0.67] : [];
  function checkSupport(phase) {
    const { tips, gaps, overlap } = measureGlove(rig, grid, ['L']);
    const gap = gaps[tips.indexOf('Bone_L022')];
    assert(gap < 2 && overlap < 1.8, `${w.id} ${phase} support thumb gap ${gap} mm, glove overlap ${overlap} mm`);
  }
  if (holds.length) checkSupport('idle');
  tap('KeyI');
  sample();
  assert.equal(w.state, 'inspect');
  for (let i = 0; i < 240 && w.state === 'inspect'; i++) {
    sample();
    if (holds.length && g.viewmodel.inspectT >= holds[0]) checkSupport(holds.shift());
    // The support forearm used to rise in front of the hands on the second turn.
    if (g.viewmodel.inspectT < 0.62 || g.viewmodel.inspectT > 0.85) continue;
    for (const vertex of sleeve) {
      mesh.getVertexPosition(vertex, point).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.abs(point.z) < 1 && Math.abs(point.x) < 1) sleeveTop = Math.max(sleeveTop, point.y);
    }
  }
  assert.equal(w.state, 'idle');
  assert.equal(holds.length, 0, w.id + ' skipped an inspection hold');
  assert(Number.isFinite(sleeveTop) && sleeveTop < -0.6, w.id + ' sleeve obscures the inspection pose');
  for (const zoom of [false, true]) {
    mouse(2, zoom);
    let lastZoom = -1;
    for (let i = 0; i < 30; i++) {
      sample();
      if (w.adsT === lastZoom) continue;
      lastZoom = w.adsT;
      if (w.id === 'p226') {
        // Both hands move down in zoom, so the tip-to-model gap changes.
        const { overlap } = measureGlove(rig, grid, ['L']);
        assert(overlap < 1.8, 'P226 support knuckles buried during zoom');
      }
      // The right middle and ring fingers move relative to the model during
      // zoom. Check both contact and penetration so a floating pose fails too.
      const { gaps, overlap } = measureGlove(rig, grid, ['R']);
      assert(gaps[1] < 2.5 && gaps[2] < 4, w.id + ' middle or ring finger floating');
      worstOverlap = Math.max(worstOverlap, overlap);
    }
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
    'mm, index distance from centre', minIndex.toFixed(1), 'mm, largest support step', maxStep.toFixed(1),
    'mm, right glove overlap', worstOverlap.toFixed(2), 'mm');
  assert(worstOverlap < 3, w.id + ' right glove intersects the model');
  assert(widestThumb < 44, w.id + ' thumb projects sideways');
  assert(minIndex > 10, w.id + ' fingertip crosses the centre of the model');
  assert(maxStep < 40, w.id + ' support thumb jumps during a transition');
}
