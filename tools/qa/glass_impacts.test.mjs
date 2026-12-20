import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Vector3 } from 'three';
import { Physics } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { GlassBreak, markGlass } from '../../src/world/GlassBreak.js';

const v = (...args) => new Vector3(...args);

// A single window in a pressure wall like Caldera's, with real stop walls
// beyond both faces. Nothing is drawn where the host box spans the glass.
async function partition(t, { z=5, type='plate', material='concrete', halfDepth=.4 }={}) {
  const physics = await Physics.create();
  t.after(() => physics.world.free());
  const scene = new Scene(), group = new Group(), impacts = [];
  scene.add(group);
  const glass = markGlass(new MeshStandardMaterial({ transparent:true, opacity:.25 }), type);
  const pane = new Mesh(new PlaneGeometry(1.2, 1.6).translate(0, 1.5, z), glass);
  pane.name = 'lvl_testWindow';
  group.add(pane);
  physics.addStaticBox(v(0,2,5), v(6,2,halfDepth), null, { surface:material });
  for (const end of [1,9]) physics.addStaticBox(v(0,2,end), v(6,2,.15), null, { surface:'concrete' });
  const game = {
    physics, mode:{}, player:{ alive:false }, actors:[], bots:[],
    level:{ group, mats:{ surfaceOf:new Map([[glass,'glass']]) } },
    onBulletImpact(point, normal, surface, dir, bullet, exit=false) {
      impacts.push({ surface, exit, z:point.z });
    },
  };
  game.glass = new GlassBreak(game, { scene });
  const sim = new Ballistics(game);
  physics.step(1/60);
  function shoot(from=v(0,1.5,2.5), dir=v(0,0,1), damage=30, penetration=1) {
    impacts.length=0;
    const round = sim.fire(null, from, dir.normalize(), { velocity:900, penetration, damage:[damage,damage], range:[20,40] });
    for (let i=0;i<10 && sim.bullets.length;i++) sim.update(1/60);
    return round;
  }
  return { glass:game.glass, pane:game.glass.panes[0], impacts, shoot };
}

test('a recessed pane has no second impact on its invisible host from either side', async t => {
  const { glass, pane, impacts, shoot } = await partition(t);
  assert.ok(pane.hosts?.size);
  for (const side of [1,-1]) {
    const fire = () => shoot(v(0,1.5,5-2.5*side), v(0,0,side));
    for (const hp of [50,20]) {
      const round = fire();
      assert.equal(pane.hp,hp);
      assert.equal(round.dmgMul,.94);
      assert.equal(round.pen,.98);
      assert.ok(round.dead && Math.abs(round.travelled-2.1)<.001);
      assert.deepEqual(impacts.map(i=>i.surface),['glass']);
      assert.ok(Math.abs(impacts[0].z-5)<.001);
    }
    const last = fire();
    assert.ok(last.dead && pane.broken && glass.broken===1);
    assert.equal(impacts.length,0,'Shatter supplies the effects for the breaking shot');
    fire();
    assert.equal(impacts.length,1);
    assert.equal(impacts[0].surface,'concrete');
    assert.ok(Math.abs(impacts[0].z-(5+side*3.85))<.001,'Next shot reaches the opposite wall');
    glass.reset();
  }
  shoot(v(1,1.5,2.5));
  assert.deepEqual(impacts.map(i=>i.surface),['concrete'],'Frame still produces wall impacts');
});

test('flush glazing masks its own opening, a display cover keeps the real wall behind it', async t => {
  for (const [type,expected] of [['plate',['glass']],['thin',['glass','concrete']]]) {
    const { impacts, shoot } = await partition(t,{ z:4.55,type });
    shoot(undefined,undefined,12);
    assert.deepEqual(impacts.map(i=>i.surface),expected);
  }
});

test('penetration suppresses only faces within the opening, including oblique exits', async t => {
  const { impacts, shoot } = await partition(t,{ material:'metal', halfDepth:.2 });
  const straight = shoot(undefined,undefined,12,25);
  assert.ok(straight.pen>12.9 && straight.pen<13,'The metal still costs penetration');
  assert.deepEqual(impacts.map(i=>i.surface),['glass','concrete']);
  // Enter through the pane at x=.55, but exit through the frame at x=.65.
  shoot(v(-.7,1.5,2.5),v(.5,0,1),12,25);
  assert.deepEqual(impacts.map(i=>[i.surface,i.exit]),[['glass',false],['metal',true],['concrete',false]]);
});
