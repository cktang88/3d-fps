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
  await page.addInitScript(() => { window.__qaFixedDt = 1 / 60; window.__qaSkipRender = true; });
  await page.goto(server.resolvedUrls.local[0] + '?fastrender=1');
  await page.waitForFunction(() => window.__game?.menu, null, { timeout: 240000 });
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
    function render(enabled) {
      R.fastRender.enabled = enabled;
      r.info.reset();
      R.render(0);
      gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return r.info.render.triangles;
    }
    return [0.3, 2.68].map(yaw => {
      R.camera.position.set(0, 1.6, 20);
      R.camera.rotation.set(0, yaw, 0, 'YXZ');
      R.camera.updateMatrixWorld(true);
      render(false); render(true);
      const stock = render(false), reference = pixels.slice();
      const filtered = render(true);
      let changed = 0;
      for (let i = 0; i < pixels.length; i++) if (reference[i] !== pixels[i]) changed++;
      return { yaw, stock, filtered, changed, glError: gl.getError() };
    });
  });
  console.table(results);
  assert.deepEqual(errors, []);
  for (const row of results) {
    assert.equal(row.glError, 0);
    assert.equal(row.changed, 0, 'canvas bytes changed');
    assert.ok(row.filtered > 0 && row.filtered < row.stock, 'expected fewer submitted triangles');
  }
} finally {
  await browser?.close();
  await server.close();
}
