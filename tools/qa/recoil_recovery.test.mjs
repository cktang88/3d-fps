import assert from 'node:assert/strict';
import test from 'node:test';
import { AimRecoil } from '../../src/game/weapons/Recoil.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

test('every profile retains a share of a single kick after automatic recovery', t => {
  t.mock.method(Math, 'random', () => 0.5);
  for (const [id, def] of Object.entries(WEAPONS)) {
    const w = new Weapon(id, def.defaults);
    w.adsT = 1;
    const [shot] = w.update(0, { aim: true, firePressed: true });
    const expected = 1 - def.rc.recS;
    assert(expected > 0.05 && expected < 0.3, id);
    for (const hz of [10, 30, 60, 144]) {
      const aim = new AimRecoil();
      aim.add(shot.pitch, shot.yaw);
      let pitch = 0;
      for (let i = 1; i <= 3 * hz; i++) {
        pitch += aim.update(1 / hz, w, i / hz).dp;
        if (i === Math.ceil(0.1 * hz)) assert(pitch > shot.pitch * 0.95, id);
      }
      assert(Math.abs(pitch - shot.pitch * expected) < 1e-5, id);
    }
  }
});

test('a new string suspends recovery and mouse movement is counted only once', () => {
  const w = new Weapon('ak', {});
  const aim = new AimRecoil();
  aim.add(0.1, -0.04);
  aim.update(0.2, w, 0.2);
  const { retP, retY } = aim;
  assert(retP > 0.01 && retY < -0.005);
  aim.add(0.1, -0.04);
  aim.look(-0.01, 0.005);
  aim.update(0.09, w, 0.09);
  assert.equal(aim.retP, retP - 0.01);
  assert.equal(aim.retY, retY + 0.005);
  assert.equal(aim.accP, 0.1);
  assert.equal(aim.accY, -0.04);
  aim.look(-0.2, 0.1);
  assert.equal(aim.accP + aim.retP, 0);
  assert.equal(aim.accY + aim.retY, 0);
  assert(aim.update(1, w, 1.09).dp >= 0);
});
