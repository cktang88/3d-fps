// Reload and action foley land on the frames of the first-person animation (src/game/weapons/ReloadCues.js).
// Drives the shipped rigs through the real ViewModel at 60 fps, finds each visual event in the posed props
// (magazine, bolt or slide, shell, pump, bolt-action handle), and checks the sound that Game schedules for it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { LoadingManager, Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { BANK, GAIN, PRE, PRE_FAMILY, VARIANTS, foleyFiles, preOf, reloadCues, stepCues } from '../../src/game/weapons/ReloadCues.js';
import { TPL_MARKS } from '../../src/game/weapons/ReloadChoreo.js';
import { PRIMARY_LIST, SECONDARY_LIST, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const FRAME = 1 / 60;
const asset = name => readFile(new URL('../../public/assets/' + name, import.meta.url));
const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const { g, equip } = await inputFixture(ids);
const vm = g.viewmodel;
const loader = new GLTFLoader(new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) }))
  .setMeshoptDecoder(MeshoptDecoder);
vm.models.armsReload = await loader.parseAsync(Uint8Array.from(await asset('models/weapons/animated_reload_arms.glb')).buffer, '');
const clip = JSON.parse(await asset('anims/fp_rifle_anims.json'));
vm.models.tplAnims = new FPAnims(clip);
vm._buildAnimatedArms();
const models = new GunModels({});
for (const [id, mesh] of Object.entries(vm.models.src)) models._prepGun(id, mesh);

// The cues Game schedules (name, delay) and their pending state.
const cues = [];
g.audio.play = (name, o = {}) => { cues.push({ name, when: o.when ?? 0, volume: o.volume, live: o.actionActive }); return null; };
g.audio.click = () => {};
for (const w of g.inventory) g._wireWeapon(w);
const hitOf = c => { const [, fam, ...ev] = c.name.split('_'); return c.when + (fam === 'pouch' ? PRE.pouch : preOf(fam, ev.join('_'))); };

/** Step the current state at 60 fps, sampling the rig after each frame: [state time, sample]. */
function run(w, sample, until = () => w.state !== 'reload') {
  const rows = [];
  for (let i = 0; i < 60 * 8; i++) {
    g.update(FRAME);
    if (until()) break;
    rows.push([w.stateTime, sample()]);
  }
  return rows;
}
const first = (rows, pred, from = 0) => rows.find(([t, v], i) => i >= from && pred(v, t, i));
const argmax = (rows, f = v => v) => rows.reduce((b, r, i) => (f(r[1]) > f(rows[b][1]) ? i : b), 0);

/** Visual events of a magazine reload, found in the posed props (no knowledge of the marks). */
function measureReload(rig, rows, type, action) {
  const ev = {};
  const mag = rows.map(([t, s]) => [t, s.mag]);
  if (rig.magazine && !rig.tune.donorReach) {
    const top = argmax(mag), max = mag[top][1];
    // Rifles: the strip out of the well (a jump of several cm). Pistols: the last frame before the magazine drops.
    ev.out = rig.sidearm ? mag[mag.findIndex(r => r[1] > 0.001) - 1][0] : first(mag, d => d > 0.03 * max)[0];
    ev.seat = first(mag, d => d < 0.005 * max, top)[0];
    if (!rig.sidearm) {
      // The old magazine stops at the pouch: the first turn of its outward travel (the hand carries the new one on).
      // 0.82 of the furthest point (0.85 at true size): the belt point is body-fixed, so with the gun drawn 1.2x
      // (gunScale) the pouch turn sits at 83-89% of the new magazine's later reach, not 92-95%.
      ev.pouch = first(mag, (d, t, i) => d > 0.82 * max && mag[i + 1]?.[1] < d)[0];
      // The new magazine's lip reaches the well: the closest point before the final push.
      let i = mag.findIndex(r => r[0] === ev.seat) - 1;
      while (i > 0 && mag[i - 1][1] >= mag[i][1]) i--; // back up the final push
      while (i > 0 && mag[i - 1][1] <= mag[i][1]) i--; // to the bottom of the dip before it
      ev.tap = mag[i][0];
    } else ev.pouch = first(rows, s => s.visible, rows.findIndex(r => r[1].visible === false))[0];
  }
  const ch = rows.map(([t, s]) => [t, Math.abs(s.charging ?? 0)]);
  const chMax = Math.max(...ch.map(r => r[1]));
  if (type === 'empty' && chMax > 0) {
    if (action === 'rack') {
      const top = argmax(ch);
      ev.rack_back = ch[top][0];
      ev.rack_fwd = first(ch, d => d < 0.003 * chMax, top)[0];
    } else {
      // Locked back from the start, released after the seat.
      const home = first(ch, d => d < 0.003 * chMax, rows.length >> 2)[0];
      if (rig.sidearm) ev.slide = home; else ev.release = home;
    }
  }
  return ev;
}

test('the template marks are the frames of the authored magazine track', () => {
  const c = clip.clips.Reload, n = Math.round(c.dur * clip.fps);
  assert.equal(n, 95);
  const d = c.mag.map(m => Math.hypot(m[0], m[1], m[2]));
  const strip = d.findIndex((x, i) => d[i + 1] - x > 0.02);
  const top = d.indexOf(Math.max(...d));
  const seat = d.findIndex((x, i) => i > top && x < 1e-4);
  let tap = seat - 1;
  while (d[tap - 1] >= d[tap]) tap--;
  while (d[tap - 1] <= d[tap]) tap--;
  const near = (u, frame) => assert(Math.abs(u * n - frame) <= 0.5, `${u * n} vs frame ${frame}`);
  near(TPL_MARKS.strip, strip + 0.5);
  near(TPL_MARKS.pouch, top);
  near(TPL_MARKS.tap, tap);
  near(TPL_MARKS.seat, seat);
  assert.equal(c.events.seat, +(seat / n).toFixed(3));
});

const table = [];
test('every reload cue lands within a frame of its visual event', () => {
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot);
    for (let i = 0; i < 90; i++) g.update(FRAME);
    const rig = vm.rig;
    assert.equal(rig.weapon, w);
    for (const type of w.stats.tube ? ['shell'] : ['tac', 'empty']) {
      for (let i = 0; i < 20; i++) g.update(FRAME);
      w.ammo = type === 'tac' ? 3 : 0;
      cues.length = 0;
      assert(w.reload(), id + ' ' + type);
      const scheduled = [...cues];
      const rows = run(w, () => ({
        mag: rig.magazine && rig.magHome ? rig.magazine.position.distanceTo(rig.magHome.p) : 0, visible: rig.magazine?.visible,
        charging: rig.charging ? rig.charging.position.z - rig.chargingHome.z : null,
        shell: vm.shell?.visible ? vm.shell.position.z : null,
      }), () => w.state !== 'reload' || (type === 'shell' && w.ammo > 0));
      if (type === 'shell') {
        // One tube step: the shell is pushed in until it stops moving forward.
        assert.equal(scheduled.length, 1);
        const sh = rows.filter(r => r[1].shell != null).map(([t, s]) => [t, s.shell]);
        const deepest = Math.min(...sh.map(r => r[1])), start = sh[0][1];
        const home = first(sh, z => z - deepest < 0.003 * (start - deepest))[0];
        check(id, 'shell', 'shell', scheduled[0], home);
        continue;
      }
      const action = rig.sidearm ? null : vm._emptyAction(rig);
      const ev = measureReload(rig, rows, type, action);
      const expect = reloadCues(w.stats, type, w.stats[type === 'empty' ? 'emptyReload' : 'tacReload'], { sidearm: !!rig.sidearm, action });
      assert.deepEqual(scheduled.map(c => [c.name, c.when]), expect.map(c => [c.name, c.when]), id + ' ' + type);
      // M24's internal magazine is never drawn: its sounds follow the shared rifle gun pose instead.
      const needed = rig.magazine && !rig.tune.donorReach ? expect.map(c => c.event) : expect.filter(c => !['out', 'pouch', 'tap', 'seat'].includes(c.event)).map(c => c.event);
      for (const e of needed) assert(e in ev, `${id} ${type}: no visual ${e}`);
      for (const [i, c] of expect.entries()) if (c.event in ev) check(id, type, c.event, scheduled[i], ev[c.event]);
      // Old fixed fractions, for the report.
      const dur = w.stats[type === 'empty' ? 'emptyReload' : 'tacReload'];
      const old = { out: 0.18, seat: 0.68, rack_fwd: 0.86, release: 0.86, slide: 0.86 };
      for (const r of table.filter(r => r.id === id && r.type === type)) r.old = old[r.event] != null ? +(old[r.event] * dur).toFixed(3) : null;
    }
    if (['bolt', 'pump'].includes(w.stats.modes[0])) {
      for (let i = 0; i < 60; i++) g.update(FRAME);
      w.ammo = 3; w.chambered = true; cues.length = 0;
      g.input.down.add('Mouse0'); g.input.pressed.add('Mouse0');
      const kind = w.stats.modes[0];
      for (let i = 0; i < 4 && w.state !== kind; i++) { g.update(FRAME); g.input.down.delete('Mouse0'); }
      assert.equal(w.state, kind, id);
      const scheduled = cues.filter(c => c.name.startsWith('rl_'));
      const rows = [[w.stateTime, sampleAction(rig)], ...run(w, () => sampleAction(rig), () => w.state !== kind)];
      const expect = stepCues(w.stats, kind, w.stateDur);
      assert.deepEqual(scheduled.map(c => c.name), expect.map(c => c.name));
      const ev = {};
      if (kind === 'pump') {
        const p = rows.map(([t, s]) => [t, s.pump]), top = argmax(p), max = p[top][1];
        ev.pump_back = p[top][0];
        ev.pump_fwd = first(p, z => z < 0.003 * max, top)[0];
      } else if (rig.boltPivot) {
        const lift = rows.map(([t, s]) => [t, s.lift]), back = rows.map(([t, s]) => [t, s.back]);
        const lMax = Math.max(...lift.map(r => r[1])), top = argmax(back), bMax = back[top][1];
        ev.bolt_up = first(lift, a => a > 0.9 * lMax)[0];
        ev.bolt_back = back[top][0];
        ev.bolt_fwd = first(back, z => z < 0.003 * bMax, top)[0];
        ev.bolt_down = first(lift, a => a < 0.003 * lMax, argmax(lift))[0];
      } // M24 draws no bolt: its cycle is only the gun's roll, sharing the AWM's marks.
      for (const [i, c] of expect.entries()) if (c.event in ev) check(id, kind, c.event, scheduled[i], ev[c.event]);
    }
  }
  console.log('event timing (s): weapon type event | old cue | new cue | visual frame');
  for (const r of table) console.log(`${r.id.padEnd(6)} ${r.type.padEnd(5)} ${r.event.padEnd(9)} | ${r.old ?? '-'} | ${r.cue.toFixed(3)} | ${r.visual.toFixed(3)} (frame ${Math.round(r.visual * 60)})`);
});

function sampleAction(rig) {
  return { pump: rig.pump ? rig.pump.position.z - rig.pumpHome.z : 0,
    lift: rig.boltPivot?.rotation.z ?? 0, back: rig.boltPivot ? rig.boltPivot.position.z - rig.boltHome.z : 0 };
}
function check(id, type, event, cue, visual) {
  const hit = hitOf(cue);
  table.push({ id, type, event, cue: hit, visual });
  assert(Math.abs(hit - visual) <= FRAME + 1e-6, `${id} ${type} ${event}: sound ${hit.toFixed(3)} s, frame ${visual.toFixed(3)} s`);
}

test('cues never start late: each file has room for its lead-in on every magazine and pump', () => {
  for (const id of Object.keys(WEAPONS)) {
    for (const magazine of [null, 'extmag', 'fastmag']) {
      const w = g.inventory[ids.indexOf(id)];
      if (!w || (magazine && !WEAPONS[id].attachments.includes(magazine))) continue;
      w.setLoadout({ ...WEAPONS[id].defaults, magazine }, true);
      const s = w.stats;
      const all = s.tube ? [...stepCues(s, 'shell', s.shellReload), ...stepCues(s, 'pump', 60 / s.rpm)]
        : [...reloadCues(s, 'tac', s.tacReload), ...reloadCues(s, 'empty', s.emptyReload), ...(s.boltTime ? stepCues(s, 'bolt', s.boltTime) : [])];
      for (const c of all) assert(c.when > 0 && c.at > c.when, `${id} ${magazine} ${c.name} starts late`);
      w.setLoadout(WEAPONS[id].defaults, true);
    }
  }
});

test('cancelled reloads emit no later cues', () => {
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot);
    for (let i = 0; i < 90; i++) g.update(FRAME);
    w.ammo = 0;
    cues.length = 0;
    assert(w.reload());
    const a = [...cues];
    assert(a.length >= 1 && a.every(c => c.live()));
    // Halfway through the first step: everything still pending is dropped by the cancel.
    for (let i = 0; i < 15; i++) g.update(FRAME);
    w.cancelReload();
    assert.equal(w.state, 'idle', id);
    assert(a.every(c => !c.live()), id + ' kept a cue after the cancel');
    // A new reload straight away does not revive the old cues.
    w.ammo = 0;
    assert(w.reload());
    assert(a.every(c => !c.live()), id + ' revived a cancelled cue');
    const b = cues.slice(a.length);
    assert(b.length && b.every(c => c.live()));
    // Switching weapon, dying or ending the match also drops them.
    g.currentWeapon = g.inventory[(slot + 1) % ids.length];
    assert(b.every(c => !c.live()));
    g.currentWeapon = w;
    assert(b.every(c => c.live()));
    w.cancelReload();
  }
});

// ---------------------------------------------------------------- loudness
const dir = new URL('../../public/assets/audio/foley/reload/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir)));
const db = x => 20 * Math.log10(x);

test('the bank holds three takes per family and event, with the transient at its lead-in', () => {
  const files = foleyFiles();
  assert.equal(files.length, (Object.values(BANK).flat().length + 1) * VARIANTS);
  assert.deepEqual(manifest.pre, PRE);
  assert.deepEqual(manifest.preFamily, PRE_FAMILY);
  for (const [, url] of files) {
    const key = url.split('/').pop().replace('.ogg', '');
    const m = manifest.files[key];
    assert(m && existsSync(new URL(key + '.ogg', dir)), key);
    const [fam, ...ev] = key.replace(/_\d$/, '').split('_');
    const pre = fam === 'pouch' ? PRE.pouch : preOf(fam, ev.join('_'));
    assert(Math.abs(m.hit - pre) <= 0.01, `${key}: transient at ${m.hit} s, lead-in ${pre} s`);
  }
});

test('loudness: reloads sit just under the shot and clear of the bus limiter', () => {
  for (const [key, m] of Object.entries(manifest.files)) {
    const [fam, ...rest] = key.replace(/_\d$/, '').split('_');
    const event = fam === 'pouch' ? 'pouch' : rest.join('_');
    const gain = GAIN[event];
    assert(m.peak <= -0.99, `${key} peak ${m.peak}`);
    // At the default 0.8 master a cue peaks at -4.8 dBFS or less: at most ~1 dB into the limiter's -6 dBFS knee.
    assert(m.peak + db(gain) <= -2.8, `${key} cue peak ${m.peak + db(gain)}`);
    // The main impacts: 50 ms RMS 2-8 dB under the first-person shot (-10 to -14.5 dBFS). Old foley sat 10-15 dB under.
    const level = m.rms50 + db(gain);
    if (['seat', 'rack_fwd', 'release', 'slide', 'pump_fwd', 'bolt_fwd'].includes(event)) assert(level >= -20.5 && level <= -12.5, `${key} ${level}`);
    else assert(level >= -25 && level <= -12.5, `${key} ${level}`);
  }
});

const ffmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
test('loudness of the decoded files and of whole reloads', { skip: !ffmpeg && 'ffmpeg not installed' }, () => {
  const decode = path => {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', '48000', '-'], { maxBuffer: 1 << 26 });
    return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  };
  const files = new Map(foleyFiles().map(([, url]) => [url, decode(new URL(url.replace('./assets/audio/foley/reload/', ''), dir).pathname)]));
  for (const [url, x] of files) {
    const key = url.split('/').pop().replace('.ogg', '');
    const peak = x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    assert(Math.abs(db(peak) - manifest.files[key].peak) < 0.05, key);
  }
  // Every reload played with its loudest takes stays at or under +3.2 dBFS before the master, overlaps included.
  // The level trims (TRIM_DB) lift the peakiest takes (crest 15-21 dB) to the median loudness: at the 0.8 master the
  // worst transient goes about 7 dB into the bus limiter for its first milliseconds, and no further.
  for (const id of ids) {
    const s = g.inventory[ids.indexOf(id)].stats;
    const runs = s.tube ? [stepCues(s, 'shell', s.shellReload), stepCues(s, 'pump', s.rackTime + 0.15)]
      : [reloadCues(s, 'tac', s.tacReload), reloadCues(s, 'empty', s.emptyReload)];
    for (const run of runs) {
      const mix = new Float32Array(48000 * 6);
      for (const c of run) {
        const takes = foleyFiles().filter(([name]) => name === c.name).map(([, url]) => files.get(url));
        const x = takes.reduce((a, b) => (Math.max(...a.map(Math.abs)) > Math.max(...b.map(Math.abs)) ? a : b));
        const o = Math.round(c.when * 48000);
        for (let i = 0; i < x.length; i++) mix[o + i] += x[i] * c.volume;
      }
      const peak = mix.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
      assert(db(peak) <= 3.2, `${id}: reload peaks at ${db(peak).toFixed(1)} dBFS`);
    }
  }
});
