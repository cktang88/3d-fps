import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { TaskBudget } from '../core/TaskBudget.js';
import { pageTextures, pageFormat, readPages } from './PageShader.js';
import { pageSources } from './PageSources.js';
import { halfBits } from './StaticPages.js';
import { pageArena } from './PageIndices.js';

function createWorker() {
  return new Worker(new URL('./PageWorker.js', import.meta.url), {type:'module'});
}

function request(worker, message, transfer) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Page worker timed out')), 30000);
    worker.onmessage = ({data}) => {
      clearTimeout(timer);
      if (data.error) reject(Error(data.error));
      else resolve(data);
    };
    worker.onerror = event => {
      clearTimeout(timer);
      event.preventDefault?.();
      reject(Error(event.message || 'Page worker unavailable'));
    };
    worker.onmessageerror = () => worker.onerror({message:'Page worker decode failed'});
    try { worker.postMessage(message, transfer); }
    catch (e) { clearTimeout(timer); reject(e); }
  });
}

async function encode(worker, {parts}, budget) {
  const transfer = [], sources = [];
  // Keep inputs for glass registration, depth queries and worker recovery.
  // Copy the actual view, never its entire backing atlas.
  for (const {original:g, base, count, step, ends} of parts) {
    let attributes;
    if (base === sources.length) {
      attributes = {};
      for (const [name, a] of Object.entries(g.attributes)) {
        attributes[name] = a.isFloat16BufferAttribute ? halfBits(a.array) : a.array.slice();
        transfer.push(attributes[name].buffer);
        if (budget.spent) await budget.pause();
      }
    }
    const index = g.index?.array.slice();
    if (index) transfer.push(index.buffer);
    sources.push({attributes, index, base, count, step, ends});
  }
  return request(worker, sources, transfer);
}

// Start after shadow consolidation and draw-range preparation, which
// can reorder static index arrays. Keep the live scene intact until
// all glazing and PVS registrations have finished.
export async function queuePages(level, factory = createWorker) {
  const results = [];
  const budget = new TaskBudget();
  let worker, error;
  try {
    for (const group of pageSources(level)) {
      worker ??= factory();
      const {pages, bounds} = await encode(worker, group, budget);
      // Smooth single-use surfaces can be smaller as plain arrays.
      const bytes = Object.values(pages).reduce((n,a) => n + a.byteLength, 0);
      if (!group.parts[0].ends && bytes >= group.source) continue;
      results.push({...group, pages, bounds});
    }
  } catch (e) {
    error = String(e);
    // Originals are all intact, even when an in-flight transfer failed.
  } finally {
    for (const mesh of level.group.children) delete mesh.userData.detailEnds;
    worker?.terminate();
  }
  return {results, error};
}

function install({mesh, original, count, offset, step}, {boxes, sphere}, pages) {
  const g = new BufferGeometry();
  g.boundingSphere = new Sphere().copy(original.boundingSphere ?? sphere);
  g.boundingBox = original.boundingBox?.clone() ?? null;
  g.setDrawRange(original.drawRange.start, original.drawRange.count);
  // Three r186 otherwise forces flat shading on standard materials with
  // no normal map. The shader reads the actual normals from the table.
  g.setAttribute('normal', new BufferAttribute(new Float32Array(0), 3));
  const bounds = new Box3(), point = new Vector3();
  for (let i = 0; i < boxes.length; i += 6) {
    bounds.expandByPoint(point.fromArray(boxes, i));
    bounds.expandByPoint(point.fromArray(boxes, i + 3));
  }
  g.pages = { ...pages, count, offset, boxes, bounds:bounds.expandByScalar(.003), step, list:[] };
  mesh.geometry = g;
}

export function installPages({results, error}, module) {
  const stats = {meshes:0, source:0, tables:0, topology:0, bounds:0};
  if (error) stats.error = error;
  // A material can only switch if all of its original users are intact.
  const ready = results.filter(r => r.parts.every(({mesh, original}) => mesh.parent && mesh.geometry === original));
  const arena = pageArena(ready, module);
  if (arena) stats.arena = arena.bytes;
  for (const {parts, source, pages, bounds} of ready) {
    const first = parts[0], textures = pageTextures(pages);
    const format = pageFormat(first.original.attributes);
    const floats = new Float32Array(pages.values.buffer, pages.values.byteOffset, pages.values.length);
    const data = {...pages, arena, textures, format, floats};
    readPages(first.mesh.material, textures, format);
    let users = parts.length;
    function release() {
      this.removeEventListener('dispose', release);
      if (--users) return;
      textures.pageHeaders.value.dispose();
      textures.pageValues.value.dispose();
    }
    for (let i=0; i<parts.length; i++) {
      install(parts[i], bounds[i], data);
      parts[i].mesh.geometry.addEventListener('dispose', release);
      stats.bounds += bounds[i].boxes.byteLength;
    }
    stats.meshes += parts.length;
    stats.source += source;
    stats.tables += pages.headers.byteLength + pages.values.byteLength;
    stats.topology += pages.local.byteLength + pages.spans.byteLength;
  }
  // Neither the queue nor the disposal callbacks retain the original arrays.
  results.length = 0;
  return stats;
}
