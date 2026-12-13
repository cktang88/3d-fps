// node --test tools/qa/class_balance_motion.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Ballistics, applySpread } from '../../src/game/Ballistics.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS, bodyTTK, computeStats } from '../../src/game/weapons/WeaponDefs.js';

const stats = (id, changes) => computeStats(id, { ...WEAPONS[id].defaults, ...changes });
const automatic = ['mp5', 'vss', 'ak', 'm4', 'rpk', 'scar'];

// Resolve an unobstructed hit through the same distance, multiplier and rounding path as a match.
function hit(stats, distance, part = 'torso') {
  let amount;
  const sim = new Ballistics({ effects: { impact() {} }, onActorHit(_, damage) { amount = damage; } });
  sim._applyActorHit({ stats, travelled: distance - 1, dmgMul: 1 },
    { distance: 1, hitbox: { part, mult: 1 } }, new Vector3(1, 0, 0));
  return amount;
}

// Press again as soon as the current mode permits. Spread is deterministic before
// sampling a direction. Ignore aim error and flight time for first-to-last hit timing.
function sequence(id, count, { aim = true, crouched = false, hz = 1000 } = {}) {
  const w = new Weapon(id, WEAPONS[id].defaults);
  const shots = [];
  w.adsT = aim ? 1 : 0;
  for (let frame = 0; shots.length < count && frame <= 3 * hz; frame++) {
    const dt = frame ? 1 / hz : 0;
    const press = !w.burstLeft && w.cooldown <= dt;
    const input = { fire: w.mode === 'auto' || press, firePressed: press, aim, crouched };
    for (const shot of w.update(dt, input)) shots.push({ ...shot, ms: 1000 * frame / hz });
  }
  assert.equal(shots.length, count, id);
  return shots;
}

test('Gunsmith body TTK agrees with rounded hits and default-mode cadence for every model', () => {
  for (const id of Object.keys(WEAPONS)) {
    const s = stats(id);
    for (const distance of [8, 25, 50]) {
      const label = `${id} at ${distance} m`;
      const estimate = bodyTTK(s, distance);
      const shots = sequence(id, estimate.shots);
      const perShot = shots[0].pellets * hit(s, distance);
      assert.ok((shots.length - 1) * perShot < 100 && shots.length * perShot >= 100, label);
      // Semi-auto cooldown is rounded up to a simulation tick for each press.
      assert.ok(Math.abs(shots.at(-1).ms - estimate.ms) <= shots.length, label);
    }
  }
});

test('the fastest repeat-fire class changes across Depot distances', () => {
  for (const [id, distances] of Object.entries({
    mp5: [8, 12, 15], vss: [16], ak: [18, 20], m4: [23, 25, 28], rpk: [31, 34], scar: [38, 45, 50, 70],
  })) {
    for (const distance of distances) {
      const times = automatic.map(key => [key, bodyTTK(stats(key), distance).ms]);
      const best = times.filter(([, ms]) => ms === Math.min(...times.map(([, ms]) => ms)));
      assert.deepEqual(best.map(([key]) => key), [id], `${distance} m: ${JSON.stringify(times)}`);
    }
  }
  assert.ok(bodyTTK(stats('vss'), 12).ms < bodyTTK(stats('ak'), 12).ms);
  assert.ok(bodyTTK(stats('mp5'), 25).ms > bodyTTK(stats('m4'), 25).ms + 100);
  assert.ok(bodyTTK(stats('vss'), 50).ms > bodyTTK(stats('scar'), 50).ms + 100);
});

test('range upgrades move the crossover without granting distant one-burst body kills', () => {
  const extended = { barrel: 'longbarrel' };
  assert.ok(bodyTTK(stats('m4', extended), 32).shots < bodyTTK(stats('m4'), 32).shots);
  for (const loadout of [{}, extended]) {
    const rifle = stats('scar', loadout);
    assert.ok(hit(rifle, 8) * rifle.burst < 100);
    for (const distance of [55, 70, 110]) {
      assert.equal(bodyTTK(rifle, distance).shots, 4);
      assert.ok(hit(rifle, distance, 'head') + 2 * hit(rifle, distance) < 100);
      for (const id of automatic.filter(key => key !== 'scar')) {
        assert.ok(bodyTTK(stats(id, loadout), distance).shots >= 5, id);
      }
    }
  }
});

test('SMGs have tighter hip spread, the battle rifle leads aimed groups and the braced LMG sustains them', () => {
  for (const hz of [30, 60, 120]) {
    const first = (id, aim) => sequence(id, 1, { hz, aim })[0].spread;
    const fourth = id => sequence(id, 4, { hz }).at(-1).spread;
    for (const id of ['mp5', 'vss']) assert.ok(first(id, false) < first('m4', false));
    assert.ok(first('scar', false) > first('m4', false));
    assert.ok(fourth('scar') < fourth('m4') && fourth('m4') < fourth('mp5'));
    const sustained = id => sequence(id, 10, { hz, crouched: true }).at(-1).spread;
    assert.ok(sustained('rpk') < sustained('scar'));
  }
});

test('standing SMG taps stay tight across a room and diverge across the courtyard', t => {
  // Sample the edge of the actual spread disc. Isolate dispersion from gravity and aim movement.
  t.mock.method(Math, 'random', () => 1 - Number.EPSILON);
  const radius = (shot, distance) => {
    const dir = applySpread(new Vector3(0, 0, -1), shot.spread);
    return Math.hypot(dir.x, dir.y) * distance / -dir.z;
  };
  for (const hz of [30, 60, 120]) {
    const [first, second, third, fourth] = sequence('mp5', 4, { hz });
    assert(radius(first, 12) > 0.15 && radius(first, 12) < 0.17);
    assert(radius(first, 50) > 0.65 && radius(first, 50) < 0.71);
    assert(second.spread > first.spread);
    assert(third.spread > second.spread);
    assert(fourth.spread > third.spread);
    const marksman = sequence('vss', 1, { hz })[0];
    assert(radius(marksman, 50) > 0.51 && radius(marksman, 50) < 0.57);
    assert(marksman.spread > sequence('m4', 1, { hz })[0].spread);
    for (const id of ['mp5', 'vss']) {
      const w = new Weapon(id, WEAPONS[id].defaults);
      w.adsT = 1;
      const tap = () => w.update(0, { aim: true, firePressed: true })[0];
      const opening = tap();
      for (let i = 0; i < hz / 3; i++) w.update(1 / hz, { aim: true });
      assert.equal(tap().spread, opening.spread);
    }
  }
});
