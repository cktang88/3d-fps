// node tools/qa/viewmodel_motion.mjs
// Project the shipped first-person skeletons through a moving camera without a browser or GPU.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { PRIMARY_LIST, SECONDARY_LIST, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

// Only texture pixels and the render loop are stubbed.
globalThis.self = globalThis;
globalThis.window = { __qaSkipRender: true };
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
const gradient = () => ({ addColorStop() {} });
const canvas = new Proxy({
  createRadialGradient: gradient, createLinearGradient: gradient,
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
}, { get: (o, k) => o[k] ?? (() => {}) });
globalThis.document = { createElement: () => ({ getContext: () => canvas }) };
const read = (name) => readFile(new URL('../../public/assets/' + name, import.meta.url));
const manager = new THREE.LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new THREE.Texture()) });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const load = async (name) => loader.parseAsync(Uint8Array.from(await read('models/' + name + '.glb')).buffer, '');
const models = {
  src: { optics: (await load('weapons/optics')).scene }, fp: {},
  tplAnims: new FPAnims(JSON.parse(await read('anims/fp_rifle_anims.json'))),
  armsReload: await load('weapons/animated_reload_arms'),
};
const camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 10);
const renderer = { renderer: { info: { render: { frame: 1 } } }, scene: new THREE.Scene(),
  camera: new THREE.PerspectiveCamera(), viewScene: new THREE.Scene(), viewCamera: camera };
renderer.viewScene.add(camera);
const vm = new ViewModel({ settings: { quality: 0 }, renderer }, models);
const player = { right: (v) => v.set(1, 0, 0), forward: (v) => v.set(0, 0, -1),
  velocity: new THREE.Vector3(), grounded: true, lean: 0 };
const ctx = { player, mouse: { x: 0, y: 0 }, fpcam: { bobPhase: 0, bobAmount: 0.15, dip: { x: 0 } } };

// The open edge of the sleeve is weighted to both the shoulder and upper arm.
function sleeveRim(mesh, side) {
  const { skinIndex, skinWeight } = mesh.geometry.attributes;
  const upper = mesh.skeleton.bones.findIndex((b) => b.name === 'UpArm_' + side);
  const shoulder = mesh.skeleton.bones.findIndex((b) => b.name === 'Arm_' + side);
  const rim = [];
  for (let i = 0; i < skinIndex.count; i++) {
    if (skinIndex.getX(i) === upper && skinIndex.getY(i) === shoulder && skinWeight.getY(i) > 0.2) rim.push(i);
  }
  return rim;
}

const ids = [...PRIMARY_LIST, ...SECONDARY_LIST];
const point = new THREE.Vector3(), hand = point.clone(), elbow = point.clone();
let frames = 0, worstGap = 0;
for (const id of ids) {
  const w = ctx.weapon = new Weapon(id, WEAPONS[id].defaults);
  const key = w.stats.model;
  const fp = models.fp[key] ??= parseFP(await load('fp/' + key), key);
  models.src[key] = fp.gun;
  vm.setWeapon(w);
  const r = vm.rig, mesh = r.fp.mesh;
  const arms = ['L', 'R'].map((side) => {
    const rim = sleeveRim(mesh, side);
    assert(rim.length > 0, id + ' missing sleeve weights on ' + side);
    const { index, others, thumb } = r.fp.fingers[side];
    assert.deepEqual([index.length, others.length, thumb.length], [3, 9, 3], id + ' finger chains on ' + side);
    return { side, rim, ik: r.fp.ik[side] };
  });
  for (const prone of [false, true]) {
    player.prone = prone;
    player.proneAmount = Number(prone);
    w.state = 'idle';
    for (let i = 0; i < 90; i++) vm.update(1 / 60, ctx);
    for (const mode of ['idle', 'tac', 'empty']) {
      w.state = mode === 'idle' ? 'idle' : 'reload';
      w.reloadType = mode;
      w.stateDur = 2;
      for (let i = 0; i <= 120; i++) {
        const u = i / 120, yaw = i * 0.025;
        w.stateTime = u * w.stateDur;
        camera.position.set(2 * Math.sin(yaw), prone ? 0.52 : 1.65, 3 * Math.cos(yaw));
        camera.rotation.set(0.1 * Math.cos(yaw), yaw, 0);
        ctx.fpcam.bobPhase = yaw;
        vm.update(1 / 60, ctx);
        camera.updateMatrixWorld(true);
        mesh.skeleton.update();
        frames++;
        const label = `${id} ${prone ? 'prone' : 'standing'} ${mode} frame ${i}/120`;
        for (const { side, ik, rim } of arms) {
          hand.setFromMatrixPosition(ik.hand.matrixWorld);
          const gap = hand.distanceTo(point.setFromMatrixPosition(ik.end.matrixWorld)) * 1000;
          assert(gap < 0.1, `${label} detached wrist ${side} (${gap} mm)`);
          worstGap = Math.max(worstGap, gap);
          for (const j of rim) {
            mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld).project(camera);
            // The fixed right sleeve meets the bottom edge on both sidearms. Allow the
            // lowest 5% there. The moving left sleeve must stay completely out of view.
            const bottom = side === 'R' && r.sidearm ? -0.9 : -1;
            assert(point.y <= bottom || point.y >= 1 || Math.abs(point.x) >= 1 || Math.abs(point.z) >= 1,
              `${label} exposed ${side} sleeve rim at vertex ${j}`);
          }
          if (r.sidearm && side === 'L') {
            elbow.setFromMatrixPosition(ik.fo.matrixWorld);
            for (let j = 0; j <= 12; j++) {
              point.copy(elbow).lerp(hand, j / 12).project(camera);
              assert(Math.abs(point.z) >= 1 || Math.max(Math.abs(point.x), Math.abs(point.y)) >= 0.2,
                label + ' support forearm crossed the centre');
            }
          }
        }
        if (r.magHome && u >= 0.62) {
          const drift = r.magazine.position.distanceTo(r.magHome.p) * r.scale * 1000;
          assert(drift < 0.1, `${label} prop drift after handoff (${drift} mm)`);
        }
        if (i === 56 && ((id === 'm4' && mode === 'tac') || (id === 'p226' && mode === 'empty'))) {
          point.setFromMatrixPosition((r.magGrip || r.magazine).matrixWorld).project(camera);
          const y = (1 - point.y) * 180; // health bar at y=318 in c_reload_pose.json
          assert(Math.abs(point.x) < 1 && Math.abs(point.z) < 1 && y > 0 && y < 314, label + ' carry overlaps HUD');
        }
      }
      vm.endReload(r);
    }
  }
}
console.log(`Checked ${frames} poses on ${ids.length} loadouts. Worst wrist gap ${worstGap.toFixed(4)} mm.`);

// Replay zoom, movement and slot changes through the live input and camera paths.
// Sample the glove mesh because its wrist joint alone can be below the screen.
const live = await inputFixture(['m4', 'p226']);
live.g.viewmodel.models.tplAnims = models.tplAnims;
function glovePositions(view) {
  const mesh = view.rig.fp.mesh, indices = mesh.geometry.attributes.skinIndex;
  const projected = [];
  for (let i = 0; i < indices.count; i++) {
    const name = mesh.skeleton.bones[indices.getX(i)].name;
    if (name !== 'Hand_L' && !name.startsWith('Bone_L')) continue;
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(view.viewCam);
    if (Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) < 1) {
      projected[i] = new THREE.Vector2(320 * point.x, 180 * point.y);
    }
  }
  return projected;
}

function medianStep(before, after, exiting = false) {
  const offsets = [];
  before.forEach((p, i) => { if (after[i]) offsets.push(p.distanceTo(after[i])); });
  // Near the bottom edge the shared sample disappears. The exit replay also
  // checks the change in visible vertex count so a one-frame wipe cannot pass.
  if (exiting && offsets.length <= 250) return 0;
  // Sample floor. At gunScale 1.2 the aimed P226 sits 1.2x further out (relief scales with the gun) and the refit
  // support palm seats lower on the grip, so about 230 of its glove vertices show at ADS (it was about 650).
  if (!exiting) assert(offsets.length > 200, 'insufficient glove vertices in both frames');
  offsets.sort((a, b) => a - b);
  return offsets[offsets.length >> 1];
}

for (const hz of [30, 60, 120]) for (const slot of [0, 1]) {
  const { g, equip, key, tap, mouse, move, p } = live;
  const view = g.viewmodel, w = equip(slot), rig = view.rig;
  const dt = 1 / hz, label = w.id + ' ' + hz + ' Hz';
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      move(4 * 60 * dt, Math.sin(g.time * 6) * 60 * dt);
      g.update(dt);
      view.viewCam.updateMatrixWorld(true);
      for (const ik of Object.values(view.rig.fp.ik)) {
        hand.setFromMatrixPosition(ik.hand.matrixWorld);
        const gap = hand.distanceTo(point.setFromMatrixPosition(ik.end.matrixWorld));
        assert(gap < 0.0001, label + ' wrist separated during motion');
      }
    }
    view.rig.fp.mesh.skeleton.update();
  }
  tick(Math.round(1.3 * hz));
  key('KeyW', true); key('ShiftLeft', true);
  tick(Math.round(0.45 * hz));
  assert(p.sprinting);
  mouse(2, true); tick(Math.round(0.45 * hz));
  assert(!p.sprinting && w.adsT === 1 && g.fpcam.zoom > 1);
  w.ammo = slot ? 0 : w.stats.mag - 2;
  const aimed = glovePositions(view);
  tap('KeyR'); tick();
  assert.equal(w.state, 'reload');
  const start = medianStep(aimed, glovePositions(view));
  assert(start < 2, label + ' glove popped on zoomed reload start');
  tick(Math.round(w.stateDur * 0.2 * hz));
  mouse(2, false); key('ShiftLeft', false);
  tick(Math.round(w.stateDur * 0.26 * hz));
  assert(!w.adsT && p.velocity.length() > 0 && w.state === 'reload');
  const before = glovePositions(view), yaw = p.yaw, ammo = w.ammo;
  tap(slot ? 'Digit1' : 'Digit2'); tick();
  assert(view.holstering && !view.returningToSlot && w.state !== 'reload' && g.slot === slot && p.yaw !== yaw);
  const cancel = medianStep(before, glovePositions(view));
  assert(cancel < Math.min(45, 1900 / hz), label + ' glove snapped back on slot change');
  const switchFrames = Math.ceil(0.17 * hz);
  tick(switchFrames - 2);
  assert.equal(g.slot, slot);
  tick();
  assert.equal(g.slot, 1 - slot);
  assert.equal(w.ammo, ammo, 'visual fade committed a cancelled reload');
  // The incoming draw starts below the frame. A missed first sample displays
  // a bind pose on the first switch or the previous pose on a cached rig.
  assert.equal(view.equipT, 0);
  view.rig.root.traverseVisible((o) => {
    if (!o.isMesh || o.material.transparent) return;
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      o.getVertexPosition(i, point).applyMatrix4(o.matrixWorld).project(view.viewCam);
      assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) >= 1,
        label + ' incoming rig flashed on the slot handoff');
    }
  });

  // Reverse after just one frame. The root comes up almost immediately, but the
  // hand and prop need the rest of the transition before gameplay can resume.
  equip(slot); tick(hz);
  w.ammo = w.stats.mag - 2;
  mouse(2, true); tick(hz / 2);
  tap('KeyR'); tick(); tick(Math.round(w.stateDur * 0.4 * hz));
  tap(slot ? 'Digit1' : 'Digit2'); tick();
  tap(slot ? 'Digit2' : 'Digit1'); tick();
  assert(view.holstering && view.returningToSlot && view.holsterK === 0 && w.state === 'equip');
  assert(rig.magazine.position.distanceTo(rig.magHome.p) > 0.01, 'reversal snapped prop into place');
  for (let i = 2; i < switchFrames; i++) {
    assert(view.holstering && w.state === 'equip', label + ' returned control during the fade');
    tick();
  }
  assert(g.slot === slot && !view.holstering && !view.returningToSlot && !view.reloading && w.state === 'idle');
  function checkGrip() {
    // homeL holds the arms' resting offset (FPArms.base: gunScale); object.position adds only the dynamic drop.
    const grip = rig.fp.homeL.p.clone().add(rig.fp.object.position).sub(rig.fp.base).add(rig.fpLeft);
    const at = rig.root.worldToLocal(rig.fp.ik.L.ctrl.getWorldPosition(point));
    assert(at.distanceTo(grip) < 0.0001, label + ' missed the aimed grip');
    assert(rig.magazine.position.distanceTo(rig.magHome.p) < 0.0001);
  }
  checkGrip();
  tick(hz / 2);
  assert.equal(w.adsT, 1);
  tap('KeyR'); tick();
  assert.equal(w.state, 'reload');
  for (let i = 0; w.state === 'reload' && i < 5 * hz; i++) tick();
  assert.equal(w.state, 'idle');
  checkGrip(); // include the exact first frame after a completed reload
  console.log(label, 'projected glove movement at reload start / cancel', start.toFixed(1), cancel.toFixed(1), 'px at 640×360');
}

// Interrupt at the closest point of the primary's carry arc. Following the
// entire exit catches a sweep through the camera 50–67 ms after a smooth start.
for (const hz of [60, 120, 240]) {
  const { g, equip, tap } = live;
  const view = g.viewmodel, w = equip(0), dt = 1 / hz;
  for (let i = 0; i < 90; i++) g.update(1 / 60);
  w.ammo = w.stats.mag - 1;
  tap('KeyR'); g.update(dt);
  assert.equal(w.state, 'reload');
  const remaining = 0.46 * w.stateDur - w.stateTime, steps = Math.ceil(remaining * hz);
  for (let i = 0; i < steps; i++) g.update(remaining / steps);
  function sample() {
    view.viewCam.updateMatrixWorld(true);
    view.rig.fp.mesh.skeleton.update();
    return glovePositions(view);
  }
  let last = sample(), peak = 0;
  const initial = last.filter(Boolean).length;
  assert(initial > 1000, 'close-up glove missing before switch');
  let visible = initial;
  tap('Digit2');
  for (let i = 1; i <= Math.ceil(0.17 * hz); i++) {
    g.update(dt);
    if (g.slot !== 0) break;
    const now = sample(), count = now.filter(Boolean).length;
    const label = `${hz} Hz switch at ${Math.round(i * dt * 1000)} ms`;
    const step = medianStep(last, now, true);
    assert(step < 3200 * dt, label + ' glove jumped ' + step.toFixed(1) + ' px');
    assert(Math.abs(count - visible) < initial * 36 * dt, label + ' glove vanished abruptly');
    if (i * dt < 0.06) assert(count > initial / 2, label + ' glove left the frame too early');
    peak = Math.max(peak, step);
    last = now;
    visible = count;
  }
  assert.equal(g.slot, 1);
  assert(visible < initial * 0.05, 'glove still visible at slot handoff');
  console.log(hz, 'Hz peak glove movement through close-up switch', peak.toFixed(1), 'px at 640×360');
}
