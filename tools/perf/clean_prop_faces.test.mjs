import assert from 'node:assert/strict';
import test from 'node:test';
import { Document } from '@gltf-transform/core';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { lodReady } from '../../src/render/Lod.js';
import { removeFoldedFaces } from '../../src/render/PropLod.js';
import { cleanPrimitive } from './clean_prop_faces.mjs';

function triangles(xyz,twoSided=true) {
  const doc=new Document();
  const attr=(type,array)=>doc.createAccessor().setType(type).setArray(array);
  return doc.createPrimitive()
    .setMaterial(doc.createMaterial().setDoubleSided(twoSided))
    .setAttribute('POSITION',attr('VEC3',Float32Array.from(xyz)))
    .setAttribute('TEXCOORD_0',attr('VEC2',Float32Array.from(xyz.filter((_,i)=>i%3!==2))))
    .setIndices(attr('SCALAR',Uint16Array.from({length:xyz.length/3},(_,i)=>i)));
}
const face=[0,0,0, 2,0,0, 0,2,0];
const back=[2,0,0, 0,0,0, 0,2,0];
test('only a two-sided sheet can discard a coincident back face',()=>{
  assert.equal(cleanPrimitive(triangles([...face,...back])).after,1);
  assert.equal(cleanPrimitive(triangles([...face,...back],false)).after,2);
  assert.equal(cleanPrimitive(triangles([...face, 2,0,0, 2,2,0, 0,2,0])).changed,0);
  assert.equal(cleanPrimitive(triangles([...face,...back.map((x,i)=>i%3===2?.0005:x)])).changed,0);
});

test('partial clipping retains the full union, vertex winding and UVs',()=>{
  const p=triangles([...face, 1,0,0, 3,0,0, 1,2,0]);
  assert.equal(cleanPrimitive(p).changed,1);
  const index=p.getIndices(),pos=p.getAttribute('POSITION'),uv=p.getAttribute('TEXCOORD_0');
  let area=0;
  for(let i=0;i<index.getCount();i+=3) {
    const [[ax,ay],[bx,by],[cx,cy]]=[0,1,2].map(j=>{
      const k=index.getScalar(i+j),pt=pos.getElement(k,[]);
      assert.deepEqual(uv.getElement(k,[]),pt.slice(0,2));
      return pt;
    });
    const a=((bx-ax)*(cy-ay)-(by-ay)*(cx-ax))*.5;
    assert(a>0);
    area+=a;
  }
  assert.equal(area,3.5);
  assert.equal(cleanPrimitive(p).changed,0);
});

test('a simplified board keeps the first chart even if indices across the seam differ',async()=>{
  await lodReady;
  const g=new BufferGeometry().setAttribute('position',new Float32BufferAttribute([...face,...back,2,2,0],3));
  g.setIndex([0,1,2,3,4,5,1,6,2]);
  removeFoldedFaces(g);
  assert.deepEqual(Array.from(g.index.array),[0,1,2,1,6,2]);
});
