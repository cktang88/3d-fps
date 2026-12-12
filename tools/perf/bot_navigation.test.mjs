import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { init, importNavMesh, Raw } from '@recast-navigation/core';
import { Bot } from '../../src/game/bots/Bot.js';
import { Navigation } from '../../src/game/bots/Navigation.js';

async function loadNavigation(t) {
  await init();
  const data = await readFile(new URL('../../public/assets/nav/level.bin', import.meta.url));
  const nav = new Navigation({});
  nav._init(importNavMesh(new Uint8Array(data)).navMesh);
  t.after(() => {
    nav._destroyCrowd();
    // The standalone level query owns its underlying Detour query too.
    nav.query.destroy();
    Raw.destroy(nav.query.raw);
    Raw.destroy(nav.query.defaultFilter.raw);
    nav.navMesh.destroy();
  });
  return nav;
}

const blocks = type => Object.keys(Raw.Module.getCache(type)).length;

test('changing bot speed and radius reuses Detour agent parameters', async t => {
  const nav = await loadNavigation(t);
  const bot = new Bot({ nav, time: 0, mode: {} }, 0);
  const point = nav.closest({ x: 0, y: 0, z: 4 });
  const agent = bot.agent = nav.addAgent(point);
  bot.spawn(point, 0);
  bot.thinkTimer = bot.perceiveTimer = Infinity;
  bot.goal = 'investigate';

  // The first read wraps the agent's own parameter block. Any additional
  // entries after the loop represent WASM allocations held by the binding.
  const initial = agent.parameters();
  const before = blocks(Raw.Module.dtCrowdAgentParams);
  let radius;
  nav.agentRadius = () => radius;
  // Alternate a speed-only change and a radius-only change.
  for (let i = 0; i < 64; i++) {
    bot.crouch = i % 4 === 1 || i % 4 === 2 ? 1 : 0;
    radius = i % 4 < 2 ? 0.4 : 0.36;
    const maxSpeed = bot.crouch ? 1.5 : 3.3 * bot.weapon.stats.mobility;
    bot.update(1 / 60);
    nav.update(1 / 60);
    assert.deepEqual(agent.parameters(), { ...initial, radius: Math.fround(radius), maxSpeed: Math.fround(maxSpeed) });
  }
  assert.equal(blocks(Raw.Module.dtCrowdAgentParams), before, 'retained extra WASM parameter blocks during play');
});

test('rematches release temporary agent parameters, crowd query wrappers and filters', async t => {
  const nav = await loadNavigation(t);
  const point = nav.closest({ x: 0, y: 0, z: 4 });
  const { dtCrowdAgentParams, NavMeshQuery, dtQueryFilter } = Raw.Module;
  const counts = () => [dtCrowdAgentParams, NavMeshQuery, dtQueryFilter].map(blocks);
  const before = counts();
  for (let i = 0; i < 32; i++) {
    // Leave the agent's embedded parameters unread so only standalone allocations count.
    const agents = Array.from({ length: 15 }, () => nav.addAgent(point));
    assert.equal(nav.crowd.getActiveAgentCount(), agents.length);
    for (const agent of agents) {
      assert.equal(nav.crowd.getAgent(agent.agentIndex), agent);
      assert(agent.requestMoveTarget(point));
    }
    nav.update(1 / 60);
    for (const agent of agents) nav.removeAgent(agent);
    const previous = nav.crowd;
    nav.resetCrowd();
    assert.notEqual(nav.crowd, previous);
    assert.equal(nav.crowd.getActiveAgentCount(), 0);
  }
  assert.deepEqual(counts(), before);
});

test('bridge steering restores avoidance only on agents still in the crowd', async t => {
  const nav = await loadNavigation(t);
  const point = nav.closest({ x: 34.5, y: 2.9, z: 2 });
  const outgoing = nav.addAgent(point);
  const flags = outgoing.updateFlags;
  nav.steerOnBridge(outgoing);
  assert.equal(outgoing.updateFlags, flags & ~2);
  nav.removeAgent(outgoing);
  const replacement = nav.addAgent(point);
  assert.equal(outgoing.agentIndex, replacement.agentIndex);
  replacement.updateFlags = flags & ~2;
  nav.update(1 / 60);
  assert.equal(replacement.updateFlags, flags & ~2);
  replacement.updateFlags = flags;
  nav.steerOnBridge(replacement);
  nav.steerOnBridge(replacement);
  nav.update(1 / 60);
  assert.equal(replacement.updateFlags, flags);
  assert.equal(nav.bridgeAgents.length, 0);
});

test('opposing bridge requests share the player centre and expire after one update', async t => {
  const nav = await loadNavigation(t);
  const player = { alive: true, position: { x: 34.5, y: 2.9, z: 0 }, velocity: { x: 1, z: 0 } };
  const step = () => nav.update(1 / 60);
  for (const signs of [[1], [1, -1], [-1, 1], [-1, 1, -1]]) {
    for (const sign of signs) nav.reserveBridgeStep(player, sign, sign > 0 ? 3.3 : 2.8);
    step();
    const { x, z } = nav.portalAgent.position();
    if (signs.length === 1) assert(x > 34.6 && z > 0.1);
    else assert(Math.hypot(x - 34.5, z) < 0.001);
    step();
    assert.equal(nav.portalAgent, null);
  }
  nav.reserveBridgeStep(player, 1, 3);
  nav.resetCrowd();
  nav.portalPlayer = player;
  step();
  assert.equal(nav.portalAgent.position().x, 34.5);
  nav.reserveBridgeStep(player, 1, 3);
  player.alive = false;
  step();
  assert.equal(nav.portalAgent, null);
  assert.deepEqual(player.position, { x: 34.5, y: 2.9, z: 0 });
});

test('a retained bridge slot drops its side bias when opposing traffic arrives', async t => {
  const nav = await loadNavigation(t);
  const position = Object.freeze({ x: 34.5, y: 2.9, z: 0 });
  for (const hz of [10, 15, 20, 60, 240]) {
    const dt = 1 / hz, player = { alive: true, position, velocity: { x: 1, z: 0.5 } };
    nav.reserveBridgeStep(player, 1, 3.3);
    nav.update(dt);
    const agent = nav.portalAgent;
    assert(agent.position().z > 0.1);
    // Reverse the sidestep. Only normal velocity prediction should remain.
    player.velocity.x = -1;
    nav.reserveBridgeStep(player, 1, 3.3);
    nav.reserveBridgeStep(player, -1, 2.8);
    nav.update(dt);
    assert(nav.portalAgent === agent);
    const { x, z } = agent.position(), ahead = Math.min(2 * dt, 0.05);
    assert(Math.hypot(x - position.x + ahead, z - 0.5 * ahead) < 0.001, hz + ' Hz stale offset');
    nav.update(dt);
    assert(nav.portalAgent === null && nav.crowd.getActiveAgentCount() === 0);
  }
});

test('a trailing bridge request uses the player radius and yields to approaching traffic', async t => {
  const nav = await loadNavigation(t);
  const player = { alive: true, position: { x: 34.5, y: 2.9, z: 0 },
    velocity: { x: 1, z: 0 }, collider: { radius: () => 0.35 } };
  const step = () => nav.update(1 / 50);
  nav.passedPlayer = player;
  step();
  const agent = nav.portalAgent;
  assert.equal(agent.radius, Math.fround(0.35));
  for (const first of [true, false]) {
    if (first) nav.passedPlayer = player;
    nav.reserveBridgeStep(player, 1, 3);
    if (!first) nav.passedPlayer = player;
    step();
    assert.equal(nav.portalAgent, agent);
    assert.equal(agent.radius, Math.fround(0.55));
    assert(agent.position().z > 0.1);
    nav.passedPlayer = player;
    step();
    assert.equal(agent.radius, Math.fround(0.35));
    assert(Math.abs(agent.position().z) < 0.001);
  }
  step();
  assert.equal(nav.portalAgent, null);
  nav.passedPlayer = player;
  nav.resetCrowd();
  step();
  assert.equal(nav.portalAgent, null);
});
