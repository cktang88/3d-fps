import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { MOVE } from '../../src/game/Player.js';
import { PlayerBody } from '../../src/game/PlayerBody.js';
import { cullBodyPart } from '../../src/render/BodyCull.js';
import { lodReady, SHADOW_PROXY_LAYER } from '../../src/render/Lod.js';

globalThis.self = globalThis;
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
async function load(name) {
  const data = await readFile(new URL('../../public/assets/models/characters/' + name + '.glb', import.meta.url));
  const manager = new T.LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new T.Texture()) });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(data).buffer, '');
}

test('body culling requires attached skinning and convex weights at every vertex', () => {
  const valid = [0.75, 0.25, 0, 0];
  function part(weights, mode = T.AttachedBindMode) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([0, 1, 0, 1, 1, 0, 0, 2, 0], 3));
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 4));
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute([...valid, ...valid, ...weights], 4));
    const mesh = new T.SkinnedMesh(geo, new T.MeshStandardMaterial());
    mesh.bind(new T.Skeleton([new T.Bone(), new T.Bone()]));
    mesh.bindMode = mode;
    mesh.frustumCulled = false; // PlayerBody's default before installing a custom test.
    cullBodyPart(mesh, { value: 0 });
    return mesh;
  }
  assert.ok(part(valid).frustumCulled, 'normalized controls must exercise the custom culler');
  for (const [label, mesh] of [
    ['negative weight despite unit sum', part([1.25, -0.25, 0, 0])],
    ['zero-sum vertex', part([0, 0, 0, 0])],
    ['detached skin', part(valid, T.DetachedBindMode)],
  ]) {
    assert.equal(mesh.frustumCulled, false, label);
    assert.equal(mesh.intersectsFrustum, T.Mesh.prototype.intersectsFrustum, label);
  }
});

// A triangle can span the view with all vertices outside. Bound each triangle
// from its skinned world positions, cutting only at the shader's height limit.
function couldDraw(mesh, points, view, clipY) {
  const idx = mesh.geometry.index?.array;
  const bounds = new T.Box3();
  for (let i = 0; i < (idx?.length ?? points.length); i += 3) {
    const a = points[idx ? idx[i] : i], b = points[idx ? idx[i + 1] : i + 1], c = points[idx ? idx[i + 2] : i + 2];
    if (a.y > clipY && b.y > clipY && c.y > clipY) continue;
    bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
    bounds.max.y = Math.min(bounds.max.y, clipY);
    if (view.intersectsBox(bounds)) return true;
  }
  return false;
}

for (const rig of ['soldier_tac', 'soldier']) test('local body culling preserves posed triangles and shadows on ' + rig, async () => {
  await lodReady;
  const tpl = new CharacterTemplate(await load('soldier'), null, rig === 'soldier_tac' ? await load(rig) : null);
  const camera = new T.PerspectiveCamera(72, 16 / 9, 0.05, 200);
  tpl.camera = camera;
  const scene = new T.Scene(), view = new T.Frustum();
  const p = { alive: true, grounded: true, position: new T.Vector3(), velocity: new T.Vector3(), time: 0, pitch: 0 };
  const body = new PlayerBody({ renderer: { camera, scene }, player: p, charTemplate: tpl, started: true });
  function colorMeshes(root, cam) {
    cam.updateMatrixWorld(true);
    view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const ids = new Set();
    root.traverseVisible(o => {
      if (o.isMesh && o.layers.test(cam.layers) && o.material.visible &&
          (!o.frustumCulled || o.intersectsFrustum(view))) ids.add(o.id);
    });
    return ids;
  }
  // PrepareFrame borrows the fresh pivot while its parent is still hidden.
  const preview = new T.PerspectiveCamera(65, 1, 0.05, 10);
  preview.position.set(0, 0.85, 2.5);
  body.ch.root.updateMatrixWorld(true);
  body.clipY.value = body.ch.root.position.y + 1.24;
  const warmed = colorMeshes(body.ch.pivot, preview);
  body.clipY.value = 1e9;
  p.yaw = 0;
  p.pitch = -1.32;
  camera.position.y = MOVE.eyeStand;
  camera.rotation.set(p.pitch, p.yaw, 0, 'YXZ');
  p.time += 1 / 60;
  body.update(1 / 60);
  scene.updateMatrixWorld(true);
  assert.ok(warmed.size > 0);
  assert.deepEqual(warmed, colorMeshes(body.ch.root, camera), 'boot preview must match the first downward view');
  p.pitch = 0;
  const meshes = body.ch.root.getObjectsByProperty('isMesh', true);
  const proxies = meshes.filter(m => m.layers.isEnabled(SHADOW_PROXY_LAYER));
  assert.ok(proxies.some(m => m.isSkinnedMesh));
  for (const proxy of proxies) {
    assert.ok(proxy.castShadow && !proxy.frustumCulled);
    assert.equal(proxy.intersectsFrustum, T.Mesh.prototype.intersectsFrustum);
  }
  const parts = meshes.filter(m => m.frustumCulled);
  assert.ok(parts.some(m => m.isSkinnedMesh) && parts.some(m => !m.isSkinnedMesh));
  const vertices = new Map();
  for (const mesh of parts) {
    vertices.set(mesh, Array.from({ length: mesh.geometry.attributes.position.count }, () => new T.Vector3()));
  }
  const visible = new Set(), culled = new Set();
  for (const [stance, eye, yaw, x, y, z, speed, prone] of [
    ['stand', MOVE.eyeStand, 0, 0, 0, 0, 0, 0],
    ['run', MOVE.eyeStand, 2.2, 13, 3.5, -25, 4, 0],
    ['crouch', MOVE.eyeCrouch, -1.4, -19, -0.6, 14, 1.5, 0],
    ['slide', MOVE.eyeSlide, 0.7, 8, 2.8, 26, 6, 0],
    ['lower', 0.84, -2.7, 31, 0, -7, 0, 0.55],
    ['prone', MOVE.eyeProne, -0.6, -28, 1, -12, 0.6, 1],
  ]) {
    p.yaw = yaw;
    p.position.set(x, y, z);
    p.slideDir = new T.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    p.velocity.copy(p.slideDir).multiplyScalar(speed);
    p.sliding = stance === 'slide';
    p.slideTimer = 0.14;
    p.proneAmount = prone;
    p.prone = prone > 0;
    p.crouching = p.prone || stance === 'crouch';
    for (let i = 0; i < 10; i++) {
      p.time += 1 / 30;
      p.position.addScaledVector(p.velocity, 1 / 30);
      camera.position.copy(p.position).y += eye;
      body.update(1 / 30);
    }
    scene.updateMatrixWorld(true);
    for (const skin of new Set(meshes.map(m => m.skeleton).filter(Boolean))) skin.update();
    for (const [mesh, points] of vertices) {
      points.forEach((v, i) => mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld));
    }
    const chest = body.chestPlane.value, limit = body.clipY.value;
    for (const pitch of [-85, -51, -21, 0, 45]) {
      camera.rotation.set(T.MathUtils.degToRad(pitch), yaw, 0, 'YXZ');
      camera.aspect = pitch === -51 ? 4 / 3 : 21 / 9;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const [mesh, points] of vertices) {
        if (!mesh.intersectsFrustum(view)) {
          assert.ok(!couldDraw(mesh, points, view, limit), `${stance} ${pitch}° dropped ${mesh.name}`);
          if (mesh.isSkinnedMesh) culled.add(stance);
        } else if (mesh.isSkinnedMesh && points.some(v => v.y <= limit && view.containsPoint(v) &&
            v.x * chest.x + v.y * chest.y + v.z * chest.z <= chest.w)) visible.add(stance);
      }
    }
  }
  assert.ok(visible.has('stand') && visible.has('crouch'), 'looking down must expose the posed lower body');
  assert.ok(culled.has('stand') && culled.has('prone'), 'the color pass must actually skip hidden skins');
  const hidden = parts.find(mesh => mesh.isSkinnedMesh && !mesh.intersectsFrustum(view));
  assert.ok(hidden, 'prone view looking up needs a hidden skin for the preview check');
  const { material, geometry } = hidden;
  hidden.material = new T.MeshStandardMaterial();
  assert.ok(hidden.intersectsFrustum(view), 'replacement material may omit the height cut');
  hidden.material = material;
  hidden.geometry = geometry.clone();
  assert.ok(hidden.intersectsFrustum(view), 'replacement geometry cannot reuse cached bones');
  const replacement = hidden.geometry.attributes.position;
  hidden.geometry = geometry;
  assert.equal(hidden.intersectsFrustum(view), false);
  const original = geometry.attributes.position;
  geometry.setAttribute('position', replacement);
  assert.ok(hidden.intersectsFrustum(view), 'new positions on the same geometry invalidate the cached bounds');
  geometry.setAttribute('position', original);
  assert.equal(hidden.intersectsFrustum(view), false);
  body.clipY.value = 1e9;
  for (const mesh of parts) assert.ok(mesh.intersectsFrustum(view), 'detached preview needs the whole rig');
});
