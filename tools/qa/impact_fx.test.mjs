// node --test tools/qa/impact_fx.test.mjs
// Bullet strike visuals: per-surface plans, the pools each surface fills,
// grazing decals, the shared ricochet decision and lighting at night.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import * as THREE from 'three';
import { impactPlan, lookName, LOOKS } from '../../src/render/ImpactLook.js';
import { fxLightAt } from '../../src/render/FxLight.js';
import { Effects } from '../../src/render/Effects.js';

function stubCanvas(t) {
  const gradient = () => ({ addColorStop() {} });
  const ctx = {
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    createLinearGradient: gradient, createRadialGradient: gradient, putImageData() {}, fillRect() {},
  };
  const original = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { if (original) globalThis.document = original; else delete globalThis.document; });
}

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const floorPhysics = { raycast: (o, dir) => (dir.y < 0 ? { point: V(o.x, 0, o.z), normal: V(0, 1, 0), distance: o.y } : null) };
const pools = fx => ['smoke', 'dust', 'sparks', 'flashes', 'debris', 'shards', 'haze'].map(k => fx[k]);
const counts = fx => Object.fromEntries(['dust', 'sparks', 'flashes', 'debris', 'shards'].map(k => [k, fx[k].count]));

test('surface tags map onto the same looks as their sounds', () => {
  for (const [tag, look] of [['asphalt', 'concrete'], ['tiles', 'concrete'], ['gravel', 'dirt'], ['sandbag', 'dirt'],
    ['fabric', 'soft'], ['foliage', 'soft'], ['brick', 'brick'], ['metal', 'metal'], ['mystery', 'concrete']]) {
    assert.equal(lookName(tag), look, tag);
  }
  for (const name of Object.keys(LOOKS)) assert.equal(lookName(name), name);
});

test('glacier hits shed pale ice chips without sparks or a dirt decal', () => {
  for (const dn of [-1, -.1]) {
    const { look, decal, sparks } = impactPlan('ice', { dn, rnd: () => 0 });
    assert(look.chips && look.shards && look.burst);
    assert(look.chip[2] > look.chip[0] && look.dust[0] > .7);
    assert.equal(sparks, 0);
    assert.equal(decal, null);
  }
});

test('metal: sheet is holed, plate dents, grazing hits skid and throw more sparks', () => {
  const rnd = () => 0.25;
  const sheet = impactPlan('metal', { dn: -1, weight: 'light', rnd });
  const plate = impactPlan('metal', { dn: -1, weight: 'heavy', rnd });
  const skim = impactPlan('metal', { dn: -0.08, weight: 'light', rnd });
  assert(sheet.frame >= 2 && plate.frame <= 1, 'punched hole versus dent tiles');
  assert(skim.frame <= 1, 'a graze skids rather than holes');
  assert(skim.sparks > plate.sparks && plate.sparks > sheet.sparks);
  assert(skim.stretch > 1.7 && sheet.stretch < 1.05);
  assert(impactPlan('metal', { exit: true, weight: 'heavy', rnd }).frame >= 2, 'an exit is always a hole');
  // Masonry sparks rarely and never head-on; soft faces and water leave no mark.
  assert.equal(impactPlan('concrete', { dn: -1, rnd: () => 0.99 }).sparks, 0);
  for (const s of ['fabric', 'water', 'foliage', 'glass']) assert.equal(impactPlan(s).decal, null, s);
  assert.equal(impactPlan('gravel').decal, 'dirt');
  assert(impactPlan('concrete', { dn: -0.1 }).spall && !impactPlan('concrete', { dn: -1 }).spall);
});

test('each surface fills its own pools and decal', t => {
  stubCanvas(t);
  const fx = new Effects({ renderer: { scene: new THREE.Scene() }, physics: floorPhysics });
  const wall = V(0, 0, 1), head = V(0, 0, -1), p = V(0, 1.2, 0);
  const marks = () => Object.fromEntries(Object.entries(fx.decals).map(([k, d]) => [k, d.mesh.count]));
  const seen = {};
  for (const surface of ['concrete', 'metal', 'wood', 'dirt', 'fabric', 'water', 'glass', 'snow', 'ice']) {
    fx.reset();
    const before = marks();
    fx.impact(p, surface === 'dirt' || surface === 'water' ? V(0, 1, 0) : wall, surface, surface === 'dirt' || surface === 'water' ? V(0, -1, 0) : head, { weight: 'medium' });
    const after = marks(), added = Object.keys(after).filter(k => after[k] > before[k]);
    seen[surface] = { ...counts(fx), decals: added };
  }
  assert.deepEqual(seen.concrete.decals, ['concrete']);
  assert.deepEqual(seen.metal.decals, ['metal']);
  assert.deepEqual(seen.wood.decals, ['wood']);
  assert.deepEqual(seen.dirt.decals, ['dirt']);
  for (const s of ['fabric', 'water', 'glass', 'snow', 'ice']) assert.deepEqual(seen[s].decals, [], s);
  assert(seen.snow.dust >= 4 && !seen.snow.debris);
  assert(seen.ice.debris >= 5 && !seen.ice.sparks && !seen.ice.flashes);
  // Metal: bright sparks and a flash, little dust; masonry: dust, chips and grit, no sparks head-on.
  assert(seen.metal.sparks >= 6 && seen.metal.flashes === 1 && seen.metal.dust <= 2);
  assert(seen.concrete.dust >= 5 && seen.concrete.debris >= 5 && seen.concrete.shards >= 4);
  assert(seen.wood.shards >= 8 && seen.wood.sparks === 0, 'splinters and fibres');
  assert(seen.dirt.debris >= 6 && seen.dirt.dust >= 6, 'clods and a soil plume');
  assert(seen.water.shards >= 8 && seen.water.debris === 0, 'a droplet column');
  assert(seen.fabric.shards >= 3 && seen.fabric.sparks === 0, 'a puff of fibres');
  assert(seen.glass.flashes === 1 && seen.glass.sparks >= 2, 'a cold glint');
  // Water and soil columns rise.
  fx.reset();
  fx.impact(p, V(0, 1, 0), 'water', V(0.3, -0.95, 0).normalize());
  for (let i = 0; i < fx.shards.count; i++) assert(fx.shards.v[i * 3 + 1] > 1.5);
});

test('a grazing round stretches its mark along its path, and a ricochet streaks off the reflection', t => {
  stubCanvas(t);
  const fx = new Effects({ renderer: { scene: new THREE.Scene() }, physics: floorPhysics });
  const n = V(0, 0, 1), dir = V(1, 0, -0.12).normalize();
  fx.impact(V(0, 1, 0), n, 'concrete', dir, { ricochet: true });
  const m = new THREE.Matrix4(), pool = fx.decals.concrete;
  pool.mesh.getMatrixAt(0, m);
  const x = V(0, 0, 0).setFromMatrixColumn(m, 0), y = V(0, 0, 0).setFromMatrixColumn(m, 1);
  assert(x.length() > 1.6 * y.length(), 'stretched');
  assert(Math.abs(x.clone().normalize().x) > 0.95, 'along the path');
  // The ricochet: a fast spark leaving along the reflected path.
  const refl = dir.clone().reflect(n);
  let best = 0;
  for (let i = 0; i < fx.sparks.count; i++) {
    const v = V(fx.sparks.v[i * 3], fx.sparks.v[i * 3 + 1], fx.sparks.v[i * 3 + 2]);
    if (v.length() > 25) best = Math.max(best, v.normalize().dot(refl));
  }
  assert(best > 0.9, 'no ricochet streak along the reflection');
  fx.reset();
  fx.impact(V(0, 1, 0), n, 'concrete', dir, { ricochet: false });
  for (let i = 0; i < fx.sparks.count; i++) assert(Math.hypot(fx.sparks.v[i * 3], fx.sparks.v[i * 3 + 1], fx.sparks.v[i * 3 + 2]) < 25);
});

test('one ricochet roll serves the sound and the streak', async () => {
  globalThis.window ??= {};
  const hooks = registerHooks({ load(url, ctx, next) {
    const stub = source => ({ format: 'module', source, shortCircuit: true });
    if (url.endsWith('.css')) return stub('');
    if (url.endsWith('/render/Renderer.js')) return stub("export * from './Renderer.js?real'; export class Renderer {}");
    if (url.endsWith('/render/Perf.js')) return stub('export class Perf { mark() {} }');
    if (url.endsWith('/render/ShadowCache.js')) return stub('export class StaticShadowCache {}');
    return next(url, ctx);
  } });
  const { Game } = await import('../../src/game/Game.js');
  hooks.deregister();
  const log = [];
  const g = {
    player: { position: V(0, 0, 2) }, physics: { raycast: () => null },
    effects: { impact: (p, n, s, d, opts) => log.push(['fx', opts.ricochet]) },
    audio: { bulletImpact: (p, s, opts) => log.push(['audio', opts.ricochet]) },
    _metalWeight: () => 'medium',
  };
  const random = Math.random;
  try {
    for (const roll of [0, 0.999]) {
      Math.random = () => roll;
      log.length = 0;
      Game.prototype.onBulletImpact.call(g, V(0, 1, 0), V(0, 0, 1), 'metal', V(1, 0, -0.1).normalize(), {});
      assert.deepEqual(log, [['fx', roll === 0], ['audio', roll === 0]]);
    }
    // Exits and soft faces never ricochet.
    Math.random = () => 0;
    log.length = 0;
    Game.prototype.onBulletImpact.call(g, V(0, 1, 0), V(0, 0, 1), 'fabric', V(1, 0, -0.1).normalize(), {});
    Game.prototype.onBulletImpact.call(g, V(0, 1, 0), V(0, 0, 1), 'metal', V(1, 0, -0.1).normalize(), {}, true);
    assert.deepEqual(log, [['fx', false], ['audio', false], ['fx', false]]);
  } finally { Math.random = random; }
});

test('strike puffs take the local light: dark at night, daylight unchanged', t => {
  stubCanvas(t);
  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0x3a332c, 0x18130f, 0.6);
  scene.add(hemi);
  scene.environment = new THREE.Texture();
  scene.environmentIntensity = 0.1;
  const sun = new THREE.DirectionalLight(0xffffff, 0);
  const night = { renderer: { scene }, level: { sun, indoorVolumes: [] }, physics: floorPhysics };
  const dark = fxLightAt(night, V(0, 1, 0));
  assert(dark.every(c => c < 0.15), 'a night street without lamps: ' + dark);
  // Daylight on an overcast Depot (Conditions: rain, day).
  sun.intensity = 3.4 * (1 - 0.83 * 0.76); sun.color.setHex(0xfff1da);
  hemi.color.setHex(0x8fa2bd); hemi.groundColor.setHex(0x4a3a2c); hemi.intensity = 0.82;
  scene.environmentIntensity = 0.63;
  const day = fxLightAt(night, V(0, 1, 0));
  assert(day.every(c => c > 0.7 && c < 1.3), 'daylight: ' + day);
  // Indoors the sun is mostly shut out and the room's fill takes over.
  const room = new THREE.Box3(V(-5, 0, -5), V(5, 4, 5));
  room.userData = { fill: [0.05, 0.045, 0.04] };
  night.level.indoorVolumes.push(room);
  const inside = fxLightAt(night, V(0, 1, 0));
  assert(inside[0] < day[0] * 0.7, 'indoors: ' + inside);
  // The pools scale their colour by it at spawn.
  const fx = new Effects(night);
  sun.intensity = 0; hemi.color.setHex(0x3a332c); hemi.groundColor.setHex(0x18130f); hemi.intensity = 0.6;
  scene.environmentIntensity = 0.1; night.level.indoorVolumes.length = 0;
  fx.impact(V(0, 1, 0), V(0, 0, 1), 'concrete', V(0, 0, -1));
  assert(fx.dust.col[0] < 0.74 * 0.15, 'unlit dust would glow at night');
  // Spawns from other modules use the camera's light once an update ran.
  fx.update(0, new THREE.PerspectiveCamera());
  fx.dust.count = 0;
  fx.dust.spawn({ x: 0, y: 0, z: 0, color: [1, 1, 1] });
  assert(fx.dust.col[0] < 0.15);
});

test('outdoor puffs drift downwind; indoors they hang', t => {
  stubCanvas(t);
  const scene = new THREE.Scene();
  const room = new THREE.Box3(V(10, 0, -5), V(20, 4, 5));
  const g = { renderer: { scene }, level: { sun: new THREE.DirectionalLight(0xffffff, 1), indoorVolumes: [room] },
    physics: floorPhysics, ambience: { wind: V(2, 0, 0) } };
  const fx = new Effects(g);
  fx.explosion(V(0, 0.1, 0));
  fx.explosion(V(15, 0.1, 0));
  const camera = new THREE.PerspectiveCamera();
  for (let i = 0; i < 120; i++) fx.update(1 / 20, camera);
  let out = 0, inn = 0, no = 0, ni = 0;
  for (let i = 0; i < fx.haze.count; i++) {
    const x = fx.haze.p[i * 3], z = fx.haze.p[i * 3 + 2];
    if (x < 8) { out += x; no++; } else { inn += x - 15; ni++; }
    assert(Math.abs(z) < 6);
  }
  assert(no && ni);
  assert(out / no > 2, 'outdoor haze should lean downwind: ' + (out / no));
  assert(Math.abs(inn / ni) < 1, 'indoor haze should stay put: ' + (inn / ni));
  for (const sys of pools(fx)) assert(sys.count <= sys.max);
});

test('strike dust is front-loaded, stays off the face and fades into it', t => {
  stubCanvas(t);
  const fx = new Effects({ renderer: { scene: new THREE.Scene() }, physics: floorPhysics });
  const n = V(0, 0, 1), p = V(0, 1.2, 0), d = n.dot(p), camera = new THREE.PerspectiveCamera();
  // Opacity the strike's dust leaves over time, summed over cards.
  const opacity = () => { let a = 0; for (let i = 0; i < fx.dust.count; i++) a += fx.dust.geo.attributes.iCol.getW(i); return a; };
  for (const [surface, dir] of [['concrete', V(0, 0, -1)], ['concrete', V(0.96, 0, -0.28).normalize()], ['metal', V(0, 0, -1)], ['wood', V(0, 0, -1)]]) {
    fx.reset();
    fx.impact(p, n, surface, dir, { weight: 'medium' });
    const series = [];
    let time = 0;
    for (const at of [0.05, 0.2, 0.5, 1, 2, 2.5]) {
      while (time < at - 1e-6) { fx.update(0.025, camera); time += 0.025; }
      series.push(opacity());
      const pl = fx.dust.geo.attributes.iPlane;
      for (let i = 0; i < fx.dust.count; i++) {
        // Every card knows the face it rose from and its centre stays in front of it.
        assert(Math.abs(pl.getZ(i) * 0.08 - 1) < 1e-6 || Math.abs(pl.getZ(i) * 0.18 - 1) < 1e-6, 'contact plane');
        assert(fx.dust.p[i * 3 + 2] - d > 0.02, `${surface} dust centre behind or on the face`);
      }
    }
    const [a05, a20, a50, a100, , a250] = series;
    assert(a05 > 0, surface);
    assert(a20 < a05 && a50 < 0.4 * a05, `${surface} dust should thin fast: ${series.map(v => v.toFixed(2))}`);
    assert(a100 < 0.2 * a05, `${surface} only a faint haze after a second`);
    assert.equal(a250, 0, `${surface} strike dust gone by 2.5 s`);
  }
  // No strike puff starts out as a solid body: the dust pool keeps the atlas falloff.
  assert.equal(fx.dust.mat.uniforms.solid.value, 0);
});
