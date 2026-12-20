import test from 'node:test';
import assert from 'node:assert/strict';
import { BackSide, BoxGeometry, FrontSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { freightCorner } from '../../src/world/DepotCorner.js';
import { depotContainer } from '../../src/world/DepotContainer.js';

const close = (value, expected) => assert(Math.abs(value-expected)<1e-5, value+' vs '+expected);
const sides=[-1,1];
test('Both end frames have handed corner fittings with recessed twistlock slots',()=>{
  const ray = new Raycaster(), material=new MeshBasicMaterial();
  for (const i of sides) for (const j of sides) for (const k of sides) {
    const g=freightCorner(i,j,k), mesh=new Mesh(g,material);
    const center=new Vector3(i*2.941,j>0?2.531:.059,k*1.139);
    g.computeBoundingBox();
    const size=g.boundingBox.getSize(new Vector3());
    close(size.x,.178);
    close(size.y,.118);
    close(size.z,.162);
    const a = new Vector3(), b = new Vector3(), c = new Vector3();
    const p=g.attributes.position;
    for (let v=0;v<g.index.count;v+=3) {
      a.fromBufferAttribute(p,g.index.getX(v));
      b.fromBufferAttribute(p,g.index.getX(v+1));
      c.fromBufferAttribute(p,g.index.getX(v+2));
      assert(b.sub(a).cross(c.sub(a)).lengthSq()>1e-15);
    }
    const hit=(x,y,z,axis)=>{
      const normal=new Vector3().setComponent(axis,[i,j,k][axis]);
      const origin=new Vector3(i*x,j*y,k*z).add(center).addScaledVector(normal,.08);
      ray.set(origin,normal.negate());
      const hits=ray.intersectObject(mesh);
      assert(hits.length,'open fitting '+[i,j,k,x,y,z,axis]);
      return hits[0].distance-.08;
    };
    // Vertical on the long side, horizontal under the spreader. Require
    // an actual throat behind the rim, with the surrounding steel intact.
    close(hit(-.0125,-.0045,.081,2),.016);
    close(hit(-.0125,.026,.081,2),.016);
    close(hit(.019,.0,.081,2),0);
    close(hit(-.0125,.059,-.008,1),.026);
    close(hit(.035,.059,-.008,1),.026);
    close(hit(-.0125,.059,.030,1),0);
    close(hit(.089,-.0045,-.008,0),.020);
    close(hit(.089,-.0045,.057,0),0);
  }
  material.dispose();
});

// Inspect only visible surfaces. Collision boxes can hide a hole from a
// bullet trace while a player on the ground can see sky straight through.
test('Folded walls meet the rails and end posts even at grazing incidence',()=>{
  const material = new MeshBasicMaterial({side:BackSide}), parts=[];
  const level = {
    mats:{get:k=>k},minimapShapes:[],blob(){},
    mesh(_,g) {
      g.computeBoundingBox();
      parts.push(new Mesh(g,material));
    },
    box(_,u,v,w,x,y,z,opt) {
      if (opt?.render!==false) this.mesh(_,new BoxGeometry(x,y,z).translate(u,v,w));
    }
  };
  depotContainer(level,0,0,0,'containerRed',0,false);
  for (const i of sides) for (const j of sides) for (const k of sides) level.mesh(null,freightCorner(i,j,k));
  const ray=new Raycaster();
  ray.far=.75;
  function sealed(x,y,z,a,b,c) {
    ray.ray.direction.set(a,b,c).normalize();
    ray.ray.origin.set(x,y,z).addScaledVector(ray.ray.direction,-.6);
    const face=ray.intersectObjects(parts,false)[0];
    assert(face,'lost steel near '+[x,y,z]+' facing '+[a,b,c]);
  }
  for(const s of sides) {
    // End of every rib and both channel edges. Opposite slopes expose
    // gaps which an orthographic inspection from the side misses.
    for(let i=-20;i<=20;i++) for(const slope of [-1,1]) {
      const x=i*.143+.002;
      for(const y of [.152,2.523]) sealed(x,y,s*1.218,.06,slope,s);
    }
    for(const j of sides) {
      for(const y of [.122,.13,.141,.155,2.454,2.462,2.469]) {
        for(let n=0;n<7;n++) sealed(2.986*s,y,j*(1.059+n*.011),s,0,0);
      }
      for(const y of [.165,1.22,2.44]) {
        for(let n=0;n<10;n++) sealed(2.983*s,y,j*(1.091+n*.008),s,0,0);
      }
      for(let n=0;n<14;n++) sealed((2.845+.002*n)*s,2.57,1.04*j,0,1,0);
    }
  }
  material.side = FrontSide;
  const check = (x,y,z,a,b,c,depth) => {
    ray.set(new Vector3(x,y,z),new Vector3(a,b,c));
    const hit = ray.intersectObjects(parts,false)[0];
    close(hit.distance,depth+.10);
  };
  for(const s of sides) for (const j of sides) {
    for (const y of [.0635,2.5265]) {
      check(2.9285*s,y,j*1.32,0,0,-j,.016);
      check(3.13*s,y,j*1.131,-s,0,0,.020);
    }
    check(2.9285*s,2.69,j*1.131,0,-1,0,.026);
    check(2.9285*s,-.10,j*1.131,0,1,0,.026);
  }
  material.dispose();
});
