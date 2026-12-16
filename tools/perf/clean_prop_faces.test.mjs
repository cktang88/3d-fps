import assert from 'node:assert/strict';
import test from 'node:test';
import { Document, Primitive } from '@gltf-transform/core';
import { KHRMaterialsTransmission } from '@gltf-transform/extensions';
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { lodReady } from '../../src/render/Lod.js';
import { removeFoldedFaces } from '../../src/render/PropLod.js';
import { cleanPrimitive } from './clean_prop_faces.mjs';

function triangles(xyz,twoSided=true,doc=new Document()) {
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

test('clip shallow reverse folds only along a shared edge, in either triangle order',()=>{
  const panel=[0,0,0, 1,0,0, 0,.12,0];
  const fold=[1,0,0, 0,0,0, 0,.025,.000025];
  assert.equal(cleanPrimitive(triangles([...panel,...fold])).after,1);
  const reverse=triangles([...fold,...panel]);
  assert.equal(cleanPrimitive(reverse).changed,1);
  assert.equal(cleanPrimitive(reverse).changed,0);
  assert.equal(cleanPrimitive(triangles([...panel,...fold],false)).changed,0);
  const gap=fold.map((v,i)=>i%3===2?.000025:v);
  assert.equal(cleanPrimitive(triangles([...panel,...gap])).changed,0);
  const bevel=[1,0,0, 0,0,0, 0,.002,.000025];
  assert.equal(cleanPrimitive(triangles([...panel,...bevel])).changed,0);
});

test('reject unsupported geometry before modifying any triangles',()=>{
  const doc=new Document(),p=triangles([...face,...back],true,doc);
  const joints=doc.createAccessor().setType('VEC4').setArray(new Uint16Array(24));
  for(const unsupported of [
    p.clone().setIndices(null),p.clone().setAttribute('POSITION',null),
    p.clone().setMode(Primitive.Mode.TRIANGLE_STRIP),
    p.clone().addTarget(doc.createPrimitiveTarget()),
    p.clone().setAttribute('JOINTS_0',joints),
    p.clone().setIndices(p.getIndices().clone().setArray(Uint16Array.of(0,1,2,3))),
  ])assert.throws(()=>cleanPrimitive(unsupported),/indexed static triangles/);
  const invalid=p.clone().setIndices(p.getIndices().clone().setArray(Uint16Array.of(0,1,6)));
  assert.throws(()=>cleanPrimitive(invalid),/index out of range/);
  const shortUV=doc.createAccessor().setType('VEC2').setArray(new Float32Array(4));
  assert.throws(()=>cleanPrimitive(p.clone().setAttribute('TEXCOORD_0',shortUV)),/Mismatched vertex count/);
  assert.equal(p.getIndices().getCount(),6);
});

test('preserve cutouts, blends and glass even when the opaque primitive shares their buffers',()=>{
  const doc=new Document(),opaque=triangles([...face,1,0,0,3,0,0,1,2,0],true,doc);
  const transmission=doc.createExtension(KHRMaterialsTransmission).createTransmission().setTransmissionFactor(1);
  const layers=[
    doc.createMaterial().setAlphaMode('MASK'),doc.createMaterial().setAlphaMode('BLEND'),
    doc.createMaterial().setExtension('KHR_materials_transmission',transmission),
  ].map(m=>opaque.clone().setMaterial(m));
  const original=opaque.getIndices().getArray().slice();
  assert.equal(cleanPrimitive(opaque).changed,1);
  assert.ok(opaque.getAttribute('POSITION').getCount()>6);
  for(const layer of layers){
    assert.equal(cleanPrimitive(layer).changed,0);
    assert.deepEqual(layer.getIndices().getArray(),original);
    for(const a of layer.listAttributes())assert.equal(a.getCount(),6);
  }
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
