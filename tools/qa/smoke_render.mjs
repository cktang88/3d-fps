// Emulates the smoke volume shader (src/game/Smoke.js) on the CPU with the real
// generated atlas, so sight tests can be checked against what a player sees.
import { Vector3 } from 'three';

let atlas;
async function loadAtlas() {
  if (atlas) return atlas;
  let image;
  const context = {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: (img) => { image = img; },
  };
  const previous = globalThis.document;
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  try {
    const { smokeAtlas } = await import('../../src/render/ProcTex.js');
    smokeAtlas();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
  const { width: W, height: H, data } = image;
  const decode = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  // Bilinear lookup with clamp-to-edge and flipY (v = 0 is the bottom row).
  const sample = (u, v, channel) => {
    const x = Math.min(W - 1, Math.max(0, u * W - 0.5)), y = Math.min(H - 1, Math.max(0, (1 - v) * H - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
    const fx = x - x0, fy = y - y0;
    const at = (px, py) => {
      const raw = data[(py * W + px) * 4 + channel] / 255;
      // Colour is sRGB. A fully transparent texel uploads without colour.
      if (channel === 3) return raw;
      return data[(py * W + px) * 4 + 3] ? decode(raw) : 0;
    };
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx, bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    return top * (1 - fy) + bottom * fy;
  };
  atlas = { alpha: (u, v) => sample(u, v, 3), red: (u, v) => sample(u, v, 0) };
  return atlas;
}

const ss = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * Opacity of every cloud along the central pixel of a camera at `eye` aimed at
 * `target`. Slices behind the camera's near plane or behind the target are skipped.
 */
export async function smokeView() {
  const { alpha, red } = await loadAtlas();
  const f = new Vector3(), right = new Vector3(), up = new Vector3(), rel = new Vector3(), lateral = new Vector3();
  return function opacity(clouds, eye, target, near = 0.05) {
    f.subVectors(target, eye);
    const len = f.length();
    f.divideScalar(len || 1);
    right.set(-f.z, 0, f.x);
    if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, f);
    let clear = 1;
    for (const c of clouds) {
      if (!c.radius || !c.density) continue;
      const R = c.radius;
      rel.subVectors(c.center, eye);
      const depth = rel.dot(f);
      lateral.copy(rel).addScaledVector(f, -depth);
      // The pixel lies opposite the centre's offset from the ray in the slice plane.
      const px = -lateral.dot(right) / R, py = -lateral.dot(up) / R;
      if (Math.abs(px) > 1.16 || Math.abs(py) > 1.16) continue;
      for (let i = 0; i < 5; i++) {
        const pz = (i - 2) * 0.385;
        const z = depth - pz * R;
        if (z < near || z > len) continue;
        const d = px * px + py * py + pz * pz;
        if (d > 1.34) continue;
        const tx = i % 4, ty = Math.floor(i / 4);
        const fx = px * 0.29 - 0.01 * c.age, fy = py * 0.29 - 0.022 * c.age;
        const a = alpha((tx + 0.55 + fx) * 0.25, (ty + 0.61 + fy) * 0.25);
        const b = alpha((tx + 0.5 + py * 0.36 - fx * 0.16) * 0.25, (ty + 2.45 + px * 0.36 - fy * 0.16) * 0.25);
        const noise = red((2.56 + px * 0.24 - 0.009 * c.age) * 0.25, (1.61 + py * 0.24 - 0.018 * c.age) * 0.25);
        const billow = clamp((noise - 0.78) * 2.2, -0.24, 0.24);
        const edge = d + 0.42 * (0.30 - a - b) - billow;
        const body = (1 - ss(0.32, 1.15, edge)) * (1 - ss(1.08, 1.34, d));
        clear *= 1 - clamp(c.density * body * 0.94, 0, 1);
      }
    }
    return 1 - clear;
  };
}
