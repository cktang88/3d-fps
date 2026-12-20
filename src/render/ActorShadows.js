import { BufferAttribute, BufferGeometry } from 'three';
import { fingerprint } from './ForegroundDetail.js';

const MAX_BYTES = 160 * 1024;

// Different weapons can share a name or a material. Match the actual
// local-space caster, including the rig influences on an animated body.
export function casterKey(g) {
  let hash;
  for (const a of [g.index, g.attributes.position, g.attributes.skinIndex, g.attributes.skinWeight]) {
    if (!a) continue;
    const v = a.array;
    hash = fingerprint(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), hash);
  }
  return hash;
}

// One vertex buffer, two consecutive index ranges. All actors using the
// same source share the geometry. Switching presets only changes a range.
export class ActorShadows {
  constructor() {
    this.sources = new WeakMap();
    this.levels = new Map();
    this.small = false;
    this.used = 0;
  }

  setResolution(width) {
    this.small = width <= 2048;
    for (const part of this.levels.values()) this._range(part);
  }

  _range({ geo, low, high }) {
    if (geo) geo.setDrawRange(this.small ? 0 : low, this.small ? low : high);
  }

  bind(proxy) {
    if (!proxy?.castShadow || !this.levels.size) return false;
    const src = proxy.geometry;
    if (!this.sources.has(src)) this.sources.set(src, this.levels.get(casterKey(src)));
    const part = this.sources.get(src);
    if (!part || part.rig !== !!proxy.isSkinnedMesh || (part.rig && part.bones !== proxy.skeleton.bones.length))
      return false;
    if (!part.geo) {
      const g = new BufferGeometry();
      g.name = 'actorShadow';
      for (const [name, data] of Object.entries(part.attributes)) {
        g.setAttribute(name, new BufferAttribute(data, name === 'position' ? 3 : 4));
      }
      g.setIndex(new BufferAttribute(part.index, 1));
      g.computeBoundingBox();
      g.computeBoundingSphere();
      part.geo = g;
      this._range(part);
      this.used++;
    }
    proxy.geometry = part.geo;
    return true;
  }

  // A corrupt or out-of-date file leaves ordinary casters in place.
  install(buffer) {
    if (!buffer || buffer.byteLength > MAX_BYTES || buffer.byteLength < 12 || this.levels.size) return false;
    const data = new DataView(buffer),
      levels = new Map();
    let offset = 0;
    const word = () => {
      const n = data.getUint32(offset, true);
      offset += 4;
      return n;
    };
    function read(Type, n) {
      const out = new Type(buffer, offset, n);
      offset += (out.byteLength + 3) & ~3;
      return out;
    }
    try {
      if (word() !== 1 || word() !== fingerprint(new Uint8Array(buffer, 8))) return false;
      const count = word();
      if (!count || count > 64) return false;
      for (let i = 0; i < count; i++) {
        const key = word(),
          bones = word(),
          n = word(),
          low = word(),
          high = word();
        if (
          levels.has(key) ||
          n < 3 ||
          n > 4096 ||
          bones > 256 ||
          low < 3 ||
          low > 600 ||
          high < low ||
          high > (bones ? 2700 : 1800) ||
          low % 3 ||
          high % 3
        )
          return false;
        const attributes = { position: read(Float32Array, 3 * n) };
        if (!attributes.position.every(Number.isFinite)) return false;
        if (bones) {
          attributes.skinIndex = read(Uint8Array, 4 * n);
          const w = (attributes.skinWeight = read(Float32Array, 4 * n));
          for (let j = 0; j < w.length; j += 4) {
            if (!(Math.abs(w[j] + w[j + 1] + w[j + 2] + w[j + 3] - 1) < 0.0001)) return false;
          }
          if (w.some((v) => v < 0) || attributes.skinIndex.some((v) => v >= bones)) return false;
        }
        const index = read(Uint16Array, low + high);
        if (index.some((v) => v >= n)) return false;
        levels.set(key, { rig: !!bones, bones, attributes, index, low, high });
      }
    } catch {
      return false;
    }
    if (offset !== buffer.byteLength) return false;
    this.levels = levels;
    return true;
  }
}

export function requestActorShadows() {
  const library = new ActorShadows();
  fetch('./assets/models/characters/shadows.bin')
    .then(async (r) => {
      if (r.ok && !(Number(r.headers.get('Content-Length')) > MAX_BYTES)) library.install(await r.arrayBuffer());
    })
    .catch(() => {});
  return library;
}
