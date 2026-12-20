import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { cameraProfiles } from '../../src/render/CameraProfiles.js';
import { dayResponse, nightResponse } from '../../src/render/CameraGrade.js';
import { ActionExposure, PhoneExposure, Shutter, shutterSeconds } from '../../src/render/Sensor.js';
import { ExposureClock } from '../../src/render/DayMeter.js';
import { cubeText, develop } from '../lighting/export_camera.mjs';
import { nativeFrame } from './native_frame.mjs';

const close=(a,b,tolerance=1e-6)=>assert.ok(Math.abs(a-b)<tolerance,`${a} vs ${b}`);
test('one second in a doorway is the same at 24 and 240 Hz, including paused redrawing',()=>{
  for(const rate of [24,30,60,120,240]){
    const p=new Vector3(), clock=new ExposureClock();
    clock.step(p,0);
    assert.equal(clock.follow(2,1,2.5),1);
    let e=1,f=.01;
    for(let i=1;i<=rate;i++){
      p.x+=3/rate;
      clock.step(p,i/rate);
      e=clock.follow(e,1.8,1/.8);
      f=clock.follow(f,.003,1/.5);
      clock.step(p,i/rate);
      assert.equal(clock.follow(e,3,2.5),e);
    }
    close(e,1.8-.8*Math.exp(-1/.8));
    close(f,.003+.007*Math.exp(-1/.5));
    clock.step(p,10);
    close(clock.follow(e,1,2.5),1+(e-1)*Math.exp(-.25/.4));
    clock.step(p,0);
    assert.equal(clock.follow(e,1,2.5),1);
    p.z+=1.6;
    clock.step(p,.01);
    assert.equal(clock.follow(1,2,1.25),2);
  }
});

test('30–240 Hz give the same turn width, including roll, a tilted camera and a quaternion sign flip',()=>{
  for (const rate of [30,60,90,120,144,240]) for (const night of [false,true]) {
    const v=new Shutter(), camera=new PerspectiveCamera(54,2.35,.01,100);
    camera.rotateX(.4).rotateY(1.2).rotateZ(-.2);
    const dt=1/rate, axis=new Vector3(.17,.83,.41).normalize();
    const speed=26*Math.PI/180, expected=speed/(night?72:110);
    const step=new Quaternion().setFromAxisAngle(axis,speed*dt);
    v.update(camera,dt,true,night);
    assert.equal(v.rotation.length(),0);
    for (let j=0;j<rate;j++) {
      camera.quaternion.multiply(step);
      if (j%2) camera.quaternion.fromArray(camera.quaternion.toArray().map(x=>-x));
      v.update(camera,dt,true,night);
      close(v.rotation.dot(axis),expected);
      close(v.rotation.length(),expected);
    }
    close(v.projection.x,camera.projectionMatrix.elements[0]);
    close(v.projection.y,camera.projectionMatrix.elements[5]);
  }
});

test('Action preserves fine detail through a clear-day turn and opens smoothly under cover',()=>{
  for(const gain of [0,-2,NaN,Infinity,undefined,1.8,4]) close(shutterSeconds(false,gain),1/110);
  close(shutterSeconds(false,1),.0015);
  close(shutterSeconds(false,.3),.0015);
  close(shutterSeconds(false,2**.415),Math.sqrt(.0015/110));
  for(const rate of [24,30,60,120,240]) {
    const v=new Shutter(), cam=new PerspectiveCamera(63,1.8,.01,90);
    const speed=35*Math.PI/180;
    let prior=0;
    v.update(cam,1/rate,true,false,1);
    for(let j=0;j<=rate;j++){
      cam.rotateY(speed/rate);
      const gain=2**(.83*j/rate);
      v.update(cam,1/rate,true,false,gain);
      const t=v.rotation.length()/speed;
      close(t,shutterSeconds(false,gain));
      close(shutterSeconds(true,gain),1/72);
      if(j) assert(t>prior && t<prior*1.08);
      prior=t;
    }
  }
});

test('Action follows camera travel at all shutter limits, including a turn and a shortened near plane',()=>{
  for (const rate of [24,60,144,240]) for (const [night,gain] of [[false,1],[false,2**.83],[true,1]]) {
    const s=new Shutter(), c=new PerspectiveCamera(67,16/9,.05,1500);
    c.position.set(1,.6,3);
    c.rotation.set(-.3,1.2,.18,'YXZ');
    const dt=1/rate;
    s.update(c,dt,true,night,gain);
    assert.equal(s.travel.length(),0);
    for (const turn of [false,true]) {
      const velocity=new Vector3(.3,.04,-4.6);
      if (turn) c.rotateY(.1);
      c.position.addScaledVector(velocity.clone().applyQuaternion(c.quaternion),dt);
      c.near=.018;
      c.updateProjectionMatrix();
      s.update(c,dt,true,night,gain);
      close(s.travel.distanceTo(velocity.multiplyScalar(shutterSeconds(night,gain))),0,1e-10);
      if (!turn) assert.equal(s.rotation.length(),0);
      for (const z of [.05,.35,4,60,1500]) {
        const d=.5*new Vector3(0,0,-z).applyMatrix4(c.projectionMatrix).z+.5;
        close((1-d)*s.projection.z+d*s.projection.w,1/z,1e-9);
      }
    }
    c.translateZ(-.00001);
    s.update(c,dt,true,night,gain);
    assert.equal(s.travel.length(),0);
  }
});

test('disabled shutter, zero dt, a stall, map cut, teleport and zoom cannot leave stale motion',()=>{
  const v=new Shutter(), p=new PerspectiveCamera(73,1.6,.02,90);
  const step=(dt=1/60,on=true,night=false)=>{
    p.rotateY(.012);
    p.translateZ(-.04);
    v.update(p,dt,on,night);
    assert.equal(v.travel.length()>0,v.rotation.length()>0);
    return v.rotation.length();
  };
  for (const dt of [0,NaN,.3,-1]) {
    step(); assert.ok(step()>0);
    assert.equal(step(dt),0);
    assert.equal(step(),0);
  }
  assert.ok(step()>0);
  assert.equal(step(.01,false),0);
  assert.equal(step(),0);
  assert.ok(step()>0);
  p.position.x+=8;
  assert.equal(step(),0);
  p.rotateY(1);
  assert.equal(step(),0);
  p.fov=34; p.updateProjectionMatrix();
  assert.equal(step(),0);
  assert.ok(step()>0);
  assert.equal(step(1/60,true,true),0);
});

test('Action meters only the world through two alternating pixels with no feedback on cuts',()=>{
  const meter=new ActionExposure(), camera=new PerspectiveCamera(), prior={}, world={};
  let current=prior;
  const draws=[];
  const renderer={
    toneMappingExposure:1.4,
    getRenderTarget:()=>current, setRenderTarget:t=>{current=t;},
    render:()=>{
      const u=meter.u;
      assert(current.width===1 && current.height===1);
      assert.equal(u.source.value,world);
      assert.notEqual(u.history.value,current.texture);
      assert.equal(u.resetMeter.value,u.history.value===null);
      draws.push(u.history.value);
    },
  };
  function step(t,aim=false) {
    const out=meter.render(renderer,world,camera,t,-3.15,aim);
    assert.equal(current,prior);
    assert.equal(meter.u.source.value,null);
    assert.equal(meter.u.history.value,null);
    return out;
  }
  const a=step(0), b=step(.05);
  assert.notEqual(a,b);
  assert.equal(step(.05),b);
  assert.equal(step(.1,true),b);
  assert.equal(step(.15),a);
  camera.position.x+=.25;
  assert.equal(step(.15),b);
  camera.position.x+=3;
  step(.2);
  step(0);
  assert.deepEqual(draws,[null,a,b,null,null,null]);
  renderer.render=()=>{throw Error('abort');};
  assert.throws(()=>step(.25),/abort/);
  assert.equal(current,prior);
  assert.equal(meter.index,-1);
  assert.equal(meter.u.source.value,null);
  assert.equal(meter.u.history.value,null);
  meter.dispose();
});

test('phone metering uses two small draws, releases inputs and restores the previous target on error',()=>{
  const meter=new PhoneExposure(), original={}, input={};
  let current=original;
  const seen=[];
  const renderer={
    toneMappingExposure:1.4,
    getRenderTarget:()=>current,
    setRenderTarget:t=>{current=t;},
    render:()=>seen.push([current.width,current.height]),
  };
  assert.equal(meter.render(renderer,input),meter.blur.target.texture);
  assert.equal(current,original);
  assert.deepEqual(seen,[[48,30],[24,15]]);
  assert.equal(meter.down.material.uniforms.meter.value,1.4);
  renderer.render=()=>{throw Error('abort');};
  assert.throws(()=>meter.render(renderer,input),/abort/);
  assert.equal(current,original);
  assert.equal(meter.down.material.uniforms.source.value,null);
  meter.dispose();
});

test('Action keeps neutral order and reaches the same curve through its LUT grid',()=>{
  const { action,phone }=cameraProfiles;
  for (const [name,response] of [['day',dayResponse],['night',nightResponse]]) {
    let prev=-1;
    for (let i=-22*128;i<=10*128;i++) {
      const v=2**(i/128);
      const [r,g,b]=develop([v,v,v],response,action);
      assert.ok(r>=prev-1e-9 && r>=0 && r<=1);
      close(r,g); close(g,b); prev=r;
    }
    const n=9, entries=cubeText(name,n,action).trim().split('\n').slice(5);
    const x=i=>(2**(13*i/(n-1))-1)/64;
    assert.equal(entries.length,n**3);
    let i=0;
    for(let b=0;b<n;b++)for(let g=0;g<n;g++)for(let r=0;r<n;r++){
      const actual=entries[i++].split(' ').map(Number);
      const expected=develop([x(r),x(g),x(b)],response,action);
      actual.forEach((v,j)=>close(v,expected[j],6e-9));
    }
  }
  assert.throws(()=>cubeText('day',2,phone),/global/);
});

test('photo comparisons capture all looks at a common calibrated resolution and log the live uniforms',()=>{
  const view={name:'booth',frames:5,x:8,yaw:1,eval:'__game.ambience.time=0',read:'[10]'};
  const job={tag:'trial',views:[view],bootSettings:{}};
  nativeFrame(job,['--native=2160','--camera=all']);
  assert.deepEqual(job.views.map(v=>v.name),['booth-mirrorless','booth-phone','booth-action']);
  assert.equal(job.w,3840); assert.equal(job.h,2160);
  let reads=0;
  const gl={readPixels(){reads++;},isContextLost:()=>false};
  const r={upscaling:'off',outputSize:job,internalSize:job,grade:{uniforms:new Map()},renderer:{getContext:()=>gl},
    lens:{shutter:{rotation:new Vector3()}},sharpen:{uniforms:new Map([['sharpness',{value:.5}],['opticalSpread',{value:.11}]])},
    applySettings(){}};
  for(const k of ['cameraResponse','cameraCurve']) r.grade.uniforms.set(k,{value:new Vector3()});
  r.grade.uniforms.set('useCameraField',{value:false});
  const g={renderer:r,settings:{},ambience:{}};
  for(const v of job.views) {
    assert.equal(v.x,8); assert.equal(v.yaw,1);
    Function('__game',v.eval)(g);
    const sample=Function('__game','return '+v.read)(g);
    assert.equal(sample.profile,v.name.split('-')[1]);
    assert.equal(sample.spread,.11);
    assert.deepEqual(sample.view,[10]);
  }
  assert.equal(reads,3);
  const hd={tag:'trial',views:[{...view,read:'[10]'}],bootSettings:{}};
  nativeFrame(hd,['--native=1080']);
  const readHD=Function('__game','return '+hd.views[0].read);
  assert.throws(()=>readHD(g),/Native-resolution/);
  r.outputSize=r.internalSize=hd;
  assert.deepEqual(readHD(g),[10]);
  assert.equal(reads,4);
  gl.isContextLost=()=>true;
  assert.throws(()=>readHD(g),/Lost GL context on 1080p/);
  r.outputSize=r.internalSize=job;
  assert.throws(()=>Function('__game','return '+job.views[0].read)(g),/Lost GL context/);
  assert.throws(()=>nativeFrame(job,['--camera=constructor']),/camera/);
});
