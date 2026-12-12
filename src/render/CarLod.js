import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { fingerprint } from './ForegroundDetail.js';
import { seedLodIndex, triCount } from './Lod.js';

export const CAR_TRIS = 6000, CAR_ERROR = 0.02;
export const isCarSurface = mesh => !mesh.material?.name?.includes('004'); // Skip the scan's ground quad.
const MAX_BYTES = 64 * 1024;

// Shared with tools/perf/bake_car_lod.mjs. Fingerprint the source in draw order,
// including the interleaved layout, full topology and simplifier settings.
export function carLodSources(root) {
  const parts = [];
  let total = 0;
  root.traverseVisible(o => {
    if (!o.isMesh || !isCarSurface(o)) return;
    const g = o.geometry;
    parts.push(g);
    total += triCount(g);
  });
  let hash;
  const encoder = new TextEncoder();
  for (const g of parts) {
    const p = g.attributes.position;
    if (g.groups.length || !(g.index?.array instanceof Uint16Array) ||
        !(p.array instanceof Float32Array) || p.itemSize !== 3 || p.normalized) return null;
    const layout = [CAR_TRIS, CAR_ERROR, p.count, p.offset, p.data?.stride, g.index.count];
    hash = fingerprint(encoder.encode(layout.join(',')), hash);
    for (const a of [p.array, g.index.array]) hash = fingerprint(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), hash);
  }
  return { hash, parts: parts.map(geo => ({ geo, budget: Math.max(12, Math.round(CAR_TRIS * triCount(geo) / total)) })) };
}

export function installCarLod(buffer, root) {
  try {
    const data = new DataView(buffer);
    if (buffer.byteLength > MAX_BYTES || data.getUint32(0, true) !== 1 ||
        data.getUint32(4, true) !== fingerprint(new Uint8Array(buffer, 8))) return false;
    const src = carLodSources(root);
    if (!src?.parts.length || data.getUint32(8, true) !== src.hash) return false;
    let at = 12;
    for (const part of src.parts) {
      const count = data.getUint32(at, true), size = data.getUint32(at + 4, true);
      at += 8;
      if (count < 3 || count % 3 || count >= part.geo.index.count) return false;
      const index = new Uint16Array(count);
      MeshoptDecoder.decodeIndexSequence(new Uint8Array(index.buffer), count, 2, new Uint8Array(buffer, at, size));
      at += size;
      for (let i = 0; i < count; i++) if (index[i] >= part.geo.attributes.position.count) return false;
      part.index = index;
    }
    if (at !== buffer.byteLength) return false;
    // Publish only a complete pair. The scan's clones share these source geometries.
    for (const { geo, budget, index } of src.parts) seedLodIndex(geo, budget, CAR_ERROR, index);
    return true;
  } catch { return false; }
}

// Race only the existing downloads. On a miss, keep the normal IDB / runtime path.
export function requestCarLod() {
  let abort, buffer;
  async function download() {
    abort = new AbortController();
    const response = await fetch('./assets/ambience/models/burnt_car/burnt_car.lod.bin', { signal: abort.signal, priority: 'low' });
    if (!response.ok || response.headers?.get('Content-Length') > MAX_BYTES) return;
    const data = await response.arrayBuffer();
    if (!abort.signal.aborted) buffer = data;
  }
  download().catch(() => {});
  return root => {
    abort?.abort();
    const installed = !!(root && buffer && installCarLod(buffer, root));
    buffer = null;
    return installed;
  };
}
