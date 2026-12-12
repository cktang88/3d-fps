import * as THREE from 'three';
import { makeNoise } from './ProcTex.js';

let atlas;

/** Four folded, ember-edged billows in linear colour. Bake once at load time
 * so the burst still uses the ordinary instanced particle shader. */
export function blastTexture() {
  if (atlas) return atlas;
  const size = 96, width = size * 2;
  const data = new Uint8Array(width * width * 4);
  const noise = makeNoise(71);
  for (let tile = 0; tile < 4; tile++) {
    const ox = tile % 2 * size, oy = (tile >> 1) * size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = (x + 0.5) * 2 / size - 1, v = (y + 0.5) * 2 / size - 1;
      const r = Math.sqrt(u * u + v * v);
      if (r >= 0.96) continue;
      const tx = tile * 31 + u * 3.4, ty = v * 3.4;
      const curl = noise(tx, ty, 5) - 0.5;
      const fold = noise(tx + 3 * curl, ty - 2 * curl + 16, 5);
      const grain = noise(tx * 4 + fold, ty * 4 - curl, 3);
      const edge = Math.min(1, (0.96 - r) * 8);
      const heat = Math.min(1, Math.max(0, 1.8 * fold + 0.8 * curl + 0.45 * grain - 0.9 * r - 0.35));
      const glow = Math.sqrt(heat);
      const i = 4 * ((oy + y) * width + ox + x);
      data[i] = 255 * glow;
      data[i + 1] = 255 * glow * (0.14 + 0.86 * heat);
      data[i + 2] = 255 * glow * heat ** 3;
      data[i + 3] = 255 * glow * edge;
    }
  }
  atlas = new THREE.DataTexture(data, width, width);
  atlas.magFilter = THREE.LinearFilter;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps = true;
  atlas.needsUpdate = true;
  return atlas;
}
