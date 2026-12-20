import * as THREE from 'three';
import { compactVertices } from './CompactVertices.js';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Runtime mesh LOD via meshoptimizer's simplifier (WASM, ~100 ms for a 100k-tri mesh). Only the index buffer
 * changes — vertex attributes (incl. skin weights, UV seams) are shared with the source, so a simplified
 * geometry drops into a SkinnedMesh / material unchanged. Results are cached per source geometry + budget.
 * Await `lodReady` once before first use (Game.init does); before that, sources are returned unchanged.
 */
export const lodReady = MeshoptSimplifier.ready.then(() => { _ready = true; });

// ---- persistent LOD cache (IndexedDB) ----
const _idb = { enabled: false, map: new Map(), dirty: new Map(), db: null, saving: false };
function contentKey(pos, index, groups, maxTris, error, attributes) {
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  const u = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  for (let i = 0; i < u.length; i++) { h1 = Math.imul(h1 ^ u[i], 16777619); h2 = Math.imul(h2 ^ (u[i] >>> 7), 2246822507); }
  for (let i = 0; i < index.length; i++) h1 = Math.imul(h1 ^ index[i], 16777619);
  if (attributes) {
    const data = new Uint32Array(attributes.buffer, attributes.byteOffset, attributes.length);
    for (let i = 0; i < data.length; i++) {
      h1 = Math.imul(h1 ^ data[i], 16777619);
      h2 = Math.imul(h2 ^ (data[i] >>> 7), 2246822507);
    }
  }
  // Each group is reduced separately. Preserve existing keys for ungrouped props
  // and full meshes. Material slots are reapplied from the current source.
  const ranges = groups.length > 1 || (groups.length === 1 && (groups[0].start !== 0 || groups[0].count !== index.length))
    ? groups.map(g => g.start + ':' + g.count).join(',') : groups.length;
  return `${(h1 >>> 0).toString(36)}.${(h2 >>> 0).toString(36)}.${pos.length}.${index.length}.${ranges}.${maxTris}.${error}`;
}
const idbReq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
/** Load cached LOD index buffers (call before building content; never throws, gives up after 1.5 s). */
export async function lodCacheLoad() {
  let opening, db, tx, timer;
  try {
    if (typeof indexedDB === 'undefined') return;
    const open = indexedDB.open('ironline-lod', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('idx');
    opening = idbReq(open);
    // Opening and reading share one startup budget. Publish only a complete result.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('LOD cache timeout')), 1500);
    });
    db = await Promise.race([opening, deadline]);
    // Another tab may upgrade or delete the cache during a load or save.
    // close() lets open transactions finish but forbids starting new ones.
    let closing = false;
    db.onversionchange = () => {
      closing = true;
      if (_idb.db === db) _idb.db = null;
      db.close();
    };
    tx = db.transaction('idx', 'readonly');
    const st = tx.objectStore('idx');
    const reads = Promise.all([st.getAllKeys(), st.getAll()].map(idbReq));
    const [keys, vals] = await Promise.race([reads, deadline]);
    if (closing) return;
    if (_idb.db && _idb.db !== db) _idb.db.close();
    _idb.db = db;
    keys.forEach((k, i) => _idb.map.set(k, vals[i]));
    _idb.enabled = true;
  } catch {
    try { tx?.abort(); } catch { /* already inactive */ }
    // IDBOpenDBRequest can't be cancelled. Release even a late connection.
    if (db) db.close?.();
    else opening?.then(connection => connection.close?.(), () => {});
  } finally {
    clearTimeout(timer);
  }
}
// IndexedDB clones each value on the calling thread. A cold depot load plus the
// character meshes can produce ~150 records, including one 1.2 MB shadow index.
const SAVE_ROWS = 12, SAVE_BYTES = 192 * 1024;

/**
 * Schedule at most one idle callback or write transaction at a time.
 * `allowed` gates every batch: the game saves only outside live play, so
 * the structured clones never land in a match (Game.saveMenuCache).
 */
export function lodCacheSave(allowed = () => true) {
  if (!_idb.db || !_idb.dirty.size || _idb.saving || !allowed()) return;
  _idb.saving = true;
  const run = deadline => saveBatch(deadline, allowed);
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 250 });
  else setTimeout(run, 16);
}

function saveBatch(deadline, allowed) {
  // A version change may have detached the database since scheduling. Play
  // may have started while the callback was queued: keep the rest for later.
  if (!_idb.db || !allowed()) { _idb.saving = false; return; }
  const batch = [];
  const budget = deadline && !deadline.didTimeout ? Math.min(1, deadline.timeRemaining() - 0.5) : 1;
  const end = performance.now() + budget;
  let tx, bytes = 0;
  try {
    tx = _idb.db.transaction('idx', 'readwrite');
    const store = tx.objectStore('idx');
    for (const entry of _idb.dirty) {
      const [key, levels] = entry;
      let size = 0;
      // Both raw index groups and { index, error } prop levels occur here.
      for (const level of levels) size += (level.index ?? level).buffer.byteLength;
      // Keep an oversized record atomic and give it its own idle callback.
      if (batch.length && bytes + size > SAVE_BYTES) break;
      store.put(levels, key);
      batch.push(entry);
      bytes += size;
      if (batch.length >= SAVE_ROWS || bytes >= SAVE_BYTES || performance.now() >= end) break;
    }
    tx.oncomplete = () => {
      // A new reduction may have replaced the value while the transaction ran.
      for (const [key, levels] of batch) if (_idb.dirty.get(key) === levels) _idb.dirty.delete(key);
      _idb.saving = false;
      lodCacheSave(allowed);
    };
    tx.onabort = () => { _idb.saving = false; }; // retry at the next periodic save
  } catch {
    // Failed transaction or synchronous clone error. Keep dirty values for retry.
    try { tx?.abort(); } catch { /* already inactive */ }
    _idb.saving = false;
  }
}
let _ready = false;
/** True once meshopt has loaded (after `lodReady`). */
export const simplifierReady = () => _ready;
const _cache = new WeakMap();
export const lodErrors = [];
export const lodStats = { ms: 0, n: 0, cacheHits: 0 }; // runtime simplification cost (load-time budget, docs/PERF.md)

/** Surface attributes affect the prop collapse order. Never reuse a position-only or stale UV result. */
export function cachedPropIndices(index, pos, attributes, reduce) {
  const start = performance.now();
  const key = _idb.enabled && contentKey(pos, index, [], 'prop', 1, attributes);
  const cached = key && _idb.map.get(key);
  const levels = cached || reduce(index, pos, attributes);
  if (cached) lodStats.cacheHits++;
  else if (key) _idb.dirty.set(key, levels);
  lodStats.ms += performance.now() - start;
  lodStats.n++;
  return levels;
}

/**
 * @param {THREE.BufferGeometry} geo
 * @param {number} maxTris  triangle budget for the whole geometry (all groups)
 * @param {number} error    max deviation relative to the mesh extent (0.01 = 1%)
 */
export function simplifiedGeometry(geo, maxTris, error = 0.01) {
  if (!_ready || !geo?.attributes?.position) return geo;
  const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  if (tris <= maxTris * 1.15) return geo;
  let per = _cache.get(geo);
  if (!per) _cache.set(geo, (per = new Map()));
  const key = maxTris + '|' + error;
  if (per.has(key)) return per.get(key);
  const _t0 = performance.now();
  const src = geo.index ? geo : mergeVertices(geo);
  const p = src.attributes.position;
  const pos = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); }
  const index = src.index.array;
  const ratio = maxTris / tris;
  const groups = src.groups.length ? src.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const outIdx = [], outGroups = [];
  let at = 0;
  // Persistent cache (IndexedDB, keyed by a content hash of positions + index + budget): skips meshopt on
  // later boots. Loaded by lodCacheLoad() before content is built; new results saved by lodCacheSave().
  const ckey = _idb.enabled ? contentKey(pos, index, groups, maxTris, error) : null;
  const cached = ckey && _idb.map.get(ckey);
  for (let gi = 0; gi < groups.length; gi++) {
    const gr = groups[gi];
    const cnt = Math.min(gr.count, index.length - gr.start);
    let res;
    if (cached) res = cached[gi];
    else {
      const sub = new Uint32Array(index.subarray(gr.start, gr.start + cnt));
      const target = Math.max(3, Math.floor((cnt / 3) * ratio) * 3);
      res = sub;
      if (target < cnt) {
        try { [res] = MeshoptSimplifier.simplify(sub, pos, 3, target, error); } catch (e) { res = sub; lodErrors.push(String(e?.message || e).slice(0, 200)); }
        if (res.length < 3) res = sub; // never let a part vanish
      }
    }
    outIdx.push(res);
    outGroups.push({ start: at, count: res.length, materialIndex: gr.materialIndex });
    at += res.length;
  }
  if (ckey) { if (cached) lodStats.cacheHits++; else _idb.dirty.set(ckey, outIdx); }
  const merged = new Uint32Array(at);
  let o = 0;
  for (const r of outIdx) { merged.set(r, o); o += r.length; }
  const out = indexedLod(geo, src, maxTris, p.count < 65536 ? new Uint16Array(merged) : merged);
  if (src.groups.length) for (const g of outGroups) out.addGroup(g.start, g.count, g.materialIndex);
  per.set(key, out);
  lodStats.ms += performance.now() - _t0; lodStats.n++;
  return out;
}

/** Seed the shared color/shadow cache with a validated, ungrouped index from an offline bake. */
export function seedLodIndex(geo, maxTris, error, index) {
  if (!geo.index || geo.groups.length) return;
  let per = _cache.get(geo);
  if (!per) _cache.set(geo, (per = new Map()));
  const key = maxTris + '|' + error;
  if (!per.has(key)) per.set(key, indexedLod(geo, geo, maxTris, index));
}

function indexedLod(geo, src, maxTris, index) {
  const out = new THREE.BufferGeometry();
  for (const [k, v] of Object.entries(src.attributes)) out.setAttribute(k, v);
  out.morphAttributes = src.morphAttributes;
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.boundingBox = src.boundingBox; out.boundingSphere = src.boundingSphere;
  if (!out.boundingSphere) out.computeBoundingSphere();
  out.name = (geo.name || '') + '_lod' + maxTris;
  out.userData.lodOf = geo;
  return out;
}

/**
 * Swap every mesh under `root` (e.g. a cloned gun) to simplified geometry so the whole object fits `maxTris`
 * (budget shared out in proportion to each mesh's triangle count).
 */
export function simplifyObject(root, maxTris, error = 0.01) {
  const meshes = [];
  let total = 0;
  root.traverse((o) => { if (o.isMesh && o.geometry?.attributes.position) { meshes.push(o); total += triCount(o.geometry); } });
  if (total <= maxTris) return root;
  for (const m of meshes) m.geometry = simplifiedGeometry(m.geometry, Math.max(12, Math.round(maxTris * triCount(m.geometry) / total)), error);
  return root;
}

export const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

/**
 * Shadow LOD: objects on this layer are drawn only into shadow maps, never by the main / scope / AO cameras.
 * three tests shadow casters against the *viewing* camera's layers, after the main render list is built, so
 * installShadowProxyLayer() enables the layer on that camera just for the duration of shadowMap.render.
 */
export const SHADOW_PROXY_LAYER = 3;
/** Static shadow casters (rendered once into the cached sun shadow, see render/ShadowCache.js). */
export const STATIC_SHADOW_LAYER = 6;

export function installShadowProxyLayer(renderer) {
  const sm = renderer.shadowMap;
  if (sm.__proxyLayer) return;
  sm.__proxyLayer = true;
  const orig = sm.render;
  sm.render = function (lights, scene, camera) {
    const had = camera.layers.isEnabled(SHADOW_PROXY_LAYER);
    camera.layers.enable(SHADOW_PROXY_LAYER);
    try { return orig.call(this, lights, scene, camera); } finally { if (!had) camera.layers.disable(SHADOW_PROXY_LAYER); }
  };
}

/**
 * Give `mesh` a simplified shadow caster (≤ maxTris) and stop the full mesh casting. Rigid meshes get the proxy
 * as a child (follows transforms + visibility); skinned meshes get a SkinnedMesh sibling bound to the same skeleton
 * (it follows the parent's visibility, not the mesh's own `visible` flag).
 * Returns the proxy (or null when the mesh is already cheap enough).
 */
export function addShadowProxy(mesh, maxTris, error = 0.02) {
  if (!mesh?.isMesh || !mesh.castShadow || mesh.userData.shadowProxy) return null;
  const geo = simplifiedGeometry(mesh.geometry, maxTris, error);
  if (geo === mesh.geometry) return null;
  let proxy;
  if (mesh.isSkinnedMesh) {
    proxy = new THREE.SkinnedMesh(geo, mesh.material);
    proxy.bindMode = mesh.bindMode;
    proxy.position.copy(mesh.position); proxy.quaternion.copy(mesh.quaternion); proxy.scale.copy(mesh.scale);
    mesh.parent.add(proxy);
    proxy.updateMatrixWorld(true);
    proxy.bind(mesh.skeleton, mesh.bindMatrix);
  } else {
    proxy = new THREE.Mesh(geo, mesh.material);
    mesh.add(proxy);
  }
  proxy.name = mesh.name + '_shadowProxy';
  proxy.layers.set(SHADOW_PROXY_LAYER);
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  proxy.frustumCulled = mesh.frustumCulled;
  if (mesh.boundingSphere && proxy.isSkinnedMesh) proxy.boundingSphere = mesh.boundingSphere.clone();
  for (const k of ['perfOwner']) if (mesh.userData[k]) proxy.userData[k] = mesh.userData[k];
  mesh.castShadow = false;
  mesh.userData.shadowProxy = proxy;
  return proxy;
}

const _proxyMat = new Map();
function proxyMaterial(side) {
  if (!_proxyMat.has(side)) { const m = new THREE.MeshBasicMaterial({ side, colorWrite: false }); m.name = 'shadowProxy'; _proxyMat.set(side, m); }
  return _proxyMat.get(side);
}
const _mergedCache = new WeakMap();
const matNear = (a, b) => a.elements.every((v, i) => Math.abs(v - b.elements[i]) < 1e-5);

// The simplifier changes only the index. Pack each referenced vertex once while merging,
// without duplicating every part's joint data or rewriting the shared source attributes.
function mergeShadowParts(root, parts, skinned, maxTris, error) {
  const total = parts.reduce((s, m) => s + triCount(m.geometry), 0);
  const inv = skinned ? null : new THREE.Matrix4().copy(root.matrixWorld).invert();
  const pieces = parts.map(m =>
    simplifiedGeometry(m.geometry, Math.max(12, Math.round(maxTris * triCount(m.geometry) / total)), error));
  if (skinned && pieces.some(({ attributes: a }) => a.skinIndex?.itemSize !== 4 || a.skinWeight?.itemSize !== 4
    || a.skinIndex.count !== a.position.count || a.skinWeight.count !== a.position.count)) return null;
  return mergeParts(parts, pieces, inv, skinned ? ['skinIndex', 'skinWeight'] : []);
}

// Both visible and shadow-only batches keep the original bounds, but the GPU
// only needs attributes for vertices that survive the simplified indices.
function mergeParts(parts, pieces, inv, keys, caster) {
  const n = pieces.reduce((sum, g) => sum + g.attributes.position.count, 0);
  const map = new Uint32Array(n);
  const Index = n < 65536 ? Uint16Array : Uint32Array;
  const index = new Index(pieces.reduce((sum, g) => sum + (g.index || g.attributes.position).count, 0));
  const sourceIndex = caster && new Index(index.length);
  const positions = new Float32Array(3 * n);
  const point = new THREE.Vector3(), transform = new THREE.Matrix4();
  let vertex = 0, at = 0, count = 0;
  for (let j = 0; j < pieces.length; j++) {
    const s = pieces[j], p = s.attributes.position;
    if (inv) transform.multiplyMatrices(inv, parts[j].matrixWorld);
    for (let i = 0; i < p.count; i++) {
      // Preserve the previous Float32 conversion before the root-space transform.
      point.set(Math.fround(p.getComponent(i, 0)), Math.fround(p.getComponent(i, 1)), Math.fround(p.getComponent(i, 2)));
      if (inv) point.applyMatrix4(transform);
      point.toArray(positions, 3 * (vertex + i));
    }
    // One-based offsets let zero mark an unreferenced vertex. Keep triangle order.
    const src = s.index?.array;
    for (let i = 0, len = src?.length ?? p.count; i < len; i++) {
      const from = vertex + (src ? src[i] : i);
      if (caster) sourceIndex[at] = from;
      if (!map[from]) map[from] = ++count;
      index[at++] = map[from] - 1;
    }
    vertex += p.count;
  }

  // The second simplification must see the same positions, index and extents
  // as before packing. Its temporary geometry owns no shading attributes.
  if (caster) caster.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    .setIndex(new THREE.BufferAttribute(sourceIndex, 1));

  // Retain the original bounds even where the simplifier removed an extremal vertex.
  const geo = new THREE.BufferGeometry();
  geo.boundingBox = new THREE.Box3().setFromArray(positions);
  const center = geo.boundingBox.getCenter(new THREE.Vector3());
  const packed = new Float32Array(3 * count);
  let radiusSq = 0;
  for (let i = 0; i < n; i++) {
    point.fromArray(positions, 3 * i);
    radiusSq = Math.max(radiusSq, center.distanceToSquared(point));
    if (map[i]) point.toArray(packed, 3 * (map[i] - 1));
  }
  geo.boundingSphere = new THREE.Sphere(center, Math.sqrt(radiusSq));
  geo.setAttribute('position', new THREE.BufferAttribute(packed, 3));

  for (const key of keys) {
    const normal = key === 'normal' ? new THREE.Matrix3() : null;
    const direction = normal || key === 'tangent';
    const size = pieces[0].attributes[key].itemSize;
    const arr = new Float32Array(size * count);
    let offset = 0;
    for (let j = 0; j < pieces.length; j++) {
      const a = pieces[j].attributes[key];
      if (direction) {
        transform.multiplyMatrices(inv, parts[j].matrixWorld);
        normal?.getNormalMatrix(transform);
      }
      for (let i = 0; i < a.count; i++) {
        const out = (map[offset + i] - 1) * size;
        if (out < 0) continue;
        for (let c = 0; c < size; c++) arr[out + c] = a.getComponent(i, c);
        if (direction) {
          point.fromArray(arr, out);
          if (normal) point.applyNormalMatrix(normal);
          else point.transformDirection(transform);
          point.toArray(arr, out);
        }
      }
      offset += a.count;
    }
    geo.setAttribute(key, new THREE.BufferAttribute(arr, size));
  }
  return geo.setIndex(new THREE.BufferAttribute(index, 1));
}

/**
 * One merged, simplified shadow caster for a whole object (e.g. a bot = ~11 skinned parts, or a 10-part gun):
 * N shadow draw calls -> 1. Rigid meshes are merged in `root` space; skinned meshes that share a skeleton,
 * parent, local transform and bind matrix are merged into one SkinnedMesh bound to that skeleton. Meshes that
 * can't be merged keep casting themselves. Geometry is cached per source (clones share it).
 * Visibility: the proxy follows `root` and its ancestors, not per-part `visible` flags.
 */
export function addMergedShadowProxy(root, maxTris, error = 0.02) {
  if (root.userData.mergedShadowProxy) return root.userData.mergedShadowProxy;
  root.updateMatrixWorld(true);
  const rigid = [], skinned = [];
  root.traverse((o) => {
    if (!o.isMesh || !o.castShadow || !o.visible || o.layers.mask !== 1 || !o.geometry?.attributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.alphaTest > 0 || m.alphaMap || m.transparent || m.displacementMap)) return;
    if (Object.keys(o.geometry.morphAttributes).length) return;
    (o.isSkinnedMesh ? skinned : o.isInstancedMesh || o.isBatchedMesh ? [] : rigid).push(o);
  });
  let sk = null;
  if (skinned.length) {
    const b = skinned[0];
    // SkeletonUtils.clone gives every part its own Skeleton object over the same bones: compare bones + inverses.
    const sameSkel = (s) => s === b.skeleton || (s.bones.length === b.skeleton.bones.length
      && s.bones.every((x, i) => x === b.skeleton.bones[i]) && s.boneInverses.every((x, i) => matNear(x, b.skeleton.boneInverses[i])));
    sk = skinned.filter((m) => sameSkel(m.skeleton) && m.parent === b.parent && matNear(m.matrix, b.matrix) && matNear(m.bindMatrix, b.bindMatrix));
    if (sk.length < 2) sk = null;
  }
  const parts = sk || (rigid.length >= 2 ? rigid : null);
  if (!parts) return null;
  let per = _mergedCache.get(parts[0].geometry);
  if (!per) _mergedCache.set(parts[0].geometry, (per = new Map()));
  const key = maxTris + '|' + error + '|' + parts.map((m) => m.geometry.uuid).join(',');
  let geo = per.get(key);
  if (!geo) {
    geo = mergeShadowParts(root, parts, !!sk, maxTris, error);
    if (!geo) return null;
    // Texture coordinates and shading normals often split a corner into
    // several vertices. Only position and skinning reach the depth pass.
    compactVertices(geo);
    geo.name = 'mergedShadowProxy';
    per.set(key, geo);
  }
  const doubleSided = parts.some((m) => (Array.isArray(m.material) ? m.material : [m.material]).some((x) => x.side === THREE.DoubleSide));
  const mat = proxyMaterial(doubleSided ? THREE.DoubleSide : THREE.FrontSide);
  let proxy;
  if (sk) {
    const b = sk[0];
    proxy = new THREE.SkinnedMesh(geo, mat);
    proxy.bindMode = b.bindMode;
    proxy.position.copy(b.position); proxy.quaternion.copy(b.quaternion); proxy.scale.copy(b.scale);
    b.parent.add(proxy);
    proxy.updateMatrixWorld(true);
    proxy.bind(b.skeleton, b.bindMatrix);
    if (b.boundingSphere) proxy.boundingSphere = b.boundingSphere.clone();
    proxy.frustumCulled = b.frustumCulled;
  } else {
    proxy = new THREE.Mesh(geo, mat);
    root.add(proxy);
  }
  proxy.name = 'shadowProxy';
  proxy.layers.set(SHADOW_PROXY_LAYER);
  proxy.castShadow = true;
  proxy.receiveShadow = false;
  if (root.userData.perfOwner) proxy.userData.perfOwner = root.userData.perfOwner;
  for (const m of parts) m.castShadow = false;
  // Tiny rigid bits riding on a skinned body (eyes, buttons) add a shadow draw each but no visible shadow.
  if (sk) for (const m of rigid) { const r = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere); if (r.radius * m.matrixWorld.getMaxScaleOnAxis() < 0.12) m.castShadow = false; }
  root.userData.mergedShadowProxy = proxy;
  return proxy;
}

const _tplCache = new WeakMap();

// A one-material prop used to bypass shadow simplification. Attach its
// depth geometry in the same local space and follow the original mesh's
// visibility (including an occlusion change or a dropped weapon).
function singlePropShadow(root, budget) {
  let mesh, count = 0;
  root.traverse(o => {
    if (o.isMesh && o.castShadow && o.visible && o.layers.mask === 1) { mesh = o; count++; }
  });
  if (count !== 1 || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.isBatchedMesh ||
      mesh.customDepthMaterial || mesh.customDistanceMaterial) return;
  const { geometry: g, material: m } = mesh;
  if (!g.attributes.position || triCount(g) <= budget || g.groups.length ||
      g.drawRange.start || g.drawRange.count < triCount(g) * 3 || Object.keys(g.morphAttributes).length ||
      Array.isArray(m) || m.isShaderMaterial || m.alphaTest || m.alphaMap || m.transparent ||
      m.displacementMap || m.alphaHash || m.shadowSide != null || m.wireframe) return;
  const positionOnly = mergeParts([mesh], [g], null, []);
  compactVertices(positionOnly);
  const proxy = new THREE.Mesh(positionOnly, proxyMaterial(m.side));
  proxy.name = 'shadowProxy';
  proxy.layers.set(SHADOW_PROXY_LAYER);
  proxy.castShadow = true;
  mesh.castShadow = false;
  mesh.add(proxy);
  return proxy;
}

/**
 * Cached third-person LOD template of a rigid model (e.g. a gun): simplified to ≤ maxTris, nodes matching `drop`
 * removed, and all rigid meshes merged per material (+ attribute layout) into root-space meshes, so a 10-part gun
 * becomes 2-4 draw calls. Non-mesh nodes (sockets such as MuzzleSocket) are kept. With a shadow budget,
 * prepare the caster once from the uncompressed positions before caching the compact visible batches.
 */
export function rigidLodTemplate(src, maxTris, error = 0.01, drop = null, shadowTris = 0) {
  let per = _tplCache.get(src);
  if (!per) _tplCache.set(src, (per = new Map()));
  const key = maxTris + '|' + error + '|' + (drop || '') + '|' + shadowTris;
  if (per.has(key)) return per.get(key);
  const root = src.clone(true);
  if (drop) { const rm = []; root.traverse((o) => { if (o !== root && drop.test(o.name)) rm.push(o); }); for (const o of rm) o.parent?.remove(o); }
  simplifyObject(root, maxTris, error);
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.visible || Array.isArray(o.material)) return;
    const g = o.geometry;
    if (Object.keys(g.morphAttributes).length) return;
    const sig = o.material.uuid + '|' + Object.keys(g.attributes).sort().map((k) => k + g.attributes[k].itemSize).join(',') + '|' + o.castShadow + o.receiveShadow + o.renderOrder;
    (groups.get(sig) || groups.set(sig, []).get(sig)).push(o);
  });
  const batches = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const pieces = list.map(m => m.geometry);
    const keys = Object.keys(pieces[0].attributes).filter(key => key !== 'position');
    const caster = shadowTris ? new THREE.BufferGeometry() : null;
    const merged = mergeParts(list, pieces, inv, keys, caster);
    const b = list[0];
    const mesh = new THREE.Mesh(caster || merged, b.material);
    if (caster) batches.push([mesh, merged]);
    mesh.name = 'lodMerged_' + (b.material.name || '');
    mesh.castShadow = b.castShadow; mesh.receiveShadow = b.receiveShadow; mesh.renderOrder = b.renderOrder;
    mesh.frustumCulled = true;
    for (const m of list) {
      // Keep the node (it may hold sockets/children) but drop its draw.
      const stub = new THREE.Object3D();
      stub.name = m.name; stub.position.copy(m.position); stub.quaternion.copy(m.quaternion); stub.scale.copy(m.scale);
      for (const c of [...m.children]) stub.add(c);
      m.parent.add(stub); m.parent.remove(m);
    }
    root.add(mesh);
  }
  if (shadowTris) {
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = !o.isSkinnedMesh; } });
    const proxy = addMergedShadowProxy(root, shadowTris) || singlePropShadow(root, shadowTris);
    // Mesh.clone() otherwise creates a throwaway geometry and material per actor,
    // consuming extra random UUIDs during seeded roster assembly.
    if (proxy) proxy.clone = function (recursive) {
      return new this.constructor(this.geometry, this.material).copy(this, recursive);
    };
    // Never serialize a proxy Object3D into userData during clone().
    delete root.userData.mergedShadowProxy;
    for (const [mesh, merged] of batches) mesh.geometry = merged;
  }
  per.set(key, root);
  return root;
}

/**
 * Distance LOD by geometry swap (works for SkinnedMesh: only the index buffer differs, skinning is shared).
 * update(k) takes the camera-relative size metric k = distance * tan(fov/2) (zoom-aware: a 3.5x scope keeps
 * full detail 3.5x further). Switches to the low mesh above `far`, back to full below `near` (hysteresis).
 */
export class DistanceLod {
  constructor(root, ratio = 0.3, error = 0.01, near = 20, far = 24) {
    this.parts = [];
    this.low = false;
    this.near = near; this.far = far;
    root.traverse((o) => {
      if (!o.isMesh || o.layers.mask !== 1 || !o.geometry?.attributes.position) return;
      const t = triCount(o.geometry);
      if (t < 600) return;
      const lo = simplifiedGeometry(o.geometry, Math.round(t * ratio), error);
      if (lo !== o.geometry) this.parts.push([o, o.geometry, lo]);
    });
  }

  set(low) {
    if (low === this.low) return;
    this.low = low;
    for (const [o, hi, lo] of this.parts) o.geometry = low ? lo : hi;
  }

  update(k) { this.set(this.low ? k > this.near : k > this.far); }

  /**
   * Drive the LOD at render time from `camera` (independent of AI/animation update rates or frozen actors):
   * the first visible part's onBeforeRender measures `anchor`'s distance. A swap applies from the next draw.
   */
  bindCamera(camera, anchor) {
    const p = new THREE.Vector3();
    const fn = (r, s, cam) => {
      if (cam !== camera) return;
      p.setFromMatrixPosition(anchor.matrixWorld);
      this.update(p.distanceTo(cam.position) * Math.tan(cam.fov * Math.PI / 360));
    };
    for (const [o] of this.parts) { const prev = o.onBeforeRender; o.onBeforeRender = prev && prev !== THREE.Object3D.prototype.onBeforeRender ? (...a) => { prev.apply(o, a); fn(...a); } : fn; }
    return this;
  }
}

// Debug handle for QA scripts (docs/PERF.md).
if (typeof window !== 'undefined') window.__lod = { simplifiedGeometry, triCount, lodErrors, lodStats, cacheSize: () => _idb.map.size, get ready() { return _ready; } };

const _shadowMats = new Map();
function shadowOnlyMaterial(side, shadowSide) {
  const k = side + '|' + shadowSide;
  if (!_shadowMats.has(k)) {
    const m = new THREE.MeshBasicMaterial({ side, colorWrite: false });
    m.shadowSide = shadowSide;
    m.name = 'shadowCaster';
    _shadowMats.set(k, m);
  }
  return _shadowMats.get(k);
}
const posOnly = (src, matrix) => {
  const p = src.attributes.position, g = new THREE.BufferGeometry();
  const arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { arr[i * 3] = p.getX(i); arr[i * 3 + 1] = p.getY(i); arr[i * 3 + 2] = p.getZ(i); }
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  g.setIndex(new THREE.BufferAttribute(src.index ? new Uint32Array(src.index.array) : Uint32Array.from({ length: p.count }, (_, i) => i), 1));
  if (matrix) g.applyMatrix4(matrix);
  return g;
};

/**
 * Static shadow consolidation (perf, docs/PERF.md). The sun's shadow pass used to issue one draw per level material
 * batch (~33) and one per prop part (~35). Here every static caster is folded into a few shadow-only casters on
 * STATIC_SHADOW_LAYER, so the bake is a handful of draws:
 *  - meshes named /^lvl_/ (Level's static per-material batches) → one merged position-only Mesh per shadow side
 *  - prop BatchedMeshes (userData.shadowGeo = shadow LOD) → one multi-geometry BatchedMesh per shadow side,
 *    still culled per instance against the shadow camera.
 * Fences and grates keep their original UVs and cutout material in the static pass.
 */
export function staticShadowGroups(root) {
  root.updateMatrixWorld(true);
  const sideKey = (m) => m.side + '|' + (m.shadowSide ?? 'null');
  const meshes = new Map(), batches = new Map(), cutouts = [];
  root.traverse((o) => {
    if (!o.castShadow || !o.visible || o.layers.mask !== 1 || !o.geometry?.attributes.position) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (o.userData.chunk && /^lvl_/.test(o.name) && !o.matrixAutoUpdate && !o.customDepthMaterial
      && !o.isBatchedMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.material.alphaTest > 0
      && !o.material.transparent && !o.material.displacementMap) {
      cutouts.push(o);
      return;
    }
    if (mats.some((m) => !m || m.alphaTest > 0 || m.alphaMap || m.transparent || m.displacementMap)) return;
    const key = sideKey(mats[0]);
    if (mats.some((m) => sideKey(m) !== key)) return;
    if (o.isBatchedMesh) { if (o.userData.shadowGeo) (batches.get(key) || batches.set(key, []).get(key)).push(o); return; }
    if (o.isInstancedMesh || o.isSkinnedMesh || !/^lvl_/.test(o.name)) return;
    (meshes.get(key) || meshes.set(key, []).get(key)).push(o);
  });
  return {meshes, batches, cutouts, inv:new THREE.Matrix4().copy(root.matrixWorld).invert()};
}

// Never retain the full mesh through simplifiedGeometry's shared positions
// or userData.lodOf. Pack only referenced vertices, then weld coincident
// seams. Both steps preserve the triangle order and exact position bits.
function packSolid(source) {
  const index = new Uint32Array(source.index.array);
  const src = source.attributes.position;
  const remap = new Uint32Array(src.count);
  let count = 0;
  for (let i = 0; i < index.length; i++) {
    const old = index[i];
    if (!remap[old]) remap[old] = ++count;
    index[i] = remap[old] - 1;
  }
  const xyz = new Float32Array(3*count);
  for (let i = 0; i < remap.length; i++) {
    if (!remap[i]) continue;
    const to = (remap[i]-1)*3;
    for (let j=0; j<3; j++) xyz[to+j] = src.array[3*i+j];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  compactVertices(g);
  if (g.attributes.position.count < 65536) g.setIndex(new THREE.BufferAttribute(new Uint16Array(index), 1));
  g.boundingSphere = source.boundingSphere;
  g.name = source.name;
  return g;
}

export function solidShadowGeometry(list, inv) {
  const merged = mergeGeometries(list.map(m =>
    posOnly(m.geometry, new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))), false);
  if (!merged) return null;
  merged.computeBoundingSphere();
  // Keep the original 3 cm absolute tolerance. Only the storage after
  // simplification changes, including for hard edges and negative scales.
  const ext = merged.boundingSphere.radius * 2;
  const simp = simplifiedGeometry(merged, Math.round(triCount(merged)*.25), Math.min(.01,.03/Math.max(1,ext)));
  return packSolid(simp);
}

export function consolidateStaticShadows(root, groups = staticShadowGroups(root), ready) {
  const {meshes, batches, cutouts, inv} = groups;
  const out = [];
  for (const o of cutouts) {
    // The visible mesh changes its draw range per camera. Keep a complete immutable
    // copy for the sun, otherwise an off-screen fence could disappear from the bake.
    const caster = new THREE.Mesh(o.geometry.clone(), o.material);
    caster.name = 'cutoutShadowCaster';
    caster.matrixAutoUpdate = false;
    caster.matrix.copy(o.matrix);
    caster.layers.set(STATIC_SHADOW_LAYER);
    caster.castShadow = true;
    o.parent.add(caster);
    o.castShadow = false;
    out.push(caster);
  }
  for (const [key, list] of meshes) {
    const simp = ready?.get(key) ?? solidShadowGeometry(list, inv);
    if (!simp) continue;
    // A wall's sun-facing side must occlude right down to the floor.
    // Back-face depth alone lets the filter see sky below its inner edge.
    const m0 = list[0].material;
    const mat = shadowOnlyMaterial(m0.side, m0.shadowSide ?? THREE.DoubleSide);
    const caster = new THREE.Mesh(simp, mat);
    caster.name = 'staticShadowCaster';
    caster.layers.set(STATIC_SHADOW_LAYER);
    caster.castShadow = true; caster.receiveShadow = false;
    caster.matrixAutoUpdate = false;
    root.add(caster);
    for (const m of list) m.castShadow = false;
    out.push(caster);
  }
  for (const [key, list] of batches) {
    const geos = list.map((bm) => posOnly(bm.userData.shadowGeo));
    let inst = 0, vtx = 0, idx = 0;
    for (let i = 0; i < list.length; i++) { inst += list[i].instanceCount; vtx += geos[i].attributes.position.count; idx += geos[i].index.count; }
    const m0 = list[0].material;
    const caster = new THREE.BatchedMesh(inst, vtx, idx, shadowOnlyMaterial(m0.side, m0.shadowSide ?? null));
    const m4 = new THREE.Matrix4();
    list.forEach((bm, i) => {
      const gid = caster.addGeometry(geos[i]);
      for (let k = 0; k < bm.instanceCount; k++) { const id = caster.addInstance(gid); caster.setMatrixAt(id, bm.getMatrixAt(k, m4)); }
      bm.castShadow = false;
    });
    caster.name = 'propShadowCaster';
    caster.layers.set(STATIC_SHADOW_LAYER);
    caster.castShadow = true; caster.receiveShadow = false;
    // BatchedMesh matrices are in its local space; place it like the source batches (same parent transform).
    caster.matrix.copy(list[0].matrix); caster.matrix.decompose(caster.position, caster.quaternion, caster.scale);
    list[0].parent.add(caster);
    out.push(caster);
  }
  return out;
}
