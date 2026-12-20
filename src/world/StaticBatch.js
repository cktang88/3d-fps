import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { lodStats, simplifierReady } from '../render/Lod.js';

const frustum = new THREE.Frustum();
const clip = new THREE.Matrix4();
const identity = new THREE.Matrix4();
const inverse = new THREE.Matrix4();
const eye = new THREE.Vector3();

// Pieces are binned by their largest extent. A bin is skipped once a piece
// at its upper bound would cover less than MIN_SCREEN of half the viewport
// height (about 3 px at 1080p), so nothing above that limit is dropped.
const SIZE_BINS = [0.06, 0.15, 0.4];
const MIN_SCREEN = 0.0056;
// Drawing a short hidden gap costs less than starting another draw.
const MERGE_GAP = 3000;
const MAX_RUNS = 24;
// Detail batches also keep, after their own indices, each tile simplified to
// LOD_ERROR metres (absolute). The simplified tile draws instead of the full
// one where that error covers under LOD_SCREEN of half the viewport height:
// one pixel at 1080p, from about 16 m at a 68 degree vertical field of view.
const LOD_ERROR = 0.02;
const LOD_SCREEN = 0.0019;
// Each stretch of far tiles costs one more draw. Below this many saved
// triangles per stretch, the batch draws its far tiles in full instead.
const LOD_TRIS_PER_DRAW = 4000;
let modes = new Uint8Array(256);
const far = [], nearGaps = [], farGaps = [];
const sizeBin = (box) => {
  const s = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
  let bin = 0;
  while (bin < SIZE_BINS.length && s >= SIZE_BINS[bin]) bin++;
  return bin;
};

// A merged batch's bounding sphere can cover most of the map even with all its pieces out of view.
// Reject empty draws before constructing the render list. Transformed batches keep Three's test.
function cullEmptyBatches(mesh, boxes) {
  // PVS can protect close surfaces without treating distant parts of
  // the same material as one continuous building.
  mesh.userData.drawBounds = boxes;
  mesh.intersectsFrustum = function (view) {
    if (!view.intersectsObject(this)) return false;
    if (!this.matrixWorld.equals(identity)) return true;
    for (let i = 0; i < boxes.length; i++) if (view.intersectsBox(boxes[i])) return true;
    return false;
  };
}

/**
 * Keep a single draw per material and zone. Order only its indices by spatial tile, leaving the
 * vertex buffer (including the samples used for the PVS bake) and shadow proxies untouched.
 * A tile's bounds cover each whole piece, including pieces extending far beyond the tile.
 */
export function prepareStaticBatch(mesh, parts, { lod = false } = {}) {
  // Vertex wind moves the silhouette past the authored tile. Keep the
  // collision mesh and visibility bake in their original rest pose.
  const wind = mesh.material.userData.windMargin || 0;
  const margin = .001 + wind;
  if (wind) {
    mesh.geometry.computeBoundingSphere();
    mesh.geometry.boundingSphere.radius += wind;
  }
  // Never reorder blended triangles. Small batches also cost more to split than to submit.
  if (mesh.material.transparent || parts.length < 2 || mesh.geometry.index.count < 1500) {
    cullEmptyBatches(mesh, parts.map((g) => g.boundingBox.clone().expandByScalar(margin)));
    return;
  }
  const tiles = new Map(), center = new THREE.Vector3();
  let offset = 0;
  for (const g of parts) {
    g.boundingBox.getCenter(center);
    const x = Math.floor(center.x / 8), z = Math.floor(center.z / 8), bin = sizeBin(g.boundingBox);
    const key = x + ',' + z + ',' + bin;
    let tile = tiles.get(key);
    if (!tile) {
      tile = { x, z, bin, box: new THREE.Box3(), pieces: [] };
      tiles.set(key, tile);
    }
    tile.box.union(g.boundingBox);
    tile.pieces.push({ offset, count: g.index.count });
    offset += g.index.count;
  }
  // Bins of one tile stay adjacent, so a near tile is still a single run.
  const ordered = [...tiles.values()].sort((a, b) => a.z - b.z || a.x - b.x || a.bin - b.bin);
  const boxes = ordered.map((tile) => tile.box.expandByScalar(margin));
  if (ordered.length < 2) return cullEmptyBatches(mesh, boxes);

  // mergeGeometries concatenated each part's indices in insertion order.
  const indices = mesh.geometry.index.array, source = indices.slice();
  const ranges = [];
  offset = 0;
  for (const tile of ordered) {
    const start = offset;
    for (const piece of tile.pieces) {
      indices.set(source.subarray(piece.offset, piece.offset + piece.count), offset);
      offset += piece.count;
    }
    ranges.push({ box: tile.box, start, end: offset, size: SIZE_BINS[tile.bin] ?? Infinity });
  }

  if (lod) addFarLod(mesh, ranges);
  bindStaticBatch(mesh, boxes, ranges);
}

// Install the same camera-dependent functions for locally built geometry
// and for spatial ranges received from the construction worker.
export function bindStaticBatch(mesh, boxes, ranges) {
  cullEmptyBatches(mesh, boxes);
  if (!ranges) return;
  // Derive the local frustum at draw time so scope, probe and main cameras cannot share stale
  // ranges. Keep everything between the first and last intersecting tiles, even across gaps.
  mesh.onBeforeRender = function (renderer, scene, camera, geometry) {
    if (!this.frustumCulled) return;
    trimRange(this, geometry, camera, ranges);
  };
  mesh.onAfterRender = resetRange;
  // The single range above draws every tile between the first and last
  // visible ones. A renderer wrapped with drawBatchRuns (render/BatchDraws.js)
  // instead draws only visible runs and skips pieces too small to see.
  const runs = [];
  mesh.userData.batchRanges = ranges;
  mesh.userData.drawRuns = (camera) => visibleRuns(mesh, camera, ranges, runs);
}

/**
 * Index runs [start, count, ...] of the tiles a camera can see, leaving out
 * bins whose pieces would be under MIN_SCREEN at the tile's nearest point.
 * Tiles far enough for their simplified copy draw it, after all full-detail
 * runs. A run never bridges a tile drawn in the other form, so none draws twice.
 */
export function visibleRuns(mesh, camera, ranges, out = []) {
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
  // A piece of size s covers s / (d * tan(fov / 2)) of half the viewport height.
  const reach = camera.isPerspectiveCamera
    ? camera.zoom / (MIN_SCREEN * Math.tan(THREE.MathUtils.DEG2RAD * camera.fov / 2)) : Infinity;
  const near = camera.isPerspectiveCamera
    ? camera.zoom * LOD_ERROR / (LOD_SCREEN * Math.tan(THREE.MathUtils.DEG2RAD * camera.fov / 2)) : Infinity;
  eye.setFromMatrixPosition(camera.matrixWorld);
  if (!mesh.matrixWorld.equals(identity)) eye.applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
  if (modes.length < ranges.length) modes = new Uint8Array(ranges.length * 2);
  // 0 hidden, 1 full detail, 2 simplified copy.
  let saved = 0, stretches = 0, last = 0;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i], d = r.box.distanceToPoint(eye);
    const mode = modes[i] = (r.size < Infinity && d > r.size * reach) || !frustum.intersectsBox(r.box) ? 0
      : r.lodEnd !== undefined && d > near ? 2 : 1;
    if (mode === 2) {
      saved += r.end - r.start - (r.lodEnd - r.lodStart);
      if (last !== 2) stretches++;
    }
    if (mode) last = mode;
  }
  if (saved / 3 < LOD_TRIS_PER_DRAW * stretches) for (let i = 0; i < ranges.length; i++) if (modes[i] === 2) modes[i] = 1;
  // Close the smallest gaps until the draw count is bounded. Bridging a
  // hidden tile in both regions is harmless: it is out of view or too small.
  collectRuns(ranges, 1, out, nearGaps);
  collectRuns(ranges, 2, far, farGaps);
  closeGaps(far, farGaps, MAX_RUNS >> 2);
  closeGaps(out, nearGaps, MAX_RUNS - far.length / 2);
  for (let i = 0; i < far.length; i++) out.push(far[i]);
  return out;
}

// Runs of the tiles drawn in `mode`, merged across short gaps. Tiles keep the
// same order in both index regions, so a gap holds exactly the tiles between
// its runs; `blocked` marks gaps holding a tile drawn in the other form.
function collectRuns(ranges, mode, list, blocked) {
  list.length = 0;
  blocked.length = 0;
  let start = -1, end = -1, other = false;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (modes[i] !== mode) {
      if (modes[i]) other = true;
      continue;
    }
    const s = mode === 2 ? r.lodStart : r.start, e = mode === 2 ? r.lodEnd : r.end;
    if (e === s) continue;
    if (end >= 0 && (s === end || (!other && s - end <= MERGE_GAP))) { end = e; continue; }
    if (end >= 0) { list.push(start, end - start); blocked.push(other); }
    start = s; end = e; other = false;
  }
  if (end >= 0) list.push(start, end - start);
}

function closeGaps(list, blocked, max) {
  while (list.length > 2 * Math.max(1, max)) {
    let best = -1, gap = Infinity;
    for (let i = 2; i < list.length; i += 2) {
      const g = list[i] - (list[i - 2] + list[i - 1]);
      if (g < gap && !blocked[i / 2 - 1]) { gap = g; best = i; }
    }
    if (best < 0) return;
    list[best - 1] = list[best] + list[best + 1] - list[best - 2];
    list.splice(best, 2);
    blocked.splice(best / 2 - 1, 1);
  }
}

// A position-only collapse can flatten a UV triangle and leave its normal
// map without a tangent basis. Restore just that connected component. Track
// connectivity in both versions so a collapse across a seam can't leave a hole.
function preserveCharts(uv, back, full, reduced) {
  if (!uv) return reduced;
  let bad;
  for (let i = 0; i < reduced.length; i += 3) {
    const a = back[reduced[i]], b = back[reduced[i+1]], c = back[reduced[i+2]];
    const x = uv.getX(a), y = uv.getY(a);
    if ((uv.getX(b)-x)*(uv.getY(c)-y) === (uv.getY(b)-y)*(uv.getX(c)-x)) {
      (bad ??= []).push(reduced[i]);
    }
  }
  if (!bad) return reduced;

  const parent = new Uint32Array(back.length);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  function root(i) {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  }
  for (const indices of [full, reduced]) {
    for (let i = 0; i < indices.length; i += 3) {
      const a = root(indices[i]);
      parent[root(indices[i+1])] = a;
      parent[root(indices[i+2])] = a;
    }
  }
  const restore = new Set(bad.map(root));
  const out = [];
  for (const indices of [full, reduced]) {
    for (let i = 0; i < indices.length; i += 3) {
      if (restore.has(root(indices[i])) === (indices === full)) {
        out.push(indices[i], indices[i+1], indices[i+2]);
      }
    }
  }
  return out;
}

// Simplify every tile once at load (meshopt, absolute error, small parts
// pruned) and append the results to the index buffer, in tile order. The
// vertex buffer and the tiles' own runs are unchanged.
function addFarLod(mesh, ranges) {
  if (!simplifierReady()) return;
  const t0 = performance.now();
  const geometry = mesh.geometry, src = geometry.index.array, pos = geometry.attributes.position;
  const remap = new Int32Array(pos.count).fill(-1);
  const lists = [];
  let total = 0;
  for (const r of ranges) {
    const n = r.end - r.start;
    // Every tile gets a far copy, so near and far tiles never interleave
    // within a region; one that barely simplifies keeps its own indices.
    if (n < 300) { lists.push(src.slice(r.start, r.end)); total += n; continue; }
    const back = [], local = new Uint32Array(n), xyz = [];
    for (let i = 0; i < n; i++) {
      const v = src[r.start + i];
      let k = remap[v];
      if (k < 0) {
        k = remap[v] = back.length;
        back.push(v);
        xyz.push(pos.getX(v), pos.getY(v), pos.getZ(v));
      }
      local[i] = k;
    }
    for (const v of back) remap[v] = -1;
    let res;
    try { [res] = MeshoptSimplifier.simplify(local, new Float32Array(xyz), 3, 0, LOD_ERROR, ['ErrorAbsolute', 'Prune']); } catch { res = null; }
    if (res && res.length <= n * 0.85) res = preserveCharts(geometry.attributes.uv, back, local, res);
    if (res && res.length <= n * 0.85) for (let i = 0; i < res.length; i++) res[i] = back[res[i]];
    else res = src.slice(r.start, r.end);
    lists.push(res);
    total += res.length;
  }
  lodStats.ms += performance.now() - t0;
  const main = src.length, merged = new src.constructor(main + total);
  merged.set(src);
  let at = main;
  for (let i = 0; i < ranges.length; i++) {
    merged.set(lists[i], at);
    ranges[i].lodStart = at;
    ranges[i].lodEnd = at += lists[i].length;
  }
  geometry.setIndex(new THREE.BufferAttribute(merged, 1));
  geometry.setDrawRange(0, main);
  mesh.userData.mainCount = main;
}

function resetRange() {
  this.geometry.setDrawRange(0, this.userData.mainCount ?? Infinity);
}

function trimRange(mesh, geometry, camera, ranges) {
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
  let first = 0, last = ranges.length - 1;
  while (first <= last && !frustum.intersectsBox(ranges[first].box)) first++;
  if (first > last) {
    geometry.setDrawRange(0, 0);
    return;
  }
  while (last > first && !frustum.intersectsBox(ranges[last].box)) last--;
  const start = ranges[first].start;
  geometry.setDrawRange(start, ranges[last].end - start);
}

// The grounded dome's indices already follow latitude bands. Bound short
// runs of whole faces once, keeping vertex order and the horizon intact.
export function prepareSkyRanges(mesh) {
  const geometry = mesh.geometry, index = geometry.index;
  const positions = geometry.attributes.position, vertex = new THREE.Vector3();
  const ranges = [], stride = 96 * 3;
  for (let start = 0; start < index.count; start += stride) {
    const box = new THREE.Box3(), end = Math.min(start + stride, index.count);
    for (let i = start; i < end; i++) {
      box.expandByPoint(vertex.fromBufferAttribute(positions, index.getX(i)));
    }
    ranges.push({ start, end, box: box.expandByScalar(0.01) });
  }
  mesh.onAfterRender = resetRange;
  return camera => trimRange(mesh, geometry, camera, ranges);
}
