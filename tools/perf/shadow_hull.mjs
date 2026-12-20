import { MeshoptSimplifier as meshopt } from 'three/addons/libs/meshopt_simplifier.module.js';
await meshopt.ready;

// Offline visual hull for shadow maps. Decimating a detailed open model
// directly can erase its barrel, stock or limbs before reaching 200 faces.
// Fit silhouettes in the caster's local coordinates. Use the longest axis
// for the slices and rotate the projections about it. Offset the views
// slightly to avoid over-sampling exact face-on seams.
export function shadowHull(tris, N, angles = 12, slack = 1) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i++) {
    const k = i % 3;
    lo[k] = Math.min(lo[k], tris[i]);
    hi[k] = Math.max(hi[k], tris[i]);
  }
  const s = hi.map((v, i) => v - lo[i]),
    width = Math.max(...s),
    pitch = width / N;
  const z = s.indexOf(width),
    x = (z + 1) % 3,
    y = (z + 2) % 3;
  const nx = Math.ceil(s[x] / pitch) + 7,
    ny = Math.ceil(s[y] / pitch) + 7,
    nz = N + 7;
  const cx = (nx - 1) / 2,
    cy = (ny - 1) / 2,
    cz = (nz - 1) / 2;
  const center = hi.map((v, i) => (v + lo[i]) / 2);
  const sides = [],
    w = 2 * Math.ceil(Math.hypot(cx, cy)) + 3;
  const half = 0.5 * (w - 1);
  for (let i = 0; i < angles; i++) {
    const a = ((i + 0.113) * Math.PI) / angles;
    const c = Math.cos(a),
      d = Math.sin(a);
    const img = new Uint8Array(w * nz);
    sides.push({ c, d, img });
    // Scanline silhouette, retaining holes under the barrel.
    for (let j = 0; j < tris.length; j += 9) {
      let A = ((tris[j + x] - center[x]) * c + (tris[j + y] - center[y]) * d) / pitch + half,
        a = (tris[j + z] - center[z]) / pitch + cz;
      let B = ((tris[j + x + 3] - center[x]) * c + (tris[j + y + 3] - center[y]) * d) / pitch + half,
        b = (tris[j + z + 3] - center[z]) / pitch + cz;
      let C = ((tris[j + x + 6] - center[x]) * c + (tris[j + y + 6] - center[y]) * d) / pitch + half,
        f = (tris[j + z + 6] - center[z]) / pitch + cz;
      if (b < a) {
        let r = a;
        a = b;
        b = r;
        r = A;
        A = B;
        B = r;
      }
      if (f < a) {
        let r = a;
        a = f;
        f = r;
        r = A;
        A = C;
        C = r;
      }
      if (f < b) {
        let r = b;
        b = f;
        f = r;
        r = B;
        B = C;
        C = r;
      }
      for (let k = Math.ceil(a); k <= f; k++) {
        const p = A + ((k - a) / (f - a)) * (C - A);
        const q = k < b ? A + ((k - a) / (b - a)) * (B - A) : B + ((k - b) / (f - b)) * (C - B);
        const left = Math.ceil(Math.min(p, q)),
          right = Math.floor(Math.max(p, q));
        for (let t = left; t <= right; t++) img[k * w + t] = 1;
      }
    }
  }
  // Allow a single disagreement at thin features or scanline cracks.
  const V = nx * ny * nz;
  const filled = new Uint8Array(V);
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        let hits = 0;
        for (const { c, d, img } of sides)
          if (!img[w * k + Math.round((i - cx) * c + (j - cy) * d + half)] && ++hits > slack) break;
        if (hits <= slack) filled[i + nx * (j + ny * k)] = 1;
      }
  // Surface nets. Place a vertex at the mean crossing in each boundary
  // cell. Connect the four cells sharing each crossing with outward winding.
  const steps = [1, nx, nx * ny],
    row = [0, 1, nx, 1 + nx, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1];
  const ids = new Int32Array(V),
    points = [],
    out = [],
    vert = [0, 0, 0];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const p = i + nx * (j + ny * k);
        let mask = 0;
        for (let v = 0; v < 8; v++) mask |= filled[p + row[v]] << v;
        if (!mask || mask === 255) continue;
        ids[p] = points.length / 3;
        let ex = 0,
          ey = 0,
          ez = 0,
          m = 0;
        for (let v = 0; v < 8; v++)
          for (let a = 1; a <= 4; a *= 2) {
            if (v & a || ((mask >> v) & 1) === ((mask >> (v + a)) & 1)) continue;
            ex += a === 1 ? 0.5 : v & 1;
            ey += a === 2 ? 0.5 : (v >> 1) & 1;
            ez += a === 4 ? 0.5 : (v >> 2) & 1;
            m++;
          }
        vert[x] = (i + ex / m - cx) * pitch + center[x];
        vert[y] = (j + ey / m - cy) * pitch + center[y];
        vert[z] = (k + ez / m - cz) * pitch + center[z];
        points.push(...vert);
        for (let a = 0; a < 3; a++) {
          if (filled[p] === filled[p + steps[a]]) continue;
          const u = steps[(a + 1) % 3],
            v = steps[(a + 2) % 3];
          const A = ids[p],
            B = ids[p - u],
            C = ids[p - u - v],
            D = ids[p - v];
          if (filled[p]) out.push(A, B, C, A, C, D);
          else out.push(A, D, C, A, C, B);
        }
      }
  return { pts: Float32Array.from(points), index: Uint32Array.from(out) };
}

// Smooth voxel stair steps with two adjacency passes. Let the final
// simplification reposition vertices rather than snapping the outline.
export function fitHull({ pts, index }, cap) {
  let v = pts.slice(),
    ix = index.slice();
  const deg = new Float32Array(v.length / 3),
    buf = new Float32Array(v.length);
  for (let j = 0; j < 2; j++) {
    buf.fill(0);
    deg.fill(0);
    for (let t = 0; t < ix.length; t++) {
      const a = ix[t],
        b = ix[t % 3 === 2 ? t - 2 : t + 1];
      deg[a]++;
      deg[b]++;
      for (let k = 0; k < 3; k++) {
        buf[3 * a + k] += v[3 * b + k];
        buf[3 * b + k] += v[3 * a + k];
      }
    }
    for (let t = 0; t < v.length; t++) v[t] += 0.57 * (buf[t] / Math.max(1, deg[(t / 3) | 0]) - v[t]);
  }
  if (ix.length > 3 * cap) {
    const [count] = meshopt.simplifyWithUpdate(ix, v, 3, new Float32Array(), 0, [], null, cap * 3, 1, ['Prune']);
    ix = ix.slice(0, count);
  }
  return { p: v, ix };
}
