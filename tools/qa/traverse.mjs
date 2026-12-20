// Gameplay captures with a fixed simulation clock. Set one starting position,
// then use look changes and normal gameplay inputs for the full take.
// node tools/qa/traverse.mjs checkin --stride=12
// node tools/qa/traverse.mjs range --width=1280 --quality=2
// node tools/qa/traverse.mjs breach --trace
// node tools/qa/traverse.mjs myWalk --file=./walk.json --trace
// ffmpeg -framerate 24 -i tools/qa/results/<id>/%04d.png -pix_fmt yuv420p take.mp4
import { execFileSync } from 'node:child_process';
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
  breach: { map:'depot', mode:'range', start:[14.1,.02,36,90,1], path:[
    [16,90,9.2],[14,90,9.2,ads],[9,90,9.2,ads,'Mouse0'],
    [14,90,9.2,ads],[14,90,5],[4,90,3,W],[22,146,0],
    [12,166,-2,W],[10,169,-3,W],[18,114,0],
  ] },
  vault: { map:'depot', mode:'range', start:[-29,.08,0,90,3], path:[
    [15,90,-9,W,'ShiftLeft'],[4,90,-11,W,'ShiftLeft','Space'],
    [16,90,-9,W,'ShiftLeft'],[11,90,3,W],[16,142,0],[14,150,-2,ads],
  ] },
  court: { map:'saffron', start:[-13.08,.02,3.52,-90,1], path:[
    [22,-82,3,W],[12,-73,-5,W],[21,-146,-15],[12,-170,-18],
    [12,-178,-16],[22,-85,2],[13,-41,11,W],[17,-28,16],[16,-26,34],[7,-25,38],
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
  arcade: { map:'saffron', start:[-14.2,.02,24,-90,2], path:[
    [23,-90,0,W], [18,-90,2,W], [10,-90,1], [17,-135,-5], [24,-80,3],
  ] },
  intake: { map:'caldera', start:[-41.33,.02,0,-31,5], path:[
    [20,-31,0,W],[11,-59,0,W],[10,-90,-2],[22,-90,0,W],[14,0,1],[27,0,1,W],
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
async function setup({ map, start, mode='explore', path }, fps, time, weather) {
  const g=window.__game, p=g.player, inp=g.input;
  g.menu.close();
  Object.assign(g.settings,{timeOfDay:time,weather,fov:95});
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
  const trace=[];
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
    if (!p.alive || g.paused || !g.started || g.recovery.blocked) throw Error('Interrupted traversal');
    trace.push({ frame:cursor, feet:p.position.toArray(), eye:g.renderer.camera.position.toArray(),
      stance:p.height, grounded:p.grounded, mantle:!!p.mantle, points:g.mode.range?.points,
      weapon:g.currentWeapon?.id, state:g.currentWeapon?.state, ammo:g.currentWeapon?.ammo,
      ads:g.currentWeapon?.adsT, panes:g.glass?.broken, exposure:g.renderer.hdrExposure,
      hand:g.currentWeapon && g.viewmodel.foregroundDay.point.toArray(),
      sun:g.currentWeapon && g.viewmodel._sunK, fill:g.currentWeapon && g.viewmodel._handSky });
    remaining--;
  };
  window.take={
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
      return {fps,trace,conditions:g.level.conditions};
    },
  };
}

const [name,...args]=process.argv.slice(2);
const options = Object.fromEntries(args.map(k=>k.slice(2).split('=')));
if (!/^[a-z][\w-]*$/i.test(name || '')) throw Error('Name the route');
const route = options.file ? JSON.parse(readFileSync(options.file, 'utf8')) : Object.hasOwn(routes,name) && routes[name];
if (!route) throw Error('Choose one of '+Object.keys(routes)+' or supply --file=walk.json');
if (!route.map || route.start?.length !== 5 || !route.start.every(Number.isFinite) ||
    !route.path?.length || !route.path.every(([n,y,p,...keys]) => Number.isInteger(n) && n > 0 &&
      Number.isFinite(y) && Number.isFinite(p) && keys.every(k => typeof k === 'string'))) {
  throw Error('Each route needs a map, [x,y,z,yaw,pitch] start and [frames,yaw,pitch,...keys] path steps');
}
const {stride='1',quality='1',width='960',fsr='off',time='day',weather='clear'}=options;
const trace = args.includes('--trace');
if (!Number.isInteger(+stride) || +stride<1) throw Error('Stride must be positive');
const count=route.path.reduce((n,[steps])=>n+steps,0);
const job={map:route.map,match:false,w:+width,h:Math.round(+width*9/16),tag:name+'Walk',
  bootSettings:{quality:+quality,qualityAuto:false,adaptiveQuality:false,dynamicRes:false,fpsCounter:false,
    upscaling:fsr,upscalingAuto:false},
  setup:'('+setup+')('+[route,fps,time,weather].map(x=>JSON.stringify(x)).join(',')+')',
  views:[],script:trace?'window.take.run()':'window.take.finish()'};
for(let frame=0;!trace && frame<count;frame+= +stride) {
  const frames=Math.min(+stride,count-frame);
  job.views.push({name:String(frame+frames).padStart(4,'0'),frames,eval:'window.take.advance('+frames+')'});
}
const dir=mkdtempSync(join(tmpdir(),'ironline-route-'));
try {
  const file=join(dir,'route.json');
  writeFileSync(file,JSON.stringify(job));
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','graphics',file,'--nowait'],{encoding:'utf8'}).trim());
} finally { rmSync(dir,{recursive:true,force:true}); }
