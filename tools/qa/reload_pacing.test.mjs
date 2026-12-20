import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { Character } from '../../src/game/bots/Character.js';
import { computeStats, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { reloadCues, stepCues } from '../../src/game/weapons/ReloadCues.js';
import { inputFixture } from './input_fixture.mjs';

function checkPace(seconds, before, label) {
  const ratio = seconds / before;
  assert(ratio >= 1.10 && ratio <= 1.15, label + ' duration ' + seconds);
}

const ids = Object.keys(WEAPONS);
const { g, equip } = await inputFixture(ids);
const { Menu } = await import('../../src/ui/Menu.js');
const cues = [];
g.audio.click = () => {};
g.audio.play = (name, options) => cues.push({ name, ...options });
for (const w of g.inventory) g._wireWeapon(w);

test('reload time scales with class and magazine size', () => {
  // Keep the earlier pacing pass on the specialist classes.
  for (const [id, [tac, empty]] of Object.entries({
    m24: [2.6, 3.2], awm: [2.8, 3.6], rpk: [4.2, 4.8], p226: [1.35, 1.75], m1911: [1.45, 1.85],
  })) {
    checkPace(WEAPONS[id].tacReload, tac, id + ' tactical');
    checkPace(WEAPONS[id].emptyReload, empty, id + ' empty');
  }
  for (const field of ['tacReload', 'emptyReload']) {
    const duration = (id, magazine) => computeStats(id, { magazine })[field];
    // SMGs reload only slightly faster than the ARs (0.05-0.4 s), not in pistol time. Reference timings put the MP5
    // level with or slower than an AR (CoD wiki: MP5K 2.53 / 3.03 s against the M4A1's 2.03 / 2.36 s); its curved
    // magazine and closed bolt mean an empty reload is the HK slap (lock the cocking handle, change the magazine,
    // slap it down) instead of a bolt release. The VSS rocks in an AK-style magazine and works an AK-style handle.
    // The 0.45 / 0.25 s minimum gaps of the earlier pass made both read as instant next to the rifles.
    for (const id of ['m4', 'ak', 'scar']) {
      for (const smg of ['mp5', 'vss']) {
        const gap = duration(id) - duration(smg);
        assert(gap >= 0.05 && gap <= 0.4, `${id} - ${smg} ${field} ${gap}`);
      }
      // With only a small edge left, a 20 % slower extended magazine gives it up.
      assert(duration('mp5', 'extmag') > duration(id), id);
    }
    for (const id of ['p226', 'm1911']) assert(duration(id) < duration('mp5'));
    for (const id of ids.filter(id => id !== 'rpk' && !WEAPONS[id].tube)) {
      assert(duration('rpk') > duration(id, 'extmag'), id);
    }
  }
  const mixed = computeStats('vss', { optic: 'fastmag', muzzle: 'fastmag', magazine: 'extmag' });
  assert.equal(mixed.att.optic, WEAPONS.vss.fixedOptic);
  assert.equal(mixed.emptyReload, WEAPONS.vss.emptyReload * 1.2);
});

test('standard, extended and fast magazines share a clock across both poses, audio and cancellation', () => {
  const bot = { weaponObj: { matrixWorld: new Matrix4() }, gripLocal: new Vector3(), buttLocal: new Vector3(),
    boreY: 0, _pouch: out => out.set(1, 0, 0) };
  for (const [slot, id] of ids.entries()) {
    if (WEAPONS[id].tube) continue;
    for (const magazine of [null, 'extmag', 'fastmag']) {
      if (magazine && !WEAPONS[id].attachments.includes(magazine)) continue;
      g.inventory[slot].setLoadout({ ...WEAPONS[id].defaults, magazine }, true);
      checkReload(slot, id, magazine);
    }
  }

  function checkReload(slot, id, magazine) {
    const w = equip(slot);
    w.update(w.stats.equip, {});
    const scale = magazine === 'fastmag' ? 0.75 : magazine === 'extmag' ? 1.2 : 1;
    assert.equal(w.stats.mag, Math.round(WEAPONS[id].mag * (magazine === 'extmag' ? 1.5 : 1)));
    const loadout = { primary: 'm4', secondary: 'p226', [w.stats.slot]: id, attachments: { [id]: { magazine } } };
    const html = Menu.prototype.gunsmithHtml.call({ gsWeapon: id, s: { loadout } });
    const shown = label => html.split('<span>' + label + '</span>')[1].split('</span>')[0];
    assert(shown('ADS spread').endsWith(w.stats.adsSpread.toFixed(2) + '°'));
    assert(w.stats.tacReload < w.stats.emptyReload);
    for (const field of ['tacReload', 'emptyReload']) {
      const duration = w.stats[field], empty = field === 'emptyReload';
      assert.equal(duration, WEAPONS[id][field] * scale);
      assert(shown(empty ? 'Empty reload' : 'Tac reload').endsWith(duration.toFixed(2) + 's'));
      const ammo = empty ? 0 : w.stats.mag - 2, reserve = w.reserve;
      w.ammo = ammo;
      cues.length = 0;
      assert(w.reload());
      assert.equal(w.stateDur, duration);
      // The cues follow the live rig's choreography (tools/qa/reload_cues.test.mjs checks them against the frames).
      const rig = g.viewmodel.rig, action = rig.sidearm ? null : g.viewmodel._emptyAction(rig);
      const expected = reloadCues(w.stats, empty ? 'empty' : 'tac', duration, { sidearm: !!rig.sidearm, action });
      assert.deepEqual(cues.map(c => [c.name, c.when]), expected.map(c => [c.name, c.when]));
      assert(cues.every(c => c.actionActive()));
      w.update(0.799 * duration, {});
      g.update(0);
      assert(Math.abs(g.viewmodel.reloading.progress - 0.799) < 1e-8);
      Character.prototype._reloadHand.call(bot, { weapon: w }, new Vector3(), 1);
      assert.equal(bot._reloadT, g.viewmodel.reloading.progress);
      w.cancelReload();
      assert.equal(w.state, 'idle');
      assert.equal(w.ammo, ammo);
      assert.equal(w.reserve, reserve);
      assert(cues.every(c => !c.actionActive()));

      assert(w.reload());
      w.update(0.801 * duration, {});
      w.cancelReload();
      assert(w.reloadCommitted && w.state === 'reload');
      assert.equal(w.ammo, w.stats.mag + Number(!empty && w.stats.closedBolt));
      assert.equal(w.ammo + w.reserve, ammo + reserve);
      w.update(0.198 * duration, {});
      assert.equal(w.state, 'reload');
      w.update(0.002 * duration, {});
      assert.equal(w.state, 'idle');
    }
  }
});

test('the opening and repeated tube steps each get one bot hand arc and one audio cue', () => {
  const w = equip(ids.indexOf('m870'));
  w.update(w.stats.equip, {});
  w.ammo = 0;
  cues.length = 0;
  assert(w.reload());
  const actor = { weaponObj: { matrixWorld: new Matrix4() }, _pouch: out => out.set(1, 0, 0) };
  const hand = new Vector3();
  for (let i = 0; i < w.stats.mag; i++) {
    const duration = w.stateDur;
    checkPace(duration, i ? 0.55 : 0.8, 'tube step ' + i);
    for (const x of [0.5, 0, 0.5]) {
      w.update(duration / 4, {});
      Character.prototype._reloadHand.call(actor, { weapon: w }, hand.set(0, 0, 0), 1);
      assert(Math.abs(hand.x - x) < 1e-8, 'early hand loop on step ' + i);
      // Each step schedules its insert sound when it starts, to land as the shell enters the tube.
      assert.equal(cues.length, i + 1);
      assert.equal(w.ammo, i);
    }
    w.update(duration / 4 + 1e-8, {});
    assert.equal(w.ammo, i + 1);
    assert.equal(cues[i].name, 'rl_sg_shell');
    assert.equal(cues[i].when, stepCues(w.stats, 'shell', duration)[0].when);
  }
  assert.equal(w.state, 'idle');
  w.ammo -= 2;
  assert(w.reload());
  w.update(w.stateDur, {});
  w.update(w.stateDur * 0.99, {});
  w.cancelReload();
  assert.equal(w.ammo, w.stats.mag - 1);
  assert.equal(cues.length, w.stats.mag + 2);
  assert(!cues.at(-1).actionActive(), 'a cancelled step kept its insert sound');

  // The optional closing motion starts only after the last step has completed.
  w.chambered = false;
  assert(w.reload());
  w.update(w.stateDur, {});
  assert.equal(w.state, 'pump');
  checkPace(w.stateDur, 0.65, 'tube closing motion');
  assert.deepEqual(cues.slice(-2).map(c => c.name), ['rl_sg_pump_back', 'rl_sg_pump_fwd']);
  w.update(w.stateDur, {});
  assert(w.chambered && w.state === 'idle');
});
