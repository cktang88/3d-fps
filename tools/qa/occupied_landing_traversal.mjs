// node tools/qa/occupied_landing_traversal.mjs
// Real movement, crowd, camera and animated bodies on the Depot warehouse stairs.
import assert from 'node:assert/strict';
import { Line3, PerspectiveCamera, Vector3 } from 'three';
import { Player, MOVE } from '../../src/game/Player.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { nav, physics, assets, level, renderer } = game;
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} }, settings: { fov: 100, viewmodelFov: 52 }, throwGrenade() {} });
const camera = renderer.camera = new PerspectiveCamera(80, 16 / 9, 0.05, 1500);
const player = game.player = new Player(game);
player.team = 0;
const view = game.fpcam = new FPCamera(camera, new PerspectiveCamera(), game.settings);
const template = new CharacterTemplate(await assets.model('soldier', 'models/characters/soldier.glb'), { src: {} },
  await assets.model('soldierTac', 'models/characters/soldier_tac.glb'));
template.camera = camera;
const point = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
const stair = level.stairsAudit.find(s => s.top === 4 && !s.ramp);
const direct = [point(...stair.start), point(-16.4, 4, -46.1)].map(p => nav.closest(p));
// Force the patrol turn independently of random destination selection.
// Both bots reach the occupied landing from perpendicular approaches.
const catwalk = [direct[0], nav.closest(point(-12, 4, -45.5))];
const line = new Line3(), nearest = point();

function checkSpace(a, b, label) {
  const dy = Math.max(0, Math.abs(a.y - b.y) - (MOVE.standHeight - 2 * MOVE.radius));
  assert(Math.hypot(a.x - b.x, dy, a.z - b.z) >= 2 * MOVE.radius - 0.005, label + ' overlapping bodies');
}

function run(hz, scenario) {
  const label = scenario + ' at ' + hz + ' Hz', dt = 1 / hz;
  const aside = scenario === 'aside', enemy = scenario === 'enemy';
  const patrol = scenario === 'patrol' || scenario === 'turn', live = enemy || patrol;
  const stops = scenario === 'catwalk' ? catwalk : direct;
  game.time = 0;
  nav.resetCrowd();
  const offset = scenario === 'left' ? -0.45 : ['right', 'turn', 'catwalk'].includes(scenario) ? 0.45 : 0;
  player.spawn(scenario === 'below' ? point(-16.4, 0.05, -45.25) : point(-16.4 + offset, 4.05, -45.25), 0);
  view.resetForSpawn();
  function step() {
    physics.step(dt);
    view.update(dt, player);
    camera.updateMatrixWorld(true);
  }
  for (let i = 0; i < hz / 2; i++) {
    player.update(dt, { moveX: 0, moveY: 0 });
    step();
  }
  const origin = player.position.clone(), team = enemy ? 1 : 0;
  const models = stops.map(() => template.instance(team));
  let seed = 1;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bots = game.bots = stops.map((p, i) => {
    const b = new Bot(game, team);
    b.model = models[i];
    b.model.gaitPhase = 0.2;
    b.model.stanceYaw = -0.42;
    renderer.scene.add(b.model.root);
    b.agent = nav.addAgent(p);
    b.spawn(p, i ? Math.PI : 0);
    if (live) {
      b._shoot = () => {}; // Keep everyone alive through a sustained 32-second obstruction.
      b.thinkTimer = b.perceiveTimer = 0;
      b._startRoute(nav.closest(i ? point(-16, 0, -34) : point(-14, 4, -46)));
    } else {
      b.thinkTimer = b.perceiveTimer = Infinity;
      b.goal = 'investigate';
      b.moveTarget = stops[1 - i];
    }
    return b;
  });
  game.actors = [player, ...bots];
  let released = null, remaining, resumed = false;
  const anchors = stops.map(p => p.clone()), lastProgress = [0, 0];
  const arrived = [false, false], aware = [false, false], moved = [false, false];
  for (let f = 0; f < (live ? 32 : 11) * hz; f++) {
    const time = f * dt;
    game.time += dt;
    const sidestep = aside && time >= 1 && player.position.x < origin.x + 0.9;
    player.update(dt, { moveX: sidestep ? 1 : 0, moveY: 0 });
    assert(player.grounded, label + ' player left the floor');
    if (!aside || time < 1) assert(player.position.distanceTo(origin) < 0.005, label + ' player pushed');
    if (aside && released === null && player.position.x >= origin.x + 0.8) {
      released = time;
      remaining = bots[1].position.distanceTo(stops[0]);
    }
    for (const b of bots) b.update(dt);
    nav.update(dt);
    step();
    checkSpace(bots[0].position, bots[1].position, label);
    for (const [i, b] of bots.entries()) {
      checkSpace(player.position, b.position, label);
      if (patrol) {
        if (b.position.distanceTo(anchors[i]) > 0.25) {
          anchors[i].copy(b.position);
          lastProgress[i] = time;
        }
        assert(time - lastProgress[i] < 3, label + ' patrol stalled at ' + b.position.toArray());
      }
      for (const { a, b: end, r } of b.getHitboxes()) {
        if (a.distanceToSquared(end) < 1e-12) nearest.copy(a);
        else line.set(a, end).closestPointToPoint(camera.position, true, nearest);
        assert(nearest.distanceTo(camera.position) - r >= 0.05, label + ' body at camera');
      }
      arrived[i] ||= b.position.distanceTo(stops[1 - i]) < 0.45;
      aware[i] ||= b.target === player && b.goal === 'engage';
      moved[i] ||= b.position.distanceTo(stops[i]) > 2;
    }
    if (released !== null && time - released <= 0.6) resumed ||= bots[1].position.distanceTo(stops[0]) < remaining - 0.15;
    if (!live && arrived.every(Boolean)) {
      assert(time - (released ?? 0) < 9, label + ' slow passage');
      break;
    }
  }
  if (aside) assert(released !== null && released < 1.45 && resumed, label + ' delayed clearance or restart');
  if (live) assert(moved.every(Boolean), label + ' stranded near landing');
  if (enemy) assert(aware.every(Boolean), label + ' missed visible player');
  if (!live) assert(arrived.every(Boolean), label + ' route blocked');
  for (const b of bots) b.model.root.removeFromParent();
  console.log(label, 'passed');
}

// A peer can retain a downstairs destination while moving locally or
// holding a position. Only an active descent should reserve the open lane.
{
  const local = [];
  const upper = { alive: true, agent: {}, position: point(0, 4, 0), moveTarget: point(0, 0, -5) };
  const lower = {
    position: point(0, 3.3, -1.2), moveTarget: point(0, 4, 1), agent: {},
    game: { time: 1, bots: [upper], nav: {
      narrowStairAt: () => ({ x: 0, y: 0, z: -5, dx: 0, dz: 1, rise: 4 }),
      steerLocally: agent => local.push(agent),
    } },
  };
  const approach = () => Bot.prototype._stairAvoidance.call(lower, { alive: true, position: point(0.45, 4, 0) });
  upper.goal = 'engage';
  approach();
  upper.goal = 'control';
  upper.holdUntil = 2;
  approach();
  upper.holdUntil = 0;
  upper.goal = 'patrol';
  upper.watch = { until: 2 };
  approach();
  assert.equal(local.length, 0, 'stale destination reserved the landing');
  upper.watch = null;
  approach();
  assert.deepEqual(local, [lower.agent, upper.agent]);
}

const random = Math.random;
try {
  for (const hz of [30, 60, 120]) {
    run(hz, 'aside');
    run(hz, 'below');
    run(hz, 'left');
    run(hz, 'right');
    run(hz, 'catwalk');
  }
  run(30, 'patrol');
  run(30, 'turn');
  run(30, 'enemy');
} finally { Math.random = random; }
