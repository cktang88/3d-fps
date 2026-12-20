import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { moduleWorker } from '../perf/module_worker.mjs';
import { Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { GlassBreak, glassTypeOf, markGlass } from '../../src/world/GlassBreak.js';
import { brokenProfile, chippedWindow, edgeGlass } from '../../src/world/GlazingEdge.js';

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

async function world(budget) {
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
  const glass = budget ? await GlassBreak.create(game, { scene: r.scene }, budget)
    : new GlassBreak(game, { scene: r.scene });
  game.glass = glass;
  physics.step(1 / 60);
  return { physics, game, glass, impacts, ...r };
}

test('yielding between pane groups and solids keeps the same glass registry', async () => {
  let pauses = 0;
  const sync = await world();
  const sliced = await world({ spent: true, async pause() { pauses++; } });
  const describe = g => ({
    panes: g.panes.map(p => [p.id, p.type, p.c.toArray(), p.area, p.colliders.length,
      p.openings?.map(o => [o.handle, o.region.lo, o.region.hi]), p.riders?.map(q => q.id)]),
    queue: g._depthQueue.map(p => p.id), skipped: g.skipped, unlinked: g.unlinked,
  });
  try {
    assert.ok(pauses > 5);
    assert.deepEqual(describe(sliced.glass), describe(sync.glass));
  } finally {
    sync.physics.world.free();
    sliced.physics.world.free();
  }
});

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
  assert(Math.abs(window.n.z)>1-1e-10 && Math.abs(window.hn-.006)<1e-6,'12 mm sheet parallel to frame');
  assert.ok(Math.abs(window.hu - 0.6) < 0.01 && Math.abs(window.hv - 0.8) < 0.01, `window extents ${window.hu} ${window.hv}`);
  assert.equal(window.refs[0].verts.length, 24, 'all six box faces belong to the window');
  assert.equal(w.glass.sheets.length, 1);
  assert.equal(w.glass.sheets[0].cells.length, 3);
  assert.equal(cov.panes, 5);
  // The curtain wall's collider was cut, one piece per cell.
  const cells = w.glass.sheets[0].cells;
  for (const c of cells) assert.equal(c.colliders.length, 1);
});

test('corners join without crossing the opening and a close hit shortens the cut', () => {
  for (const [hu,hv] of [[.21,1.2],[2,.4],[.55,.6]]) {
    const profiles = [];
    for (const hit of [null, {x:-hu, y:-hv}]) {
      let seed=555;
      const runs=[];
      brokenProfile(hu,hv,1,()=>((seed=seed*16807%2147483647)/2147483647),
        (...strip)=>runs.push(strip),hit);
      assert.ok(runs.length>12 && runs.length<=116);
      let connected=0;
      for(let i=0;i<runs.length;i++) {
        const [x,y,X,Y,a,b,side]=runs[i];
        const [x1,y1,,,k]=runs[(i+1)%runs.length];
        assert.ok(x*Y-X*y>0 && a>=0 && b>=0 && a<=.42 && b<=.42);
        if (side%2) assert.ok(Math.abs(x)===hu && x===X);
        else assert.ok(Math.abs(y)===hv && y===Y);
        if (b>0) {
          assert.ok(Math.abs(X-x1)<1e-9 && Math.abs(Y-y1)<1e-9 && k===b);
          if (a>0) connected++;
        }
      }
      assert.ok(connected>runs.length*.5);
      profiles.push(runs);
    }
    const [intact,hit]=profiles;
    assert.equal(intact.length,hit.length);
    assert.ok(intact.some((r,i)=>hit[i][4]<r[4]));
    assert.ok(intact.every((r,i)=>hit[i][4]<=r[4]));
  }
});

test('static glass has a 4 mm edge and cannot be registered as a newly breakable pane',()=>{
  let seed=321;
  const g=chippedWindow({x:0,z:0},new THREE.Vector3(1,0,0),new THREE.Vector3(0,0,1),
    1.2,1.35,1.5,true,()=>((seed=seed*16807%2147483647)/2147483647));
  g.computeBoundingBox();
  assert.ok(Math.abs(g.boundingBox.max.z-.002)<1e-8 && Math.abs(g.boundingBox.min.z+.002)<1e-8);
  assert.equal(g.attributes.normal.count,g.attributes.position.count);
  for (let i=0;i<g.attributes.position.count;i++) {
    const p=new THREE.Vector3().fromBufferAttribute(g.attributes.position,i);
    assert.ok(Math.abs(p.x)>.50 || Math.abs(p.y-1.5)>.58,'vaultable centre stays clear');
  }
  const m=edgeGlass(false);
  assert.equal(glassTypeOf(m,new Map([[m,'glass']])),null);
});

test('breaking the next cell releases the glass it used to support without touching the frame',async t=>{
  const {glass,physics}=await world();
  t.after(()=>physics.world.free());
  const [a,b,c]=glass.sheets[0].cells;
  glass.shatter(b);
  const lip=other=>b.teeth.filter(([p,,o])=>p===glass.teeth && o===other).map(([,i])=>i);
  const left=lip(a),right=lip(c);
  assert.ok(left.length && right.length);
  const mesh=glass.teeth.mesh;
  assert.ok(mesh.geometry.attributes.inset.version>0);
  glass.shatter(a);
  for (const i of left) {
    assert.equal(glass.teethOwner[i],-1);
    assert.ok(mesh.instanceMatrix.array.slice(i*16,i*16+12).every(x=>!x));
  }
  for (const i of right) assert.equal(glass.teethOwner[i],b.id);
  assert.ok(!a.teeth.some(([p,,o])=>p===glass.teeth && o===b));
  glass.shatter(c);
  for (const i of right) assert.equal(glass.teethOwner[i],-1);
  assert.ok(glass.teethOwner.includes(b.id));
  glass.reset();
  assert.equal(mesh.count,0);
  assert.ok(glass.teethOwner.every(i=>i===-1));
});

test('a broken Saffron shop light stops at the furnished room inside the deep building', async t => {
  // West fruit shop, lower-right light. The far face of the coarse
  // building box is 8.14 m beyond the actual wall behind the shelves.
  const ph=await Physics.create();
  t.after(()=>ph.world.free());
  const V=(...p)=>new THREE.Vector3(...p);
  const origin=V(-17.72,1.358,-5.888), dir=V(0,0,-1);
  const col=ph.addStaticBox(V(-17.72,5,-12),V(5,5,5.5),null,{surface:'stone'});
  ph.step(1/60);
  const straight=d=>ph.raycast(origin,dir,d,1,undefined,true);
  const through=d=>ph.lineOfSight(origin,origin.clone().addScaledVector(dir,d));
  assert.ok(Math.abs(straight(18).distance-.612)<.001);
  const region={c:V(-17.72,1.358,-6.508),n:V(0,0,1),u:V(1,0,0),v:V(0,1,0),
    hu:.27,hv:.28,lo:-.06,hi:.038,stopNeg:2.852,stopPos:5.528};
  ph.addOpening(col.handle,region);
  assert.equal(straight(3.4),null);
  const back=straight(18);
  assert.ok(Math.abs(back.point.z+9.36)<.0001 && back.data.backstop);
  assert.equal(back.normal.z,1);
  assert.equal(through(3.4),true);
  assert.equal(through(3.6),false);
  const oblique=ph.raycast(origin,V(.27,.1,-1).normalize(),8);
  assert.ok(Math.abs(oblique.point.z+9.36)<.0001);
  const jamb=ph.raycast(origin,V(.6,0,-1).normalize(),8);
  assert.ok(Math.abs(jamb.point.z+6.5)<.001 && !jamb.data.backstop);
  // Widen the opening and clip a side wall before the furnished back.
  region.hu=2;
  const side=ph.raycast(origin,V(2.2,0,-1).normalize(),8);
  assert.ok(Math.abs(side.point.x+12.72)<.001 && !side.data.backstop);
  assert.ok(Math.abs(side.point.z+5.888+5/2.2)<.001);
  region.hu=.27;
  // With no inner wall the box's intact opposite face still blocks.
  region.stopNeg=Infinity;
  assert.ok(Math.abs(straight(18).point.z+17.5)<.001);
  region.stopNeg=2.852;
  region.n.negate();
  [region.lo,region.hi]=[-region.hi,-region.lo];
  [region.stopNeg,region.stopPos]=[region.stopPos,region.stopNeg];
  assert.ok(Math.abs(straight(18).point.z+9.36)<.0001);
  ph.clearOpenings();
  assert.ok(Math.abs(straight(18).point.z+6.5)<.001);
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

const glassWorker = () => moduleWorker(new URL('../../src/world/GlassDepthWorker.js', import.meta.url));

test('a blast across several cells never traces the room on the gameplay tick', async t => {
  for (const worker of [true,false]) {
    const {glass,physics} = await world();
    t.after(() => physics.world.free());
    const pending = [...glass._depthQueue];
    const factory = worker ? glassWorker : () => { throw Error('worker blocked'); };
    const info = await glass.prepareDepths(factory);
    assert.equal(info.worker,worker);
    assert(pending.length > 1);
    assert(pending.every(p => p.stops.every(d => d === Infinity)));
    assert.equal(glass._depthQueue.length,0);
    assert.equal(glass.solids.length,0, 'release original room triangles after the survey');
    glass._depths = () => assert.fail('synchronous room query');
    for (let i=0; i<2; i++) {
      assert(glass.explosion(new THREE.Vector3(4,1.6,6.5)) > 1);
      glass.reset();
      physics.step(1/60);
    }
    await glass.prepareDepths(() => assert.fail('second survey'));
  }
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
  // Multiple blocks and a local transform exercise the worker's tile test.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(4, 3, 24, 12).rotateY(Math.PI), new THREE.MeshStandardMaterial({ name: 'plaster' }));
  back.position.set(0,1.5,13.5);
  back.name = 'lvl_plaster';
  group.add(car, a, b, c, shop, face, notice, back);
  physics.addStaticBox(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0.9, 2), null, { surface: 'metal' });
  physics.addStaticBox(new THREE.Vector3(0, 2, 10), new THREE.Vector3(6, 2, 0.18), null, { surface: 'concrete' });
  const game = { physics, mode: {}, player: { alive: false, head: new THREE.Vector3(0, 100, 0) }, actors: [], bots: [], matchStats: { hits: 0 },
    level: { group, mats: { surfaceOf } }, onBulletImpact() {} };
  const gb = game.glass = new GlassBreak(game, { scene });
  physics.step(1 / 60);
  const pending = [...gb._depthQueue], expected = pending.map(p => gb._depths(p));
  assert.equal((await gb.prepareDepths(glassWorker)).worker,true);
  assert.deepEqual(pending.map(p => p.stops),expected);
  assert(back.geometry.index.array.byteLength > 0, 'live indices stay attached');
  gb._depths = () => assert.fail('synchronous room query');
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

// A façade with windows of every kind, a car and a booth with glass in their
// bodies, and a player to climb with.
async function climbRig() {
  const physics = await Physics.create();
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const glass = new THREE.MeshPhysicalMaterial({ name: 'glass', transparent: true, opacity: 0.3 });
  const carGlass = new THREE.MeshPhysicalMaterial({ name: 'carGlass', transparent: true, opacity: 0.3 });
  const surfaceOf = new Map([[glass, 'glass'], [carGlass, 'glass']]);
  const pane = (name, w, h, x, y, z, mat = glass, rotY = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(rotY).translate(x, y, z), mat);
    m.name = 'lvl_' + name;
    group.add(m);
  };
  // In a 0.3 m façade box at z = 5, 4 m tall.
  pane('shop', 1.4, 1.6, 0, 1.6, 5); // sill 0.8 m: vaulted
  pane('narrow', 0.6, 1.6, 2.5, 1.6, 5);
  pane('high', 1.4, 1.6, -2.5, 3.2, 5); // sill 2.4 m
  pane('short', 1.2, 0.9, 4.5, 1.4, 5);
  pane('door', 1.2, 2.2, -4.6, 1.15, 5); // down to the floor: walked through
  // A car door and a booth: glass set in deep bodies.
  pane('car', 1.2, 0.5, 0.95, 1.3, -6, carGlass, Math.PI / 2);
  pane('booth', 1.2, 1.4, 7.05, 1.3, -6, glass, Math.PI / 2);
  // A counter screen with no collider: it never stopped anyone.
  pane('screen', 1.2, 1.6, 12, 1.6, 0);
  // An upper-storey window in a building wall at z = -12: its upper floor
  // (top at 3 m) is inside, on the -z side; outside is a drop to the street.
  pane('upper', 1.4, 1.6, 0, 4.6, -12);
  // A ground-floor window of that building with a bench below it outside.
  pane('bench', 1.2, 1.4, 3.5, 1.6, -12);
  physics.addStaticBox(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(30, 0.1, 30), null, { surface: 'concrete' });
  const facade = physics.addStaticBox(new THREE.Vector3(0, 2, 5), new THREE.Vector3(6, 2, 0.15), null, { surface: 'concrete' });
  physics.addStaticBox(new THREE.Vector3(0, 1, -6), new THREE.Vector3(1, 0.9, 2), null, { surface: 'metal' });
  physics.addStaticBox(new THREE.Vector3(8, 1.2, -6), new THREE.Vector3(1, 1.2, 1), null, { surface: 'metal' });
  const building = physics.addStaticBox(new THREE.Vector3(0, 3, -12), new THREE.Vector3(6, 3, 0.15), null, { surface: 'concrete' });
  physics.addStaticBox(new THREE.Vector3(0, 2.9, -15), new THREE.Vector3(6, 0.1, 2.85), null, { surface: 'concrete' });
  physics.addStaticBox(new THREE.Vector3(3.5, 0.4, -11.57), new THREE.Vector3(0.8, 0.4, 0.28), null, { surface: 'wood' });
  const game = {
    physics, settings: {}, mode: {}, player: { alive: false, head: new THREE.Vector3(0, 100, 0) }, actors: [], bots: [], matchStats: { hits: 0 },
    level: { group, windows: [], mats: { surfaceOf } }, onBulletImpact() {},
  };
  const gb = game.glass = new GlassBreak(game, { scene });
  physics.step(1 / 60);
  const { Player } = await import('../../src/game/Player.js');
  const player = new Player(game);
  const at = (x, z, name) => gb.panes.find(p => Math.abs(p.c.x - x) < 0.1 && Math.abs(p.c.z - z) < 0.1) ?? assert.fail(name);
  return { physics, game, gb, player, facade, building, at };
}

// Approach the glass from `from` along `dir`, press jump near it, and run on.
function vault(physics, player, from, dir, frames = 140) {
  player.spawn(from, Math.atan2(-dir.x, -dir.z));
  let mantled = null;
  for (let i = 0; i < frames; i++) {
    player.update(1 / 60, { moveX: 0, moveY: i < 10 ? 0 : 1, jumpPressed: i === 24, jumpHeld: i >= 24 && i < 32 });
    physics.step(1 / 60);
    if (player.mantle && !mantled) mantled = { ...player.mantle };
  }
  return mantled;
}

test('a broken window a body fits through is cut from its wall and vaulted; others stay closed', async t => {
  const { physics, game, gb, player, facade, at } = await climbRig();
  t.after(() => physics.world.free());
  const shop = at(0, 5, 'shop');
  const why = p => gb.climbable(p).why ?? 'open';
  assert.equal(why(shop), 'open');
  assert.equal(why(at(2.5, 5, 'narrow')), 'narrow');
  assert.equal(why(at(-2.5, 5, 'high')), 'high');
  assert.equal(why(at(4.5, 5, 'short')), 'short');
  assert.equal(why(at(0.95, -6, 'car')), 'vehicle');
  assert.equal(why(at(7.05, -6, 'booth')), 'deep', 'glass set in a deep body stays shut');
  assert.equal(why(at(12, 0, 'screen')), 'no collider');
  // Whole: the façade stops a body at the window.
  const before = physics.nColliders, h0 = facade.halfExtents(), t0 = facade.translation();
  const shut = vault(physics, player, new THREE.Vector3(0, 0.02, 3.4), new THREE.Vector3(0, 0, 1));
  assert.ok(!shut?.window && player.position.z < 5 - 0.15 - 0.3, `the whole window stops the body (z ${player.position.z.toFixed(2)})`);
  gb.shatter(shop);
  assert.ok(shop.climb?.sides?.length === 2, 'reached from both sides');
  assert.ok(!facade.isEnabled(), 'the façade box gives way to its pieces');
  const cut = gb._cuts.get(facade.handle);
  assert.equal(cut.pieces.length, 4, 'left, right, below and above the opening');
  const vol = c => { const h = c.halfExtents(); return 8 * h.x * h.y * h.z; };
  const hole = 1.4 * 1.6 * 0.3;
  assert.ok(Math.abs(cut.pieces.reduce((s, c) => s + vol(c), 0) - (vol(facade) - hole)) < 1e-3, 'the pieces fill the box but the hole');
  const sill = cut.pieces.find(c => c.translation().y < 1 && Math.abs(c.translation().x) < 0.1);
  assert.ok(sill && Math.abs(sill.translation().y + sill.halfExtents().y - 0.8) < 1e-3, 'the sill stays at 0.8 m');
  assert.equal(gb.climbs.length, 1);
  physics.step(1 / 60);
  // Off-centre approach: lined up on the way to the sill, over it and through.
  const m = vault(physics, player, new THREE.Vector3(0.45, 0.02, 3.4), new THREE.Vector3(0, 0, 1));
  assert.ok(m?.window && m.type === 'vault', 'jump at the broken window vaults it');
  assert.ok(player.position.z > 6 && player.position.y < 0.1, `through and down on the far side (${player.position.z.toFixed(2)}, ${player.position.y.toFixed(2)})`);
  // And back the other way.
  const back = vault(physics, player, new THREE.Vector3(-0.2, 0.02, 6.6), new THREE.Vector3(0, 0, -1));
  assert.ok(back?.window && player.position.z < 4, 'and back out');
  // Rounds still break glass set in the pieces, and see through its hole.
  const narrow = at(2.5, 5, 'narrow');
  for (let i = 0; i < 12 && !narrow.broken; i++) shoot(game, new THREE.Vector3(2.5, 1.6, 3), new THREE.Vector3(0, 0, 1));
  assert.ok(narrow.broken, 'a window in a piece of the cut box still breaks');
  physics.step(1 / 60);
  assert.ok(physics.lineOfSight(new THREE.Vector3(2.5, 1.6, 3), new THREE.Vector3(2.5, 1.6, 7)), 'and its hole lets sight through');
  assert.equal(narrow.climb.why, 'narrow');
  assert.equal(gb._cuts.get(facade.handle).pieces.length, 4, 'a pane too small to climb leaves the cut alone');
  const door = at(-4.6, 5, 'door');
  gb.shatter(door);
  assert.ok(door.climb.sides && gb.climbs.length === 1, 'a pane down to the floor opens as a doorway, with no vault');
  assert.equal(gb._cuts.get(facade.handle).pieces.length, 7, 'two holes: five columns, two of them split');
  physics.step(1 / 60);
  player.spawn(new THREE.Vector3(-4.6, 0.02, 3.8), Math.PI);
  for (let i = 0; i < 90; i++) { player.update(1 / 60, { moveX: 0, moveY: 1 }); physics.step(1 / 60); }
  assert.ok(player.position.z > 5.6, `walked through the broken door light (${player.position.z.toFixed(2)})`);
  // A new round: the façade exactly as it was.
  gb.reset();
  physics.step(1 / 60);
  assert.ok(facade.isEnabled() && !gb._cuts.size && !gb.climbs.length && !gb._pieceHost.size);
  assert.equal(physics.nColliders, before, 'every piece removed');
  const h1 = facade.halfExtents(), t1 = facade.translation();
  assert.deepEqual([h1.x, h1.y, h1.z, t1.x, t1.y, t1.z], [h0.x, h0.y, h0.z, t0.x, t0.y, t0.z]);
  assert.ok(![...physics.colliderData.values()].some(d => d.cutFrom !== undefined), 'no piece left tagged');
  const again = vault(physics, player, new THREE.Vector3(0, 0.02, 3.4), new THREE.Vector3(0, 0, 1));
  assert.ok(!again?.window && player.position.z < 5 - 0.15 - 0.3, 'the window is shut again');
});

test('an upper-storey window is climbed from its floor only; a car window stays shut', async t => {
  const { physics, gb, player, building, at } = await climbRig();
  t.after(() => physics.world.free());
  const upper = at(0, -12, 'upper');
  gb.shatter(upper);
  const c = upper.climb;
  assert.equal(c.sides?.length, 1, 'only the upper floor reaches the sill');
  assert.ok(Math.abs(c.sides[0].floor - 3) < 0.01 && Math.abs(c.sides[0].sill - 0.8) < 0.01);
  assert.ok(!building.isEnabled() && gb.climbs.length === 1 && gb.climbs[0].only);
  physics.step(1 / 60);
  // From inside: out over the sill, and a drop to the street.
  const m = vault(physics, player, new THREE.Vector3(0.1, 3.02, -13.6), new THREE.Vector3(0, 0, 1), 200);
  assert.ok(m?.window, 'vaulted out of the upper window');
  assert.ok(player.position.z > -11.5 && player.position.y < 0.1, `and dropped to the street (${player.position.z.toFixed(2)}, ${player.position.y.toFixed(2)})`);
  // The car: broken glass, its body still a solid box to bodies.
  const car = at(0.95, -6, 'car');
  gb.shatter(car);
  assert.equal(car.climb.why, 'vehicle');
  physics.step(1 / 60);
  const into = vault(physics, player, new THREE.Vector3(2.2, 0.02, -6), new THREE.Vector3(-1, 0, 0));
  assert.ok(!into?.window, 'no vault through a car window (a mantle onto the roof is fine)');
  player.spawn(new THREE.Vector3(2.2, 0.02, -6), Math.PI / 2);
  for (let i = 0; i < 90; i++) { player.update(1 / 60, { moveX: 0, moveY: 1 }); physics.step(1 / 60); }
  assert.ok(player.position.x > 1 + 0.3, `the car body stops the body (x ${player.position.x.toFixed(2)})`);
  assert.equal(gb._cuts.size, 1, 'only the building wall was cut');
  // Over the bench under the ground-floor window: up onto it, then through.
  const bench = at(3.5, -12, 'bench');
  gb.shatter(bench);
  assert.equal(bench.climb.sides?.length, 3, 'from the bench, the street in front of it, and the room');
  physics.step(1 / 60);
  const over = vault(physics, player, new THREE.Vector3(3.6, 0.02, -10.5), new THREE.Vector3(0, 0, -1));
  assert.ok(over?.window && over.lift, `a rise onto the bench first (${JSON.stringify(over && { w: over.window, lift: over.lift, start: over.start, peak: over.peak })} z ${player.position.z})`);
  assert.ok(player.position.z < -12.6, `and in through the window (${player.position.z.toFixed(2)})`);
});

test('a shop front with only a drawn room behind it stays shut to bodies', async t => {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const scene = new THREE.Scene(), group = new THREE.Group();
  scene.add(group);
  const glass = new THREE.MeshPhysicalMaterial({ name: 'glass', transparent: true, opacity: 0.3 });
  const shop = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.6).translate(0, 1.6, 5), glass); shop.name = 'lvl_shop';
  const back = new THREE.Mesh(new THREE.PlaneGeometry(4, 3).rotateY(Math.PI).translate(0, 1.5, 8.5), new THREE.MeshStandardMaterial({ name: 'plaster' }));
  back.name = 'lvl_plaster';
  group.add(shop, back);
  physics.addStaticBox(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(30, 0.1, 30), null, { surface: 'concrete' });
  const facade = physics.addStaticBox(new THREE.Vector3(0, 2, 5), new THREE.Vector3(6, 2, 0.15), null, { surface: 'concrete' });
  const game = { physics, settings: {}, mode: {}, player: { alive: false, head: new THREE.Vector3(0, 100, 0) }, actors: [], bots: [], matchStats: { hits: 0 },
    level: { group, windows: [], mats: { surfaceOf: new Map([[glass, 'glass']]) } }, onBulletImpact() {} };
  const gb = new GlassBreak(game, { scene });
  physics.step(1 / 60);
  const p = gb.panes[0];
  gb.shatter(p);
  assert.equal(p.climb.why, 'room', 'the room behind is drawn, with no walls to stop a body');
  assert.ok(facade.isEnabled() && !gb.climbs.length);
  // Close the room with a collider and it opens.
  gb.reset();
  physics.addStaticBox(new THREE.Vector3(0, 1.5, 8.6), new THREE.Vector3(3, 1.5, 0.1), null, { surface: 'concrete' });
  physics.step(1 / 60);
  gb.shatter(p);
  assert.ok(p.climb.sides, `a room with walls is climbed into (${p.climb.why})`);
});

test('crack uploads follow live slots across holes, wraparound and a new round', async t => {
  const { glass, physics } = await world();
  t.after(() => physics.world.free());
  const { mesh, max } = glass.cracks;
  const [a, b] = glass.panes.filter(p => !p.sheet);
  const crack = p => glass._crack(p, p.c, p.n);
  const colorVersion = mesh.instanceColor.version;
  function check(count) {
    assert.equal(mesh.count, count);
    assert.equal(mesh.instanceColor.version, colorVersion);
    if (!count) return;
    assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 16 * count }]);
    assert.deepEqual(glass.crackFrames.updateRanges, [{ start: 0, count }]);
  }
  check(0);
  crack(a);
  check(2);
  crack(b);
  check(4);
  glass.shatter(a);
  check(4);
  assert.deepEqual([...mesh.instanceMatrix.array.slice(0, 3)], [0, 0, 0]);
  glass.shatter(b);
  check(0);
  glass.update(0);
  assert.equal(mesh.visible, false);
  glass.reset();
  for (let i = 0; i < max / 2; i++) crack(a);
  crack(b);
  check(max);
  assert.deepEqual(b.decals, [0, 1]);
  glass.shatter(a);
  check(2);
  glass.reset();
  check(0);
  crack(a);
  check(2);
});

test('falling glass starts parallel to the sheet and clears the floor on either side of a step', async t => {
  const { glass, physics } = await world();
  t.after(() => physics.world.free());
  const V=(...v)=>new THREE.Vector3(...v);
  const pane=glass.panes.find(p=>Math.abs(p.c.x)<.01 && Math.abs(p.c.z-5)<.01);
  // Put a 400 mm landing behind just one side of the sheet.
  const side=pane.n.clone();
  physics.addStaticBox(V(0,.2,5+Math.sign(side.z)*.75),V(1,.2,.66),null,{surface:'wood'});
  physics.step(1/60);
  for (const sign of [1,-1]) {
    const dir=side.clone().multiplyScalar(sign);
    glass._debris(pane,null,dir,360);
    const {shards}=glass;
    assert(shards.items.length>20);
    for (const a of shards.items) {
      assert(a.v.dot(dir)>0);
      assert(Math.abs(a.floor-(sign>0 ? .4004 : .0004))<.00005);
      assert(a.s.y<=.156 && a.s.z===.004);
      assert(V(0,0,1).applyQuaternion(a.q).dot(side)>.99999);
    }
    for(let i=0;i<180;i++) {
      shards.update(1/60);
      for(const {q,s,p,split,floor} of shards.items) {
        for(const [x,y] of [[split.x,-.5],[.5,split.y],[split.z,.5],[-.5,split.w]]) {
          for (const z of [-.5,.5])
            assert(V(x,y,z).multiply(s).applyQuaternion(q).add(p).y >= floor-1e-6);
        }
      }
    }
    for (const a of shards.items) {
      assert(a.rest);
      assert(Math.abs(a.p.y-a.floor-.002)<1e-6);
    }
    shards.clear();
  }
});

test('resting glass retains pending writes and refreshes on slot changes and fade', async t => {
  const { glass, physics } = await world();
  t.after(() => physics.world.free());
  for (const pool of [glass.shards, glass.cubes]) {
    const { instanceMatrix: matrix, instanceColor: color } = pool.mesh;
    const split=pool.mesh.geometry.attributes.split;
    const zero = new THREE.Vector3();
    const spawn = (x, life) => pool.spawn(new THREE.Vector3(x, 0, 0), zero, zero,
      1, 1, 1, 0, new THREE.Color(x, 0, 0), life);
    spawn(1, 2);
    spawn(2, 5);
    pool.update(0.01);
    assert.ok(pool.items.every(p => p.rest));
    const first = [matrix.version, color.version];
    for (let i = 0; i < 30; i++) pool.update(1 / 60);
    assert.deepEqual([matrix.version, color.version], first);
    assert.deepEqual(matrix.updateRanges, [{ start: 0, count: 32 }]);
    assert.deepEqual(split.updateRanges,[{start:0,count:8}]);
    const kept=split.array.slice(4,8);
    pool.update(0.5);
    assert.equal(matrix.version, first[0] + 1, 'fade resumes matrix updates');
    assert.equal(color.version, first[1]);
    pool.update(1);
    assert.equal(pool.mesh.count, 1);
    assert.equal(matrix.array[12], 2);
    assert.equal(color.array[0], 2);
    assert.deepEqual(split.array.slice(0,4),kept);
    assert.equal(color.version, first[1] + 1);
    assert.deepEqual(matrix.updateRanges, [{ start: 0, count: 16 }]);
    pool.clear();
    spawn(3, 3);
    pool.update(0.01);
    assert.equal(matrix.array[12], 3);
    assert.equal(color.array[0], 3);
  }
});
