import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Matrix4, Quaternion, Raycaster, Scene, Vector3 } from 'three';
import { G, groups, Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { Player } from '../../src/game/Player.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { carStyles, FORECOURT_CARS, forecourtCars } from '../../src/world/maps/TidewayCars.js';
import { canvasDocument } from './depot_fixture.mjs';

const V = (...v) => new Vector3(...v);
const near = (a, b, tolerance = 0.00001) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b);

async function forecourt(t) {
  const old = globalThis.document;
  t.after(() => { if (old) globalThis.document = old; else delete globalThis.document; });
  globalThis.document = canvasDocument();
  const physics = await Physics.create(), scene = new Scene(), group = new Group();
  t.after(() => physics.world.free());
  scene.add(group);
  const level = { group, game: { physics }, mats: { surfaceOf: new Map() }, navGeos: [], minimapShapes: [] };
  const game = {
    physics, level, mode: {}, settings: {}, actors: [], bots: [], matchStats: { hits: 0 },
    player: { alive: false, head: V(0, 100, 0) }, onBulletImpact() {},
  };
  forecourtCars(level, new DetailLayer(level));
  physics.addStaticBox(V(0, -0.492, 0), V(40, 0.5, 16), null, { surface: 'concrete' });
  game.glass = new GlassBreak(game, { scene });
  physics.step(1 / 60);
  const styles = carStyles();
  const cars = FORECOURT_CARS.map(car => {
    const q = new Quaternion().setFromAxisAngle(V(0, 1, 0), car.yaw);
    const m = new Matrix4().compose(V(car.x, 0.008, car.z), q, V(1, 1, 1));
    return { car, q, ...styles[car.style], world: (x, y, z) => V(x, y, z).applyMatrix4(m) };
  });
  return { game, cars };
}

// A fitted pane centre may lie off the sheet on a curved tailgate.
// Aim at the nearest actual triangle, even on the narrow van rear light.
function centre(p) {
  const a = p.tris;
  let best, d = Infinity;
  for (let i = 0; i < a.length; i += 9) {
    const v = V().fromArray(a, i).add(V().fromArray(a, i + 3)).add(V().fromArray(a, i + 6)).multiplyScalar(1 / 3);
    if (v.distanceToSquared(p.c) < d) { best = v; d = v.distanceToSquared(p.c); }
  }
  return best;
}

test('Tideway parked cars', async t => {
  const { game, cars } = await forecourt(t);
  const { glass, level, physics } = game;

  await t.test('metal shells leave the four floor plans and baked navigation boxes intact', () => {
    assert.equal(level.minimapShapes.length, 4);
    const profiles = [...physics.colliderData].filter(([, d]) => d.mantleProfile);
    assert.ok(profiles.length <= 50);
    for (const [handle, data] of profiles) {
      const box = physics.world.getCollider(handle);
      assert.equal(data.surface, 'metal');
      assert.ok(!data.clip && !data.glass);
      assert.equal(box.shapeType(), physics.R.ShapeType.Cuboid);
      assert.equal(box.collisionGroups(), groups(G.WORLD, 0xffff));
    }
    for (const { car, st, world } of cars) {
      const plan = level.minimapShapes.find(p => p.x === car.x && p.z === car.z);
      assert.deepEqual([plan.w, plan.d, plan.rot], [4.375, 1.788, car.yaw]);
      const nav = level.navGeos.filter(g => {
        g.computeBoundingBox();
        const c = g.boundingBox.getCenter(V());
        return Math.hypot(c.x - car.x, c.z - car.z) < 0.001;
      });
      assert.equal(nav.length, 1);
      near(nav[0].boundingBox.max.y, (car.colH ?? st.H) + 0.008);
      // The actual roof and bonnet have distinct heights. A shot just
      // above the bonnet must clear it, even when the windows are intact.
      const top = physics.raycast(world(-0.53, 2.1, 0), V(0, -1, 0), 2, G.WORLD);
      near(top.point.y, st.H + 0.008);
      assert.ok(physics.lineOfSight(world(1.65, 1.19, 1.04), world(1.65, 1.19, -1.04)));
    }
  });

  await t.test('each pane breaks under fire, while the metal remains cover', () => {
    const sim = new Ballistics(game);
    const rifle = { velocity: 900, penetration: 1, damage: [30, 20], range: [20, 40] };
    assert.equal(glass.panes.length, 26);
    for (const pane of glass.panes) {
      const at = centre(pane), dir = pane.n.clone().negate(), from = at.clone().addScaledVector(dir, -0.34);
      assert.ok(pane.hosts?.size);
      assert.ok(!physics.lineOfSight(from, at.clone().addScaledVector(dir, 0.48)));
      for (let i = 0; i < 12 && !pane.broken; i++) {
        sim.fire(null, from, dir.clone(), rifle);
        for (let j = 0; j < 30 && sim.bullets.length; j++) sim.update(1 / 60);
      }
      assert.ok(pane.broken, pane.mesh.name + ' at ' + at.toArray());
      glass.reset();
    }
    for (const broken of [false, true]) {
      if (broken) for (const pane of glass.panes) glass.shatter(pane);
      physics.step(1 / 60);
      assert.equal(glass.climbs.length, 0);
      for (const { car, st, shape, world } of cars) {
        const crossing = (x, y, open = false, dx = 0) => {
          const a = world(x - dx, y, 1.04), b = world(x + dx, y, -1.04);
          const label = car.style + ' at ' + [x, y];
          for (const [p, q] of [[a, b], [b, a]]) {
            assert.equal(physics.lineOfSight(p, q), open, label);
            const ray = physics.raycast(p, q.clone().sub(p).normalize(), p.distanceTo(q), G.WORLD, undefined, true);
            assert.equal(!ray, open, label);
          }
        };
        crossing(st.mirror, shape.S(st.mirror) + 0.075);
        crossing(0, shape.S(0) - 0.035);
        crossing(-0.5, 0.6);
        for (const [a, b] of [st.head, st.tail]) crossing((a + b) / 2, 0.63);
        for (let i = 1; i < st.sideGlass.length; i++) {
          const x = (st.sideGlass[i][1] + st.sideGlass[i - 1][0]) / 2;
          crossing(x, (shape.T(x) + shape.S(x)) / 2);
        }
        for (const [a, b] of st.sideGlass) {
          const x = (a + b) / 2;
          crossing(x, (shape.S(x) + shape.T(x)) / 2 - 0.025, broken, 0.06);
        }
      }
    }
    glass.reset();
    assert.equal(physics.openings.size, 0);
    assert.equal(glass.broken, 0);
  });

  const player = game.player = new Player(game);
  await t.test('capsules clear the windscreen on straight and oblique climbs with or without glass', () => {
    const shell = level.group.children.filter(m => /^tidewayCar-(paint|screen|clear|privacy)$/.test(m.name));
    const ray = new Raycaster();
    for (const broken of [false, true]) {
      if (broken) for (const pane of glass.panes) glass.shatter(pane);
      for (const { car, st, q, world } of cars) for (const hz of [30, 60, 120]) {
        const side = -car.s, end = car.nose ? -1 : 1;
        const frame = (cmd = {}) => {
          player.update(1 / hz, { moveX: 0, moveY: 0, walk: true, ...cmd });
          physics.step(1 / hz);
        };
        const [a, b] = st.windscreen;
        const climb = (x, z, dx, dz, tolerance) => {
          const dir = V(dx, 0, dz).applyQuaternion(q), label = [car.style, hz, x, z, broken].join(' ');
          player.spawn(world(x, 0.032, z), Math.atan2(-dir.x, -dir.z));
          for (let i = 0; i < hz / 4; i++) frame();
          assert.ok(player.canStand() && player.grounded, label);
          frame({ moveY: 1, jumpPressed: true, jumpHeld: true });
          assert.ok(player.mantle && !player.mantle.window, label);
          for (let i = 0; i < hz * 1.5; i++) frame();
          assert.ok(!player.mantle && player.canStand() && player.grounded && player.position.y > 0.7, label);
          if (!broken) {
            ray.set(player.position.clone().setY(2.5), V(0, -1, 0));
            near(player.position.y, ray.intersectObjects(shell, false)[0].point.y, tolerance);
          }
        };
        climb(-0.53, 1.47 * side, 0, -side, 0.06);
        climb(2.78 * end, 0, -end, 0, 0.08);
        climb((a + b) / 2, 1.47 * side, 0, -side, 0.22);
        climb((a + b) / 2, 1.47 * side, -0.4, -side, 0.22);
      }
      glass.reset();
    }
  });

  await t.test('ordinary ledges keep their original height, out-of-range and obstructed climbs fail', () => {
    const { q, world } = cars[0];
    physics.addStaticBox(V(29, 0.6, 8), V(1.2, 0.6, 1), null, { surface: 'metal' });
    // Only the final capsule footprint meets this low ceiling.
    physics.addStaticBox(world(-0.53, 2.12, -0.2), V(0.35, 0.05, 0.18), q, { surface: 'metal' });
    physics.step(1 / 60);
    player.spawn(V(29, 0.03, 9.55), 0);
    assert.equal(player.tryMantle(true), true);
    near(player.mantle.end.y, 1.2);
    player.spawn(V(29, 0.03, 11), 0);
    assert.equal(player.tryMantle(true), false);
    const dir = V(0, 0, 1).applyQuaternion(q);
    player.spawn(world(-0.53, 0.032, -1.47), Math.atan2(-dir.x, -dir.z));
    assert.equal(player.tryMantle(true), false);
  });
});
