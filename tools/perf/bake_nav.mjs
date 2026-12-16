// Regenerate the navigation assets after changing level geometry. A stale input hash triggers
// a fresh build at boot instead of using the packaged navmesh (src/game/bots/Navigation.js).
//   node tools/perf/bake_nav.mjs             shared browser QA queue
//   node tools/perf/bake_nav.mjs --offline   Node, identical geometry and Recast configuration
import fs from 'node:fs';
import { map, stem } from './bake_map.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

async function offline() {
  const { loadMap } = await import('../qa/depot_fixture.mjs');
  const { nav } = await loadMap(map);
  return { ...nav.exportBaked(), ms: nav.buildTime };
}

async function queued() {
  const id = `${Date.now()}_perf_navbake`;
  const job = {
    id, owner: 'perf', map, match: false, w: 320, h: 180, fresh: true,
    // Rebuild in-page (the page may have loaded a stale bake), then export.
    script: `(()=>{const n=window.__game.nav;n.build();const {hash,bin}=n.exportBaked();let s='';for(let i=0;i<bin.length;i+=0x8000)s+=String.fromCharCode.apply(null,bin.subarray(i,i+0x8000));return {hash,b64:btoa(s),ms:n.buildTime};})()`,
  };
  const REQ = path.join(ROOT, 'tools/qa/requests');
  fs.mkdirSync(REQ, { recursive: true });
  fs.writeFileSync(path.join(REQ, id + '.json.tmp'), JSON.stringify(job));
  fs.renameSync(path.join(REQ, id + '.json.tmp'), path.join(REQ, id + '.json'));
  const f = path.join(ROOT, 'tools/qa/results', id, 'result.json');
  while (!fs.existsSync(f)) await new Promise((r) => setTimeout(r, 3000));
  const r = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (r.error || !r.data?.script) throw new Error(r.error || 'no data');
  const { hash, b64, ms } = r.data.script;
  return { hash, bin: Buffer.from(b64, 'base64'), ms };
}

const { hash, bin, ms } = await (process.argv.includes('--offline') ? offline() : queued());
const out = path.join(ROOT, 'public/assets/nav');
const binary = path.join(out, stem + '.bin'), meta = path.join(out, stem + '.json');
fs.mkdirSync(out, { recursive: true });
if (fs.existsSync(binary) && fs.existsSync(meta) && fs.readFileSync(binary).equals(bin) &&
    JSON.parse(fs.readFileSync(meta, 'utf8')).hash === hash) {
  console.log(`Navmesh ${hash} up to date (${bin.length} bytes).`);
} else {
  fs.writeFileSync(binary, bin);
  fs.writeFileSync(meta, JSON.stringify({ hash, builtMs: Math.round(ms), at: new Date().toISOString() }));
  console.log(`Baked navmesh ${hash} (${bin.length} bytes) in ${Math.round(ms)} ms.`);
}
