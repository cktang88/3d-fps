import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as THREE from 'three';
import { loadPanorama } from '../../src/render/LoadPanorama.js';
import { moduleWorker } from './module_worker.mjs';

// Original HDRLoader output after the Level's sun alignment and optional
// solar mask. Include both the full and reduced lighting copies.
const sources = [
  ['tideway', 'bambanani_sunset_2k',
    '4b5542e06baa876bef87dbd0e912da84cd22d55fa610a49b39ff217e7ffd5913',
    '4932a51504e5c142f9f124f135829620b057cca389cbda29500e68e13923729d',
    '021e831777c7c44af7c2554f9f68212a6fd4e49ca51857b94a79093123fe2bd8'],
  ['depot', 'kloofendal_48d_partly_cloudy_puresky_2k',
    '13705de7c8a5073d03ea9b3d7adde92d1230b63667235f272bb6694072d59fad',
    '8801869593b79b00d7eea35724ee080dc69ca40321d3c8d475bf657c2c7400ff',
    'bfb1cd095a437cf0716b3ff783c5c3732754d5047103c4abd5544f1d2801f746'],
];

function check(texture, width, hash) {
  assert.ok(texture.isDataTexture && texture.version > 0);
  assert.equal(texture.image.width, width);
  assert.equal(texture.image.height, width / 2);
  assert.equal(texture.colorSpace, THREE.LinearSRGBColorSpace);
  assert.equal(texture.flipY, true);
  assert.equal(texture.type, THREE.HalfFloatType);
  assert.equal(texture.mapping, THREE.EquirectangularReflectionMapping);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.equal(texture.minFilter, THREE.LinearFilter);
  assert.equal(texture.generateMipmaps, false);
  assert.equal(createHash('sha256').update(texture.image.data).digest('hex'), hash);
}

for (const [id, name, sky, full, reduced] of sources) {
  test(id + ' panorama worker and blocked-worker path preserve lighting and bearing', async () => {
    const bytes = await readFile(new URL('../../public/assets/hdr/' + name + '.hdr', import.meta.url));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length);
    let transferred;
    const result = await loadPanorama(buffer, id, true, () => {
      const worker = moduleWorker(new URL('../../src/render/PanoramaWorker.js', import.meta.url));
      const post = worker.postMessage;
      worker.postMessage = data => {
        const receive = worker.onmessage;
        worker.onmessage = e => { transferred = e.data.hdr.data; receive(e); };
        post(data);
      };
      return worker;
    });
    assert.ok(result.hdr.image.data === transferred);
    assert.equal(buffer.byteLength, bytes.length);
    check(result.hdr, 2048, sky);
    check(result.lighting, 1024, reduced);
    const local = await loadPanorama(buffer, id, false, () => { throw Error('blocked'); });
    check(local.hdr, 2048, sky);
    check(local.lighting, 2048, full);
    assert.deepEqual(result.info, local.info);
    assert.ok(result.info.dir.isVector3 && result.info.horizon.isColor);
  });
}
