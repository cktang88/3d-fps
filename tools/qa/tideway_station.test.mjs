import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BufferGeometry, Mesh, Raycaster, Triangle, Vector3 } from 'three';
import { G } from '../../src/core/Physics.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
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
  await t.test('clerks can work and passengers can reach all forty-six bench positions', () => checkFurniture(game, group));
  await t.test('all twelve pier leaves have room to swing and a clear service aisle', () => checkPier(game, group));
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
  await t.test('only the framed quay panes shatter and the clear bay still takes a vault', () => {
    game.player = player;
    const ph = game.physics, glass = game.glass = new GlassBreak(game);
    const panes = glass.panes.filter(p => p.material.name === 'hallQuayGlass');
    const { x0, x1, z, lights, rails } = quayGlass;
    const along = new Vector3(0, 0, 1);
    const hit = (x, y, far = .31) => ph.raycast(new Vector3(x, y, z - .1), along, far, G.WORLD);
    const bases = panes.filter(p => p.c.y < rails[0]).sort((a,b) => a.c.x - b.c.x);
    assert.equal(panes.length, 12);
    assert.equal(bases.length, 4);
    function intact() {
      for (const { c } of panes) {
        const pane = hit(c.x, c.y);
        assert.equal(pane?.data.surface, 'glass');
        assert.ok(Math.abs(pane.point.z - (z - .006)) < .001);
      }
    }
    intact();
    try {
      for (const [index, p] of panes.entries()) {
        glass.shatter(p);
        ph.step(1/60);
        assert.equal(panes.filter(q => q.broken).length, index + 1);
        // One shot opens one panel. Pier 06 backs the west bay,
        // 162 mm beyond the glass and clear of the whole frame.
        const through = hit(p.c.x, p.c.y);
        if (Math.abs(p.c.x - bases[0].c.x) < .001) {
          assert.equal(through?.data.surface, 'metal');
          assert.ok(through.point.z > z + .14);
        } else assert.ok(!through, 'blocked panel at '+p.c.toArray()+' by '+through?.data.surface);
        for (const q of panes) if (!q.broken)
          assert.equal(hit(q.c.x, q.c.y)?.data.surface, 'glass');
      }
      // The remaining wall, seats and joints are solid, even where
      // the former oversized panes used to span several bays.
      for (const { c } of bases) {
        for (const y of [.4, ...rails, 4.83]) assert.equal(hit(c.x, y)?.data.surface, 'metal');
      }
      for (let i = 1; i < lights; i++)
        assert.equal(hit(x0 + i*(x1-x0)/lights, 1.32)?.data.surface, 'metal');
      for (const { c } of bases.slice(1,3)) {
        const chair = hit(c.x, .88, .75);
        assert.equal(chair?.data.surface, 'metal');
        assert.ok(Math.abs(chair.point.z - (quayGlass.benchZ - .435)) < .001);
      }
      const east = bases.at(-1).c;
      for (const side of [-1,1]) {
        player.spawn(new Vector3(east.x, .02, z - side*.795), side > 0 ? Math.PI : 0);
        assert.ok(player.canStand() && player.tryMantle(true) && player.mantle?.window);
        for (let f = 0; f < 90 && player.mantle; f++) {
          player._updateMantle(1/60);
          ph.step(1/60);
        }
        assert.ok(!player.mantle && side*(player.position.z - z) > .32);
      }
    } finally {
      glass.reset();
      ph.step(1/60);
    }
    intact();
  });
});

function checkPier(game, group) {
  const player = new Player(game);
  const cores = group.children.filter(m => m.material?.name === 'navy');
  const covers = group.children.filter(m => m.material?.name === 'detail-paint');
  const stripe = group.children.filter(m => m.material?.name === 'safetyOrange');
  const down = new Vector3(0,-1,0);
  const paint = x => new Raycaster(new Vector3(x,.04,-25.1), down, 0, .05).intersectObjects(stripe, false)[0];
  assert.equal(game.level.propInst.jerrycan?.length ?? 0, 0);
  assert.ok(!group.children.some(m => m.material?.name === 'tideway-screen-cover'));
  for (const [x,z,s] of [[21,-23.8,1], [-21,-23.8,-1], [-22.15,-15.5,-1]]) {
    const along = (u,y,off) => new Vector3(x-s*(.7+off), y, z+s*u);
    const normal = new Vector3(-s,0,0);
    const inwards = normal.clone().negate();
    const ray = new Raycaster(new Vector3(x,1.4,z), down, 0, .22);
    const top = ray.intersectObjects(cores, false)[0];
    const lid = ray.intersectObjects(covers, false)[0];
    assert.ok(top && Math.abs(top.point.y-1.224)<.001, 'missing cabinet core');
    assert.ok(lid && Math.abs(lid.point.y-1.24)<.001, 'cabinet core exposed above its cover');
    assert.equal(top.object.castShadow, game.level.sunShadows);
    for (const hand of [-1,1]) {
      const u = hand*.7;
      const hit = game.physics.raycast(along(u,.66,1.14), inwards, 1.25);
      assert.equal(hit?.data.surface, 'metal');
      assert.ok(Math.abs(hit.distance-1.14)<.001);
      if (z < -20) {
        assert.ok(!paint(x+hand*.764));
        assert.ok(Math.abs(paint(x+hand*.766)?.point.y-.009)<.0001);
      }
    }
    // A fully open leaf reaches 662 mm from the solid. Sample the
    // full swept rectangle and leave standing room beyond the tips.
    for (let i=-27; i<=27; i++) {
      const u = i*.05;
      for (const y of [.17,.65,1.14]) {
        assert.ok(!game.physics.raycast(along(u,y,.001), normal, .665));
      }
      player.position.copy(along(u,.02,1.14));
      assert.ok(player.canStand(), 'obstructed pier service position at '+[x,z,u]);
    }
    const path = game.nav.query.computePath(along(-1.32,.02,1.14), along(1.32,.02,1.14));
    assert.ok(path.success && path.path.length >= 2);
  }
}

function checkFurniture(game, group) {
  const player = new Player(game), spaces = [];
  const reserve = (name, x, z, dx, dz, lo = .04, hi = 1.82) => {
    spaces.push({ name, box: new Box3(new Vector3(x-dx,lo,z-dz), new Vector3(x+dx,hi,z+dz)) });
  };
  const standing = (x, z, h = 0) => {
    player.position.set(x, h+.02, z);
    return player.canStand();
  };
  // The staff side is closed in gameplay. Check the assembled geometry
  // behind each counter independently of its solid public collision box.
  // 660 mm working strip including the Sales monitor, clear of stored stools.
  for (const [name, left, right, z] of [
    ['Changes to Sales', -18.30, -15.308, -3.89],
    ['east tickets', 5.37, 8.84, -6.68],
    ['espresso to till', -8.2, -6.33, 6.47],
  ]) reserve(name, (left+right)/2, z, (right-left)/2+.33, .33);
  for (const [x, z] of [[-14.1,-4.05], [-12.55,-3.92], [-17.68,-5.32], [-15.72,-5.32],
    [5.76,-4.71], [7.3,-4.71], [8.84,-4.71], [-6.33,4.71], [-8.2,4.71]]) {
    assert.ok(standing(x,z), 'blocked approach at '+[x,z]);
  }
  // The commercial pavement sits 120 mm above the track. Keep the
  // laundry entry and the pole's base plate clear down to that surface.
  reserve('laundry approach', -25.95, 24.9, .5, .34, .14);
  reserve('catenary anchor bolts', -3.665, 24.99, .10, .21, .124, .40);
  for (const x of [-27.1,-3.25]) {
    assert.ok(!standing(x,25.09,.12) && standing(x,24.35,.12), 'bin at '+x);
  }
  for (const x of [-26.1,-25.95,-25.8,.65]) assert.ok(standing(x,25,.12), 'shop approach at '+x);

  // Independent centres, seat pitch and direction. Test the end bays
  // too, including the two shared charging tables between the armrests.
  const row = (x, z, nx, nz, n = 5, pitch = .63, floor = 0) => {
    for (let i=0; i<n; i++) {
      const off = (i-(n-1)/2)*pitch, u = x+nz*off, v = z-nx*off;
      const name = 'bench '+[u,v];
      assert.ok(!standing(u,v,floor), 'walk through '+name);
      assert.ok(standing(u+nx*.86,v+nz*.86,floor), 'blocked approach at '+name);
      reserve(name+' knees', u+nx*.465, v+nz*.465, nx ? .163 : .217, nx ? .217 : .163, floor+.04, floor+.71);
      // One east platform seat holds a passenger's case up to 866 mm.
      const luggage = x === 7.58 && i === 1;
      reserve(name+' back', u+nx*.024, v+nz*.024, nx ? .161 : .217, nx ? .217 : .161,
        floor+(luggage ? .90 : .65), floor+1.41);
    }
  };
  row(14,4,0,1);
  row(1.8,4.85,0,-1);
  row(-2.5,quayGlass.benchZ,0,1);
  row(0,15.24,0,1,5,.54,.25);
  for (const s of [-1,1]) {
    row(5*s,-12.12,0,-1,5,.54);
    row(7.58*s,14.7,0,1,5,.54,.25);
    row(33.7*s,-4.5,s,0,3);
    reserve('beside lobby bench', s*33.72, -5.58, .26, .072);
    for (const z of [-5.86,5.86]) reserve('in front of bin or umbrellas', s*33.89, z, .23, .22);
    for (const z of [-5.86,3.6,5.86]) {
      assert.ok(!standing(33.72*s,z), 'walk through receptacle at '+z);
      assert.ok(standing(34.18*s,z), 'blocked bin approach at '+z);
    }
    for (const z of [-5.13,-4.5,-3.87]) {
      player.spawn(new Vector3(34.42*s,.02,z), s*Math.PI/2);
      assert.ok(!player.tryMantle(true), 'mantle through the wall behind the seat');
      assert.ok(standing(33.86*s,z,.50), 'no landing on the seat');
    }
  }

  // A floor ray misses crossbars and the ends of a seat pan. Test actual
  // triangles against the walking and seated volumes in one sweep.
  const tri = new Triangle(), bounds = new Box3();
  group.traverseVisible(m => {
    if (!m.isMesh || !(m.layers.mask & 1) || !m.material.visible) return;
    bounds.setFromObject(m);
    const nearby = spaces.filter(({ box }) => box.intersectsBox(bounds));
    if (!nearby.length) return;
    assert.ok(!m.isInstancedMesh && !m.isBatchedMesh, 'expand instances for '+m.name);
    const { attributes: { position }, index, drawRange } = m.geometry;
    const end = Math.min(drawRange.start+drawRange.count, index?.count ?? position.count);
    for (let i=drawRange.start; i<end; i+=3) {
      if (index) tri.setFromAttributeAndIndices(position, index.getX(i), index.getX(i+1), index.getX(i+2));
      else tri.setFromAttributeAndIndices(position, i, i+1, i+2);
      const { a, b, c } = tri;
      a.applyMatrix4(m.matrixWorld);
      b.applyMatrix4(m.matrixWorld);
      c.applyMatrix4(m.matrixWorld);
      if (Math.min(a.y,b.y,c.y)>1.82 || Math.max(a.y,b.y,c.y)<.04) continue;
      bounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByPoint(c);
      for (const {name, box} of nearby) if (box.intersectsBox(bounds) && box.intersectsTriangle(tri)) {
        assert.fail((m.material.name || m.name)+' enters '+name+' at '+a.toArray());
      }
    }
  });
}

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
