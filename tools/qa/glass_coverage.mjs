// Breakable-glass coverage per map, in the shared QA runner.
// Usage: node tools/qa/glass_coverage.mjs [map ...]   (default: every map)
// Loads each map, fires real rifle rounds at every registered pane
// (suites/glass_coverage.script.js) and fails if any pane cannot be hit,
// does not shatter, stays drawn, keeps its collider shut or misses reset.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const MAPS = ['depot', 'tideway', 'caldera', 'orchard', 'saffron', 'keel'];
const maps = process.argv.slice(2).length ? process.argv.slice(2) : MAPS;
const script = fs.readFileSync(path.join(ROOT, 'tools/qa/suites/glass_coverage.script.js'), 'utf8');
const req = path.join(ROOT, 'tools/qa/requests');
fs.mkdirSync(req, { recursive: true });

const ids = maps.map(map => {
  const job = {
    map, match: false, w: 320, h: 180, owner: 'glass', script,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, botCount: 0, dynamicRes: false, upscaling: 'off', upscalingAuto: false },
  };
  job.id = `${Date.now()}_glass_glasscov_${map}`;
  fs.writeFileSync(path.join(req, job.id + '.json.tmp'), JSON.stringify(job));
  fs.renameSync(path.join(req, job.id + '.json.tmp'), path.join(req, job.id + '.json'));
  return job.id;
});

let bad = 0;
for (const [i, id] of ids.entries()) {
  const out = path.join(ROOT, 'tools/qa/results', id, 'result.json');
  const t0 = Date.now();
  while (!fs.existsSync(out)) {
    if (Date.now() - t0 > 1500000) { console.log(`${maps[i]}: timeout (is the QA runner up?)`); process.exit(1); }
    await new Promise(r => setTimeout(r, 3000));
  }
  const r = JSON.parse(fs.readFileSync(out, 'utf8')), s = r.data?.script;
  if (r.error || !s) { console.log(`${maps[i]}: ${r.error || 'no data'}`); bad++; continue; }
  const ok = s.hit === s.panes && s.shattered === s.panes && s.collapsed === s.panes && s.restored === s.panes && s.opened === s.withColliders && !s.failed.length;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${s.map}: ${s.panes} panes (${s.coverage.sheets} split sheets, ${s.embedded} set in solids), hit ${s.hit}, shattered ${s.shattered}, collapsed ${s.collapsed}, colliders opened ${s.opened}/${s.withColliders}, restored ${s.restored}, unlinked glass colliders ${s.coverage.unlinkedColliders}`);
  for (const [mat, c] of Object.entries(s.coverage.byMat)) console.log(`      ${mat.padEnd(26)} ${c.type.padEnd(10)} panes ${c.panes} cells ${c.cells} area ${c.area} m² colliders ${c.colliders}`);
  for (const b of s.blocked) console.log(`      blocked #${b.id} ${b.mat} at ${b.c} (${(b.why || []).join(', ')})`);
  for (const f of s.failed) console.log(`      failed #${f.id} ${f.mat}: ${f.why}`);
}
process.exit(bad ? 1 : 0);
