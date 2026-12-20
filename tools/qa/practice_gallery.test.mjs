import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Scene, Vector3 } from 'three';
import { applySpread } from '../../src/game/Ballistics.js';
import { PracticeGallery, PRACTICE_SPAWN } from '../../src/game/PracticeGallery.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';

test('practice gallery keeps contacts on the visible discs and reuses its atlas', t => {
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

  // Moving sideways can line up two depths. The first disc along the
  // segment wins even if the farther one came first in the mesh.
  const near = targets.find(t => t.distance === 5);
  const far = targets.find(t => t.distance === 20);
  const offset = near.center.clone().lerp(far.center, -0.25);
  const through = far.center.clone().sub(offset);
  const first = gallery.intersect(offset, through);
  assert.equal(first.id, near.id);
  assert(first.bullseye && first.point.distanceTo(near.center) < 1e-4);
  assert.equal(gallery.intersect(offset, through, first.distance - 0.01), null);
  const between = near.center.clone().lerp(far.center, 0.75);
  assert.equal(gallery.intersect(between, through).id, far.id);
  for (const disc of targets) {
    // Inside the face's bounding square, just outside its circular rim.
    const corner = disc.center.clone().sub(origin);
    corner.x += disc.radius * 0.72;
    corner.y += disc.radius * 0.72;
    assert.notEqual(gallery.intersect(origin, corner)?.id, disc.id);
  }

  // The same off-centre sample should register up close and miss the
  // precision disc. Its larger backing must never count as a scoring hit.
  const scoped = new Weapon('ak', { optic: 'acog' });
  scoped.adsT = 1;
  const random = t.mock.method(Math, 'random', () => 0.95);
  const sample = d => gallery.intersect(origin, applySpread(d.center.clone().sub(origin).normalize(), scoped.currentSpread()));
  assert.equal(sample(near)?.id, near.id);
  assert.equal(sample(targets.find(d => d.distance === 50)), null);
  random.mock.restore();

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
  // Paint damage belongs to the carriage even after feedback and after
  // the oldest mark is overwritten. It must stay inside the steel rim.
  const front = new Vector3(), local = new Vector3(.13,-.03,0);
  for (let i=0; i<19; i++) {
    const delta = i===18 ? local : new Vector3(moving.radius-.0002,0,0);
    assert(gallery.hit(moving.id, moving.center.clone().add(delta)));
    gallery.update(.1);
  }
  assert.equal(moving.marks.length,18);
  for (let i=0; i<10000; i++) gallery.update(.017);
  front.fromBufferAttribute(position,moving.markStart).sub(moving.center);
  assert(front.z>0 && front.z<.002);
  assert(front.setZ(0).distanceTo(local)<.00001);
  for (let i=0; i<18*9; i++) {
    front.fromBufferAttribute(position,moving.markStart+i).sub(moving.center);
    assert(Math.hypot(front.x,front.y)<=moving.radius+.00001);
  }
  for (const disc of targets) {
    const width = position.getX(disc.label+1)-position.getX(disc.label);
    assert(width>=.2 && width<=.60);
    assert(Math.abs(position.getY(disc.label+2)-position.getY(disc.label)-width*.5)<.00001);
  }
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
