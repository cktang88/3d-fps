import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Scene, Vector3 } from 'three';
import { PracticeGallery, PRACTICE_SPAWN } from '../../src/game/PracticeGallery.js';

test('practice gallery keeps contacts on the visible discs and reuses its atlas', () => {
  const context = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const scene = new Scene(), gallery = new PracticeGallery(scene);
  const { root, targets } = gallery;
  const { position, uv } = root.geometry.attributes;
  const start = position.array.slice(), faces = uv.array.slice();
  const { map } = root.material, version = map.version;
  const origin = PRACTICE_SPAWN.pos.clone().setY(1.67);
  const forward = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), PRACTICE_SPAWN.yaw);
  assert.ok(!gallery.active && !gallery.hit(1) && !gallery.intersect(origin, forward));
  gallery.setActive(true);
  const middle = gallery.intersect(origin, forward);
  assert.ok(middle.bullseye && !middle.moving);
  assert.equal(gallery.intersect(origin, forward, middle.distance - 0.01), null);
  assert.equal(gallery.intersect(origin, forward.clone().negate()), null);

  const ray = new Raycaster();
  const moving = targets.find(t => t.moving);
  const oldDirection = moving.center.clone().sub(origin);
  gallery.update(1);
  assert.equal(gallery.intersect(origin, oldDirection), null);
  for (let i = 0; i < 90; i++) {
    gallery.update(1 / 30);
    for (const t of targets) {
      const direction = t.center.clone().sub(origin);
      direction.x += t.radius * 0.6;
      const contact = gallery.intersect(origin, direction);
      assert.ok(contact.id === t.id && !contact.bullseye && contact.moving === t.moving);
      ray.set(origin, direction.normalize());
      const mesh = ray.intersectObject(root)[0];
      assert.ok(mesh.point.distanceTo(contact.point) < 1e-4);
    }
  }

  assert.ok(gallery.hit(moving.id));
  const feedback = uv.version;
  assert.notDeepEqual(uv.array, faces);
  gallery.update(0.25);
  assert.ok(gallery.hit(moving.id));
  gallery.update(0.25);
  assert.equal(uv.version, feedback, 'another hit prolongs the same feedback');
  gallery.update(0.2);
  assert.deepEqual(uv.array, faces);
  gallery.hit(middle.id);
  gallery.reset();
  assert.deepEqual(uv.array, faces);
  assert.deepEqual(position.array, start);
  assert.ok(root.material.map === map && map.version === version);

  gallery.setActive(false);
  gallery.update(1);
  assert.deepEqual(position.array, start);
  assert.ok(!root.visible && !gallery.hit(1) && !gallery.intersect(origin, forward));
  gallery.dispose();
  assert.equal(scene.children.length, 0);
});
