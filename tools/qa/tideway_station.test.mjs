import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { Player } from '../../src/game/Player.js';
import { HALL_TACTILE } from '../../src/world/maps/TidewayFinish.js';
import { loadMap } from './depot_fixture.mjs';

// Use the assembled counter, including the two different detail layers
// that make the hangers and the sales/changes lightboxes.
test('Tideway booking office, service risers and seven tactile routes', async t => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const group = game.level.group;
  group.updateMatrixWorld(true);
  const details = group.children.filter(m => m.material?.name.startsWith('detail-'));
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
