// node tools/qa/sprint_motion.mjs
// Drive the live input, locomotion and first-person animation paths in a 640×360 viewport.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector2, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, p, equip, key, mouse } = await inputFixture(ids);
const view = g.viewmodel;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
// Include the actual integrated glass anchors. Raw GLBs would get fallback optics.
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

const span = (xs) => Math.max(...xs) - Math.min(...xs);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
function screen(point) {
  point.project(view.viewCam);
  return new Vector2(point.x * 320, -point.y * 180);
}

const mixed = [30, 240, 75, 144, 60, 120];
for (const hz of [30, 60, 120, 240, 'mixed']) {
  let worstX = 0, worstY = 0, worstStep = 0;
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot), rig = view.rig, label = id + ' ' + hz + ' Hz';
    function sample() {
      view.viewCam.updateMatrixWorld(true);
      return {
        anchor: screen(rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld)),
        tip: screen(rig.muzzle.getWorldPosition(new Vector3())),
        phase: p.stepCycle,
      };
    }
    for (let i = 0; i < 75; i++) g.update(1 / 60);
    let last = sample(), index = 0;
    function replay(seconds, maxSpeed) {
      const frames = [];
      for (let t = 0; t < seconds - 1e-8;) {
        const dt = 1 / (hz === 'mixed' ? mixed[index++ % mixed.length] : hz);
        g.update(dt);
        t += dt;
        const frame = sample();
        const step = Math.max(frame.anchor.distanceTo(last.anchor), frame.tip.distanceTo(last.tip));
        assert(step < maxSpeed * dt, label + ' jumped ' + step.toFixed(1) + ' px');
        frames.push({ ...frame, step });
        last = frame;
      }
      return frames;
    }
    function stride() {
      // The carry swings across once per stride and drops on every footfall:
      // visible, but no more than a sixteenth of the width or a tenth of the height.
      const frames = replay(1.25, 420);
      const x = span(frames.map((f) => f.anchor.x)), y = span(frames.map((f) => f.anchor.y));
      const step = Math.max(...frames.map((f) => f.step));
      assert(x < 40 && y < 36, label + ' excessive excursion ' + x + '×' + y);
      assert(x > 12, label + ' barely sways across the stride');
      // Weight comes down just after each footfall (integer stepCycle), twice per stride.
      const height = (t) => mean(frames.filter((f) => Math.abs(f.phase % 1 - t) < 0.1).map((f) => f.anchor.y));
      assert(height(0.1) - height(0.6) > 8, label + ' lost footstep cadence');
      worstX = Math.max(worstX, x);
      worstY = Math.max(worstY, y);
      worstStep = Math.max(worstStep, step);
      return y;
    }

    key('KeyW', true);
    key('ShiftLeft', true);
    replay(0.5, 1200);
    assert(p.sprinting && !p.tacSprint);
    stride();

    // Reverse while still settling, then double-tap into tactical sprint.
    // The quick release's momentum carries into the first frames back,
    // over the full drop between the shoulder and the low sprint carry.
    // The release limit is the 1800 px/s set on the true-size model, times FP_TUNE gunScale 1.2: the drawn
    // muzzle sits 1.2x further from the same pivot, so the same carry rotation sweeps it 1.2x as far on screen.
    key('ShiftLeft', false); replay(1 / 15, 2160);
    key('ShiftLeft', true); replay(0.1, 1600);
    key('ShiftLeft', false); replay(1 / 30, 1800);
    key('ShiftLeft', true); replay(0.5, 1200);
    assert(p.tacSprint);
    const normalY = stride();
    if (hz === 60) {
      g.settings.reduceMotion = true;
      replay(0.5, 420);
      const reduced = replay(1, 160);
      assert(span(reduced.map((f) => f.anchor.y)) < 0.65 * normalY, label + ' ignored reduced motion');
      g.settings.reduceMotion = false;
      replay(0.5, 420);
    }
    // Depleting stamina must not drop the lifted pose in one frame. It
    // settles on top of the stride's own swing.
    p.tacSprintTime = 0.001;
    replay(0.4, 480);
    assert(!p.tacSprint && p.sprinting);
    mouse(2, true);
    replay(w.stats.ads + 0.15, 2400);
    assert(!p.sprinting && w.adsT === 1 && last.anchor.length() < 5, label + ' missed aim after sprint');
  }
  console.log(hz, 'Hz', ids.length, 'loadouts, largest sprint spans and frame travel at 640×360',
    worstX.toFixed(1), worstY.toFixed(1), worstStep.toFixed(1), 'px');
}

// The viewmodel can be smooth while the world jumps behind it. Track a
// point 2 m ahead of the unbobbed eye near the top of a sprint stride.
const world = g.renderer.camera;
function scenePoint() {
  world.updateMatrixWorld(true);
  const v = p.position.clone().add(new Vector3(0, p.eyeHeight.x, -2)).project(world);
  return new Vector2(v.x * 320, -v.y * 180);
}
for (const hz of [30, 60, 120, 240]) for (const zoom of [false, true]) {
  equip(ids.indexOf('m4'));
  g.fpcam.resetForSpawn();
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  key('KeyW', true);
  key('ShiftLeft', true);
  for (let i = 0; i < hz * 2; i++) {
    g.update(1 / hz);
    if (i >= hz * 0.8 && Math.abs(p.stepCycle % 1 - 0.5) < 0.065) break;
  }
  assert(p.sprinting && world.position.y - p.position.y - p.eyeHeight.x > 0.035);
  const before = scenePoint();
  if (zoom) mouse(2, true);
  else key('KeyW', false);
  g.update(1 / hz);
  const change = before.distanceTo(scenePoint());
  assert(!p.sprinting && change < 90 / hz, hz + ' Hz sprint to ' + (zoom ? 'zoom' : 'stop') + ' jolted world by ' + change + ' px');
}
