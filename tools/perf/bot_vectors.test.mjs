import assert from 'node:assert/strict';
import test from 'node:test';
import { Bot } from '../../src/game/bots/Bot.js';

test('perception reuses local vectors without moving stored points or mixing contacts', () => {
  const checks = [];
  const game = { time: 1, mode: { teams: true }, physics: {
    lineOfSight(a, b) {
      checks.push([a.toArray(), b.toArray()]);
      return checks.length % 2 === 0; // Exercise both samples for each actor.
    },
  } };
  const observer = new Bot(game, 0), a = new Bot(game, 1), b = new Bot(game, 1);
  game.actors = [observer, a, b];
  for (const actor of game.actors) actor.alive = true;
  observer.position.set(2, 0.1, 1);
  a.position.set(-1, 0.4, -8); a.crouch = 0.8;
  b.position.set(4, 0, -6); b.jumpY = 0.7;
  const eye = observer.eye, previous = [a.head, a.center, b.head, b.center];
  const expected = previous.map(v => [eye.toArray(), v.toArray()]);
  // Other actor types may expose stable points instead of allocating per read.
  const other = { alive: true, team: 1, position: b.position.clone(),
    center: Object.freeze(b.center), head: Object.freeze(b.head) };
  for (const targets of [[a, b], [other, a], [b, a]]) {
    game.actors = [observer, ...targets];
    checks.length = 0;
    observer.perceive(0.12);
    assert.deepEqual(checks, targets.flatMap(t => [t.head, t.center].map(p => [observer.eye.toArray(), p.toArray()])));
    for (const target of targets) assert(observer.memory.get(target).lastPos.equals(target.position));
  }
  for (const actor of game.actors) {
    actor.position.addScalar(2);
    actor.eye.setScalar(0); actor.head.setScalar(0); actor.center.setScalar(0);
  }
  observer.perceive(0.12);
  assert.deepEqual(previous.map(v => [eye.toArray(), v.toArray()]), expected);
});
