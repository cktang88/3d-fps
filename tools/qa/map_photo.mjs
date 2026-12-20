// node tools/qa/map_photo.mjs keel [westSpawn winch ...] [--clay] [--default] [--joins | --study]
import {execFileSync} from 'node:child_process';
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
const defaults=study?studies[map]:walls?joins[map].map(v=>v[0]):['westSpawn','eastSpawn',...routes[map]];
if(map==='tideway')cameras.push(['ferryStep',-19.55,0,-15,0,5,-37]);
if(map==='depot')cameras.push(['cartons',3.5,0,-33.9,1.75,1.77,-32]);
const sequence=(names.length?names:defaults).map(name=>{
  const pose=cameras.find(v=>v[0]===name);
  const team=['westSpawn','eastSpawn'].indexOf(name);
  if(team<0&&!pose)throw Error('Missing camera '+name);
  const spawn=team<0?'':`{const g=__game,p=g.player,s=g.level.spawns[${team}][${team ? 2:5}];
   p.position.copy(s.pos);p.position.y+=.02;p.velocity.set(0,0,0);p._syncBody();p.yaw=s.yaw;p.pitch=.025;}`;
  return {...(pose?cameraPose(pose):{name}),frames:walls?5:8,
    eval:spawn+'__game.ambience.time=0;__game.settings.fov=95',
    read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions]'};
});
if(args.includes('--clay'))sequence.push(clayView(sequence[0]));
const job={map,tag:map+(walls?'Joins':'Photo'),w:walls?832:1088,h:walls?468:612,match:false,
  bootSettings:{quality:1,qualityAuto:false,adaptiveQuality:false,fpsCounter:false,dynamicRes:false,upscaling:'off',upscalingAuto:false},
  setup:args.includes("--default")?"__game.menu.close()":"{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  views:sequence};
console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
