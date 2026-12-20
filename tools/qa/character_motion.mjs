// node tools/qa/character_motion.mjs
// Exercise the shipped skeletons, mixer, contact solver and visibility path without WebGL.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';
import { MOVE } from '../../src/game/Player.js';
import { PlayerBody } from '../../src/game/PlayerBody.js';
import { BotOcclusion } from '../../src/render/Occlusion.js';
import { Physics } from '../../src/core/Physics.js';
import { Level } from '../../src/world/Level.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 }); // no texture sampling
async function load(name, folder = 'characters') {
  const bytes = await readFile(new URL('../../public/assets/models/' + folder + '/' + name + '.glb', import.meta.url));
  const manager = new THREE.LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new THREE.Texture()) });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '');
}
const tpl = new CharacterTemplate(await load('soldier'), null, await load('soldier_tac'));
const V = () => new THREE.Vector3();
const pos = (ch, key) => V().setFromMatrixPosition(ch.bones[key].matrixWorld);
const makeRenderer = () => ({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 200) });

function bootChecks(ch, grade = 0) {
  const boots = [[], []], v = V();
  ch.model.traverse((o) => {
    if (!o.isSkinnedMesh || o.layers.mask !== 1) return;
    const indices = o.geometry.attributes.skinIndex;
    for (let i = 0; i < indices.count; i++) {
      const name = o.skeleton.bones[indices.getX(i)].name;
      if (/Foot|Toe/.test(name)) boots[/Left/.test(name) ? 0 : 1].push([o, i]);
    }
  });
  function sole(vertices) {
    let low = Infinity, z = 0;
    for (const [o, i] of vertices) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      if (v.y < low) { low = v.y; z = v.z; }
    }
    return low + grade * z;
  }
  assert(boots.every((boot) => boot.length > 0), 'missing boot vertices');
  return { boots, sole };
}

function plantedFeet(hz) {
  const ch = tpl.instance(0);
  const actor = { position: V(), velocity: V(), alive: true, yaw: 0, pitch: 0, crouch: 0 };
  ch.stanceYaw = -0.42;
  ch.onSpawn(actor);
  const { boots, sole } = bootChecks(ch);
  let worst = 0;
  for (const crouch of [0, 1]) {
    actor.crouch = crouch;
    let previous;
    // Cover an entire loop after the transition, including the first three source keys.
    for (let frame = 0; frame < 4 * hz; frame++) {
      ch.update(1 / hz, actor);
      if (frame < hz) continue;
      const feet = ['lFoot', 'rFoot', 'lToe', 'rToe'].map((k) => pos(ch, k));
      if (previous) {
        const delta = Math.max(...feet.map((p, i) => p.distanceTo(previous[i])));
        assert(delta < 0.006, 'stationary foot popped at the idle loop boundary');
      }
      previous = feet;
      if (frame % Math.ceil(hz / 4)) continue;
      for (const vertices of boots) {
        const low = sole(vertices);
        worst = Math.max(worst, Math.abs(low));
        assert(Math.abs(low) < 0.016, 'boot floated or clipped the floor by ' + low + ' m');
      }
    }
  }
  // The toe base can be clear while the front of the skinned boot drags. Exercise
  // both sides of the directional blend, including the sharp toe roll on the right strafe.
  let swingLow = Infinity;
  for (const [vx, vz, crouch] of [[0, -1.4, 0], [1.4, 0, 0], [-1.4, 0, 0], [0, 1.4, 0], [0, -1.4, 1]]) {
    actor.position.set(0, 0, 0);
    actor.velocity.set(vx, 0, vz);
    actor.crouch = crouch;
    ch.gaitPhase = 0.2;
    ch.onSpawn(actor);
    const last = [null, null], swing = [0, 0], support = [0, 0];
    for (let frame = 0; frame < 3 * hz; frame++) {
      actor.position.addScaledVector(actor.velocity, 1 / hz);
      ch.update(1 / hz, actor);
      if (frame < hz) continue;
      const low = boots.map(sole);
      assert(Math.min(...low) < 0.022, 'both boots floating in a walk');
      for (let k = 0; k < 2; k++) {
        const ankle = pos(ch, k ? 'rFoot' : 'lFoot').y;
        if (last[k] != null) assert(Math.abs(ankle - last[k]) < Math.min(0.065, 3.2 / hz), 'ankle popped at toe-off');
        last[k] = ankle;
        if (low[k] < 0.01) support[k]++;
        if (!ch._fl[k].locked) {
          swing[k]++;
          swingLow = Math.min(swingLow, low[k]);
          assert(low[k] > -0.008, 'swinging boot crossed floor by ' + (-low[k]) + ' m');
        }
      }
    }
    assert(swing.every((n) => n > 0) && support.every((n) => n > 0), 'missed a footfall or swing');
  }
  // A run has a flight phase, but both boots must touch down on every stride.
  actor.crouch = 0;
  actor.position.set(0, 0, 0);
  actor.velocity.set(0, 0, -3.1);
  ch.gaitPhase = 0.2;
  ch.onSpawn(actor);
  const last = [hz, hz];
  // Track the visible head centre in the runner's frame, including the stride seam.
  const head = new THREE.Box3();
  let previousZ, maxSurge = 0;
  let contacts = 0;
  for (let frame = 0; frame < 3 * hz; frame++) {
    actor.position.addScaledVector(actor.velocity, 1 / hz);
    ch.update(1 / hz, actor);
    if (frame < hz) continue;
    const centre = pos(ch, 'head').lerp(pos(ch, 'headTop'), 0.435).sub(actor.position);
    head.expandByPoint(centre);
    if (previousZ !== undefined) maxSurge = Math.max(maxSurge, Math.abs(centre.z - previousZ) * hz);
    previousZ = centre.z;
    const low = boots.map(sole);
    for (let i = 0; i < 2; i++) {
      if (low[i] < 0.01) last[i] = frame;
      assert(low[i] > -0.02 && frame - last[i] < 0.7 * hz, 'missed or clipped running footfall');
    }
    if (Math.min(...low) < 0.01) contacts++;
  }
  assert(contacts > 0.4 * 2 * hz, 'too much time suspended while running');
  const span = head.getSize(V());
  assert(span.z < 0.065 && maxSurge < 1.6, `${hz} Hz head lurched ${span.z} m at ${maxSurge} m/s`);
  assert(span.y > 0.03 && span.y < 0.07, `${hz} Hz running head bounce ${span.y} m`);
  return { worst, swingLow, contactPct: Math.round(100 * contacts / (2 * hz)), headTravel: span.z };
}

// The bend plane changes during a turn. Measure the rendered anchor while the
// boot is grounded, and catch delayed snaps when a crouch blend finishes.
function turningContacts(hz, player, crouch, grade) {
  const dt = 1 / hz, physics = { raycast: (p) => ({ point: { y: -grade * p.z } }) };
  const actor = { position: V(), velocity: V(), alive: true, grounded: true, yaw: 0, pitch: 0, crouch: 0, game: { physics } };
  const body = player ? new PlayerBody({ renderer: makeRenderer(), player: actor, started: true, charTemplate: tpl, physics }) : null;
  const ch = body?.ch ?? tpl.instance(1);
  ch.stanceYaw = -0.42;
  ch.gaitPhase = 0.2;
  if (!body) ch.onSpawn(actor);
  const { boots, sole } = bootChecks(ch, grade);
  const last = [null, null], samples = [0, 0];
  let drift = 0, jump = 0;
  for (let frame = 0; frame < hz * 2.4; frame++) {
    const t = actor.time = frame * dt;
    actor.yaw = 0.6 * Math.sin(6 * t);
    actor.crouching = crouch && Math.sin(4 * t) > 0;
    actor.crouch = THREE.MathUtils.damp(actor.crouch, actor.crouching ? 1 : 0, 8, dt);
    actor.velocity.set((crouch ? 0.84 : 1.57) * Math.sin(4 * t), 0, -(crouch ? 1.05 : 1.15) * Math.cos(4 * t));
    actor.position.addScaledVector(actor.velocity, dt);
    actor.position.y = (body ? 0 : 0.05) - grade * actor.position.z;
    if (body) {
      body.game.renderer.camera.position.copy(actor.position).y += 1.54;
      body.update(dt);
    } else ch.update(dt, actor);
    if (t < 0.4) continue;
    for (let i = 0; i < 2; i++) {
      const foot = pos(ch, i ? 'rFoot' : 'lFoot'), f = ch._fl[i];
      if (last[i] !== null) jump = Math.max(jump, Math.abs(foot.y - last[i]));
      last[i] = foot.y;
      if (!f.locked || f.w < 0.99 || f.step || sole(boots[i]) > 0.02) continue;
      const pinned = f.anchor ? pos(ch, i ? 'rToe' : 'lToe') : foot;
      drift = Math.max(drift, Math.hypot(pinned.x - f.P.x, pinned.z - f.P.z));
      samples[i]++;
    }
  }
  const label = (player ? 'player' : 'bot') + (crouch ? ' crouching' : grade ? ' on ramp' : ' turning') + ' at ' + hz + ' Hz';
  assert(samples.every(n => n > hz / 4), label + ' missed planted contacts');
  assert(drift < 0.02, label + ' missed a planted anchor by ' + drift + ' m');
  assert(jump < 2.1 * dt, label + ' ankle jumped ' + jump + ' m');
}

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
  const scene = game.renderer.scene;
  scene.add(ch.root);
  let blocked = false, passes = 0, frame = 0;
  const update = ch.pivot.updateMatrixWorld;
  ch.pivot.updateMatrixWorld = function(force) {
    passes++;
    update.call(this, force);
  };
  culler._blocked = () => blocked; // deterministic wall, preserving the real hide/reveal timing
  function tick() {
    bot.position.addScaledVector(bot.velocity, dt);
    bot.head.copy(bot.position).y += 1.6;
    ch.update(dt, bot);
    // Model a secondary camera, a possible reveal and the main draw.
    const draw = () => {
      scene._botDrawFrame = frame;
      try { scene.updateMatrixWorld(); }
      finally { scene._botDrawFrame = undefined; }
    };
    frame++;
    passes = 0;
    draw();
    assert.equal(passes, 1, 'new frame skipped its first pose');
    const hidden = ch._hidden;
    culler.update();
    passes = 0;
    draw();
    assert.equal(passes, Number(hidden && !ch._hidden), 'only resample a revealed pose');
    const before = ch.bones.rFoot.matrixWorld.clone();
    ch.root.updateMatrixWorld(true);
    assert(ch.bones.rFoot.matrixWorld.equals(before), 'cached foot stale on reveal');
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

// Compare against the same idle animation so breathing and crouch motion
// don't count as lean. A turned view also checks the world-space direction.
function playerLean() {
  const yaw = 0.74, right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const p = { alive: true, grounded: true, position: V(), velocity: V(), yaw, pitch: 0, lean: 0 };
  const makeBody = player => new PlayerBody({ renderer: makeRenderer(), player, started: true, charTemplate: tpl });
  const control = makeBody({ ...p }), body = makeBody(p);
  for (const ch of [control.ch, body.ch]) { ch.stanceYaw = -0.42; ch.gaitPhase = 0.2; }
  const delta = k => pos(body.ch, k).sub(pos(control.ch, k));
  for (const crouch of [false, true]) {
    p.crouching = control.game.player.crouching = crouch;
    const reach = crouch ? MOVE.leanCrouch : MOVE.leanOffset;
    for (const lean of [0, 1, -1, 0.5, 0]) {
      p.lean = lean;
      for (let i = 0; i < 60; i++) {
        control.update(1 / 60);
        body.update(1 / 60);
        for (const k of ['hips', 'lFoot', 'rFoot']) assert(delta(k).length() < 1e-5, 'lean moved ' + k);
      }
      const head = delta('head').lerp(delta('headTop'), 0.5);
      if (!lean) assert(head.length() < 1e-5, 'lean persisted after release');
      else {
        const shift = head.dot(right) / lean;
        assert(shift > 0.65 * reach && shift < reach, 'head left the lean arc');
        assert(delta('spine2').dot(right) / lean > 0.3 * reach, 'shoulders stayed behind');
        if (Math.abs(lean) === 1) assert(head.y < -0.01 && head.y > -0.14, 'head missed the downward arc');
      }
    }
  }
}
playerLean();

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
  assert(ch.proneAction.getEffectiveWeight() > 0.99);
  // Rotate faster than the hip turn cap. The eye stays over the head even while the
  // body is catching up, and the visual offset must not turn into a crawling step.
  for (let i = 0; i < hz; i++) {
    if (i < hz / 2) p.yaw += THREE.MathUtils.degToRad(600) * dt;
    tick(1, true);
    assert(pos(ch, 'head').sub(p.position).setY(0).length() < 0.05, 'head left the eye on a prone pivot');
    assert.equal(ch.crawlPhase, 0, 'turning in place advanced the crawl');
  }
  p.yaw = 0;
  for (let i = 0; i < hz; i++) tick(1, true);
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

for (const hz of [30, 60, 120, 144, 240]) {
  for (const player of [false, true]) {
    turningContacts(hz, player, false, 0);
    turningContacts(hz, player, true, 0);
    turningContacts(hz, player, false, 0.09);
  }
}
for (const hz of [30, 60, 120, 144]) {
  const { worst, swingLow, contactPct, headTravel } = plantedFeet(hz), gap = reveal(hz), { highest, lowest } = crawl(hz);
  console.log(hz, 'Hz passed, boot error', worst.toFixed(3), 'm, lowest swing', swingLow.toFixed(3), 'm, run contact', contactPct + '%, fore/aft head travel', headTravel.toFixed(3), 'm, max reveal delta', gap.toFixed(3), 'm, prone top', highest.toFixed(3), 'm, lowest sampled vertex', lowest.toFixed(3), 'm');
}

async function poseMatrices() {
  const stats = WEAPONS.m4, { model } = stats;
  tpl.gunModels = { src: { [model]: parseFP(await load(model, 'fp'), model).gun } };
  const ch = tpl.instance(0), dt = 1 / 60;
  const weapon = { id: 'm4', stats, state: 'idle', stateTime: 0, stateDur: 1 };
  const actor = { weapon, position: V(), velocity: V(), alive: true, yaw: 0, pitch: 0, crouch: 0 };
  ch.onSpawn(actor);
  ch.attachWeapon(actor);
  const bones = [];
  ch.model.traverse(o => { if (o.isBone) bones.push(o); });
  assert(ch.weaponObj && ch.mag && ch.muzzleObj && bones.length > 40, 'missing rig or prop');
  const tips = bones.filter(o => /Hand/.test(o.name) && !o.children.length);
  assert(tips.length >= 2);
  let refreshes = 0, carried = 0;
  for (const tip of tips) {
    const update = tip.updateMatrix;
    tip.updateMatrix = function () { refreshes++; update.call(this); };
  }
  const nodes = [...bones, ch.weaponObj, ch.mag.parent, ch.muzzleObj];
  const pose = nodes.map(() => new THREE.Matrix4());
  for (let i = 0; i < 180; i++) {
    actor.velocity.set(Math.sin(i / 20), 0, -1.4);
    actor.position.addScaledVector(actor.velocity, dt);
    actor.yaw = Math.sin(i / 50);
    actor.pitch = Math.cos(i / 20) * 0.4;
    actor.crouch = +(i >= 35 && i < 90);
    weapon.state = i >= 45 && i < 105 ? 'reload' : 'idle';
    weapon.stateTime = (i - 45) * dt;
    if (i === 110) ch.onThrow();
    refreshes = 0;
    ch.update(dt, actor);
    assert.equal(refreshes, tips.length, 'expected one fingertip refresh per pose');
    // Animation consumers can read the pose before Three traverses the scene.
    // Every bone, including fingertips, must already agree with a full refresh.
    nodes.forEach((node, n) => pose[n].copy(node.matrixWorld));
    ch.root.updateMatrixWorld(true);
    nodes.forEach((node, n) => assert(pose[n].equals(node.matrixWorld), node.name + ' stale on frame ' + i));
    const engaged = ch.magWell && ch.mag.position.distanceTo(ch.magHome.p) < ch.magWell.reach + ch.magWell.band;
    if (ch.mag.visible && !ch.mag.position.equals(ch.magHome.p) && !engaged) {
      // In-hand offset moves the authored grab point to the current palm (in and near the well the magazine
      // follows the well instead: tools/qa/mag_fit.test.mjs).
      const offset = V().subVectors(ch.mag.position, ch.magHome.p);
      offset.applyMatrix3(new THREE.Matrix3().setFromMatrix4(ch.mag.parent.matrixWorld));
      const grab = ch.magGrabLocal.clone().applyMatrix4(ch.weaponObj.matrixWorld).add(offset);
      assert(grab.distanceTo(pos(ch, 'lHand').lerp(pos(ch, 'lMid'), 0.5)) < 1e-6, 'carried prop lagged the palm');
      carried++;
    }
  }
  assert(ch.handOff && ch.lGripWorld && carried, 'arm solve skipped');
}

await poseMatrices();

// The spare must be available at respawn. Once the old body is hidden,
// leaving it in the scene would still traverse its skeleton on every draw.
async function bodyReuse() {
  const { g } = await inputFixture(['m4']);
  g.charTemplate = tpl;
  g.materials = { applyIndoor() {} };
  const bot = g.addBot(1), dt = 1 / 64;
  bot.weapon = g.inventory[0];
  bot.pickLoadout = () => {};
  function spawn() {
    bot.spawn(V(), 0);
    bot.model.attachWeapon(bot);
    bot.perceiveTimer = bot.thinkTimer = Infinity;
    bot.moveTarget = V().set(0, 0, -8);
    assert(bot.model.root.visible && bot.model.root.parent === g.renderer.scene);
    assert(!bot.model.dying && bot.model.weaponObj.parent === bot.model.root);
    bot.update(dt);
  }
  function advance(seconds) {
    for (let i = 0; i < seconds / dt; i++) bot.update(dt);
  }
  spawn();
  for (const mode of ['ragdoll', 'topple', 'clip']) {
    const old = bot.model;
    assert(!bot.spareModel.root.parent);
    old.forceDeathMode = mode;
    bot.alive = false;
    advance(4);
    assert(old.dying.mode === mode && old.dying.still, mode + ' failed to settle');
    const time = old.mixer.time;
    spawn();
    assert(bot.corpse === old && old.root.parent === g.renderer.scene);
    advance(2);
    assert.equal(old.mixer.time, time, 'a settled pose kept sampling');
    const y = old.pivot.position.y;
    advance(2);
    assert(old.root.visible && old.pivot.position.y < y, 'the settled body did not sink');
    advance(2);
    assert(!bot.corpse && !old.root.visible && !old.root.parent && !old.weaponObj.visible);
  }
  spawn();
}

await bodyReuse();

// Drive the shipped rig through a fatal hit. Starting a new simulation from
// the same source pose should give the same fall at every display refresh.
function fall(hz, x, crouch = 0, speed = 0) {
  const ch = tpl.instance(1);
  const actor = { position: V(), velocity: V().set(0, 0, -speed), alive: true, yaw: 0, pitch: 0, crouch };
  ch.stanceYaw = -0.42;
  ch.gaitPhase = 0.3;
  ch.onSpawn(actor);
  for (let i = 0; i < 60; i++) {
    actor.position.addScaledVector(actor.velocity, 1 / 60);
    ch.update(1 / 60, actor);
  }
  const keys = ['hips', 'head', 'lFoot', 'rFoot', 'lToeEnd', 'rToeEnd', 'lHand', 'rHand', 'lFore', 'rLeg'];
  const initial = keys.map(key => pos(ch, key));
  const bounds = ch._skinBounds.map(s => s.mesh.boundingSphere);
  actor.health = 0;
  ch.onHit(actor, { dir: V().set(x, 0, 0), point: pos(ch, 'spine2'), part: 'torso' });
  actor.alive = false;
  ch.update(0, actor);
  const death = ch.dying;
  assert.equal(death.mode, 'ragdoll');
  ch.update(0, actor);
  assert.equal(ch.dying, death);
  keys.forEach((key, i) => assert(pos(ch, key).distanceTo(initial[i]) < 1e-5, 'snap at ' + key));
  const samples = [];
  const knee = ch.bones.lLeg.quaternion.clone();
  let flex = 0;
  for (let i = 1; i <= 3 * hz; i++) {
    ch.update(1 / hz, actor);
    flex = Math.max(flex, knee.angleTo(ch.bones.lLeg.quaternion));
    if (i % (hz / 10)) continue;
    for (const key of keys) {
      const p = pos(ch, key);
      assert(p.y > -0.04 && p.y < 2, key + ' outside floor or ceiling at ' + i / hz + 's');
      samples.push(p);
    }
  }
  assert((samples[1].x - initial[1].x) * x > 0.025, 'upper body moved against the impact');
  assert(flex > 0.25, 'rigid knee');
  assert(death.still && !death.ragdoll && pos(ch, 'head').y < 0.38 && pos(ch, 'hips').y < 0.36);
  const rest = pos(ch, 'head');
  ch.update(0.1, { alive: false, position: V().set(50, 50, 50) });
  assert(rest.equals(pos(ch, 'head')), 'settled pose drifted on body swap');
  ch.onSpawn(actor);
  ch._skinBounds.forEach((s, i) => assert.equal(s.mesh.boundingSphere, bounds[i]));
  assert(!ch.lastHit && !ch.dying);
  return samples;
}

for (const x of [-1, 1]) {
  const baseline = fall(60, x);
  for (const hz of [30, 120]) {
    fall(hz, x).forEach((p, i) => assert(p.distanceTo(baseline[i]) < 1e-5, 'frame-dependent fall'));
  }
}
fall(60, -1, 1);
fall(60, 1, 0, 4);

// A sideways fall on a stair flight must respect both the pitch of the
// collision mesh and the adjacent wall, even with an occasional long frame.
async function stairFall() {
  const physics = await Physics.create();
  const level = new Level({ physics }, { get: id => id, surface: () => 'metal' });
  physics.addStaticBox(V().set(0, -0.5, 0), V().set(10, 0.5, 10));
  physics.addStaticBox(V().set(0.68, 1, 0), V().set(0.1, 3, 6));
  level.stairs('steel', 0, 0, 0, 4, 2, 4, 0, { open: true });
  physics.step(1 / 60);
  const ch = tpl.instance(1);
  const actor = { game: { physics }, position: V().set(0, 1, 2), velocity: V(), alive: true, yaw: 0, pitch: 0, crouch: 0 };
  ch.stanceYaw = -0.42;
  ch.onSpawn(actor);
  for (let i = 0; i < 60; i++) ch.update(1 / 60, actor);
  actor.alive = false;
  ch.onHit(actor, { dir: V().set(1, 0, 0) });
  let furthest = 0;
  for (let i = 0; i < 180; i++) {
    ch.update(i % 33 ? 1 / 60 : 0.1, actor);
    for (const key of ['hips', 'head', 'lHand', 'rHand', 'lFoot', 'rFoot', 'lLeg', 'rLeg']) {
      const p = pos(ch, key);
      assert(p.x < 0.58 && p.y >= p.z / 2, 'landmark outside wall or stair ramp ' + key);
      furthest = Math.max(furthest, p.x);
    }
  }
  assert(furthest > 0.45 && ch.dying.still && physics.nSimBodies === 0);
  physics.world.free();
}
await stairFall();

// Strafe across the run/backpedal boundary in both directions, including
// across the yaw seam. The hips must turn through the front of the stance.
function botStrafeTurns() {
  const up = V();
  for (const hz of [30, 60, 120]) for (const side of [-1, 1]) {
    const ch = tpl.instance(1), yaw = side < 0 ? 0 : Math.PI;
    const velocity = V().set(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(side * 3.3);
    const bot = { alive: true, position: V(), velocity, yaw, pitch: 0, crouch: 0 };
    ch.stanceYaw = -0.5;
    ch.gaitPhase = 0.23;
    ch.onSpawn(bot);
    let ran = false, backed = false;
    for (let i = 0; i < 3 * hz; i++) {
      const angle = yaw + 0.7 * Math.sin(4 * i / hz);
      bot.yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
      bot.position.addScaledVector(velocity, 1 / hz);
      ch.update(1 / hz, bot);
      if (i < hz / 2) continue;
      ran ||= ch.runMode;
      backed ||= !ch.runMode;
      const label = `${hz} Hz strafe ${side} frame ${i}`;
      assert(Math.cos(ch.bodyYaw - bot.yaw) > -0.8, label + ' turned hips backwards');
      up.setFromMatrixColumn(ch.bones.head.matrixWorld, 1).normalize();
      assert(up.y > 0.5, label + ' rolled head sideways');
    }
    assert(ran && backed, 'missed a strafe direction change');
    // A Veteran can look around faster than the hips and chest follow.
    // Even when the target crosses directly behind, keep the head upright.
    for (let i = 0; i < 3 * hz; i++) {
      const angle = yaw + side * 9 * i / hz;
      bot.yaw = Math.atan2(Math.sin(angle), Math.cos(angle));
      bot.position.addScaledVector(velocity, 1 / hz);
      ch.update(1 / hz, bot);
      up.setFromMatrixColumn(ch.bones.head.matrixWorld, 1).normalize();
      assert(up.y > 0.5, `${hz} Hz quick turn ${side} frame ${i} flipped the head`);
    }
  }
}
botStrafeTurns();

// The full-body throw had a short run of head keys that folded the neck
// over on a moving lower body. Sample through the release on both stances.
for (const hz of [30, 60, 120]) for (const crouch of [0, 1]) {
  const ch = tpl.instance(1), bot = { alive: true, position: V(), velocity: V().set(0, 0, crouch ? -1.4 : -3.4), yaw: 0, pitch: 0, crouch };
  ch.stanceYaw = -0.43;
  ch.gaitPhase = 0;
  ch.onSpawn(bot);
  let full = false;
  for (let frame = 0; frame < 3 * hz; frame++) {
    if (frame === hz) ch.onThrow();
    bot.position.addScaledVector(bot.velocity, 1 / hz);
    ch.update(1 / hz, bot);
    if (frame < hz) continue;
    full ||= ch.oneShotW === 1;
    const up = V().setFromMatrixColumn(ch.bones.head.matrixWorld, 1).normalize();
    assert(up.y > 0.5, `${hz} Hz head folded during moving throw at frame ${frame}`);
  }
  assert(full && !ch.oneShot, 'missed the full gesture or its recovery');
}

// Measure the whole pose after the mocap, acceleration and gaze layers.
function botPosture(speed, crouch = 0) {
  const ch = tpl.instance(1);
  const bot = { alive: true, position: V(), velocity: V().set(0, 0, -speed), yaw: 0, pitch: 0, crouch };
  ch.stanceYaw = -0.43;
  ch.gaitPhase = 0;
  ch.onSpawn(bot);
  let tilt = 0, height = 0;
  for (let i = 0; i < 180; i++) {
    bot.position.addScaledVector(bot.velocity, 1 / 60);
    ch.update(1 / 60, bot);
    if (i < 60) continue;
    const torso = pos(ch, 'neck').sub(pos(ch, 'hips'));
    tilt += THREE.MathUtils.radToDeg(Math.atan2(-torso.z, torso.y));
    height += pos(ch, 'head').lerp(pos(ch, 'headTop'), 0.435).y;
  }
  return { tilt: tilt / 120, height: height / 120 };
}

const idle = botPosture(0), walk = botPosture(1.1), jog = botPosture(2);
const run = botPosture(3.4), sprint = botPosture(5.4);
assert(idle.tilt < 13 && walk.tilt > 3 && walk.tilt < jog.tilt, 'idle or walking tilt');
assert(jog.tilt < run.tilt && run.tilt < 17 && sprint.tilt > 17 && sprint.tilt < 26, 'run and sprint lean');
assert(Math.abs(botPosture(2.65).tilt - botPosture(2.3).tilt) < 5, 'jog-to-run tilt discontinuity');
const low = botPosture(0, 1), sneak = botPosture(1.4, 1);
assert(low.tilt < 33 && sneak.height - low.height < 0.15, 'crouch rose too far on the first step');

// Count complete cycles instead of assuming that foot speed is constant
// during the flight and support parts of a sprint.
function botCadence(x, z, yaw = 0) {
  const ch = tpl.instance(0);
  const bot = { alive: true, position: V(), velocity: V().set(x, 0, z), yaw: 0, pitch: 0, crouch: 0 };
  ch.stanceYaw = -0.42;
  ch.gaitPhase = 0.2;
  ch.onSpawn(bot);
  let cycles = 0;
  for (let i = 0; i < 240; i++) {
    bot.yaw = yaw * Math.min(1, i / 60);
    bot.position.addScaledVector(bot.velocity, 1 / 60);
    const phase = ch.gaitPhase;
    ch.update(1 / 60, bot);
    const advance = (ch.gaitPhase - phase + 1) % 1;
    assert(advance < 0.1, 'gait reversed or jumped during a steady run');
    if (i >= 60) cycles += advance;
  }
  return 2 * cycles / 3;
}

const retreat = botCadence(0, 3.2), dash = botCadence(0, -6.8);
assert(retreat > 3 && retreat <= 4.3 && dash > retreat && dash < 5, 'bot step frequency');
assert(Math.abs(botCadence(1.7, 0) - botCadence(-1.7, 0)) < 0.05, 'unequal lateral cadence');
assert(botCadence(0, -3.8, 120 * Math.PI / 180) < 4.5, 'run-to-backpedal crossover');

// The lowered and sprint carries share one transition back to the look direction.
for (const hz of [30, 60, 120]) {
  const ch = tpl.instance(1);
  const weapon = { id: 'm4', stats: WEAPONS.m4, state: 'idle', stateTime: 0, stateDur: 1 };
  const bot = { alive: true, weapon, position: V(), velocity: V().set(0, 0, -6.2), yaw: 0, pitch: 0, crouch: 0, aimUp: false };
  ch.stanceYaw = -0.43;
  ch.gaitPhase = 0;
  ch.onSpawn(bot);
  ch.attachWeapon(bot);
  for (let i = 0; i < hz + Math.ceil(hz / 4); i++) {
    if (i === hz) {
      assert(ch.carryW > 0.95, 'missed the full sprint pose');
      bot.aimUp = true;
      bot.velocity.z = -3.2;
    }
    bot.position.addScaledVector(bot.velocity, 1 / hz);
    ch.update(1 / hz, bot);
  }
  const forward = V().setFromMatrixColumn(ch.weaponObj.matrixWorld, 2).normalize().negate();
  const angle = THREE.MathUtils.radToDeg(forward.angleTo(V().set(0, 0, -1)));
  assert(angle < 2, `${hz} Hz sprint carry still tilted ${angle} degrees after 250 ms`);
}
