import * as THREE from 'three';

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
export function prepareStaticBatch(mesh, parts) {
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
  cullEmptyBatches(mesh, ordered.map((tile) => tile.box.expandByScalar(margin)));
  if (ordered.length < 2) return;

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
 */
export function visibleRuns(mesh, camera, ranges, out = []) {
  clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  frustum.setFromProjectionMatrix(clip, camera.coordinateSystem, camera.reversedDepth);
  // A piece of size s covers s / (d * tan(fov / 2)) of half the viewport height.
  const reach = camera.isPerspectiveCamera
    ? camera.zoom / (MIN_SCREEN * Math.tan(THREE.MathUtils.DEG2RAD * camera.fov / 2)) : Infinity;
  eye.setFromMatrixPosition(camera.matrixWorld);
  if (!mesh.matrixWorld.equals(identity)) eye.applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
  out.length = 0;
  let start = -1, end = -1;
  for (let i = 0; i < ranges.length; i++) {
    const r = ranges[i];
    if (r.size < Infinity && r.box.distanceToPoint(eye) > r.size * reach) continue;
    if (!frustum.intersectsBox(r.box)) continue;
    if (end >= 0 && r.start - end <= MERGE_GAP) { end = r.end; continue; }
    if (end >= 0) out.push(start, end - start);
    start = r.start;
    end = r.end;
  }
  if (end >= 0) out.push(start, end - start);
  // Close the smallest gaps until the draw count is bounded.
  while (out.length > 2 * MAX_RUNS) {
    let best = 2, gap = Infinity;
    for (let i = 2; i < out.length; i += 2) {
      const g = out[i] - (out[i - 2] + out[i - 1]);
      if (g < gap) { gap = g; best = i; }
    }
    out[best - 1] = out[best] + out[best + 1] - out[best - 2];
    out.splice(best, 2);
  }
  return out;
}

function resetRange() {
  this.geometry.setDrawRange(0, Infinity);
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
