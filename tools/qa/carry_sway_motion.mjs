// node tools/qa/carry_sway_motion.mjs
// Compare fast turns to the same breathing and zoom animation without mouse input.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Vector2, Vector3 } from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, p, equip, move, mouse } = await inputFixture(ids);
const view = g.viewmodel, camera = view.viewCam;
g.settings.sensitivity = 3.2;
view.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(view.models.src)) models._prepGun(id, mesh);

function project(point) {
  point.project(camera);
  return new Vector2(point.x * 400, -point.y * 225);
}

function replay(slot, hz, turning, reduced = false) {
  const w = equip(slot), rig = view.rig;
  g.settings.reduceMotion = reduced;
  view.time = 0;
  g.fpcam.resetForSpawn();
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  const frames = [];
  for (let i = 0; i < hz * 3; i++) {
    // Common time boundaries at every test rate. Reverse during zoom, release
    // briefly, press again, then stop moving and let both springs settle.
    const t = i * 30 / hz;
    if (t === 28 || t === 55) mouse(2, true);
    if (t === 51 || t === 64) mouse(2, false);
    const sign = t < 9 ? 1 : t < 21 ? -1 : t < 33 ? 1 : t < 45 ? -1 : t < 57 ? 1 : t < 69 ? -1 : 0;
    if (turning) move(sign * 2400 / hz, sign * 2400 / hz);
    g.update(1 / hz);
    camera.updateMatrixWorld(true);
    frames.push({
      anchor: project(rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld)),
      tip: project(rig.muzzle.getWorldPosition(new Vector3())),
      rotation: rig.root.quaternion.clone(), zoom: w.adsT, hidden: view.hidden, yaw: p.yaw,
    });
  }
  return frames;
}

const peaks = new Map();
for (const hz of [60, 30, 120, 240]) {
  let rear = 0, front = 0, rotation = 0, zoom = 0;
  for (const [slot, id] of ids.entries()) {
    if (hz !== 60 && !['m4', 'vss', 'm24', 'awm', 'p226'].includes(id)) continue;
    const label = id + ' at ' + hz + ' Hz';
    const still = replay(slot, hz, false), turn = replay(slot, hz, true);
    assert(Math.abs(turn[hz * 0.3 - 1].yaw) > 0.85, label + ' missed rapid turn');
    assert(turn.some(f => f.zoom === 1), label + ' missed zoom');
    let hip = 0;
    for (const [i, frame] of turn.entries()) {
      if (frame.hidden) continue;
      const delta = frame.anchor.distanceTo(still[i].anchor);
      const angle = frame.rotation.angleTo(still[i].rotation) * 180 / Math.PI;
      rear = Math.max(rear, delta);
      front = Math.max(front, frame.tip.distanceTo(still[i].tip));
      rotation = Math.max(rotation, angle);
      if (frame.zoom === 0) hip = Math.max(hip, delta);
      if (frame.zoom === 1) zoom = Math.max(zoom, frame.anchor.length());
    }
    assert(hip > 0.5 && hip < 18, label + ' resting sway ' + hip);
    if (hz === 60) peaks.set(id, hip);
    else assert(Math.abs(hip - peaks.get(id)) < 1, label + ' changed sway with frame rate');
    assert(turn.at(-1).anchor.distanceTo(still.at(-1).anchor) < 0.15, label + ' failed to settle');
    if (hz === 60 && id === 'vss') {
      const reduced = replay(slot, hz, true, true);
      const peak = Math.max(...reduced.map((f, i) => f.zoom ? 0 : f.anchor.distanceTo(still[i].anchor)));
      assert(peak < hip * 0.55 && reduced[17].yaw === turn[17].yaw, 'reduced motion changed look input or missed sway');
    }
  }
  assert(rear < 24 && front < 14 && rotation < 2.5 && zoom < 9, hz + ' Hz excessive turn motion');
  console.log(hz + ' Hz, 800×450 maximum displacement, turn angle and zoom drift',
    rear.toFixed(1), front.toFixed(1), rotation.toFixed(2), zoom.toFixed(1));
}
