import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { Player } from '../../src/game/Player.js';
import { quayGlass } from '../../src/world/maps/TidewayHall.js';
import { HALL_TACTILE } from '../../src/world/maps/TidewayFinish.js';
import { streetLayers } from '../../src/world/maps/TidewayStreet.js';
import { canvasDocument, loadMap } from './depot_fixture.mjs';

test('the shared street thresholds and distant hall walls have no location-specific text', t => {
  const previous = globalThis.document;
  globalThis.document = canvasDocument();
  t.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  // Reused cells are painted in local space. Capture their contents
  // separately from addresses on each door and the actual ticket desks.
  const ctx = document.createElement('canvas').getContext('2d');
  const shared = new Set(['1024,1664', '1280,1664', '1024,1920']);
  const cells = new Set(), stack = [];
  let inSharedCell = false;
  ctx.save = () => stack.push(inSharedCell);
  ctx.restore = () => { inSharedCell = stack.pop(); };
  ctx.translate = (x,y) => {
    const key = x+','+y;
    if (shared.has(key)) {
      cells.add(key);
      inSharedCell = true;
    }
  };
  ctx.fillText = text => assert.ok(!inSharedCell, 'repeated print '+text);
  streetLayers({});
  assert.deepEqual(cells, shared);
});

// Use the assembled counter, including the two different detail layers
// that make the hangers and the sales/changes lightboxes.
test('Tideway booking office, service risers and seven tactile routes', async t => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const group = game.level.group;
  group.updateMatrixWorld(true);
  await t.test('ten straight-through exit symbols face clear doorways', () => checkExits(game, group));
  await t.test('the service signs face customers and leave the four entrances clear', () => {
    assert.equal(game.level.propInst.wetSign?.length ?? 0, 0);
    checkServiceSigns(group);
  });
  const details = group.children.filter(m => m.material?.name.startsWith('detail-'));
  await t.test('the quay window rails and seals meet the jambs without overlap', () => {
    // Look through the window from the berth. A plain depth check can
    // miss two coincident surfaces, so count all front faces at each join.
    const frames = details.filter(m => m.material.name === 'detail-laminate');
    const { x0, x1, z, rails } = quayGlass;
    const probe = new Raycaster(new Vector3(), new Vector3(0,0,1), 0, .025);
    for (const x of [x0 + .06, x1 - .06]) for (const y of rails) {
      for (const dx of [-.003, .003]) for (const dy of [.011, -.031]) {
        probe.ray.origin.set(x + dx, y + dy, z - .015);
        assert.equal(probe.intersectObjects(frames, false).length, 1, 'joint at '+[x + dx, y + dy]);
      }
    }
  });
  const ray = new Raycaster();
  function check(name, origin, dir, distance) {
    ray.set(new Vector3(...origin), new Vector3(...dir));
    ray.far = distance + 0.003;
    const hit = ray.intersectObjects(details, false)[0];
    assert.ok(hit && Math.abs(hit.distance - distance) < 0.001,
      name + ' at ' + origin + ' expected ' + distance + ' m, got ' + hit?.distance);
  }

  const up = [0, 1, 0], back = [0, 0, 1], right = [1, 0, 0];
  check('wall visible above hood', [-16.7, 3.45, -5], back, 1.5);
  for (const s of [-1, 1]) {
    const centre = -16.7 + s * 0.966;
    check('flush task light', [centre - s * 0.34, 2.56, -4.18], up, 0.079);
    check('timetable rail', [-13.651, 1.734 + s * 0.288, -6.95], right, 0.064);
    check('timetable stile', [-13.651, 1.734, -6.82 + s * 0.568], right, 0.064);
    for (const k of [-1, 1]) {
      const post = centre + k * 0.2304;
      check('lightbox face', [post, 2.39, -4.75], back, 0.133);
      check('cleat foot', [post, 2.461, -4.75], back, 0.145);
      check('cleat web', [post, 2.48, -4.75], back, 0.165);
      for (const y of [2.461, 2.56, 2.664]) check('hanger', [post, y, -4.50], [0, 0, -1], 0.065);
      check('top plate', [post, 2.671, -4.75], back, 0.157);
    }
  }
  check('intercom access hatch', [5, 2.86, -1.83], right, 0.586);
  check('charging unit louvre', [-7.9, 2.78, 1.61], right, 0.483);

  // Check the actual tile skins. A studded decision field can clear a
  // corner on the centreline yet leave a 160 mm hole at its inner edge.
  const tiles = tileTops(details), player = new Player(game);
  ray.ray.direction.set(0, -1, 0);
  assert.equal(HALL_TACTILE.length, 7);
  ray.far = 0.03;
  for (const path of HALL_TACTILE) for (let j = 1; j < path.length; j++) {
    const [x, z] = path[j - 1], dx = path[j][0] - x, dz = path[j][1] - z;
    const length = Math.hypot(dx, dz), steps = Math.ceil(length / 0.005);
    for (const off of [0, -0.105, 0.105, -0.149, 0.149]) {
      let gap = 0;
      for (let i = 0; i < steps; i++) {
        const u = (i + 0.5) / steps;
        const px = x + dx * u + dz * off / length, pz = z + dz * u - dx * off / length;
        if (i % 10 === 0) {
          player.position.set(px, 0.02, pz);
          assert.ok(player.canStand(), 'blocked path at ' + px + ', ' + pz);
        }
        ray.ray.origin.set(px, 0.03, pz);
        gap = ray.intersectObjects(tiles, false).length ? 0 : gap + 1;
        if (gap > (Math.abs(off) < 0.12 ? 2 : 4)) assert.fail('break in tactile tile at ' + px + ', ' + pz);
      }
    }
  }
});

function tileTops(details) {
  const tiles = [], tri = new Triangle(), normal = new Vector3();
  for (const m of details) {
    if (m.material.name !== 'detail-powder') continue;
    const { attributes: { position }, index, drawRange } = m.geometry;
    const ids = [], end = Math.min(index.count, drawRange.start + drawRange.count);
    for (let i = drawRange.start; i < end; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      tri.setFromAttributeAndIndices(position, a, b, c);
      const top = Math.abs(tri.a.x) > 30 ? 0.010 : 0.013;
      if (Math.abs(tri.a.y - top) > 1e-5 || tri.getNormal(normal).y < 0.9999) continue;
      ids.push(a, b, c);
    }
    if (ids.length) tiles.push(new Mesh(new BufferGeometry().setAttribute('position', position).setIndex(ids), m.material));
  }
  return tiles;
}

// Read the final merged meshes from the passenger's side. The doorway
// centres and outward paths are independent of the sign transforms.
function checkExits(game, group) {
  const screens = group.children.filter(m => m.material?.name === 'hallScreens');
  const doors = [
    [-20, 5.9, 3.77, 1, 0], [-20, -6.4, 3.30, 1, 0], [20, -5.9, 3.77, -1, 0],
    [3.1, -10, 3.50, 0, 1], [-15.6, -10, 3.30, 0, 1], [-3.1, 10, 3.50, 0, -1],
  ];
  for (const s of [-1, 1]) for (const z of [-9, 9]) doors.push([33*s, z, 2.905, s, 0]);
  for (const [x, z, y, nx, nz] of doors) {
    const inside = new Vector3(nx, 0, nz), right = new Vector3(nz, 0, -nx);
    const eye = new Vector3(x, 1.67, z).addScaledVector(inside, 1.75);
    for (const u of [-0.45, 0, 0.45]) {
      const from = eye.clone().addScaledVector(right, u);
      assert.ok(!game.physics.raycast(from, inside.clone().negate(), 2.55), 'obstructed exit at '+[x,z]);
    }
    // The lobby wall is thicker and has an additional operator housing.
    const offset = Math.abs(x) === 33 ? .362 : (nx ? .2405 : .2505);
    const center = new Vector3(x, y, z).addScaledVector(inside, offset);
    const toward = center.clone().sub(eye);
    assert.ok(!game.physics.raycast(eye, toward.clone().normalize(), toward.length()-.015), 'hidden exit at '+[x,z]);
    for (const u of [-.12, 0, .12]) {
      const p = center.clone().addScaledVector(right, u);
      const ray = new Raycaster(eye, p.sub(eye).normalize(), 0, 3.1);
      const [hit] = ray.intersectObjects(screens, false);
      assert.ok(hit && hit.face.normal.dot(inside) > .9999, 'reversed exit at '+[x,z]);
      // The straight-through pictogram occupies [912,880,112,48].
      // Sample off-centre too, to catch a mirrored running figure.
      assert.ok(Math.abs(1024*hit.uv.x - (968 + 110*u/.37)) < .02, 'wrong exit at '+[x,z]);
      assert.ok(Math.abs(1024*hit.uv.y - 120) < .02);
    }
  }
}

function checkServiceSigns(group) {
  const signs = [];
  group.traverse(m => {
    if (['hallServiceLit','hallServiceSigns','hallLightboxes'].includes(m.material?.name)) signs.push(m);
  });
  const face = (x, y, z, nx, nz) => {
    const dir = new Vector3(nx, 0, nz).normalize();
    const from = new Vector3(x, y, z).addScaledVector(dir, .15);
    return new Raycaster(from, dir.negate(), 0, .3).intersectObjects(signs, false)[0];
  };
  // A different notice faces each side of the central portal. Leave
  // the four distant panels beside the lobby exits free of duplicates.
  for (const s of [-1,1]) {
    assert.equal(face(s*11.49, 1.55, s*1.4, -s, 0)?.object.material.name, 'hallServiceSigns');
    assert.equal(face(s*11.91, 1.55, s*1.4, s, 0)?.object.material.name, 'hallServiceSigns');
    for (const x of [38.2,39]) for (const k of [-1,1]) assert.ok(!face(s*x, 1.55, k*12.48, 0, -k));
  }
  const locker = (x, y, z) => face(x,y,z,-.7883,-.61528)?.object.material.name;
  assert.equal(locker(-15.256,3.95,5.5), 'hallLightboxes');
  assert.equal(locker(-15.261,1.5,5.497), 'hallServiceLit');
  // Leave the lower bulkhead and pay panel free of repeated headers.
  assert.equal(locker(-13.559,2.52,3.333), undefined);
  assert.equal(locker(-16.946,2.52,7.672), undefined);
  assert.equal(locker(-15.253,1.86,5.503), undefined);
  // The photo sign belongs above the seat on the concourse side.
  assert.equal(face(9.874,2.08,-.38,-1,0)?.object.material.name, 'hallServiceSigns');
  assert.ok(!face(9.874,2.08,-.08,-1,0));
  assert.ok(!face(10.726,2.08,-.38,1,0));
}
