// Optional diagnostic. At the repository root run node tools/qa/bridge_contact.mjs [--hz=120] [--trace].
// Uses the real Depot, player controller and bot animation. No browser or damage loop.
import { Line3, PerspectiveCamera, Vector3 } from 'three';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { loadDepot } from './depot_fixture.mjs';

const hz = Number(process.argv.find(a => a.startsWith('--hz='))?.slice(5) ?? 120);
if (!Number.isInteger(hz) || hz < 20 || hz > 240) throw Error('Choose 20–240 Hz');
const trace = process.argv.includes('--trace');
const dt = 1 / hz, game = await loadDepot(), { assets, nav, renderer } = game;
game.settings = { fov: 100, viewmodelFov: 52 };
const camera = renderer.camera = new PerspectiveCamera(80, 16 / 9, 0.05, 1500);
const player = game.player = new Player(game);
player.team = 0;
game.fpcam = new FPCamera(camera, new PerspectiveCamera(58, 16 / 9, 0.01, 10), game.settings);
Object.assign(game, { mode: { teams: true }, audio: { footstep() {} }, actors: [], time: 0 });
const template = new CharacterTemplate(await assets.model('soldier', 'models/characters/soldier.glb'), { src: {} },
  await assets.model('soldierTac', 'models/characters/soldier_tac.glb'));
template.camera = camera;
const round = n => Number(n.toFixed(4));
const xyz = v => v.toArray().map(round);
const updateCamera = () => {
  game.physics.step(dt);
  game.fpcam.update(dt, player);
  camera.updateMatrixWorld(true);
};
const random = Math.random;
let seed = 1;
Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
try {
  nav.resetCrowd();
  const ends = [-4.65, 4.65].map(z => nav.closest(new Vector3(34.5, 2.85, z)));
  player.spawn(new Vector3(34.4, 2.9, 0), Math.PI);
  game.fpcam.resetForSpawn();
  for (let tick = 0; tick < hz / 2; tick++) {
    player.update(dt, { moveX: 0, moveY: 0 });
    updateCamera();
  }
  const start = player.position.clone();
  const models = ends.map(() => template.instance(0));
  seed = 1;
  const bots = game.bots = ends.map((p, i) => {
    const b = new Bot(game, 0);
    b.model = models[i];
    b.model.gaitPhase = 0.2;
    b.model.stanceYaw = -0.42;
    renderer.scene.add(b.model.root);
    b.agent = nav.addAgent(p);
    b.spawn(p, i ? 0 : Math.PI);
    b.thinkTimer = b.perceiveTimer = Infinity;
    b.goal = 'investigate';
    return b;
  });
  game.actors = [player, ...bots];
  const actors = game.actors, previous = actors.map(a => a.position.clone());
  const segment = new Line3(), closest = new Vector3(), arrived = [null, null];
  const out = { hz, nav: nav.inputHash(), initial: previous.map(xyz), arrived };
  let count = 0, peakX = 0, minBody = Infinity, minEye = Infinity, started = false;
  for (let tick = 0; tick < hz * 10; tick++) {
    const t = tick * dt;
    game.time += dt;
    const move = t >= 1.75 && player.position.x - start.x < 0.30;
    if (move && !started) { started = true; out.press = round(t); }
    if (!move && started && out.release == null) out.release = round(t);
    player.update(dt, { moveX: move ? -1 : 0, moveY: 0 });
    for (const [i, b] of bots.entries()) {
      const target = ends[1 - i];
      b.moveTarget = i && t < 1.5 ? null : target;
      b.update(dt);
      if (b.position.distanceTo(target) < 0.45) arrived[i] ??= round(t);
    }
    nav.update(dt);
    updateCamera();
    const sample = () => ({
      tick, t: round(t), positions: actors.map(a => xyz(a.position)),
      velocities: actors.map((a, i) => xyz(a.position.clone().sub(previous[i]).multiplyScalar(hz))),
    });
    const vx = (player.position.x - previous[0].x) * hz;
    if (vx > peakX) { peakX = vx; out.fastestStep = sample(); }
    let body = Infinity, eye = Infinity;
    for (const b of bots) {
      const dx = b.position.x - player.position.x, dz = b.position.z - player.position.z;
      // Both actors are standing on the same flat deck, with overlapping vertical spans.
      body = Math.min(body, Math.hypot(dx, dz) - 2 * MOVE.radius);
      for (const cap of b.getHitboxes()) {
        segment.set(cap.a, cap.b).closestPointToPoint(camera.position, true, closest);
        eye = Math.min(eye, camera.position.distanceTo(closest) - cap.r);
      }
    }
    if (body < 0) { out.firstContact ??= round(t); out.lastContact = round(t); }
    if (eye < 0) { count++; out.firstEye ??= round(t); out.lastEye = round(t); }
    if (body < minBody) { minBody = body; out.closestBody = { gap: round(body), ...sample() }; }
    if (eye < minEye) { minEye = eye; out.closestEye = { gap: round(eye), ...sample() }; }
    if (trace && (body < 0 || eye < 0 || move)) console.log(JSON.stringify({ ...sample(), body, eye }));
    actors.forEach((a, i) => previous[i].copy(a.position));
    if (arrived.every(a => a !== null) && t > Math.max(...arrived) + 0.2) break;
  }
  out.eyeInsideSeconds = round(count / hz);
  out.finalPlayer = xyz(player.position);
  console.log(JSON.stringify(out));
} finally {
  Math.random = random;
}
