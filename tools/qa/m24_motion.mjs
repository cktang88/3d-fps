// node tools/qa/m24_motion.mjs
// Exercise the hand-only clips from the shipped donor skeleton.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LoadingManager, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GunModels } from '../../src/game/weapons/GunModels.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { measureGlove, surface } from './glove_surface.mjs';
import { inputFixture } from './input_fixture.mjs';

const { g, equip, tap, move } = await inputFixture(['m24', 'p226']);
const view = g.viewmodel, camera = view.viewCam;
// Use the in-game inspection pivot. The raw asset leaves the right cuff offscreen.
new GunModels({})._prepGun('m24', view.models.src.m24);
const asset = name => readFile(new URL('../../public/assets/' + name, import.meta.url));
const manager = new LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new Texture()) });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const donor = await asset('models/weapons/animated_reload_arms.glb');
view.models.armsReload = await loader.parseAsync(Uint8Array.from(donor).buffer, '');
view.models.tplAnims = new FPAnims(JSON.parse(await asset('anims/fp_rifle_anims.json')));
view._buildAnimatedArms();

const at = node => node.getWorldPosition(new Vector3());
const dt = 1 / 60;
// The right wrist can be attached while its cuff folds through the palm.
{
  const w = equip();
  for (let i = 0; i < 85; i++) g.update(dt);
  w.inspect();
  for (let i = 0; i < Math.round(0.32 * w.stateDur / dt); i++) g.update(dt);
  camera.updateMatrixWorld(true);
  const { mesh, ik } = view.rig.fp;
  assert(at(ik.R.hand).distanceTo(at(ik.R.end)) < 0.0001, 'right wrist detached at the cuff');
  const wrist = at(ik.R.end).project(camera);
  assert(w.state === 'inspect' && Math.max(Math.abs(wrist.x), Math.abs(wrist.y)) < 1, 'right cuff missing');
  const { index, attributes: { position, skinIndex } } = mesh.geometry;
  const name = i => mesh.skeleton.bones[skinIndex.getX(i)].name;
  const a = new Vector3(), b = new Vector3();
  let edges = 0, shortest = 1;
  for (let i = 0; i < index.count; i += 3) for (let j = 0; j < 3; j++) {
    const u = index.getX(i + j), v = index.getX(i + (j + 1) % 3);
    if (name(u) !== 'BoneTwist_01R' || name(v) !== 'Bone_R016') continue;
    const rest = a.fromBufferAttribute(position, u).distanceTo(b.fromBufferAttribute(position, v));
    const posed = mesh.getVertexPosition(u, a).distanceTo(mesh.getVertexPosition(v, b));
    shortest = Math.min(shortest, posed / rest);
    edges++;
  }
  assert(edges >= 20 && shortest > 0.17, 'compressed right cuff edge ' + shortest);
}

function check(mode) {
  const w = equip(), rig = view.rig;
  const { hand, end, fo } = rig.fp.ik.L, fingers = rig.fp.fingers.L;
  for (let i = 0; i < 75; i++) g.update(dt);
  camera.updateMatrixWorld(true);
  const grid = surface(rig);
  const start = rig.root.worldToLocal(at(hand));
  // The old cuff crossed the bottom corner even at rest. Check the
  // skinned fingertips too, so moving the hand off the mesh cannot pass.
  const cuff = at(rig.fp.ik.R.hand).project(camera);
  const right = measureGlove(rig, grid, ['R']);
  assert(cuff.y < -1, 'right wrist covers the resting silhouette');
  assert(right.overlap < 2 && Math.max(...right.gaps) < 5, 'right glove lost contact');
  const rest = measureGlove(rig, grid, ['L']);
  assert(rest.overlap < 1 && Math.max(...rest.gaps) < 3, 'M24 missed resting grip');
  w.ammo = mode === 'empty' ? 0 : w.stats.mag - 2;
  tap('KeyR');
  g.update(dt);
  assert.equal(w.reloadType, mode);
  let travel = 0, depth = 0, bend = 0, samples = 0, step = 0;
  let previous = start;
  for (let i = 0; i < 300 && w.state === 'reload'; i++, g.update(dt)) {
    const u = w.stateTime / w.stateDur;
    camera.updateMatrixWorld(true);
    const wrist = at(hand);
    assert(wrist.distanceTo(at(end)) < 0.0001, 'M24 detached wrist');
    const knuckles = at(fingers.index[0].b).lerp(at(fingers.others[6].b), 0.5);
    bend = Math.max(bend, wrist.clone().sub(at(fo)).angleTo(knuckles.sub(wrist)) * 180 / Math.PI);
    const local = rig.root.worldToLocal(wrist);
    travel = Math.max(travel, local.distanceTo(start) * rig.scale);
    step = Math.max(step, local.distanceTo(previous) * rig.scale);
    previous = local;
    const sample = measureGlove(rig, grid, ['L']);
    depth = Math.max(depth, sample.overlap);
    assert(sample.overlap < 1, mode + ' at ' + u.toFixed(3) + ' glove buried by ' + sample.overlap.toFixed(2) + ' mm');
    if (u >= 0.38 && u <= 0.43) assert(Math.min(...sample.gaps) < 4, 'M24 missed mid-clip contact');
    if (u >= 0.9) assert(Math.max(...sample.gaps) < 3, 'M24 failed to return to grip');
    samples++;
  }
  assert.equal(w.state, 'idle');
  assert(travel > 0.2 && step < 0.04, 'M24 missing or discontinuous travel');
  assert(bend < 85, 'M24 excessive wrist bend');
  console.log(w.loadout.underbarrel || 'default', mode, samples, 'poses, overlap (mm)', depth.toFixed(2), 'wrist bend (deg)', bend.toFixed(1));
}

const base = g.inventory[0].loadout;
for (const loadout of [base, { ...base, underbarrel: 'bipod', laser: 'laser', magazine: 'extmag' }]) {
  g.inventory[0].setLoadout(loadout);
  check('tac');
  check('empty');
}

// The hand-only clip also contributes a model transform. Interrupt it near
// peak tilt and immediately return to the same slot on a moving camera.
const rotation = node => camera.getWorldQuaternion(new Quaternion()).invert().multiply(node.getWorldQuaternion(new Quaternion()));
for (const hz of [60, 240]) for (const empty of [true, false]) for (const progress of [0.32, 0.61]) {
  const w = equip(), rig = view.rig, ik = rig.fp.ik.L;
  const tick = n => { for (let i = 0; i < n; i++) g.update(1 / hz); camera.updateMatrixWorld(true); };
  tick(hz);
  w.ammo = empty ? 0 : w.stats.mag - 2;
  assert(w.reload());
  tick(Math.floor(hz * w.stateDur * progress));
  assert(view.reloading && rig.fpA0 && !rig.magazine);
  const start = g.player.yaw;
  const grid = hz === 60 && progress === 0.61 ? surface(rig) : null;
  let root = rotation(rig.root), hand = rotation(ik.hand), peak = 0;
  g.switchSlot(1);
  for (let i = 0; i < Math.ceil(hz * 0.17); i++) {
    if (i === Math.round(hz * 0.05)) g.switchSlot(0);
    move(1);
    tick(1);
    const nextRoot = rotation(rig.root), nextHand = rotation(ik.hand);
    peak = Math.max(peak, root.angleTo(nextRoot), hand.angleTo(nextHand));
    assert(at(ik.hand).distanceTo(at(ik.end)) < 0.0001, 'detached wrist while returning');
    if (grid) assert(measureGlove(rig, grid, ['L']).overlap < 1, 'hand crossed the mesh while returning');
    root = nextRoot; hand = nextHand;
  }
  const turn = peak * 180 / Math.PI * hz / 60;
  assert(turn < 15, hz + ' Hz returned too abruptly, ' + turn.toFixed(1) + ' degrees per 60 Hz interval');
  assert(g.slot === 0 && w.state === 'idle' && g.player.yaw !== start);
  assert(!view.holstering && !view.reloading && !rig.fpA0);
  const grip = rig.fp.homeL.p.clone().add(rig.fp.object.position).sub(rig.fp.base).add(rig.fpLeft);
  assert(rig.root.worldToLocal(at(ik.ctrl)).distanceTo(grip) < 0.0001, 'missed resting grip');
}

// Respawning on the same rig must discard the previous life’s hand pose.
{
  const w = equip(), rig = view.rig;
  const tick = n => { for (let i = 0; i < n; i++) g.update(dt); };
  tick(60);
  w.ammo = 0;
  assert(w.reload());
  tick(Math.floor(60 * w.stateDur * 0.32));
  g.player.alive = false;
  g.respawnTimer = 1;
  tick(1);
  assert(view.reloading && rig.fpA0 && !view.holder.visible);
  g.match.pickSpawn = () => ({ pos: new Vector3(0, 0.03, 0), yaw: 0 });
  g.hud.prompt = () => {};
  g.spawnPlayer();
  tick(1);
  assert(view.rig === rig && view.holder.visible && w.state === 'equip');
  assert(!view.reloading && !rig.fpA0, 'same-slot respawn resumed the previous clip');
  const grip = rig.fp.homeL.p.clone().add(rig.fp.object.position).sub(rig.fp.base).add(rig.fpLeft);
  assert(rig.root.worldToLocal(at(rig.fp.ik.L.ctrl)).distanceTo(grip) < 0.0001, 'stale hand on respawn');
}
