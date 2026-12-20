// npm run build && node tools/perf/match_work.mjs --map keel --apple --shadows
// Use the same match state for each pair. A software GPU can compare images
// and submissions. It cannot predict the frame rate of a particular device.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { inspection } from '../qa/map_inspection.mjs';
import { cameraPose, views } from '../../src/world/MapViews.js';

const { values } = parseArgs({options:{
  map: {type:'string', default:'keel'}, quality: {type:'string',default:'1'},
  dist:{type:'string',default:'dist'}, checkpoints:{type:'string',default:'1,5,30,60,90,120,180'},
  apple:{type:'boolean'}, stock:{type:'boolean'}, shadows:{type:'boolean'},
  moving:{type:'boolean'}, detail:{type:'boolean'}, submissions:{type:'boolean'}, width:{type:'string',default:'512'},
}});
const points=values.checkpoints.split(',').map(Number);
assert(points.length && points.every((n,i)=>Number.isInteger(n)&&n>=1&&n<=900&&(!i||n>points[i-1])));
const width=Number(values.width),quality=Number(values.quality);
assert(width>=320 && width<=3840 && Number.isInteger(width*9/16));
assert([0,1,2,3].includes(quality));
const poses=views[values.map]??inspection[values.map];
assert(poses?.length, 'Unknown map');
const pose=cameraPose(poses[0]);
const server=await preview({build:{outDir:values.dist},preview:{host:'127.0.0.1',port:5198}});
let browser;
try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:[
    '--enable-precise-memory-info','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required'
  ]});
  const page=await browser.newPage({viewport:{width,height:width*9/16}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',m=>{if(m.text().startsWith('checkpoint '))console.log(m.text())});
  await page.addInitScript(({apple,quality,stock})=>{
    window.__qaSkipRender=true;
    if(apple){
      // Select the Apple desktop Auto path. No changes to the actual GPU.
      const gl=WebGL2RenderingContext.prototype,get=gl.getParameter;
      gl.getParameter=function(k){return k===0x9246?'ANGLE (Apple, ANGLE Metal Renderer: Apple M2)':get.call(this,k)};
    }
    let seed=344233;
    Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
    localStorage.setItem('ironline.settings',JSON.stringify({
      quality, botCount:6, qualityAuto:!!apple, adaptiveQuality:false, upscalingAuto:!!apple,
      upscaling:apple?'balanced':'off', renderScale:1, dynamicRes:false, fastRender:!stock, fastRenderTriangles:false,
    }));
  },{apple:values.apple,quality,stock:values.stock});
  const url=new URL(server.resolvedUrls.local[0]);
  url.searchParams.set('map',values.map);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__game?.menu,null,{timeout:900000});
  const result=await page.evaluate(async({pose,points,shadows,submissions,moving,detail})=>{
    const g=window.__game, R=g.renderer,r=R.renderer,c=R.camera,s=R.scene,gl=r.getContext(),cache=g.shadowCache;
    g.menu.close();
    g.settings.godMode=true;
    await g.startMatch('tdm',new AbortController().signal,performance.now()+150000);
    g.mode.scoreLimit=10000;
    g.paused=false;
    const step=g.update;
    g.update=()=>{};
    window.__qaFixedDt=1/30;
    window.__qaSkipRender=true;
    if(!moving){
      const update=g.fpcam.update.bind(g.fpcam);
      g.fpcam.update=function(...args){
        update(...args);
        c.position.set(...pose.pos);c.position.y+=1.65;
        c.rotation.set(pose.pitch,pose.yaw,0,'YXZ');
        c.zoom=1;c.fov=2*Math.atan(Math.tan(95*Math.PI/360)/c.aspect)*180/Math.PI;
        c.updateProjectionMatrix();c.updateMatrixWorld();
      };
    }
    const message=new MessageChannel();
    const yieldTask=()=>new Promise(resolve=>{message.port1.onmessage=()=>resolve();message.port2.postMessage(0)});
    const draws=[],faces=[],uploads=[],buffers=[];
    let dry=false, textures=0, writes=0;
    if(submissions){
      // Exercise Three's selection, uploads and submission logic each tick.
      // Omit raster work *only* between fully rendered checkpoints.
      for(const op of ['drawElements','drawArrays','drawRangeElements','drawArraysInstanced','drawElementsInstanced',
        'blitFramebuffer','clear','clearBufferfv','clearBufferfi','clearBufferiv','clearBufferuiv','copyTexSubImage2D','generateMipmap']){
        const fn=gl[op]; if(fn) gl[op]=function(...xs){if(!dry)return fn.apply(this,xs)};
      }
      for(const op of ['texSubImage2D','bufferSubData']){
        const fn=gl[op];
        gl[op]=function(...args){if(op==='texSubImage2D')textures++;else writes++;return fn.apply(this,args)};
      }
    }
    const median=a=>{a.sort((x,y)=>x-y);const v=a[Math.floor(a.length*.5)];a.length=0;return v};
    const samples=[];
    function draw(submit){
      textures=writes=0;
      r.info.reset();dry=submit;
      s._botDrawFrame=g.frame;
      try{R.render(1/30,0,true,0,g.ambience.time,true)}
      finally{s._botDrawFrame=undefined;dry=false}
      if(submit){
        draws.push(r.info.render.calls);faces.push(r.info.render.triangles);uploads.push(textures);buffers.push(writes);
        return;
      }
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      return {calls:r.info.render.calls,triangles:r.info.render.triangles,...r.info.memory,programs:r.info.programs.length,
        heapMB:Math.round(performance.memory?.usedJSHeapSize/1e6),gl:gl.getError()};
    }
    function compare(turn){
      const before=c.quaternion.clone(), target=r.getRenderTarget(), direct=r.renderBufferDirect;
      const prev=cache.cull, range=cache.visibility.range;
      let count,ref;
      r.renderBufferDirect=function(cam,scene,geo,mat,obj,group){
        const info=r.info.render,a=info.calls,b=info.triangles;
        direct.call(this,cam,scene,geo,mat,obj,group);
        if(cam===g.level.sun.shadow.camera){
          count.calls+=info.calls-a;count.triangles+=info.triangles-b;
          if(obj.name==='staticShadowCaster'||obj.name==='propShadowCaster')count.buildings+=info.calls-a;
        }
      };
      try{
        c.rotateY(turn);c.updateMatrixWorld();g.pvs.update();
        const views={};
        for(const mode of ['all','visible','local','steady']){
          cache.cull=mode!=='all';
          cache.visibility.range=mode!=='visible';
          count={calls:0,triangles:0,buildings:0};
          r.setRenderTarget(null);r.clear();r.info.reset();
          r.shadowMap.needsUpdate=true;
          s._botDrawFrame=g.frame;r.render(s,c);s._botDrawFrame=undefined;
          const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
          const image=new Uint8Array(w*h*4);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,image);
          ref??=image;
          let changed=0,peak=0;
          for(let i=0;i<ref.length;i++)if(ref[i]!==image[i]){
            changed++;peak=Math.max(peak,Math.abs(ref[i]-image[i]));
          }
          const {tested,offscreen,distant,covered}=cache.visibility;
          views[mode]={...count,changed,peak,restored:cache.restoredPixels,bakes:cache.bakes,gl:gl.getError(),
            ...(cache.cull?{tested,offscreen,distant,covered,grid:cache.cover?.data?cache.cover.size:0}:{})};
        }
        return views;
      }finally{
        s._botDrawFrame=undefined;cache.cull=prev;cache.visibility.range=range;
        r.renderBufferDirect=direct;c.quaternion.copy(before);c.updateMatrixWorld();g.pvs.update();r.setRenderTarget(target);
      }
    }
    function actorComparison(){
      const library=g.charTemplate.actorDetail;
      const target=r.getRenderTarget();
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      const image=new Uint8Array(w*h*4);
      const source=new Uint8Array(image.length);
      const tris=[];
      let tiers;
      try{
        for(const enabled of [false,true]){
          library.enabled=enabled;
          r.setRenderTarget(null);r.clear();r.info.reset();
          // Both images use the same shadow map and the same animated pose.
          s._botDrawFrame=g.frame;r.render(s,c);s._botDrawFrame=undefined;
          tris.push(r.info.render.triangles);
          gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,enabled?image:source);
        }
        tiers=[0,0,0];
        for(const b of g.bots){
          for(const model of [b.model,b.corpse])if(model?.root.visible && !model._occHidden){
            const i=model._geoLod?.level;
            if(i!==undefined)tiers[i]++;
          }
        }
      }finally{
        library.enabled=true;
        s._botDrawFrame=undefined;
        r.setRenderTarget(target);
      }
      let pixels=0,max=0,total=0,large=0;
      for(let i=0;i<image.length;i+=4){
        let peak=0;
        for(let j=i;j<i+3;j++){
          const e=Math.abs(image[j]-source[j]);
          peak=Math.max(peak,e);
          total+=e;
        }
        if(peak)pixels++;
        if(peak>=32)large++;
        max=Math.max(max,peak);
      }
      return {tris,tiers,pixels,large,max,mean:total/(w*h*3),gl:gl.getError()};
    }
    const held=g.input.down=new Set();
    let time=performance.now();
    for(let i=0;i<points.at(-1)*30&&g.match.state==='live';i++){
      held.clear();held.add('KeyW');
      if(i%390<150)held.add('ShiftLeft');
      if(i%640>510)held.add('KeyD');
      if(i%240>175)held.add('Mouse2');
      if(i%240>216)held.add('Mouse0');
      if(i%320===1)g.input.pressed.add('Space');
      if(i%333===2)g.input.pressed.add('KeyR');
      if(i%360===128)g.input.pressed.add('Digit2');
      if(i%360===193)g.input.pressed.add('Digit1');
      g.player.yaw+=.014+.009*Math.sin(i/30*.79);
      g.player.pitch=.14*Math.sin(i/30*.75);
      step.call(g,1/30);
      // Always rasterize the initial bake, even for a submissions run.
      if(submissions)draw(i>0);
      const sec=(i+1)/30;
      if(points.includes(sec)){
        // The dry submissions tracked dirty rectangles without writing
        // depth. Discard any stale pixels before recording a real frame.
        if(submissions)cache.writes.full=true;
        const entry={sec,...draw(false),fallen:g.bots.filter(b=>b.corpse).length,
          medians:submissions?{draws:median(draws),faces:median(faces),textures:median(uploads),buffers:median(buffers)}:undefined};
        if(detail)entry.actors=actorComparison();
        if(shadows)entry.pairs=[compare(0),compare(Math.PI)];
        console.log('checkpoint '+JSON.stringify(entry));
        samples.push(entry);
      }
      if(performance.now()-time>=4||i%12===11){await yieldTask();time=performance.now()}
    }
    g.paused=true;
    message.port1.close();message.port2.close();
    return {samples,map:g.mapId,features:R.features.name,shadow:R.features.shadow,bots:g.bots.length,
      fast:R.fastRender.enabled,build:g.level.shadowBuild,parts:g.charTemplate.actorDetail?.used,uses:g.charTemplate.actorShadows?.used,active:g.level.sun.castShadow};
  },{pose,points,shadows:values.shadows,submissions:values.submissions,moving:values.moving,detail:values.detail});
  const {samples,...settings}=result;
  console.log(settings);
  assert.deepEqual(errors,[]);
  assert.equal(result.map,values.map);
  assert.equal(result.fast,!values.stock);
  assert(result.bots>0);
  assert.equal(samples.length,points.length);
  for(const s of samples){
    assert.equal(s.gl,0);
    if(s.actors){assert.equal(s.actors.gl,0);assert(s.actors.tris[1]<=s.actors.tris[0])}
    for(const pair of s.pairs??[]){
      for(const view of Object.values(pair))assert.equal(view.gl,0);
      assert.equal(pair.visible.changed,0,'visibility changed the world image');
      assert.equal(pair.steady.buildings,0,'static geometry redrawn');
      assert.equal(pair.steady.bakes,pair.all.bakes);
      assert(pair.steady.calls<=pair.all.calls);
      assert.equal(pair.local.changed,pair.steady.changed);
    }
  }
}finally{
  await browser?.close();
  await server.close();
}
