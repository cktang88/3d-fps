import test from 'node:test';
import assert from 'node:assert/strict';
import {Line3,LineCurve3,Texture,Vector3} from 'three';
import {oliveTree} from '../../src/world/maps/OrchardOlive.js';
import {foliage} from '../../src/world/maps/OrchardFoliage.js';

test('olive forks start on parent centrelines and the bark wrap has no hard normal seam', () => {
  const trees=[];
  const tips=Array.from({length:10},(_,i)=>new Vector3(1.4*Math.sin(i*2.4),4.6,1.4*Math.cos(i*2.4)));
  oliveTree({mesh(_,g){trees.push(g);}},null,0,0,tips);
  const paths=[];
  for (const g of trees) {
    const {path,radialSegments:n,tubularSegments:m}=g.parameters;
    const {normal,position,uv}=g.attributes;
    if(paths.length) {
      const start=path.getPointAt(0);
      assert.ok(paths.some(points=>points.some(p=>p.distanceTo(start)<.015)), 'unattached branch');
    }
    paths.push(path.getSpacedPoints(200));
    for(let k=0;k<=m;k++) {
      const i=k*(n+1);
      for(const attr of [normal,position]){
        const delta=new Vector3().fromBufferAttribute(attr,i).distanceTo(new Vector3().fromBufferAttribute(attr,i+n));
        assert.ok(delta<.0001);
      }
      assert.ok(Math.abs(uv.getX(i+n)-uv.getX(i)-1)<.00001);
    }
  }
  for(const tip of tips) assert.ok(paths.some(path=>path.at(-1).distanceTo(tip)<.001));
});

test('olive shoulders keep outward facets and even bark density through the bend', () => {
  for(const [x,z] of [[-4.32,2.38],[3.991,-2.044],[-16.96,4.34],[17.835,4.085],[-15,14],[22.074,17.66]]){
    const tips=Array.from({length:10},(_,i)=>new Vector3(x+1.4*Math.sin(i*2.4),4.6,z+1.4*Math.cos(i*2.4)));
    const tubes=[];
    oliveTree({mesh(_,g){tubes.push(g);}},null,x,z,tips);
    const {attributes:{position,normal,uv},index}=tubes[0];
    const at=(attr,i)=>new Vector3().fromBufferAttribute(attr,i);
    for(let i=0;i<index.count;i+=3){
      const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
      if(position.getY(a)<.84||position.getY(a)>2.5)continue;
      const p=at(position,a);
      const ab=at(position,b).sub(p), ac=at(position,c).sub(p);
      const face=ab.clone().cross(ac).normalize();
      assert(face.dot(at(normal,a).add(at(normal,b)).add(at(normal,c)))>0,'inside-out bark');
      // The two tangent lengths share the same UV determinant. Compare
      // their squared singular values to bound stretch in any direction.
      const u=ab.clone().multiplyScalar(uv.getY(c)-uv.getY(a)).addScaledVector(ac,uv.getY(a)-uv.getY(b));
      const w=ac.clone().multiplyScalar(uv.getX(b)-uv.getX(a)).addScaledVector(ab,uv.getX(a)-uv.getX(c));
      const trace=u.lengthSq()+w.lengthSq();
      const gap=Math.hypot(u.lengthSq()-w.lengthSq(),2*u.dot(w));
      assert(trace+gap<4*(trace-gap),'grain stretched by more than 2:1');
    }
  }
});

test('olive, cypress and grape sprays meet their wood at the stem in each atlas cell',()=>{
  const leaves=[],sticks=[];
  const level={
    branchAtlas:new Texture(),game:{},
    mesh(m,g){if(m?.name==='vineCanopy')leaves.push(g);},
    cyl(_,a,b){sticks.push(new Line3(a,b));},
  };
  const plant=foliage(level);
  // Measure the visible root in the 627 px source cutout, allowing a
  // few texels each way for the irregular lower edge of the stem.
  function check(tile,u,v,checkRoot,maxWidth){
    assert(leaves.length);
    for(const g of leaves.splice(0)){
      const {position,uv}=g.attributes;
      for(let i=0;i<position.count;i+=4){
        const c=2*(1-Math.floor(uv.getY(i)*2))+Math.floor(uv.getX(i)*2)%2;
        if(tile===null)assert(c===0||c===1);
        else assert.equal(c,tile);
        const at=k=>new Vector3().fromBufferAttribute(position,i+k);
        const base=at(0), across=at(1).sub(base),along=at(2).sub(base);
        assert(across.length()<=maxWidth,'oversized branch cutout');
        checkRoot(base.addScaledVector(across,u[c]).addScaledVector(along,v[c]));
      }
    }
  }
  plant.cypress(4,-3,3.1,1.3,1,true);
  check(3,{3:.214},{3:.016},p=>{
    assert(Math.hypot(p.x-4,p.z+3)<.001&&p.y>1.3&&p.y<1.3+3.1*.92);
  },.46);
  const path=new LineCurve3(new Vector3(2,3,4),new Vector3(2.8,3.4,4.3));
  plant.olive(path,1,1);
  check(2,{2:.231},{2:.026},p=>{
    assert(sticks.some(line=>line.closestPointToPoint(p,true,new Vector3()).distanceTo(p)<.001));
  },.36);
  const tips=[[0,2,3],[.18,2.18,3.06],[-.28,2.4,2.86]];
  plant.spur(...tips,1);
  check(null,[.41,.276],[.03,.032],p=>{
    assert(tips.some(t=>new Vector3(...t).distanceTo(p)<.001));
  },.39);
});

test('ground cover uses the depth of the olive and trellis beds',()=>{
  const stems=[];
  const plant=foliage({
    branchAtlas:new Texture(),game:{},mesh(){},
    cyl(_,a,b,r){stems.push({a,b,r});},
  });
  for(const [x,z,y,w,angle,soil] of [[-15,14.66,.9,.9,0,.8],[-9.5,13.23,.65,1.23,.5,.69]]){
    plant(x,y,z,w,.65,0,angle,false,false,soil);
    assert(stems.length>1);
    for(const [i,{a,b,r}] of stems.entries()){
      assert(a.y<soil&&b.y>soil,'stock must penetrate the soil');
      for(const other of stems.slice(0,i)){
        assert(a.distanceTo(other.a)>r+other.r,'intersecting ground cover');
      }
    }
    stems.length=0;
  }
});
