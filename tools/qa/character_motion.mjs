// node tools/qa/character_motion.mjs
// Exercise the shipped skeletons, mixer, contact solver and visibility path without WebGL.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { MOVE } from '../../src/game/Player.js';
import { PlayerBody } from '../../src/game/PlayerBody.js';
import { BotOcclusion } from '../../src/render/Occlusion.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 }); // no texture sampling
async function load(name) {
  const bytes = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
}
const tpl = new CharacterTemplate(await load('soldier'), null, await load('soldier_tac'));
const V = () => new THREE.Vector3();
const pos = (ch, key) => V().setFromMatrixPosition(ch.bones[key].matrixWorld);
const makeRenderer = () => ({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 200) });

function reveal(hz) {
  const dt = 1 / hz, game = { renderer: makeRenderer() };
  const camera = game.renderer.camera;
  camera.position.set(0, 1.55, 4);
  camera.updateMatrixWorld();
  const ch = tpl.instance(1);
  ch.stanceYaw = -0.42;
  ch.gaitPhase = 0.2;
  const bot = { model: ch, position: V(), velocity: V(), head: V(), alive: true, crouch: 0, yaw: 0, pitch: 0, game };
  game.bots = [bot];
  ch.onSpawn(bot);
  const culler = new BotOcclusion(game);
  let blocked = false;
  culler._blocked = () => blocked; // deterministic wall, preserving the real hide/reveal timing
  function tick() {
    bot.position.addScaledVector(bot.velocity, dt);
    bot.head.copy(bot.position).y += 1.6;
    ch.update(dt, bot);
    culler.update();
    ch.root.updateMatrixWorld(true);
  }
  const feet = () => ['lFoot', 'rFoot', 'lToe', 'rToe'].map((k) => pos(ch, k));
  for (let i = 0; i < hz; i++) tick();
  assert(ch._footLockOn && !ch.crawlAction);
  let worst = 0;
  for (const extra of [0, 1, 2, 3]) {
    blocked = true;
    for (let i = 0; i < 5; i++) tick();
    assert(ch._hidden && ch._occHidden.length && !ch._footLockOn);
    const hidden = ch._occHidden;
    let samples = 0;
    for (let i = 0; i < 2.5 * hz + extra; i++) {
      bot.velocity.z = i < 2 * hz ? (extra % 2 ? 2.8 : -2.8) : 0;
      tick();
      if (!ch._lodAcc) samples++;
      assert(ch._matrixFrame !== ch._frame, 'hidden bot ran the full procedural pass');
    }
    assert(samples > 0 && samples <= 41, 'unexpected mixer rate behind the wall');
    const before = feet();
    blocked = false;
    tick();
    assert(!ch._hidden && hidden.every((o) => o.visible) && ch._matrixFrame === ch._frame);
    for (const [i, v] of feet().entries()) {
      worst = Math.max(worst, v.distanceTo(before[i]));
      assert(v.y > 0 && v.y < 0.25, 'foot displaced vertically on reveal');
    }
    assert(worst < 0.05, 'old contact anchors snapped the feet on reveal');
  }
  return worst;
}

function crawl(hz) {
  const dt = 1 / hz, renderer = makeRenderer();
  const p = { alive: true, grounded: true, position: V(), velocity: V(), yaw: 0, pitch: 0, time: 0 };
  const body = new PlayerBody({ renderer, player: p, started: true, charTemplate: tpl });
  const ch = body.ch;
  ch.stanceYaw = -0.42;
  const joints = ['hips', 'head', 'lLeg', 'rLeg', 'lToe', 'rToe', 'lHand', 'rHand'];
  let previous, highest = 0, lowest = Infinity;
  function tick(t, intent, speed = 0) {
    p.proneAmount = t;
    p.prone = p.crouching = intent;
    p.time += dt;
    p.velocity.z = -speed;
    p.position.addScaledVector(p.velocity, dt);
    renderer.camera.position.copy(p.position).y += THREE.MathUtils.lerp(MOVE.eyeStand, MOVE.eyeProne, t);
    body.update(dt);
    const pose = joints.map((k) => pos(ch, k).sub(body.actor.position));
    if (previous) {
      const delta = Math.max(...pose.map((v, i) => v.distanceTo(previous[i])));
      assert(delta < (speed ? 9 : 17) * dt, 'discontinuous joint motion at ' + hz + ' Hz');
    }
    previous = pose;
    if (t > 0) assert(!ch._footLockOn && pose.every((v) => v.y > 0), 'bent limb below floor');
  }
  function checkMesh(prone) {
    const bounds = new THREE.Box3();
    ch.model.traverse((o) => {
      if (!o.isSkinnedMesh || o.layers.mask !== 1) return;
      o.computeBoundingBox();
      bounds.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
    });
    lowest = Math.min(lowest, bounds.min.y);
    assert(bounds.min.y > -0.05 && bounds.min.y < 0.03, 'body clipped or floated above the floor');
    if (prone) {
      highest = Math.max(highest, bounds.max.y);
      assert(bounds.max.y < MOVE.eyeProne, 'prone body above the eye');
    }
  }
  for (let i = 0; i < hz; i++) tick(0, false);
  const n = Math.ceil(0.35 * hz);
  for (let i = 1; i <= n; i++) {
    tick(i / n, true);
    if (i % Math.ceil(n / 4) === 0) checkMesh(false);
  }
  for (let i = 0; i < hz; i++) tick(1, true);
  assert.equal(ch.crawlPhase, 0, 'the camera offset advanced the gait');
  assert(pos(ch, 'head').sub(p.position).setY(0).length() < 0.05);
  assert(ch.proneAction.getEffectiveWeight() > 0.99);
  const reach = [];
  for (let i = 0; i < 2 * hz; i++) {
    tick(1, true, MOVE.crawl);
    if (i % Math.ceil(hz / 8) === 0) checkMesh(true);
    reach.push(pos(ch, 'lHand').z - p.position.z);
  }
  assert(ch.crawlAction.getEffectiveWeight() > 0.99 && Math.max(...reach) - Math.min(...reach) > 0.25);
  for (let i = 0; i < hz; i++) tick(1, true);
  assert(Math.abs(ch.crawlPhase - (2 * MOVE.crawl / MOVE.crawlCycle) % 1) < 0.001, 'incorrect stride length');
  for (let i = 1; i <= n; i++) tick(1 - i / n, false);
  assert(ch._footLockOn && !ch.crawlAction.getEffectiveWeight());
  return { highest, lowest };
}

for (const hz of [30, 60, 120, 144]) {
  const gap = reveal(hz), { highest, lowest } = crawl(hz);
  console.log(hz, 'Hz passed, max reveal delta', gap.toFixed(3), 'm, prone top', highest.toFixed(3), 'm, lowest sampled vertex', lowest.toFixed(3), 'm');
}
