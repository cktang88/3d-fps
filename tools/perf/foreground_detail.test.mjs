import assert from 'node:assert/strict';
import test from 'node:test';
import { OrthographicCamera } from 'three';
import { lodReady, lodStats } from '../../src/render/Lod.js';
import { readFile } from 'node:fs/promises';
import { installForegroundDetail, foregroundDetail, requestForegroundDetail, fingerprint } from '../../src/render/ForegroundDetail.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { inputFixture } from '../qa/input_fixture.mjs';

test('Low foreground selects shared, seam-aware indices only for small projected detail', async t => {
  await lodReady;
  const { g, equip, input, tap } = await inputFixture(['m4', 'mp5', 'rpk']);
  const vm = g.viewmodel, scene = vm.viewScene, camera = vm.viewCam;
  GunModels.prototype._prepGun('optics', vm.models.src.optics);
  const bytes = new Uint8Array(await readFile(new URL('../../public/assets/models/foreground.bin', import.meta.url)));
  const src = vm.models.src.optics;
  const stale = src.clone(true);
  const first = stale.getObjectByProperty('isMesh', true);
  first.geometry = first.geometry.clone();
  first.geometry.index.array[0] ^= 1;
  assert.equal(installForegroundDetail(stale, bytes.buffer), false, 'stale source');
  const broken = bytes.slice(), data = new DataView(broken.buffer);
  broken[broken.length - 1] ^= 1;
  assert.equal(installForegroundDetail(src, broken.buffer), false, 'corrupt payload');
  data.setUint32(12, 0xffffffff, true);
  data.setUint32(4, fingerprint(broken.subarray(8)), true);
  assert.equal(installForegroundDetail(src, broken.buffer), false, 'invalid count');
  assert.equal(installForegroundDetail(src, bytes.slice(0, 8).buffer), false, 'truncated');
  let signal;
  const fetch = t.mock.method(globalThis, 'fetch', async (_, opts) => {
    signal = opts.signal;
    return { ok: true, arrayBuffer: () => new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }) };
  });
  const stalled = requestForegroundDetail();
  await new Promise(resolve => setImmediate(resolve));
  stalled(src);
  assert.ok(signal.aborted && !foregroundDetail(src), 'pending body survived rig assembly');
  fetch.mock.mockImplementation(async () => ({ ok: true, arrayBuffer: async () => bytes.buffer }));
  const ready = requestForegroundDetail();
  await new Promise(resolve => setImmediate(resolve));
  ready(src);
  assert.ok(foregroundDetail(src));
  const multi = src.clone(true);
  multi.traverse(o => { if (o.isMesh) o.material = [o.material]; });
  assert.ok(!foregroundDetail(multi), 'multi-material mesh inherited a single index');
  fetch.mock.restore();
  const advance = n => { while (n--) g.update(1 / 60); };
  function render(height, cam = camera) {
    scene.updateMatrixWorld(true);
    scene.onBeforeRender({ shadowMap: {} }, scene, cam, { height });
  }
  function quality(q) {
    g.settings.quality = q;
    vm.applyFeatures({ probe: 0, vmShadow: q ? 512 : 0 });
  }
  const reductions = new Map(), initial = lodStats.n;
  for (const i of [0, 1, 2, 0]) {
    if (i === 1) quality(2); // Build a second family at full quality, then switch live.
    equip(i); advance(70);
    const { optic, glass, reticle } = vm.rig.aim, pane = glass.geometry;
    render(1080);
    const parts = [];
    optic.traverse(o => {
      if (o.isMesh && o.geometry.index?.count >= 30000) parts.push([o, o.geometry]);
    });
    assert.equal(parts.length, i ? 2 : 1);
    const full = () => assert.ok(parts.every(([o, source]) => o.geometry === source));
    const reduced = () => {
      for (const [o, source] of parts) {
        const lod = o.geometry, id = source.uuid;
        assert.ok(lod.index.count < 0.6 * source.index.count && lod.index.count > 0);
        assert.ok(lod.boundingSphere === source.boundingSphere);
        for (const key of Object.keys(source.attributes)) assert.ok(lod.attributes[key] === source.attributes[key]);
        assert.ok(!reductions.has(id) || reductions.get(id) === lod, 'shared detail rebuilt');
        reductions.set(id, lod);
      }
      assert.ok(glass.geometry === pane && reticle.geometry === pane);
    };
    if (i === 1) { render(269); full(); quality(0); }
    render(269); reduced();
    render(1080); full();
    render(269); reduced();
    render(269, new OrthographicCamera()); full();
    const zoom = camera.zoom;
    camera.zoom *= 10; camera.updateProjectionMatrix();
    render(269); full();
    camera.zoom = zoom; camera.updateProjectionMatrix();
    render(269); reduced();
    // A static fallback animates with the inspection clock alone.
    assert.equal(vm._inspectWeight, 0);
    vm.inspectT = 0.5;
    render(269); full();
    vm.inspectT = 0;
    render(269); reduced();
    tap('KeyI'); advance(32);
    assert.ok(vm._inspectWeight > 0);
    render(269); full();
    input.down.add('Mouse2'); advance(64); render(269); reduced();
    quality(2); render(269); full();
    quality(0); render(269); reduced();
  }
  assert.equal(reductions.size, 3);
  assert.equal(lodStats.n, initial, 'unexpected runtime reduction');
});
