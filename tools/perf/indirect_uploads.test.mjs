import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';

globalThis.window = {};
const { uploadRing } = await import('../../src/render/UploadRing.js');

function fixture(t) {
  const box = new T.BoxGeometry(), material = new T.MeshStandardMaterial();
  const batch = new T.BatchedMesh(3, 24, 36, material);
  const id = batch.addGeometry(box);
  const camera = new T.PerspectiveCamera(70, 1, 0.05, 100);
  for (const z of [-2, -3, -5]) batch.setMatrixAt(batch.addInstance(id), new T.Matrix4().makeTranslation(0, 0, z));
  batch.updateMatrixWorld();
  t.after(() => { uploadRing.enabled = false; batch.dispose(); box.dispose(); material.dispose(); });
  return { batch, draw(ids, shadow = false) {
    if (shadow) batch.onBeforeShadow({}, null, camera, camera, batch.geometry, material);
    else batch.onBeforeRender({}, null, camera, batch.geometry, material);
    assert.equal(batch._multiDrawCount, ids.length);
    const tex = batch._indirectTexture;
    assert.deepEqual([...tex.image.data.slice(0, ids.length)], ids);
    return tex;
  } };
}

test('static instance draws reuse one texture across empty frames and matching prefixes', t => {
  const { batch, draw } = fixture(t);
  const tex = batch._indirectTexture;
  const start = tex.version;
  assert.equal(draw([0, 1, 2]), tex);
  assert.equal(tex.version, start + 1);
  draw([0, 1, 2], true);
  batch.setVisibleAt(2, false);
  draw([0, 1]);
  batch.setVisibleAt(0, false);
  batch.setVisibleAt(1, false);
  draw([]);
  batch.setVisibleAt(0, true);
  draw([0]);
  assert.equal(tex.version, start + 1);
  batch.setVisibleAt(0, false);
  batch.setVisibleAt(1, true);
  assert.equal(draw([1]), tex);
  assert.equal(tex.version, start + 2);
  assert.equal(batch._idRing.list.length, 1);
});

test('switching the upload benchmark preserves the current binding and restores it on a failed sort', t => {
  const { batch, draw } = fixture(t);
  const original = draw([0, 1, 2]);
  uploadRing.enabled = true;
  batch.setVisibleAt(0, false);
  const next = draw([1, 2]);
  assert.notEqual(original, next);
  batch.setVisibleAt(0, true);
  assert.equal(draw([0, 1, 2]), original);
  uploadRing.enabled = false;
  batch.setVisibleAt(0, false);
  assert.equal(draw([1, 2]), original);
  batch.setCustomSort(list => { list.length = 0; throw Error('failed sort'); });
  assert.throws(() => draw([]), /failed sort/);
  assert.equal(batch._indirectTexture, original);
  batch.setCustomSort(null);
  assert.equal(draw([1, 2]), original);
});
