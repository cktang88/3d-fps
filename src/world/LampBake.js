import * as THREE from 'three';
import { extractEmitters } from './Emitters.js';

/**
 * Baked lamp light. Only a few physical lights are live at once (LightPool),
 * so at night distant lamps lit nothing. At load, every static emitter
 * (Emitters.js) is summed into an irradiance volume: for each cell, an L1
 * approximation E(n) ≈ A + c·(B·n) of the cosine-weighted irradiance, A per
 * channel (the 1/4 band) and B as a luminance vector (the 1/2 band), c the
 * cell's mean colour. Two half-float 3D textures, sampled trilinearly in the
 * unify pass (Materials.js). Lights are clipped to their side of the indoor
 * volumes; nothing else occludes them. Pool copies of baked point lights add
 * only their specular (LightPool `userData.baked`), so nothing is lit twice.
 */
export const bakeUniforms = {
  uBakeA: { value: null },
  uBakeB: { value: null },
  uBakeScale: { value: new THREE.Vector3() },
  uBakeOffset: { value: new THREE.Vector3() },
  uBakeGain: { value: 1 },
};

let active = false;
let cpu = null; // luminance of the A band, for the exposure meter
/** True once a bake exists for this level: unify programs then carry the bake code. */
export const bakeActive = () => active;

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/**
 * @param level built level (group, indoorVolumes, point lights)
 * @param opts.min, opts.max world bounds of the volume
 * @param opts.cell [x, y, z] cell size in metres
 * @param opts.eps irradiance below which a light's reach ends
 * @param opts.reach hard limit on any light's reach (m)
 */
export function bakeLamps(level, { min, max, cell = [1, 0.5, 1], eps = 0.004, reach = 24, gain = 1, surfaceGain = 1 } = {}) {
  const t0 = performance.now();
  const { vpls, lamps } = extractEmitters(level);
  level.lamps = lamps;
  const n = [0, 1, 2].map(i => Math.max(2, Math.ceil((max[i] - min[i]) / cell[i]) + 1));
  const [nx, ny, nz] = n, N = nx * ny * nz;
  const A = new Float32Array(N * 3), B = new Float32Array(N * 3);
  // What the exposure meter reads: all but the pools' extra (below).
  const M = new Float32Array(N);
  // Which indoor volume holds each cell centre (-1 outdoors).
  const vols = level.indoorVolumes;
  const cellVol = new Int8Array(N).fill(-1);
  const c = new THREE.Vector3();
  vols.forEach((box, v) => {
    const i0 = Math.max(0, Math.ceil((box.min.x - min[0]) / cell[0])), i1 = Math.min(nx - 1, Math.floor((box.max.x - min[0]) / cell[0]));
    const j0 = Math.max(0, Math.ceil((box.min.y - min[1]) / cell[1])), j1 = Math.min(ny - 1, Math.floor((box.max.y - min[1]) / cell[1]));
    const k0 = Math.max(0, Math.ceil((box.min.z - min[2]) / cell[2])), k1 = Math.min(nz - 1, Math.floor((box.max.z - min[2]) / cell[2]));
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cellVol[i + nx * (j + ny * k)] = v;
  });
  let evals = 0;
  // Outdoor lamp heads (glass facing down over 2.5 m, outside the halls and
  // the still air of a tram saloon) have optics that throw their light
  // down: a cos³ beam with the same flux as the bare glass, so each lamp
  // leaves a pool on the wet ground beneath it instead of a flat wash.
  // Their reflectors add a tight bright pool on top (POOL of the glass's
  // flux in a cos^n beam: cos^6 for a street lantern, cos^12 for a lamp
  // hung over 7 m, the catenary lamps over the tram street and the quay's
  // mast floods), so the pools stand out from the walls round them. The
  // walls keep their light; the exposure meter does not count the extra,
  // so the brighter pools do not stop the camera down.
  const still = level.clearAir ?? [];
  const beam = (v) => v.kind === 'surface' && v.indoor < 0 && v.n && v.n.y < -0.7 && v.p.y > 2.5 && !still.some(b => b.containsPoint(v.p));
  const POOL = 0.7;
  for (const v of vpls) {
    const focus = beam(v), nExp = focus ? (v.p.y > 7 ? 12 : 6) : 1, pGain = focus ? (nExp + 1) / 2 * POOL : 0;
    // Emissive levels are set for how a lamp looks; a real lamp outshines a
    // lit wall by far more. surfaceGain restores the light it throws.
    const k = v.kind === 'surface' ? surfaceGain : 1;
    const r = v.rgb[0] * k, g = v.rgb[1] * k, b = v.rgb[2] * k, L = lum(r, g, b);
    if (!(L > 0)) continue;
    let rmax = Math.min(reach, Math.sqrt(L * (focus ? 2 + pGain : 1) / eps));
    if (v.kind === 'point' && v.distance > 0) rmax = Math.min(rmax, v.distance);
    const p = v.p, nn = v.n, r2 = v.r * v.r, down = v.kind === 'point' && !!v.light.userData.down;
    const i0 = Math.max(0, Math.ceil((p.x - rmax - min[0]) / cell[0])), i1 = Math.min(nx - 1, Math.floor((p.x + rmax - min[0]) / cell[0]));
    const j0 = Math.max(0, Math.ceil((p.y - rmax - min[1]) / cell[1])), j1 = Math.min(ny - 1, Math.floor((p.y + rmax - min[1]) / cell[1]));
    const k0 = Math.max(0, Math.ceil((p.z - rmax - min[2]) / cell[2])), k1 = Math.min(nz - 1, Math.floor((p.z + rmax - min[2]) / cell[2]));
    const vol = v.indoor, rm2 = rmax * rmax;
    for (let k = k0; k <= k1; k++) {
      const dz = p.z - (min[2] + k * cell[2]);
      for (let j = j0; j <= j1; j++) {
        const dy = p.y - (min[1] + j * cell[1]);
        for (let i = i0; i <= i1; i++) {
          const dx = p.x - (min[0] + i * cell[0]);
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > rm2) continue;
          const id = i + nx * (j + ny * k);
          if (cellVol[id] !== vol) continue;
          const d = Math.sqrt(d2) || 1e-4;
          let s, extra = 0;
          if (v.kind === 'point') {
            s = 1 / Math.max(Math.pow(d, v.decay), 0.01);
            // A downlight's fill (light.userData.down): only the half-space
            // below, a cosine lobe with half the omni flux, so the soffit or
            // ceiling round the fitting stays unlit.
            if (down) { if (dy <= 0) continue; s *= 2 * dy / d; }
            if (v.distance > 0) { const q = Math.max(0, 1 - (d / v.distance) ** 4); s *= q * q; }
          } else {
            // Lambertian emitter: intensity falls with the cosine off its normal.
            const ce = nn ? -(nn.x * dx + nn.y * dy + nn.z * dz) / d : 1;
            if (ce <= 0) continue;
            s = (focus ? 2 * ce * ce * ce : ce) / (d2 + r2);
            if (focus) extra = pGain * Math.pow(ce, nExp) / (d2 + r2);
          }
          evals++;
          M[id] += L * s * 0.25;
          s += extra;
          const er = r * s, eg = g * s, eb = b * s, el = lum(er, eg, eb) * 0.5 / d;
          A[id * 3] += er * 0.25; A[id * 3 + 1] += eg * 0.25; A[id * 3 + 2] += eb * 0.25;
          B[id * 3] += el * dx; B[id * 3 + 1] += el * dy; B[id * 3 + 2] += el * dz;
        }
      }
    }
    if (v.kind === 'point') {
      v.light.userData.baked = true;
      // The fitting round the light sets how far its highlight spreads.
      let best = 1.2, size = 0.5;
      for (const l of lamps) { const d = l.pos.distanceTo(p); if (d < best) { best = d; size = l.size; } }
      v.light.userData.lampRadius = THREE.MathUtils.clamp(size * 0.5, 0.1, 1.5);
    }
  }
  const half = THREE.DataUtils.toHalfFloat;
  const pack = (src) => {
    const out = new Uint16Array(N * 4);
    for (let q = 0; q < N; q++) {
      out[q * 4] = half(Math.min(src[q * 3], 6e4)); out[q * 4 + 1] = half(Math.min(src[q * 3 + 1], 6e4));
      out[q * 4 + 2] = half(Math.min(src[q * 3 + 2], 6e4)); out[q * 4 + 3] = 0;
    }
    const t = new THREE.Data3DTexture(out, nx, ny, nz);
    t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  };
  cpu = { lumA: M, n, min, cell };
  bakeUniforms.uBakeA.value = pack(A);
  bakeUniforms.uBakeB.value = pack(B);
  // Cell centres sit at min + i·cell: texture coordinate (i + 0.5) / n.
  bakeUniforms.uBakeScale.value.set(1 / (cell[0] * nx), 1 / (cell[1] * ny), 1 / (cell[2] * nz));
  bakeUniforms.uBakeOffset.value.set(0.5 / nx - min[0] / (cell[0] * nx), 0.5 / ny - min[1] / (cell[1] * ny), 0.5 / nz - min[2] / (cell[2] * nz));
  bakeUniforms.uBakeGain.value = gain;
  active = true;
  return { ms: performance.now() - t0, vpls: vpls.length, lamps: lamps.length, cells: N, evals };
}

/**
 * Mean irradiance (luminance) at a world point, trilinear: an incident light
 * meter for exposure. 0 without a bake.
 */
export function bakeIrradianceAt(x, y, z) {
  if (!cpu) return 0;
  const { lumA, n, min, cell } = cpu;
  const fx = Math.min(n[0] - 1.001, Math.max(0, (x - min[0]) / cell[0]));
  const fy = Math.min(n[1] - 1.001, Math.max(0, (y - min[1]) / cell[1]));
  const fz = Math.min(n[2] - 1.001, Math.max(0, (z - min[2]) / cell[2]));
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
  const at = (a, b, c) => lumA[(i + a) + n[0] * ((j + b) + n[1] * (k + c))];
  const l = (a, b, c0, c1) => at(a, b, c0) * (1 - w) + at(a, b, c1) * w;
  const y0 = l(0, 0, 0, 1) * (1 - u) + l(1, 0, 0, 1) * u, y1 = l(0, 1, 0, 1) * (1 - u) + l(1, 1, 0, 1) * u;
  return y0 * (1 - v) + y1 * v;
}

/** Forget the bake (a level without one). */
export function clearBake() {
  active = false; cpu = null;
  bakeUniforms.uBakeA.value?.dispose(); bakeUniforms.uBakeB.value?.dispose();
  bakeUniforms.uBakeA.value = bakeUniforms.uBakeB.value = null;
}
