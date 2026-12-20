import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { Assets } from '../../src/core/Assets.js';
import { G, Physics, groups } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { officeDesks } from '../../src/world/DepotOffice.js';
import { officeSoffits } from '../../src/world/DepotSoffit.js';
import { canvasDocument } from './depot_fixture.mjs';

const V=(...a)=>new Vector3(...a);
const near=(a,b,eps=.00001)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);
const bounds=g=>{g.computeBoundingBox();return g.boundingBox;};
const size=g=>bounds(g).getSize(V());
const middle=g=>bounds(g).getCenter(V());

// Run the real office builder, including its partitions, glazing, fixtures,
// steps and gallery. Only the bitmaps, GLBs and physics backend are stubbed.
function office(backend) {
  const mats=new Materials({}), props=[], ramps=[], guards=[];
  mats.get=name=>mats.mats[name]??=new MeshStandardMaterial({name});
  const physics=backend??{addStaticBox(){},addTrimesh:(m,d)=>(d.guard?guards:ramps).push(m.geometry)};
  const game={mapId:'depot',physics,settings:{holdCrouch:true}};
  const level=game.level=new Level(game,mats);
  level.prop=key=>props.push(key);
  const old=globalThis.document;
  try {
    globalThis.document=canvasDocument();
    level.buildOffice();
  } finally {
    if(old===undefined)delete globalThis.document;
    else globalThis.document=old;
  }
  const parts=name=>level.batches.get(mats.get(name)).geos.map(({g})=>g);
  return {game,level,props,ramps,guards,parts};
}
const {level,props,ramps,guards,parts}=office();
const panels=parts('lightPanel'), steel=parts('steel');

test('fibre retains its scan and soft relief without the exterior mineral stains',async()=>{
  const assets=new Assets({capabilities:{getMaxAnisotropy:()=>8}});
  assets.tex.loadAsync=async()=>new Texture();
  const mats=await new Materials(assets).load();
  officeSoffits(new Level({mapId:'depot'},mats),3.4);
  const tile=mats.get('ceilingTile');
  for(const channel of ['map','normalMap','roughnessMap'])
    assert.equal(tile[channel],assets.materialsets.OfficeCeiling006[channel]);
  assert.ok(tile.normalScale.x>0 && tile.normalScale.x<.06);
  near(tile.normalScale.y,tile.normalScale.x);
  // Read the uniforms Three actually binds. Changing userData after
  // material creation would leave the original exterior preset in use.
  function uniforms(m) {
    const shader={...ShaderLib.standard,uniforms:{}};
    m.onBeforeCompile(shader);
    return shader.uniforms;
  }
  const {uUni,uUni2}=uniforms(tile);
  assert.ok(uUni.value.x>0 && uUni.value.x<=.1);
  assert.equal(uUni.value.y,0);
  assert.equal(uUni2.value.z,0);
  assert.equal(uniforms(mats.get('concrete')).uUni2.value.z,1);
});

test('the lay-in grid covers both soffits, clears the whole stair cut and samples unprinted fibre rows',()=>{
  const surfaces=parts('ceilingTile');
  assert.equal(surfaces.length,2);
  for(const g of surfaces) {
    const {position:p,normal:n,uv:t}=g.attributes;
    const upper=p.getY(0)>4;
    let area=0;
    for(let i=0;i<g.index.count;i+=3) {
      const ids=Array.from(g.index.array.slice(i,i+3));
      const [a,b,c]=ids.map(j=>V().fromBufferAttribute(p,j));
      area+=b.clone().sub(a).cross(c.clone().sub(a)).length()*.5;
      if(!upper) {
        assert.ok([a,b,c].every(v=>v.x<=6.90001)||[a,b,c].every(v=>v.x>=9.09999)||
          [a,b,c].every(v=>v.z<=33.10001)||[a,b,c].every(v=>v.z>=40.19999));
      }
      // The flipped source has dark inserts on texture rows 0,4,8,12.
      const row=Math.floor(ids.reduce((s,j)=>s+t.getY(j),0)*16/3);
      assert.equal(row%4,2);
      for(const j of ids) {
        near(n.getY(j),-1);
        const v=t.getY(j)*16;
        assert.ok(v>=row-.00001 && v<=row+1.00001);
        near((t.getX(j)-t.getX(ids[0]))*9.6,p.getX(j)-a.x);
        near((t.getY(j)-t.getY(ids[0]))*9.6,p.getZ(j)-a.z);
      }
    }
    near(area,23.7*11.7-(upper?0:2.2*7.1),.001);
  }
});

test('nine two-module frames carry their own diffusers and points, with no second housing',()=>{
  assert.equal(props.includes('fluoro'),false);
  assert.equal(props.filter(p=>p==='hangLamp').length,1);
  assert.equal(level.interiorLights.length,10);
  assert.equal(level.flicker.length,1);
  assert.equal(panels.length,9);
  const lights=new Set();
  for(const panel of panels) {
    const p=middle(panel), s=size(panel), upper=p.y>4, h=upper?6.765:3.125;
    const frame=steel.find(g=>middle(g).distanceTo(p)<.009);
    assert.ok(frame,'missing support frame');
    const b=bounds(frame);
    near(size(frame).x,s.x+.048);near(size(frame).z,s.z+.048);
    near(b.max.y,h);near(b.min.y,p.y+.001);
    near(panel.attributes.normal.getY(0),-1);
    for(const v of [(p.x+2-s.x/2-.0265)/.6,(p.z-32-s.z/2-.0265)/.6])near(v,Math.round(v));
    const point=level.interiorLights.find(l=>b.containsPoint(l.position));
    assert.ok(point,'source outside its housing');
    lights.add(point);
    const above=h-point.position.y;
    // Direct light returned to the ceiling 550 mm from the lamp centre.
    assert.ok(point.intensity*above/Math.hypot(.55,above)**2.7<.5);
  }
  assert.equal(lights.size,9);
  assert.ok(lights.has(level.flicker[0].light));
});

test('moving the point inside its fitting preserves task light at the desktop centres',()=>{
  // Relative Y from the previous nine lights and briefing pendant. This
  // isolates inverse-distance falloff from exposure and pooled selection.
  const reference=[1.581,1.643,1.995,.930,.975,1.641,4.986,1.381,1.914,1.191];
  for(const [i,desk] of officeDesks.entries()) {
    const p=V(desk.x,desk.top,desk.z);
    let y=0;
    for(const l of level.interiorLights) {
      const d=l.position.distanceTo(p);
      if(d>=l.distance||p.y>l.position.y)continue;
      const c=l.color;
      const falloff=(1-(d/l.distance)**4)**2/d**l.decay;
      y+=(.2126*c.r+.7152*c.g+.0722*c.b)*l.intensity*falloff*(l.position.y-p.y)/d;
    }
    near(y/reference[i],1,.07);
  }
});

test('both rail returns and six intermediate posts stand on real treads inside the slab opening',()=>{
  const [flight]=level.footSurfaces;
  assert.equal(flight.steps,17);
  assert.equal(ramps.length,1);
  assert.ok(level.navGeos.includes(ramps[0]));
  near(size(ramps[0]).x,2.2);near(size(ramps[0]).z,7.1);
  const plates=steel.filter(g=>Math.abs(size(g).x-.12)<.00001&&Math.abs(size(g).z-.14)<.00001);
  assert.equal(plates.length,10);
  const all=steel.map(g=>new Mesh(g));
  const step=flight.run/flight.steps, rise=flight.rise/flight.steps;
  for(const x of [6.99,8.93]) {
    for(let i=0;i<flight.steps;i+=4) {
      const z=flight.z+step*i;
      const plate=plates.find(g=>Math.abs(middle(g).x-x)<.00001&&bounds(g).min.z>z&&bounds(g).max.z<z+step);
      assert.ok(plate,'foot spans a riser');
      const b=bounds(plate);
      assert.ok(b.min.x>6.9 && b.max.x<9.1);
      near(b.min.y,(i+1)*rise);
      const ray=new Raycaster(V(x-.06,b.max.y+.07,middle(plate).z),V(1,0,0),0,.08);
      const [post]=ray.intersectObjects(all,false);
      assert.ok(post,'missing upright above plate');
      near(post.distance,.06-.0212,.0015);
    }
    for(let i=1;i<flight.steps-1;i++) {
      const top=(i+1)*rise;
      const ray=new Raycaster(V(x,top+1.2,flight.z+i*step),V(0,-1,0),0,.4);
      const [grip]=ray.intersectObjects(all,false);
      assert.ok(grip,'missing handrail at nosing');
      near(grip.point.y-top,.954,.004);
    }
  }
});

test('eight sockets bear on the slab face and keep the original ledge clear',()=>{
  const plates=steel.filter(g=>Math.abs(size(g).y-.173)<.00001);
  assert.equal(plates.length,8);
  assert.equal(plates.filter(g=>size(g).x<.01).length,6);
  for(const g of plates) {
    const b=bounds(g);
    assert.ok(b.min.y>3.16 && b.max.y<3.4);
    if(size(g).x<.01)near(b.max.x,9.1);
    else near(b.min.z,33.1);
  }
  assert.equal(guards.length,1);
  const guard=guards[0];
  assert.ok(guard.index.count/3<1600);
  near(bounds(guard).max.x,9.1);
  near(bounds(guard).max.y,4.45,.002);
  assert.equal(level.railVaults.length,4);
  assert.ok(level.railVaults.every(w=>!level.windows.includes(w)));
});

test('gallery shots meet steel only, with open gaps on all three sides',async t=>{
  const physics=await Physics.create();
  t.after(()=>physics.world.free());
  office(physics);
  physics.step(1/60);
  const metal=new Mesh(guards[0]);
  for(const [x,z,d] of [[6.21,35,V(1,0,0)],[9.46,35,V(-1,0,0)],[7.7,32.62,V(0,0,1)]]) {
    for(const h of [.06,.27,.55,.83,1.03,1.2]) {
      const p=V(x,3.4+h,z);
      const hit=physics.raycast(p,d,.8,G.WORLD,undefined,true);
      if(h===.27||h===.83||h===1.2)assert.ok(!hit,`blocked gap at ${x}, ${z} +${h}`);
      else {
        assert.ok(hit?.data?.guard && hit.data.surface==='metal');
        const [face]=new Raycaster(p,d,0,.8).intersectObject(metal);
        near(hit.distance,face.distance,.0001);
      }
    }
  }
});

test('the gallery protects walkers and supports deliberate drops and the top-step return',async t=>{
  const physics=await Physics.create();
  t.after(()=>physics.world.free());
  physics.addStaticBox(V(-2,-.05,38),V(12,.05,6),null,{surface:'concrete'});
  const {game}=office(physics);
  const player=game.player=new Player(game);
  const body=player.collider;
  const dt=1/60;
  let vaults=0;
  function step(input={}) {
    player.update(dt,{moveX:0,moveY:0,...input});
    physics.step(dt);
    physics.world.intersectionsWithShape(body.translation(),body.rotation(),body.shape,other=>{
      const c=body.contactCollider(other,0);
      assert.ok(!c||c.distance>=-.01,'capsule through guard or slab');
      return true;
    },undefined,groups(65535,G.WORLD),body);
    return player.position;
  }
  function start(x,y,z,yaw) {
    player.spawn(V(x,y,z),yaw);
    player.events.onMantle=()=>vaults++;
    vaults=0;
    for(let i=0;i<20;i++)step();
    assert.ok(player.grounded);
  }
  const west=Math.PI/2, east=-west;
  start(9.46,3.44,41.46,0);
  for(let i=0;i<150&&player.position.z>32.71;i++)step({moveY:1});
  assert.ok(player.position.z<32.72 && player.grounded);
  player.yaw=west;
  for(let i=0;i<40;i++)step({moveY:1});
  assert.ok(player.position.x<7.54 && player.position.y>3.39);
  for(const [x,z,yaw] of [[9.46,36,west],[6.3,36,east],[8,32.62,Math.PI]]) {
    start(x,3.44,z,yaw);
    for(let i=0;i<35;i++)step({moveY:1});
    assert.ok(player.grounded && player.position.y>3.39);
    assert.equal(vaults,0);
  }
  for(const [x,y,z,yaw,reverse] of [
    [9.46,3.44,33.44,west-42*Math.PI/180],
    [6.30,3.44,39.25,east],
    [8.72,3.44,32.62,Math.PI],
    [8.39,3.05,39.37,east,true],
  ]) {
    start(x,y,z,yaw);
    player.velocity.set(0,0,-8.2);
    step({jumpPressed:true,jumpHeld:true,moveY:1});
    assert.equal(player.mantle?.type,'vault');
    let landed=false;
    for(let i=0;i<115;i++) {
      const p=step({moveY:1,jumpHeld:true});
      if(player.mantle||!player.grounded)continue;
      // The capsule can graze a post or step edge during descent.
      // Require a real surface under the centreline before declaring arrival.
      const floor=physics.raycast(V(p.x,p.y+.22,p.z),V(0,-1,0),.45,G.WORLD,body,true);
      if(floor&&!floor.data.guard&&(reverse?p.x>9.38 && floor.point.y>=3.39:floor.point.y<3.38)){
        landed=true;
        break;
      }
    }
    assert.ok(landed,`no landing from ${x}, ${z}`);
    assert.equal(vaults,1,'held jump chained through the opposite guard');
  }
  // A point probe lands on the slab behind the rail. A crouched body
  // cannot cross that horizontal leg without first clearing the steel.
  player.spawn(V(7.26,2.35,37.5),west);
  assert.equal(player.tryMantle(false),false);
});
