import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { officeDesks } from '../../src/world/DepotOffice.js';
import { canvasDocument } from './depot_fixture.mjs';

const V=(...a)=>new Vector3(...a);
const near=(a,b,eps=.00001)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);
const bounds=g=>{g.computeBoundingBox();return g.boundingBox;};
const size=g=>bounds(g).getSize(V());
const middle=g=>bounds(g).getCenter(V());

// Run the real office builder, including its partitions, glazing, fixtures,
// steps and gallery. Only the bitmaps, GLBs and physics backend are stubbed.
function office() {
  const mats=new Materials({}), props=[], ramps=[];
  mats.get=name=>mats.mats[name]??=new MeshStandardMaterial({name});
  const physics={addStaticBox(){},addTrimesh:m=>ramps.push(m.geometry)};
  const level=new Level({mapId:'depot',physics},mats);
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
  return {level,props,ramps,parts};
}
const {level,props,ramps,parts}=office();
const panels=parts('lightPanel'), steel=parts('steel');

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
  for(const x of [6.99,9.01]) {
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
