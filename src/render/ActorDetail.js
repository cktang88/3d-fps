import { BufferGeometry, BufferAttribute, Vector3 } from 'three';
import { fingerprint } from './ForegroundDetail.js';

const MAX_BYTES = 512 * 1024;
const PIXELS_PER_METRE = [78, 64, 48, 36];
const eye = new Vector3();

// Geometry after character assembly. A kit change may keep the same name
// but move a UV seam or rebind a joint. Reject stale indices in that case.
export function detailKey(g) {
  const { position, normal, uv, skinWeight, skinIndex } = g.attributes;
  if (
    !position ||
    position.count > 65535 ||
    !normal ||
    !uv ||
    !g.index ||
    g.index.count < 600 ||
    g.groups.length ||
    g.drawRange.start ||
    g.drawRange.count < g.index.count ||
    Object.keys(g.morphAttributes).length
  )
    return;
  let hash;
  for (const a of [g.index, position, normal, uv, skinWeight, skinIndex]) {
    if (!a) continue;
    const v = a.array;
    hash = fingerprint(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), hash);
  }
  return hash;
}

function reduced(full, index) {
  if (!index.length) return full;
  const g = new BufferGeometry();
  for (const name in full.attributes) g.setAttribute(name, full.attributes[name]);
  g.setIndex(new BufferAttribute(index, 1));
  g.boundingBox = full.boundingBox;
  g.boundingSphere = full.boundingSphere;
  g.name = full.name;
  return g;
}

// Pick indices before Three collects draw calls. Body, carried weapon and
// detached weapon move independently. Always keep the authored skin and
// full material inputs, including normal maps and UVs.
class ProjectedDetail {
  constructor(parts, view, root) {
    this.parts = parts;
    this.view = view;
    this.root = root;
    this.level = 0;
    this.low = false;
    this.history = new WeakMap();
  }

  update(camera) {
    const { view, root } = this;
    let level = 0;
    // Scope and auxiliary cameras keep the original geometry.
    if (camera && camera === view.camera && camera.isPerspectiveCamera && camera.fov > 0) {
      const p = eye.setFromMatrixPosition(root.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const near = -p.z - 1;
      if (near > 0) {
        const height = Math.max(720, view.internalSize?.h || 0);
        const density = (height * camera.projectionMatrix.elements[5]) / (2 * near);
        const previous = this.history.get(camera) || 0;
        const limit = PIXELS_PER_METRE[view.settings.quality] ?? 48;
        if (density < limit * (previous ? 1 : 0.87)) level = 1;
        if (density < limit * 0.44 * (previous === 2 ? 1 : 0.87)) level = 2;
      }
      this.history.set(camera, level);
    }
    if (level === this.level) return;
    for (const part of this.parts) part[0].geometry = part[level + 1];
    this.level = level;
    this.low = level > 0;
  }
}

export class ActorDetail {
  constructor(view) {
    this.view = view;
    this.enabled = true;
    this.entries = new Map();
    this.cache = new WeakMap();
    this.used = 0;
  }

  // Two small unsigned-short index ranges per part. Vertex buffers stay
  // shared across sides, respawns, close-ups and all detail levels.
  install(buffer) {
    if (!buffer || buffer.byteLength > MAX_BYTES || buffer.byteLength < 12 || this.entries.size) return false;
    try {
      const data = new DataView(buffer);
      let offset = 0;
      const word = () => {
        const v = data.getUint32(offset, true);
        offset += 4;
        return v;
      };
      if (word() !== 1 || word() !== fingerprint(new Uint8Array(buffer, 8))) return false;
      const entries = new Map(),
        count = word();
      if (count === 0 || count > 256) return false;
      for (let i = 0; i < count; i++) {
        const key = word(),
          vertices = word(),
          full = word(),
          n = word(),
          m = word();
        if (
          entries.has(key) ||
          vertices < 3 ||
          vertices > 65535 ||
          full < 600 ||
          full % 3 ||
          n >= full ||
          m >= (n || full) ||
          n % 3 ||
          m % 3 ||
          (!n && !m)
        )
          return false;
        const indices = new Uint16Array(buffer, offset, n + m);
        offset += (indices.byteLength + 3) & ~3;
        if (indices.some((j) => j >= vertices)) return false;
        entries.set(key, { vertices, full, mid: indices.subarray(0, n), far: indices.subarray(n) });
      }
      if (offset !== buffer.byteLength) return false;
      this.entries = entries;
      return true;
    } catch {
      return false;
    }
  }

  levels(g) {
    if (!this.cache.has(g)) {
      const entry = this.entries.get(detailKey(g));
      let pair;
      if (entry && entry.vertices === g.attributes.position.count && entry.full === g.index.count) {
        if (!g.boundingBox) g.computeBoundingBox();
        if (!g.boundingSphere) g.computeBoundingSphere();
        const mid = reduced(g, entry.mid);
        pair = [mid, reduced(mid, entry.far)];
        this.used++;
      }
      this.cache.set(g, pair);
    }
    return this.cache.get(g);
  }

  collect(root) {
    if (!this.entries.size) return;
    const parts = [];
    root.traverse((o) => {
      if (
        !o.isMesh ||
        o.layers.mask !== 1 ||
        o.isInstancedMesh ||
        o.isBatchedMesh ||
        Array.isArray(o.material) ||
        o.material.transparent ||
        o.material.alphaTest ||
        o.material.displacementMap
      )
        return;
      const pair = this.levels(o.geometry);
      if (pair) parts.push([o, o.geometry, ...pair]);
    });
    return parts.length ? parts : null;
  }

  bind(pivot, root) {
    const parts = this.collect(root);
    if (!parts) return;
    const detail = new ProjectedDetail(parts, this.view, pivot);
    const library = this;
    pivot.update = (camera) => detail.update(library.enabled ? camera : null);
    return detail;
  }
}

export function requestActorDetail(view) {
  const data = new ActorDetail(view);
  fetch('./assets/models/characters/detail.bin', { priority: 'low' })
    .then(async (r) => {
      if (r.ok && !(Number(r.headers.get('Content-Length')) > MAX_BYTES)) data.install(await r.arrayBuffer());
    })
    .catch(() => {});
  return data;
}
