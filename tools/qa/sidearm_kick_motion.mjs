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
// True-size travel: the rig draws the gun FP_TUNE gunScale x larger than the arms (docs/FP_FRAMING.md).
const trueScale = () => vm.rig.scale / (vm.rig.gunScale ?? 1);
const slideCm = () => (vm.rig.charging.position.z - vm.rig.chargingHome.z) * trueScale() * 100;
// Sight marks on a 1920 x 1080 frame (px from the centre, y up).
const _p = new Vector3();
const screen = (local) => {
  vm.viewCam.updateMatrixWorld(true);
  _p.copy(local).applyMatrix4(vm.rig.root.matrixWorld).project(vm.viewCam);
  return { x: _p.x * 960, y: _p.y * 540 };
};

function tap1(slot, aimed) {
  g.fpcam.resetForSpawn(); g.aimRecoil.reset();
  const w = equip(slot);
  mouse(2, aimed);
  settle(2);
  assert.equal(w.adsT, Number(aimed));
  const ammo = w.ammo, pitch0 = g.player.pitch;
  const front0 = screen(vm.rig.aim.front), rear0 = screen(vm.rig.aim.point);
  const depth = -_p.copy(vm.rig.aim.point).applyMatrix4(vm.rig.root.matrixWorld).applyMatrix4(vm.viewCam.matrixWorldInverse).z;
  const rows = [];
  mouse(0, true);
  for (let i = 0; i < 90; i++) {
    g.update(DT);
    if (!i) mouse(0, false);
    rows.push({ ms: (i + 1) * 1000 / 60, flip: vm.flip.x, rise: vm.rise.x, cam: g.fpcam.kick.x.x * DEG, slide: slideCm(),
      flash: vm.flash.visible, fill: vm.flash.fill.intensity, heat: vm.flash.front.material.uniforms.tint.value.w,
      front: screen(vm.rig.aim.front), rear: screen(vm.rig.aim.point) });
  }
  assert.equal(w.ammo, ammo - 1, 'one shot');
  mouse(2, false);
  const peak = (k) => rows.reduce((a, r) => (Math.abs(r[k]) > Math.abs(a[k]) ? r : a));
  const at = (ms) => rows.find(r => r.ms >= ms - 1e-6);
  return { w, rows, peak, at, climb: (g.player.pitch - pitch0) * DEG, front0, rear0, depth };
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
  assert(Math.abs(fa.flip - KICK.flip[1] * scale) / (KICK.flip[1] * scale) < 0.12, id + ' aimed flip ' + fa.flip);
  assert(fa.flip > 4 && fa.flip < 6.5, id + ' aimed flip out of bounds ' + fa.flip);
  // Aimed framing (FP_TUNE ironRelief): the front sight sits on the crosshair and the rear sight at the
  // pistol's tuned eye relief: 32 cm times FP_TUNE gunScale (the eye backs off with the larger gun, docs/FP_FRAMING.md).
  // (Within the idle breathing, which lifts the whole aimed pose a pixel or two.)
  assert(Math.abs(ads.front0.x) < 0.5 && Math.abs(ads.rear0.x) < 0.5 && Math.abs(ads.front0.y) < 3
    && Math.abs(ads.front0.y - ads.rear0.y) < 1, id + ' sights off centre ' + JSON.stringify([ads.front0, ads.rear0]));
  assert(Math.abs(ads.depth - g.viewmodel.rig.tune.ironRelief * g.viewmodel.rig.gunScale) < 0.01 && ads.depth > 0.3 && ads.depth < 0.45, id + ' aimed eye relief ' + ads.depth);
  // Aimed snap on screen: the front sight jumps clear of the notch (40-75 px at 1080p, 3.7-7% of the frame
  // height), peaks inside 50 ms and lands back on the same sight picture: under 10% by 200 ms.
  const jump = (r) => r.front.y - ads.front0.y;
  const top = ads.rows.reduce((a, r) => (jump(r) > jump(a) ? r : a));
  assert(jump(top) > 40 && jump(top) < 75 && top.ms <= 50, id + ' aimed front sight jump ' + jump(top) + ' at ' + top.ms);
  assert(jump(ads.at(200)) < 0.1 * jump(top), id + ' aimed sight picture slow to return ' + jump(ads.at(200)));
  const end = ads.rows.at(-1);
  // Every visual kick layer is additive and back to exactly zero, so the sights land on the same picture; what is
  // left is the idle breathing, which moves the whole aimed pose a few pixels over the 1.5 s window.
  assert(vm.flip.x === 0 && vm.push.x === 0 && vm.drift.x === 0 && vm.zoomLift.x === 0, id + ' kick layers never settle');
  assert(Math.abs(jump(end)) < 5 && Math.abs(end.rear.y - ads.rear0.y) < 5 && Math.abs(end.front.x - ads.front0.x) < 0.5,
    id + ' sights do not return to the same point ' + JSON.stringify([ads.front0, ads.rear0, end.front, end.rear]));
  assert(hip.at(200).flip < 0.15 * fh.flip, id + ' slow flip return');
  assert(hip.rows.at(-1).flip === 0 && hip.rows.every(r => r.rise === 0), id + ' flip never settles');
  // Peak time follows the impulse rate.
  assert(Math.abs(1000 / FLIP_RATE - fh.ms) < 17);
  // Camera punch: a real head snap (rifles ~0.12°), lighter but present when aimed, gone within ~300 ms.
  const ch = hip.peak('cam'), ca = ads.peak('cam');
  assert(ch.cam > 0.45 && ch.cam < 0.95, id + ' hip camera punch ' + ch.cam);
  assert(ca.cam > 0.45 && ca.cam < 1.05 * ch.cam, id + ' aimed camera punch ' + ca.cam);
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
  report.push(`${id} flip ${fh.flip.toFixed(1)}°@${fh.ms.toFixed(0)}ms (aimed ${fa.flip.toFixed(1)}°, front sight +${jump(top).toFixed(0)} px), cam ${ch.cam.toFixed(2)}°/${ca.cam.toFixed(2)}°, slide ${s1.toFixed(2)} cm`);

  // ---- Slide lock on the last round, released by the empty reload (and only by it).
  const w = equip(slot);
  settle(1);
  w.ammo = 1;
  mouse(0, true); g.update(DT); mouse(0, false);
  assert.equal(w.ammo, 0);
  assert(slideCm() > 0.9 * SLIDE.travel * trueScale() * 100, id + ' last shot did not drive the slide back');
  settle(0.4);
  const lock = SLIDE.lock * trueScale() * 100;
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
