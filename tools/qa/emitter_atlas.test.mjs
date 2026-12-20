import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { extractEmitters } from '../../src/world/Emitters.js';

function fixture() {
  const group = new THREE.Group(), level = { group, indoorVolumes:[] };
  const pixels = new Uint8ClampedArray([
    255,0,0,255, 0,128,0,255,
    0,0,255,255, 0,0,0,255,
  ]);
  let reads = 0;
  const map = new THREE.CanvasTexture({
    width:2, height:2, getContext: () => ({ getImageData() { reads++; return { data:pixels }; } }),
  });
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshStandardMaterial({emissive:0xffffff, emissiveIntensity:2, emissiveMap:map});
  material.userData.sampleEmission = true;
  function panel(x, u=0, v=0, size=1) {
    const g = new THREE.PlaneGeometry(1,1).translate(x,0,0), uv=g.attributes.uv;
    for (let i=0; i<uv.count; i++) uv.setXY(i, u+uv.getX(i)*size, v+uv.getY(i)*size);
    group.add(new THREE.Mesh(g, material));
    return g;
  }
  const lights = () => extractEmitters(level).vpls;
  const emitted = x => lights().filter(v=>Math.abs(v.p.x-x)<.51)
    .reduce((rgb,v)=>v.rgb.map((k,i)=>k+rgb[i]), [0,0,0]);
  return { map, material, panel, lights, emitted, pixels, reads:()=>reads };
}

function near(actual,expected) {
  for (let i=0; i<3; i++) assert(Math.abs(actual[i]-expected[i])<1e-6, actual+' versus '+expected);
}

test('Emitting signs sample their own crop, respect the texture origin and read each atlas once per bake', () => {
  const f=fixture();
  f.panel(-3,0,0.5,0.5);
  f.panel(3,0,0,0.5);
  const lit=f.lights();
  assert.equal(f.reads(),1);
  for (const panel of lit) near(panel.rgb,panel.p.x < 0 ? [1,0,0] : [0,0,1]);
  near(f.emitted(-3),[2,0,0]);
  f.map.flipY=false;
  near(f.emitted(-3),[0,0,2]);
  f.pixels.fill(0);
  assert.equal(f.lights().length,0);
});

test('A card integrates both triangles in linear light before applying its fixture tint', () => {
  const f=fixture();
  const g=f.panel(0);
  const green=Math.pow((128/255+0.055)/1.055,2.4);
  // A folded sequence is not aligned to texel boundaries. Allow up to
  // 1% of peak output per quadrant, but require exact tint multiplication.
  const sample=f.emitted(0);
  for (const [i,value] of [1,green,1].entries()) {
    assert(Math.abs(sample[i]/(2*value) - 0.25)<0.01, 'quadrant '+i);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(Array(4).fill([0.2,0.5,1]).flat(),3));
  near(f.emitted(0),sample);
  f.material.userData.emissiveVertexColors=true;
  near(f.emitted(0),[0.2*sample[0],0.5*sample[1],sample[2]]);
});

test('An unavailable canvas, a missing UV set and ordinary maps keep the previous emission estimate', () => {
  const f=fixture();
  const g=f.panel(0);
  f.map.image.getContext=()=>{ throw Error('unreadable'); };
  near(f.emitted(0),[.7,.7,.7]);
  f.map.image.getContext=()=>null;
  near(f.emitted(0),[.7,.7,.7]);
  g.deleteAttribute('uv');
  near(f.emitted(0),[.7,.7,.7]);
  const other=fixture();
  other.panel(0);
  other.material.userData.sampleEmission=false;
  near(other.emitted(0),[.7,.7,.7]);
  assert.equal(other.reads(),0);
});
