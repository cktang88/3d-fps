import * as THREE from 'three';
import { preparePanorama } from './Panorama.js';

function createWorker() {
  return new Worker(new URL('./PanoramaWorker.js', import.meta.url), { type: 'module' });
}

// Match HDRLoader's default RGBA half texture. The worker transfers the
// image buffers, leaving texture ownership and upload on the WebGL thread.
function fromImage({data, width, height}) {
  if (!(data instanceof Uint16Array) || !width || !height || data.length !== width * height * 4)
    throw Error('Incomplete HDR panorama');
  const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}

export async function loadPanorama(buffer, mapId, software, factory = createWorker) {
  let worker, timer;
  try {
    worker = factory();
    const {hdr, info, lighting} = await new Promise((resolve, reject) => {
      worker.onmessage = e => resolve(e.data);
      worker.onerror = e => { e.preventDefault?.(); reject(e); };
      worker.onmessageerror = reject;
      timer = setTimeout(() => reject(Error('HDR worker timeout')), 10000);
      // FileLoader can share these bytes with other consumers. Retain the
      // compressed source for failure recovery and avoid a second request.
      worker.postMessage({ buffer, mapId, software });
    });
    info.dir = new THREE.Vector3().copy(info.dir);
    for (const k of ['horizon','sunHorizon','zenith','sunColor']) info[k] = new THREE.Color().copy(info[k]);
    return { hdr: fromImage(hdr), info, lighting: fromImage(lighting) };
  } catch {
    return preparePanorama(buffer, mapId, software);
  } finally {
    clearTimeout(timer);
    worker?.terminate();
  }
}
