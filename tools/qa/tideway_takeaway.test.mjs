import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { loadMap } from './depot_fixture.mjs';

// Work in the assembled shop. These checks include the local wall rotation,
// the detail merge and the slot offsets of the stock behind the front row.
test('Tideway takeaway, noodle counter and self-service laundry', async t => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const group = game.level.group;
  group.updateMatrixWorld(true);
  const byName = name => group.children.filter(m => m.material?.name === name);
  const room = group.children.filter(m => m.material?.name.startsWith('detail-'));
  room.push(...byName('tideway-street-floors'));
  const ray = new Raycaster();
  const down = [0, -1, 0], up = [0, 1, 0], back = [0, 0, 1];
  function measure(part, origin, direction, expected, meshes = room) {
    ray.set(new Vector3(...origin), new Vector3(...direction));
    ray.far = expected + 0.004;
    const hit = ray.intersectObjects(meshes, false)[0];
    assert.ok(hit && Math.abs(hit.distance - expected) < 0.001,
      part + ' at ' + origin + ' expected ' + expected + ' m, got ' + hit?.distance);
    return hit;
  }
  await t.test('the laundry has two deep drums per stack and a separate folding table', () => {
    const guards = byName('tideway-drum-guards');
    assert.ok(guards.length && guards.every(m => m.material.transparent && !m.material.depthWrite));
    // Both checks look through the same aperture in an empty machine.
    for (const y of [0.571, 1.664]) {
      measure('curved guard', [-26.05,y,27], back, 0.524, guards);
      measure('back of drum', [-26.05,y,27], back, 0.799);
      measure('latch', [-26.268,y,27], back, 0.508);
    }
    measure('branch into boxed duct', [-30.55,2.31,27.8], back, 0.345);
    measure('duct underside', [-30.9,2.32,28.21], up, 0.258);
    measure('waiting seat', [-28.6,1,26.24], down, 0.4);
    measure('folding surface', [-30.55,1.3,26.1], down, 0.276);
    const lip = measure('front edge', [-30.55,1.01,27], [0,0,-1], 0.57);
    // The outer grab point is 489 mm across from the hinge and 50 mm
    // further forward. Reserve its full sweep when a load comes out.
    const swing = Math.hypot(0.489, 0.05);
    assert.ok(27.558 - swing - lip.point.z >= 0.63);
  });
  await t.test('the noodle pass opens to a lit cooking line and a clear serving aisle', () => {
    measure('staff leaf', [-7.09,1.56,27.9], back, 0.44);
    measure('counter lip', [-11.95,1.156,27.9], [0,0,-1], 0.44);
    measure('pass shelf', [-11.95,1.156,27.9], back, 0.377);
    measure('through the pass to steel', [-11.95,1.57,27.9], back, 2.644);
    measure('work aisle', [-11.95,1.02,29.1], down, 0.896);
    measure('pot lid', [-12.14,1.8,30.164], down, 0.325);
    measure('hood lip', [-12.14,1.9,29.632], up, 0.248);
    measure('extract riser', [-11.98,2.72,29.4], back, 0.62);
    for (const x of [-8.32,-8.97]) measure('sink waste', [x,1.1,30.188], down, 0.265);
    // Check that neither the header nor the hood obscures its task
    // strip. Use the assembled mesh and actual light-bearing faces.
    const reaches = (part, a, b) => {
      const v = new Vector3(...b).sub(new Vector3(...a));
      const hit = measure(part, a, v.clone().normalize().toArray(), v.length());
      assert.equal(hit.object.material.name, 'detail-light');
      assert.ok(hit.face.normal.y < -0.99);
      assert.ok(hit.object.geometry.attributes.color.getX(hit.face.a) > 1);
    };
    reaches('sill', [-11.95,1.182,28.47], [-11.95,2.044,28.402]);
    reaches('stock pot', [-12.14,1.477,30.164], [-12.14,2.146,29.692]);
    reaches('wash-up', [-8.97,1.05,30.188], [-8.97,3.014,29.74]);
  });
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

  // Slice each low tong arm and the rear roll separately. The jaws
  // sit in the filling and the arm just touches the top of the steel.
  const steel = byName('detail-stainless'), stock = byName('detail-laminate');
  for (const x of [26.9096, 27.4713]) {
    measure('rear lip', [x, 1.08, 27.2107], down, 0.021, steel);
    measure('tong underside', [x, 1.052, 27.2107], up, 0.007, stock);
  }
  const bundles = [new Box3(), new Box3(), new Box3()];
  const roast = new Box3(), q = new Vector3();
  for (const mesh of stock) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      if (q.x > 25.73 && q.x < 26.92 && q.z > 28.42 && q.z < 29.2 && q.y > 1.34 && q.y < 2)
        bundles[q.x < 26.18 ? 0 : q.x < 26.49 ? 1 : 2].expandByPoint(q);
      if (q.x > 31.68 && q.x < 32.28 && q.z > 28.42 && q.z < 29.1 && q.y > 1.04 && q.y < 2)
        roast.expandByPoint(q);
    }
  }
  for (const bundle of bundles) {
    const centre = bundle.getCenter(q);
    assert.ok(Math.abs(bundle.min.y - 1.53) < 0.0001, 'packing misses shelf');
    assert.ok(bundle.min.z >= 28.78 && bundle.max.z <= 29.08, 'packing overhangs or crosses splashback');
    measure('under packing', [centre.x, 1.55, centre.z], down, 0.02, steel);
  }
  assert.ok(Math.abs(roast.min.y - 1.085) < 0.0001 && roast.max.y > 1.87 && roast.max.y < 1.966,
    'meat must rest on the spit plate clear of the motor');
  assert.ok(roast.max.z < 28.874 && roast.max.x - roast.min.x > 0.23, 'check guard clearance and width');
  measure('spit plate', [32.03, 1.1, 28.702], down, 0.015, steel);

  // Isolate the top faces once, then check the actual bottom rings from
  // the print batch. Recessed and second-rank bottles use different z.
  const decks = coolerShelves(byName('detail-powder'));
  const feet = new Map(), slips = [new Box3(), new Box3()];
  for (const mesh of byName('tideway-street-print')) {
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      if (onShelf(q)) feet.set(q.toArray().map(v => v.toFixed(5)).join(), q.clone());
      if (q.x > 26.3 && q.x < 26.5 && q.y > 1.34 && q.y < 1.525 && q.z > 28.74 && q.z < 28.80)
        slips[q.x < 26.4 ? 0 : 1].expandByPoint(q);
    }
  }
  for (const [i, slip] of slips.entries()) {
    const size = slip.getSize(q);
    assert.ok(Math.abs(size.x - 0.08) < 0.0001 && Math.abs(size.y - [0.082, 0.116][i]) < 0.0001,
      'kitchen orders use 80 mm stock with different cut lengths');
    assert.ok(slip.max.y > 1.5 && slip.max.y < 1.524 && slip.max.z > 28.766 && slip.max.z < 28.78,
      'cut paper must enter the rail');
    measure('order rail', [slip.getCenter(q).x, 1.501, 28.7], back, 0.066);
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
