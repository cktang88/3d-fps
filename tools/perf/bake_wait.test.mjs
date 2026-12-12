// node --test tools/perf/bake_wait.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Pvs } from '../../src/render/Pvs.js';
import { Navigation } from '../../src/game/bots/Navigation.js';

for (const path of ['pvs/level.json', 'nav/level.json', 'nav/level.bin']) {
  test('optional bake stops waiting for an incomplete 200 response from ' + path, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const nav = new Navigation({ navGeos: [] }), pvs = new Pvs({});
    const requests = [];
    t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
      requests.push({ url, signal });
      if (!url.endsWith(path)) return Response.json({ hash: nav.inputHash() });
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(Uint8Array.of(123));
          signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
        },
      }));
    });
    const loading = path.startsWith('pvs') ? pvs.load() : nav.loadBaked();
    await new Promise(setImmediate);
    assert(requests.at(-1).url.endsWith(path));
    const signal = requests[0].signal;
    assert(requests.every(r => r.signal === signal), 'metadata and data should share one budget');
    t.mock.timers.tick(4999);
    assert(!signal.aborted);
    t.mock.timers.tick(1);
    assert(signal.aborted);
    assert.equal(await loading, false);
    assert(!nav.baked && !pvs.enabled);
  });
}
