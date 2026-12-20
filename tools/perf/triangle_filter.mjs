// Run after npm run build. Compare the same paused scene with the filter on
// and off. Readbacks verify the image and are unsuitable for timing FPS.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 5197 } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const quality = process.argv.includes('--ultra') ? 3 : 2;
  await page.addInitScript(quality => {
    window.__qaFixedDt = 1 / 60;
    window.__qaSkipRender = true;
    // An existing profile without FastRender preferences should inherit the defaults.
    if (!localStorage.getItem('ironline.settings'))
      localStorage.setItem('ironline.settings', JSON.stringify({ quality, qualityAuto: false }));
  }, quality);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__game?.menu, null, { timeout: 240000 });
  const initial = await page.evaluate(() => {
    const g = window.__game, fast = g.renderer.fastRender;
    g.menu.open(false, 'settings');
    const batching = g.menu.main.querySelector('[data-set="fastRender"]');
    const filter = g.menu.main.querySelector('[data-set="fastRenderTriangles"]');
    const snapshot = () => [batching.checked, filter.checked, filter.disabled, fast.enabled, fast.triangles];
    const before = snapshot();
    filter.click();
    const both = snapshot();
    batching.click();
    const off = snapshot();
    const saved = JSON.parse(localStorage.getItem('ironline.settings'));
    batching.click();
    const restored = snapshot();
    filter.click();
    return { quality: g.settings.quality, before, both, off, restored, saved: [saved.fastRender, saved.fastRenderTriangles] };
  });
  assert.deepEqual(initial, {
    quality, before: [true, false, false, true, false], both: [true, true, false, true, true],
    off: [false, false, true, false, true], restored: [true, true, false, true, true], saved: [false, true],
  });
  console.log('Video switches passed on', quality === 3 ? 'Ultra' : 'High');
  await page.evaluate(async () => {
    const g = window.__game;
    g.menu.close();
    await g.startMatch('tdm');
    g.paused = false;
  });
  await page.waitForFunction(() => window.__game.bots.length > 0);
  const results = await page.evaluate(() => {
    const g = window.__game, R = g.renderer, r = R.renderer, gl = r.getContext();
    g.paused = true;
    const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
    const fast = R.fastRender;
    function render(batch, triangles) {
      Object.assign(fast, { enabled: batch || triangles, batch, triangles });
      const { uploads, batchPacks, batchReuses } = fast;
      r.info.reset();
      R.render(0);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return { calls: r.info.render.calls, triangles: r.info.render.triangles,
        uploads: fast.uploads - uploads, packs: fast.batchPacks - batchPacks, reused: fast.batchReuses - batchReuses };
    }
    return [0.3, 2.68].flatMap(yaw => {
      R.camera.position.set(0, 1.6, 20);
      R.camera.rotation.set(0, yaw, 0, 'YXZ');
      R.camera.updateMatrixWorld(true);
      render(false, false);
      render(true, true);
      const stock = render(false, false), reference = pixels.slice();
      return ['stock', 'triangles', 'batch', 'combined'].map(mode => {
        const metrics = mode === 'stock' ? stock : render(mode !== 'triangles', mode !== 'batch');
        let changed = 0;
        for (let i = 0; i < pixels.length; i++) if (reference[i] !== pixels[i]) changed++;
        return { yaw, mode, ...metrics, changed, glError: gl.getError() };
      });
    });
  });
  console.table(results);
  assert.deepEqual(errors, []);
  for (const row of results) {
    const stock = results.find(r => r.yaw === row.yaw && r.mode === 'stock');
    assert.equal(row.glError, 0);
    assert.equal(row.changed, 0, 'canvas bytes changed');
    if (row.mode === 'batch') assert.equal(row.triangles, stock.triangles);
    if (row.mode === 'triangles' || row.mode === 'combined')
      assert.ok(row.triangles > 0 && row.triangles < stock.triangles, 'expected fewer submitted triangles');
    if (row.mode === 'batch' || row.mode === 'combined')
      assert.ok(row.calls > 0 && row.calls < stock.calls, 'expected fewer draw calls');
  }
} finally {
  await browser?.close();
  await server.close();
}
