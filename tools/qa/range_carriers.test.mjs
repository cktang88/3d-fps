import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Scene, Vector3 } from 'three';
import { Physics, G, groups } from '../../src/core/Physics.js';
import { PracticeGallery } from '../../src/game/PracticeGallery.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { PracticeSession } from '../../src/game/PracticeSession.js';
import { impactPlan } from '../../src/render/ImpactLook.js';

test('range cards and shoes move clear of the old lane between physics steps', async t => {
  const context = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const ph = await Physics.create();
  const gallery = new PracticeGallery(new Scene(), ph);
  t.after(() => { gallery.dispose(); ph.world.free(); delete globalThis.document; });
  const ray = new Raycaster(), forward = new Vector3(0,0,-1), across = new Vector3(1,0,0);
  const near = (a,b) => assert(Math.abs(a-b)<1e-5, a+' should be '+b);
  const movers = gallery.targets.filter(d => d.moving);
  gallery.setActive(true);
  gallery.setActive(true);
  assert.equal(ph.translatingWorld.size, 4);
  ph.step(1/60);
  const steps = ph.stepsTotal;
  for (const c of ph.translatingWorld) assert.equal(impactPlan(ph.dataOf(c).surface).decal,null);
  for (let i = 0; i < 72; i++) {
    gallery.update(.1);
    for (const d of movers) {
      const {x,y,z} = d.center;
      const origin = new Vector3(x,y,z+1);
      const back = ph.raycast(origin,forward,1.1);
      assert(back && ph.translatingWorld.has(back.collider));
      near(back.distance,1.002);
      near(back.normal.z,1);
      assert.equal(gallery.intersect(origin,forward,back.distance).id,d.id);
      // The edges of the actual paper are solid, outside the printed ring.
      origin.x += d.radius + .01;
      assert.equal(gallery.intersect(origin,forward,1.1),null);
      assert.equal(ph.raycast(origin,forward,1.1)?.collider,back.collider);
      // The overlapping part of the carriage stops above the fixed rail.
      origin.set(x,y-d.radius-.064,z+1);
      const shoe = ph.raycast(origin,forward,1.1);
      assert(shoe && shoe.collider!==back.collider && ph.translatingWorld.has(shoe.collider));
      ray.set(origin,forward);
      near(ray.intersectObject(gallery.root)[0].distance,shoe.distance);
      if (Math.abs(x-d.home) > .45) {
        origin.set(d.home,y,z+1);
        assert.equal(ph.raycast(origin,forward,1.1),null,'old plate blocked an empty sightline');
        assert.equal(gallery.intersect(origin,forward,1.1),null);
        ray.set(origin,forward);
        assert(!ray.intersectObject(gallery.root).some(h => h.distance < 1.1));
      }
    }
  }
  assert.equal(ph.stepsTotal, steps);
  const { position } = gallery;
  assert.equal(position.updateRanges.length, movers.length);
  const total = position.updateRanges.reduce((sum,r) => sum + r.count, 0);
  assert(total < position.array.length / 4, 'stationary vertices were queued for upload');
  const d = movers[0];
  gallery.reset();
  gallery.update(Math.PI/2/1.34);
  const {x,y,z} = d.center, origin = new Vector3(x,y,z+1);
  const c = ph.raycast(origin,forward,1.1).collider;
  assert.equal(ph.raycast(origin,forward,1.1,G.WORLD,c),null);
  assert.equal(ph.raycast(origin,forward,1.1,G.GLASS),null);
  assert.equal(ph.raycast(origin,forward,.99),null);
  assert.equal(ph.lineOfSight(origin,new Vector3(x,y,z-.5)),false);
  const between = new Vector3((x+d.home)/2,y,z-.008);
  const side = ph.raycast(between,across,.5);
  near(side.point.x,x-d.radius-.024);
  near(side.normal.x,-1);
  const rear = ph.raycast(new Vector3(x,y,z-1),forward.clone().negate(),1.1);
  near(rear.point.z,z-.016);
  near(rear.normal.z,-1);
  for (const key of ['clip','glass']) {
    ph.dataOf(c)[key] = true;
    assert.equal(ph.raycast(origin,forward,1.1,G.WORLD,undefined,true),null);
    assert.equal(ph.raycast(origin,forward,1.1)?.collider,c);
    delete ph.dataOf(c)[key];
  }
  c.setEnabled(false);
  assert.equal(ph.raycast(origin,forward,1.1),null);
  c.setEnabled(true);
  c.setCollisionGroups(groups(G.WORLD,0));
  assert.equal(ph.raycast(origin,forward,1.1),null);
  c.setCollisionGroups(groups(G.WORLD,0xffff));
  // A pane in front still has priority unless the ray fits its opening.
  const center = new Vector3(x,y,z+.4);
  const wall = ph.addStaticBox(center,new Vector3(.5,.5,.03),null,{surface:'stone'});
  ph.step(1/60);
  assert.equal(ph.raycast(origin,forward,1.1)?.collider,wall);
  const entry = { c:center,u:across,v:new Vector3(0,1,0),n:new Vector3(0,0,1),hu:.1,hv:.12,lo:-.04,hi:.04 };
  ph.addOpening(wall.handle,entry);
  const through = ph.raycast(origin,forward,1.1);
  assert.equal(through.collider,c);
  near(through.distance,1.002);
  near(through.normal.z,1);
  entry.stopNeg = .2;
  const stop = ph.raycast(origin,forward,1.1);
  assert(stop.data.backstop);
  near(stop.distance,.8);
  delete entry.stopNeg;
  for (let i = 0; i < 2; i++) {
    gallery.setActive(false);
    assert(!ph.translatingWorld);
    assert.equal(ph.raycast(origin,forward,1.1),null);
    assert.equal(ph.lineOfSight(origin,new Vector3(x,y,z-.5)),true);
    gallery.setActive(true);
    assert.equal(ph.translatingWorld.size,4);
    near(ph.raycast(origin,forward,1.1).distance,1.002);
  }
});

test('bullet tears stay on the correct printed card after the scoring flash', async t => {
  const context = new Proxy({}, { get: (obj, key) => obj[key] ?? (() => {}) });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  const physics = await Physics.create();
  const gallery = new PracticeGallery(new Scene(), physics);
  t.after(() => { gallery.dispose(); physics.world.free(); delete globalThis.document; });
  const range = new PracticeSession(gallery, {});
  const game = {
    mode: { range }, physics, player: {}, actors: [], bots: [], matchStats: { hits: 0 },
    hud: { hitmarker() {}, score() {} }, audio: { ui() {} },
    onBulletImpact() { assert.fail('backing intercepted the shot before the printed face'); },
  };
  const sim = new Ballistics(game), ray = new Raycaster(), point = new Vector3();
  // Replay each partial buffer update as the renderer would.
  const p = gallery.position, uploaded = p.array.slice();
  const flush = () => {
    for (const r of p.updateRanges) uploaded.set(p.array.subarray(r.start,r.start+r.count),r.start);
    p.clearUpdateRanges();
    assert.deepEqual(uploaded,p.array);
  };
  physics.step(1/60);
  for (const d of gallery.targets) {
    const u = gallery.uv.getX(d.start);
    const origin = d.center.clone().add(new Vector3(.5*d.radius,0,1));
    const practice = range.begin(1);
    sim.fire(game.player,origin,new Vector3(0,0,-1),{ velocity:880 },{ practice });
    sim.update(1/60);
    assert(practice.hit && d.strikes===1);
    assert.notEqual(gallery.uv.getX(d.start),u);
    flush();
    gallery.update(.65);
    flush();
    assert.equal(gallery.uv.getX(d.start),u);
    const tear = point.fromBufferAttribute(gallery.position,d.markStart);
    assert(Math.abs(tear.x-d.center.x-.5*d.radius)<1e-5);
    assert(tear.z>d.center.z && tear.z<d.center.z+.002);
    ray.set(tear.clone().setZ(tear.z+.5),new Vector3(0,0,-1));
    assert(ray.intersectObject(gallery.root)[0].point.distanceTo(tear)<1e-5);
  }
  assert.equal(range.points,500);
  assert.equal(range.moving,2);
  assert.equal(range.bullseyes,0);
  gallery.reset();
  flush();
});
