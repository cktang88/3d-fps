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
