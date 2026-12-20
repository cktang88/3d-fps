// Breakable-glass coverage per map, in the shared QA runner.
// Usage: node tools/qa/glass_coverage.mjs [map ...]   (default: every map)
// Loads each map, fires real rifle rounds at every registered pane
// (suites/glass_coverage.script.js) and fails if any reachable pane
// does not shatter, stays drawn, stops the next round or sight in its
// opening, keeps its collider shut or misses reset. Glass with a wall right
// behind it (within 0.45 m) is listed as backed. GLASS_BACKED=1 lists each.
// A broken pane a body fits through must cut its boxes, take a real vault
// from each side it is reached from, and leave every box whole on reset;
// GLASS_CLIMB=1 lists each climbable pane and why the rest stay closed.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const MAPS = ['depot', 'tideway', 'caldera', 'orchard', 'saffron', 'keel'];
const maps = process.argv.slice(2).length ? process.argv.slice(2) : MAPS;
const script = fs.readFileSync(path.join(ROOT, 'tools/qa/suites/glass_coverage.script.js'), 'utf8');
const req = path.join(ROOT, 'tools/qa/requests');
// Share the submitter's queue allowance when native-resolution movies
// are already waiting. This never extends the runner's per-page deadline.
const timeoutMs = +(process.env.QA_TIMEOUT || 1500000);
if (!Number.isFinite(timeoutMs) || timeoutMs<=0) throw Error('Invalid QA_TIMEOUT in ms');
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
    if (Date.now() - t0 > timeoutMs) { console.log(`${maps[i]}: timeout (is the QA runner up?)`); process.exit(1); }
    await new Promise(r => setTimeout(r, 3000));
  }
  const r = JSON.parse(fs.readFileSync(out, 'utf8')), s = r.data?.script;
  if (r.error || !s) { console.log(`${maps[i]}: ${r.error || 'no data'}`); bad++; continue; }
  // A pane no round can reach from an open spot within 3 m of either face
  // (sealed between solid boxes) is listed but does not fail the run.
  const ok = s.hit + s.blockedCount === s.panes && s.shattered === s.hit && s.collapsed === s.hit && s.restored === s.panes && s.opened === s.withColliders
    && s.through + s.backedCount === s.hit && s.sight === s.through && !s.openingsAfterReset && !s.cutsAfterReset && !s.hostsDisabled && !s.failed.length;
  if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'BAD'} ${s.map}: ${s.panes} panes (${s.coverage.sheets} split sheets, ${s.embedded} set in solids), hit ${s.hit}, shattered ${s.shattered}, collapsed ${s.collapsed}, colliders opened ${s.opened}/${s.withColliders}, restored ${s.restored}, unlinked glass colliders ${s.coverage.unlinkedColliders}`);
  console.log(`      shot through the opening: ${s.through}/${s.panes} (${s.throughHosted} of them cut through a solid box, ${s.drawnStop} stopped by the drawn room behind it), sight through ${s.sight}, wall right behind the glass ${s.backedCount}${s.backedCount ? ' ' + JSON.stringify(s.backedByMat) : ''}`);
  console.log(`      climbable when broken: ${s.climbable}/${s.hit} (${s.walkThrough} walked through, ${s.vaulted} vaults made, ${s.lifted} of them up onto a sill box first, ${s.noApproach.length} sides with no spot to stand${s.climbable ? ' ' + JSON.stringify(s.climbableByMat) : ''}); closed to bodies: ${JSON.stringify(s.closedWhy)}`);
  if (process.env.GLASS_CLIMB) {
    console.log(`      closed by material: ${JSON.stringify(s.closedByMat)}`);
    for (const c of s.noApproach) console.log(`      no spot to stand in front of #${c.id} ${c.mat} at ${c.c} (side ${c.side}, sill ${c.sill} m)`);
    for (const c of s.climbList) console.log(`      climb #${c.id} ${c.mat} at ${c.c}: ${c.w} x ${c.h} m, sill ${c.sill.join(' / ')} m, ${c.cut} box(es) cut`);
  }
  const open = Object.entries(s.noBackstop ?? {});
  if (open.length) console.log(`      holes cut in a wall with nothing solid within 12 m behind: ${JSON.stringify(s.noBackstop)}`);
  for (const [mat, c] of Object.entries(s.coverage.byMat)) console.log(`      ${mat.padEnd(26)} ${c.type.padEnd(10)} panes ${c.panes} cells ${c.cells} area ${c.area} m² colliders ${c.colliders}`);
  for (const b of s.blocked) console.log(`      unreachable #${b.id} ${b.mat} at ${b.c} (first solid either side: ${(b.why || []).join(', ')})`);
  for (const f of s.failed) console.log(`      failed #${f.id} ${f.mat} at ${f.c}: ${f.why}${f.beyond !== undefined ? ` (hit ${f.beyond} m past the pane)` : ''}`);
  if (process.env.GLASS_BACKED) for (const b of s.backed) console.log(`      backed #${b.id} ${b.mat} at ${b.c}: ${b.surface} ${b.beyond} m behind`);
}
process.exit(bad ? 1 : 0);
