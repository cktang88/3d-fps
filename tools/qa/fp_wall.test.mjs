// Drive the actual input, camera, Rapier controller and shipped first-person rigs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Matrix4, Vector3 } from 'three';
import { G } from '../../src/core/Physics.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, p, camera, equip, key, mouse, tap } = await inputFixture(ids);
const vm = g.viewmodel, ph = g.physics;
vm.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const models = new GunModels({});
for (const [id, mesh] of Object.entries(vm.models.src)) models._prepGun(id, mesh);

const wall = -1.8;
ph.addStaticBox(new Vector3(0, 1.5, wall - 0.005), new Vector3(3, 1.5, 0.005));
const jamb = 8, halfWidth = 0.29;
ph.addStaticBox(new Vector3(jamb, 1.5, wall - 0.2), new Vector3(halfWidth, 1.5, 0.2));
// A post just right of centre misses a thin ray. The other lane should
// ignore both a trigger volume and another character's collision group.
ph.addStaticBox(new Vector3(5.115, 1.5, -0.49), new Vector3(0.045, 1.5, 0.04));
ph.addStaticBox(new Vector3(-5, 1.5, -0.5), new Vector3(1, 1.5, 0.1)).setSensor(true);
ph.addStaticBox(new Vector3(-5, 1.5, -0.7), new Vector3(1, 1.5, 0.1), null, {}, G.BOT);
ph.step(1 / 60);

const step = (t, hz = 60) => { for (let i = 0; i < Math.round(t * hz); i++) g.update(1 / hz); };
const tip = () => vm.worldPoint(vm.rig.muzzle);
const tilt = () => new Vector3(0, 0, -1).applyQuaternion(vm.rig.root.quaternion).y;
const place = (x, z) => {
  p.position.set(x, 0.02, z);
  p.velocity.set(0, 0, 0);
  p._syncBody();
};

// Check actual mesh vertices, independently of the point used by the sweep.
function checkModel(id, atJamb = false) {
  vm.viewCam.updateMatrixWorld(true);
  const world = new Matrix4().multiplyMatrices(camera.matrixWorld, vm.viewCam.matrixWorldInverse);
  const transform = new Matrix4(), vertex = new Vector3();
  let visible = false, gap = Infinity;
  vm.rig.gun.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    transform.multiplyMatrices(world, mesh.matrixWorld);
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
      mesh.getVertexPosition(i, vertex).applyMatrix4(transform);
      if (!atJamb || Math.abs(vertex.x - jamb) <= halfWidth) gap = Math.min(gap, vertex.z - wall);
      if (!visible) {
        vertex.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(vm.viewCam.projectionMatrix);
        visible = Math.abs(vertex.x) < 1 && Math.abs(vertex.y) < 1 && Math.abs(vertex.z) < 1;
      }
    }
  });
  assert.ok(visible, id + ' disappeared below the frame');
  assert.ok(gap > 0.005, id + ' crossed the wall, gap ' + gap);
}

for (const [slot, id] of ids.entries()) {
  const hz = [30, 60, 120, 240][slot % 4];
  const w = equip(slot);
  step(1);
  assert.equal(vm.wallBlend, 0);
  assert.equal(vm.wallBlocked, false);
  key('KeyW', true);
  key('ShiftLeft', true);
  let intermediate = false, running = false;
  for (let i = 0; i < hz; i++) {
    const previous = vm.wallBlend;
    g.update(1 / hz);
    assert.ok(tip().z > wall, id + ' crossed on approach at ' + hz + ' Hz');
    assert.ok(Math.abs(vm.wallBlend - previous) < 16 / hz, id + ' snapped');
    intermediate ||= vm.wallBlend > 0.1 && vm.wallBlend < 0.9;
    running ||= p.sprinting;
  }
  assert.ok(running && intermediate && vm.wallBlocked && vm.wallBlend > 0.99);
  key('KeyW', false);
  key('ShiftLeft', false);
  mouse(2, true);
  step(0.8);
  assert.equal(w.adsT, 0, id + ' zoomed into the wall');
  assert.ok(!vm.hidden && tilt() < -0.2 && Math.abs(camera.fov - g.fpcam.hipFov) < 0.02);
  checkModel(id);
  p.yaw = Math.PI / 2;
  g.update(1 / hz);
  assert.ok(vm.wallBlend > 0.6, id + ' snapped up on a quick turn');
  step(0.9);
  assert.equal(vm.wallBlend, 0);
  assert.equal(w.adsT, 1, id + ' failed to restore held zoom parallel to cover');
  p.yaw = 0;
  for (let i = 0; i < hz; i++) {
    g.update(1 / hz);
    assert.ok(tip().z > wall, id + ' crossed turning back while zoomed');
  }
  assert.equal(w.adsT, 0);
  assert.ok(!vm.hidden && !vm.rig.aim.reticle?.visible);
  tap('KeyC');
  step(0.5);
  assert.ok(p.crouching && vm.wallBlocked);
  checkModel(id);
  tap('KeyC');
  key('KeyS', true);
  step(1.7);
  assert.equal(w.adsT, 1, id + ' failed to restore held zoom backing away');
  assert.equal(vm.wallBlend, 0);
  assert.equal(vm.rig.root.scale.x, vm.rig.scale);
}

// Turn slowly along the wall. In this part of the arc the tip is clear
// but the tilted underside swings out toward the near face.
equip(ids.indexOf('rpk'));
place(0, wall + 0.37);
step(1);
for (let i = 1; i <= 60; i++) {
  p.yaw = i * Math.PI / 120;
  g.update(1 / 60);
  if (i >= 40 && i <= 50) checkModel('glancing turn ' + i);
}

// The far end clears the opening first while sliding left past a narrow post.
place(jamb, wall + 0.37);
p.yaw = 0;
p.pitch = -0.06;
step(1);
key('KeyA', true);
for (let i = 0; i < 18; i++) {
  g.update(1 / 60);
  checkModel('passing the jamb ' + i, true);
}
assert.ok(p.position.x < jamb - halfWidth && !vm.wallBlocked);

const m4 = equip(ids.indexOf('m4'));
place(5, 0);
step(1);
assert.ok(vm.wallBlocked && tilt() < -0.2, 'missed the corner just outside the centre line');
g.settings.toggleAds = true;
mouse(2, true);
step(0.1);
mouse(2, false);
step(0.5);
assert.equal(m4.adsT, 0);
place(-5, 0);
step(1);
assert.equal(vm.wallBlend, 0, 'responded to a sensor or actor');
assert.equal(m4.adsT, 1, 'lost toggled zoom after passing the corner');
const reach = vm.rig.wall.reach;
m4.setLoadout({ ...m4.loadout, muzzle: 'suppressor' });
vm.setWeapon(m4);
assert.ok(vm.rig.wall.reach > reach + 0.05, 'ignored the extended mesh');
place(0, wall + reach + 0.09);
step(1);
assert.ok(vm.wallBlocked);
vm.setWeapon(m4, true);
assert.ok(!vm.wallBlocked && vm.wallBlend === 0, 'old position survived respawn');
