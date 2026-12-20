// Gameplay captures with a fixed simulation clock. Set one starting position,
// then use look changes and normal gameplay inputs for the full take.
// node tools/qa/traverse.mjs checkin --stride=12
// node tools/qa/traverse.mjs range --width=1280 --quality=2
// node tools/qa/traverse.mjs range --width=960 --height=320 --frames=8,20,23,24,60
// node tools/qa/traverse.mjs breach --fsr=balanced --vm=output --optic=holo
// node tools/qa/traverse.mjs range --camera=action --no-shutter
// node tools/qa/traverse.mjs breach --trace
// node tools/qa/traverse.mjs sunlight --time=day --weather=clear --trace
// node tools/qa/traverse.mjs myWalk --file=./walk.json --trace
// ffmpeg -framerate 24 -i tools/qa/results/<id>/%04d.png -pix_fmt yuv420p take.mp4
import { execFileSync } from 'node:child_process';
import { cameraProfiles, defaultCamera } from '../../src/render/CameraProfiles.js';
import { ATTACHMENTS, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fps = 24;
const W = 'KeyW', ads = 'Mouse2';
const routes = {
  // Segment duration in simulation frames, final yaw and pitch in degrees,
  // followed by the held keys. Interpolate the look, keep foot motion physical.
  threshold: { map:'depot', mode:'range', start:[-17.93,.02,35.5,-90,4], path:[
    [15,-90,0,W],[8,-90,-2,W],[10,-90,0,ads],[16,-90,-3,W,ads],
    [9,-90,-1,W],[15,-168,-8],[21,-270,3],[8,-270,3,ads],
    [1,-270,3,ads,'Mouse0'], [8,-270,0],[1,-270,0,'KeyR'],
    [31,-270,-2,W],[18,-260,8],
  ] },
  sunlight: { map:'depot', mode:'range', start:[15.8,.02,42,90,4], path:[
    [17,90,1,W],[19,90,-1,W],[19,90,-2,W],[6,90,0],
    [23,4,4],[19,-90,4],[16,-90,2,W],[29,-90,0,W],[9,-92,-5],
  ] },
  breach: { map:'depot', mode:'range', start:[14.1,.02,36,90,1], path:[
    [16,90,9.2],[14,90,9.2,ads],[9,90,9.2,ads,'Mouse0'],
    [14,90,9.2,ads],[14,90,5],[4,90,3,W],[22,146,0],
    [12,166,-2,W],[10,169,-3,W],[18,114,0],
  ] },
  vault: { map:'depot', mode:'range', start:[-29,.08,0,90,3], path:[
    [17,90,-9,W,'ShiftLeft'],[4,90,-11,W,'ShiftLeft','Space'],
    [16,90,-9,W,'ShiftLeft'],[18,90,0,W,'ShiftLeft'],[5,90,-5,W],[1,90,-5,'KeyV'],
    [12,90,-7],[19,142,0],[14,150,-2,ads],
  ] },
  court: { map:'saffron', start:[-13.08,.02,3.52,-90,1], path:[
    [22,-82,3,W],[12,-73,-5,W],[21,-149,-22],[12,-165,-26],
    [12,-180,-25],[22,-85,2],[13,-41,11,W],[17,-28,16],[16,-26,34],[7,-25,38],
  ] },
  cistern: { map:'saffron', start:[6.38,.02,-5.7,0,5], path:[
    [37,0,4,W],[12,-6,14],[9,-5,19],[21,90,3],[32,90,1,W],
    [20,1,14],[42,2,16,W],[12,2,-3,W],[12,1,-7],
  ] },
  smoke: { map:'depot', mode:'range', start:[14.1,.02,36,90,-2], path:[
    [12,90,-3],[7,90,8,ads],[7,90,8,ads,'Mouse0'],[12,90,6],
    [8,90,-6],[1,90,-6,'KeyH'],[19,90,-5],[15,90,4,W],
    // The throw comes back off the wall below the stair window. Follow
    // the bounce, look at the plume from clear air, then walk through it.
    [22,264,-14],[13,270,-7],[17,270,0],[46,270,0,W],[11,258,1,W],
  ] },
  stairwell: { map:'depot', mode:'range', start:[14.1,.02,36,90,-2], path:[
    [12,90,-3],[7,90,8,ads],[7,90,8,ads,'Mouse0'],[12,90,6],
    [8,90,4],[1,90,4,'KeyH'],[19,90,6],[12,90,11,W],
    [14,90,18],[30,90,21],[20,84,19],
  ] },
  encounter: { map:'depot', mode:'control', start:[43.5,.02,8,-45,1], path:[
    [14,-45,0],[19,-63,0,'KeyA'],[13,-95,1,ads],[8,-99,0,ads,'Mouse0'],
    [10,-104,-2,ads],[9,-104,0,ads,'Mouse0'],[19,-99,0,'KeyD'],
    [19,-105,-3],[14,-81,2],[14,-73,1,ads],
  ] },
  inspection: { map:'depot', mode:'range', start:[-17.93,.02,35.5,-90,4], path:[
    [12,-90,2,W],[1,-90,2,W,'KeyI'],[32,-90,-1,W],[19,-128,0],
    [19,-174,-3],[13,-180,-1],[19,-112,-1],
  ] },
  checkin: { map:'depot', start:[-2.4,.02,25.4,180,9], path:[
    [22,180,11,W], [21,180,-1,W], [4,180,-1],
    [16,242,-6], [12,252,-11,W], [12,247,-14], [22,207,-4],
  ] },
  dispatch: { map:'depot', start:[-2.4,.02,25.4,180,9], path:[
    [22,180,11,W], [24,180,-1,W], [6,180,-1],
    [16,124,-6], [11,114,-10,W], [12,116,-9], [22,56,-6],
  ] },
  stairs: { map:'depot', start:[8,.07,32.55,180,18], path:[
    [46,180,20,W], [8,180,4,W], [20,132,0], [16,100,-3,W], [16,90,-4],
  ] },
  range: { map:'depot', mode:'range', path:[
    [12,0,0],[10,0,0,ads],[2,0,0,ads,'Mouse0'],[11,0,0,ads],
    [12,7.27,4.4,ads],[2,7.27,4.4,ads,'Mouse0'],[10,7.27,4.4,ads],
    [9,5,1],[1,5,1,'KeyR'],[40,0,-3],[16,0,0],
    [1,0,0,'Digit2'],[19,0,0],[1,0,0,'KeyF'],[14,0,0],
  ] },
  cellar: { map:'orchard', start:[-.42,.02,-4.1,0,3], path:[
    [37,0,0,W],[14,0,-4,W],[8,0,-4],[22,60,7],[20,87,0,W],[10,89,-2],
  ] },
  cooperage: { map:'orchard', start:[-.55,.02,-4.1,0,3], path:[
    [24,0,4,W],[6,0,0,W],[25,58,-26,W],[9,53,-31],
    [18,0,-8],[12,0,-4,W],[11,-6,-16],[8,-8,-41],
  ] },
  press: { map:'orchard', start:[4.4,.02,.94,174,16], path:[
    [9,174,10,W],[12,174,4],[11,198,4,'KeyD','AltLeft'],[11,225,-4,'KeyD','AltLeft'],
    [10,251,-14,'KeyD','AltLeft'],[11,278,-18,'KeyD','AltLeft'],
    [9,302,-24,'KeyD','AltLeft'],[7,313,-26,'KeyD','AltLeft'],[13,308,-41],[12,303,-56],
  ] },
  arcade: { map:'saffron', start:[-14.2,.02,24,-90,2], path:[
    [23,-90,0,W], [18,-90,2,W], [10,-90,1], [17,-135,-5], [24,-80,3],
  ] },
  intake: { map:'caldera', start:[-41.33,.02,0,-31,5], path:[
    [20,-31,0,W],[11,-59,0,W],[10,-90,-2],[30,-90,0,W],[14,0,1],
    [39,0,1,W],[12,-90,2],[26,-90,2,W],
    [9,-112,10,W],[32,-112,17,W],[11,-90,19,W],[45,-90,6,W],[20,-172,-11],
  ] },
  ice: { map:'keel', start:[23,.02,-21,90,15], path:[
    [19,90,16,W],[32,90,19,W],[23,90,4,W],[14,63,0,W],[18,10,-7],
  ] },
  tram: { map:'tideway', start:[-7.3,.27,18.35,180,-6], path:[
    [34,180,2,W,'AltLeft'],[17,90,-3],
    [37,90,-8,W,'AltLeft'],[40,90,1,W,'AltLeft'],[36,90,6,W,'AltLeft'],
    [20,180,0],[27,180,-4,W,'AltLeft'],[19,242,6],
  ] },
  ticket: { map:'tideway', start:[-25,.02,-8.18,-100,5], path:[
    [22,-100,0,W],[12,-100,0,W],[19,-127,4],[15,-127,-1,W],[15,-87,0],
  ] },
};

// Executed in the QA page. Ignore refresh callbacks between screenshots so
// software rasterization, readbacks and encoder speed cannot advance play.
async function setup({ map, start, mode='explore', path }, fps, time, weather, setRangeSky) {
  const g=window.__game, p=g.player, inp=g.input;
  g.menu.close();
  Object.assign(g.settings,{timeOfDay:time,weather,fov:95});
  // The gallery preserves the sky from the preceding visit. Leave that
  // path intact unless the capture requests particular conditions.
  if (mode==='range' && setRangeSky) g.level.beginConditions();
  await g.startMatch(mode);
  g.paused=false;
  if (g.level.mapId!==map || g.mode.key!==mode) throw Error('Unexpected map or game mode');
  const rad=Math.PI/180;
  if (start) {
    p.position.fromArray(start);
    p.velocity.set(0,0,0);
    p.yaw=start[3]*rad;
    p.pitch=start[4]*rad;
    p._syncBody();
  }
  window.__qaSkipRender=true;
  for(let i=0;i<14;i++) g.update(1/fps);
  const queue=[];
  let y0=p.yaw, p0=p.pitch;
  for(const [frames,yaw,pitch,...keys] of path) {
    for(let i=1;i<=frames;i++) {
      const t=i/frames, ease=t*t*(3-2*t);
      queue.push({yaw:y0+(yaw*rad-y0)*ease,pitch:p0+(pitch*rad-p0)*ease,keys});
    }
    y0=yaw*rad; p0=pitch*rad;
  }
  let cursor=0, held=[], remaining=0;
  const update=g.update.bind(g);
  const trace=[], impacts=[];
  const impact=g.effects.impact;
  g.effects.impact=function(point,normal,surface,...rest) {
    impacts.push({frame:cursor,point:point.toArray(),surface});
    return impact.call(this,point,normal,surface,...rest);
  };
  g.update=() => {
    if(!remaining) return;
    const cmd=queue[cursor++];
    inp.down.clear(); inp.pressed.clear(); inp.released.clear();
    for(const k of held) if(!cmd.keys.includes(k)) inp.released.add(k);
    for(const k of cmd.keys) {
      inp.down.add(k);
      if(!held.includes(k)) inp.pressed.add(k);
    }
    held=cmd.keys;
    p.yaw=cmd.yaw; p.pitch=cmd.pitch;
    update(1/fps);
    if ((!p.alive && !g.bots.length) || g.paused || !g.started || g.recovery.blocked) throw Error('Interrupted traversal');
    trace.push({ frame:cursor, feet:p.position.toArray(), eye:g.renderer.camera.position.toArray(),
      stance:p.height, grounded:p.grounded, mantle:!!p.mantle, climb:p.mantle?.type, points:g.mode.range?.points,
      weapon:g.currentWeapon?.id, state:g.currentWeapon?.state, ammo:g.currentWeapon?.ammo,
      sensor:!window.__qaSkipRender ? {turn:g.renderer.lens.shutter.rotation.toArray(),
        meter:g.renderer.renderer.toneMappingExposure, field:g.renderer.grade.uniforms.get('useCameraField').value} : undefined,
      hp:p.health, smokes:g.smokes, grenades:g.grenades,
      throws:g.grenadeObjs.length ? g.grenadeObjs.map(o=>[o.smoke,o.bounces,...o.mesh.position.toArray()]) : undefined,
      clouds:g.smoke.clouds.length ? g.smoke.clouds.map(c=>[c.age,c.radius,c.density,...c.center.toArray()]) : undefined,
      roster:g.bots.length?g.bots.map(b=>[b.team,b.health,...b.position.toArray()]):undefined,
      ads:g.currentWeapon?.adsT, panes:g.glass?.broken, exposure:g.renderer.hdrExposure,
      hand:g.currentWeapon && g.viewmodel.foregroundDay.point.toArray(),
      sun:g.currentWeapon && g.viewmodel._sunK, fill:g.currentWeapon && g.viewmodel._handSky });
    remaining--;
  };
  window.take={
    firstDraw() {
      // The compositor has a shorter deadline than a large cold shader
      // compile in software. Pay that cost once before the screenshot.
      const gl=g.renderer.renderer.getContext();
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
      if (gl.isContextLost()) throw Error('Context lost during the first traversal draw');
      return cursor;
    },
    run() {
      this.advance(queue.length);
      while(remaining) g.update(1/fps);
      return this.finish();
    },
    advance(n) {
      if (remaining) throw Error('Missing simulation frames');
      remaining=n;
    },
    finish() {
      if (remaining || cursor!==queue.length) throw Error('Incomplete traversal');
      g.update=update;
      g.effects.impact=impact;
      const r=g.renderer;
      return {fps,trace,impacts,conditions:g.level.conditions ?? 'preview',sunDir:g.level.sunDir.toArray(),
        camera:{profile:g.settings.cameraProfile, shutter:g.settings.cameraShutter, response:r.grade.uniforms.get('cameraResponse').value.toArray(),
          fsr:r.fsrPass.enabled, output:!!(r.fsrPass.enabled&&r.fsrPass.viewmodel&&!r.viewPass.enabled),
          size:[r.renderer.domElement.width,r.renderer.domElement.height]}};
    },
  };
}

const [name,...args]=process.argv.slice(2);
const options = Object.fromEntries(args.map(k=>k.slice(2).split('=')));
if (!/^[a-z][\w-]*$/i.test(name || '')) throw Error('Name the route');
const route = options.file ? JSON.parse(readFileSync(options.file, 'utf8')) : Object.hasOwn(routes,name) && routes[name];
if (!route) throw Error('Choose one of '+Object.keys(routes)+' or supply --file=walk.json');
// The gallery has its own start. Other shots declare a five-value pose.
const validStart = route.start == null ? route.mode==='range' :
  Array.isArray(route.start) && route.start.length===5 && route.start.every(Number.isFinite);
if (!route.map || !validStart ||
    !route.path?.length || !route.path.every(([n,y,p,...keys]) => Number.isInteger(n) && n > 0 &&
      Number.isFinite(y) && Number.isFinite(p) && keys.every(k => typeof k === 'string'))) {
  throw Error('Each route needs a map, [x,y,z,yaw,pitch] start and [frames,yaw,pitch,...keys] path steps');
}
const {stride='1',quality='1',width='960',height=Math.round(+width*9/16),fsr='off',time='day',weather='clear',vm='internal',optic}=options;
const camera = options.camera ?? defaultCamera;
if (!Object.hasOwn(cameraProfiles,camera)) throw Error('Unknown camera profile');
const trace = args.includes('--trace');
if (!Number.isInteger(+stride) || +stride<1) throw Error('Stride must be positive');
if (!['off','quality','balanced','performance'].includes(fsr) || !['output','internal'].includes(vm))
  throw Error('Choose a fixed upscaling mode and internal or output viewmodel');
if (![+width,+height].every(n=>Number.isInteger(n)&&n>0)) throw Error('Invalid capture dimensions');
if (optic && (!WEAPONS.m4.attachments.includes(optic)||ATTACHMENTS[optic]?.slot!=='optic'))
  throw Error('Expected an M4 optic');
const count=route.path.reduce((n,[steps])=>n+steps,0);
const job={map:route.map,match:false,w:+width,h:+height,tag:name+'Walk',
  bootSettings:{quality:+quality,qualityAuto:false,adaptiveQuality:false,dynamicRes:false,fpsCounter:false,
    upscaling:fsr,upscalingAuto:false,fsrViewmodel:vm,cameraProfile:camera,
    // Sparse screenshots skip intermediate draws. Their rotation delta
    // spans multiple simulation steps, so do not treat it as a shutter.
    cameraShutter:!trace && +stride===1 && !options.frames && !args.includes('--no-shutter'),
    loadout:{primary:'m4',secondary:'p226',attachments:optic?{m4:{optic}}:{}}},
  setup:'('+setup+')('+[route,fps,time,weather,'time' in options || 'weather' in options].map(x=>JSON.stringify(x)).join(',')+')',
  views:[],script:trace?'window.take.run()':'window.take.finish()'};
const ends=options.frames?.split(',').map(Number) ?? [];
if (ends.length && ends.some((n,i)=>!Number.isInteger(n)||n<1||n>count||(i>0&&n<=ends[i-1])))
  throw Error('Use increasing frame numbers between 1 and '+count);
if (!ends.length) for(let end=+stride;end<count;end+=+stride) ends.push(end);
if (ends.at(-1)!==count) ends.push(count);
// Software rendering can take seconds per submitted frame. Keep the
// existing deadline for trace-only jobs and sparse validation poses.
if (!trace && ends.length>50) job.timeoutS=Math.max(900,180+ends.length*20);
let cursor=0;
if (!trace) for (const end of ends) {
  const frames=end-cursor;
  job.views.push({name:String(end).padStart(4,'0'),frames,eval:'window.take.advance('+frames+')',
    read:cursor===0 ? 'window.take.firstDraw()' : undefined});
  cursor=end;
}
const dir=mkdtempSync(join(tmpdir(),'ironline-route-'));
try {
  const file=join(dir,'route.json');
  writeFileSync(file,JSON.stringify(job));
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','graphics',file,'--nowait'],{encoding:'utf8'}).trim());
} finally { rmSync(dir,{recursive:true,force:true}); }
