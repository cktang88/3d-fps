// node tools/qa/lens_aim_motion.mjs
// Measure mouse travel through the displayed lens, including the scale
// inherited from its parent. The world camera alone misses the PiP zoom.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = ['m4', 'vss']; // removable and integrated glass
const { g, p, camera, equip, mouse, move } = await inputFixture(ids);
const { DEFAULT_SETTINGS } = await import('../../src/ui/Menu.js');
const vm = g.viewmodel, view = vm.viewCam, renderer = g.renderer.renderer;
const powers = { scope15: 1.5, scope2: 2, scope25: 2.5, acog: 3.5 };
let drawn, scale;
renderer.info.reset = () => {};
Object.assign(renderer, {
  shadowMap: {}, getRenderTarget() {}, setRenderTarget() {},
  render(scene, cam) {
    if (cam !== vm.scopeCam) return;
    assert.equal(cam.aspect, 1);
    drawn = g.frame;
    scale = cam.projectionMatrix.elements[5];
  },
});
g.renderer.render = () => { renderer.info.render.frame++; };
g.renderer.features = { pipEvery: 1 };
window.__qaSkipRender = false;

function lensRadius(lens) {
  view.updateMatrixWorld(true);
  const v = new Vector3();
  let min = Infinity, max = -Infinity;
  for (let i = 0; i < lens.geometry.attributes.position.count; i++) {
    lens.getVertexPosition(i, v).applyMatrix4(lens.matrixWorld).project(view);
    min = Math.min(min, v.y);
    max = Math.max(max, v.y);
  }
  return (max - min) / 2;
}

let peak = 0, samples = 0;
for (const [slot, hz, aspect, fov, viewmodelFov, adsSensMult] of [
  [0, 30, 16 / 9, 100, 52, DEFAULT_SETTINGS.adsSensMult],
  [0, 120, 21 / 9, 120, 70, 0.55],
  [1, 60, 9 / 16, 85, 45, 1.35],
  [1, 144, 4 / 3, 70, 52, DEFAULT_SETTINGS.adsSensMult],
]) {
  Object.assign(g.settings, { fov, viewmodelFov, adsSensMult, sensitivity: DEFAULT_SETTINGS.sensitivity });
  camera.aspect = view.aspect = aspect;
  camera.updateProjectionMatrix();
  view.updateProjectionMatrix();
  // Alternate directions to avoid accumulating pitch. Measure the turn
  // applied by game input independently of the model's idle animation.
  const turn = counts => {
    const { yaw, pitch } = p;
    move(counts, counts);
    g.update(1 / hz);
    return [(yaw - p.yaw) / counts, (pitch - p.pitch) / counts];
  };

  for (const [optic, power] of Object.entries(powers)) {
    const id = ids[slot], label = id + '/' + optic + ' at ' + hz + ' Hz';
    g.inventory[slot].setLoadout({ ...WEAPONS[id].defaults, optic });
    const weapon = equip(slot), lens = vm.rig.aim.lens;
    g.fpcam.resetForSpawn();
    for (let i = 0; i < hz; i++) g.update(1 / hz);
    const hip = turn(4), base = camera.projectionMatrix.elements[5];
    assert(hip.every(angle => angle > 0), label);
    for (const entering of [true, false]) {
      mouse(2, entering);
      let partial = 0;
      for (let i = 0; i < hz; i++) {
        // The next mouse event acts on the frame that was just displayed.
        const t = weapon.adsT, fade = lens.material.uniforms.fade.value;
        const u = Math.max(0, Math.min(1, (t - 0.16) / 0.55));
        assert(Math.abs(fade - u * u * (3 - 2 * u)) < 1e-6, label + ' fade at ' + t);
        if (fade > 0 && fade < 1) partial++;
        const world = base / camera.projectionMatrix.elements[5];
        const gain = ((1 - fade) * world + fade / power) * (1 + (adsSensMult - 1) * t);
        const settled = entering && i >= hz * 0.875;
        if (settled) {
          assert.equal(t, 1, label);
          assert.equal(fade, 1, label);
          assert.equal(drawn, g.frame, label);
        }
        const projection = settled ? lensRadius(lens) * scale : 0;
        const angles = turn(i % 2 ? 4 : -4);
        for (const [axis, angle] of angles.entries()) {
          assert(Math.abs(angle / hip[axis] - gain) < 0.001, label + ' transition at ' + t);
          if (!settled) continue;
          // A square PiP fills a circular aperture. In units of screen
          // half-height the same projection applies on both axes.
          const response = Math.tan(angle) * projection / (Math.tan(hip[axis]) * base);
          const error = Math.abs(response / adsSensMult - 1);
          assert(error < 0.01, label + ' screen response ' + response + ', expected ' + adsSensMult);
          peak = Math.max(peak, error);
          samples++;
        }
      }
      assert(partial > 1 && weapon.adsT === +entering, label + ' incomplete transition');
    }
  }
}
window.__qaSkipRender = true;
g.physics.world.free();
console.log(samples, 'zoomed mouse responses passed. Max relative error', (peak * 100).toFixed(3) + '%.');
