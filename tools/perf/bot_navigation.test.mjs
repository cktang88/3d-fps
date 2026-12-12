import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { init, importNavMesh, Raw } from '@recast-navigation/core';
import { Bot } from '../../src/game/bots/Bot.js';
import { Navigation } from '../../src/game/bots/Navigation.js';

test('changing bot speed and radius reuses Detour agent parameters', async () => {
  await init();
  const data = await readFile(new URL('../../public/assets/nav/level.bin', import.meta.url));
  const nav = new Navigation({});
  nav._init(importNavMesh(new Uint8Array(data)).navMesh);
  try {
    const bot = new Bot({ nav, time: 0, mode: {} }, 0);
    const point = nav.closest({ x: 0, y: 0, z: 4 });
    const agent = bot.agent = nav.addAgent(point);
    bot.spawn(point, 0);
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';

    // The first read wraps the agent's own parameter block. Any additional
    // entries after the loop represent WASM allocations held by the binding.
    const initial = agent.parameters();
    const blocks = () => Object.keys(Raw.Module.getCache(Raw.Module.dtCrowdAgentParams)).length;
    const before = blocks();
    for (let i = 0; i < 64; i++) {
      bot.crouch = i % 2;
      const radius = bot.crouch ? 0.36 : 0.4;
      const maxSpeed = bot.crouch ? 1.5 : 3.3 * bot.weapon.stats.mobility;
      nav.agentRadius = () => radius;
      bot.update(1 / 60);
      nav.update(1 / 60);
      assert.deepEqual(agent.parameters(), { ...initial, radius: Math.fround(radius), maxSpeed: Math.fround(maxSpeed) });
    }
    assert.equal(blocks(), before, 'retained extra WASM parameter blocks during play');
  } finally {
    nav.crowd.destroy();
    nav.query.destroy();
    nav.navMesh.destroy();
  }
});
