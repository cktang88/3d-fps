// node tools/qa/sleeve_clearance.mjs
// Exercise the actual wide-angle, zoom and holster cameras in a tight corner.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { FPAnims } from '../../src/game/weapons/FPAnims.js';
import { inputFixture } from './input_fixture.mjs';

// Find real open edges independently of skin weights. Weld duplicate positions
// across UV seams, then retain edges belonging to just one triangle.
function openRims(mesh) {
  const { index, attributes: { position } } = mesh.geometry;
  const n = position.count, ids = new Map(), edges = new Map(), vertices = [];
  for (let i = 0; i < n; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i)].map(x => Math.round(x * 1e5)).join(',');
    if (!ids.has(key)) ids.set(key, i);
    vertices.push(ids.get(key));
  }
  for (let i = 0; i < index.count; i += 3) for (let j = 0; j < 3; j++) {
    const a = vertices[index.getX(i + j)], b = vertices[index.getX(i + (j + 1) % 3)];
    const key = Math.min(a, b) * n + Math.max(a, b);
    edges.set(key, (edges.get(key) ?? 0) + 1);
  }
  const ends = new Set();
  for (const [edge, count] of edges) if (count === 1) {
    ends.add(Math.floor(edge / n));
    ends.add(edge % n);
  }
  assert.equal(ends.size, 48, 'expected two open 24-vertex sleeve ends');
  return [...ends];
}

const clips = new FPAnims(JSON.parse(await readFile(new URL('../../public/assets/anims/fp_rifle_anims.json', import.meta.url))));
const point = new THREE.Vector3(), wrist = new THREE.Vector3();
const cache = new WeakMap();
let frames = 0;
for (const [secondary, hz] of [['p226', 120], ['m1911', 60]]) {
  const { g, p, equip, key, tap, mouse, move } = await inputFixture(['m4', secondary]);
  g.settings.leanMode = 'hold';
  const view = g.viewmodel, camera = view.viewCam;
  view.models.tplAnims = clips;
  Object.assign(g.settings, { fov: 120, viewmodelFov: 70 });
  g.physics.addStaticBox(new THREE.Vector3(0, 1.5, -0.05), new THREE.Vector3(8, 1.5, 0.05));
  g.physics.addStaticBox(new THREE.Vector3(0.05, 1.5, 0), new THREE.Vector3(0.05, 1.5, 8));
  g.physics.step(1 / hz);

  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      move(Math.cos(g.time * 8) * 2, Math.sin(g.time * 9));
      g.update(1 / hz);
      camera.updateMatrixWorld(true);
      if (!view.rig.root.visible) continue;
      const { mesh, ik } = view.rig.fp;
      mesh.skeleton.update();
      if (!cache.has(mesh)) cache.set(mesh, openRims(mesh));
      const label = g.currentWeapon.id + ' frame ' + (++frames) + ' at ' + hz + 'Hz';
      for (const j of cache.get(mesh)) {
        mesh.getVertexPosition(j, point).applyMatrix4(mesh.matrixWorld).project(camera);
        assert(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z)) >= 1, label + ' exposed sleeve ' + j);
      }
      for (const arm of [ik.L, ik.R]) {
        wrist.setFromMatrixPosition(arm.hand.matrixWorld);
        assert(wrist.distanceTo(point.setFromMatrixPosition(arm.end.matrixWorld)) < 0.0001, label + ' detached wrist');
      }
    }
  }

  for (const slot of [0, 1]) for (const reverse of [false, true]) {
    const w = equip(slot);
    p.spawn(new THREE.Vector3(-2, 0.03, 2), -Math.PI / 4);
    tick(hz);
    key('KeyW', true); key('ShiftLeft', true); tick(hz / 2);
    mouse(2, true); tick(hz / 2);
    assert(w.adsT === 1 && p.position.length() < 0.7, 'expected full zoom in corner');
    key('KeyW', false); key('ShiftLeft', false); key('KeyE', true);
    w.ammo = reverse ? w.stats.mag - 2 : 0;
    tap('KeyR'); tick();
    assert.equal(w.state, 'reload');
    if (!reverse) mouse(2, false);
    tick(Math.round(w.stateDur * hz * 0.46) - 5);
    key('KeyE', false); key('KeyA', true); tick(5);
    assert(w.state === 'reload' && p.velocity.length() > 0.1, 'expected moving reload');
    tap(slot ? 'Digit1' : 'Digit2'); tick();
    if (reverse) tap(slot ? 'Digit2' : 'Digit1');
    tick(hz / 2);
    assert.equal(g.slot, reverse ? slot : 1 - slot);
  }
}
console.log(`Checked both open sleeve ends through ${frames} wide-angle corner, zoom and slot transition frames.`);
