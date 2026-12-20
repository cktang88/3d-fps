import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { orientHDR, maskSolarCore, clampedHDR } from '../world/LevelEnv.js';

// Raw HDR photographs need a solar bearing and a second, clamped copy
// for image-based lighting. Packed daylight skies already have a bearing.
export function preparePanorama(buffer, mapId, software) {
  const hdr = new HDRLoader().createDataTexture(buffer);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const info = orientHDR(hdr, Math.atan2(0.89, -0.45));
  if (mapId !== 'tideway') maskSolarCore(hdr, info);
  return { hdr, info, lighting: clampedHDR(hdr, 6, software) };
}
