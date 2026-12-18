import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { GlassBreak, glassTypeOf, markGlass } from '../../src/world/GlassBreak.js';

// A level the way Level.finalize leaves it: every pane of one glass material
// merged into a single world-space batch, plus a wall behind the glass.
function rig() {
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const glass = new THREE.MeshPhysicalMaterial({ name: 'glass', transparent: true, opacity: 0.3 });
  const surfaceOf = new Map([[glass, 'glass']]);
  const parts = [
    // A 1.2 x 1.6 window light, 12 mm thick, at z = 5.
    new THREE.BoxGeometry(1.2, 1.6, 0.012).translate(0, 1.5, 5),
    // A 6 x 3 curtain-wall light drawn as one quad, at z = 8.
    new THREE.PlaneGeometry(6, 3).translate(4, 1.6, 8),
    // A small cover glass, kept whole by the other panes' breaks.
    new THREE.PlaneGeometry(0.5, 0.5).translate(-3, 1.5, 5),
  ];
  const geo = mergeGeometries(parts);
  const mesh = new THREE.Mesh(geo, glass);
  mesh.name = 'lvl_glass@E~';
  group.add(mesh);
  return { scene, group, mesh, glassMat: glass, surfaceOf };
}

async function world() {
  const physics = await Physics.create();
  const r = rig();
  // The curtain wall's glass collider (it stops people), and a wall behind both.
  physics.addStaticBox(new THREE.Vector3(4, 1.6, 8), new THREE.Vector3(3, 1.5, 0.03), null, { surface: 'glass' });
  physics.addStaticBox(new THREE.Vector3(0, 2, 12), new THREE.Vector3(10, 2, 0.2), null, { surface: 'concrete' });
  physics.addStaticBox(new THREE.Vector3(0, -0.1, 6), new THREE.Vector3(20, 0.1, 20), null, { surface: 'concrete' });
  const impacts = [];
  const game = {
    physics, mode: {}, player: { alive: false, head: new THREE.Vector3(0, 100, 0) }, actors: [], bots: [], matchStats: { hits: 0 },
    level: { group: r.group, mats: { surfaceOf: r.surfaceOf } },
    onBulletImpact(point, normal, surface) { impacts.push({ z: point.z, surface }); },
  };
  const glass = new GlassBreak(game, { scene: r.scene });
  game.glass = glass;
  physics.step(1 / 60);
  return { physics, game, glass, impacts, ...r };
}

const rifle = { velocity: 900, penetration: 1, damage: [30, 20], range: [20, 40] };
const shoot = (game, from, dir, stats = rifle, opts) => {
  const sim = game.ballistics ??= new Ballistics(game);
  sim.fire(null, from, dir.clone().normalize(), stats, opts);
  for (let i = 0; i < 30 && sim.bullets.length; i++) sim.update(1 / 60);
};

test('glass materials are typed by name, surface and explicit marks', () => {
  const surfaceOf = new Map();
  const m = n => new THREE.MeshStandardMaterial({ name: n });
  const g = n => { const x = m(n); surfaceOf.set(x, 'glass'); return x; };
  assert.equal(glassTypeOf(m('tideway-glass-shop')), 'plate');
  assert.equal(glassTypeOf(g('tidewayCarScreen'), surfaceOf), 'laminated');
  assert.equal(glassTypeOf(g('tidewayCarGlass'), surfaceOf), 'tempered');
  assert.equal(glassTypeOf(m('hallVendGlass')), 'thin');
  assert.equal(glassTypeOf(g('tidewayCarLens'), surfaceOf), null, 'lamp lenses are fittings');
  assert.equal(glassTypeOf(m('concrete')), null);
  const pane = m('tramPane'); surfaceOf.set(pane, 'glass');
  assert.equal(glassTypeOf(pane, surfaceOf), 'tempered');
  assert.equal(glassTypeOf(markGlass(m('mat'), 'plate')), 'plate');
  assert.equal(glassTypeOf(markGlass(m('bottle glass'), null)), null);
});

test('merged glass splits into panes, and big quads into cells', async t => {
  const w = await world();
  t.after(() => w.physics.world.free());
  const cov = w.glass.coverage();
  // The window box (its faces grouped), the cover, and 3 x 1 cells of the curtain wall.
  const window = w.glass.panes.find(p => Math.abs(p.c.z - 5) < 0.1 && Math.abs(p.c.x) < 0.1);
  assert.ok(window, 'window light found');
  assert.ok(Math.abs(window.hu - 0.6) < 0.01 && Math.abs(window.hv - 0.8) < 0.01, `window extents ${window.hu} ${window.hv}`);
  assert.equal(window.refs[0].verts.length, 24, 'all six box faces belong to the window');
  assert.equal(w.glass.sheets.length, 1);
  assert.equal(w.glass.sheets[0].cells.length, 3);
  assert.equal(cov.panes, 5);
  // The curtain wall's collider was cut, one piece per cell.
  const cells = w.glass.sheets[0].cells;
  for (const c of cells) assert.equal(c.colliders.length, 1);
});

test('rounds crack a pane, a few shatter it, and they fly on to the wall', async t => {
  const w = await world();
  t.after(() => w.physics.world.free());
  const window = w.glass.panes.find(p => Math.abs(p.c.z - 5) < 0.1 && Math.abs(p.c.x) < 0.1);
  const pos = window.refs[0].attr.array, v0 = window.refs[0].verts[0];
  const before = [pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]];
  shoot(w.game, new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(window.broken, false);
  assert.ok(window.hp < window.maxHp, 'the hit spent strength');
  assert.equal(window.decals.length, 2, 'a crack on both faces');
  assert.ok(w.impacts.some(i => i.surface === 'glass'), 'glass impact effect and sound');
  assert.ok(w.impacts.some(i => i.surface === 'concrete' && Math.abs(i.z - 11.8) < 0.01), 'the round reached the wall');
  shoot(w.game, new THREE.Vector3(0.1, 1.4, 0), new THREE.Vector3(0, 0, 1));
  shoot(w.game, new THREE.Vector3(-0.1, 1.6, 0), new THREE.Vector3(0, 0, 1));
  assert.equal(window.broken, true, 'three rifle rounds shatter plate glass');
  assert.equal(window.decals.length, 0);
  const after = [pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]];
  assert.notDeepEqual(after, before, 'the pane collapsed in the batch');
  assert.ok(w.glass.shards.items.length > 0, 'shards fall');
  assert.ok(w.glass.teeth.mesh.count > 0, 'a jagged border stays in the frame');
  // Shards land on the floor.
  for (let i = 0; i < 200; i++) w.glass.update(1 / 30);
  for (const s of w.glass.shards.items) assert.ok(s.p.y >= -0.01 && s.p.y < 0.05, `shard rests on the floor at ${s.p.y}`);
  w.glass.reset();
  assert.equal(window.broken, false);
  assert.equal(window.hp, window.maxHp);
  assert.deepEqual([pos[v0 * 3], pos[v0 * 3 + 1], pos[v0 * 3 + 2]], before, 'reset restores the pane');
  assert.equal(w.glass.shards.items.length, 0);
});

test('a shattered cell opens its collider for movement and sight only', async t => {
  const w = await world();
  t.after(() => w.physics.world.free());
  const eye = new THREE.Vector3(2, 1.6, 6), far = new THREE.Vector3(2, 1.6, 10);
  assert.equal(w.physics.lineOfSight(eye, far), false, 'intact glass blocks sight');
  const sheet = w.glass.sheets[0];
  // A buckshot blast at close range breaks one cell.
  const shotgun = { velocity: 400, penetration: 0.2, damage: [18, 6], range: [6, 20], pellets: 8 };
  for (let i = 0; i < 8; i++) shoot(w.game, new THREE.Vector3(2, 1.6, 6), new THREE.Vector3((i - 4) * 0.01, 0, 1), shotgun, { pellet: true });
  const hit = sheet.cells.filter(c => c.broken);
  assert.equal(hit.length, 1, 'one blast breaks one cell');
  assert.equal(sheet.split, true);
  // The other cells now draw in place of the source quad.
  const other = sheet.cells.find(c => !c.broken);
  const P = other.refs[0].attr.array, i0 = other.refs[0].verts[0];
  assert.ok(Math.abs(P[i0 * 3 + 2] - 8) < 1e-6 && Math.abs(P[i0 * 3] - other.c.x) > 0.1, 'intact cells expanded');
  w.physics.step(1 / 60);
  assert.equal(w.physics.lineOfSight(eye, far), true, 'sight through the opening');
  assert.equal(w.physics.lineOfSight(new THREE.Vector3(6, 1.6, 6), new THREE.Vector3(6, 1.6, 10)), false, 'the intact cell still blocks');
  w.glass.reset();
  w.physics.step(1 / 60);
  assert.equal(w.physics.lineOfSight(eye, far), false, 'reset closes it again');
  assert.equal(sheet.split, false);
});

test('a grenade blast shatters the panes in reach and spares those behind a wall', async t => {
  const w = await world();
  t.after(() => w.physics.world.free());
  const n = w.glass.explosion(new THREE.Vector3(0, 1, 3.5));
  const window = w.glass.panes.find(p => Math.abs(p.c.z - 5) < 0.1 && Math.abs(p.c.x) < 0.1);
  assert.ok(window.broken && n >= 1);
  const behind = w.glass.explosion(new THREE.Vector3(0, 1, 13));
  assert.equal(behind, 0, 'the wall shields the curtain wall');
});

test('glass set inside a solid breaks, then leaves a hole rays pass; twins break together', async t => {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const glass = new THREE.MeshPhysicalMaterial({ name: 'carGlass', transparent: true, opacity: 0.3 });
  const dup = new THREE.MeshPhysicalMaterial({ name: 'glass', transparent: true, opacity: 0.3 });
  const surfaceOf = new Map([[glass, 'glass'], [dup, 'glass']]);
  // Two side windows of a car, both inside its body box (x -1..1).
  const car = new THREE.Mesh(mergeGeometries([
    new THREE.PlaneGeometry(1, 0.5).rotateY(Math.PI / 2).translate(0.85, 1.2, 0),
    new THREE.PlaneGeometry(1, 0.5).rotateY(Math.PI / 2).translate(-0.85, 1.2, 0),
  ]), glass);
  car.name = 'lvl_carGlass@E~';
  // One window drawn twice by two materials at z = 6.
  const a = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 1.5, 6), glass); a.name = 'lvl_a';
  const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 1.5, 6.01), dup); b.name = 'lvl_b';
  // A notice case mounted on that window.
  const c = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.4).translate(0.2, 1.5, 6.15), dup); c.name = 'lvl_c';
  // A shop window set inside a 0.36 m façade collider at z = 10.
  const shop = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.6).translate(0, 1.5, 10), glass); shop.name = 'lvl_shop';
  // A hall window drawn on the face of its wall box, and a notice case on that wall.
  const face = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.6).translate(3, 1.5, 9.8), glass); face.name = 'lvl_face';
  const cover = new THREE.MeshPhysicalMaterial({ name: 'noticeCover', transparent: true, opacity: 0.3 });
  surfaceOf.set(cover, 'glass');
  const notice = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1).translate(-3, 1.5, 9.8), cover); notice.name = 'lvl_notice';
  // The shop's drawn back wall, 3.5 m in, with no collider (a room the coarse façade box stands for).
  const back = new THREE.Mesh(new THREE.PlaneGeometry(4, 3).rotateY(Math.PI).translate(0, 1.5, 13.5), new THREE.MeshStandardMaterial({ name: 'plaster' }));
  back.name = 'lvl_plaster';
  group.add(car, a, b, c, shop, face, notice, back);
  physics.addStaticBox(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0.9, 2), null, { surface: 'metal' });
  physics.addStaticBox(new THREE.Vector3(0, 2, 10), new THREE.Vector3(6, 2, 0.18), null, { surface: 'concrete' });
  const game = { physics, mode: {}, player: { alive: false, head: new THREE.Vector3(0, 100, 0) }, actors: [], bots: [], matchStats: { hits: 0 },
    level: { group, mats: { surfaceOf } }, onBulletImpact() {} };
  const gb = game.glass = new GlassBreak(game, { scene });
  physics.step(1 / 60);
  const near = gb.panes.find(p => p.c.x > 0.5), far = gb.panes.find(p => p.c.x < -0.5);
  assert.ok(near?.hosts?.size && far?.hosts?.size, 'car windows know their body');
  for (let i = 0; i < 12 && !near.broken; i++) shoot(game, new THREE.Vector3(5, 1.2, 0.1), new THREE.Vector3(-1, 0, 0));
  assert.ok(near.broken, 'the near window shatters');
  assert.ok(!far.broken && far.hp === far.maxHp, 'the body stops the round before the far window');
  // The broken window is a hole for rays: the next round crosses the cabin
  // and meets the far side of the body, which still blocks.
  const V = (x, y, z) => new THREE.Vector3(x, y, z), W = V(-1, 0, 0);
  const into = physics.raycast(V(5, 1.2, 0.1), W, 20, 1, undefined, true);
  assert.ok(into && Math.abs(into.point.x + 1) < 0.01 && into.normal.x > 0.9, `stops on the far side from inside (${into?.point.x})`);
  assert.ok(!physics.lineOfSight(V(5, 1.2, 0.1), V(-5, 1.2, 0.1)));
  for (let i = 0; i < 12 && !far.broken; i++) shoot(game, V(5, 1.2, 0.1), W);
  assert.ok(far.broken, 'rounds through the near window break the far one');
  assert.ok(physics.lineOfSight(V(5, 1.2, 0.1), V(-5, 1.2, 0.1)), 'sight through both windows');
  assert.ok(!physics.lineOfSight(V(5, 0.5, 0.1), V(-5, 0.5, 0.1)), 'the doors below still block');
  // Shop front: whole, then holed through the façade box.
  const front = gb.panes.find(p => Math.abs(p.c.z - 10) < 0.01);
  assert.ok(front?.hosts?.size, 'shop window knows its façade');
  const out = V(0, 1.5, 8), inside = V(0, 1.5, 12), S = V(0, 0, 1);
  assert.ok(!physics.lineOfSight(out, inside));
  for (let i = 0; i < 12 && !front.broken; i++) shoot(game, out, S);
  assert.ok(front.broken);
  assert.ok(physics.lineOfSight(out, inside), 'sight through the broken shop window');
  assert.equal(physics.raycast(out, S, 4, 1, undefined, true), null, 'a round crosses the façade');
  const deep = physics.raycast(out, S, 20, 1, undefined, true);
  assert.ok(deep?.data.backstop && Math.abs(deep.point.z - 13.5) < 0.1, `and stops on the drawn back wall (${deep?.point.z})`);
  assert.ok(!physics.lineOfSight(out, V(0, 1.5, 16)), 'nothing is seen through the back wall');
  assert.ok(!physics.lineOfSight(V(2, 1.5, 8), V(2, 1.5, 12)), 'the wall beside it still blocks');
  const onFace = gb.panes.find(p => Math.abs(p.c.z - 9.8) < 0.01 && p.c.x > 2), card = gb.panes.find(p => Math.abs(p.c.z - 9.8) < 0.01 && p.c.x < -2);
  assert.ok(onFace?.hosts?.size && card && !card.hosts, 'a window on the wall face cuts it; a notice cover does not');
  gb.shatter(onFace); gb.shatter(card);
  assert.ok(physics.lineOfSight(V(3, 1.5, 8), V(3, 1.5, 12)), 'sight through the window on the wall face');
  assert.ok(!physics.lineOfSight(V(-3, 1.5, 8), V(-3, 1.5, 12)), 'the wall behind a broken notice cover stays');
  const slant = V(4, 0, 1).normalize(); // in through the hole, out through solid wall
  assert.ok(physics.raycast(V(0, 1.5, 9.8), slant, 3, 1), 'a slanting ray that leaves the hole through the wall stops');
  const twins = gb.panes.filter(p => Math.abs(p.c.z - 6) < 0.1);
  assert.equal(twins.length, 2);
  gb.shatter(twins[0]);
  assert.ok(twins[1].broken, 'the duplicate goes with it');
  const rider = gb.panes.find(p => Math.abs(p.c.z - 6.15) < 0.01);
  assert.ok(rider?.ridesOn && rider.broken, 'the case on it falls too');
  gb.reset();
  assert.ok(gb.panes.every(p => !p.broken));
  assert.ok(!physics.lineOfSight(out, inside) && !physics.lineOfSight(V(5, 1.2, 0.1), V(-5, 1.2, 0.1)), 'reset closes the holes');
});
