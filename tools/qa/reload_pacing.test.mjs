import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { Character } from '../../src/game/bots/Character.js';
import { computeStats, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

// Previous tactical and empty durations in seconds.
const previous = {
  m4: [2.1, 2.7], ak: [2.3, 2.9], scar: [2.2, 2.75], mp5: [1.9, 2.5],
  vss: [2.1, 2.6], m24: [2.6, 3.2], awm: [2.8, 3.6], rpk: [4.2, 4.8],
  p226: [1.35, 1.75], m1911: [1.45, 1.85],
};
function checkPace(seconds, before, label) {
  const ratio = seconds / before;
  assert(ratio >= 1.10 && ratio <= 1.15, label + ' duration ' + seconds);
}

const ids = [...Object.keys(previous), 'm870'];
const { g, equip } = await inputFixture(ids);
const cues = [];
g.audio.click = () => {};
g.audio.play = (name, options) => cues.push({ name, ...options });
for (const w of g.inventory) g._wireWeapon(w);

test('the reload clock drives the first-person pose, sound cues and cancellation boundary', () => {
  assert.deepEqual(ids.slice().sort(), Object.keys(WEAPONS).sort());
  for (const [slot, id] of Object.keys(previous).entries()) {
    const w = equip(slot);
    w.update(w.stats.equip, {});
    for (const [i, field] of ['tacReload', 'emptyReload'].entries()) {
      const duration = w.stats[field], empty = field === 'emptyReload';
      checkPace(duration, previous[id][i], id + ' ' + field);
      for (const magazine of ['fastmag', 'extmag']) {
        if (!w.stats.attachments.includes(magazine)) continue;
        const adjusted = computeStats(id, { magazine })[field];
        assert.equal(adjusted, magazine === 'fastmag' ? duration * 0.75 : duration + 0.3);
      }
      const ammo = empty ? 0 : w.stats.mag - 2, reserve = w.reserve;
      w.ammo = ammo;
      cues.length = 0;
      assert(w.reload());
      assert.equal(w.stateDur, duration);
      const phases = empty ? [0.18, 0.68, 0.86] : [0.18, 0.68];
      assert.deepEqual(cues.map(c => c.when), phases.map(t => t * duration));
      assert(cues.every(c => c.actionActive()));
      w.update(0.799 * duration, {});
      g.update(0);
      assert(Math.abs(g.viewmodel.reloading.progress - 0.799) < 1e-8);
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
      assert.equal(cues.length, i);
      assert.equal(w.ammo, i);
    }
    w.update(duration / 4 + 1e-8, {});
    assert.equal(w.ammo, i + 1);
    assert.equal(cues[i].name, 'shotgun_shell');
  }
  assert.equal(w.state, 'idle');
  w.ammo -= 2;
  assert(w.reload());
  w.update(w.stateDur, {});
  w.update(w.stateDur * 0.99, {});
  w.cancelReload();
  assert.equal(w.ammo, w.stats.mag - 1);
  assert.equal(cues.length, w.stats.mag + 1);

  // The optional closing motion starts only after the last step has completed.
  w.chambered = false;
  assert(w.reload());
  w.update(w.stateDur, {});
  assert.equal(w.state, 'pump');
  checkPace(w.stateDur, 0.65, 'tube closing motion');
  assert.equal(cues.at(-1).name, 'shotgun_pump');
  w.update(w.stateDur, {});
  assert(w.chambered && w.state === 'idle');
});
