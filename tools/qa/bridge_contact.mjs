// Run node tools/qa/bridge_contact.mjs [--hz=120] [--step-at=1.75] [--standing] [--third] [--trace].
// Uses the real Depot, player controller and bot animation. No browser or damage loop.
import { pathToFileURL } from 'node:url';
import { Line3, PerspectiveCamera, Vector3 } from 'three';
import { FPCamera } from '../../src/game/FPCamera.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot(), { assets, nav, renderer } = game;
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
const updateCamera = dt => {
  game.physics.step(dt);
  game.fpcam.update(dt, player);
  camera.updateMatrixWorld(true);
};

function seededRandom(seed = 1) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

export function bridgeContact({ hz = 120, standing = false, third = false, trace = false, stopZ = null, stepAt = 1.75, challenge = null } = {}) {
  if (!Number.isFinite(stepAt) || stepAt < 0 || stepAt >= 10) throw Error('Choose a sidestep time between zero and ten seconds');
  if (!Number.isInteger(hz) || hz < 20 || hz > 240) throw Error('Choose 20–240 Hz');
  const random = Math.random;
  Math.random = seededRandom(challenge?.seed);
  try {
    return replay(hz, standing, third, trace, stopZ, stepAt, challenge);
  } finally {
    Math.random = random;
    for (const bot of game.bots ?? []) bot.model.root.removeFromParent();
  }
}

function replay(hz, standing, third, trace, stopZ, stepAt, challenge) {
  const dt = 1 / hz;
  game.time = 0;
  nav.resetCrowd();
  const ends = [-4.65, 4.65].map(z => nav.closest(new Vector3(34.5, 2.85, z)));
  const targets = [ends[1], ends[0]];
  const departures = [0, challenge?.delay ?? 1.5];
  if (stopZ !== null) {
    // A leader keeps its local destination while a teammate passes from behind.
    targets[1] = ends[1];
    targets[0] = nav.closest(new Vector3(34.5, 2.85, stopZ));
    ends[1] = ends[0];
    ends[0] = nav.closest(new Vector3(34.5, 2.85, -3.3));
    departures[1] = 0;
  } else if (third) {
    // Leave a full stride between the leader and the follower at both ends.
    ends.push(ends[0]);
    ends[0] = nav.closest(new Vector3(34.5, 2.85, -3.45));
    targets.push(nav.closest(new Vector3(34.5, 2.85, 3.45)));
    departures.push(0.45);
  }
  player.spawn(new Vector3(challenge?.x ?? 34.4, 2.9, 0), Math.PI);
  game.fpcam.resetForSpawn();
  for (let tick = 0; tick < hz / 2; tick++) {
    player.update(dt, { moveX: 0, moveY: 0 });
    updateCamera(dt);
  }
  const start = player.position.clone();
  const models = ends.map(() => template.instance(0));
  // Keep bot selection independent of the number of models instantiated.
  Math.random = seededRandom(challenge?.seed);
  const bots = game.bots = ends.map((p, i) => {
    const b = new Bot(game, 0);
    b.model = models[i];
    b.model.gaitPhase = 0.2;
    b.model.stanceYaw = -0.42;
    renderer.scene.add(b.model.root);
    b.agent = nav.addAgent(p);
    b.spawn(p, targets[i].z < p.z ? 0 : Math.PI);
    b.thinkTimer = b.perceiveTimer = Infinity;
    b.goal = 'investigate';
    return b;
  });
  game.actors = [player, ...bots];
  const actors = game.actors, previous = actors.map(a => a.position.clone());
  const direction = challenge?.direction ?? 1;
  const segment = new Line3(), closest = new Vector3(), arrived = bots.map(() => null);
  const flags = bots.map(b => b.agent.updateFlags);
  const out = { hz, standing, third, nav: nav.inputHash(), initial: previous.map(xyz), arrived,
    grounded: true, flagsRestored: true, idleDrift: 0, peerGap: Infinity, maxBotStep: 0 };
  let count = 0, peakX = 0, minBody = Infinity, minEye = Infinity, started = false;
  for (let tick = 0; tick < hz * 10; tick++) {
    const t = tick * dt;
    game.time += dt;
    // Let the follower pass before walking forward off the occupied destination.
    const move = stopZ !== null ? stopZ === 0 && t >= 5 && player.position.z < 1.5
      : !standing && t >= stepAt && (player.position.x - start.x) * direction < (challenge?.stride ?? 0.30)
        && (!challenge?.reverse || t < stepAt + 0.16);
    const reversing = challenge?.reverse && t >= stepAt + 0.16 && t < stepAt + 0.4;
    if (move && !started) { started = true; out.press = round(t); }
    if (!move && started && out.release == null) out.release = round(t);
    const moveX = reversing ? direction : move && stopZ === null ? -direction : 0;
    const moveY = stopZ !== null ? 1 : challenge?.forward ?? 0;
    player.update(dt, { moveX, moveY: move ? moveY : 0 });
    out.grounded &&= player.grounded;
    if (!started) {
      const drift = Math.hypot(player.position.x - start.x, player.position.z - start.z);
      out.idleDrift = Math.max(out.idleDrift, drift);
    }
    for (const [i, b] of bots.entries()) {
      const target = targets[i];
      b.moveTarget = t < departures[i] ? null : target;
      b.update(dt);
      if (b.position.distanceTo(target) < 0.45) arrived[i] ??= round(t);
    }
    nav.update(dt);
    updateCamera(dt);
    const sample = () => ({
      tick, t: round(t), positions: actors.map(a => xyz(a.position)),
      velocities: actors.map((a, i) => xyz(a.position.clone().sub(previous[i]).multiplyScalar(hz))),
    });
    const vx = (player.position.x - previous[0].x) * hz;
    if (vx > peakX) { peakX = vx; out.fastestStep = sample(); }
    let body = Infinity, eye = Infinity;
    for (const [i, b] of bots.entries()) {
      out.maxBotStep = Math.max(out.maxBotStep, b.position.distanceTo(previous[i + 1]));
      out.flagsRestored &&= b.agent.updateFlags === flags[i];
      for (let j = 0; j < i; j++) {
        const p = bots[j].position;
        out.peerGap = Math.min(out.peerGap, Math.hypot(p.x - b.position.x, p.z - b.position.z) - 2 * MOVE.radius);
      }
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
  out.maxBotStep = round(out.maxBotStep);
  out.peerGap = round(out.peerGap);
  out.idleDrift = round(out.idleDrift);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const hz = Number(process.argv.find(a => a.startsWith('--hz='))?.slice(5) ?? 120);
  console.log(JSON.stringify(bridgeContact({
    stepAt: Number(process.argv.find(a => a.startsWith('--step-at='))?.slice(10) ?? 1.75),
    hz, standing: process.argv.includes('--standing'), third: process.argv.includes('--third'),
    trace: process.argv.includes('--trace'),
  })));
}
