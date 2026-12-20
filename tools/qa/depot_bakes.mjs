// node --test tools/qa/depot_bakes.mjs
// Exercise the shipped assets through the production loaders. No browser, server or asset writes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { Navigation } from '../../src/game/bots/Navigation.js';
import { spawnJitter } from '../../src/game/SpawnView.js';
import { consolidateStaticShadows } from '../../src/render/Lod.js';
import { PVS_GRID, Pvs, bakePvsCells, pvsTargets } from '../../src/render/Pvs.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { level } = game;
consolidateStaticShadows(level.group);
level.prepareDrawRanges();

test('Depot boundary stops bodies but shots only hit the visible wall', () => {
  const sim = new Ballistics(game);
  for (const dir of [new Vector3(1,0,0),new Vector3(-1,0,0),new Vector3(0,0,1),new Vector3(0,0,-1)]) {
    const origin=dir.clone().multiplyScalar(56.5);
    origin.y=14;
    const guard=game.physics.raycast(origin,dir,4);
    assert(guard?.data.clip && guard.distance>1 && guard.distance<1.5);
    assert.equal(sim._worldHit(origin,dir,4),null);
    origin.y=1.65;
    const wall=sim._worldHit(origin,dir,4);
    assert(wall && wall.distance>1 && wall.distance<1.5 && !wall.data.clip);
  }
  for (const [from,to] of [
    [[54,1.65,-6.5],[55,23.5,95]],
    [[34.5,4.5,4.55],[95,21,-20]],
  ]) {
    const eye=new Vector3(...from), ray=new Vector3(...to).sub(eye);
    const distance=ray.length();
    assert.equal(sim._worldHit(eye,ray.normalize(),distance),null);
  }
});

const sites = {
  bridge: [34.5, 2.85, 4.55], northRamp: [34.5, 2.3, -7], southRamp: [34.5, 2.3, 7],
  courtyard: [0, 0, 0], catwalk: [0, 4, -46], office: [0, 3.4, 37],
  tower: [-48, 4.2, -40], dock: [13, 1.2, -24.5],
};
const asset = (path) => readFile(new URL('../../public/' + path, import.meta.url));
const localFetch = (t) => t.mock.method(globalThis, 'fetch', async (path) => new Response(await asset(path)));

test('both receiving sheds light the slab from six actual diffusers', () => {
  const glass = level.group.getObjectByName('depotSigns');
  const up = new Vector3(0,1,0), down = new Vector3(0,-1,0);
  for (const [x,z,w,d,h] of [[-39.5,-34.04,9,12.48,6.2],[31.4,35.84,13.2,9.88,5.5]]) {
    const sources = level.interiorLights.filter(({position:p}) =>
      Math.abs(p.x-x)<w/2 && Math.abs(p.z-z)<d/2 && p.y>h-1);
    assert.equal(sources.length,6);
    for (const lamp of sources) {
      const p = lamp.position;
      const front = new Raycaster(p.clone().addScaledVector(down,.15),up,0,.15).intersectObject(glass,false)[0];
      const back = new Raycaster(p.clone().addScaledVector(up,.15),down,0,.15).intersectObject(glass,false)[0];
      assert(front && back && front.point.y < p.y && p.y < back.point.y, 'Source misses the diffuser at '+p.toArray());
      const height = p.y - .036;
      const energy = lamp.intensity * (1-(height/lamp.distance)**4)**2 / height**lamp.decay;
      assert(energy>.50 && energy<.60, 'Check floor falloff at '+p.toArray());
    }
  }
});

test('shipped navigation connects every spawn to all three lanes and reaches upper floors', async (t) => {
  localFetch(t);
  const meta = JSON.parse(await asset('./assets/nav/level.json'));
  const nav = new Navigation(level);
  assert.equal(meta.hash, nav.inputHash(), 'Stale nav input hash. Rebuild the depot navigation bake.');
  const bin = await asset('./assets/nav/level.bin');
  assert(bin.equals(game.nav.exportBaked().bin), 'Navigation binary differs from a fresh build with the current level.');
  assert(await nav.loadBaked() && nav.baked, 'Navigation could not import the shipped binary.');

  function nearest(name, point) {
    const hit = nav.query.findNearestPoly(point, { halfExtents: { x: 1, y: 0.65, z: 1 } });
    assert(hit.success && hit.nearestRef, 'Missing walkable surface at ' + name);
    return hit;
  }
  function route(name, start, end) {
    const path = nav.query.findPath(start.nearestRef, end.nearestRef, start.nearestPoint, end.nearestPoint);
    try {
      // Detour reports success for some partial paths. Verify the last polygon as well.
      const p = path.polys;
      assert(path.success && p.size && p.get(p.size - 1) === end.nearestRef, 'Incomplete baked route ' + name);
    } finally { path.polys.destroy(); }
  }
  // Route to the dots in depot_map.mjs from the centre, corners and edge
  // midpoints of each spawn's jitter square in Match.pickSpawn.
  const lanes = {
    warehouse: nearest('warehouse', { x: 0, y: 0, z: -36 }),
    courtyard: nearest('courtyard', { x: 0, y: 0, z: 0 }),
    office: nearest('office ground floor', { x: 0, y: 0, z: 40 }),
  };
  let routes = 0;
  for (const team of [0, 1, 'ffa']) for (const [i, pad] of level.spawns[team].entries()) {
    const { pos } = pad, r = spawnJitter(pad);
    const offsets = [-r, 0, r];
    for (const dx of offsets) for (const dz of offsets) {
      const label = `spawn ${team}/${i} offset (${dx}, ${dz})`;
      const spawn = nearest(label, { x: pos.x + dx, y: pos.y + 0.05, z: pos.z + dz });
      if (!dx && !dz) route('courtyard to ' + label, lanes.courtyard, spawn);
      for (const [name, goal] of Object.entries(lanes)) {
        route(label + ' to ' + name, spawn, goal);
        routes++;
      }
    }
  }
  for (const [name, [x, y, z]] of Object.entries(sites)) route('to ' + name, lanes.courtyard, nearest(name, { x, y, z }));
  t.diagnostic(`Loaded navigation ${meta.hash}, ${bin.length} bytes. ${routes} spawn-to-lane paths complete.`);
});

test('shipped visibility rows match depot targets, grid and sampled lines of sight', async (t) => {
  localFetch(t);
  const { hash, targets } = pvsTargets(level);
  const data = JSON.parse(await asset('./assets/pvs/level.json'));
  assert.equal(data.hash, hash, 'Stale PVS input hash. Run node tools/perf/bake_pvs.mjs --offline.');
  assert.equal(data.targets, targets.length);
  assert.equal(data.version, 1);
  assert.deepEqual(data.grid, PVS_GRID);
  const { nx, ny, nz } = PVS_GRID, stride = Math.ceil(targets.length / 8);
  const rows = Buffer.from(data.rows, 'base64'), count = rows.length / stride;
  assert.equal(rows.toString('base64'), data.rows, 'Invalid PVS row encoding');
  assert(count > 0 && Number.isInteger(count), 'Incomplete PVS row');
  assert.equal(data.cellRow.length, nx * ny * nz);
  assert(data.cellRow.every((i) => Number.isInteger(i) && i >= -1 && i < count), 'PVS row index outside table');
  assert.equal(new Set(data.cellRow.filter((i) => i >= 0)).size, count, 'Unreferenced PVS data');

  const pvs = new Pvs(game);
  assert(await pvs.load() && pvs.enabled, 'Runtime rejected the visibility bake');
  t.after(() => pvs.disable());
  // Camera-only probes across the cell boundary and beneath the deck.
  const viewpoints = { ...sites, bridgeWest: [33.62, 2.85, 4.55], underpass: [34.5, 0, 3.8] };
  const samples = new Map(), cells = new Set();
  for (const [name, [x, y, z]] of Object.entries(viewpoints)) {
    game.renderer.camera.position.set(x, y + 1.6, z);
    pvs.update();
    const { cell, row, hiddenChunks, hiddenProps } = pvs.stats;
    assert(row >= 0, 'No visibility row for ' + name);
    const hidden = hiddenChunks + hiddenProps;
    assert(hidden > 0 && hidden < targets.length, 'Degenerate visibility at ' + name);
    if (!['courtyard', 'catwalk', 'bridge', 'bridgeWest', 'underpass'].includes(name)) continue;
    const neighbors = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const id = cell + dz * nx + dx;
      cells.add(id);
      neighbors.push(id);
    }
    samples.set(name, { cell, row, neighbors });
  }
  const deck = samples.get('bridge').cell;
  assert.equal(samples.get('bridgeWest').cell, deck - 1, 'Bridge probes must cover adjacent columns');
  assert.equal(samples.get('underpass').cell, deck - nx * nz, 'Underpass must use the cell below the deck');

  // Bake overlapping neighborhoods once, then dilate each row on its own floor.
  const { out } = bakePvsCells(game, [...cells]);
  for (const [name, { cell, row, neighbors }] of samples) {
    assert(out[cell], 'No standable surface sampled at ' + name);
    const expected = Buffer.alloc(stride);
    for (const id of neighbors) {
      const bits = out[id];
      if (!bits) continue;
      const bytes = Buffer.from(bits, 'base64');
      for (let i = 0; i < stride; i++) expected[i] |= bytes[i];
    }
    assert.deepEqual(rows.subarray(row * stride, (row + 1) * stride), expected, 'Stale visibility at ' + name);
  }
  t.diagnostic('Loaded PVS ' + hash + ', ' + targets.length + ' targets, ' + count + ' rows.');
});

test('malformed optional visibility data keeps the whole level visible', async t => {
  const bake = JSON.parse(await asset('./assets/pvs/level.json'));
  let payload;
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload));
  for (payload of [null, { ...bake, grid: { ...bake.grid, size: 0 } },
    { ...bake, rows: '%' }, { ...bake, rows: bake.rows.slice(0, -4) },
    { ...bake, rows: '' }, { ...bake, cellRow: bake.cellRow.slice(1) },
    { ...bake, cellRow: bake.cellRow.with(1, 9999) }, { ...bake, cellRow: bake.cellRow.with(1, -2) }]) {
    const pvs = new Pvs(game);
    assert.equal(await pvs.load(), false);
    pvs.enable();
    pvs.update();
    assert.equal(pvs.enabled, false);
    assert.equal(pvs.visiblePoint(game.renderer.camera.position), true);
  }
});

test('visibility updates skip shared rows but reapply after disabling', t => {
  const camera = { position: { x: 0, y: 0, z: 0 } };
  const pvs = new Pvs({ renderer: { camera } });
  const part = { setVisibleAt: t.mock.fn() };
  Object.assign(pvs, {
    grid: { x0: 0, z0: 0, size: 1, nx: 3, nz: 1, ny: 1, storey: 3 },
    cellRow: [0, 0, -1], rows: [0], rowBytes: 1, targets: [{ kind: 'prop', index: 2, parts: [part] }],
  });
  pvs.enable();
  assert.equal(pvs.visiblePoint(camera.position), true);
  pvs.update();
  camera.position.x = 1;
  pvs.update();
  assert.deepEqual(pvs.stats, { hiddenChunks: 0, hiddenProps: 1, cell: 1, row: 0 });
  pvs.disable();
  pvs.enable();
  assert.equal(pvs.visiblePoint(camera.position), true);
  pvs.update();
  camera.position.x = 2;
  pvs.update();
  assert.deepEqual(part.setVisibleAt.mock.calls.map(c => c.arguments),
    [[2, false], [2, true], [2, false], [2, true]]);
});

test('standing player clears the receiving strip but stops at the B2 lamp base', t => {
  const { physics } = game;
  const player = new Player(game), p = player.position;
  t.after(() => {
    physics.world.removeCharacterController(player.kcc);
    physics.colliderData.delete(player.collider.handle);
    physics.world.removeCollider(player.collider, false);
    delete physics.playerCollider;
  });
  function tick(moveY) {
    player.update(1 / 60, { moveX: 0, moveY });
    physics.step(1 / 60);
    assert.equal(player.height, MOVE.standHeight);
    assert(Math.abs(p.y) < 0.1, 'Left the receiving floor at ' + p.toArray());
  }
  function start(x, z, yaw) {
    player.spawn(new Vector3(x, 0.05, z), yaw);
    for (let i = 0; i < 12; i++) tick(0);
    assert(player.grounded);
  }

  // Walk between the two returns through the former mast centre (55.6, 2.5).
  for (const dir of [-1, 1]) {
    start(55.6, -15 * dir, dir > 0 ? Math.PI : 0);
    for (let i = 0; i < 8 * 60 && p.z * dir < 15; i++) {
      tick(1);
      assert(Math.abs(p.x - 55.6) < 0.05, 'Deflected from the strip at ' + p.toArray());
    }
    assert(p.z * dir >= 15, 'Blocked in the receiving strip at ' + p.toArray());
  }

  // Walk east from the cleared strip into the west face of the 0.5 m square base.
  start(55.6, 3.36, -Math.PI / 2);
  for (let i = 0; i < 60; i++) tick(1);
  const stopX = 56.96 - 0.25 - MOVE.radius;
  assert(Math.abs(p.x - stopX) < 0.05 && Math.abs(p.z - 3.36) < 0.05,
    'Expected contact with the B2 lamp base, stopped at ' + p.toArray());
});
