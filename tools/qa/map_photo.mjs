// node tools/qa/map_photo.mjs keel [westSpawn winch ...] [--clay] [--default] [--joins | --study] [--native=1080|2160]
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {views,cameraPose} from '../../src/world/MapViews.js';
import {clayView,inspection,joins} from './map_inspection.mjs';
const [map,...args]=process.argv.slice(2);
const routes={
  depot:['warehouse','eastcourt','office','officedesk','southeast','rear'],
  caldera:['turbines','gallery','boiler','drum','ravine','eastcold'],
  saffron:['tower','stalls','arcade','souk','alley','terrace'],
  keel:['ribs','ridge','gantry','hall','winch','ice'],
  tideway:['hall','walk','tram','kiosk','ferryStep','underpass'],
  orchard:['chateau','loft','arbour','press','harvest','cellar']
};
if(!routes[map]) throw Error('Expected a map id');
const names=args.filter(k=>!k.startsWith('--'));
const native=Number(args.find(k=>k.startsWith('--native='))?.split('=')[1] ?? 0);
if(![0,1080,2160].includes(native))throw Error('Expected a native height of 1080 or 2160');
// Match the four frames in docs/maps/studies. Keep the reference camera
// first, followed by the approaches that reveal gaps and false openings.
const studies={
  depot:['eastBay','westBay','dispatch','repair'],
  caldera:['ravine','intake','transfer','boilerReturn'],
  orchard:['pressCourt','vineFront','entry','eastTurn'],
  tideway:['ticketoffice','ticketexit','uppertransfer','westticket'],
  keel:['crew','deckentry','annex','ridge'],
  saffron:['arcTurn','coveredArcade','westBend','teamCourt']
};
const study=args.includes('--study');
const walls=study||args.includes('--joins');
const cameras=walls?[...joins[map]]:[...(views[map]??[]),...inspection[map]];
const surveyFile=args.find(k=>k.startsWith('--poses='))?.slice(8);
if(surveyFile)cameras.unshift(...JSON.parse(readFileSync(surveyFile,'utf8'))[map]);
const defaults=study?studies[map]:walls?joins[map].map(v=>v[0]):['westSpawn','eastSpawn',...routes[map]];
if(map==='tideway')cameras.push(['ferryStep',-19.55,0,-15,0,5,-37]);
if(map==='depot')cameras.push(['cartons',3.5,0,-33.9,1.75,1.77,-32],
  ['cargo',36.1,0,11.74,35.62,1.9,14.1],['cargoEnd',38.51,0,14.18,36,1.33,15],
  ['seal',37.16,0,15.5,36,1.01,15.4],['inside',26,0,-13.96,26.4,1.59,-9.15],
  ['control',54.49,0,-1.01,57.47,1.42,-1.46],['westPanel',-55.06,0,-0.33,-53.61,1.46,-2.06],
  ['handover',-8.14,0,35.36,-9,1.11,34.52]);
const sequence=(names.length?names:defaults).map(name=>{
  const pose=cameras.find(v=>v[0]===name);
  const team=['westSpawn','eastSpawn'].indexOf(name);
  if(team<0&&!pose)throw Error('Missing camera '+name);
  const spawn=team<0?'':`{const g=__game,p=g.player,s=g.level.spawns[${team}][${team ? 2:5}];
   p.position.copy(s.pos);p.position.y+=.02;p.velocity.set(0,0,0);p._syncBody();p.yaw=s.yaw;p.pitch=.025;}`;
  return {...(pose?cameraPose(pose):{name}),frames:walls?5:8,
    eval:spawn+'__game.ambience.time=0;__game.settings.fov='+Number(pose?.[7]??95),
    read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,__game.renderer.internalSize,__game.renderer.outputSize]'};
});
if(args.includes('--clay'))sequence.push(clayView(sequence[0]));
const job={map,tag:map+(walls?'Joins':'Photo'),w:walls?832:1088,h:walls?468:612,match:false,
  bootSettings:{quality:1,qualityAuto:false,adaptiveQuality:false,fpsCounter:false,dynamicRes:false,upscaling:'off',upscalingAuto:false},
  setup:args.includes("--default")?"__game.menu.close()":"{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  views:sequence};
if(native){
  job.tag+=native;
  job.w=native*16/9;
  job.h=native;
  Object.assign(job.bootSettings,{quality:2,renderScale:1,dynamicRes:false,upscaling:'off'});
  // Never mistake a larger output canvas or an upscaled capture for native detail.
  for (const v of job.views) if(v.read) v.read=`(()=>{
    const r=__game.renderer;
    if(r.upscaling!=='off'||[r.outputSize,r.internalSize].some(s=>s.w!==${job.w}||s.h!==${job.h}))
      throw Error('Native-resolution check failed');
    return ${v.read};
  })()`;
}
console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
