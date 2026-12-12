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
  let reverseStep = 0;
  function sample(reversing = false) {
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
    if (previous) {
      if (reversing) reverseStep = Math.max(reverseStep, tip.distanceTo(previous));
      else maxStep = Math.max(maxStep, tip.distanceTo(previous));
    }
    rig.root.worldToLocal(wrist.setFromMatrixPosition(rig.fp.ik.L.hand.matrixWorld)).multiplyScalar(1000 * rig.scale);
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
      if (w.id === 'p226') checkSupport('zoom ' + lastZoom);
      // The right middle and ring fingers move relative to the model during
      // zoom. Check both contact and penetration so a floating pose fails too.
      const { gaps, overlap } = measureGlove(rig, grid, ['R']);
      assert(gaps[1] < 2.5 && gaps[2] < 4, w.id + ' middle or ring finger floating');
      worstOverlap = Math.max(worstOverlap, overlap);
    }
    assert.equal(w.adsT, +zoom);
    const home = sample(), palm = wrist.clone();
    function checkReturn(tip) {
      if (palm.distanceTo(wrist) >= 0.5) return false;
      // Once the palm is seated, the distal thumb must not keep sliding.
      assert(tip.distanceTo(home) < 1.5, w.id + ' support thumb slides after the palm returns');
      return true;
    }
    for (const empty of [false, true]) {
      w.ammo = empty ? 0 : w.stats.mag - 2;
      tap('KeyR');
      sample();
      assert.equal(w.reloadType, empty ? 'empty' : 'tac');
      let excursion = 0, seated = 0;
      for (let i = 0; i < 240 && w.state === 'reload'; i++) {
        const tip = sample();
        excursion = Math.max(excursion, tip.distanceTo(home));
        if (excursion > 100 && checkReturn(tip)) seated++;
      }
      assert.equal(w.state, 'idle');
      assert(excursion > 100 && seated > 5, w.id + ' incomplete support return');
      for (let i = 0; i < 60; i++) sample();
      assert(sample().distanceTo(home) < 0.5, w.id + ' support thumb failed to return');
    }
    if (zoom) continue;

    // Cancel 36% into the animation and reverse the switch 50 ms later.
    // With a straight return the support index cuts across the moving prop.
    w.ammo = w.stats.mag - 2;
    tap('KeyR');
    sample();
    assert.equal(w.state, 'reload');
    const interrupt = Math.floor(0.36 * w.stateDur / dt);
    for (let i = 1; i < interrupt; i++) sample();
    assert(wrist.distanceTo(palm) > 150, w.id + ' interruption skipped the reach');
    tap(slot ? 'Digit1' : 'Digit2');
    let returned = 0;
    for (let i = 1; i <= 18; i++) {
      if (i === 4) tap(slot ? 'Digit2' : 'Digit1');
      const tip = sample(true);
      assert(g.viewmodel.rig === rig, w.id + ' reversal did not preserve the rig');
      if (i >= 4 && i <= 6) {
        const fade = g.viewmodel.reloading?.fade;
        assert(fade > 0 && fade < 1, w.id + ' skipped the interrupted handoff');
        const { gaps } = measureGlove(rig, surface(rig), ['L']);
        assert(gaps[0] > 6 && gaps[0] < 25, w.id + ' support index did not clear the prop');
        assert(Math.min(...gaps.slice(1, 4)) < 1, w.id + ' support fingertips lost contact');
      }
      if (checkReturn(tip)) returned++;
    }
    assert(returned >= 6 && reverseStep < 65, w.id + ' abrupt or incomplete reversal');
  }
  console.log(w.id, frames, 'frames, thumb extent', widestThumb.toFixed(1),
    'mm, index distance from centre', minIndex.toFixed(1), 'mm, support step', maxStep.toFixed(1),
    'mm, reversal step', reverseStep.toFixed(1),
    'mm, right glove overlap', worstOverlap.toFixed(2), 'mm');
  assert(worstOverlap < 3, w.id + ' right glove intersects the model');
  assert(widestThumb < 44, w.id + ' thumb projects sideways');
  assert(minIndex > 10, w.id + ' fingertip crosses the centre of the model');
  assert(maxStep < 40, w.id + ' support thumb jumps during a transition');
}
