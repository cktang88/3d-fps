// Run the browser module in a real, isolated worker with transferable buffers.
import { Worker } from 'node:worker_threads';

export function detailWorker() {
  const module = new URL('../../src/world/DetailWorker.js', import.meta.url);
  const script = `
    import { parentPort } from 'node:worker_threads';
    globalThis.self = globalThis;
    self.postMessage = (data, buffers) => parentPort.postMessage(data, buffers);
    await import(${JSON.stringify(module.href)});
    parentPort.on('message', data => self.onmessage({data}));
  `;
  const thread = new Worker(new URL('data:text/javascript,' + encodeURIComponent(script)));
  const client = {
    postMessage: data => thread.postMessage(data),
    terminate: () => thread.terminate(),
  };
  thread.on('message', data => client.onmessage({data}));
  thread.on('error', error => client.onerror(error));
  return client;
}

// Slow all-map parity check, including the actual procedural builders.
// Keep only the fingerprints from the first load so the maps can be freed.
if (import.meta.main) {
  const { createHash } = await import('node:crypto');
  const { default:assert } = await import('node:assert/strict');
  const { loadMap } = await import('../qa/depot_fixture.mjs');
  const fingerprint = data => createHash('sha256').update(data).digest('hex');
  async function capture(id, factory) {
    const game = await loadMap(id, {detailWorker:factory});
    try {
      const meshes = [];
      game.level.group.traverse(mesh => {
        if (!mesh.isMesh || !mesh.name.startsWith('detail-')) return;
        const g = mesh.geometry, u = mesh.userData;
        meshes.push({
          name:mesh.name, index:fingerprint(g.index.array),
          streams:Object.entries(g.attributes).map(([k,a]) => [k,a.normalized,a.itemSize,fingerprint(a.array)]),
          metadata:fingerprint(JSON.stringify([g.userData.fixedVertices,g.boundingSphere,g.drawRange,
            u.mainCount,u.clusterRun,u.rigidDetail,u.drawBounds,u.batchRanges?.map(({box,...r}) => [box,r])])),
        });
      });
      if (factory) assert.deepEqual(game.level.detailBuild,{worker:meshes.length, local:0});
      return meshes;
    } finally {
      game.physics.world.free();
    }
  }
  for (const map of process.argv.length > 2 ? process.argv.slice(2) : ['tideway','depot','keel','caldera','saffron','orchard']) {
    const expected = await capture(map);
    assert.deepEqual(await capture(map, detailWorker),expected);
    console.log(map, expected.length, 'matching detail meshes');
  }
}
