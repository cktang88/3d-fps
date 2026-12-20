import { TaskBudget } from '../core/TaskBudget.js';
import { lodStats } from '../render/Lod.js';
import { markClusters } from '../render/ClusterBoxes.js';
import { combineDetail } from './DetailLayer.js';
import { prepareStaticBatch } from './StaticBatch.js';
import { packPart, installBatch } from './DetailBuffers.js';

function createWorker() {
  return new Worker(new URL('./DetailWorker.js', import.meta.url), {type:'module'});
}

// One material in flight bounds peak memory. The source geometry can be
// shared with other parts or a collision mesh, so never detach input buffers.
// Slice the structured clone too, especially on the large station batches.
async function send(worker, {parts, kind, mesh}, budget, keepParts) {
  let finish, failed;
  const result = new Promise(resolve => { finish = resolve; });
  worker.onmessage = ({data}) => {
    failed = data.error;
    finish(data);
  };
  worker.onerror = e => {
    e.preventDefault?.();
    failed = e.message || 'Detail worker unavailable';
    finish({error:failed});
  };
  worker.onmessageerror = () => worker.onerror({message:'Detail buffer decode failed'});
  for (let i = 0; i < parts.length && !failed;) {
    let bytes = 0;
    const batch = [];
    do {
      const p = packPart(parts[i++]);
      batch.push(p);
      bytes += p.indices?.byteLength ?? 0;
      for (const [array] of Object.values(p.data)) bytes += array.byteLength;
    } while (i < parts.length && bytes < 512 * 1024 && batch.length < 96);
    worker.postMessage({parts:batch});
    if (budget.spent) await budget.pause();
  }
  if (failed) throw Error(failed);
  const {transparent, userData:{windMargin}} = mesh.material;
  worker.postMessage({kind, keepParts, material:{transparent, userData:{windMargin}}});
  const timer = setTimeout(() => finish({error:'Detail worker timed out'}), 30000);
  const {error, payload, lodMs} = await result;
  clearTimeout(timer);
  if (error) throw Error(error);
  installBatch(mesh, payload);
  if (payload.ends) mesh.userData.detailEnds = payload.ends;
  lodStats.ms += lodMs;
}

export async function finishDetails(jobs, mapId, factory = createWorker) {
  const stats = {worker:0, local:0};
  const budget = new TaskBudget();
  let worker;
  try {
    for (const job of jobs) {
      const {mesh, parts, kind} = job;
      const keepParts = mapId === 'tideway' && kind !== 'glass';
      if (!stats.error) {
        try {
          worker ??= factory();
          await send(worker, job, budget, keepParts);
          stats.worker++;
        } catch (error) {
          // Blocked worker, old browser or lost thread. The pending job
          // still has all its source data. Never rebuild completed jobs.
          stats.error = String(error);
          worker?.terminate();
          worker = null;
        }
      }
      if (!worker) {
        const ends = keepParts ? new Uint32Array(parts.length) : null;
        mesh.geometry = combineDetail(parts, kind, ends);
        if (ends) mesh.userData.detailEnds = ends;
        prepareStaticBatch(mesh, parts, {lod:true});
        stats.local++;
      }
      markClusters(mesh);
      job.parts = null;
      if (budget.spent) await budget.pause();
    }
  } finally {
    worker?.terminate();
  }
  return stats;
}
