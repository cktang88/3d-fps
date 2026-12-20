import * as THREE from 'three';
import { emitterSteps } from './Emitters.js';
import { lampVolume } from './LampVolume.js';
import { runNow, runSliced, yieldTask } from '../core/TaskBudget.js';
import { bakeCacheGet, bakeCachePut, bakeKey } from '../render/BakeCache.js';

/**
 * Baked lamp light. Only a few physical lights are live at once (LightPool),
 * so at night distant lamps lit nothing. At load, every static emitter
 * (Emitters.js) is summed into an irradiance volume: for each cell, an L1
 * approximation E(n) ≈ A + c·(B·n) of the cosine-weighted irradiance, A per
 * channel (the 1/4 band) and B as a luminance vector (the 1/2 band), c the
 * cell's mean colour. Two half-float 3D textures, sampled trilinearly in the
 * unify pass (Materials.js). Lights are clipped to their side of the indoor
 * volumes; nothing else occludes them. Pool copies of baked point lights add
 * only their specular (LightPool `userData.baked`), so nothing is lit twice.
 *
 * The bake is a pure function of the emitters and the options, so a later
 * visit of the same build restores it (1.2 to 2 s of CPU on Tideway) from
 * the bake cache (render/BakeCache.js) when the record carries the live
 * input hash (lampBakeHash); otherwise the bake runs and the menu stores it.
 * No bake ships with the game: Tideway's raised lettering is traced from the
 * browser's own font rendering (TidewayStreet.js outlines), so its emitters,
 * and the bake, differ from one machine to the next.
 */
export const bakeUniforms = {
  uBakeA: { value: null },
  uBakeB: { value: null },
  uBakeScale: { value: new THREE.Vector3() },
  uBakeOffset: { value: new THREE.Vector3() },
  uBakeGain: { value: 1 },
};

let active = false;
let cpu = null; // luminance of the A band, for the exposure meter
/** True once a bake exists for this level: unify programs then carry the bake code. */
export const bakeActive = () => active;

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

// ---- persistence ------------------------------------------------------------
// A cache record: 'LBK2', u32 version, u32 nx, ny, nz, the 16-digit input
// hash in ASCII, then A and B as uploaded (RGBA half floats) and the float32
// luminance of A. Platform byte order: a record never leaves the machine.
const LAMP_FORMAT = 2, HEADER = 36;
const stored = { map: null, bake: null, stats: {} };

export function encodeLampBake({ hash, n, A, B, lumA }) {
  const N = n[0] * n[1] * n[2];
  const out = new Uint8Array(HEADER + N * 20);
  const dv = new DataView(out.buffer);
  out.set([76, 66, 75, 50]);
  dv.setUint32(4, LAMP_FORMAT, true);
  n.forEach((v, i) => dv.setUint32(8 + 4 * i, v, true));
  for (let i = 0; i < 16; i++) out[20 + i] = hash.charCodeAt(i);
  new Uint16Array(out.buffer, HEADER, N * 4).set(A);
  new Uint16Array(out.buffer, HEADER + N * 8, N * 4).set(B);
  new Float32Array(out.buffer, HEADER + N * 16, N).set(lumA);
  return out;
}

/** The inverse of encodeLampBake, or null for anything else. */
export function decodeLampBake(bytes) {
  if (!(bytes?.byteLength >= HEADER)) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== 0x324b424c || dv.getUint32(4, true) !== LAMP_FORMAT) return null;
  const n = [0, 1, 2].map(i => dv.getUint32(8 + 4 * i, true)), N = n[0] * n[1] * n[2];
  if (!(N > 0) || bytes.byteLength !== HEADER + N * 20) return null;
  const part = (from, to) => bytes.slice(from, to).buffer;
  return {
    hash: String.fromCharCode(...bytes.subarray(20, HEADER)), n,
    A: new Uint16Array(part(HEADER, HEADER + N * 8)),
    B: new Uint16Array(part(HEADER + N * 8, HEADER + N * 16)),
    lumA: new Float32Array(part(HEADER + N * 16, HEADER + N * 20)),
  };
}

/**
 * Offer a stored record (encodeLampBake) to the next bake of `mapId`, which
 * uses it if it holds the same input. False for an unreadable record.
 */
export function stageLampBake(mapId, bytes) {
  const bake = decodeLampBake(bytes);
  stored.map = mapId; stored.bake = bake;
  return !!bake;
}

/**
 * Read this map's cached bake while the assets load (Game.init); bakeLamps
 * then uses it if it matches the level it built. Never throws; gives up after
 * `budget` ms.
 */
export async function lampBakeLoad(mapId, { budget = 3000 } = {}) {
  const t0 = performance.now(), stats = stored.stats = { map: mapId };
  stored.map = mapId; stored.bake = null;
  try {
    const hit = await bakeCacheGet(bakeKey('lamps', mapId), { budget });
    if (hit && stageLampBake(mapId, new Uint8Array(await hit.blob.arrayBuffer())) && stored.bake.hash === hit.meta.hash) {
      stats.cacheHash = hit.meta.hash; stats.bytes = hit.blob.size;
    } else stored.bake = null;
  } catch { stored.bake = null; /* a miss: the bake runs */ } finally {
    stats.loadMs = Math.round(performance.now() - t0);
  }
}

function takeStored(map, hash, n) {
  const bake = stored.map === map ? stored.bake : null;
  stored.bake = null;
  stored.stats.liveHash = hash;
  const hit = bake && bake.hash === hash && bake.n.every((v, i) => v === n[i]) ? bake : null;
  stored.stats.used = hit ? 'cache' : null;
  return hit;
}

/** QA and diagnostics: how the last bake was obtained. */
export const lampBakeStats = () => ({ ...stored.stats });
/** Tools and tests: the bake's CPU copy ({ lumA, n, min, cell }), or null. */
export const lampBakeCpu = () => cpu;

/**
 * @param level built level (group, indoorVolumes, point lights)
 * @param opts.min, opts.max world bounds of the volume
 * @param opts.cell [x, y, z] cell size in metres
 * @param opts.eps irradiance below which a light's reach ends
 * @param opts.reach hard limit on any light's reach (m)
 */
export function bakeLamps(level, options) {
  const job = runNow(prepareBake(level, options));
  return job.ready ?? job.install(runNow(lampVolume(job.input)));
}

function createWorker() {
  return new Worker(new URL('./LampWorker.js', import.meta.url), {type:'module'});
}

async function computeVolume(input, factory) {
  const worker = factory();
  let timer;
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({data}) => resolve(data);
      worker.onerror = event => {
        event.preventDefault?.();
        reject(Error(event.message || 'Lamp worker failed'));
      };
      worker.onmessageerror = () => reject(Error('Lamp worker decode failed'));
      timer = setTimeout(() => reject(Error('Lamp worker timed out')), 30000);
      worker.postMessage(input);
    });
  } finally {
    clearTimeout(timer);
    worker.terminate();
  }
}

// The font outlines and emissive canvases depend on the browser. Extract
// their light here. Only send numeric emitter data, never a scene graph.
export async function bakeLampsForPlay(level, options, factory = createWorker) {
  const job = await runSliced(prepareBake(level, options));
  if (job.ready) return job.ready;
  await yieldTask();
  let volume;
  try {
    volume = await computeVolume(job.input, factory);
    stored.stats.worker = true;
  } catch (error) {
    stored.stats.worker = false;
    stored.stats.error = String(error);
    volume = await runSliced(lampVolume(job.input));
  }
  return job.install(volume);
}

function* prepareBake(level, { min, max, cell = [1, 0.5, 1], eps = 0.004, reach = 24, gain = 1, surfaceGain = 1, detailGain = 1 } = {}) {
  const t0 = performance.now();
  const { vpls, lamps } = yield* emitterSteps(level, { detailGain });
  level.lamps = lamps;
  const n = [0, 1, 2].map(i => Math.max(2, Math.ceil((max[i] - min[i]) / cell[i]) + 1));
  const cells = n[0] * n[1] * n[2];
  yield;
  markPointLights(vpls, lamps);
  yield;
  const {hash, sources} = bakeInput(level, { min, max, cell, eps, reach, surfaceGain, detailGain }, vpls, n);
  const map = level.mapId ?? level.game?.mapId;
  const publish = ({A, B, lumA, evals = 0}, restored = null) => {
    install(A, B, lumA, n, min, cell, gain);
    if (map && !restored) {
      // Only the menu may write a newly integrated volume.
      bakeCachePut(bakeKey('lamps', map), { product:'lamps', map, hash }, () => encodeLampBake({hash,n,A,B,lumA}));
    }
    return { ms:performance.now()-t0, vpls:vpls.length, lamps:lamps.length, cells, evals, hash, restored };
  };
  const kept = takeStored(map, hash, n);
  if (kept) return {ready:publish(kept,'cache')};
  yield;
  return {
    input:{n, min, cell, eps, reach, surfaceGain, vols:level.indoorVolumes, clearAir:level.clearAir ?? [], sources},
    install:publish,
  };
}

/** Every baked point light: flag it for LightPool, and size its highlight by the fitting round it. */
function markPointLights(vpls, lamps) {
  for (const v of vpls) {
    if (v.kind !== 'point' || !(lum(v.rgb[0], v.rgb[1], v.rgb[2]) > 0)) continue;
    v.light.userData.baked = true;
    let best = 1.2, size = 0.5;
    for (const l of lamps) { const d = l.pos.distanceTo(v.p); if (d < best) { best = d; size = l.size; } }
    v.light.userData.lampRadius = THREE.MathUtils.clamp(size * 0.5, 0.1, 1.5);
  }
}

function install(halfA, halfB, lumA, n, min, cell, gain) {
  const [nx, ny, nz] = n;
  const texture = (data) => {
    const t = new THREE.Data3DTexture(data, nx, ny, nz);
    t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
    t.unpackAlignment = 1; t.needsUpdate = true;
    return t;
  };
  cpu = { lumA, n, min, cell };
  bakeUniforms.uBakeA.value?.dispose(); bakeUniforms.uBakeB.value?.dispose();
  bakeUniforms.uBakeA.value = texture(halfA);
  bakeUniforms.uBakeB.value = texture(halfB);
  // Cell centres sit at min + i·cell: texture coordinate (i + 0.5) / n.
  bakeUniforms.uBakeScale.value.set(1 / (cell[0] * nx), 1 / (cell[1] * ny), 1 / (cell[2] * nz));
  bakeUniforms.uBakeOffset.value.set(0.5 / nx - min[0] / (cell[0] * nx), 0.5 / ny - min[1] / (cell[1] * ny), 0.5 / nz - min[2] / (cell[2] * nz));
  bakeUniforms.uBakeGain.value = gain;
  active = true;
}

/**
 * Input hash of a bake: every number the bake loop reads, bit for bit (the
 * options, the grid, the indoor and still-air boxes, every emitter). Two
 * FNV-1a lanes over the float64 bytes, 16 hex digits.
 */
export function lampBakeHash(level, opts, vpls, n) {
  return bakeInput(level, opts, vpls, n).hash;
}

// Reuse the contiguous input used for the cache key. Sending the graph
// would clone thousands of vectors and the lights' entire parent scene.
function bakeInput(level, opts, vpls, n) {
  const box = b => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
  const head = [LAMP_FORMAT, ...n, ...opts.min, ...opts.max, ...opts.cell, opts.eps, opts.reach, opts.surfaceGain, opts.detailGain,
    level.indoorVolumes.length, ...level.indoorVolumes.flatMap(box), (level.clearAir ?? []).length, ...(level.clearAir ?? []).flatMap(box), vpls.length];
  const f = new Float64Array(head.length + vpls.length * 16);
  f.set(head);
  let o = head.length;
  for (const v of vpls) {
    f[o++] = v.kind === 'point' ? 1 : 0; f[o++] = v.p.x; f[o++] = v.p.y; f[o++] = v.p.z;
    f[o++] = v.n ? 1 : 0; f[o++] = v.n?.x ?? 0; f[o++] = v.n?.y ?? 0; f[o++] = v.n?.z ?? 0;
    f[o++] = v.rgb[0]; f[o++] = v.rgb[1]; f[o++] = v.rgb[2]; f[o++] = v.r; f[o++] = v.indoor;
    f[o++] = v.distance ?? -1; f[o++] = v.decay ?? -1; f[o++] = v.light?.userData.down ? 1 : 0;
  }
  const u = new Uint32Array(f.buffer);
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ u.length;
  for (let i = 0; i < u.length; i++) { h1 = Math.imul(h1 ^ u[i], 16777619); h2 = Math.imul(h2 ^ (u[i] >>> 11 | u[i] << 21), 2246822519); }
  const hash = (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  return {hash, sources:f.subarray(head.length)};
}

/**
 * Mean irradiance (luminance) at a world point, trilinear: an incident light
 * meter for exposure. 0 without a bake.
 */
export function bakeIrradianceAt(x, y, z) {
  if (!cpu) return 0;
  const { lumA, n, min, cell } = cpu;
  const fx = Math.min(n[0] - 1.001, Math.max(0, (x - min[0]) / cell[0]));
  const fy = Math.min(n[1] - 1.001, Math.max(0, (y - min[1]) / cell[1]));
  const fz = Math.min(n[2] - 1.001, Math.max(0, (z - min[2]) / cell[2]));
  const i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz), u = fx - i, v = fy - j, w = fz - k;
  const at = (a, b, c) => lumA[(i + a) + n[0] * ((j + b) + n[1] * (k + c))];
  const l = (a, b, c0, c1) => at(a, b, c0) * (1 - w) + at(a, b, c1) * w;
  const y0 = l(0, 0, 0, 1) * (1 - u) + l(1, 0, 0, 1) * u, y1 = l(0, 1, 0, 1) * (1 - u) + l(1, 1, 0, 1) * u;
  return y0 * (1 - v) + y1 * v;
}

/** Forget the bake (a level without one). */
export function clearBake() {
  active = false; cpu = null;
  bakeUniforms.uBakeA.value?.dispose(); bakeUniforms.uBakeB.value?.dispose();
  bakeUniforms.uBakeA.value = bakeUniforms.uBakeB.value = null;
}

if (typeof window !== 'undefined') window.__lampBake = { stats: lampBakeStats, cpu: lampBakeCpu, bakeLamps, lampBakeLoad, stageLampBake, encodeLampBake, decodeLampBake, uniforms: bakeUniforms };
