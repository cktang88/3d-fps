import { Box3, BufferAttribute, Frustum, Matrix4, StreamDrawUsage } from 'three';
import { clusterBoxes, clusterStep, MIN_CLUSTER_INDICES } from './ClusterBoxes.js';
import { pageDraws } from './PageDraws.js';
import { wireUniforms } from './WireAA.js';

// Tiles are 8 m across and sometimes span whole platforms. Their indices
// already group adjacent pieces. Bound smaller consecutive groups in place,
// including the simplified copies at the end of each buffer.
const box = new Box3();
function readBox(boxes, offset) {
  box.min.fromArray(boxes, offset);
  box.max.fromArray(boxes, offset + 3);
  return box.expandByScalar(.003);
}

function clusterBounds(index, position, step) {
  const boxes = clusterBoxes(index.array, position.array, step);
  const bounds = new Box3();
  for (let i = 0; i < boxes.length; i += 6) bounds.union(readBox(boxes, i));
  return { boxes, bounds, step, position, pv: position.version, iv: index.version, list: [] };
}

const clip = new Matrix4(), frustum = new Frustum();
function boundsFor(cache, geometry, object, wireMinPx) {
  const index = geometry.index, pos = geometry.attributes.position;
  if (index.count < MIN_CLUSTER_INDICES || !pos || pos.itemSize !== 3 ||
      pos.isInterleavedBufferAttribute || !(pos.array instanceof Float32Array) ||
      geometry.morphAttributes.position || object.isSkinnedMesh || object.isInstancedMesh) return;
  let state = cache.get(index);
  if (!state || state.position !== pos || state.pv !== pos.version || state.iv !== index.version) {
    state = clusterBounds(index, pos, clusterStep(index.count,wireMinPx));
    cache.set(index, state);
  }
  return state;
}

function trimClusters(cache, geometry, object, eye, runs, stats, wireMinPx = 0) {
  const state = runs.length && (geometry.pages ?? boundsFor(cache, geometry, object, wireMinPx));
  if (!state) return runs;
  clip.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).multiply(object.matrixWorld);
  frustum.setFromProjectionMatrix(clip, eye.coordinateSystem, eye.reversedDepth);
  const { boxes, bounds, step, list } = state;
  if (wireMinPx) {
    // WireAA expands along a unit object-space normal. Bound that offset
    // at the greatest view depth of the batch (clip w for perspective).
    const e = clip.elements, { min, max } = bounds;
    const depth = e[15] + Math.max(e[3]*min.x,e[3]*max.x) +
      Math.max(e[7]*min.y,e[7]*max.y) + Math.max(e[11]*min.z,e[11]*max.z);
    const margin = wireMinPx * Math.max(depth,.001) / (eye.projectionMatrix.elements[5] * wireUniforms.uWireH.value);
    if (!Number.isFinite(margin) || margin < 0) return runs;
    for (const plane of frustum.planes) plane.constant += margin;
  }
  list.length = 0;
  let removed = 0;
  for (let i = 0; i < runs.length; i += 2) {
    let from = runs[i], start = from;
    const end = from + runs[i + 1];
    // A cluster may cross a tile boundary. Only ever trim the intersection
    // with this run, never restore a hidden tile or a second LOD.
    while (from < end) {
      const j = Math.floor(from / step), to = Math.min(end, (j + 1) * step);
      if (!frustum.intersectsBox(readBox(boxes, 6 * j))) {
        if (from > start) list.push(start, from - start);
        removed += to - from;
        start = to;
      }
      from = to;
    }
    if (end > start) list.push(start, end - start);
  }
  stats.culledTriangles += removed / 3;
  return list;
}

// Keep the chosen tile order, including distant LODs. Reusing the same index
// attribute lets Three retain its VAO and GPU buffer across camera changes.
// StaticBatch mutates a single list per mesh, so snapshot its contents.
function batchStorage(cache, index) {
  let state = cache.get(index);
  if (!state) {
    // packRuns writes every used entry. Copying the source here doubled
    // the traffic for the biggest index buffers before the first draw.
    const output = new BufferAttribute(new index.array.constructor(index.array.length), 1);
    state = { output: output.setUsage(StreamDrawUsage), runs: [], count: 0 };
    cache.set(index, state);
  }
  return state;
}

function packRuns(cache, index, list, stats) {
  const state = batchStorage(cache, index);
  const { output, runs } = state;
  if (state.version === index.version && list.length === runs.length &&
      list.every((value, i) => runs[i] === value)) {
    stats.batchReuses++;
    return state;
  }
  let count = 0;
  runs.length = list.length;
  for (let i = 0; i < list.length; i += 2) {
    const first = list[i], n = list[i + 1];
    runs[i] = first;
    runs[i + 1] = n;
    output.array.set(index.array.subarray(first, first + n), count);
    count += n;
  }
  state.count = count;
  state.version = index.version;
  output.clearUpdateRanges();
  output.addUpdateRange(0, count);
  output.needsUpdate = true;
  stats.batchPacks++;
  return state;
}

// A merged static batch (world/StaticBatch.js) can only trim itself to one
// index range in onBeforeRender, which spans every tile between the first and
// last visible ones. Draw its visible runs instead, one draw each. Group
// draws and unprepared meshes keep Three's single draw.
export function drawBatchRuns(direct, fastRender) {
  const pages = pageDraws(direct);
  if (fastRender) fastRender.pageStaging = pages.staging;
  const cache = fastRender && new WeakMap();
  const clusters = fastRender && new WeakMap();
  // A first packed draw otherwise allocates a full extra index buffer
  // between real draws. Staging this buffer does not select any runs.
  if (fastRender) fastRender.stagingIndex = o => {
    if (!fastRender.enabled || !fastRender.batch || !o.frustumCulled || !o.geometry.index ||
        o.material.wireframe || !(o.userData.clusterRun ||
        (o.userData.drawRuns && o.userData.batchRanges && !o.material.transparent))) return null;
    if (fastRender.cullClusters && (o.userData.rigidDetail || o.userData.clusterRun)) {
      boundsFor(clusters, o.geometry, o, o.userData.clusterRun && o.material.userData.wireMinPx);
    }
    return batchStorage(cache, o.geometry.index).output;
  };
  return function (eye, world, geometry, material, object, group) {
    const runs = !group && object.frustumCulled && object.userData.drawRuns;
    const whole = !runs && !group && object.frustumCulled && object.userData.clusterRun;
    const paged = geometry.pages;
    if (!runs && !whole) {
      if (paged) return pages.draw.call(this, eye, world, geometry, material, object, null, false);
      return direct.call(this, eye, world, geometry, material, object, group);
    }
    const range = geometry.drawRange;
    const start = range.start, count = range.count;
    const batch = fastRender?.enabled && fastRender.batch && (paged || geometry.index) && !material.wireframe;
    const wirePx = whole && object.material.userData.wireMinPx;
    const trim = batch && fastRender.cullClusters && !material.displacementMap && !material.userData.windMargin;
    // Whole meshes have no tiled LODs. Only trim an explicitly registered
    // full draw. The wire shader is the sole non-rigid exception.
    if (whole && !(trim && !start && count >= whole[1] && (paged ?? geometry.index).count === whole[1] &&
        (wirePx > 0 ? eye.isPerspectiveCamera : object.userData.rigidDetail && !material.transparent))) {
      if (paged) return pages.draw.call(this, eye, world, geometry, material, object, null, false);
      return direct.call(this, eye, world, geometry, material, object, group);
    }
    let list = whole || runs(eye);
    let original;
    try {
      const pack = whole || (batch && object.userData.batchRanges && !material.transparent);
      if (whole || (pack && trim && object.userData.rigidDetail && !material.userData.wireAA))
        list = trimClusters(clusters, geometry, object, eye, list, fastRender, wirePx);
      if (paged) {
        if (pack && list.length > 2) fastRender.runsMerged += list.length / 2 - 1;
        return pages.draw.call(this, eye, world, geometry, material, object, list, pack);
      }
      if (pack && list.length > 2) {
        original = geometry.index;
        const packed = packRuns(cache, original, list, fastRender);
        fastRender.runsMerged += list.length / 2 - 1;
        geometry.index = packed.output;
        range.start = 0;
        range.count = packed.count;
        return direct.call(this, eye, world, geometry, material, object, group);
      }
      for (let i = 0; i < list.length; i += 2) {
        range.start = list[i];
        range.count = list[i + 1];
        direct.call(this, eye, world, geometry, material, object, group);
      }
    } finally {
      if (original) geometry.index = original;
      range.start = start;
      range.count = count;
    }
  };
}

// Three r186 culls batches in onBeforeRender, but still sets up textures,
// programs and vertex bindings for empty draws. Read the final count, so
// culling, per-camera detail history and later reactivation remain intact.
export function skipEmptyBatches(direct, scene, camera, target) {
  return function (eye, world, geometry, material, object, group) {
    if (eye === camera && world === scene) {
      const count = object.isBatchedMesh ? object._multiDrawCount
        : object.isInstancedMesh ? object.count
        : geometry.isInstancedBufferGeometry ? geometry.instanceCount : undefined;
      if (count === 0 && this.getRenderTarget() === target) return;
    }
    return direct.call(this, eye, world, geometry, material, object, group);
  };
}
