// Offline cleanup for the static scans in public/assets/models/props.
// node tools/perf/clean_prop_faces.mjs [--write] [prop directory ...]
// A double-sided material already renders the back. Scans can include
// another copy with reversed winding or slightly different tessellation.
import { NodeIO, Primitive, PropertyType } from '@gltf-transform/core';
import { dedup } from '@gltf-transform/functions';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { Vector3, Box3 } from 'three';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const dot=(p,a,b,normal)=>new Vector3().subVectors(b,a).cross(new Vector3().subVectors(p,a)).dot(normal);
// Nearly flat AC panels in the scan diverge by 2.6 micrometres
// across a 71 cm width. Preserve real gaps and separate trim.
const EPS=5e-6; // metres
const MIN=1e-8; // twice area, m²

function coincident(a,b,twoSided) {
  const cosine=a.normal.dot(b.normal);
  if((twoSided?Math.abs(cosine):cosine)<.999999)return false;
  const nearPlane=(tri,plane,tolerance)=>tri.pts.every(p=>
    Math.abs(plane.normal.dot(p)-plane.normal.dot(plane.pts[0]))<=tolerance);
  if(Math.abs(cosine)>=.9999999&&nearPlane(a,b,EPS))return true;
  // The crate scan folds back along a shared edge. The shorter flap
  // diverges by up to 28 µm while the longer triangle extends past it.
  // Keep the tighter threshold for separate sheets and genuine bevels.
  return twoSided&&cosine<0&&a.pts.filter(p=>b.pts.some(q=>p.equals(q))).length===2&&
    (nearPlane(a,b,30e-6)||nearPlane(b,a,30e-6));
}

function interpolate(p,q,t){
  return {position:p.position.clone().lerp(q.position,t),weights:p.weights.clone().lerp(q.weights,t)};
}

// Partition a convex polygon at each edge of the first triangle. Keep
// only the outside fragments. Never trim a merely adjacent face.
function subtract(poly,clip) {
  let inner=poly;
  const outside=[];
  for(let i=0;i<3;i++) {
    const a=clip.pts[i],b=clip.pts[(i+1)%3],inside=[],out=[];
    const dist=p=>dot(p.position,a,b,clip.normal);
    let p=inner.at(-1),d=dist(p);
    for(const q of inner){
      const e=dist(q);
      if((e<0)!==(d<0)) {
        const cut=interpolate(p,q,d/(d-e));
        inside.push(cut);out.push(cut);
      }
      (e<0?out:inside).push(q);
      p=q;d=e;
    }
    if(inside.length<3)return [poly];
    if(out.length>=3)outside.push(out);
    inner=inside;
  }
  const area=polygon=>polygon.slice(2).reduce((sum,p,i)=>
    sum+Math.abs(dot(p.position,polygon[0].position,polygon[i+1].position,clip.normal)),0);
  if(area(inner)<MIN)return [poly];
  return outside.filter(p=>area(p)>=MIN);
}

export function cleanPrimitive(primitive) {
  // A cutout, translucent layer or glass pane can expose the face behind it.
  const mat=primitive.getMaterial();
  if(mat && (mat.getAlphaMode()!=='OPAQUE'||mat.getExtension('KHR_materials_transmission')))
    return {changed:0};
  const index=primitive.getIndices(),attr=primitive.getAttribute('POSITION');
  const semantics=primitive.listSemantics();
  if(index?.getType()!=='SCALAR'||attr?.getType()!=='VEC3'||
    primitive.getMode()!==Primitive.Mode.TRIANGLES||index.getCount()%3||
    primitive.listTargets().length||semantics.some(key=>/^(JOINTS|WEIGHTS)_/.test(key)))
    throw Error('Expected indexed static triangles');
  const twoSided=mat?.getDoubleSided();
  const attributes=semantics.map(key=>{
    const a=primitive.getAttribute(key);
    if(!(a.getArray() instanceof Float32Array))throw Error('Expected float '+key);
    if(a.getCount()!==attr.getCount())throw Error('Mismatched vertex count for '+key);
    return {key,a,values:Array.from(a.getArray())};
  });
  const faces=[];
  for(let i=0;i<index.getCount();i+=3){
    const ids=[0,1,2].map(j=>index.getScalar(i+j));
    if(ids.some(id=>!Number.isInteger(id)||id<0||id>=attr.getCount()))throw Error('Vertex index out of range');
    const pts=ids.map(id=>new Vector3().fromArray(attr.getElement(id,[])));
    const normal=new Vector3().subVectors(pts[1],pts[0]).cross(new Vector3().subVectors(pts[2],pts[0])).normalize();
    faces.push({ids,pts,normal,box:new Box3().setFromPoints(pts).expandByScalar(EPS)});
  }
  const out=[];
  let changed=0,vertices=attr.getCount();
  for(const face of faces) {
    const start=face.pts.map((position,i)=>({position,weights:new Vector3().setComponent(i,1),index:face.ids[i]}));
    let parts=[start];
    for(const prev of faces) {
      if(prev===face||!parts.length)break;
      if(!prev.box.intersectsBox(face.box))continue;
      if(!coincident(face,prev,twoSided))continue;
      parts=parts.flatMap(p=>subtract(p,prev));
    }
    if(parts[0]!==start)changed++;
    function vertex(p) {
      if(p.index!==undefined)return p.index;
      // Reuse source corners and interpolate the original chart only inside
      // this face. Welding seams between different charts would smear the UVs.
      for(let i=0;i<3;i++)if(p.position.distanceToSquared(face.pts[i])<1e-16)return face.ids[i];
      for(const {key,a,values} of attributes) {
        const size=a.getElementSize(),v=Array(size).fill(0);
        face.ids.forEach((id,i)=>a.getElement(id,[]).forEach((x,j)=>v[j]+=x*p.weights.getComponent(i)));
        if(key==='NORMAL'||key==='TANGENT'){
          const dir=new Vector3().fromArray(v).normalize();
          dir.toArray(v);
          if(key==='TANGENT')v[3]=v[3]<0?-1:1;
        }
        values.push(...v);
      }
      return p.index=vertices++;
    }
    for(const part of parts)for(let i=2;i<part.length;i++) {
      const tri=[part[0],part[i-1],part[i]];
      if(part!==start&&Math.abs(dot(tri[2].position,tri[0].position,tri[1].position,face.normal))<MIN)continue;
      out.push(...tri.map(vertex));
    }
  }
  if(changed) {
    if(vertices>65535)throw Error('16-bit vertex budget exceeded');
    // Another primitive, including a skipped glass layer, may share these accessors.
    const writable=a=>a.listParents().some(p=>p!==primitive&&p.propertyType!==PropertyType.ROOT)?a.clone():a;
    primitive.setIndices(writable(index).setArray(new Uint16Array(out)));
    if(vertices>attr.getCount())for(const {key,a,values} of attributes)
      primitive.setAttribute(key,writable(a).setArray(Float32Array.from(values)));
  }
  return {changed,before:faces.length,after:out.length/3};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href) {
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const selected=process.argv.slice(2).filter(s=>s!=='--write');
  const props=['exterior_aircon_unit','portable_generator','covered_car','bay_shutter',
    'hanging_industrial_lamp','old_military_crate','street_lamp_01','modular_industrial_pipes_01'];
  for(const key of selected.length?selected:props) {
    const path=resolve('public/assets/models/props',key,key+'.glb');
    const doc=await io.read(path);
    let count=0;
    for(const mesh of doc.getRoot().listMeshes())for(const primitive of mesh.listPrimitives()){
      const r=cleanPrimitive(primitive);
      if(r.changed)console.log(key,mesh.getName(),r);
      count+=r.changed;
    }
    if(count&&process.argv.includes('--write')) {
      // The rusted and clean variants of the air conditioner share geometry.
      await doc.transform(dedup({propertyTypes:[PropertyType.ACCESSOR]}));
      await io.write(path,doc);
    }
  }
}
