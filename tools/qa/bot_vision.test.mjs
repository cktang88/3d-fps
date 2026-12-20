import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Ray, Sphere, Vector3 } from 'three';
import { Bot, VIEW } from '../../src/game/bots/Bot.js';
import { applySpread } from '../../src/game/Ballistics.js';
import { Player } from '../../src/game/Player.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { loadDepot } from './depot_fixture.mjs';

const DEG = Math.PI / 180;
const point = (x, z) => new Vector3(x, 0, z);

// A sentry at the origin facing -z and one intruder, on open ground.
function fixture() {
  const g = {
    time: 20, mode: { teams: true }, bots: [], actors: [], physics: { lineOfSight: () => true },
    level: { patrolPoints: [point(0, -20)] }, player: { position: point(80, 80), team: 0 },
    nav: { closest: p => p.clone(), query: { computePath: (a, b) => ({ success: true, path: [a, b] }) } },
    smoke: { blocks: () => false },
  };
  const add = (team, x, z) => {
    const b = new Bot(g, team);
    b.spawn(point(x, z), 0);
    b.spawnProtect = 0;
    b.weapon.state = 'idle';
    g.actors.push(b);
    g.bots.push(b);
    return b;
  };
  const sentry = add(0, 0, 0), intruder = add(1, 0, 12);
  // Off-axis angle from the sentry's view, distance, and ground speed.
  const place = (angle, dist, speed = 0) => {
    intruder.position.set(Math.sin(angle * DEG) * dist, 0, -Math.cos(angle * DEG) * dist);
    intruder.velocity.set(speed, 0, 0);
  };
  const watch = (seconds, step = 0.1) => {
    for (let t = 0; t < seconds; t += step) { g.time += step; sentry.perceive(step); }
    return sentry.memory.get(intruder);
  };
  return { g, sentry, intruder, place, watch };
}

test('a quiet intruder behind or beside a bot stays unseen until close enough to touch', () => {
  for (const [angle, dist, speed, crouch] of [[180, 6, 1.5, true], [140, 4, 2.2, false], [100, 10, 2.2, false], [65, 12, 1.4, false], [65, 30, 5, false]]) {
    const { sentry, intruder, place, watch } = fixture();
    place(angle, dist, speed);
    intruder.crouch = crouch ? 1 : 0;
    assert.equal(watch(4), undefined, `seen at ${angle}° ${dist} m moving ${speed} m/s`);
    assert.equal(sentry.target, null);
  }
  const { intruder, place, watch } = fixture();
  place(180, 4, 1.5);
  intruder.crouch = 1;
  assert.equal(watch(2), undefined);
  place(180, VIEW.touch - 0.3, 1.5);
  const rec = watch(0.1);
  assert(rec?.visible && rec.spotted, 'an intruder within reach is noticed at once');
});

test('the edge of view catches only fast movement or a muzzle flash, and later than a direct look', () => {
  // Compare like for like. Two independent reaction rolls can reverse
  // the timing ratio even though peripheral awareness accumulates at 40%.
  const ahead = fixture(), run = fixture();
  const reaction = ahead.sentry._rollReaction();
  ahead.sentry._rollReaction = run.sentry._rollReaction = () => reaction;
  ahead.place(10, 12);
  let t = 0;
  while (!ahead.sentry.memory.get(ahead.intruder)?.spotted && t < 5) ahead.watch(0.05, 0.05), t += 0.05;
  assert(t > 0.1 && t < 1.5, `direct sight took ${t.toFixed(2)} s`);
  // Sight in the cone is not instant past 3 m; it is inside it.
  const near = fixture();
  near.place(20, 2.5);
  assert(near.watch(0.05, 0.05)?.spotted);

  run.place(65, 12, 5);
  let s = 0;
  while (!run.sentry.memory.get(run.intruder)?.spotted && s < 8) run.watch(0.05, 0.05), s += 0.05;
  assert(s < 8, 'a runner at the edge of view is noticed');
  assert(s > t * 1.5, `the edge took ${s.toFixed(2)} s against ${t.toFixed(2)} s straight ahead`);

  const shooter = fixture();
  shooter.place(65, 12);
  assert.equal(shooter.watch(2), undefined);
  shooter.intruder.lastFiredTime = shooter.g.time;
  let rec;
  for (let i = 0; i < 20 && !rec?.spotted; i++) shooter.intruder.lastFiredTime = shooter.g.time, rec = shooter.watch(0.1);
  assert(rec?.spotted, 'firing at the edge of view gives the shooter away');
});

test('a shot from behind is heard, and the bot turns to find the shooter', () => {
  const { g, sentry, intruder, place } = fixture();
  place(180, 10);
  sentry.perceive(0.1);
  assert.equal(sentry.memory.get(intruder), undefined);
  intruder.lastFiredTime = g.time;
  sentry.hear(intruder, intruder.position);
  const rec = sentry.memory.get(intruder);
  assert(rec?.heard && !rec.visible);
  for (let i = 0; i < 240 && !rec.spotted; i++) { g.time += 1 / 60; sentry.update(1 / 60); }
  assert(rec.spotted, 'turned and saw the shooter');
  assert(Math.abs(((sentry.yaw - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < VIEW.cone * DEG);
});

test('aim reads a change in movement late: it trails a target that starts and overshoots one that stops', () => {
  const { sentry, intruder, place } = fixture();
  place(0, 20, 0);
  sentry.target = intruder;
  sentry._aimPart = 'chest';
  intruder.velocity.set(5, 0, 0);
  assert(sentry._aimPoint().x < intruder.position.x - 1, 'behind a target that has just started to run');
  sentry.trackVel.set(5, 0, 0);
  assert(sentry._aimPoint().x > intruder.position.x, 'leads a target it has been tracking');
  intruder.velocity.set(0, 0, 0);
  assert(sentry._aimPoint().x > intruder.position.x + 1, 'past a target that has just stopped');
});

// Bot against a player on Depot's open floor. A ray against torso and head
// boxes scores each round, so the result reflects only aim and spread.
async function duels() {
  const game = await loadDepot();
  const random = Math.random;
  let seed = 99;
  Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
  game.mode = { teams: true, score: [0, 0], scoreLimit: 50 };
  game.audio = { footstep() {}, gunshot() {}, shot() {} };
  game.effects = { muzzleFlash() {} };
  game.alertBots = () => {};
  const player = game.player = new Player(game);
  const { nav, physics } = game;
  const pts = [];
  for (let i = 0; i < 4000 && pts.length < 3000; i++) {
    const p = nav.randomPointAround(new Vector3((Math.random() * 2 - 1) * 50, 0, (Math.random() * 2 - 1) * 50), 6);
    if (p && Math.abs(p.y) < 0.3) pts.push(p);
  }
  const eyeAt = p => p.clone().setY(p.y + 1.6), chestAt = p => p.clone().setY(p.y + 1.1);
  const pair = d => {
    for (let k = 0; k < 100000; k++) {
      const a = pts[(Math.random() * pts.length) | 0], b = pts[(Math.random() * pts.length) | 0];
      if (Math.abs(a.distanceTo(b) - d) > 1) continue;
      const side = new Vector3().subVectors(b, a).cross(new Vector3(0, 1, 0)).normalize();
      if ([-2.5, 0, 2.5].every(s => {
        const q = a.clone().addScaledVector(side, s);
        return physics.lineOfSight(eyeAt(b), eyeAt(q)) && physics.lineOfSight(eyeAt(b), chestAt(q));
      })) return { a, b, side };
    }
    throw new Error('no open pair at ' + d + ' m');
  };
  const duel = (diff, strafe, { a, b, side }) => {
    const bot = new Bot(game, 1, diff);
    game.actors = [player, bot]; game.bots = [bot];
    game.time = 10;
    player.spawn(a, 0); player.noise = 0; player.lastFiredTime = undefined; player.spawnProtect = 0;
    bot.agent = nav.addAgent(b);
    bot.spawn(b, Math.atan2(b.x - a.x, b.z - a.z)); bot.spawnProtect = 0; bot.grenades = 0;
    bot.weapon = new Weapon('m4', { optic: 'reddot' }, bot); bot.weapon.laserOn = false;
    let hits = 0;
    const torso = new Box3(), head = new Sphere(new Vector3(), 0.12), ray = new Ray(), at = new Vector3();
    bot._shoot = shot => {
      const [rp, ry] = bot._recoilComp(shot);
      const ap = bot.aimPitch + rp, ay = bot.aimYaw + ry;
      const dir = new Vector3(-Math.sin(ay) * Math.cos(ap), Math.sin(ap), -Math.cos(ay) * Math.cos(ap));
      const spread = shot.spread ?? bot.weapon.currentSpread(Math.hypot(bot.velocity.x, bot.velocity.z) / 4.6, bot.jumpY > 0, bot.crouch > 0.5);
      for (let i = 0; i < shot.pellets; i++) {
        ray.set(bot.eye, applySpread(dir, spread));
        const p = player.position;
        torso.min.set(p.x - 0.22, p.y + 0.05, p.z - 0.22); torso.max.set(p.x + 0.22, p.y + 1.45, p.z + 0.22);
        head.center.copy(player.head);
        if (ray.intersectBox(torso, at) || ray.intersectSphere(head, at)) hits++;
      }
      bot.lastFiredTime = game.time;
    };
    const dt = 1 / 60;
    for (let i = 0; i < 60 * 8; i++) {
      game.time += dt;
      if (strafe) {
        const t = (game.time - 10) % 2, x = t < 1 ? -2.5 + 5 * t : 2.5 - 5 * (t - 1);
        player.velocity.copy(side).multiplyScalar(t < 1 ? 5 : -5);
        player.position.copy(a).addScaledVector(side, x);
        player._syncBody();
      }
      player.health = 100; player.alive = true;
      bot.update(dt);
      nav.update(dt);
      bot.weapon.ammo = bot.weapon.stats.mag;
    }
    nav.removeAgent(bot.agent);
    return hits / 8;
  };
  // Reuse the same sightlines at each range. A new nav edge can change
  // which lines are drawn, and comparing different lanes confounds aim
  // with sightline, viewing angle and cover during a strafe.
  const sample = d => Array.from({ length: 12 }, () => pair(d));
  const rate = (diff, lines, strafe) => {
    let sum = 0;
    for (const line of lines) for (let r = 0; r < 2; r++) sum += duel(diff, strafe, line);
    return sum / (2 * lines.length);
  };
  try {
    const near = rate('veteran', sample(10), false);
    const midLines = sample(20), mid = rate('veteran', midLines, false);
    const farLines = sample(45);
    return {
      near, mid, far: rate('veteran', farLines, false),
      strafe: rate('veteran', midLines, true), regularFar: rate('regular', farLines, false),
    };
  } finally {
    Math.random = random;
  }
}

test('even a veteran loses most of its hits with range and against a strafing target', async () => {
  const r = await duels();
  const report = Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(2)}/s`).join(', ');
  assert(r.near > 1.5, `still dangerous up close: ${report}`);
  assert(r.far < r.near * 0.3, `falls off with range: ${report}`);
  assert(r.mid > r.far, report);
  assert(r.strafe < r.mid * 0.62, `a strafing target is harder: ${report}`);
  assert(r.regularFar < Math.min(0.25, r.far), `a regular rarely lands a hit at 45 m: ${report}`);
});
