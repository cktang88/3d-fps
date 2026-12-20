import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { startEffectBake } from '../../src/render/EffectBake.js';
import { effectShapes } from '../../src/render/EffectPixels.js';
import { moduleWorker } from './module_worker.mjs';

function shapes() {
  let state = 123;
  return effectShapes(() => ((state = Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// The old canvas ImageData and linear DataTexture source bytes with the
// same random draws for cracks, blood drops and fragment marks.
function compare(sheets) {
  const hash = createHash('sha256');
  for (const key of ['smoke', 'front', 'side', 'blast', 'concrete', 'concreteNormal',
    'metal', 'metalNormal', 'wood', 'woodNormal', 'dirt', 'dirtNormal', 'blood', 'scorch']) {
    hash.update(sheets[key]);
  }
  assert.equal(hash.digest('hex'), '9624a061f758891a17f050245ada68aa156e3f234f5a4c85be9af32c4c835fed');
}

test('effect worker transfers all fourteen sheets in the original formats', async () => {
  let resolve, worker, received;
  const stopped = new Promise(r => { resolve = r; });
  const finish = startEffectBake(() => {
    worker = moduleWorker(new URL('../../src/render/EffectWorker.js', import.meta.url));
    const terminate = worker.terminate;
    worker.terminate = () => resolve(terminate());
    return worker;
  }, shapes());
  const receive = worker.onmessage;
  worker.onmessage = event => { received = event.data; receive(event); };
  await stopped;
  const sheets = await finish();
  assert.ok(sheets === received, 'completed worker output was used');
  assert.ok(sheets.front instanceof Uint8Array);
  assert.ok(sheets.smoke instanceof Uint8ClampedArray);
  compare(sheets);
});

test('interrupted effect preparation reuses the sampled shapes and yields during recovery', async () => {
  let stops = 0;
  const finish = startEffectBake(() => ({
    postMessage() { this.onmessage({ data: { smoke: new Uint8Array(1) } }); },
    terminate() { stops++; },
  }), shapes());
  let resumed = false;
  setTimeout(() => { resumed = true; }, 0);
  const sheets = await finish();
  assert.ok(resumed);
  assert.equal(stops, 1);
  compare(sheets);
});
