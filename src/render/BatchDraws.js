// A merged static batch (world/StaticBatch.js) can only trim itself to one
// index range in onBeforeRender, which spans every tile between the first and
// last visible ones. Draw its visible runs instead, one draw each. Group
// draws and unprepared meshes keep Three's single draw.
export function drawBatchRuns(direct) {
  return function (eye, world, geometry, material, object, group) {
    const runs = !group && object.frustumCulled && object.userData.drawRuns;
    if (!runs) return direct.call(this, eye, world, geometry, material, object, group);
    const list = runs(eye), range = geometry.drawRange;
    const start = range.start, count = range.count;
    try {
      for (let i = 0; i < list.length; i += 2) {
        range.start = list[i];
        range.count = list[i + 1];
        direct.call(this, eye, world, geometry, material, object, group);
      }
    } finally {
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
