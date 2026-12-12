import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const cache = new WeakMap();
export const FOREGROUND_ERROR = 0.0003;

export function fingerprint(bytes, hash = 0x811c9dc5) {
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 16777619);
  return hash >>> 0;
}

function eligible(o) {
  const g = o.geometry;
  return o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && !o.morphTargetInfluences &&
    !Array.isArray(o.material) && !o.material.transparent && !o.userData.glass &&
    !g.groups.length && g.index?.count >= 30000 && g.attributes.position.count <= 65535 &&
    g.attributes.normal && g.attributes.uv;
}

// Shared with tools/perf/bake_foreground.mjs. Include the topology, normals
// and UVs so an asset update cannot accidentally reuse a stale index.
export function foregroundSources(root) {
  const parts = [];
  let hash;
  root.traverse(o => {
    if (!eligible(o)) return;
    const g = o.geometry;
    const { position, normal, uv } = g.attributes;
    for (const attribute of [g.index, position, normal, uv]) {
      const a = attribute.array;
      hash = fingerprint(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), hash);
    }
    parts.push(g);
  });
  return { parts, hash };
}

// Never hold up the menu. Accept the optional file only if already available
// before rig assembly. No geometry processing on selection, resize or gameplay.
export function requestForegroundDetail() {
  let buffer;
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 5000);
  fetch('./assets/models/foreground.bin', { signal: controller.signal, priority: 'low' })
    .then(r => r.ok ? r.arrayBuffer() : null)
    .then(data => { buffer = data; })
    .catch(() => {})
    .finally(() => clearTimeout(deadline));
  return root => {
    clearTimeout(deadline);
    controller.abort();
    if (root && buffer) installForegroundDetail(root, buffer);
    buffer = null;
  };
}

export function installForegroundDetail(root, buffer) {
  try {
    const data = new DataView(buffer);
    if (buffer.byteLength > 256 * 1024 || data.getUint32(0, true) !== 1 ||
        data.getUint32(4, true) !== fingerprint(new Uint8Array(buffer, 8))) return false;
    const { parts, hash } = foregroundSources(root);
    if (data.getUint32(8, true) !== hash || !parts.length) return false;
    const prepared = [], size = new THREE.Vector3();
    let at = 12;
    for (const full of parts) {
      const count = data.getUint32(at, true), bytes = data.getUint32(at + 4, true);
      at += 8;
      if (count < 3 || count % 3 || count >= full.index.count) return false;
      const index = new Uint16Array(count);
      MeshoptDecoder.decodeIndexSequence(new Uint8Array(index.buffer), count, 2, new Uint8Array(buffer, at, bytes));
      at += bytes;
      for (let i = 0; i < count; i++) if (index[i] >= full.attributes.position.count) return false;
      const reduced = new THREE.BufferGeometry();
      for (const k in full.attributes) reduced.setAttribute(k, full.attributes[k]);
      reduced.setIndex(new THREE.BufferAttribute(index, 1));
      if (!full.boundingBox) full.computeBoundingBox();
      if (!full.boundingSphere) full.computeBoundingSphere();
      reduced.boundingSphere = full.boundingSphere;
      reduced.boundingBox = full.boundingBox;
      full.boundingBox.getSize(size);
      prepared.push({ full, reduced, error: FOREGROUND_ERROR * Math.max(size.x, size.y, size.z) });
    }
    if (at !== buffer.byteLength) return false;
    for (const detail of prepared) cache.set(detail.full, detail);
    return true;
  } catch { return false; }
}

// Select the mounted copy's indices before render-list collection. Each
// instance shares the cached buffers but keeps its own hysteresis.
export function foregroundDetail(root) {
  const parts = [];
  root.traverse(o => {
    const detail = cache.get(o.geometry);
    if (detail && eligible(o)) parts.push({ mesh: o, ...detail });
  });
  if (!parts.length) return;
  const center = new THREE.Vector3();
  let active = false;
  return (camera, target) => {
    // The foreground target may use output resolution after upscaling.
    let use = !!(camera?.isPerspectiveCamera && target?.height > 0 && target.height <= 720);
    if (use) {
      const focal = 0.5 * target.height * camera.projectionMatrix.elements[5];
      const limit = active ? 0.095 : 0.084;
      for (const { mesh, full, error } of parts) {
        const bound = full.boundingSphere, scale = mesh.matrixWorld.getMaxScaleOnAxis();
        center.copy(bound.center).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const near = -center.z - scale * bound.radius;
        if (!(near > camera.near && focal * scale * error < near * limit)) { use = false; break; }
      }
    }
    if (use !== active) {
      for (const part of parts) part.mesh.geometry = use ? part.reduced : part.full;
      active = use;
    }
  };
}
