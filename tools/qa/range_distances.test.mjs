import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Raycaster } from 'three';
import { Ballistics } from '../../src/game/Ballistics.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { Player } from '../../src/game/Player.js';
import { PracticeGallery, PRACTICE_SPAWN, practiceSpawn } from '../../src/game/PracticeGallery.js';
import { PracticeSession } from '../../src/game/PracticeSession.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { loadDepot } from './depot_fixture.mjs';

test('every range lane is visible and scores from both Depot spawn positions', async t => {
  const game = await loadDepot();
  const { physics, renderer: { camera, scene } } = game;
  const gallery = new PracticeGallery(scene, physics);
  t.after(() => gallery.dispose());
  const player = game.player = new Player(game);
  const baseline = physics.world.colliders.len(), tags = physics.colliderData.size;
  game.settings = { fov: 100, viewmodelFov: 52 };
  const fp = game.fpcam = new FPCamera(camera, new PerspectiveCamera(), game.settings);
  Object.assign(game, {
    actors: [player], bots: [], mode: {}, hud: { hitmarker() {}, score() {} }, audio: { ui() {} },
    onBulletImpact() { assert.fail('scoring path blocked by Depot geometry'); },
  });
  const sim = new Ballistics(game), ray = new Raycaster(), solid = [];
  const { targets } = gallery;
  const distances = new Set(targets.map(d => d.distance));
  for (const depth of [5, 10, 20, 50]) assert(distances.has(depth), 'missing ' + depth + ' m lane');
  assert.equal(targets.filter(d => d.moving).length, 2);
  for (const d of targets) {
    assert.equal(Math.round(PRACTICE_SPAWN.pos.z - d.center.z), d.distance, 'incorrect lane depth');
  }

  const dt = 1 / 60, spawns = new Set();
  for (const aspect of [16 / 9, 360 / 800]) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const spawn = practiceSpawn(game);
    spawns.add(spawn.pos.z);
    const range = game.mode.range = new PracticeSession(gallery, {});
    gallery.setSpawn(spawn);
    assert.equal(physics.world.colliders.len(), baseline + gallery.solids.length);
    game.matchStats = { hits: 0 };
    player.spawn(spawn.pos, spawn.yaw);
    fp.resetForSpawn(spawn.minHalfWidth);
    for (let i = 0; i < 60; i++) {
      player.update(dt, { moveX: 0, moveY: 0 });
      physics.step(dt);
      fp.update(dt, player, null, spawn.minHalfWidth);
    }
    assert(player.grounded && player.position.distanceTo(spawn.pos) < 0.05);
    const origin = player.eyePosition.clone();
    camera.updateMatrixWorld();
    scene.updateMatrixWorld(true);
    solid.length = 0;
    scene.traverseVisible(o => {
      if (o.isMesh && o.material.visible && o.material.opacity >= 0.99) solid.push(o);
    });

    // Trace the centre and rim through the moving discs' full travel. Check
    // rendered props too, since some Depot detail has no collision shape.
    const tracks = new Map(targets.filter(d => d.moving).map(d => [d, []]));
    for (let i = 0; i <= 60; i++) {
      for (const d of targets) {
        if (i && !d.moving) continue;
        if (d.moving) tracks.get(d).push(d.center.x - d.home);
        const label = d.distance + ' m disc ' + d.id + ' at ' + aspect + ', sample ' + i;
        for (const [x, y] of [[0, 0], [-0.98, 0], [0.98, 0], [0, -0.98], [0, 0.98]]) {
          const point = d.center.clone();
          point.x += x * d.radius;
          point.y += y * d.radius;
          const ndc = point.clone().project(camera);
          assert(Math.max(Math.abs(ndc.x), Math.abs(ndc.y), Math.abs(ndc.z)) < 1, 'off screen ' + label);
          const dir = point.clone().sub(origin).normalize(), distance = origin.distanceTo(point);
          const backing = physics.raycast(origin, dir, distance + 0.2);
          assert(backing && backing.distance > distance, 'blocked or missing backstop ' + label);
          assert(gallery.colliders.includes(backing.collider), 'unexpected backstop ' + label);
          const hit = gallery.intersect(origin, dir, distance + 0.001);
          assert.equal(hit?.id, d.id, label);
          assert(hit.point.distanceTo(point) < 1e-4, label);
          // Sample the full render scene twice a second. Its triangle
          // raycasts cost much more than the continuous physics checks.
          if (i % 5) continue;
          ray.set(origin, dir);
          ray.far = distance + 0.01;
          const mesh = ray.intersectObjects(solid, false)[0];
          assert(mesh?.object === gallery.root && mesh.point.distanceTo(point) < 1e-4, 'hidden ' + label);
        }
      }
      gallery.update(0.1);
    }
    for (const [d, positions] of tracks) {
      assert(Math.min(...positions) < -2 * d.radius && Math.max(...positions) > 2 * d.radius,
        'disc ' + d.id + ' did not traverse both ends of its rail');
    }

    let points = 0;
    for (const d of targets) {
      const shot = range.begin(1), face = gallery.uv.getX(d.start);
      sim.fire(player, origin, d.center.clone().sub(origin).normalize(), WEAPONS.ak, { practice: shot });
      if (d.distance >= 40) assert(!shot.hit, 'long target registered before the projectile arrived');
      for (let i = 0; i < 10 && sim.bullets.length; i++) {
        gallery.update(dt);
        sim.update(dt);
      }
      assert(shot.hit && d.cooldown > 0 && !range.pending.length, 'missed disc ' + d.id);
      assert.notEqual(gallery.uv.getX(d.start), face, 'missing hit feedback on disc ' + d.id);
      points += d.moving ? 200 : 100;
      assert.equal(range.points, points);
    }
    assert.equal(game.matchStats.hits, targets.length);
    assert.equal(range.bullseyes, targets.length);
    assert.equal(range.combo, targets.length);
    assert.equal(range.moving, 2);
  }
  assert.equal(spawns.size, 2);
  gallery.setActive(false);
  assert.equal(physics.world.colliders.len(), baseline, 'range stands remained in regular play');
  assert.equal(physics.colliderData.size, tags, 'range collider tags leaked');
});
