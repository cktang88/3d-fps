// Save before/after pairs with the same sun, ambient clock, projection and camera.
import { execFileSync } from 'node:child_process';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';
const poses = [
  ['westSpawn',-31.78,0,2.55,-26.66,2,5.37],
  ['eastSpawn',31.78,0,-2.55,26.66,2,-5.37],
  ['teamCourt',-31.87,0,-6.86,-29.52,2,3.66],
  ['westExit',-25.02,0,14.65,-16.4,2.1,12.8],
  ['grapevine', -9,0,14.8, -8.5,2.1,13.3,72],
  ['vineReverse',-10.8,0,11.8,-8.4,1.75,13.23,78],
  ['olive', -2.53,0,5.8, -4.77,3.5,2.78,78],
  ...[...views.orchard,...inspection.orchard].filter(v=>['arbour','chateau','loft','harvest','eastloft','cellar','arbourend'].includes(v[0])),
];
const only = process.argv.slice(2);
const job = {
  map:'orchard', tag:'orchardPhoto', w:1088, h:612, match:false,
  bootSettings:{quality:1,qualityAuto:false,adaptiveQuality:false,dynamicRes:false,upscaling:'off',upscalingAuto:false,fpsCounter:false},
  setup:"{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  views:poses.filter(([k])=>!only.length||only.includes(k)).map(v=>({
    ...cameraPose(v), frames:10,
    eval:'__game.ambience.time=0; __game.settings.fov='+(v[7]||95),
    read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions]',
  })),
};
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
