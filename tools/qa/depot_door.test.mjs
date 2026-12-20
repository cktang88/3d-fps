import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import { depotContainer, leafFrame, locks } from '../../src/world/DepotContainer.js';
import { freightSerial, markFreight } from '../../src/world/DepotStencils.js';

const sides = [-1,1];
const near = (actual, expected) => assert(Math.abs(actual-expected)<.01,`${actual} vs ${expected} mm`);

function stencils(print=()=>{}) {
  const ctx={beginPath(){},arc(){},fill(){},fillRect(){},fillText:print,strokeRect(){},save(){},restore(){}};
  return {width:2048,height:1024,getContext:()=>ctx};
}

test('the three parts of each safety plate share two edges and identify their own container',()=>{
  const sheet=[], plates=[];
  const atlas=stencils((word,x,y)=>sheet.push({word,x,y}));
  const units=Array.from({length:44},(_,i)=>({world:new Matrix4(),open:i%2===0}));
  markFreight(atlas,units,plates);
  assert.equal(plates.length,units.length*5);
  const dates=new Set();
  for(const [i,{open}] of units.entries()) {
    const g=plates[i*5+4];
    g.applyMatrix4(leafFrame(1,open).invert());
    const {position:p,uv}=g.attributes;
    const point=j=>new Vector3().fromBufferAttribute(p,j);
    assert.equal(g.index.count,18);
    near(1000*point(0).distanceTo(point(1)),218);
    near(1000*point(0).distanceTo(point(10)),132);
    for(const j of [2,3,6,7]) near(1000*point(j).distanceTo(point(j+2)),0);
    const x=j=>uv.getX(j)*atlas.width, y=j=>(1-uv.getY(j))*atlas.height;
    for(const j of [0,4,8]) {
      assert(x(j)>=0&&x(j+1)<=atlas.width&&x(j+1)>x(j));
      assert(y(j)>=0&&y(j+2)<=atlas.height&&y(j+2)>y(j));
    }
    const centre=sheet.filter(mark=>mark.x>x(4)&&mark.x<x(5)&&mark.y>y(4)&&mark.y<y(6));
    assert.equal(centre.length,2);
    const [date,id]=centre.map(mark=>mark.word);
    assert.match(date,/^(0[1-9]|1[0-2]) \/ 20[12][0-9]$/);
    dates.add(date);
    const serial=freightSerial(i);
    assert.equal(id,'ILNU '+serial.slice(0,6)+' '+serial[6]);
    // Keep the opaque background clear of both painted markings.
    const side=plates[5*i].attributes.uv, door=plates[5*i+2].attributes.uv;
    for(let j=0;j<side.count;j++) assert(y(4)-(1-side.getY(j))*atlas.height>=4);
    for(let j=0;j<door.count;j++) assert(door.getX(j)*atlas.width-x(5)>=4);
  }
  assert(dates.size>24);
});

function hardware(open, world) {
  const meshes=[];
  locks({add(g,tint,finish) {
    assert(['metal','paint'].includes(finish));
    meshes.push(new Mesh(g));
  }},{open,world});
  return meshes;
}

function panels(open,x=0,y=0,z=0,yaw=0) {
  const shell=[];
  depotContainer({
    mats:{get:k=>k},minimapShapes:[],box(){},rainShelter(){},blob(){},
    mesh(_,geometry){shell.push(new Mesh(geometry));}
  },x,z,yaw,'containerBlue',y,open);
  return shell;
}

// Measure the finished triangles along the normal to either a fixed end
// or a swung leaf. Return millimetres out from the unformed door blank.
function probe(meshes,frame,reach=150) {
  const inverse=frame.clone().invert();
  return (x,y,back=false)=>{
    const origin=new Vector3(x,y,back?0:reach).multiplyScalar(.001).applyMatrix4(frame);
    const direction=new Vector3(0,0,back?1:-1).transformDirection(frame);
    const ray=new Raycaster(origin,direction,0,reach*.001);
    const hit=ray.intersectObjects(meshes,false)[0];
    return hit && hit.point.applyMatrix4(inverse).z*1000;
  };
}

for (const open of [false,true]) {
  const state=open?'open':'shut';
  const world=new Matrix4().makeRotationY(.61).setPosition(23.5,2.59,-19.45);
  const meshes=hardware(open,world);
  const frame=(k,swung)=>world.clone().multiply(leafFrame(k,swung));

  test(`${state} freight doors keep the fingers and pin lugs on the end frame`,()=>{
    for (const k of sides) {
      // Start inside the return of the swung strap to reach the pin itself.
      const fixed=probe(meshes,frame(k,false),90);
      const leaf=probe(meshes,frame(k,open));
      for (const i of sides) for (const h of [-54,2346]) {
        const x=164*k+225*i;
        near(fixed(x,h),45);
        if (open) assert.equal(leaf(x,h),undefined);
        for (const t of sides) {
          near(leaf(x,h+t*14),51.5);
          if (open) assert.equal(fixed(x,h+t*14),undefined);
        }
      }
      for (const y of [152,815,1477,2140]) {
        const hinge=-596*k;
        near(fixed(hinge,y),58.5);
        for (const sign of sides) near(fixed(hinge,y+46*sign),59.5);
        // The strap steps over the post before it reaches the raised panel.
        near(leaf(hinge+33*k,y),59.5);
        near(leaf(hinge+122*k,y),20.5);
      }
    }
  });

  test(`${state} handles clear the pressings and sit inside the catches`,()=>{
    for (const k of sides) for (const i of sides) {
      const leaf=probe(meshes,frame(k,open));
      const rod=200*k+225*i, y=344;
      near(leaf(rod,410),51);
      for (const h of [195,1105,2097]) {
        near(leaf(rod,h),56.5);
        for (const t of sides) near(leaf(rod+t*42,h),16);
      }
      const grip=rod-265*k;
      near(leaf(grip,y,true),47);
      near(leaf(grip,y),53.5);
      for (const t of sides) {
        near(leaf(grip,y+11*t),53.5);
        assert.equal(leaf(grip,y+14*t),undefined);
      }
      near(leaf(rod-190*k,y),59.5);
    }
  });

  test(`${state} gear has steel behind the receivers and mounting feet`,()=>{
    const shell=panels(open,23.5,2.59,-19.45,.61);
    for (const k of sides) {
      const panel=probe(shell,frame(k,open)), fixed=probe(shell,frame(k,false));
      for (const i of sides) {
        const rod=200*k+225*i;
        near(fixed(rod-36*k,-54),9.5);
        near(fixed(rod-36*k,2346),10);
        for (const s of sides) {
          for (const h of [195,1105,2097]) near(panel(rod+s*42,h),12);
          near(panel(rod-190*k,344+47*s),12);
        }
      }
      for (const y of [152,815,1477,2140]) {
        near(fixed(-596*k,y+46),52);
        near(panel(-474*k,y),12);
      }
    }
  });

  test(`${state} gear clears the three door prints and the two side markings`,()=>{
    const plates=[];
    const canvas=stencils();
    const world=new Matrix4();
    markFreight(canvas,[{world,open}],plates);
    const gear=hardware(open,world).map(({geometry:g})=>new Box3().setFromBufferAttribute(g.attributes.position));
    for (const {min,max} of gear) {
      assert(Math.max(Math.abs(min.z),Math.abs(max.z))<=1.22);
      if (!open) assert(max.x<3.03,'hardware outside the casting plane');
    }
    assert.equal(plates.length,5);
    const shell=panels(open);
    for (const {attributes:{position,normal},index,type} of plates) {
      const zone=new Box3().setFromBufferAttribute(position);
      const outward=new Vector3().fromBufferAttribute(normal,0).multiplyScalar(.1);
      zone.union(zone.clone().translate(outward));
      assert(!gear.some(part=>part.intersectsBox(zone)));
      // The ink follows the folds of both long sides. Cast from inside
      // every printed triangle to measure the offset from the steel.
      for (let j=0;j<index.count;j+=3) {
        const center=new Vector3();
        for (let n=0;n<3;n++) center.add(new Vector3().fromBufferAttribute(position,index.getX(j+n)));
        center.multiplyScalar(1/3);
        const back=type==='PlaneGeometry' ? outward.clone().normalize().negate()
          : new Vector3(0,0,-Math.sign(center.z));
        const ray=new Raycaster(center,back);
        near(ray.intersectObjects(shell,false)[0].distance*1000,1.8);
      }
    }
  });
}

// Sweep the actual fitting sections in leaf space. The map has two static
// poses. These measurements check that the hardware could move between them.
test('the latch lifts, each locking bar turns and the released fork clears the sill',()=>{
  for (const k of sides) {
    const parts=hardware(false,leafFrame(k,false).invert());
    function fitting(x,y) {
      const ray=new Raycaster(new Vector3(x,y,120).multiplyScalar(.001),new Vector3(0,0,-1));
      return ray.intersectObjects(parts,false)[0].object;
    }
    function at(x,y) {
      const p=fitting(x,y).geometry.attributes.position;
      return Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i).multiplyScalar(1000));
    }
    // Follow the inner corner of each strap. It has to clear the post
    // at every angle yet still intersect the faceted barrel.
    for (const y of [152,815,1477,2140]) {
      const axis=new Vector3(-596*k,y,42);
      const pin=fitting(axis.x,y);
      const corners=at(axis.x+33*k,y).map(p=>p.sub(axis).setY(0));
      const foot=corners.reduce((a,b)=>a.length()<b.length()?a:b);
      for (let degree=0;degree<=90;degree++) {
        const p=foot.clone().applyAxisAngle(new Vector3(0,1,0),-k*degree*Math.PI/180);
        assert(p.z+42>52.4);
        const start=p.clone().setLength(32).add(axis).multiplyScalar(.001);
        const ray=new Raycaster(start,p.clone().normalize().negate());
        const hit=ray.intersectObject(pin,false)[0];
        assert(32-hit.distance*1000>p.length()+.3,'strap lost contact with pin');
      }
    }
    for (const i of sides) {
      const rod=200*k+225*i, cradle=rod-190*k;
      const catchPlate=at(cradle,344), lever=at(rod-265*k,344);
      const clevis=at(rod-10*k,344), fork=at(rod,-54);
      const lowerTop=Math.max(...at(cradle,319).map(p=>p.y));
      const finger=Math.min(...at(rod-36*k,-54).map(p=>(rod-p.x)*k));
      // A 90 degree lift about the upper rivet leaves the lever free.
      for (const p of catchPlate) {
        const dx=p.x-cradle, radius=Math.hypot(dx,p.y-391);
        assert(391-radius>lowerTop+.8);
        assert(p.z>=54.9 || 391-radius>359);
        assert(391-Math.abs(dx)>359);
      }
      const moving=[...clevis,...lever];
      const hingeDistance=596+k*rod;
      for (let degree=0;degree<=90;degree++) {
        const a=degree*Math.PI/180, c=Math.cos(a), s=Math.sin(a);
        for (const p of moving) {
          const u=(rod-p.x)*k, d=p.z-35;
          assert(35+d*c+u*s>14,'handle struck the pressing');
          assert(Math.abs(u*c-d*s)<360,'lever reached the other rod');
        }
        let reach=-Infinity, depth=Infinity;
        for (const p of fork) {
          const u=(rod-p.x)*k, d=p.z-35;
          assert(35+d*c+u*s>11,'cam struck the end beam');
          // Only the hub shares the finger's height. Both teeth pass
          // above and below it, with a 20 mm throat over an 18 mm finger.
          if (u<18) assert(u*c-d*s<finger-2);
          else assert(Math.abs(p.y+54)>10);
          // After a quarter turn the cam lies at (-d,35+u). Open
          // the leaf on its hinge and compare with the stationary finger.
          reach=Math.max(reach,hingeDistance-(hingeDistance+d)*c+(u-7)*s);
          depth=Math.min(depth,42+(hingeDistance+d)*s+(u-7)*c);
        }
        assert(reach<finger-1 || depth>46,'released cam caught the keeper');
      }
    }
  }
});
