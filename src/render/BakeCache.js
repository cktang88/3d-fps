/**
 * Persistent bakes (IndexedDB `ironline-bake`): products that are a pure
 * function of a map's content and cost real time to compute at load, kept
 * for the next visit of the same build: the lamp bake (world/LampBake.js),
 * and any other product registered under its own key.
 *
 * Stores (version 1):
 *   meta  key -> { key, product, map, build, hash, bytes, savedAt, usedAt }
 *   data  key -> Blob
 * A key is `${product}|${map}|${variant}` (bakeKey); the variant names the
 * settings that change the product ('' when none). `hash` is the product's
 * input hash, checked by the reader against the live level, so a record
 * never stands in for a different input. Meta and data are written in one
 * transaction: a record is either whole or absent.
 *
 * Only this map's keys are read, meta first, so a load never touches another
 * map's data. Every write (puts, the usedAt touch of a read, pruning) waits
 * for bakeCacheSave(allowed), which the game calls from the menu only
 * (Game.saveMenuCache). Pruning drops other builds' records, then the least
 * recently used past MAX_BYTES. Everything here is optional: any failure
 * reads as a miss and the caller computes the product.
 */
const DB = 'ironline-bake', VERSION = 1, MAX_BYTES = 256 * 1024 * 1024;
// Fixed per production build (vite.config.js). Development and Node have no
// stamp: they always compute, so an edited level or bake never reads a stale record.
export const BAKE_BUILD = typeof __BUILD_STAMP__ === 'string' && !import.meta.env?.DEV ? __BUILD_STAMP__ : null;

const state = { db: null, opening: null, queue: new Map(), touched: new Set(), pruned: false, saving: false, stats: { reads: 0, hits: 0, writes: 0, pruned: 0 } };
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (tx) => new Promise((res, rej) => { tx.oncomplete = res; tx.onabort = tx.onerror = () => rej(tx.error); });

export const bakeKey = (product, map, variant = '') => `${product}|${map}|${variant}`;

/** Open the database once. Resolves to null when caching is off or unavailable. */
function open(budget) {
  if (!BAKE_BUILD || typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (state.db) return Promise.resolve(state.db);
  if (!state.opening) {
    state.opening = (async () => {
      try {
        const o = indexedDB.open(DB, VERSION);
        o.onupgradeneeded = () => {
          o.result.createObjectStore('meta', { keyPath: 'key' });
          o.result.createObjectStore('data');
        };
        const db = await req(o);
        db.onversionchange = () => { if (state.db === db) state.db = null; state.opening = null; db.close(); };
        state.db = db;
        return db;
      } catch { state.opening = null; return null; }
    })();
  }
  let timer;
  // IDBOpenDBRequest can't be cancelled. A late connection still lands in state.db.
  return Promise.race([state.opening, new Promise(res => { timer = setTimeout(() => res(null), budget); })]).finally(() => clearTimeout(timer));
}

/**
 * Read one record. Resolves to { meta, blob } or null: no record, another
 * build's, a hash other than `hash` (when given), or no answer within
 * `budget` ms. Never throws.
 */
export async function bakeCacheGet(key, { hash, budget = 3000 } = {}) {
  const t0 = performance.now();
  try {
    const db = await open(budget);
    if (!db) return null;
    state.stats.reads++;
    const left = () => Math.max(1, budget - (performance.now() - t0));
    const race = (p) => { let timer; return Promise.race([p, new Promise(res => { timer = setTimeout(() => res(null), left()); })]).finally(() => clearTimeout(timer)); };
    const meta = await race(req(db.transaction('meta').objectStore('meta').get(key)));
    if (!meta || meta.build !== BAKE_BUILD || (hash !== undefined && meta.hash !== hash)) return null;
    const blob = await race(req(db.transaction('data').objectStore('data').get(key)));
    if (!(blob instanceof Blob) || blob.size !== meta.bytes) return null;
    state.stats.hits++;
    state.touched.add(key);
    return { meta, blob };
  } catch { return null; }
}

/** The record's meta alone (cheap: no data read), or null. */
export async function bakeCacheMeta(key, budget = 3000) {
  try {
    const db = await open(budget);
    if (!db) return null;
    let timer;
    const meta = await Promise.race([req(db.transaction('meta').objectStore('meta').get(key)), new Promise(res => { timer = setTimeout(() => res(null), budget); })]).finally(() => clearTimeout(timer));
    return meta?.build === BAKE_BUILD ? meta : null;
  } catch { return null; }
}

/**
 * Queue a record for the next bakeCacheSave. `data` is a Blob, an
 * ArrayBuffer or view, or a function returning one (or a promise of one),
 * called only when the save runs. A later put of the same key replaces it.
 */
export function bakeCachePut(key, { product, map, hash }, data) {
  if (!BAKE_BUILD || typeof indexedDB === 'undefined') return false;
  state.queue.set(key, { key, product, map, hash, data });
  return true;
}

async function prune(db) {
  const metas = await req(db.transaction('meta').objectStore('meta').getAll());
  const drop = new Set(metas.filter(m => m.build !== BAKE_BUILD).map(m => m.key));
  let total = 0;
  for (const m of metas.filter(m => !drop.has(m.key)).sort((a, b) => b.usedAt - a.usedAt)) {
    total += m.bytes;
    if (total > MAX_BYTES) drop.add(m.key);
  }
  if (!drop.size) return;
  const tx = db.transaction(['meta', 'data'], 'readwrite');
  for (const key of drop) { tx.objectStore('meta').delete(key); tx.objectStore('data').delete(key); }
  await done(tx);
  state.stats.pruned += drop.size;
}

async function writeOne(db, entry) {
  let data = typeof entry.data === 'function' ? await entry.data() : entry.data;
  if (data == null) return;
  if (!(data instanceof Blob)) data = new Blob([data]);
  const now = Date.now();
  const tx = db.transaction(['meta', 'data'], 'readwrite');
  tx.objectStore('data').put(data, entry.key);
  tx.objectStore('meta').put({ key: entry.key, product: entry.product, map: entry.map, build: BAKE_BUILD, hash: entry.hash, bytes: data.size, savedAt: now, usedAt: now });
  await done(tx);
  state.stats.writes++;
}

async function touch(db, keys) {
  const tx = db.transaction('meta', 'readwrite'), store = tx.objectStore('meta'), now = Date.now();
  for (const key of keys) {
    const r = store.get(key);
    r.onsuccess = () => { if (r.result) store.put({ ...r.result, usedAt: now }); };
  }
  await done(tx);
}

/**
 * Do the queued writes while `allowed()` holds (Game.saveMenuCache: the
 * lobby or results screen only), one step per idle callback: prune once,
 * then one record, then the usedAt touches. A refused or failed step stays
 * queued for the next call.
 */
export function bakeCacheSave(allowed = () => true) {
  if (state.saving || !BAKE_BUILD || typeof indexedDB === 'undefined' || !allowed()) return;
  if (state.pruned && !state.queue.size && !state.touched.size) return;
  state.saving = true;
  const run = async () => {
    let more = false;
    try {
      const db = await open(3000);
      if (!db || !allowed()) return;
      if (!state.pruned) { await prune(db); state.pruned = true; more = true; return; }
      const [key, entry] = state.queue.entries().next().value ?? [];
      if (entry) {
        await writeOne(db, entry);
        if (state.queue.get(key) === entry) state.queue.delete(key);
        more = true;
        return;
      }
      if (state.touched.size) {
        const keys = [...state.touched];
        await touch(db, keys);
        for (const k of keys) state.touched.delete(k);
      }
    } catch { /* full disk or a closing database: retry at the next menu save */ } finally {
      state.saving = false;
      if (more) bakeCacheSave(allowed);
    }
  };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 250 });
  else setTimeout(run, 16);
}

/** QA and diagnostics. */
export const bakeCacheState = () => ({ build: BAKE_BUILD, open: !!state.db, queued: [...state.queue.keys()], touched: state.touched.size, ...state.stats });

if (typeof window !== 'undefined') window.__bakeCache = { state: bakeCacheState, get: bakeCacheGet, meta: bakeCacheMeta, put: bakeCachePut, save: bakeCacheSave, key: bakeKey };
