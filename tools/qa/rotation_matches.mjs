// node tools/qa/rotation_matches.mjs [mapId] [--swap] [--seed 39478] — one full circuit with regular bots.
// Add --opening to measure the first ten seconds of a team deathmatch instead.
// The match and actors use normal decision making, collision, combat and respawns.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { registerHooks } from 'node:module';
import { setRandomSeed } from '@recast-navigation/core';
import { PerspectiveCamera } from 'three';
import { Ballistics } from '../../src/game/Ballistics.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { Match } from '../../src/game/Match.js';
import { Player } from '../../src/game/Player.js';
import { ROTATION_SECONDS } from '../../src/game/Rotation.js';
import { MAPS } from '../../src/world/Maps.js';
import { loadMap } from './depot_fixture.mjs';

const hz = 20, dt = 1 / hz;
const { values, positionals: [chosen] } = parseArgs({
  options: { opening: { type: 'boolean' }, swap: { type: 'boolean' }, seed: { type: 'string', default: '39478' } },
  allowPositionals: true,
});
const initial = Number(values.seed);
assert(Number.isSafeInteger(initial) && initial >= 0, 'Expected a nonnegative integer seed');
console.log('Regular 4v4, team 0 starts', values.swap ? 'east' : 'west', 'seed', initial);
if (chosen) assert(Object.hasOwn(MAPS, chosen), 'Unknown map');
for (const id of chosen ? [chosen] : Object.keys(MAPS)) {
  const g = await createGame(id);
  const { spawns } = g.level;
  if (values.swap) [spawns[0], spawns[1]] = [spawns[1], spawns[0]];
  let seed = initial;
  setRandomSeed(seed);
  Math.random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 2 ** 32;
  g.time = g.frame = 0;
  g.onMatchEnd = () => {};
  if (values.opening) {
    await g.startMatch('tdm');
    const start = new Map(g.bots.map(bot => [bot, bot.position.clone()]));
    for (const team of [0, 1]) {
      const lanes = new Set(g.bots.filter(b => b.team === team).map(b => b.deployment?.lane));
      assert.deepEqual(lanes, new Set([0, 1, 2]), id + ' needs three opening routes');
    }
    for (let frame = 0; frame < 10 * hz; frame++) step(g);
    for (const team of [0, 1]) {
      const squad = g.bots.filter(bot => bot.team === team);
      const zs = squad.map(b => b.position.z);
      const spread = Math.max(...zs) - Math.min(...zs);
      const moved = squad.map(b => Math.round(b.position.distanceTo(start.get(b))));
      console.log(id, 'team', team, 'north-south spread', spread.toFixed(1), 'm, distances from start', moved.join('/'));
    }
    g.physics.world.free();
    continue;
  }
  await g.startMatch('rotation');
  const control = g.mode.control;
  for (let index = 0; index < control.sites.length; index++) {
    if (g.match.state !== 'live') break;
    assert.equal(control.index, index);
    const name = control.site, start = [...control.time], first = [null, null];
    for (let frame = 0; frame < ROTATION_SECONDS * hz && g.match.state === 'live'; frame++) {
      step(g, bot => {
        if (control.index === index && bot.alive && control.contains(bot.position)) first[bot.team] ??= (frame + 1) * dt;
      });
    }
    const held = control.time.map((time, team) => time - start[team]);
    const fmt = values => values.map(v => v?.toFixed(1) ?? '—').join('/');
    console.log(id, name, 'first entry', fmt(first), 'held', fmt(held), 'score', g.mode.score.join('/'));
    assert(held.some(t => t > 0), name + ' saw no scoring');
    assert(held[0] + held[1] <= ROTATION_SECONDS + 1e-6, name + ' double counted');
  }
  g.physics.world.free();
}

function step(g, observe) {
  g.time += dt;
  g.frame++;
  g.match.update(dt);
  if (g.match.state !== 'live') return;
  for (const bot of g.bots) {
    bot.update(dt);
    observe?.(bot);
  }
  g.nav.update(dt);
  g.ballistics.update(dt);
  g._updateGrenades(dt);
  g.physics.step(dt);
  if (g.mode.control) g.match.updateControl(0);
}

async function createGame(id) {
  const world = await loadMap(id);
  globalThis.window = {};
  const hook = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
    ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
  const { Game } = await import('../../src/game/Game.js');
  hook.deregister();

  // Retain the shipped character skeletons and hitboxes. Skip rendering, sound and UI.
  const body = (name) => world.assets.gltf.loadAsync('assets/models/characters/' + name + '.glb');
  const noop = () => {};
  const g = Object.assign(new Game(null, {}), world, {
    settings: { botCount: 4, botDifficulty: 'regular', fov: 100 }, _rigsReady: true,
    charTemplate: new CharacterTemplate(await body('soldier'), { src: {} }, await body('soldier_tac')),
    audio: { has: () => false, gunshot: noop, shot: noop, footstep: noop, click: noop, impact: noop, explosion: noop },
    effects: { impact: noop, explosion: noop, muzzleFlash: noop, tracer: noop, decals: { blood: { add: noop } } },
    hud: { show: noop, banner: noop, killfeed: noop },
  });
  g.match = new Match(g);
  g.ballistics = new Ballistics(g);
  g.fpcam = new FPCamera(g.renderer.camera, new PerspectiveCamera(), g.settings);
  g.player = new Player(g);
  // Fill the human slot with an extra regular bot so both sides have equal numbers.
  g.spawnPlayer = () => {
    g.player.alive = false;
    g.player.position.set(0, -50, 0);
    g.addBot(0);
    g.spawnBot(g.bots.at(-1));
  };
  return g;
}
