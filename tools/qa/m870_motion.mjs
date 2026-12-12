// node tools/qa/m870_motion.mjs
// Exercise the actual glove surface at rest, zoom, both endpoints of the
// moving clip and the return from a transfer. The carried prop itself has
// a separate contact test in grip_motion.mjs.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';
import { measureGlove, surface } from './glove_surface.mjs';

const { g, equip, mouse, tap } = await inputFixture(['m870', 'm1911']);
const clip = new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url);
g.viewmodel.models.tplAnims = new FPAnims(JSON.parse(await readFile(clip, 'utf8')));
const w = equip(0), view = g.viewmodel, rig = view.rig;
const dt = 1 / 60;
let samples = 0, maxGap = 0;
function advance(n = 1) {
  for (let i = 0; i < n; i++) g.update(dt);
  view.viewCam.updateMatrixWorld(true);
}
function check(label) {
  const { gaps } = measureGlove(rig, surface(rig), ['L']);
  const gap = Math.max(...gaps);
  assert(gap < 3.5, label + ' fingertip gap ' + gap.toFixed(2) + ' mm');
  maxGap = Math.max(maxGap, gap);
  samples++;
}
advance(90);
check('rest');
tap('KeyI');
advance();
assert.equal(w.state, 'inspect');
let holds = 0;
for (let i = 0; i < 240 && w.state === 'inspect'; i++) {
  if (!(holds & 1) && view.inspectT > 0.32) { check('first hold'); holds |= 1; }
  if (!(holds & 2) && view.inspectT > 0.65) { check('second hold'); holds |= 2; }
  advance();
}
assert.equal(holds, 3);
assert.equal(w.state, 'idle');
for (const zoom of [false, true]) {
  mouse(2, zoom);
  advance(36);
  assert.equal(w.adsT, Number(zoom));
  check(zoom ? 'full zoom' : 'relaxed');
  mouse(0, true); advance(); mouse(0, false);
  assert.equal(w.state, 'pump');
  const home = rig.pumpHome.z;
  let reachedEnd = false;
  for (let i = 0; i < 90 && w.state === 'pump'; i++) {
    const end = rig.pump.position.z - home > 0.159;
    if (i % 5 === 0 || (end && !reachedEnd)) check('moving ' + zoom + ' ' + i);
    reachedEnd ||= end;
    advance();
  }
  assert(reachedEnd);
  assert.equal(w.state, 'idle');
  check('return ' + zoom);
  advance(25);
  assert(Math.abs(rig.pump.position.z - home) < 1e-5);
}
mouse(2, false); advance(24);
w.ammo = w.stats.mag - 1;
tap('KeyR'); advance(); assert.equal(w.state, 'reload');
let visible = false;
for (let i = 0; i < 100 && w.state === 'reload'; i++) {
  visible ||= !!view.shell?.visible;
  advance();
}
assert(visible && w.state === 'idle');
advance(25);
check('after transfer');
// A different slot has its own curl. Verify the cached pose on return.
equip(1); advance(60);
equip(0); advance(60);
assert.ok(view.rig === rig, 'returning to the first slot rebuilt its rig');
check('re-equipped');
console.log(samples, 'poses, peak fingertip gap', maxGap.toFixed(2), 'mm');
