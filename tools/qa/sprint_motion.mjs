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
      const frames = replay(1.25, 280);
      const x = span(frames.map((f) => f.anchor.x)), y = span(frames.map((f) => f.anchor.y));
      const step = Math.max(...frames.map((f) => f.step));
      assert(x < 21 && y < 24, label + ' excessive excursion ' + x + '×' + y);
      // Weight comes down just after each footfall (integer stepCycle), twice per stride.
      const height = (t) => mean(frames.filter((f) => Math.abs(f.phase % 1 - t) < 0.1).map((f) => f.anchor.y));
      assert(height(0.1) - height(0.6) > 4, label + ' lost footstep cadence');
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
    key('ShiftLeft', false); replay(1 / 15, 1800);
    key('ShiftLeft', true); replay(0.1, 1200);
    key('ShiftLeft', false); replay(1 / 30, 1800);
    key('ShiftLeft', true); replay(0.5, 1200);
    assert(p.tacSprint);
    const normalY = stride();
    if (hz === 60) {
      g.settings.reduceMotion = true;
      replay(0.5, 280);
      const reduced = replay(1, 160);
      assert(span(reduced.map((f) => f.anchor.y)) < 0.65 * normalY, label + ' ignored reduced motion');
      g.settings.reduceMotion = false;
      replay(0.5, 280);
    }
    // Depleting stamina must not drop the lifted pose in one frame.
    p.tacSprintTime = 0.001;
    replay(0.4, 360);
    assert(!p.tacSprint && p.sprinting);
    mouse(2, true);
    replay(w.stats.ads + 0.15, 2400);
    assert(!p.sprinting && w.adsT === 1 && last.anchor.length() < 5, label + ' missed aim after sprint');
  }
  console.log(hz, 'Hz', ids.length, 'loadouts, largest sprint spans and frame travel at 640×360',
    worstX.toFixed(1), worstY.toFixed(1), worstStep.toFixed(1), 'px');
}
