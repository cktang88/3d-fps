// node tools/qa/flash_anchor_motion.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Box3, Matrix4, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { inputFixture } from './input_fixture.mjs';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { Effects } from '../../src/render/Effects.js';
import { ATTACHMENTS, PRIMARY_LIST, SECONDARY_LIST, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip, mouse, key } = await inputFixture(ids);
g.settings.leanMode = 'hold'; // Each assembly holds one key down without releasing the last.
const vm = g.viewmodel, flash = vm.flash, models = new GunModels({});
for (const [id, mesh] of Object.entries(vm.models.src)) models._prepGun(id, mesh);
const point = new Vector3(), matrix = new Matrix4();

// Measure visible geometry independently of the authored markers. The MP5
// has a second, unrelated shape above the end ring in the same primitive.
function cap(rig, part, back = false) {
  const inverse = rig.root.matrixWorld.clone().invert();
  const bounds = new Box3();
  function scan(limit) {
    part.traverseVisible(mesh => {
      if (!mesh.isMesh || !mesh.material.visible || mesh.material.transparent) return;
      if (part === rig.gun && rig.owned.has(mesh.geometry)) return;
      matrix.multiplyMatrices(inverse, mesh.matrixWorld);
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(matrix);
        if (rig.stats.id === 'mp5' && mesh.name === 'Body' && point.y > 0.11) continue;
        if (limit == null || Math.abs(point.z - limit) <= 0.001) bounds.expandByPoint(point);
      }
    });
    assert(!bounds.isEmpty(), rig.stats.id + ' missing geometry on ' + part.name);
  }
  scan();
  const z = back ? bounds.max.z : bounds.min.z;
  bounds.makeEmpty();
  scan(z);
  const span = bounds.getSize(point);
  if (rig.fp) assert(span.x > 0.01 && Math.abs(span.x - span.y) < 0.0015, part.name + ' end ring');
  return bounds.getCenter(new Vector3()).setZ(z);
}

const bodies = { m4: 'Body', ak: 'WeaponBodyGeometry', rpk: 'WeaponBodyGeometry',
  mp5: 'Body', m870: 'Body', p226: 'Body_11' };
function endpoint(rig, label) {
  rig.root.updateWorldMatrix(true, true);
  const body = rig.fp ? rig.gun.getObjectByName(bodies[rig.stats.id] ?? 'Body_1') : rig.gun;
  let end = cap(rig, body);
  let builtIn = false;
  rig.gun.traverseVisible(mesh => {
    if (mesh.isMesh && /^(MuzzleDevice|Suppressor)Geometry$/.test(mesh.name)) builtIn = true;
  });
  for (const [name, enabled] of [['ExtendedSleeve', rig.stats.rpkScale], ['EndAccessory', rig.stats.att.muzzle && !builtIn]]) {
    const part = rig.gun.getObjectByName(name);
    assert.equal(!!part, !!enabled, label + ' missing or extra ' + name);
    if (!part) continue;
    assert(end.distanceTo(cap(rig, part, true)) < 0.0003, label + ' detached or overlapping ' + name);
    end = cap(rig, part);
  }
  return end;
}

function frame(rig, end, label) {
  vm.onFire();
  g.update(1 / 60);
  vm.viewCam.updateMatrixWorld(true);
  const world = end.clone().applyMatrix4(rig.root.matrixWorld);
  const axis = new Vector3(0, 0, -1).transformDirection(rig.root.matrixWorld);
  assert(rig.muzzle.getWorldPosition(point).distanceTo(world) < 0.00015, label + ' misplaced effect marker');
  assert(rig.muzzle.getWorldDirection(point).negate().dot(axis) > 0.99999, label + ' reversed marker');
  if (rig.stats.suppressed || vm.hidden) {
    assert(!flash.visible && !flash.fill.intensity, label + ' unexpected foreground light');
    assert.equal(flash.spill > 0, !rig.stats.suppressed && !g.settings.reduceMotion, label + ' overlay light');
    return;
  }
  assert(flash.visible && flash.fill.intensity > 0, label + ' missing light');
  for (const card of flash.children) {
    assert(card.getWorldPosition(point).distanceTo(world) < 0.00015, label + ' detached card');
  }
  const forward = flash.side.localToWorld(new Vector3(0, 0, -1)).sub(flash.side.getWorldPosition(point)).normalize();
  assert(forward.dot(axis) > 0.99999, label + ' misdirected strip');
  assert(flash.front.getWorldDirection(point).dot(vm.viewCam.getWorldDirection(new Vector3())) < -0.99999);
  const { paired, shoulder } = flash.front.material.uniforms;
  assert.equal(paired.value, rig.stats.att.muzzle === 'brake' && !g.settings.reduceMotion, label);
  if (g.settings.reduceMotion) assert(!shoulder.value.length() && !flash.spill, label + ' reduced motion');
  else {
    const { x, y } = shoulder.value;
    const up = Math.sin(flash.roll) * x + Math.cos(flash.roll) * y;
    assert.equal(up > (vm.adsBlend ? 0.30 : 0.20), rig.stats.att.muzzle === 'compensator', label);
  }
}

let assemblies = 0;
const widths = new Map();
for (const [slot, id] of ids.entries()) {
  const w = g.inventory[slot], base = WEAPONS[id];
  const options = slot => [undefined, ...base.attachments.filter(key => ATTACHMENTS[key].slot === slot)];
  let original;
  for (const barrel of options('barrel')) for (const muzzle of options('muzzle')) {
    w.setLoadout({ ...base.defaults, barrel, muzzle });
    equip(slot);
    const rig = vm.rig, label = [id, barrel, muzzle].filter(Boolean).join('/');
    original ??= rig;
    assert(rig.hipRot.equals(original.hipRot) && rig.adsRot.equals(original.adsRot), label + ' changed pose');
    const end = endpoint(rig, label);
    g.settings.reduceMotion = false;
    for (let i = 0; i < 40; i++) g.update(1 / 30);
    frame(rig, end, label + ' hip');
    if (id === 'm4' && !barrel && !rig.stats.suppressed) {
      const p = flash.front.getWorldPosition(point).applyMatrix4(vm.viewCam.matrixWorldInverse);
      widths.set(muzzle, flash.front.scale.x * vm.viewCam.projectionMatrix.elements[5] / -p.z);
    }
    mouse(2, true);
    for (let i = 0; i < 24; i++) g.update(1 / 30);
    assert.equal(w.adsT, 1, label);
    frame(rig, end, label + ' zoom');
    key(assemblies % 2 ? 'KeyQ' : 'KeyE', true);
    for (let i = 0; i < 15; i++) g.update(1 / 30);
    assert.equal(Math.abs(g.player.lean), 1);
    frame(rig, end, label + ' lean');
    g.settings.reduceMotion = true;
    frame(rig, end, label + ' reduced');
    assemblies++;
  }
}
assert(widths.get('flashhider') < widths.get(undefined) * 0.96, 'compact variant lost under screen cap');

// Third-person particles and world illumination should follow the same profile.
function worldFlash(muzzle, silent = false) {
  const result = { width: 0, power: 0 };
  const effects = {
    flashes: { spawn: p => { result.width = p.size0; } }, smoke: { spawn() {} },
    flashLight: (pos, power) => { result.power = power; },
  };
  Effects.prototype.muzzleFlash.call(effects, new Vector3(), new Vector3(0, 0, -1), 1, silent, muzzle);
  return result;
}
const plain = worldFlash(), compact = worldFlash('flashhider');
assert(compact.width < plain.width && compact.power < plain.power);
assert(worldFlash('compensator').power > plain.power);
assert(worldFlash('brake').power > worldFlash('compensator').power);
assert.deepEqual(worldFlash('suppressor'), { width: 0, power: 0 });
assert.deepEqual(worldFlash(undefined, true), { width: 0, power: 0 });

// A rotated child must drive the strip even if its parent's pose is fixed.
const anchor = vm.rig.muzzle;
anchor.rotation.set(0.1, -0.2, 0.3);
flash.start(1);
flash.update(1 / 60, anchor, 0, false);
assert(flash.side.getWorldDirection(point).dot(anchor.getWorldDirection(new Vector3())) > 0.99999);
assert(flash.front.getWorldDirection(point).dot(vm.viewCam.getWorldDirection(new Vector3())) < -0.99999);

// A missing streamed rig can select an older model with different transforms
// and a built-in part. Check the outer surface and seams on that path too.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
for (const key of Object.keys(vm.models.fp)) {
  const data = await readFile(new URL('../../public/assets/models/weapons/' + key + '.glb', import.meta.url));
  const { scene } = await loader.parseAsync(Uint8Array.from(data).buffer, '');
  const model = key === 'shotgun' ? models.normaliseShotgun(scene) : scene;
  models._prepGun(key, model);
  vm.models.src[key] = model;
}
vm.models.fp = {};
let fallback = 0;
for (const [slot, id] of ids.entries()) {
  vm.invalidate(id);
  const base = WEAPONS[id];
  for (const muzzle of [undefined, ...base.attachments.filter(key => ATTACHMENTS[key].slot === 'muzzle')]) {
    g.inventory[slot].setLoadout({ ...base.defaults, muzzle });
    equip(slot);
    const rig = vm.rig, label = [id, 'fallback', muzzle].filter(Boolean).join('/');
    const end = endpoint(rig, label);
    rig.root.worldToLocal(rig.muzzle.getWorldPosition(point));
    assert(end.distanceTo(point) < 0.0003, label + ' marker');
    fallback++;
  }
}
console.log('Checked end rings, assembly contacts and flash alignment on', ids.length, 'models,', assemblies,
  'first-person variants and', fallback, 'fallback variants.');
