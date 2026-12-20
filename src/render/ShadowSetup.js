import { BufferAttribute, BufferGeometry, Sphere } from 'three';
import { TaskBudget } from '../core/TaskBudget.js';
import { consolidateStaticShadows, staticShadowGroups } from './Lod.js';

function createWorker() {
  return new Worker(new URL('./ShadowWorker.js', import.meta.url), { type: 'module' });
}

async function send(worker, list, inverse, budget) {
  let finish;
  const reply = new Promise((resolve) => {
    finish = resolve;
  });
  worker.onmessage = ({ data }) => finish(data);
  worker.onerror = (e) => {
    e.preventDefault?.();
    finish({ error: e.message || 'Worker unavailable' });
  };
  worker.onmessageerror = () => finish({ error: 'Cannot read caster buffers' });

  // Source arrays are shared with collision, hit tests and the color
  // pass. Never detach them. Bound each structured clone and yield after
  // the budget, including between groups on the same worker.
  const parts = [];
  let bytes = 0;
  for (const mesh of list) {
    const g = mesh.geometry,
      p = g.attributes.position;
    if (p.isInterleavedBufferAttribute || p.isGLBufferAttribute) throw Error('External vertex layout');
    const index = g.index?.array;
    parts.push({
      pos: p.array,
      size: p.itemSize,
      norm: p.normalized,
      half: p.isFloat16BufferAttribute,
      index,
      matrix: mesh.matrixWorld.elements,
    });
    bytes += p.array.byteLength + (index?.byteLength || 0);
    if (bytes >= 512 * 1024) {
      worker.postMessage({ parts });
      parts.length = 0;
      bytes = 0;
      if (budget.spent) await budget.pause();
    }
  }
  if (parts.length) worker.postMessage({ parts });
  worker.postMessage({ inverse: inverse.elements });
  const timer = setTimeout(() => finish({ error: 'Shadow worker timeout' }), 30000);
  const data = await reply;
  clearTimeout(timer);
  if (data.error) throw Error(data.error);
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.pos, 3));
  g.setIndex(new BufferAttribute(data.index, 1));
  g.boundingSphere = new Sphere().copy(data.sphere);
  g.name = data.name;
  return g;
}

// Begin while the sky is prepared. Publish the scene changes in their
// original order, before PVS and before any camera can render the map.
export async function prepareBuildings(root, factory = createWorker, budget = new TaskBudget()) {
  const groups = staticShadowGroups(root);
  const ready = new Map();
  let worker;
  try {
    for (const [key, list] of groups.meshes) {
      if (budget.spent) await budget.pause();
      worker ??= factory();
      ready.set(key, await send(worker, list, groups.inv, budget));
    }
  } catch {
    // The synchronous path below completes only missing groups.
  } finally {
    worker?.terminate();
  }
  return () => {
    const casters = consolidateStaticShadows(root, groups, ready);
    return { worker: ready.size, local: groups.meshes.size - ready.size, casters: casters.length };
  };
}
