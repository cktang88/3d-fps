import * as THREE from 'three';

export const SAMPLES = [[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
const DEPTH_REACH = 14; // m to look for a room's back wall

// rayTri over an indexed position array (a, b, c: offsets of the corners).
function rayIdx(o, d, p, a, b, c) {
  const ax = p[a], ay = p[a + 1], az = p[a + 2];
  const e1x = p[b] - ax, e1y = p[b + 1] - ay, e1z = p[b + 2] - az;
  const e2x = p[c] - ax, e2y = p[c + 1] - ay, e2z = p[c + 2] - az;
  const px = d.y * e2z - d.z * e2y, py = d.z * e2x - d.x * e2z, pz = d.x * e2y - d.y * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (Math.abs(det) < 1e-12) return -1;
  const inv = 1 / det;
  const tx = o.x - ax, ty = o.y - ay, tz = o.z - az;
  const u = (tx * px + ty * py + tz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
  const v = (d.x * qx + d.y * qy + d.z * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  return (e2x * qx + e2y * qy + e2z * qz) * inv;
}

export function rayBox(o, d, box, maxD) {
  // These inner loops test millions of boxes. Use direct coordinate
  // loads. Parallel rays exactly on a face must count as inside.
  const {min,max} = box;
  let lo = 0, hi = maxD;
  if (d.x === 0) {
    if (o.x < min.x || o.x > max.x) return false;
  } else {
    const s = 1/d.x;
    lo = Math.max(lo, ((s > 0 ? min.x : max.x) - o.x) * s);
    hi = Math.min(hi, ((s > 0 ? max.x : min.x) - o.x) * s);
    if (lo > hi) return false;
  }
  if (d.y === 0) {
    if (o.y < min.y || o.y > max.y) return false;
  } else {
    const s = 1/d.y;
    lo = Math.max(lo, ((s > 0 ? min.y : max.y) - o.y) * s);
    hi = Math.min(hi, ((s > 0 ? max.y : min.y) - o.y) * s);
    if (lo > hi) return false;
  }
  if (d.z === 0) return o.z >= min.z && o.z <= max.z;
  const s = 1/d.z;
  return ((s > 0 ? min.z : max.z) - o.z) * s <= hi &&
    ((s > 0 ? max.z : min.z) - o.z) * s >= lo;
}

function* blocks(pos, idx, tile) {
  const blocks = [], v = new THREE.Vector3(), stride = 64 * 3;
  for (let start = tile.start; start < tile.end; start += stride) {
    const box = new THREE.Box3(), end = Math.min(start + stride, tile.end);
    for (let j = start; j < end; j++) box.expandByPoint(v.fromArray(pos, idx[j] * 3));
    blocks.push({start, end, box:box.expandByScalar(.001)});
    if ((blocks.length & 31) === 0) yield;
  }
  return blocks;
}

// Distance from the pane's plane to the drawn surfaces behind it on each
// side ([+n, -n]), probed through five points of the pane. A side where
// fewer than three probes meet anything is open (Infinity).
export function* roomDepth(pane, solids) {
  const out = [];
  const o = new THREE.Vector3(), d = new THREE.Vector3();
  for (const side of [1, -1]) {
    let far = 0, n = 0;
    for (const [a, b] of SAMPLES) {
      o.copy(pane.c).addScaledVector(pane.u, a * pane.hu).addScaledVector(pane.v, b * pane.hv).addScaledVector(pane.n, side * 0.05);
      d.copy(pane.n).multiplyScalar(side);
      const t = yield* visualRay(solids, o, d, DEPTH_REACH);
      if (t !== null) { n++; far = Math.max(far, t + 0.05); }
    }
    out.push(n >= 3 ? far : Infinity);
  }
  return out;
}

// First opaque level triangle along the ray, by the static batches' tiles.
function* visualRay(solids, origin, dir, maxD) {
  let work = 0;
  let best = null;
  const lo = new THREE.Vector3(), ld = new THREE.Vector3();
  for (const { pos, idx, tiles, inv, box } of solids) {
    if (!rayBox(origin, dir, box, best ?? maxD)) continue;
    // In a moved mesh's own space the direction keeps its length, so t
    // stays a world distance.
    let o = origin, d = dir;
    if (inv) {
      o = lo.copy(origin).applyMatrix4(inv);
      d = ld.copy(origin).add(dir).applyMatrix4(inv).sub(o);
    }
    for (const r of tiles) {
      const lim = best ?? maxD;
      if ((work += 8) >= 2000) { work = 0; yield; }
      if (!rayBox(o, d, r.box, lim)) continue;
      // The tile can cover most of a street. Only index a tile when at
      // least one room probe crosses it. Never reorder the triangle data.
      if (!r.blocks && r.end - r.start > 384) r.blocks = yield* blocks(pos, idx, r);
      for (const block of r.blocks ?? [r]) {
        if (r.blocks && !rayBox(o, d, block.box, best ?? maxD)) continue;
        for (let k = block.start; k + 2 < block.end; k += 3) {
          const t = rayIdx(o, d, pos, idx[k] * 3, idx[k + 1] * 3, idx[k + 2] * 3);
          if (t > 1e-4 && t < (best ?? maxD)) best = t;
        }
        work += (block.end - block.start) / 3;
        if (work >= 2000) { work = 0; yield; }
      }
    }
  }
  return best;
}

// Store both sides as doubles. Infinity distinguishes an open side from a
// room with a back wall exactly at the measurement limit.
export function* roomDepths(panes, solids) {
  const stops = new Float64Array(panes.length * 2);
  for (let i = 0; i < panes.length; i++) {
    stops.set(yield* roomDepth(panes[i], solids), i * 2);
    yield;
  }
  return stops;
}
