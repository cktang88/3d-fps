import assert from 'node:assert/strict';
import test from 'node:test';
import { CatmullRomCurve3, CylinderGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { DetailLayer, combineDetail } from '../../src/world/DetailLayer.js';
import { wrapStock } from '../../src/world/RoundStock.js';

const vec = (attr,i) => new Vector3().fromBufferAttribute(attr,i);
const tex = (g,i) => new Vector2().fromBufferAttribute(g.attributes.uv,i);
const close = (x,y=0,limit=1e-5) => assert(Math.abs(x-y)<limit, x+' vs '+y);

// All faces of the same triangle must still reach the same corners in the
// same order. Only the vertex copied at the back of the tube may change.
function checkGeometry(g,tile) {
  const before = g.toNonIndexed();
  wrapStock(g,tile);
  const current = g.toNonIndexed();
  assert.equal(current.attributes.position.count,before.attributes.position.count);
  for(const attr of ['position','normal']) {
    const a = current.attributes[attr], b = before.attributes[attr];
    for(let i=0;i<a.count;i++) close(vec(a,i).distanceTo(vec(b,i)));
  }
  return current;
}

test('reducers and both end plates unroll with equal distances down, across and on each diagonal',()=>{
  // Include a reducer wider than it is long in both directions. Mapping
  // a tapered part onto a trapezoid introduces shear at its ends.
  for(const [r1,r2,h] of [[.07,.15,.03],[.15,.07,.03],[.025,.025,.814],[.51,.42,.265]]) {
    for(const rot of [0,Math.PI/2,.61]) {
      const src = new CylinderGeometry(r1,r2,h,13).rotateX(rot).rotateZ(rot).translate(-33,8,15);
      const tile=.86, g=checkGeometry(src,tile), p=g.attributes.position;
      for(let i=0;i<p.count;i+=3) {
        for(let j=0;j<3;j++) {
          const a=i+j, b=i+(j+1)%3;
          close(vec(p,a).distanceTo(vec(p,b)),tex(g,a).distanceTo(tex(g,b))*tile);
        }
      }
    }
  }
});

test('a horizontal rail puts its only seam underneath, even after detail batching',()=>{
  const layer=new DetailLayer();
  const rail=layer.rod([0,1,3],[2,1,3],.034,0xbfbfbf,'metal',12);
  const bar=combineDetail(layer.batches.get('metal'),'metal');
  const {normal:n,position:p}=bar.attributes;
  // Count references to the two copies of each ring vertex, not just
  // the number of visual edges, as the silhouette must remain smooth.
  const m=new Map(), keys=new Set();
  for(let i=0;i<12*6;i++){
    const v=bar.index.getX(i), key=vec(p,v).toArray().join(',');
    const previous=m.get(key);
    if(previous!==undefined && previous!==v) {
      close(n.getY(v),-1);
      close(tex(bar,v).distanceTo(tex(bar,previous))*.86,24*.034*Math.sin(Math.PI/12));
      keys.add(key);
    }
    m.set(key,v);
  }
  assert.equal(keys.size,2);
  assert.equal(p.count,new Set(rail.index.array).size);
});

test('the grain follows full bends without a break across a quad or a flipped UV',()=>{
  const path=new CatmullRomCurve3([[0,1,0],[1,1,0],[1.5,.65,.12],[1.5,0,.16]].map(q=>new Vector3(...q)));
  for(const n of [6,8,13]) {
    const r=.0125, steps=18, tile=1.34;
    const g=checkGeometry(new TubeGeometry(path,steps,r,n),tile);
    const arc=2*r*Math.sin(Math.PI/n), length=path.getLength()/steps;
    for(let j=0;j<g.attributes.uv.count;j+=3) {
      const a=tex(g,j), v=tex(g,j+1).sub(a), w=tex(g,j+2).sub(a);
      close(v.cross(w)*tile*tile,arc*length,1e-7);
      close(Math.max(v.length(),w.length(),w.clone().sub(v).length())*tile,Math.hypot(arc,length));
    }
  }
});

test('short fasteners and pointed cones still use the box projection',()=>{
  const layer=new DetailLayer();
  const axis=[[1,2,3],[1,2,3.02],.01,0xffffff,'metal'];
  assert(!layer.rod(...axis,6).userData.detailUV);
  assert(!layer.rod(...axis,12,0).userData.detailUV);
  assert(layer.rod(...axis,8).userData.detailUV);
  assert(!layer.rod(...axis.slice(0,4),'wood',12).userData.detailUV);
});
