// Bake the level's PVS after changing level geometry or prop placement. Both modes share the same
// visibility sampling, neighbour dilation, row deduplication and public/assets/pvs/level.json format.
//   node tools/perf/bake_pvs.mjs [--jobs 8] [--prio]      shared browser QA queue
//   node tools/perf/bake_pvs.mjs --offline [--jobs 2]    local Node workers, no browser or runner
//   node tools/perf/bake_pvs.mjs --offline --check       small worker smoke test, no file written
import fs from 'node:fs';
import { map, stem } from './bake_map.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { PVS_GRID as grid, bakePvsCells, pvsTargets } from '../../src/render/Pvs.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const total = grid.nx * grid.nz * grid.ny;

async function bakeChunk(cells) {
  const { loadMap } = await import('../qa/depot_fixture.mjs');
  const { consolidateStaticShadows } = await import('../../src/render/Lod.js');
  const start = performance.now();
  const game = await loadMap(map);
  consolidateStaticShadows(game.level.group);
  game.level.prepareDrawRanges();
  const { hash, targets } = pvsTargets(game.level);
  const out = {};
  for (let i = 0; i < cells.length; i += 96) {
    const part = cells.slice(i, i + 96);
    const result = bakePvsCells(game, part, grid);
    if (result.targets !== targets.length) throw new Error('Target count changed while baking');
    Object.assign(out, result.out);
    parentPort.postMessage({ progress: part.length, hash });
  }
  return { hash, targets: targets.length, out, ms: performance.now() - start };
}

async function offline(cells, nJobs) {
  let done = 0;
  const workers = [];
  try {
    const jobs = Array.from({ length: nJobs }, (_, j) => {
      // Interleave cells to spread expensive ground-floor and cheap upper-storey cells evenly.
      const part = cells.filter((_, i) => i % nJobs === j);
      const worker = new Worker(new URL(import.meta.url), { workerData: part, argv: ['--map', map] });
      workers.push(worker);
      return new Promise((resolve, reject) => {
        worker.on('message', (message) => {
          if (!message.progress) return resolve(message);
          done += message.progress;
          console.log('PVS', message.hash, done + '/' + cells.length, 'cells');
        });
        worker.once('error', reject);
        worker.once('exit', (code) => reject(new Error('PVS worker exited before sending results, code ' + code)));
      });
    });
    return await Promise.all(jobs);
  } finally {
    await Promise.all(workers.map((worker) => worker.terminate()));
  }
}

async function queued(cells, nJobs) {
  const REQ = path.join(ROOT, 'tools/qa/requests'), RES = path.join(ROOT, 'tools/qa/results');
  const stamp = process.argv.includes("--prio") ? 1791484000000 + (Date.now() % 100000) : Date.now(); // --prio: sort ahead in the shared queue
  fs.mkdirSync(REQ, { recursive: true });
  const ids = [];
  for (let j = 0; j < nJobs; j++) {
    const part = cells.filter((c) => c % nJobs === j);
    const id = `${stamp}_perf_pvsbake${j}`;
    const job = {
      id, owner: 'perf', map, match: false, w: 320, h: 180, fresh: j === 0,
      script: `(()=>{const L=window.__pvsLib,g=window.__game;const {hash}=L.pvsTargets(g.level);const t0=performance.now();const r=L.bakePvsCells(g,${JSON.stringify(part)});return {hash,targets:r.targets,out:r.out,ms:performance.now()-t0};})()`,
    };
    fs.writeFileSync(path.join(REQ, id + '.json.tmp'), JSON.stringify(job));
    fs.renameSync(path.join(REQ, id + '.json.tmp'), path.join(REQ, id + '.json'));
    ids.push(id);
  }
  console.log(`submitted ${nJobs} jobs for ${total} cells`);
  const results = [];
  for (const id of ids) {
    const f = path.join(RES, id, 'result.json');
    while (!fs.existsSync(f)) await new Promise((r) => setTimeout(r, 3000));
    const r = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (r.error || !r.data?.script) throw new Error(`${id}: ${r.error || 'no data'}`);
    console.log(`${id}: ${Object.keys(r.data.script.out).length} cells in ${Math.round(r.data.script.ms / 1000)} s`);
    results.push(r.data.script);
  }
  return results;
}

async function main() {
  const local = process.argv.includes('--offline');
  const check = process.argv.includes('--check');
  if (check && !local) throw new Error('--check requires --offline');
  const arg = process.argv.indexOf('--jobs');
  const nJobs = arg < 0 ? (local ? 2 : 8) : Number(process.argv[arg + 1]);
  if (!Number.isInteger(nJobs) || nJobs < 1 || nJobs > total) throw new Error('Invalid --jobs count');
  const floor = grid.nx * grid.nz;
  const cells = check
    ? [0, Math.floor(floor / 2), floor - 1, floor, floor + Math.floor(floor / 2), total - 1]
    : Array.from({ length: total }, (_, i) => i);
  const results = local ? await offline(cells, Math.min(cells.length, nJobs)) : await queued(cells, nJobs);
  const { hash, targets } = results[0];
  if (!hash || !targets || results.some((r) => r.hash !== hash || r.targets !== targets)) {
    throw new Error('Inconsistent level between jobs');
  }
  const rowBytes = Math.ceil(targets / 8);
  const raw = new Array(total);
  for (const r of results) for (const [key, b64] of Object.entries(r.out)) {
    const c = Number(key);
    if (!Number.isInteger(c) || c < 0 || c >= total || c in raw) throw new Error('Invalid or duplicate cell ' + key);
    raw[c] = b64 === null ? null : Buffer.from(b64, 'base64');
    if (raw[c] && raw[c].length !== rowBytes) throw new Error('Invalid bitset for cell ' + key);
  }
  if (cells.some((cell) => !(cell in raw))) throw new Error('Incomplete PVS results');
  if (check) {
    console.log('Verified', cells.length, 'sample cells for', hash, targets, 'targets. No files written.');
    return;
  }
  // Dilate: a cell sees what any of its 8 neighbours (same storey) sees — covers the camera between eye samples.
  const dil = raw.map((row, c) => {
    if (!row) return null;
    const ix = c % grid.nx, iz = Math.floor(c / grid.nx) % grid.nz, iy = Math.floor(c / (grid.nx * grid.nz));
    const out = Buffer.from(row);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = ix + dx, z = iz + dz;
      if (x < 0 || z < 0 || x >= grid.nx || z >= grid.nz) continue;
      const n = raw[(iy * grid.nz + z) * grid.nx + x];
      if (n) for (let i = 0; i < rowBytes; i++) out[i] |= n[i];
    }
    return out;
  });
  // Deduplicate rows.
  const uniq = new Map(), rows = [], cellRow = [];
  for (const row of dil) {
    if (!row) { cellRow.push(-1); continue; }
    const k = row.toString('base64');
    if (!uniq.has(k)) { uniq.set(k, rows.length); rows.push(row); }
    cellRow.push(uniq.get(k));
  }
  const outFile = path.join(ROOT, 'public/assets/pvs', stem + '.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  const tmp = outFile + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify({ version: 1, hash, targets, grid, rows: Buffer.concat(rows).toString('base64'), cellRow }));
  fs.renameSync(tmp, outFile);
  const vis = dil.filter(Boolean).map((r) => { let n = 0; for (const b of r) for (let k = 0; k < 8; k++) n += (b >> k) & 1; return n; });
  console.log(`wrote ${outFile}: ${targets} targets, ${rows.length} unique rows, ${(fs.statSync(outFile).size / 1024).toFixed(0)} KB; ` +
    `mean visible ${(vis.reduce((a, b) => a + b, 0) / vis.length).toFixed(0)}/${targets}, cells without data ${cellRow.filter((x) => x < 0).length}`);
}

if (isMainThread) await main();
else parentPort.postMessage(await bakeChunk(workerData));
