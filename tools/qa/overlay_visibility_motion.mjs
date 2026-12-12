// node tools/qa/overlay_visibility_motion.mjs
// Exercise the HUD and both model slots together, without a WebGL context.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';
import { Weapon } from '../../src/game/weapons/Weapon.js';

const { g, p, equip, mouse, tap } = await inputFixture(['mp5', 'p226']);
const { HUD } = await import('../../src/ui/HUD.js');
const vm = g.viewmodel, camera = vm.viewCam;
globalThis.innerHeight = 1080;
g.match = { state: 'live', update() {} };
g.mode = { teams: true, score: [0, 0], scoreLimit: 50, timeLeft: 600 };
// Stub the DOM and unrelated draws, keeping HUD.update's opacity and visibility logic.
function element() {
  return { style: { setProperty() {} }, classList: {
    add(k) { this[k] = true; }, contains(k) { return !!this[k]; }, toggle(k, v) { this[k] = v; },
  } };
}
const el = new Proxy({}, { get: (o, k) => o[k] ??= element() });
g.hud = Object.assign(Object.create(HUD.prototype), {
  game: g, root: element(), el, _cache: {}, _cwOk: true, feedRows: [], wedges: new Map(),
  medalQueue: [], medalT: 0, ghostHp: 100, depotMap: { update() {} }, _updateFps() {}, drawMinimap() {},
});
// A nearby surface makes the optional world marker visible outside zoom.
g.physics.addStaticBox(new Vector3(0, 2, -12), new Vector3(12, 6, 0.1));
g.physics.step(1 / 60);
g.inventory[0] = new Weapon('mp5', { optic: 'holo', laser: 'laser' }, p);
g.inventory[1] = new Weapon('p226', { optic: 'reddot' }, p);
vm.getRig(g.inventory[1]);

for (const hz of [30, 60, 120, 144, 240]) {
  const w = equip();
  let peak = 0;
  function tick(seconds) {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      g.update(1 / hz);
      assert(!el.scope.classList.contains('on'), 'unexpected fullscreen overlay');
      if (g.currentWeapon.state === 'inspect') {
        assert.equal(Number(el.cross.style.opacity), 0);
        assert.equal(el.ammoWarn.innerHTML, '');
        assert(!vm.laserDot.visible && !vm.beam.visible && !vm.rig.aim.reticle.visible);
      }
      for (const rig of vm.rigs.values()) {
        const marker = rig.aim.reticle;
        if (!marker?.visible) continue;
        assert(rig === vm.rig, 'cached slot left a visible marker');
        assert(!vm.laserDot.visible, 'world and camera markers overlapped');
        assert.equal(Number(el.cross.style.opacity), 0, 'HUD crosshair overlapped the camera marker');
        assert(marker.material.depthTest, 'camera marker bypassed occlusion');
        assert(marker.geometry === rig.aim.glass.geometry, 'camera marker lost its glass silhouette');
        if (g.currentWeapon !== w || marker.material.opacity < 0.5) continue;
        // Track the artwork midpoint, which moves within the overlay's geometry.
        const { repeat, offset } = marker.material.map;
        const point = new Vector3((0.5 - offset.x) / repeat.x - 0.5, (0.5 - offset.y) / repeat.y - 0.5, 0);
        point.multiplyScalar(2 * marker.geometry.parameters.radius);
        marker.localToWorld(point).project(camera);
        peak = Math.max(peak, Math.hypot(point.x * 960, point.y * 540));
      }
    }
  }
  tick(1);
  assert(vm.laserDot.visible && Number(el.cross.style.opacity) === 1);
  mouse(2, true); tick(0.5);
  assert(vm.rig.aim.reticle.visible);
  mouse(2, false); tick(0.4);
  assert(vm.laserDot.visible);
  w.ammo = 1;
  tick(0.1);
  assert.equal(el.ammoWarn.innerHTML, 'LOW AMMO');
  tap('KeyI'); tick(2.36);
  assert.equal(w.state, 'inspect');
  mouse(2, true); tick(0.5);
  assert(w.state === 'idle' && vm.rig.aim.reticle.visible);
  assert.equal(el.ammoWarn.innerHTML, 'LOW AMMO');
  tap('Digit2'); tick(1);
  assert(g.slot === 1 && vm.rig.aim.reticle.visible);
  tap('Digit1'); tick(1);
  assert(g.slot === 0 && vm.rig.aim.reticle.visible);
  mouse(2, false); tick(0.4);
  assert(vm.laserDot.visible);
  assert(peak < 27, 'prominent marker appeared far from screen centre');
  console.log(hz, 'Hz, no overlapping overlays. Peak offset at ≥50% opacity', peak.toFixed(1), 'px at 1080p.');
}
