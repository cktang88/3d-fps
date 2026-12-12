// node --test tools/qa/compact_optics.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { ATTACHMENTS, PRIMARY_LIST, SECONDARY_LIST, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const originalModels = ['m4', 'ak', 'scar', 'vss', 'rpk', 'm24', 'awm'];
const compact = { scope15: 1.5, scope2: 2, scope25: 2.5 };

test('all primaries accept the compact choices and keep their previous 3.5× availability', () => {
  for (const [optic, zoom] of Object.entries({ ...compact, acog: 3.5 })) {
    const supported = [...PRIMARY_LIST, ...SECONDARY_LIST].filter(id => WEAPONS[id].attachments.includes(optic));
    assert.deepEqual(supported, optic === 'acog' ? originalModels : PRIMARY_LIST, optic);
    assert.equal(ATTACHMENTS[optic].slot, 'optic');
    assert.equal(ATTACHMENTS[optic].zoom, zoom);
  }
});

// Project the actual mesh, including any inherited scale. A nominal radius
// can disagree with the size of the textured disc that the player sees.
function projectedRadius(rig, view, label) {
  const lens = rig.aim.lens, vertex = new Vector3();
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < lens.geometry.attributes.position.count; i++) {
    lens.getVertexPosition(i, vertex).applyMatrix4(lens.matrixWorld).project(view);
    assert(Math.max(Math.abs(vertex.x), Math.abs(vertex.y), Math.abs(vertex.z)) < 1, label + ' lens clipped');
    low = Math.min(low, vertex.y);
    high = Math.max(high, vertex.y);
  }
  const radius = (high - low) / 2;
  const center = lens.getWorldPosition(vertex).project(view);
  assert(Math.hypot(center.x * view.aspect, center.y) < radius * 0.1, label + ' lens off center');

  // Check a point just inside the central triangles, avoiding their shared
  // vertex. Ignore parts that the view camera clips at its near plane.
  const meshes = [], ray = new Raycaster();
  rig.gun.traverseVisible(o => {
    if (o.isMesh && o.material.visible && !o.material.transparent) meshes.push(o);
  });
  ray.setFromCamera({ x: center.x + 0.03 * radius / view.aspect, y: center.y + 0.02 * radius }, view);
  const hit = ray.intersectObjects(meshes, false).find(h => h.point.project(view).z >= -1);
  assert(hit?.object === lens, label + ' glass obscured by ' + hit?.object.name);
  return radius;
}

// Translating the housing without changing direction should leave the
// projected mark stationary. Its offset is expressed in lens radii.
function checkCollimation(vm, weapon, radius, label) {
  const { rig, viewCam } = vm;
  const offset = rig.aim.lens.material.uniforms.collimation.value;
  assert.equal(offset.z, 1, label);
  assert(Math.hypot(offset.x, offset.y) < 0.1, label + ' mark outside the center of the lens');
  const center = () => rig.aim.lens.getWorldPosition(new Vector3()).project(viewCam);
  const start = center(), before = offset.clone(), rest = rig.root.position.clone();
  rig.root.position.x += 0.002;
  rig.root.position.y -= 0.001;
  vm._updateOptic(rig, { weapon }, 1 / 30);
  const delta = center().sub(start);
  const x = delta.x * viewCam.aspect / radius + offset.x - before.x;
  const y = delta.y / radius + offset.y - before.y;
  assert(Math.hypot(x, y) < 0.005, label + ' mark moved with the glass');
  rig.root.position.copy(rest);
}

test('compact lenses magnify only their own view and change scale when swapped', async t => {
  const { g, equip, mouse, camera } = await inputFixture(PRIMARY_LIST);
  t.after(() => { window.__qaSkipRender = true; g.physics.world.free(); });
  const vm = g.viewmodel, view = vm.viewCam, models = new GunModels({});
  for (const [key, mesh] of Object.entries(vm.models.src)) models._prepGun(key, mesh);
  const renderer = g.renderer.renderer;
  let target, submitted;
  renderer.info.reset = () => {};
  Object.assign(renderer, {
    shadowMap: {}, getRenderTarget: () => target, setRenderTarget: value => { target = value; },
    render(scene, cam) {
      if (cam !== vm.scopeCam) return;
      assert(scene === g.renderer.scene && target === vm.scopeRT);
      submitted = cam.projectionMatrix.elements[5];
    },
  });
  g.renderer.render = () => { renderer.info.render.frame++; };
  g.renderer.features = { pipEvery: 1 };
  window.__qaSkipRender = false;
  function settle(base) {
    for (let i = 0; i < 30; i++) {
      g.update(1 / 30);
      if (base) assert.equal(camera.projectionMatrix.elements[5], base, 'peripheral view changed during zoom');
    }
    view.updateMatrixWorld(true);
  }

  for (const [slot, id] of PRIMARY_LIST.entries()) {
    let previous, housing;
    for (const [optic, expected] of Object.entries(compact)) {
      const label = id + '/' + optic;
      g.inventory[slot].setLoadout({ ...WEAPONS[id].defaults, optic });
      const w = equip(slot), rig = vm.rig;
      housing ??= rig;
      assert(rig === housing, label + ' rebuilt the shared housing');
      assert.equal(w.stats.att.optic, optic, label);
      assert.equal(rig.stats.att.optic, optic, label);
      assert.equal(!!rig.aim.integrated, !!WEAPONS[id].fixedOptic, label);
      assert(rig.aim.lens && !rig.aim.overlay, label + ' expected a picture-in-picture lens');
      assert.equal(w.zoom(), 1, label);
      assert.equal(w.lensZoom(), expected, label);
      settle();
      const base = camera.projectionMatrix.elements[5];
      submitted = undefined;
      mouse(2, true);
      settle(base);
      assert.equal(w.adsT, 1, label);
      assert(rig.root.visible && vm.holder.visible && submitted > 0, label + ' missing zoom draw');
      const uniforms = rig.aim.lens.material.uniforms;
      assert(uniforms.map.value === vm.scopeRT.texture && uniforms.fade.value === 1, label + ' image hidden');
      const radius = projectedRadius(rig, view, label);
      const magnification = radius * submitted / base;
      assert(Math.abs(magnification - expected) < 0.01, label + ' measured ' + magnification);
      if (previous) assert(Math.abs(magnification - previous - 0.5) < 0.01, label + ' wrong zoom step');
      previous = magnification;
      checkCollimation(vm, w, radius, label);
      mouse(2, false);
    }
    if (!originalModels.includes(id)) {
      vm.invalidate(id);
      continue;
    }
    // The original 3.5× shares this housing and material. Its peripheral
    // zoom and projected centre must survive a compact-to-original swap.
    g.inventory[slot].setLoadout({ ...WEAPONS[id].defaults, optic: 'acog' });
    const original = equip(slot);
    settle();
    const base = camera.projectionMatrix.elements[5];
    mouse(2, true);
    settle();
    assert.equal(original.adsT, 1);
    assert.equal(original.zoom(), 1.3);
    assert.equal(original.lensZoom(), 3.5);
    assert(Math.abs(camera.projectionMatrix.elements[5] / base - 1.3) < 0.001);
    const radius = projectedRadius(vm.rig, view, id);
    assert(Math.abs(radius * submitted / base - 3.5) < 0.01);
    checkCollimation(vm, original, radius, id + ' 3.5x');
    mouse(2, false);
    vm.invalidate(id);
  }
});
