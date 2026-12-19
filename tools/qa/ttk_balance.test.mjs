// node --test tools/qa/ttk_balance.test.mjs
// SMGs win close, ARs win far (body TTK, default loadouts; class_balance_motion.mjs ties bodyTTK to the real
// damage, rounding and fire-cadence paths). Reference: SMGs in BF / CoD out-trade ARs inside about 15 m by
// 10-25 % (MWIII: Lachmann Sub 0.38 s against the MCW's 0.42 s) and lose past mid range.
import assert from 'node:assert/strict';
import test from 'node:test';
import { WEAPONS, bodyTTK, computeStats } from '../../src/game/weapons/WeaponDefs.js';

const stats = id => computeStats(id, WEAPONS[id].defaults);
const ms = (id, distance) => bodyTTK(stats(id), distance).ms;
const ARS = ['m4', 'ak', 'scar'];

test('SMGs kill faster than every AR within 15 m', () => {
  for (const distance of [2, 5, 8, 10, 12, 15]) {
    for (const ar of ARS) {
      // The MP5 clearly: at least 15 % under each rifle.
      assert(ms('mp5', distance) <= 0.85 * ms(ar, distance), `mp5 vs ${ar} at ${distance} m`);
      // The VSS (9x39, slow and heavy) at least matches them.
      assert(ms('vss', distance) <= ms(ar, distance), `vss vs ${ar} at ${distance} m`);
    }
    // Not lightning fast: no more than 25 % under the quickest rifle.
    const best = Math.min(...ARS.map(ar => ms(ar, distance)));
    assert(ms('mp5', distance) >= 0.75 * best, `mp5 at ${distance} m`);
  }
});

test('every AR kills faster than both SMGs from 30 m out', () => {
  for (const distance of [30, 40, 50]) {
    for (const ar of ARS) for (const smg of ['mp5', 'vss']) {
      assert(ms(ar, distance) < ms(smg, distance), `${ar} vs ${smg} at ${distance} m`);
    }
  }
});
