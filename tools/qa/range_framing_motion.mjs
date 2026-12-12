// Project the actual moving practice disc into the separate foreground camera.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Raycaster, Vector3 } from 'three';
import { Match } from '../../src/game/Match.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';

const { g, camera, p } = await inputFixture(['m4', 'mp5', 'scar']);
const vm = g.viewmodel, view = vm.viewCam, models = new GunModels({});
for (const [id, mesh] of Object.entries(vm.models.src)) models._prepGun(id, mesh);
vm.models.tplAnims = new FPAnims(JSON.parse(await readFile(
  new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url), 'utf8')));
Object.assign(g.hud, { show() {}, banner() {}, prompt() {} });
g.level = { spawns: {} };
g.match = new Match(g);
const items = g.inventory.slice(), point = new Vector3(), ray = new Raycaster();
for (const [slot, aspect, world, model] of [
  [0, 4 / 3, 100, 52], [0, 1, 100, 52], [0, 4 / 3, 85, 40],
  [1, 1, 70, 40], [1, 4 / 3, 105, 40], [2, 1, 110, 52],
]) {
  camera.aspect = view.aspect = aspect;
  camera.updateProjectionMatrix();
  view.updateProjectionMatrix();
  g.settings.fov = world;
  g.settings.viewmodelFov = model;
  g.inventory = [items[slot]];
  g._beginMatch('range');
  const target = g.match.gallery.targets.find(t => t.moving && t.home > p.position.x);
  const solid = [];
  let farthest = 0;
  for (let i = 1; i <= 180; i++) {
    g.update(1 / 30);
    if (i < 30 || i % 3) continue;
    view.updateMatrixWorld(true);
    solid.length = 0;
    vm.rig.gun.traverseVisible(o => {
      if (o.isMesh && o.material.visible && o.material.opacity >= 0.5) solid.push(o);
    });
    assert(solid.length > 0);
    farthest = Math.max(farthest, target.center.x - target.home);
    for (const [x, y] of [[0, 0], [0, -0.94], [0.65, -0.65], [0.99, 0]]) {
      point.copy(target.center);
      point.x += target.radius * x;
      point.y += target.radius * y;
      point.project(camera);
      assert(Math.max(Math.abs(point.x), Math.abs(point.y)) < 1, 'disc left viewport');
      ray.setFromCamera(point, view);
      assert(!ray.intersectObjects(solid, false).length,
        items[slot].id + ' covered the moving disc at ' + aspect + ', ' + world + '°/' + model + '° frame ' + i);
    }
  }
  assert(farthest > target.radius * 2, 'did not reach the outer end of the track');
}
