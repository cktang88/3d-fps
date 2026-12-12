// Replay event-driven turns while the listener remains committed to Depot Control.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { Match } from '../../src/game/Match.js';
import { Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
let seed = 224779;
Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
game.mode = { teams: true, score: [0, 0], scoreLimit: 45 };
game.audio = { footstep() {} };
const player = game.player = new Player(game);
game.mode.control = new Match(game).beginControl();
const floor = (x, z) => game.nav.closest(new Vector3(x, 0.05, z));
const bot = new Bot(game, 1);
game.actors = [player, bot];
game.bots = [bot];
const direction = (a, b) => Math.atan2(a.x - b.x, a.z - b.z);
const delta = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
let requested, tracked;
const aim = bot._aimPoint.bind(bot);
bot._aimPoint = rec => { tracked = true; return aim(rec); };

function deploy(start = floor(8, 4), end = floor(14, 4), angle = Math.PI) {
  game.time = 10;
  player.spawn(end, 0);
  player.noise = 0;
  player.lastFiredTime = undefined;
  bot.spawn(start, direction(start, end) + angle);
  bot.weapon.update = (_, input) => { requested ||= input.fire; return []; };
  bot.spawnProtect = 0;
  bot.grenades = 0;
  bot.setGoal('control');
  bot.controlRole = 'capture';
  bot._startRoute(floor(3, 4));
  bot.thinkTimer = 0.53;
  bot.perceiveTimer = 0.08;
  requested = tracked = false;
}
function tick(dt) {
  game.time += dt;
  bot.update(dt);
}
for (const hz of [30, 60, 120, 240]) {
  const dt = 1 / hz;
  for (const event of ['silent', 'shot', 'step', 'pass', 'damage']) {
    deploy();
    const yaw = bot.yaw;
    if (event === 'shot') bot.hear(player, player.position, 'shot', 80);
    if (event === 'step') player.noise = 8;
    if (event === 'pass') {
      const incoming = bot.position.clone().sub(player.position).normalize();
      bot.onSuppressed(player, 0.75, incoming);
      incoming.negate(); // the event must not retain a mutable segment
      assert.equal(bot.memory.size, 0);
    }
    if (event === 'damage') bot.onDamaged(10, player);
    let turn = null;
    for (let i = 1; i <= hz * 1.5; i++) {
      const prior = bot.yaw;
      tick(dt);
      assert(delta(prior, bot.yaw) <= bot.diff.turn * Math.PI / 180 * dt + 1e-7, 'instant turn');
      if (delta(bot.yaw, yaw) > 0.02) turn ??= i * dt;
      if (requested || tracked) break;
      assert.equal(bot.goal, 'control', 'an unconfirmed event cancelled the objective');
    }
    if (event === 'silent') {
      assert(!tracked && !turn && !requested, 'silent player behind listener was revealed');
    } else {
      assert(turn > 0.05 && turn < 0.35, event + ' turn time ' + turn);
      assert(tracked && bot.memory.get(player)?.spotted, event + ' failed to acquire visible player');
    }
  }

  // North gallery. First see the player through the gate, then lose sight at its right edge.
  deploy(floor(5, -6.5), floor(7, -12), 0);
  for (let i = 0; i < hz; i++) tick(dt);
  assert(tracked, 'missing initial visual contact');
  player.position.copy(floor(9, -12));
  requested = tracked = false;
  tick(dt);
  assert(!requested && !tracked, 'tracked through the wall between perception ticks');
  bot.hear(player, player.position, 'shot', 80);
  const remembered = bot.memory.get(player).lastPos.clone();
  assert(!remembered.equals(player.position));
  player.position.copy(floor(10, -12));
  for (let i = 0; i < hz * 2; i++) tick(dt);
  assert(!requested && !tracked && bot.memory.get(player).lastPos.equals(remembered), 'followed an unseen actor');

  // Two opponents confirmed through the gate. Either vision or a sound can
  // reveal that the selected opponent has disappeared behind the wall.
  for (const event of ['death', 'sight loss', 'sound', 'hidden secondary']) {
    deploy(floor(5, -6.5), floor(5, -12), 0);
    const other = new Bot(game, player.team);
    other.spawn(floor(7, -12), 0);
    game.actors.push(other);
    game.bots.push(other);
    for (let i = 0; i < hz; i++) tick(dt);
    const sighting = bot.memory.get(other);
    assert(bot.target === player && sighting?.visible && sighting.spotted, 'expected two spotted opponents');
    bot.thinkTimer = 0.53;
    bot.perceiveTimer = event === 'sight loss' ? 0 : 0.1;
    if (event === 'hidden secondary') {
      other.position.copy(floor(9, -12));
      assert(!game.physics.lineOfSight(bot.eye, other.head) && !game.physics.lineOfSight(bot.eye, other.center));
      Object.defineProperty(other, 'health', { get() { throw Error('read current health behind the wall'); } });
      game.time += dt;
      bot.selectTarget();
      assert(bot.target === player, 'an unseen opponent displaced a visible one');
      bot.perceive(0.12);
      assert(bot.thinkTimer > 0, 'losing an unselected opponent forced a new decision');
    } else {
      if (event === 'death') player.alive = false;
      else player.position.copy(floor(9, -12));
      game.time += dt;
      if (event === 'sound') {
        bot.hear(player, player.position, 'shot', 80);
        assert(bot.memory.get(player).heard, 'missed the sound behind the wall');
      }
      tracked = false;
      bot.update(dt);
      assert(bot.target === other && tracked, 'waited for the next decision after ' + event);
    }
    game.actors.pop();
    game.bots.pop();
  }
}

deploy();
bot.hear(player, player.position, 'step', 8);
const quiet = bot.attention.weight;
game.time += 0.05;
bot.hear(player, player.position, 'shot', 80);
assert(bot.attention.weight > quiet, 'quiet event masked a stronger cue');
bot.onSuppressed(player, 0.8, new Vector3(-1, 0, 0));
const pass = bot.attention.point.clone();
bot.noticeLoss(floor(7, 6), null, false);
assert(bot.attention.point.equals(pass), 'secondary sound overrode a nearby pass');
deploy();
bot.hear({ position: player.position }, player.position, 'ambient', 50);
assert(bot.attention.until > game.time && !bot.memory.size && !bot.target);
bot.spawn(floor(8, 4), 0);
assert(bot.attention.until < game.time && !bot.attention.source, 'stale cue after respawn');
console.log('Control turns, silence, priority, occlusion, target switching and reacquisition passed at 30–240 Hz.');
