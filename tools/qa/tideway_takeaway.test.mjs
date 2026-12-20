import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

// Work in the assembled shop. These checks include the local wall rotation,
// the detail merge and the slot offsets of the stock behind the front row.
test('the Tideway takeaway has a sealed work bay, usable stations and seated drinks', async t => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const group = game.level.group;
  group.updateMatrixWorld(true);
  const byName = name => group.children.filter(m => m.material?.name === name);
  const room = group.children.filter(m => m.material?.name.startsWith('detail-'));
  room.push(...byName('tideway-street-floors'));
  const ray = new Raycaster();
  const down = [0, -1, 0], up = [0, 1, 0], back = [0, 0, 1];
  function measure(part, origin, direction, expected) {
    ray.set(new Vector3(...origin), new Vector3(...direction));
    ray.far = expected + 0.004;
    const hit = ray.intersectObjects(room, false)[0];
    assert.ok(hit && Math.abs(hit.distance - expected) < 0.001,
      part + ' at ' + origin + ' expected ' + expected + ' m, got ' + hit?.distance);
  }
  // All five faces of the recess meet the old room. There is a clear
  // 1.04 m between the counter lip and the worktop along the staff aisle.
  for (const x of [25.2, 27.81, 29.94, 30.82]) {
    measure('service side', [x, 1.01, 27.9], [0, 0, -1], 0.52);
    measure('prep side', [x, 1.01, 27.9], back, 0.52);
    measure('extended tiles', [x, 0.4, 28.31], down, 0.276);
  }
  measure('chiller return', [24.5, 1.98, 28.61], [-1, 0, 0], 0.5);
  measure('hot end', [32.2, 1.98, 28.41], [1, 0, 0], 0.48);
  measure('rear wall', [25, 1.98, 28.27], back, 0.83);
  measure('menu soffit', [26, 1.98, 28.3], up, 0.135);
  measure('kitchen ceiling', [30, 2.6, 28.5], up, 0.45);
  measure('extractor lip', [30, 2, 28.05], up, 0.22);
  measure('exhaust duct', [30.95, 2.8, 28.1], back, 0.438);
  // A single continuous sheet over the bowls would fail these three.
  for (const [x, drop] of [[24.33, 0.138], [24.93, 0.20], [28.95, 0.16]])
    measure('sink strainer', [x, 1.05, 28.698], down, drop + 0.027);
  measure('bag shelf', [26.24, 1.73, 28.86], down, 0.2);
  measure('griddle', [29.97, 1.4, 28.708], down, 0.23);
  measure('fryer basket', [30.677, 1.45, 28.715], down, 0.158);
  measure('spit tray', [32.18, 1.4, 28.702], down, 0.362);
  measure('receipt printer', [25.505, 1.25, 27.184], down, 0.116);
  measure('napkins', [25.761, 1.25, 26.922], down, 0.096);
  for (const x of [25.94, 26.2, 26.52])
    measure('clear handover', [x, 1.5, 27.06], down, 0.48);

  // Isolate the top faces once, then check the actual bottom rings from
  // the print batch. Recessed and second-rank bottles use different z.
  const decks = coolerShelves(byName('detail-powder'));
  const feet = new Map();
  for (const mesh of byName('tideway-street-print')) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const q = new Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      if (onShelf(q)) feet.set(q.toArray().map(v => v.toFixed(5)).join(), q);
    }
  }
  assert.equal(feet.size, 71 * 8, '71 direct containers with eight rim points each');
  ray.far = 0.02;
  for (const p of feet.values()) {
    ray.set(new Vector3(p.x, p.y + 0.01, p.z), new Vector3(...down));
    const hit = ray.intersectObjects(decks, false)[0];
    assert.ok(hit && Math.abs(hit.distance - 0.01) < 0.0001, 'unsupported stock at ' + p.toArray());
    const { a, b, c } = hit.face, { color } = hit.object.geometry.attributes;
    const k = hit.barycoord;
    assert.ok(color.getX(a) * k.x + color.getX(b) * k.y + color.getX(c) * k.z < 0.2,
      'shelf contact misses rim at ' + p.toArray());
  }
});

function onShelf({ x, y, z }) {
  const row = (y - 0.368) / 0.286;
  return x > 22.49 && x < 23.81 && z > 27.67 && z < 28.16 &&
    row > -0.01 && row < 5.01 && Math.abs(row - Math.round(row)) < 0.0001;
}

function coolerShelves(meshes) {
  const decks = [], tri = new Triangle(), normal = new Vector3(), area = Array(6).fill(0);
  for (const mesh of meshes) {
    const { attributes: { position, color }, index, drawRange } = mesh.geometry;
    const indices = [];
    // The static detail buffer also holds indices for distant LODs.
    const limit = Math.min(index.count, drawRange.start + drawRange.count);
    for (let i = drawRange.start; i < limit; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
      tri.setFromAttributeAndIndices(position, a, b, c);
      if (!onShelf(tri.a) || !onShelf(tri.b) || !onShelf(tri.c)) continue;
      assert.ok(tri.getNormal(normal).y > 0.999, 'reversed or degenerate shelf face');
      area[Math.round((tri.a.y - 0.368) / 0.286)] += tri.getArea();
      indices.push(a, b, c);
    }
    if (indices.length) decks.push(new Mesh(new BufferGeometry().setAttribute('position', position)
      .setAttribute('color', color).setIndex(indices), mesh.material));
  }
  for (const a of area) assert.ok(Math.abs(a - 1.296 * 0.472) < 1e-5, 'incomplete or double deck');
  return decks;
}
