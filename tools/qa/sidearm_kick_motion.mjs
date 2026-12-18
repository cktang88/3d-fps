// node tools/qa/sidearm_kick_motion.mjs
// Handgun shot feel (SidearmKick.js): a hard, fast muzzle flip that comes straight back, a camera punch, a slide
// that slams back within the first frame and runs home, slide lock on the last round (released by the reload), and
// a short, hot flash. All of it is visual: the aim recoil per shot must stay exactly what WeaponDefs asks for.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { inputFixture } from './input_fixture.mjs';
import { SLIDE, slideStroke, KICK, FLIP_RATE } from '../../src/game/weapons/SidearmKick.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

const DT = 1 / 60, DEG = 180 / Math.PI;

// ---- Slide curve: fully back inside the first 60 Hz frame, home within the cycle, never past either end.
assert.equal(slideStroke(0), 0);
assert.equal(slideStroke(1), 0);
assert.equal(slideStroke(SLIDE.back), 1);
assert(slideStroke((1 / 60) / SLIDE.cycle) === 1, 'slide not fully back on the first frame');
let last = 0;
for (let u = 0; u <= 1.0001; u += 0.001) {
  const k = slideStroke(u);
  assert(k >= 0 && k <= 1);
  if (u <= SLIDE.hold) assert(k >= last - 1e-12, 'slide stalls on the way back');
  else assert(k <= last + 1e-12, 'slide bounces on the way home');
  last = k;
}
assert(SLIDE.cycle >= 0.04 && SLIDE.cycle <= 0.08, 'slide cycle must read at 60 Hz but stay snappy');
assert(SLIDE.lock < SLIDE.travel && SLIDE.lock > 0.8 * SLIDE.travel);

const ids = ['p226', 'm1911', 'm4'];
const { g, equip, mouse, tap } = await inputFixture(ids);
const vm = g.viewmodel;
const settle = (s) => { for (let i = 0; i < Math.round(s / DT); i++) g.update(DT); };
// Slide offset in view-space centimetres, independent of the gun's own motion.
const slideCm = () => (vm.rig.charging.position.z - vm.rig.chargingHome.z) * vm.rig.scale * 100;

function tap1(slot, aimed) {
  g.fpcam.resetForSpawn(); g.aimRecoil.reset();
  const w = equip(slot);
  mouse(2, aimed);
  settle(2);
  assert.equal(w.adsT, Number(aimed));
  const ammo = w.ammo, pitch0 = g.player.pitch;
  const rows = [];
  mouse(0, true);
  for (let i = 0; i < 90; i++) {
    g.update(DT);
    if (!i) mouse(0, false);
    rows.push({ ms: (i + 1) * 1000 / 60, flip: vm.flip.x, rise: vm.rise.x, cam: g.fpcam.kick.x.x * DEG, slide: slideCm(),
      flash: vm.flash.visible, fill: vm.flash.fill.intensity, heat: vm.flash.front.material.uniforms.tint.value.w });
  }
  assert.equal(w.ammo, ammo - 1, 'one shot');
  mouse(2, false);
  const peak = (k) => rows.reduce((a, r) => (Math.abs(r[k]) > Math.abs(a[k]) ? r : a));
  const at = (ms) => rows.find(r => r.ms >= ms - 1e-6);
  return { w, rows, peak, at, climb: (g.player.pitch - pitch0) * DEG };
}

const report = [];
for (const [slot, id] of ids.entries()) {
  const scale = Math.min(Math.sqrt(WEAPONS[id].kick), KICK.maxScale);
  const hip = tap1(slot, false), ads = tap1(slot, true);
  if (id === 'm4') {
    // Rifles keep their own profile: no sidearm flip, the old camera punch.
    assert(hip.rows.every(r => r.flip === 0));
    assert(hip.peak('cam').cam < 0.15, 'rifle camera punch changed');
    report.push(`m4 cam ${hip.peak('cam').cam.toFixed(2)}°`);
    continue;
  }
  // Muzzle flip about the wrist: strong at the hip, peaks inside 40 ms, and is back under 15% by 200 ms.
  const fh = hip.peak('flip'), fa = ads.peak('flip');
  assert(fh.ms <= 40 && fa.ms <= 40, id + ' flip peaks late');
  assert(Math.abs(fh.flip - KICK.flip[0] * scale) / (KICK.flip[0] * scale) < 0.12, id + ' hip flip ' + fh.flip);
  assert(fh.flip > 6 && fh.flip < 10.5, id + ' hip flip out of bounds ' + fh.flip);
  assert(fa.flip > 1.5 && fa.flip < 3, id + ' aimed flip out of bounds ' + fa.flip);
  assert(hip.at(200).flip < 0.15 * fh.flip, id + ' slow flip return');
  assert(hip.rows.at(-1).flip === 0 && hip.rows.every(r => r.rise === 0), id + ' flip never settles');
  // Peak time follows the impulse rate.
  assert(Math.abs(1000 / FLIP_RATE - fh.ms) < 17);
  // Camera punch: a real head snap (rifles ~0.12°), lighter but present when aimed, gone within ~300 ms.
  const ch = hip.peak('cam'), ca = ads.peak('cam');
  assert(ch.cam > 0.45 && ch.cam < 0.95, id + ' hip camera punch ' + ch.cam);
  assert(ca.cam > 0.25 && ca.cam < ch.cam, id + ' aimed camera punch ' + ca.cam);
  assert(ch.ms <= 50 && Math.abs(hip.at(300).cam) < 0.1 * ch.cam, id + ' camera punch lingers');
  // The visual layers never move the aim: the climb is AimRecoil's alone, identical with and without them.
  // (first_shot / dispersion / class_balance cover the pattern; here just check the view settled where the aim did.)
  assert(Math.abs(g.fpcam.kick.x.x) < 1e-4);
  // Slide: fully back (2-3.2 cm) on the first frame after the shot, home by 83 ms, not locked with rounds left.
  const s1 = hip.rows[0].slide;
  assert(s1 > 2 && s1 < 3.2, id + ' slide travel ' + s1);
  assert(hip.at(83).slide === 0 && hip.rows.at(-1).slide === 0, id + ' slide not home');
  assert(hip.rows.slice(0, 2).every(r => r.slide > 0.75 * s1), id + ' slide does not dwell at the rear');
  // Flash: a short, hot pop. Visible on the shot frame, gone by 60 ms; hotter core and more fill than a rifle's.
  assert(hip.rows[0].flash && hip.rows[0].heat > 1.05 && hip.rows[0].fill > 0.3, id + ' weak flash');
  assert(!hip.at(60).flash && hip.at(60).fill === 0, id + ' flash too long');
  report.push(`${id} flip ${fh.flip.toFixed(1)}°@${fh.ms.toFixed(0)}ms (aimed ${fa.flip.toFixed(1)}°), cam ${ch.cam.toFixed(2)}°/${ca.cam.toFixed(2)}°, slide ${s1.toFixed(2)} cm`);

  // ---- Slide lock on the last round, released by the empty reload (and only by it).
  const w = equip(slot);
  settle(1);
  w.ammo = 1;
  mouse(0, true); g.update(DT); mouse(0, false);
  assert.equal(w.ammo, 0);
  assert(slideCm() > 0.9 * SLIDE.travel * vm.rig.scale * 100, id + ' last shot did not drive the slide back');
  settle(0.4);
  const lock = SLIDE.lock * vm.rig.scale * 100;
  assert(Math.abs(slideCm() - lock) < 1e-6, id + ' slide not locked back: ' + slideCm());
  // Alternate between R and the trigger (an empty pistol reloads on the next pull, Weapon.update).
  if (slot) mouse(0, true); else tap('KeyR');
  g.update(DT);
  mouse(0, false);
  assert.equal(w.state, 'reload');
  assert.equal(w.reloadType, 'empty');
  // Held back until the release near the end of the empty reload, then home.
  let released = -1, t = 0;
  while (w.state === 'reload' && t < 5) {
    g.update(DT); t += DT;
    if (released < 0 && Math.abs(slideCm() - lock) > 1e-6) released = t / w.stats.emptyReload;
  }
  assert(released > 0.6 && released < 0.85, id + ' slide release at ' + released);
  settle(0.3);
  assert.equal(slideCm(), 0, id + ' slide stuck after reload');
  assert(w.ammo === w.stats.mag);
  mouse(0, true); g.update(DT); mouse(0, false); settle(0.2);
  assert.equal(slideCm(), 0, id + ' slide locked with rounds left');
}

// Reduce Motion halves the flip and keeps only a trace of the camera punch.
g.settings.reduceMotion = true;
const reduced = tap1(0, false);
assert(reduced.peak('flip').flip < 0.55 * KICK.flip[0] && reduced.peak('cam').cam < 0.15);
g.settings.reduceMotion = false;
console.log(report.join('\n'));
