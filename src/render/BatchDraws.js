import { StreamDrawUsage } from 'three';

// Keep the chosen tile order, including distant LODs. Reusing the same index
// attribute lets Three retain its VAO and GPU buffer across camera changes.
// StaticBatch mutates a single list per mesh, so snapshot its contents.
function packRuns(cache, index, list, stats) {
  let state = cache.get(index);
  if (!state) {
    state = { output: index.clone().setUsage(StreamDrawUsage), runs: [], count: 0 };
    cache.set(index, state);
  }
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
  const cache = fastRender && new WeakMap();
  return function (eye, world, geometry, material, object, group) {
    const runs = !group && object.frustumCulled && object.userData.drawRuns;
    if (!runs) return direct.call(this, eye, world, geometry, material, object, group);
    const list = runs(eye), range = geometry.drawRange;
    const start = range.start, count = range.count;
    let original;
    try {
      // Only StaticBatch supplies sorted, non-overlapping runs. Keep ordinary
      // draws for wireframe (Three caches an edge index) and other providers.
      if (fastRender?.enabled && fastRender.batch && list.length > 2 && geometry.index &&
          object.userData.batchRanges && !material.wireframe && !material.transparent) {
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
