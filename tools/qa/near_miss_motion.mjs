// node --test tools/qa/near_miss_motion.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';

const start = new Vector3(), forward = new Vector3(1, 0, 0);
function listener(team, x, z) {
  return {
    team, alive: true, position: new Vector3(x, -1, z), head: new Vector3(x, 0, z), cues: [],
    onSuppressed(owner, strength, dir) { this.cues.push({ owner, strength, dir }); },
  };
}

function fixture(player, bots) {
  const g = {
    player, bots, actors: [], mode: { teams: true }, sounds: [], cues: [], checks: 0,
    physics: { raycast() { g.checks++; return null; } },
    audio: { whiz(pos) { g.sounds.push(pos); } },
    onSuppressed(strength) { g.cues.push(strength); },
  };
  g.events = new Ballistics(g);
  return g;
}

test('a player event reaches nearby opponents, with no local audio or distant obstruction queries', () => {
  const p = listener(0, 0, 0), foe = listener(1, 4, 1);
  const ignored = [listener(0, 3, 1), listener(1, 3, 4), listener(1, -1, 1), listener(1, 12, 1),
    { ...listener(1, 3, 1), alive: false }];
  Object.defineProperty(ignored[1], 'head', { get() { throw Error('computed a distant head pose'); } });
  const g = fixture(p, [foe, ...ignored]);
  g.events._whiz({ owner: p }, start, forward, 10);
  assert.deepEqual(foe.cues, [{ owner: p, strength: 0.6, dir: forward }]);
  assert.ok(ignored.every(b => !b.cues.length));
  assert.equal(g.checks, 1);
  assert.equal(g.sounds.length + g.cues.length, 0);
});

test('local audio fires once, independently of later bot cues and a dead player', () => {
  const p = listener(0, 2, 1), owner = listener(1, 0, 0), bot = listener(0, 7, 1);
  const g = fixture(p, [owner, bot]), event = { owner };
  g.events._whiz(event, start, forward, 5);
  g.events._whiz(event, start, forward, 5);
  assert.equal(g.cues.length, 1);
  assert.equal(g.cues[0], 1 - 1 / 2.2);
  g.events._whiz(event, new Vector3(5, 0, 0), forward, 5);
  assert.equal(bot.cues.length, 1);
  assert.deepEqual(g.sounds, [new Vector3(2, 0, 0)]);
  p.alive = false;
  g.events._whiz({ owner }, start, forward, 10);
  assert.equal(bot.cues.length, 2);
  assert.equal(g.sounds.length, 1);
});

test('free-for-all ignores matching team IDs and excludes the event owner', () => {
  const p = listener(0, 2, 1), owner = listener(0, 1, 1), bot = listener(0, 3, 1);
  const g = fixture(p, [owner, bot]);
  g.events._whiz({ owner }, start, forward, 5);
  assert.equal(g.checks, 0);
  g.mode.teams = false;
  g.events._whiz({ owner }, start, forward, 5);
  assert.equal(g.sounds.length, 1);
  assert.equal(bot.cues.length, 1);
  assert.equal(owner.cues.length, 0);
});

for (const local of [true, false]) {
  test(`actor impact clips the event and excludes the directly hit ${local ? 'player' : 'bot'}`, () => {
    const owner = listener(0, 0, 0), victim = listener(1, 3, 0.1);
    // The listener projects before the contact, so clipping alone cannot exclude the victim.
    victim.center = new Vector3(4, 0, 0);
    victim.getHitboxes = () => [{ a: new Vector3(4, -1, 0), b: new Vector3(4, 1, 0), r: 0.3 }];
    const before = listener(1, 2, 1), after = listener(1, 6, 1);
    const g = fixture(local ? victim : owner, [local ? owner : victim, before, after]);
    g.actors.push(victim);
    let contact;
    g.events._applyActorHit = (_, hit) => { contact = hit.actor; };
    const event = g.events.fire(owner, start, forward, { velocity: 600 });
    assert.equal(contact, victim);
    assert.equal(before.cues.length, 1);
    assert.ok(before.cues[0].dir.distanceTo(event.vel.clone().normalize()) < 1e-10);
    assert.equal(after.cues.length + victim.cues.length + g.sounds.length + g.cues.length, 0);
  });
}

test('world geometry blocks the path to an ear and ends the segment at the first wall', async () => {
  const p = listener(0, 3, 1), owner = listener(1, 0, 0);
  const blocked = listener(0, 4, 1), open = listener(0, 4, -1), beyond = listener(0, 9, 1);
  const g = fixture(p, [owner, blocked, open, beyond]);
  g.physics = await Physics.create();
  g.physics.addStaticBox(new Vector3(4, 0, 0.5), new Vector3(2, 1, 0.1));
  g.physics.addStaticBox(new Vector3(8, 0, 0), new Vector3(0.1, 1, 2));
  g.physics.step(1 / 60);
  let impacts = 0;
  g.onBulletImpact = () => impacts++;
  g.events.fire(owner, start, forward, { velocity: 600 });
  assert.equal(impacts, 1);
  assert.equal(open.cues.length, 1);
  assert.equal(blocked.cues.length + beyond.cues.length + g.sounds.length + g.cues.length, 0);
});
