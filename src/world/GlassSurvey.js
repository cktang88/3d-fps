import { runSliced, TaskBudget } from '../core/TaskBudget.js';
import { roomDepths } from './GlassDepth.js';

function createWorker() {
  return new Worker(new URL('./GlassDepthWorker.js', import.meta.url), {type:'module'});
}

// Never transfer live geometry. Send a mesh at a time, copying only the
// main indices when a batch also has a lower-detail tail. Yield between
// messages even if the worker is busy. Nothing holds a WebGL resource.
async function survey(worker, panes, solids) {
  const budget = new TaskBudget();
  let finish, failure;
  const result = new Promise(resolve => { finish = resolve; });
  worker.onmessage = ({data}) => finish(data);
  worker.onerror = event => {
    event.preventDefault?.();
    failure = event.message || 'Glass worker failed';
    finish(null);
  };
  worker.onmessageerror = () => worker.onerror({message:'Glass worker decode failed'});
  for (const solid of solids) {
    if (failure) throw Error(failure);
    const {idx} = solid;
    if (idx.byteLength < idx.buffer.byteLength) {
      const copy = idx.slice();
      worker.postMessage({solid:{...solid,idx:copy}},[copy.buffer]);
    } else worker.postMessage({solid});
    if (budget.spent) await budget.pause();
  }
  worker.postMessage({panes:panes.map(({c,u,v,n,hu,hv}) => ({c,u,v,n,hu,hv}))});
  const timer = setTimeout(() => finish(null), 30000);
  const stops = await result;
  clearTimeout(timer);
  if (!(stops instanceof Float64Array) || stops.length !== panes.length * 2)
    throw Error(failure || 'Missing glass survey');
  return stops;
}

export async function measureDepths(panes, solids, factory = createWorker) {
  let worker;
  const stats = {panes:panes.length, worker:false};
  try {
    worker = factory();
    const stops = await survey(worker, panes, solids);
    stats.worker = true;
    return {stops, stats};
  } catch (error) {
    stats.error = String(error);
  } finally {
    worker?.terminate();
  }
  return {stops:await runSliced(roomDepths(panes, solids)), stats};
}
