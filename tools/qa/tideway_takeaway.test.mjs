import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { canvasDocument, loadMap } from './depot_fixture.mjs';
import { streetLayers } from '../../src/world/maps/TidewayStreet.js';
import { bulletin } from '../../src/world/maps/TidewayService.js';

test('the grill clerk sees the two kitchen orders while the payment pad is idle', () => {
  const doc = canvasDocument(), previous = globalThis.document;
  const ctx = doc.createElement('canvas').getContext('2d');
  const sales = [], slips = [], pad = [];
  let page;
  ctx.translate = (x, y) => {
    page = x === 1544 && y === 1504 ? sales : y === 1160 && (x === 1224 || x === 1380) ? slips
      : x === 1712 && y === 648 ? pad : undefined;
  };
  ctx.fillText = s => page?.push(s);
  try {
    globalThis.document = doc;
    streetLayers({});
  } finally {
    globalThis.document = previous;
  }
  const kitchen = slips.filter(s => s !== 'TAKEAWAY');
  assert.deepEqual(kitchen.filter(s => s.startsWith('#')), ['#47', '#48']);
  assert.deepEqual(kitchen.filter(s => /^\d\d:\d\d$/.test(s)), ['20:09', '20:11']);
  assert.ok('20:11' < bulletin && sales.includes('+ New order') && pad.includes('Ready'));
  assert.deepEqual(sales.filter(s => kitchen.includes(s)), kitchen);
});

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

  // From the staff aisle the display should be just proud of the shell.
  // From the other side verify that the stand and lead meet the base.
  const displays = byName('tideway-street-lit');
  const face = measure('order screen', [25.18, 1.72, 27.62],
    new Vector3(0, -0.4904, -0.46448).normalize().toArray(), 0.67545, [...room, ...displays]);
  assert.ok(displays.includes(face.object) && face.face.normal.y > 0.2 && face.face.normal.z > 0.97);
  assert.ok(Math.abs(face.uv.x * 2048 - 1660) < 1 && Math.abs((1 - face.uv.y) * 2048 - 1578) < 1);
  measure('screen case', [25.18, 1.225, 27.48], [0, 0, -1], 0.3245);
  measure('support post', [25.18, 1.218, 26.80], back, 0.277);
  measure('tilt plate', [25.21, 1.217, 26.80], back, 0.301);
  measure('reader', [25.366, 1.375, 26.69],
    new Vector3(0, -0.24, 0.15).normalize().toArray(), 0.2821, displays);
  measure('cable entry', [25.114, 1.07, 27.064], down, 0.021, byName('detail-rubber'));
  measure('stand', [25.114, 1.07, 27.064], down, 0.030, byName('detail-laminate'));

  // Probe each of the eight tong arms and two spoons separately from
  // the rear roll. Their undersides should just touch the steel.
  const steel = byName('detail-stainless'), stock = byName('detail-laminate');
  for (const x of [26.9096, 26.937, 27.2914, 27.3164, 27.4713, 27.4992, 27.8683, 27.898, 28.0418, 28.4027]) {
    measure('rear lip', [x, 1.08, 27.2107], down, 0.021, steel);
    measure('utensil underside', [x, 1.052, 27.2107], up, 0.007, stock);
  }
  const wedges = new Box3(), pith = new Box3();
  const bundles = [new Box3(), new Box3(), new Box3()];
  const roast = new Box3(), q = new Vector3();
  for (const mesh of stock) {
    const { position: p, color } = mesh.geometry.attributes;
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld);
      // The skin and light core must both be present inside the pan.
      if (q.x > 27.12 && q.x < 27.39 && q.z > 26.89 && q.z < 27.23 && q.y > 1.02 && q.y < 1.10 && color.getX(i) > 0.15) {
        if (color.getY(i) < 0.1 * color.getX(i)) wedges.expandByPoint(q);
        if (color.getY(i) > 0.27 * color.getX(i)) pith.expandByPoint(q);
      }
      if (q.x > 25.73 && q.x < 26.92 && q.z > 28.42 && q.z < 29.2 && q.y > 1.34 && q.y < 2)
        bundles[q.x < 26.18 ? 0 : q.x < 26.49 ? 1 : 2].expandByPoint(q);
      if (q.x > 31.68 && q.x < 32.28 && q.z > 28.42 && q.z < 29.1 && q.y > 1.04 && q.y < 2)
        roast.expandByPoint(q);
    }
  }
  assert.ok(wedges.min.x > 27.138 && wedges.max.x < 27.374 && wedges.min.z > 26.912 && wedges.max.z < 27.208);
  assert.ok(wedges.getSize(q).x > 0.20 && pith.getSize(q).x > 0.18);
  assert.ok(pith.max.y > 1.059 && pith.min.y < 1.059 && wedges.max.y < 1.09);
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
