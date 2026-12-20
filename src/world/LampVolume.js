import * as THREE from 'three';

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// One deterministic integration order for the worker, offline tools and
// fallback. Yield points have no effect on the accumulation precision.
export function* lampVolume({n, min, cell, sources, vols, clearAir, eps, reach, surfaceGain}) {
  const [nx, ny, nz] = n, N = nx * ny * nz;
  const A = new Float32Array(N * 3), B = new Float32Array(N * 3);
  // Which indoor volume holds each cell centre (-1 outdoors).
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
  // Their reflectors add a tight bright pool on top: a share of the
  // glass's flux in a cos^n beam, cos^6 for a street lantern and cos^12
  // (a smaller share) for a lamp hung over 7 m, the catenary lamps over
  // the tram street and the quay's mast floods. The pools stand out from
  // the walls round them, which keep their light.
  const still = clearAir.map(b => new THREE.Box3().copy(b));
  const beam = (v) => v.kind === 'surface' && v.indoor < 0 && v.n && v.n.y < -0.7 && v.p.y > 2.5 && !still.some(b => b.containsPoint(v.p));
  // Float64 records from bakeInput. Keep the original emitter order.
  for (let i = 0; i < sources.length; i += 16) {
    yield;
    const v = {
      kind:sources[i] ? 'point' : 'surface',
      p:new THREE.Vector3().fromArray(sources,i+1),
      n:sources[i+4] ? new THREE.Vector3().fromArray(sources,i+5) : null,
      rgb:sources.subarray(i+8,i+11), r:sources[i+11], indoor:sources[i+12],
      distance:sources[i+13], decay:sources[i+14], down:sources[i+15],
    };
    const focus = beam(v), high = v.p.y > 7, nExp = focus ? (high ? 12 : 6) : 1;
    const pGain = focus ? (nExp + 1) / 2 * (high ? 0.25 : 0.45) : 0;
    // Emissive levels are set for how a lamp looks; a real lamp outshines a
    // lit wall by far more. surfaceGain restores the light it throws.
    const k = v.kind === 'surface' ? surfaceGain : 1;
    const r = v.rgb[0] * k, g = v.rgb[1] * k, b = v.rgb[2] * k, L = lum(r, g, b);
    if (!(L > 0)) continue;
    let rmax = Math.min(reach, Math.sqrt(L * (focus ? 2 + pGain : 1) / eps));
    if (v.kind === 'point' && v.distance > 0) rmax = Math.min(rmax, v.distance);
    const p = v.p, nn = v.n, r2 = v.r * v.r, down = v.down;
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
          s += extra;
          const er = r * s, eg = g * s, eb = b * s, el = lum(er, eg, eb) * 0.5 / d;
          A[id * 3] += er * 0.25; A[id * 3 + 1] += eg * 0.25; A[id * 3 + 2] += eb * 0.25;
          B[id * 3] += el * dx; B[id * 3 + 1] += el * dy; B[id * 3 + 2] += el * dz;
        }
      }
    }
  }
  const half = THREE.DataUtils.toHalfFloat;
  function* pack(src) {
    const out = new Uint16Array(N * 4);
    for (let q = 0; q < N; q++) {
      if ((q & 16383) === 0) yield;
      out[q * 4] = half(Math.min(src[q * 3], 6e4)); out[q * 4 + 1] = half(Math.min(src[q * 3 + 1], 6e4));
      out[q * 4 + 2] = half(Math.min(src[q * 3 + 2], 6e4)); out[q * 4 + 3] = 0;
    }
    return out;
  }
  const lumA = new Float32Array(N);
  for (let q = 0; q < N; q++) lumA[q] = lum(A[q * 3], A[q * 3 + 1], A[q * 3 + 2]);
  const halfA = yield* pack(A);
  const halfB = yield* pack(B);
  return {A:halfA, B:halfB, lumA, evals};
}
