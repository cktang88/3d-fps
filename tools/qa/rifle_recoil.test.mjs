// Rifle recoil order and the AK's reputation (docs/RECOIL_RESEARCH.md section 5). Real Weapon / AimRecoil code,
// seeded randomness, default loadouts, standing; the visual check drives the real Game + ViewModel + FPCamera.
import assert from 'node:assert/strict';
import test from 'node:test';
import { AimRecoil } from '../../src/game/weapons/Recoil.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const DT = 1 / 60, R2D = 180 / Math.PI;
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const sd = (a) => { const m = mean(a); return Math.sqrt(mean(a.map((x) => (x - m) ** 2))); };

function seeded(t, s = 0x5eed) {
  let seed = s;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

function weapon(id, ads) {
  const w = new Weapon(id, WEAPONS[id].defaults);
  while (w.mode !== 'auto' && w.stats.modes.includes('auto')) w.cycleMode();
  w.adsT = ads ? 1 : 0;
  return w;
}

// Full-auto string (up to a magazine) with no mouse input, stepped like Game.update. Returns per-shot kicks (deg [up, right]),
// the aim when each shot left (deg [up, right]) and the aim after `after` seconds off the trigger.
function spray(id, ads, n, after = 0, look = null) {
  const w = weapon(id, ads), rec = new AimRecoil(), aim = { p: 0, y: 0 };
  n = Math.min(n, w.stats.mag); // the VSS holds 20
  const kicks = [], at = [];
  let last = -9;
  const step = (dt, fire) => {
    const shots = fire ? w.update(dt, { aim: ads, fire: true, firePressed: kicks.length === 0, canFire: true }) : (w.update(dt, { aim: ads, canFire: true }), []);
    let remaining = dt;
    for (const s of shots) {
      if (remaining > s.age) { const d = rec.update(remaining - s.age, w, w.time - s.age - last); aim.p += d.dp; aim.y += d.dy; }
      remaining = s.age; last = w.time - s.age;
      at.push([aim.p * R2D, -aim.y * R2D]);
      kicks.push([s.pitch * R2D, -s.yaw * R2D]);
      rec.add(s.pitch, s.yaw);
      if (kicks.length >= n) break;
    }
    if (remaining > 0) { const d = rec.update(remaining, w, w.time - last); aim.p += d.dp; aim.y += d.dy; }
    if (look) { const [dp, dy] = look(aim); aim.p += dp; aim.y += dy; rec.look(dp, dy); }
  };
  while (kicks.length < n) step(DT, true);
  const settle = [];
  for (let i = 0; i < Math.round(after / DT); i++) { step(DT, false); settle.push([aim.p * R2D, -aim.y * R2D]); }
  return { kicks, at, settle, aim: [aim.p * R2D, -aim.y * R2D], stats: w.stats };
}

function profile(id, ads, runs = 120) {
  const first = [], up = [], right = [], climb10 = [], climb30 = [], drift30 = [];
  for (let r = 0; r < runs; r++) {
    const { kicks, settle } = spray(id, ads, 30, 0.08);
    first.push(kicks[0][0]);
    for (const k of kicks.slice(1, 10)) { up.push(k[0]); right.push(k[1]); }
    climb10.push(kicks.slice(0, 10).reduce((a, k) => a + k[0], 0));
    const end = settle[settle.length - 1];
    climb30.push(end[0]); drift30.push(end[1]);
  }
  return { first: mean(first), up: mean(up), right: mean(right), jitter: sd(right), climb10: mean(climb10), climb30: mean(climb30), drift30: mean(drift30) };
}

test('the AK kicks clearly harder than the M4 per shot, on the first shot and in sustained climb', (t) => {
  seeded(t);
  const rows = {};
  for (const ads of [true, false]) {
    const ak = profile('ak', ads), m4 = profile('m4', ads);
    rows[ads ? 'ads' : 'hip'] = { ak, m4 };
    const label = ads ? 'aimed' : 'hip';
    assert(ak.up > 1.7 * m4.up, `${label} per-shot climb ${ak.up} vs ${m4.up}`);
    assert(ak.first > 1.8 * m4.first, `${label} first shot ${ak.first} vs ${m4.first}`);
    assert(ak.right > 1.5 * m4.right && ak.right > 0.08 * (ads ? 1 : 2), `${label} rightward drift ${ak.right} vs ${m4.right}`);
    assert(ak.jitter > 2 * m4.jitter, `${label} horizontal jitter ${ak.jitter} vs ${m4.jitter}`);
    assert(ak.climb30 > 1.8 * m4.climb30, `${label} 30-round climb ${ak.climb30} vs ${m4.climb30}`);
    assert(ak.drift30 > 1.6 * m4.drift30 && ak.drift30 > 3, `${label} 30-round right drift ${ak.drift30} vs ${m4.drift30}`);
  }
  // Absolute aimed numbers: a big jump, ~0.8 deg a round, ~20+ deg over a magazine with no pull-down.
  const a = rows.ads.ak;
  assert(a.first > 0.95 && a.first < 1.2, 'AK first shot ' + a.first);
  assert(a.up > 0.7 && a.up < 0.9, 'AK per-shot ' + a.up);
  assert(a.climb30 > 19 && a.climb30 < 26, 'AK 30-round climb ' + a.climb30);
  t.diagnostic(JSON.stringify(rows, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
});

test('the rifles keep the reference order: AK > SCAR / RPK > M4 > VSS / MP5', (t) => {
  seeded(t);
  const p = Object.fromEntries(['ak', 'scar', 'rpk', 'm4', 'vss', 'mp5'].map((id) => [id, profile(id, true, 60)]));
  const climb = (id) => p[id].climb10;
  for (const id of ['scar', 'rpk', 'm4', 'vss', 'mp5']) assert(climb('ak') > 1.4 * climb(id), 'AK vs ' + id);
  assert(p.scar.up > 1.1 * p.m4.up, 'SCAR heavier than the M4 per shot');
  assert(p.rpk.climb30 > 1.1 * p.m4.climb30, 'RPK heavier than the M4 over a long string');
  for (const id of ['vss', 'mp5']) assert(p[id].up < p.m4.up && climb(id) <= climb('m4') * 1.02, id + ' lighter than the M4');
  // Visual weight (ViewModel / camera scale with sqrt(kick)): the AK's is the heaviest of these rifles.
  const kick = (id) => new Weapon(id, WEAPONS[id].defaults).stats.kick;
  for (const id of ['scar', 'rpk', 'm4', 'vss', 'mp5']) assert(kick('ak') > 1.6 * kick(id), 'AK visual kick vs ' + id);
  assert(kick('scar') > kick('m4') && kick('rpk') > kick('m4') && kick('m4') > kick('vss') && kick('vss') > kick('mp5'));
});

test('recovery brings the aim to rest, and a pulled-down AK spray ends on target', (t) => {
  seeded(t);
  for (const id of ['ak', 'm4']) {
    const rc = WEAPONS[id].rc;
    // Single tap: the recoverable share settles within a second and the aim then stays put.
    const tap = spray(id, true, 1, 1.5);
    const kick = tap.kicks[0][0], s = tap.settle;
    const restAt = s.findIndex(([u]) => Math.abs(u - kick * (1 - rc.recS)) < 0.01 * kick);
    assert(restAt > 0 && restAt * DT < 0.9, `${id} tap settles in ${restAt * DT} s`);
    for (const [u] of s.slice(Math.round(1.25 / DT))) assert(Math.abs(u - s[s.length - 1][0]) < 0.002, id + ' drifts at rest');
    // A held string returns only part of the climb (recL); the shooter owns the rest.
    const long = spray(id, true, 30, 2);
    const peak = long.settle[4][0], end = long.settle[long.settle.length - 1][0];
    assert(Math.abs((peak - end) / peak - rc.recL) < 0.04, `${id} long-string return ${(peak - end) / peak}`);
    // A shooter who pulls the climb straight back down finishes on target, without being dragged under it.
    const comp = spray(id, true, 30, 2, (aim) => [-aim.p * 0.25, -aim.y * 0.25]);
    assert(Math.hypot(...comp.aim) < 0.05, `${id} compensated rest ${comp.aim}`);
  }
  // Tapping stays viable at mid range: an AK tap leaves well under 0.25 deg once it settles.
  const ak = spray('ak', true, 1, 1);
  assert(ak.aim[0] > 0 && ak.aim[0] < 0.25, 'AK tap residual ' + ak.aim[0]);
});

test('recoil tuning never makes the rifles more accurate (50 m tap bound, dispersion.test.mjs)', () => {
  // The 50 m chest-tap rate (about 1 in 3 for the AK) comes from the aimed base cone, which recoil must not tighten.
  for (const [id, min] of [['ak', 0.92], ['m4', 0.819]]) {
    const w = weapon(id, true);
    const [shot] = w.update(0, { aim: true, firePressed: true, canFire: true });
    assert(shot.spread >= min - 1e-9, `${id} aimed first-shot cone ${shot.spread}`);
    assert(shot.pitch > 0, id);
  }
});

test('the AK gun and camera kick land harder than the M4 and return to rest', async (t) => {
  const { g, equip, mouse } = await inputFixture(['ak', 'm4']);
  t.after(() => g.physics.world.free());
  seeded(t, 0x1234);
  const vm = g.viewmodel;
  const tap = (slot, ads) => {
    g.fpcam.resetForSpawn(); g.aimRecoil.reset();
    const w = equip(slot);
    mouse(2, ads);
    for (let i = 0; i < 120; i++) g.update(DT);
    let rise = 0, push = 0, cam = 0, roll = 0;
    mouse(0, true);
    for (let i = 0; i < 90; i++) {
      g.update(DT);
      if (!i) mouse(0, false);
      rise = Math.max(rise, vm.rise.x); push = Math.max(push, vm.push.x);
      cam = Math.max(cam, g.fpcam.kick.x.x * R2D); roll = Math.max(roll, Math.abs(g.fpcam.kick.x.z) * R2D);
    }
    assert.equal(w.ammo, w.stats.mag - 1);
    // Purely visual layers come back to exactly nothing.
    assert(vm.rise.x === 0 && vm.push.x === 0 && Math.abs(g.fpcam.kick.x.x) < 1e-5, 'visual kick did not return');
    mouse(2, false);
    for (let i = 0; i < 30; i++) g.update(DT);
    return { rise, push, cam, roll };
  };
  for (const ads of [false, true]) {
    const ak = tap(0, ads), m4 = tap(1, ads);
    t.diagnostic(JSON.stringify({ ads, ak, m4 }));
    assert(ak.rise > 1.5 * m4.rise && ak.push > 1.5 * m4.push, `gun kick ${JSON.stringify({ ak, m4 })}`);
    assert(ak.cam > (ads ? 1.3 : 1.8) * m4.cam, `camera punch ${ak.cam} vs ${m4.cam}`);
    assert(ak.cam < (ads ? 0.3 : 0.4), 'AK camera punch stays a punch, not a jolt: ' + ak.cam);
  }
});
