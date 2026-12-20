import * as THREE from 'three';
import { yieldTask } from '../core/TaskBudget.js';
import { bootCompile } from './BootCompile.js';
import { probeAtlas, probeCells, probeLayout, publishAtlas } from './SceneProbes.js';

/**
 * Persistent scene probes (IndexedDB). Capturing Tideway's eight probes
 * draws the lit level 96 times; a warm load reads the last capture back
 * instead. Each atlas cell (one probe's prefiltered cube, 768×1024 or 384×512) is
 * stored RGBE-encoded (8-bit mantissas sharing an exponent, 3 or 0.75 MiB per cell),
 * so a restore is one texture upload and one decode pass per cell.
 *
 * Records: `<map>/meta` = { desc, id, cells } and `<map>/<i>` = { id, data }
 * (a Blob: no structured clone of the bytes on the main thread). Cells are
 * written before the meta and carry its id, so a save cut short is never
 * read as a capture. `desc` names everything that changes the capture: the
 * build, the map and its geometry hash, the probe layout, the world's lights,
 * the lighting conditions and shading features. A mismatch captures again and overwrites the record;
 * a save also drops other maps' records from other builds. Saves happen only
 * from the menu, one cell per idle callback (Game.saveMenuCache), like the
 * LOD cache (Lod.js). Every record is optional: an evicted one only costs a
 * capture.
 */
const DB = 'ironline-probes', STORE = 'cells', VERSION = 1, FORMAT = 'rgbe8-v1';
// Fixed per production build (vite.config.js). Development and Node tests
// have no stamp: they always capture, so an edited level never reads a stale record.
const BUILD = typeof __BUILD_STAMP__ === 'string' && !import.meta.env?.DEV ? __BUILD_STAMP__ : null;

const state = { db: null, record: null, pending: null, saving: false, stats: {} };
const idbReq = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/** Everything that changes a capture, as one string. Null when caching is off. */
export function probeCacheKey(game) {
  const L = probeLayout();
  if (!L || !BUILD) return null;
  const f = game.renderer?.features ?? {}, sm = game.renderer?.renderer?.shadowMap;
  const scene = game.renderer?.scene, sun = game.level?.sun, q = v => Math.round(v * 1000) / 1000;
  return JSON.stringify({
    format: FORMAT, build: BUILD, map: game.mapId, level: game.pvs?.levelHash ?? null,
    layout: [L.size, L.w, L.h, L.cols, L.rows],
    probes: L.defs.map(d => [d.pos, d.min, d.max, d.gain ?? 1, d.mirror ?? -1, !!d.interior, d.bakeLum ?? 0, d.norm ?? 0]),
    lights: game.lightPool?.slots?.length ?? 0,
    shading: [f.unify, f.fog, f.shadow, f.pcfLite, !!sm?.enabled, sm?.type],
    software: !!game.renderer?.gpuInfo?.software,
    // The lighting the capture saw: conditions, sky fill and sun. Not the
    // fog, which follows the camera's exposure frame by frame (Level.js).
    conditions: [game.level?.conditions?.time ?? null, game.level?.conditions?.weather ?? null,
      q(scene?.environmentIntensity ?? 1), sun ? [sun.color.getHexString(), q(sun.intensity), ...sun.position.toArray().map(q)] : null],
  });
}

/**
 * Open the cache and read this map's record (call early: it overlaps asset
 * loading). Never throws. Gives up after `budget` ms so a stalled database
 * cannot hold up the loader; the capture then runs as usual.
 */
export async function probeCacheLoad(mapId, budget = 3000) {
  if (!BUILD || typeof indexedDB === 'undefined') return;
  const t0 = performance.now();
  let opening, db, timer;
  try {
    const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('probe cache timeout')), budget); });
    const open = indexedDB.open(DB, VERSION);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    opening = idbReq(open);
    db = await Promise.race([opening, deadline]);
    db.onversionchange = () => { if (state.db === db) state.db = null; db.close(); };
    state.db = db;
    const meta = await Promise.race([idbReq(db.transaction(STORE).objectStore(STORE).get(mapId + '/meta')), deadline]);
    // Skip a 25 MB read for another build: the capture overwrites it.
    if (!meta || JSON.parse(meta.desc).build !== BUILD) return;
    const store = db.transaction(STORE).objectStore(STORE);
    const cells = await Promise.race([Promise.all(Array.from({ length: meta.cells }, (_, i) => idbReq(store.get(mapId + '/' + i)))), deadline]);
    if (!cells.every(c => c?.id === meta.id && (c.data instanceof Blob || c.data instanceof Uint8Array))) return;
    const bytes = cells.map(c => c.data instanceof Blob ? c.data.arrayBuffer().then(b => new Uint8Array(b)) : c.data);
    state.record = { desc: meta.desc, cells: await Promise.race([Promise.all(bytes), deadline]) };
  } catch {
    // IDBOpenDBRequest can't be cancelled. Release even a late connection.
    if (!db) opening?.then(connection => connection.close?.(), () => {});
  } finally {
    clearTimeout(timer);
    state.stats.loadMs = Math.round(performance.now() - t0);
  }
}

function quadScene(material) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  return { scene, quad, camera: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) };
}

// Shared exponent, rounded mantissas: at most 0.4% of the brightest channel.
const ENCODE = `uniform highp sampler2D src; uniform vec2 offset; layout(location = 0) out highp vec4 rgbe;
void main() {
  vec3 c = max(texelFetch(src, ivec2(gl_FragCoord.xy + offset), 0).rgb, vec3(0.0));
  float m = max(c.r, max(c.g, c.b));
  if (!(m > 1e-30) || m > 65504.0) { rgbe = vec4(0.0); return; }
  float e = floor(log2(m)) + 1.0;
  if (m * exp2(-e) >= 1.0) e += 1.0;
  if (m * exp2(-e) < 0.5) e -= 1.0;
  vec3 k = min(floor(c * exp2(8.0 - e) + 0.5), vec3(255.0));
  rgbe = vec4(k, e + 128.0) / 255.0;
}`;
const DECODE = `uniform highp sampler2D src; uniform vec2 offset; layout(location = 0) out highp vec4 rgb;
void main() {
  vec4 b = floor(texelFetch(src, ivec2(gl_FragCoord.xy - offset), 0) * 255.0 + 0.5);
  rgb = b.a > 0.0 ? vec4(b.rgb * exp2(b.a - 136.0), 1.0) : vec4(0.0);
}`;
const passMaterial = (fragmentShader) => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3,
  uniforms: { src: { value: null }, offset: { value: new THREE.Vector2() } },
  vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader, depthTest: false, depthWrite: false,
});

function withTarget(r, fn) {
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  const autoClear = r.autoClear;
  r.autoClear = false;
  try { return fn(); } finally {
    r.autoClear = autoClear;
    r.setRenderTarget(target, face, mip);
  }
}

/**
 * Restore the stored capture if it matches this load. Returns true when the
 * atlas now holds it (and the capture can be skipped), false otherwise.
 */
export async function restoreProbes(game) {
  const record = state.record, desc = probeCacheKey(game), cells = probeCells();
  state.record = null;
  if (!record || !desc || record.desc !== desc || record.cells.length !== cells.length) return false;
  const t0 = performance.now(), r = game.renderer.renderer, atlas = probeAtlas();
  const pass = quadScene(passMaterial(DECODE));
  const epoch = r.info;
  const current = () => r.info === epoch && !game.recovery?.blocked && !r.getContext().isContextLost();
  try {
    for (let i = 0; i < cells.length; i++) {
      // Restore the caller's render target before handing back the thread.
      // Drop each temporary 3 MiB source as soon as the decode is queued.
      if (i) await yieldTask();
      if (!current()) return false;
      const [x, y, w, h] = cells[i];
      if (record.cells[i].length !== w * h * 4) throw new Error('probe cell size');
      const tex = new THREE.DataTexture(record.cells[i], w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
      tex.colorSpace = THREE.NoColorSpace;
      tex.needsUpdate = true;
      try {
        withTarget(r, () => {
          pass.quad.material.uniforms.src.value = tex;
          pass.quad.material.uniforms.offset.value.set(x, y);
          atlas.viewport.set(x, y, w, h);
          atlas.scissor.copy(atlas.viewport); atlas.scissorTest = true;
          r.setRenderTarget(atlas);
          r.render(pass.scene, pass.camera);
        });
      } finally {
        tex.dispose();
        record.cells[i] = null;
      }
    }
    if (!current()) return false;
  } catch (e) {
    console.warn('Probe cache restore failed', e);
    return false;
  } finally {
    atlas.scissorTest = false; atlas.viewport.set(0, 0, atlas.width, atlas.height);
    pass.quad.geometry.dispose(); pass.quad.material.dispose();
  }
  publishAtlas(atlas.texture, game.renderer.scene);
  state.stats.restoreMs = Math.round(performance.now() - t0);
  state.stats.restored = true;
  return true;
}

// Read the atlas back without a stall: each cell is encoded and copied into
// its own pixel pack buffer (one cell per call, as a software rasterizer can
// take a while per cell), then one fence covers them all. The copies out
// happen once the fence has signalled.
function startRead(game) {
  const r = game.renderer.renderer, gl = r.getContext(), tex = game.level?.lighting?.probes?.uProbeAtlas?.value;
  const cells = probeCells();
  if (!tex?.userData?.probeAtlas || !cells.length || !gl.fenceSync) return null;
  const [, , w, h] = cells[0];
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  const pass = quadScene(passMaterial(ENCODE));
  pass.quad.material.uniforms.src.value = tex;
  const e = { gl, r, epoch: r.info, cells, rt, pass, buffers: [], sync: null, bytes: w * h * 4, ready: null };
  // Link the encoder off the main thread first, where the driver can: a
  // blocking link in the menu would be the one long frame of the save.
  bootCompile(r, () => withTarget(r, () => { r.setRenderTarget(rt); r.compile(pass.scene, pass.camera); }))
    .then(ok => { e.ready = ok; }, () => { e.ready = false; });
  return e;
}

function freePass(e) {
  if (!e.pass) return;
  e.rt.dispose(); e.pass.quad.geometry.dispose(); e.pass.quad.material.dispose();
  e.pass = null;
}

/** Encode the next cell. True once every cell is queued behind the fence. */
function encodeCell(e) {
  const { gl, r } = e, [x, y, w, h] = e.cells[e.buffers.length];
  const pbo = gl.createBuffer();
  e.buffers.push(pbo);
  withTarget(r, () => {
    e.pass.quad.material.uniforms.offset.value.set(x, y);
    r.setRenderTarget(e.rt);
    r.render(e.pass.scene, e.pass.camera);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  });
  if (e.buffers.length < e.cells.length) return false;
  freePass(e);
  e.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  return true;
}

const signalled = e => !!e.sync && e.gl.clientWaitSync(e.sync, 0, 0) !== e.gl.TIMEOUT_EXPIRED;

function takeCell(e, i) {
  const { gl } = e, data = new Uint8Array(e.bytes);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, e.buffers[i]);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.deleteBuffer(e.buffers[i]);
  e.buffers[i] = null;
  return data;
}

function releaseCells(e) {
  if (!e) return;
  freePass(e);
  if (e.gl.isContextLost?.()) return;
  for (const b of e.buffers) if (b) e.gl.deleteBuffer(b);
  if (e.sync) e.gl.deleteSync(e.sync);
}

/** QA and diagnostics: the encoded cells of the current atlas. */
export async function readProbes(game) {
  const t0 = performance.now(), e = startRead(game);
  if (!e) return null;
  try {
    while (e.ready === null) await new Promise(resolve => setTimeout(resolve, 4));
    if (!e.ready) return null;
    while (!encodeCell(e));
    while (!signalled(e)) await new Promise(resolve => setTimeout(resolve, 4));
    const cells = e.buffers.map((_, i) => takeCell(e, i));
    state.stats.readMs = Math.round(performance.now() - t0);
    state.stats.bytes = cells.reduce((n, d) => n + d.byteLength, 0);
    return cells;
  } finally { releaseCells(e); }
}

/** After a fresh capture: store it from the menu's idle time (probeCacheSave). */
export function queueProbeSave(game) {
  const desc = probeCacheKey(game);
  if (!desc || !state.db) return;
  releaseCells(state.pending?.read);
  state.pending = { game, map: game.mapId, desc, id: Math.random().toString(36).slice(2), read: null, next: 0 };
  game.saveMenuCache?.();
}

/**
 * Store the queued capture while `allowed()` holds (Game.saveMenuCache: the
 * lobby or results screen only), one step per idle callback: encode and
 * queue the read of one cell at a time, then copy out and write one cell at
 * a time, then the meta.
 * Play drops an unfinished readback; the next menu visit starts it again.
 */
export function probeCacheSave(allowed = () => true) {
  const p = state.pending;
  if (!p || !state.db || state.saving || !allowed()) return;
  state.saving = true;
  const again = (delay) => { state.saving = false; setTimeout(() => probeCacheSave(allowed), delay); };
  const run = () => {
    if (state.pending !== p || !state.db) { state.saving = false; return; }
    const r = p.game.renderer.renderer;
    if (!allowed() || (p.read && p.read.epoch !== r.info)) {
      releaseCells(p.read);
      p.read = null; p.next = 0;
      state.saving = false;
      return;
    }
    const t0 = performance.now();
    if (!p.read) {
      p.read = startRead(p.game);
      if (!p.read) { state.pending = null; state.saving = false; return; }
    }
    if (p.read.ready === null) return again(16);
    if (!p.read.ready) { releaseCells(p.read); state.pending = null; state.saving = false; return; }
    if (!p.read.sync) {
      encodeCell(p.read);
      state.stats.encodeMs = Math.round((state.stats.encodeMs ?? 0) + performance.now() - t0);
      state.stats.encodeMaxMs = Math.round(Math.max(state.stats.encodeMaxMs ?? 0, performance.now() - t0));
      return again(16);
    }
    if (!signalled(p.read)) return again(16);
    let tx;
    try {
      const last = p.next === p.read.buffers.length;
      const value = last ? { desc: p.desc, id: p.id, cells: p.next } : { id: p.id, data: new Blob([takeCell(p.read, p.next)]) };
      tx = state.db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(value, p.map + '/' + (last ? 'meta' : p.next));
      state.stats.saveMs = Math.round((state.stats.saveMs ?? 0) + performance.now() - t0);
      state.stats.saveMaxMs = Math.round(Math.max(state.stats.saveMaxMs ?? 0, performance.now() - t0));
      state.stats.bytes = (state.stats.bytes ?? 0) + (value.data?.size ?? 0);
      tx.oncomplete = () => {
        state.saving = false;
        if (state.pending !== p) return;
        if (last) {
          releaseCells(p.read);
          state.pending = null;
          state.stats.saved = true;
          prune(p.map);
          return;
        }
        p.next++;
        probeCacheSave(allowed);
      };
      tx.onabort = () => { state.saving = false; }; // a full disk: retry at the next menu save
    } catch {
      try { tx?.abort(); } catch { /* already inactive */ }
      state.saving = false;
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 250 });
  else setTimeout(run, 16);
}

// Delete other maps' records from another build, and cells a cut-short
// save left without a meta. Runs right after a save, inside the menu gate.
function prune(map) {
  try {
    const store = state.db.transaction(STORE, 'readwrite').objectStore(STORE);
    store.getAllKeys().onsuccess = ({ target }) => {
      const maps = new Map();
      for (const key of target.result) {
        const [m, part] = String(key).split('/');
        if (m !== map) maps.set(m, maps.get(m) || part === 'meta');
      }
      const drop = m => store.delete(IDBKeyRange.bound(m + '/', m + '/\uffff'));
      for (const [m, hasMeta] of maps) {
        if (!hasMeta) { drop(m); continue; }
        store.get(m + '/meta').onsuccess = ({ target: { result } }) => {
          let build = null;
          try { build = JSON.parse(result.desc).build; } catch { /* unreadable: drop it */ }
          if (build !== BUILD) drop(m);
        };
      }
    };
  } catch { /* the next save tries again */ }
}

if (typeof window !== 'undefined') window.__probeCache = { state, probeCacheKey, probeCacheLoad, readProbes, restoreProbes };
