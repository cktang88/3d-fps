import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ShadowVisibility } from '../../src/render/ShadowVisibility.js';

const vec = (x,y,z) => new THREE.Vector3(x,y,z);
const caster = (v, x,y,z, size=.5) =>
  new THREE.Box3().setFromCenterAndSize(vec(x,y,z),vec(size,size,size)).applyMatrix4(v.lightFromWorld);

function setup(w = 2048, sunDir = vec(0,1,0), scope) {
  const eye = new THREE.PerspectiveCamera(63,16/9,.1,500);
  const sun = new THREE.DirectionalLight();
  sun.position.copy(sunDir).normalize().multiplyScalar(170);
  sun.updateMatrixWorld();
  const shadow = sun.shadow, light = shadow.camera;
  Object.assign(light,{left:-100,right:100,bottom:-100,top:100,near:10,far:350});
  light.up.set(0,0,1);
  light.updateProjectionMatrix();
  shadow.mapSize.set(w,w);
  shadow.radius = w >= 2048 ? 2.5 : 0;
  shadow.normalBias = .014;
  shadow.updateMatrices(sun);
  const v = new ShadowVisibility().begin(eye,shadow,scope);
  return {eye,sun,shadow,v};
}

test('camera distance applies to small moving actors and grows with zoom', () => {
  for (const [w,limit] of [[1024,32],[2048,44],[4096,70]]) {
    const {v,eye,shadow} = setup(w);
    const outside = caster(v,0,0,-limit-3);
    assert(v.visible(caster(v,0,0,-limit+1),true));
    assert(!v.visible(outside,true));
    assert(v.visible(outside,false));
    assert.equal(v.distant,1);
    assert.equal(v.offscreen,0);
    eye.zoom = 2;
    eye.updateProjectionMatrix();
    v.begin(eye,shadow);
    assert(v.visible(outside,true));
  }
});

test('a turn drops shadows behind the eye but keeps an active scope and shadows reaching around a corner', () => {
  const {v,eye,shadow} = setup();
  const ahead = caster(v,0,0,-15);
  assert(v.visible(ahead,true));
  const scope = eye.clone();
  eye.rotateY(Math.PI);
  eye.updateMatrixWorld();
  v.begin(eye,shadow);
  assert(!v.visible(ahead,true));
  assert.equal(v.offscreen,1);
  v.begin(eye,shadow,scope);
  assert(v.visible(ahead,true));

  const side = setup(2048,vec(1,.2,0)).v;
  // At z=-4 the player sees x up to about 4.4. An object above the
  // right wall projects left, reaching the floor inside the view.
  assert(side.visible(caster(side,12,2,-4),true));
  assert(!side.visible(caster(side,-12,2,-4),true));
  assert(side.visible(caster(side,46,8.8,-4),true));
});

test('a visible receiver always retains the blocker, including filter taps and oblique light directions', () => {
  let seed=634;
  const rand=() => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for (const w of [1024,2048,4096]) for(let j=0;j<16;j++) {
    const {eye,v,shadow} = setup(w,vec(rand()-.5,rand(),rand()-.5));
    eye.position.set(rand()*12,rand()*2,rand()*12);
    eye.rotation.set(rand()-.5,rand()*Math.PI*2,0,'YXZ');
    eye.updateMatrixWorld();
    v.begin(eye,shadow);
    for(let i=0;i<250;i++) {
      const p = vec((rand()*2-1)*.9999,(rand()*2-1)*.9999,0.998-rand()*.5)
        .unproject(eye).applyMatrix4(v.lightFromWorld);
      p.x += (rand()*2-1)*6/w;
      p.y += (rand()*2-1)*6/w;
      p.z -= rand()*.3;
      assert(v.visible(new THREE.Box3(p,p),false),p.toArray().join(','));
    }
  }
});
