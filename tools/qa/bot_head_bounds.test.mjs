import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Vector3 } from 'three';
import { characterTemplate } from './character_fixture.mjs';
import { Ballistics } from '../../src/game/Ballistics.js';
import { lodReady } from '../../src/render/Lod.js';

// Restrict measurements to triangles drawn in the current detail level. The
// distant mesh shares all vertex positions but only references some of them.
function headVertices(ch) {
  const vertices = [];
  ch.model.traverseVisible(mesh => {
    if (!mesh.isSkinnedMesh || mesh.layers.mask !== 1) return;
    const { index, attributes: { skinIndex } } = mesh.geometry;
    const used = index && new Set(index.array);
    for (let i = 0; i < skinIndex.count; i++) {
      if (used && !used.has(i)) continue;
      const bone = mesh.skeleton.bones[skinIndex.getX(i)];
      if (bone === ch.bones.head || bone === ch.bones.headTop) vertices.push([mesh, i]);
    }
  });
  assert(vertices.length > 100);
  return vertices;
}

const eye = new Vector3(0, 1.67, 0);
for (const rig of ['soldier_tac', 'soldier']) test(`${rig} head contacts follow the visible cap and face`, async () => {
  await lodReady;
  const tpl = await characterTemplate(rig);
  const camera = new PerspectiveCamera(65, 16 / 9, 0.05, 200);
  camera.position.copy(eye);
  for (const team of [0, 1]) {
    const ch = tpl.instance(team);
    ch.stanceYaw = -0.48;
    const actor = { position: new Vector3(), velocity: new Vector3(), center: new Vector3(),
      game: { renderer: { camera } }, alive: true, aimUp: true, getHitboxes: () => ch.hitboxes(actor) };
    const sim = new Ballistics({ actors: [actor], mode: {} });
    for (const distance of [25, 65]) {
      let vertices;
      const part = (x, y) => {
        const dir = new Vector3(x, y, -distance).normalize();
        return sim._hitActors({}, eye, dir, distance + 2)?.hitbox.part;
      };
      for (const [yaw, pitch, crouch, speed] of [
        [180, 0, 0, 0], [90, 0.35, 0, 0], [270, -0.35, 1, 0],
        [0, 0, 0, 3.1], [135, 0.3, 1, 1.2], [225, -0.3, 0, 1.6],
      ]) {
        Object.assign(actor, { yaw: yaw * Math.PI / 180, pitch, crouch });
        actor.position.set(-speed, 0, -distance);
        actor.velocity.set(speed, 0, 0);
        actor.center.set(0, 1, -distance);
        ch.gaitPhase = 0.23;
        ch.onSpawn(actor);
        for (let i = 0; i < 60; i++) {
          actor.position.addScaledVector(actor.velocity, 1 / 60);
          ch.update(1 / 60, actor);
        }
        const [head] = actor.getHitboxes();
        assert.equal(ch._geoLod.low, distance > 25);
        vertices ??= headVertices(ch);
        const p = new Vector3();
        let top = -Infinity, bottom = Infinity, left = Infinity, right = -Infinity;
        for (const [mesh, i] of vertices) {
          mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).sub(eye);
          p.multiplyScalar(distance / -p.z);
          top = Math.max(top, p.y);
          bottom = Math.min(bottom, p.y);
          left = Math.min(left, p.x);
          right = Math.max(right, p.x);
        }
        const label = `${rig} team ${team} at ${distance} m yaw ${yaw}`;
        const crownX = head.b.x * distance / -head.b.z;
        const faceY = bottom + (top - bottom) * 0.6;
        const margin = yaw === 180 ? 0.004 : 0.012;
        assert.notEqual(part(crownX, top + margin), 'head', label + ' above cap');
        assert.equal(part(crownX, top - margin), 'head', label + ' inside cap');
        assert.equal(part((left + right) / 2, faceY), 'head', label + ' face centre');
        for (const x of [left - 0.012, right + 0.012]) {
          assert.notEqual(part(x, faceY), 'head', label + ' outside silhouette');
        }
      }
    }
  }
});
