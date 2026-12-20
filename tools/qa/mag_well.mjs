// Magazine-in-well geometry for the first-person rigs (tools/qa/mag_fit.test.mjs).
// Everything is measured on the shipped triangles in WeaponRoot space (the gun frame, FP_K x true size) and
// reported in true-size millimetres. The well is sliced horizontally from the seated magazine's top down to its lip:
// each slice holds the receiver wall's distance from the well centre in 72 directions (centring and clearance), and
// the receiver's surface points (path check: any of them inside a section of the posed magazine is a wall it cuts).
import { Matrix4, Vector3 } from 'three';
import { FP_K } from '../../src/game/weapons/FPRig.js';

export const MM = 1000 / FP_K; // root units -> true-size mm
const STEP = 0.002, DIRS = 72, REACH = 0.06;
const _m = new Matrix4();

const under = (o, root) => { for (let q = o; q; q = q.parent) if (q === root) return true; return false; };

/** Root-space triangles of visible meshes, as a flat array [ax, ay, az, bx, ...]. */
function triangles(rig, meshes, box = null) {
  const inv = _m.copy(rig.root.matrixWorld).invert(), out = [];
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), M = new Matrix4();
  for (const o of meshes) {
    M.multiplyMatrices(inv, o.matrixWorld);
    const { index, attributes: { position } } = o.geometry;
    const n = index ? index.count : position.count, at = (i, v) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(M);
    for (let i = 0; i < n; i += 3) {
      at(i, a); at(i + 1, b); at(i + 2, c);
      if (box && (Math.max(a.x, b.x, c.x) < box.min.x || Math.min(a.x, b.x, c.x) > box.max.x || Math.max(a.y, b.y, c.y) < box.min.y
        || Math.min(a.y, b.y, c.y) > box.max.y || Math.max(a.z, b.z, c.z) < box.min.z || Math.min(a.z, b.z, c.z) > box.max.z)) continue;
      out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
  }
  return out;
}

/** Plane y = h through triangles: 2D segments [x1, z1, x2, z2, ...] in the xz plane. */
export function section(T, h) {
  const out = [];
  for (let i = 0; i < T.length; i += 9) {
    const p = [];
    for (let e = 0; e < 3; e++) {
      const u = i + e * 3, v = i + ((e + 1) % 3) * 3;
      const du = T[u + 1] - h, dv = T[v + 1] - h;
      if ((du < 0) !== (dv < 0) && du !== dv) {
        const t = du / (du - dv);
        p.push(T[u] + (T[v] - T[u]) * t, T[u + 2] + (T[v + 2] - T[u + 2]) * t);
      }
    }
    if (p.length >= 4) out.push(p[0], p[1], p[2], p[3]);
  }
  return out;
}

/** Sorted hit distances of a 2D ray against segments. */
function hits(S, ox, oz, dx, dz, max = REACH) {
  const out = [];
  for (let i = 0; i < S.length; i += 4) {
    const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const wx = S[i] - ox, wz = S[i + 1] - oz;
    const t = (wx * ez - wz * ex) / den, s = (wx * dz - wz * dx) / den;
    if (t > 1e-6 && t < max && s >= 0 && s <= 1) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

function extent(S) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < S.length; i += 2) { x0 = Math.min(x0, S[i]); x1 = Math.max(x1, S[i]); z0 = Math.min(z0, S[i + 1]); z1 = Math.max(z1, S[i + 1]); }
  return { x0, x1, z0, z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
}

export function magMeshes(rig) {
  const out = [];
  rig.magazine.traverseVisible(o => { if (o.isMesh && o.material.visible !== false) out.push(o); });
  return out;
}

export function bodyMeshes(rig) {
  const out = [];
  rig.gun.traverseVisible(o => {
    if (!o.isMesh || o.material.visible === false || o.material.transparent) return;
    if (under(o, rig.magazine) || (rig.spare && under(o, rig.spare))) return;
    out.push(o);
  });
  return out;
}

/**
 * The well round the seated magazine (call with the magazine at home). Slices from the magazine's top down
 * to the lowest slice with receiver walls on both sides, each with the well centre and the wall profile.
 */
export function measureWell(rig) {
  rig.root.updateMatrixWorld(true);
  const magT = triangles(rig, magMeshes(rig));
  let top = -Infinity, bottom = Infinity;
  for (let i = 1; i < magT.length; i += 3) { top = Math.max(top, magT[i]); bottom = Math.min(bottom, magT[i]); }
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < magT.length; i += 3) { x0 = Math.min(x0, magT[i]); x1 = Math.max(x1, magT[i]); z0 = Math.min(z0, magT[i + 2]); z1 = Math.max(z1, magT[i + 2]); }
  const box = { min: { x: x0 - 0.1, y: bottom - 0.02, z: z0 - 0.3 }, max: { x: x1 + 0.1, y: top + 0.06, z: z1 + 0.3 } };
  const T = triangles(rig, bodyMeshes(rig), box);
  const slices = [];
  for (let y = top - STEP / 2; y > Math.max(bottom, top - 0.3); y -= STEP) {
    const ms = section(magT, y);
    if (!ms.length) continue;
    const m = extent(ms), S = section(T, y);
    // Centre between the walls the magazine faces (each axis on its own), else the magazine's own.
    const first = (ox, oz, dx, dz) => hits(S, ox, oz, dx, dz, 0.15)[0] ?? Infinity;
    const xr = first(m.cx, m.cz, 1, 0), xl = first(m.cx, m.cz, -1, 0);
    const zb = first(m.cx, m.cz, 0, 1), zf = first(m.cx, m.cz, 0, -1);
    const sideWalls = xr < Infinity && xl < Infinity && m.cx + xr - (m.cx - xl) < (m.x1 - m.x0) + 0.03;
    const endWalls = zb < Infinity && zf < Infinity && m.cz + zb - (m.cz - zf) < (m.z1 - m.z0) + 0.03;
    const cx = sideWalls ? m.cx + (xr - xl) / 2 : m.cx, cz = endWalls ? m.cz + (zb - zf) / 2 : m.cz;
    // Per-direction seated magazine extent (for gaps and the centring report).
    const mr = new Float32Array(DIRS);
    for (let k = 0; k < DIRS; k++) {
      const t = k / DIRS * Math.PI * 2, h = hits(ms, cx, cz, Math.cos(t), Math.sin(t), 0.3);
      mr[k] = h.length ? h[h.length - 1] : 0;
    }
    // rin: the first receiver face out from the centre. rout: the well wall's exterior, the first face met coming
    // in from 15 mm (true size) outside the seated magazine. Infinity: no wall on that side (open).
    const rin = new Float32Array(DIRS), rout = new Float32Array(DIRS);
    for (let k = 0; k < DIRS; k++) {
      const t = k / DIRS * Math.PI * 2, c = Math.cos(t), d = Math.sin(t), far = mr[k] + 0.03;
      rin[k] = hits(S, cx, cz, c, d, far)[0] ?? Infinity;
      const back = hits(S, cx + c * far, cz + d * far, -c, -d, far)[0];
      rout[k] = back === undefined ? Infinity : far - back;
    }
    slices.push({ y, cx, cz, rin, rout, mr, sideWalls, endWalls, mag: m });
  }
  // The well ends at the lowest slice with walls on both sides of the magazine.
  let lip = slices.length - 1;
  while (lip > 0 && !slices[lip].sideWalls) lip--;
  // Receiver surface points for the path check, from 40 mm (K-space) above the seated top down past the lip.
  const y0 = top + 0.04, y1 = (slices[lip]?.y ?? top) - 0.01, body = [];
  for (let y = y0; y > y1; y -= STEP) {
    const S = section(T, y), pts = [];
    for (let i = 0; i < S.length; i += 4) {
      const n = Math.max(1, Math.ceil(Math.hypot(S[i + 2] - S[i], S[i + 3] - S[i + 1]) / 0.001));
      for (let j = 0; j <= n; j++) pts.push(S[i] + (S[i + 2] - S[i]) * j / n, S[i + 1] + (S[i + 3] - S[i + 1]) * j / n);
    }
    body.push(Float32Array.from(pts));
  }
  return { top, bottom, slices: slices.slice(0, lip + 1), lipY: slices[lip]?.y ?? top, T, magT, body, y0 };
}

/** Magazine triangles (node frame), for the path check. */
export function magLocal(rig) {
  const inv = new Matrix4().copy(rig.magazine.matrixWorld).invert(), M = new Matrix4(), out = [], v = new Vector3();
  for (const o of magMeshes(rig)) {
    M.multiplyMatrices(inv, o.matrixWorld);
    const { index, attributes: { position } } = o.geometry;
    const n = index ? index.count : position.count;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(M); out.push(v.x, v.y, v.z); }
  }
  return Float32Array.from(out);
}

/**
 * How deep the receiver's surface reaches inside the magazine's cross-section (true mm), slice by slice, for the
 * magazine's current pose: a wall the magazine passes through cuts its section. `ignoreTop` (K-space) skips the
 * slices that close to the seated top (feed lips under the bolt). Depth is the distance from the receiver point to
 * the magazine's outer boundary (the nearest of the four axis directions). `floor` (K-space) skips the slices that
 * close above the lip (a receiver whose floor plate the magazine passes through: AK / RPK).
 */
export function penetration(rig, well, local, ignoreTop = 0, floor = 0) {
  rig.root.updateMatrixWorld(true);
  const e = _m.copy(rig.root.matrixWorld).invert().multiply(rig.magazine.matrixWorld).elements;
  const n = well.body.length, segs = Array.from({ length: n }, () => []);
  const P = new Float32Array(9);
  for (let i = 0; i < local.length; i += 9) {
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < 3; j++) {
      const x = local[i + j * 3], y = local[i + j * 3 + 1], z = local[i + j * 3 + 2];
      P[j * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[j * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[j * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      lo = Math.min(lo, P[j * 3 + 1]); hi = Math.max(hi, P[j * 3 + 1]);
    }
    const s0 = Math.max(0, Math.ceil((well.y0 - hi) / STEP)), s1 = Math.min(n - 1, Math.floor((well.y0 - lo) / STEP));
    for (let s = s0; s <= s1; s++) {
      const h = well.y0 - s * STEP, q = [];
      for (let k = 0; k < 3; k++) {
        const u = k * 3, v = ((k + 1) % 3) * 3, du = P[u + 1] - h, dv = P[v + 1] - h;
        if ((du < 0) !== (dv < 0) && du !== dv) { const t = du / (du - dv); q.push(P[u] + (P[v] - P[u]) * t, P[u + 2] + (P[v + 2] - P[u + 2]) * t); }
      }
      if (q.length >= 4) segs[s].push(q[0], q[1], q[2], q[3]);
    }
  }
  let worst = 0, at = null;
  for (let s = 0; s < n; s++) {
    const S = segs[s];
    const h = well.y0 - s * STEP;
    if (!S.length || well.top - h < ignoreTop || h < well.lipY + floor) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < S.length; i += 2) { x0 = Math.min(x0, S[i]); x1 = Math.max(x1, S[i]); z0 = Math.min(z0, S[i + 1]); z1 = Math.max(z1, S[i + 1]); }
    const B = well.body[s];
    for (let i = 0; i < B.length; i += 2) {
      const px = B[i], pz = B[i + 1];
      if (px <= x0 || px >= x1 || pz <= z0 || pz >= z1) continue;
      // Outer boundary of the section in each axis direction (last crossing); inside if crossed on all four sides.
      let r = 0, l = 0, b = 0, f = 0;
      for (let k = 0; k < S.length; k += 4) {
        const ax = S[k], az = S[k + 1], bx = S[k + 2], bz = S[k + 3];
        if ((az < pz) !== (bz < pz)) { const x = ax + (bx - ax) * (pz - az) / (bz - az) - px; if (x > r) r = x; else if (-x > l) l = -x; }
        if ((ax < px) !== (bx < px)) { const z = az + (bz - az) * (px - ax) / (bx - ax) - pz; if (z > b) b = z; else if (-z > f) f = -z; }
      }
      if (!(r && l && b && f)) continue;
      const d = Math.min(r, l, b, f);
      if (d > worst) {
        worst = d;
        const side = d === r ? 'right' : d === l ? 'left' : d === b ? 'back' : 'front';
        at = { side, depth: (well.top - h) * MM };
      }
    }
  }
  return { mm: worst * MM, at };
}

/**
 * Seated fit, from the walled slices below the top 2 mm (feed lips under the bolt): the magazine's offset from
 * the well centre (x right, z back, true mm), its rotation against the well axis (pitch about x, roll about z, yaw
 * about y; degrees), the clearance to the wall on each side (median; < 0: in the wall) and the widths.
 */
export function seatedFit(rig, well, skipTop = 0.004) {
  const K = [0, DIRS / 4, DIRS / 2, DIRS * 3 / 4]; // right, back, left, front
  const ok = (s, k) => s.rin[k] < s.mr[k] + 0.012 && s.rin[k] > s.mr[k] - 0.012;
  const S = well.slices.filter(s => well.top - s.y >= skipTop);
  const rows = { x: [], z: [] }, clear = [[], [], [], []], width = { x: [], z: [] }, mag = { x: [], z: [] };
  for (const s of S) {
    K.forEach((k, i) => { if (ok(s, k)) clear[i].push((s.rin[k] - s.mr[k]) * MM); });
    if (ok(s, K[0]) && ok(s, K[2])) {
      rows.x.push([s.y, (s.mr[K[0]] - s.mr[K[2]] - s.rin[K[0]] + s.rin[K[2]]) / 2]);
      width.x.push((s.rin[K[0]] + s.rin[K[2]]) * MM); mag.x.push((s.mr[K[0]] + s.mr[K[2]]) * MM);
    }
    if (ok(s, K[1]) && ok(s, K[3])) {
      rows.z.push([s.y, (s.mr[K[1]] - s.mr[K[3]] - s.rin[K[1]] + s.rin[K[3]]) / 2]);
      width.z.push((s.rin[K[1]] + s.rin[K[3]]) * MM); mag.z.push((s.mr[K[1]] + s.mr[K[3]]) * MM);
    }
  }
  const med = a => (a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : null);
  const mean = a => (a.length ? a.reduce((t, [, v]) => t + v, 0) / a.length : null);
  const slope = a => {
    if (a.length < 4) return null;
    const my = a.reduce((t, [y]) => t + y, 0) / a.length, mv = mean(a);
    let num = 0, den = 0;
    for (const [y, v] of a) { num += (y - my) * (v - mv); den += (y - my) ** 2; }
    return Math.atan(num / den) * 180 / Math.PI;
  };
  // Yaw: the left-right offset of the magazine against the walls near its front and back, mid-well.
  let yaw = null;
  const mid = rows.x.length ? S.find(s => s.y === rows.x[rows.x.length >> 1][0]) : null;
  if (mid) {
    const ms = section(well.magT, mid.y), Sb = section(well.T, mid.y);
    const at = z => {
      const r = hits(Sb, mid.cx, z, 1, 0)[0], l = hits(Sb, mid.cx, z, -1, 0)[0];
      const mr = hits(ms, mid.cx - 0.2, z, 1, 0, 0.4);
      if (r === undefined || l === undefined || mr.length < 2) return null;
      return (mid.cx - 0.2 + (mr[0] + mr[mr.length - 1]) / 2) - (mid.cx + (r - l) / 2);
    };
    const span = (mid.mag.z1 - mid.mag.z0) * 0.3, f = at(mid.mag.cz - span), b = at(mid.mag.cz + span);
    if (f !== null && b !== null) yaw = Math.atan2(b - f, 2 * span) * 180 / Math.PI;
  }
  return {
    x: rows.x.length ? mean(rows.x) * MM : null, z: rows.z.length ? mean(rows.z) * MM : null,
    roll: slope(rows.x), pitch: slope(rows.z), yaw,
    gap: { right: med(clear[0]), back: med(clear[1]), left: med(clear[2]), front: med(clear[3]) },
    well: { x: med(width.x), z: med(width.z) }, mag: { x: med(mag.x), z: med(mag.z) },
    depth: (well.top - well.lipY) * MM, top: well.top * MM,
  };
}
