// node tools/qa/hall_contact_traversal.mjs
// Opposing traffic around a standing or sidestepping player. Use the two
// actual Courtyard lane tangents and both narrower Transfer Hall entrances.
import assert from 'node:assert/strict';
import { Line3, PerspectiveCamera, Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot(), { nav, assets, renderer } = game;
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} }, settings: { fov: 100, viewmodelFov: 52 } });
const camera = renderer.camera = new PerspectiveCamera(80, 16 / 9, 0.05, 1500);
game.fpcam = new FPCamera(camera, new PerspectiveCamera(58, 16 / 9, 0.01, 10), game.settings);
const player = game.player = new Player(game);
const template = new CharacterTemplate(await assets.model('soldier', 'models/characters/soldier.glb'), { src: {} },
  await assets.model('soldierTac', 'models/characters/soldier_tac.glb'));
template.camera = camera;
const road = (x, z, slope) => [-2.75, 2.75, 0].map(t => [x + t, z + slope * t]);
const entries = {
  east: road(15, 15 * 2.6 / 33, 2.6 / 33),
  west: road(-15, -1.8 - 9 * 2.6 / 27.8, 2.6 / 27.8),
  north: [[-11.25, -12.5], [-11.25, -7], [-11.25, -9.8]],
  south: [[12.3, 22], [12.3, 17.5], [12.3, 19.8]],
};

function check(name, hz, delay, side = 0) {
  const [a, b, entry] = entries[name].map(([x, z]) => new Vector3(x, 0.05, z));
  const yaw = name === 'south' ? Math.PI : Math.atan2(a.x - b.x, a.z - b.z);
  const dt = 1 / hz, label = [name, hz, delay, side].join(' ');
  const input = { moveX: 0, moveY: 0 };
  const step = () => {
    game.physics.step(dt);
    game.fpcam.update(dt, player);
    camera.updateMatrixWorld(true);
  };
  nav.resetCrowd();
  game.time = 0;
  player.spawn(entry, yaw);
  game.fpcam.resetForSpawn();
  for (let i = 0; i < hz / 2; i++) { player.update(dt, input); step(); }
  const start = player.position.clone();
  const ends = [nav.closest(a), nav.closest(b)];
  const models = ends.map(() => template.instance(0));
  let seed = 1;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bots = game.bots = ends.map((p, i) => {
    const bot = new Bot(game, 0);
    bot.model = models[i];
    bot.model.gaitPhase = 0.2;
    bot.model.stanceYaw = -0.42;
    renderer.scene.add(bot.model.root);
    bot.agent = nav.addAgent(p);
    bot.spawn(p, Math.atan2(p.x - ends[1 - i].x, p.z - ends[1 - i].z));
    bot.thinkTimer = bot.perceiveTimer = Infinity;
    bot.goal = 'investigate';
    return bot;
  });
  game.actors = [player, ...bots];
  const flags = bots.map(bot => bot.agent.updateFlags);
  const arrived = [false, false], segment = new Line3(), nearest = new Vector3();
  for (let i = 0; i < hz * 8 && !arrived.every(Boolean); i++) {
    const t = i * dt;
    game.time += dt;
    input.moveX = t >= 1 && player.position.distanceTo(start) < 0.3 ? -side : 0;
    player.update(dt, input);
    for (const [j, bot] of bots.entries()) {
      const goal = ends[1 - j];
      bot.moveTarget = t < (j ? delay : -delay) ? null : goal;
      bot.update(dt);
      if (bot.position.distanceTo(goal) < 0.45) arrived[j] = true;
    }
    nav.update(dt);
    step();
    for (const [j, bot] of bots.entries()) {
      assert.equal(bot.agent.updateFlags, flags[j], label + ' leaked steering flags');
      assert(bot.position.distanceTo(player.position) >= 2 * MOVE.radius - 0.005, label + ' passed through player');
      for (const cap of bot.getHitboxes()) {
        segment.set(cap.a, cap.b).closestPointToPoint(camera.position, true, nearest);
        assert(nearest.distanceTo(camera.position) > cap.r + 0.05, label + ' body at camera');
      }
    }
  }
  assert(arrived.every(Boolean), label + ' incomplete crossing');
  assert.equal(nav.crowd.getActiveAgentCount(), bots.length, label + ' leaked temporary obstacle');
  assert(side ? start.distanceTo(player.position) > 0.3 : start.distanceTo(player.position) < 0.02, label + ' player movement');
  for (const model of models) model.root.removeFromParent();
}

const random = Math.random;
try {
  for (const name of Object.keys(entries)) {
    check(name, 60, 1.5);
    check(name, 60, 0);
  }
  for (const hz of [30, 60, 120]) {
    check('east', hz, -1.5, 1);
    check('south', hz, 1.5, -1);
  }
} finally { Math.random = random; }
