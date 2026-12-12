// node tools/qa/crowded_stairs_traversal.mjs
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { MOVE } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { level, nav, physics } = game;
Object.assign(game, { time: 0, player: { position: new Vector3() }, actors: [], mode: { teams: true }, audio: { footstep() {} } });
const landings = new Map([[4, [-16.4, 4, -46.1]], [3.4, [8, 3.4, 41.5]], [4.2, [-48, 4.2, -39.8]], [1.2, [14.65, 1.2, -24.5]]]);
const routes = [];
for (const { name, start, top, ramp } of level.stairsAudit) {
  if (ramp) continue;
  routes.push({ name, start, end: landings.get(top), limit: 9 });
  // Meet while rounding the rail on the upper landing.
  if (top === 3.4) routes.push({ name: 'Office gallery', start, end: [4.8, 3.4, 35], limit: 14 });
}
assert.equal(routes.length, 5);

// Reuse one agent to catch radius changes that leak through a floor or persist
// after leaving a flight. The aisle under the open stairs is a separate route.
function checkRadius() {
  const bot = new Bot(game, 0);
  function sample(p, expected) {
    const point = nav.closest(p);
    assert(point && point.distanceTo(p) < 0.5, 'missing surface at ' + p.toArray());
    bot.agent ??= nav.addAgent(point);
    bot.spawn(point, 0);
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    bot.update(1 / 60);
    assert(Math.abs(bot.agent.radius - expected) < 0.001, 'unexpected crowd radius at ' + point.toArray());
  }
  for (const s of level.footSurfaces.filter(s => s.steps && s.width < 2)) {
    const along = s.run * 0.8;
    const on = new Vector3(s.x + s.dx * along, s.y + 0.8 * s.rise, s.z + s.dz * along);
    sample(on, 0.36);
    sample(on.clone().setY(s.y), 0.4);
  }
  sample(new Vector3(8, 3.4, 41.5), 0.4);
}

// Leave the bottom step clear when testing rails. Use the full standing
// capsule for bot pairs, including the two hemispheres on different steps.
const center = new Vector3(), rotation = { x: 0, y: 0, z: 0, w: 1 };
const torso = new physics.R.Capsule((MOVE.standHeight - 0.3) / 2 - MOVE.radius, MOVE.radius);
const world = groups(0xffff, G.WORLD);
function checkRails(p, label) {
  center.copy(p).y += (MOVE.standHeight + 0.3) / 2;
  let blocked = false;
  physics.world.intersectionsWithShape(center, rotation, torso, (other) => {
    blocked = other.contactShape(torso, center, rotation, 0)?.distance < -0.035;
    return !blocked;
  }, undefined, world);
  if (blocked) throw Error(label + ' clipped scenery at ' + p.toArray());
}

function cross({ name, start, end, limit }, hz, delay) {
  const label = name + ' at ' + hz + ' Hz, offset ' + delay;
  const dt = 1 / hz;
  const points = [start, end].map(coords => {
    const stop = new Vector3(...coords), point = nav.closest(stop);
    assert(point && point.distanceTo(stop) < 0.6, label + ' missing route at ' + coords);
    return point;
  });
  nav.resetCrowd();
  // Equal walking speeds for a symmetric head-on pass, mixed speeds for staggered starts.
  let seed = delay === 0 ? 1 : 777;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bots = game.bots = game.actors = points.map((from, i) => {
    const bot = new Bot(game, 0), to = points[1 - i];
    bot.agent = nav.addAgent(from);
    bot.spawn(from, Math.atan2(from.x - to.x, from.z - to.z));
    // Keep both opposing destinations fixed, even when avoidance stalls.
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    return bot;
  });
  const arrived = [false, false];
  for (let frame = 0; frame < limit * hz; frame++) {
    game.time += dt;
    for (const [i, bot] of bots.entries()) {
      const to = points[1 - i];
      if (frame * dt >= (i ? delay : -delay)) bot.moveTarget = to;
      const y = bot.position.y;
      bot.update(dt);
      checkRails(bot.position, label);
      assert(Math.abs(y - bot.position.y) <= 4 * dt + 1e-5, label + ' abrupt height change');
      arrived[i] ||= bot.position.distanceTo(to) < 0.45;
    }
    nav.update(dt);
    const a = bots[0].position, b = bots[1].position;
    const gap = Math.max(0, Math.abs(a.y - b.y) - (MOVE.standHeight - 2 * MOVE.radius));
    assert(Math.hypot(a.x - b.x, gap, a.z - b.z) >= 2 * MOVE.radius, label + ' bots overlapped');
    if (arrived[0] && arrived[1]) return;
  }
  assert.fail(label + ' stalled at ' + bots.map(bot => bot.position.toArray().join(',')).join(' and '));
}

const random = Math.random;
try {
  checkRadius();
  for (const hz of [30, 60, 120]) {
    for (const route of routes) for (const delay of [0, -0.5, 0.5]) cross(route, hz, delay);
    console.log(routes.length * 3, 'opposing stair and landing crossings passed at', hz, 'Hz.');
  }
} finally { Math.random = random; }
