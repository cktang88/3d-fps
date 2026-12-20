import { Box3, BufferAttribute, BufferGeometry, Sphere, Vector3 } from 'three';
import { TaskBudget } from '../core/TaskBudget.js';
import { pageTextures, readPages } from './PageShader.js';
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

// Only the dedicated, rigid, single-material detail meshes have this
// layout. Breakable glass has writable vertices and no part table.
function eligible(mesh, ends) {
  const g = mesh.geometry, m = mesh.material;
  if (!ends || (!mesh.userData.rigidDetail && !mesh.userData.clusterRun) ||
      g.index?.count < 12000 || !g.index || g.groups.length || mesh.castShadow ||
      m.wireframe || m.displacementMap || m.userData.windMargin || m.userData.glassAttach) return false;
  const a = g.attributes;
  if (!a.position || !a.normal || !a.color || a.position.count !== ends.at(-1)) return false;
  for (const [name, attr] of Object.entries(a)) {
    if (attr.isInterleavedBufferAttribute || attr.count !== a.position.count) return false;
    switch (name) {
      case 'position': case 'uv':
        if (!(attr.array instanceof Float32Array) || attr.itemSize !== (name === 'position' ? 3 : 2)) return false;
        break;
      case 'color': case 'wireRadius':
        if (!attr.isFloat16BufferAttribute || attr.itemSize !== (name === 'color' ? 3 : 1)) return false;
        break;
      case 'normal':
        if (!attr.normalized || !(attr.array instanceof Int16Array) || attr.itemSize !== 3) return false;
        break;
      case 'ironContact':
        if (!attr.normalized || !(attr.array instanceof Uint16Array) || attr.itemSize !== 2 || a.wireRadius) return false;
        break;
      default: return false;
    }
  }
  return true;
}

async function encode(worker, mesh, ends, budget) {
  const g = mesh.geometry, attributes = {};
  const transfer = [];
  // Keep inputs for glass registration, depth queries and worker recovery.
  // Copy the actual attribute view, never its entire backing atlas.
  for (const [name, a] of Object.entries(g.attributes)) {
    attributes[name] = a.array.slice();
    transfer.push(attributes[name].buffer);
    if (budget.spent) await budget.pause();
  }
  const index = g.index.array.slice();
  transfer.push(index.buffer);
  const step = (mesh.material.userData.wireMinPx ? 48 : 96) * 3;
  const result = await request(worker, {attributes, index, ends, step}, transfer);
  return {mesh, original:g, step, ...result};
}

// Start after contact UVs have been attached. Do not touch the live scene
// until lighting, visibility and all mutable glass links are complete.
export async function queuePages(level, factory = createWorker) {
  const results = [];
  const budget = new TaskBudget();
  let worker, error;
  try {
    for (const mesh of level.group.children) {
      const ends = mesh.userData.detailEnds;
      if (!ends) continue;
      delete mesh.userData.detailEnds;
      if (!eligible(mesh, ends)) continue;
      worker ??= factory();
      results.push(await encode(worker, mesh, ends, budget));
    }
  } catch (e) {
    error = String(e);
    // Originals are all intact, even when an in-flight transfer failed.
    for (const mesh of level.group.children) delete mesh.userData.detailEnds;
  } finally {
    worker?.terminate();
  }
  return {results, error};
}

function install(mesh, {original, pages, boxes, step, sphere}) {
  const g = new BufferGeometry(), textures = pageTextures(pages);
  g.boundingSphere = new Sphere().copy(sphere);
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
  g.pages = { ...pages, floats:new Float32Array(pages.values.buffer, pages.values.byteOffset, pages.values.length),
    textures, count:original.index.count, boxes, bounds:bounds.expandByScalar(.003), step, list:[] };
  readPages(mesh.material, textures);
  g.addEventListener('dispose', () => {
    textures.pageHeaders.value.dispose();
    textures.pageValues.value.dispose();
  });
  mesh.geometry = g;
}

export function installPages({results, error}, module) {
  const stats = {meshes:0, source:0, tables:0, topology:0, bounds:0};
  const arena = pageArena(results, module);
  if (arena) stats.arena = arena.bytes;
  if (error) stats.error = error;
  for (const result of results) {
    const {mesh, original, pages, boxes} = result;
    if (mesh.geometry !== original || !mesh.parent) continue;
    install(mesh, result);
    mesh.geometry.pages.arena = arena;
    stats.meshes++;
    stats.source += original.index.array.byteLength;
    for (const a of Object.values(original.attributes)) stats.source += a.array.byteLength;
    stats.tables += pages.headers.byteLength + pages.values.byteLength;
    stats.topology += pages.local.byteLength + pages.spans.byteLength;
    stats.bounds += boxes.byteLength;
  }
  // The promise may outlive scene setup. Do not let it pin the source
  // meshes after glass.prepareDepths has released its own references.
  results.length = 0;
  return stats;
}
