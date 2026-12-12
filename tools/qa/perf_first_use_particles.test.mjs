import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { Scene } from 'three';
import { Perf } from '../../src/render/Perf.js';
import { AmbParticles } from '../../src/world/ambience/AmbParticles.js';

test('first-use attributes submitted particle draws per camera and restores names after errors', async () => {
  const profile = name => JSON.parse(readFileSync(new URL('./suites/perf_first_use_' + name + '.json', import.meta.url)));
  const job = profile('particles');
  const script = readFileSync(new URL('../../' + job.scriptFile, import.meta.url), 'utf8');
  const scene = new Scene(), camera = {}, scopeCam = {};
  const pools = keys => Object.fromEntries(keys.map(k => [k, new AmbParticles(scene, { max: 8 })]));
  const fires = pools(['smoke', 'embers', 'flameP']), battle = pools(['smoke', 'tracers', 'flashes', 'blasts', 'fireballs']);
  scene.userData.perfOwner = 'ambience';
  fires.smoke.mesh.name = battle.smoke.mesh.name = 'smoke';
  const names = () => scene.children.map(o => o.name), original = names();
  fires.smoke.geo.instanceCount = 4;
  battle.smoke.geo.instanceCount = 2;
  const gl = { isContextLost: () => false }, render = { calls: 0, triangles: 0 };
  let frame, fail;
  const r = {
    info: { programs: [], memory: {}, render }, shadowMap: { render() {} },
    getContext: () => gl, getRenderTarget: () => null,
    renderBufferDirect(cam, world, geo) {
      if (!geo.instanceCount) return;
      render.calls++;
      render.triangles += 2 * geo.instanceCount;
    },
    render(world, cam) {
      const draw = pool => this.renderBufferDirect(cam, world, pool.geo, pool.mat, pool.mesh);
      draw(battle.blasts); // Perf also records attempted empty draws with zero calls.
      if (cam === camera) draw(fires.smoke);
      else if (frame === 3) draw(battle.smoke); // no smoke on the second zoom
      if (fail && frame === 27) throw Error('draw failure');
    },
  };
  const g = {
    ambience: { fires, battle }, viewmodel: { scopeCam }, renderer: { features: {}, scene, camera, renderer: r },
    inventory: [], bots: [], settings: {}, player: { position: {} }, currentWeapon: {}, menu: { close() {} },
    match: { start() {} }, async startMatch() { this.match.start(); },
    update() {
      if (window.__qaSkipRender) return;
      render.calls = render.triangles = 0;
      if (frame % 24 === 3) r.render(scene, scopeCam);
      r.render(scene, camera);
    },
  };
  g.perf = new Perf(g);
  const window = { __game: g, __qaSkipRender: true, __qa: {
    god() {}, sim() {}, tap() {}, releaseAll() {}, down() {}, place() {},
  } };
  const context = { window, performance, document: { hidden: false, addEventListener() {}, removeEventListener() {} },
    setInterval: () => 1, clearInterval() {}, requestAnimationFrame(fn) { frame++; fn(); } };
  const run = () => { frame = -1; return runInNewContext(script, context); };
  runInNewContext(profile('buffers').setup, context);
  const baseline = await run();
  assert(!baseline.frames.some(f => f.particlePools || f.objects));
  runInNewContext(job.setup, context);
  const { frames, gpu } = JSON.parse(JSON.stringify(await run()));
  assert.equal(JSON.stringify(frames.map(f => f.passCounts)), JSON.stringify(baseline.frames.map(f => f.passCounts)));
  assert.deepEqual(names(), original);
  assert.deepEqual(gpu.windows.map(w => w.status), ['disabled', 'disabled']);
  for (const f of frames) {
    assert.equal(!!f.particlePools, f.i % 24 < 14);
    if (f.particlePools) assert.deepEqual(f.particlePools.world, { 'fires.smoke': { calls: 1, tris: 8 } });
    assert(!f.objects);
  }
  assert.equal(frames[0].particlePools.pip_scope, undefined);
  assert.deepEqual(frames[3].particlePools.pip_scope, { 'battle.smoke': { calls: 1, tris: 4 } });
  assert.deepEqual(frames[27].particlePools.pip_scope, {});
  fail = true;
  await assert.rejects(run(), /draw failure/);
  assert.deepEqual(names(), original);
  assert.equal(g.perf._waiters.length, 0);
  assert(!r.__perfWrapped);
});
