import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Ballistics, applySpread } from '../../src/game/Ballistics.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { characterTemplate } from './character_fixture.mjs';

test('magnified AK groups widen from shot two against the standing Depot model', async t => {
  const rig = (await characterTemplate()).instance(1);
  const bot = { alive: true, position: new Vector3(), velocity: new Vector3(), yaw: Math.PI, pitch: 0,
    crouch: 0, center: new Vector3(0, 1.1, 0), getHitboxes: () => rig.hitboxes(bot) };
  rig.stanceYaw = -0.42;
  rig.gaitPhase = 0.3;
  rig.onSpawn(bot);
  for (let i = 0; i < 60; i++) rig.update(1 / 60, bot);
  const chest = bot.getHitboxes()[1].b.clone();
  let hits, seed;
  const player = {};
  const sim = new Ballistics({ mode: {}, player, actors: [bot], bots: [], physics: { raycast: () => null },
    effects: { impact() {} }, onActorHit() { hits++; } });
  const w = new Weapon('ak', { ...WEAPONS.ak.defaults, optic: 'acog' });
  w.adsT = 1;
  const shots = w.update(0, { aim: true, fire: true, firePressed: true });
  for (let i = 0; i < 16; i++) shots.push(...w.update(1 / 60, { aim: true, fire: true }));
  assert.equal(shots.length, 3);

  // Replay the same spread samples at fixed aim to isolate bloom from view motion.
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const rate = (distance, shot) => {
    seed = 0x98642;
    hits = 0;
    const eye = new Vector3(0, 1.62, distance);
    const aim = chest.clone().sub(eye).normalize();
    const count = 4096;
    for (let i = 0; i < count; i++) {
      const b = sim.fire(player, eye, applySpread(aim, shot.spread), w.stats);
      for (let frame = 0; frame < 30 && !b.dead && b.travelled < distance + 2; frame++) sim.update(1 / 60);
      sim.bullets.length = 0;
    }
    return hits / count;
  };
  const near = shots.map(shot => rate(12, shot));
  const far = shots.map(shot => rate(50, shot));
  const gripRates = ['agrip', 'vgrip'].map(underbarrel => {
    const equipped = new Weapon('ak', { ...w.stats.att, underbarrel });
    equipped.adsT = 1;
    const [shot] = equipped.update(0, { aim: true, firePressed: true });
    return rate(50, shot);
  });
  t.diagnostic(JSON.stringify({ near, far, gripRates }));
  // Chest hits stay near certain across a room; at 50 m about one tap in three lands.
  assert(near[0] > 0.98 && near.every(rate => rate > 0.9));
  assert(far[0] > 0.26 && far[0] < 0.37);
  assert(far[1] < far[0] - 0.04 && far[2] < far[1] - 0.03);
  assert(gripRates[0] > far[0] + 0.04 && gripRates[1] > gripRates[0] + 0.03);
  assert(gripRates[1] < 0.7);
});

test('grips improve aimed precision without changing hip spread or granting perfect groups', () => {
  for (const [id, def] of Object.entries(WEAPONS)) {
    const base = new Weapon(id, {}).stats;
    for (const underbarrel of ['vgrip', 'agrip']) {
      if (!def.attachments.includes(underbarrel)) continue;
      const equipped = new Weapon(id, { underbarrel }).stats;
      assert.equal(equipped.hipSpread, base.hipSpread);
      assert(equipped.adsSpread > 0.7 * base.adsSpread && equipped.adsSpread < 0.9 * base.adsSpread, id);
      if (underbarrel === 'vgrip') assert(equipped.vRecoilMul < base.vRecoilMul, id);
      else assert(equipped.hRecoilMul < base.hRecoilMul, id);
    }
  }
});
