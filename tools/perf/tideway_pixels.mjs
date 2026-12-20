// Run after npm run build. Compare two fresh browser contexts, including
// the level's very first capture. A mid-game geometry switch would miss
// errors that are specific to setup, first use or a reflection camera.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { inspection } from '../qa/map_inspection.mjs';

const {values} = parseArgs({options:{
  dist:{type:'string',default:'dist'}, out:{type:'string'},
  width:{type:'string',default:'1920'}, quality:{type:'string',default:'2'},
  views:{type:'string',default:'hall,tram,walk,coffee,tramdoors,lifeboats,ferry,canopy'},
  zoom:{type:'boolean',default:true}, scalar:{type:'boolean'}, triangles:{type:'boolean'},
},allowNegative:true});
const width = Number(values.width), height = width*9/16, quality = Number(values.quality);
assert(Number.isInteger(height) && width>=320 && width<=3840);
assert([0,1,2,3].includes(quality));
const poses = [...views.tideway, ...inspection.tideway, ['canopy',0,.03,-14.6,0,3,-18]].map(cameraPose);
const samples = values.views ? values.views.split(',').map(name=>{
  const pose = poses.find(p=>p.name===name);
  assert(pose, 'Unknown camera '+name);
  return pose;
}) : [];
if (values.zoom) samples.push(...samples.map(p=>({...p, zoom:3.75, name:p.name+'-zoom'})));
if (values.out) await mkdir(values.out,{recursive:true});

async function capture(browser, url, paged) {
  const page = await browser.newPage({viewport:{width:512,height:288}});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error' && /WebGL|THREE|shader/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(({quality,triangles,scalar})=>{
    window.__qaSkipRender=true;
    window.__qaFixedDt=0;
    let seed=55699;
    Math.random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed/4294967296;};
    if (scalar) {
      const load=window.fetch;
      window.fetch=(url,...args)=>/PageIndices[^/]*[.]wasm/.test(String(url))
        ? Promise.resolve(new Response(null,{status:503})) : load(url,...args);
    }
    localStorage.setItem('ironline.settings', JSON.stringify({
      quality, qualityAuto:false, adaptiveQuality:false, upscalingAuto:false, renderScale:1,
      dynamicRes:false, upscaling:'off', fastRender:true, fastRenderTriangles:!!triangles, botCount:11,
    }));
  }, {quality,scalar:values.scalar,triangles:values.triangles});
  url.searchParams.set('meshpages',String(+paged));
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__game?.menu || document.getElementById('recovery-detail'),null,{timeout:900000});
  const state = await page.evaluate(async()=>{
    const g=window.__game;
    if (!g.menu) throw Error('Game failed during load');
    const cells=await window.__probeCache.readProbes(g);
    const images=await Promise.all(cells.map(bytes=>new Promise((resolve,reject)=>{
      const f=new FileReader();
      f.onload=()=>resolve(f.result.split(',')[1]);
      f.onerror=reject;
      f.readAsDataURL(new Blob([bytes]));
    })));
    // Stop the simulation between WebGL captures, including paused weather.
    g.update=()=>{};
    g.menu.close();
    g.paused=true;
    g.level.beginConditions();
    g.pvs.disable();
    // Asset completion order changes the global RNG before the rain is
    // built. Keep all the weather draws, with identical particle locations.
    const weather=g.ambience.weather;
    let seed=87821;
    for (const obj of [weather.rain,weather.motes,weather.embers,weather.splashes]) {
      const attr=obj?.geometry?.attributes.iSeed;
      if (!attr) continue;
      const stride=attr.isInstancedBufferAttribute ? 4 : 16;
      for (let i=0; i<attr.array.length; i+=stride) {
        for (let j=0; j<4; j++) attr.array[i+j]=(seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
        for (let j=4; j<stride; j+=4) attr.array.copyWithin(i+j,i,i+4);
      }
      attr.needsUpdate=true;
    }
    return {pages:g.level.pageStats,glass:g.glass.depthStats,roof:!!g.ambience.weather.roofTarget,images};
  });
  const {images,...stats}=state;
  console.log(paged?'Paged':'Original',stats);
  assert.equal(images.length,8);
  assert.equal(stats.glass.panes,353);
  assert(stats.roof);
  if (paged) {
    assert(stats.pages?.meshes, 'Page worker did not run');
    assert(!stats.pages.error,stats.pages.error);
    if (values.scalar) assert(!stats.pages.arena);
  } else assert(!stats.pages);
  const frames = new Map(images.map((image,i)=>['probe-'+i+'.rgbe',Buffer.from(image,'base64')]));
  if (samples.length) {
    // Low caps the output pixel ratio at .75 even with scaling disabled.
    // Size the viewport to give the requested render, then check the GL buffer.
    const ratio=await page.evaluate(()=>window.__game.renderer.renderer.getPixelRatio());
    await page.setViewportSize({width:Math.ceil(width/ratio),height:Math.ceil(height/ratio)});
    for (const [i,pose] of samples.entries()) {
      const {data,...info}=await page.evaluate(({pose,prime})=>{
        const R=window.__game.renderer, r=R.renderer, c=R.camera;
        R.resize();
        c.position.set(...pose.pos);
        c.position.y+=1.65;
        c.rotation.set(pose.pitch,pose.yaw,0,'YXZ');
        c.zoom=pose.zoom ?? 1;
        c.updateProjectionMatrix();
        c.updateMatrixWorld(true);
        const gl=r.getContext();
        if (prime) R.render(0,0,false,0,1);
        r.info.reset();
        R.render(0,0,false,0,1);
        const data=gl.canvas.toDataURL('image/png').split(',')[1];
        if (gl.isContextLost() || gl.getError()) throw Error('WebGL error');
        return {data,w:gl.drawingBufferWidth,h:gl.drawingBufferHeight,triangles:r.info.render.triangles};
      },{pose,prime:i===0});
      assert.equal(info.w,width);
      assert.equal(info.h,height);
      console.log(pose.name,info);
      const png=Buffer.from(data,'base64');
      assert(png.length > 4096);
      frames.set(pose.name+'.png',png);
    }
  }
  if (values.out) for (const [name,data] of frames)
    await writeFile(join(values.out,(paged?'pages-':'original-')+name),data);
  await page.close();
  assert.deepEqual(errors,[]);
  return frames;
}

const server=await preview({build:{outDir:values.dist},preview:{host:'127.0.0.1',port:5199}});
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM ?? process.env.QA_CHROMIUM,
    args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required','--disable-dev-shm-usage']});
  const url=new URL('?map=tideway',server.resolvedUrls.local[0]);
  const original=await capture(browser,url,false);
  const pages=await capture(browser,url,true);
  const differences=[];
  for (const [name,bytes] of original) if (!bytes.equals(pages.get(name))) differences.push(name);
  assert.deepEqual(differences,[], 'Unexpected changes in '+differences.join(', '));
  console.log('Identical reflection cells and PNGs',original.size);
} finally {
  await browser?.close();
  await server.close();
}
