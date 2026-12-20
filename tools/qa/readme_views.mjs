// With the QA runner started, use node tools/qa/readme_views.mjs [map ...].
// Save the player's actual pose and settings with each screenshot, including menus.
import { execFileSync } from 'node:child_process';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { inspection, joins } from './map_inspection.mjs';
import { nativeFrame } from './native_frame.mjs';
import { addFastRenderCheck } from '../perf/tideway_frames.mjs';

const at = (list, name) => cameraPose(list.find(v => v[0] === name));
const conditions = (time, weather) => `{
  const g=__game;
  g.settings.timeOfDay='${time}';
  g.settings.weather='${weather}';
  g.level.beginConditions();
}`;
const routes = {
  depot: [
    { ...at(inspection.depot,'warehouse'), name:'craneHall', frames:6 },
    { ...at(inspection.depot,'southeast'), name:'eastYard', frames:6 },
    { name:'range', startMatch:'range', sim:1.8, frames:6 },
    { name:'sights', ads:true, frames:9 },
    { name:'lower', shot:false, frames:8 },
    { name:'inspect', keys:['KeyI'], frames:14 },
    // Give the opening banner time to fade. Stand on the hall floor,
    // then on the catwalk overlooking the same racks.
    { ...at(inspection.depot,'warehouse'), startMatch:'control', sim:4.25, frames:8 },
    { ...cameraPose(['catwalk',0,4,-46,4,1.55,-34]), frames:8 },
    // The west side is a solid blast wall. Look over the eastern parapet.
    { ...cameraPose(['bridge',34.5,2.85,4.55,44,2.25,-.8]), frames:8 },
    { ...cameraPose(['walkway',34.5,2.85,5.27,35.2,4.23,-6]), frames:8 },
    { ...cameraPose(['courtyard',0,0,0,10,2.1,6]), frames:8 },
    { ...at(joins.depot,'westBay'), name:'receiving', frames:8 },
    { ...cameraPose(['office',-2.4,0,25.4,2,4.31,35]), eval:conditions('dawn','clear'), frames:10 },
    { ...at(inspection.depot,'southeast'), eval:conditions('dusk','rain'), frames:12 },
  ],
  saffron: [
    { ...at(views.saffron,'arcade'), frames:6 },
    { ...at(views.saffron,'tower'), frames:6 },
    ...[['dawn','clear'],['day','mist'],['dusk','rain']].map(([time,weather]) => ({
      name:time, pos:[-9,.05,4], yaw:-1.16, pitch:.08, frames:10, eval:conditions(time,weather),
    })),
  ],
  orchard: [
    { ...at(views.orchard,'chateau'), frames:6 },
    { ...at(views.orchard,'arbour'), frames:6 },
    { ...at(joins.orchard,'pressCourt'), name:'explore', startMatch:'explore', frames:10, sim:1.4 },
    { name:'explore-pause', eval:'__game.input.onLockChange(false)', frames:5 },
  ],
  caldera: [
    { ...at(views.caldera,'gallery'), frames:6 },
    { ...at(views.caldera,'turbines'), frames:6 },
    { ...at(views.caldera,'entry'), frames:6 },
  ],
  tideway: [
    { ...at(views.tideway,'hall'), frames:6 },
    { ...at(views.tideway,'tram'), frames:6 },
    { ...at(views.tideway,'walk'), eval:conditions('dusk','clear'), frames:10 },
    { ...at(views.tideway,'ferry'), frames:6 },
  ],
  keel: [
    { ...at(views.keel,'ribs'), frames:6 },
    { ...at(views.keel,'gantry'), frames:6 },
    { ...at(views.keel,'ice'), frames:6 },
  ],
};
const args=process.argv.slice(2).filter(k=>k!=='--fast-render');
for(const map of (args.length ? args : Object.keys(routes))) {
  if(!Object.hasOwn(routes,map)) throw Error('Unknown README scene '+map);
  const job={
    map, tag:'readme'+map, match:false,
    bootSettings:{ qualityAuto:false, upscalingAuto:false, adaptiveQuality:false, fpsCounter:false,
      fov:95, botCount:3, timeOfDay:'day', weather:'clear' },
    setup:'__game.menu.close();__game.level.beginConditions()',
    views:routes[map].map(v=>({...v,read:`(()=>{
      const g=__game, r=g.renderer;
      return {eye:r.camera.position.toArray(),mode:g.mode?.key,clear:g.player.canStand(),
        weapon:g.currentWeapon?.stats?.name,ads:g.currentWeapon?.adsT,profile:g.settings.cameraProfile,
        conditions:g.level.conditions,menu:g.menu.isOpen,internal:r.internalSize,output:r.outputSize};
    })()`})),
  };
  nativeFrame(job,['--camera=action','--native=1080']);
  if(map==='tideway' && process.argv.includes('--fast-render')) addFastRenderCheck(job);
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
}
