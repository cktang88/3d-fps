import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { runSliced } from '../../src/core/TaskBudget.js';
import { startFormwork } from '../../src/world/maps/MapTextures.js';
import { formworkSteps } from '../../src/world/maps/TidewayFormwork.js';
import { moduleWorker } from './module_worker.mjs';

// Raw RGBA pixels from the two original canvas paint operations on Tideway.
function compare(pixels) {
  assert.ok(pixels);
  assert.equal(pixels.map.length, 512 * 1024 * 4);
  assert.equal(pixels.normalMap.length, 512 * 1024 * 4);
  assert.equal(createHash('sha256').update(pixels.map).update(pixels.normalMap).digest('hex'),
    'ab24a48b89649a730944cfd3d91ac46b53908eda0429822d86b6590eecdf3671');
}

test('Tideway formwork transfers both original panels and releases the worker', async () => {
  let resolve;
  const stopped = new Promise(r => { resolve = r; });
  const take = startFormwork(() => {
    const worker = moduleWorker(new URL('../../src/world/maps/TidewayFormworkWorker.js', import.meta.url));
    const terminate = worker.terminate;
    worker.terminate = () => resolve(terminate());
    return worker;
  });
  await stopped;
  compare(take());
  assert.equal(take(), undefined);
});

test('a blocked, late or corrupt worker cannot stall the hall build', async () => {
  assert.equal(startFormwork(() => { throw Error('blocked'); })(), undefined);
  for (const failure of ['late','truncated','error','decode']) {
    let stops = 0;
    const worker = { terminate() { stops++; } };
    const take = startFormwork(() => worker);
    if (failure === 'truncated') worker.onmessage({data:{map:new Uint8ClampedArray(10)}});
    if (failure === 'error') worker.onerror({});
    if (failure === 'decode') worker.onmessageerror();
    assert.equal(take(), undefined);
    assert.equal(stops, 1);
  }
  let breaks = 0;
  const fallback = await runSliced(formworkSteps(), { spent:true, pause() { breaks++; } });
  assert.ok(breaks >= 64);
  compare(fallback);
});
