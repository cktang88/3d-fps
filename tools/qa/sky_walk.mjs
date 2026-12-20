// Check the actual clouds, solar disc and reflected light through five
// weather changes. node tools/qa/sky_walk.mjs keel [--track] [--width=960]
import { execFileSync } from 'node:child_process';
import { cameraPose,views } from '../../src/world/MapViews.js';
import { inspection,joins } from './map_inspection.mjs';

const [map,...args]=process.argv.slice(2);
const names={keel:['ice','gantry'],depot:['eastBay','southeast'],caldera:['entry','transfer'],
  orchard:['pressCourt','chateau'],saffron:['tower','arcTurn']};
if (!Object.hasOwn(names,map)) throw Error('Expected a daylight map');
const width=Number(args.find(a=>a.startsWith('--width='))?.split('=')[1]??960);
const track=args.includes('--track');
const poses=[...inspection[map],...joins[map],...(views[map]??[])];
const shot=[];
for(const [time,weather,label] of [
  ['day','clear','noon'],['dawn','clear','sunrise'],['dusk','clear','sunset'],
  ['dusk','rain','storm'],['day','mist','fog'],['day','clear','repeat']
]) {
  for(const [i,name] of names[map].entries()) {
    const cam=cameraPose(poses.find(p=>p[0]===name));
    const follow=track && i===1;
    shot.push({...cam, name:label+'-'+name, frames:4, eval:`{
      const g=__game;
      Object.assign(g.settings,{timeOfDay:'${time}',weather:'${weather}'});
      g.level.beginConditions();
      g.ambience.time=0;
      const s=g.level.sunDir;
      if (${follow}) {
        g.player.yaw=Math.atan2(-s.x,-s.z);
        g.player.pitch=Math.asin(s.y);
      }
    }`, read:`({
      profile:__game.level.skyLibrary?.kind, sky:__game.renderer.scene.environment?.uuid,
      same:__game.renderer.scene.environment===__game.renderer.viewScene.environment,
      rotation:__game.renderer.scene.environmentRotation.y, sun:__game.level.sunDir.toArray(),
      camera:__game.renderer.camera.position.toArray(), open:__game.player.canStand(),
      exposure:__game.renderer.hdrExposure, textures:__game.renderer.renderer.info.memory.textures
    })`});
  }
}
const job={map, tag:map+'Skies', w:width, h:Math.round(width*9/16), match:false,
  bootSettings:{quality:1,qualityAuto:false,adaptiveQuality:false,dynamicRes:false,upscaling:'off',upscalingAuto:false,fpsCounter:false},
  setup:"__game.menu.close();__game.settings.fov=95;if(!__game.level.skyLibrary)throw Error('Missing sky library')",
  views:shot,script:'__game.level.contactInfo'};
console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','graphics',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
