// node tools/qa/caldera_field.mjs [westCold westBranch ...] [--service] [--clay] [--glass] [--native=1080]
// Keep the route decisions and the equipment labels in the same capture.
import { execFileSync } from 'node:child_process';
import { cameraPose } from '../../src/world/MapViews.js';
import { clayView } from './map_inspection.mjs';
import { nativeFrame } from './native_frame.mjs';

const locations = [
  ['westCold', -35.75,0,-5.63, -30.55,1.9,-6.8],
  ['westHot', -34.65,0,5.73, -30.55,1.87,6.89],
  ['eastCold', 35.55,0,-5.78, 30.55,1.88,-6.82],
  ['eastHot', 34.36,0,5.63, 30.55,1.87,6.89],
  ['westBranch', -32.05,0,-6.36, -30.55,1.88,-7.01],
  ['relayEdge', -31.71,0,-11.19, -30.49,2.26,-8.74],
  ['approach', -31.55,0,-7.11, -31.66,1.84,-18.34],
  ['galleryTurn', -31.49,0,-11.15, -26.13,2.07,-12.08],
  ['turbineTurn', 31.68,0,.11, 25.36,2.34,0],
  ['pumpTurn', -31.63,0,-18.29, -30.45,1.9,-19.08],
  ['sideHall', 4.53,0,-11.27, 0,1.58,-8.17],
  ['returnHall', -2.45,0,12.08, -10,1.9,8.64],
  ['southCabinet', -24,0,29.55, -24,1.42,30.85],
  ['exhaust', 10.09,0,22.17, 7.33,2.13,22.25],
  ['exhaustEdge', 8.57,0,20, 7.31,3.45,22.72],
  ['rearValve', 4.71,0,20.43, 5.68,1.39,19.87],
  ['nearChiller', -19,0,-21.2, -16.96,2.1,-20.78],
  ['highGrating', -9,3.6,-10, -4,5.8,-2],
];
const serviceViews = [
  ['westReverse',-31.69,0,-15.97,-31.19,2.825,-11.19],
  ['galleryEntry',-31.56,0,-12.89,-21.83,1.93,-12.47],
  ['galleryStairs',-24.82,0,-11.43,-17.01,2.49,-10.26],
  ['galleryLock',0,0,-10.49,0,2.864,-8.65],
  ['toCold',-31.54,0,-17,-31.16,2.324,-23.18],
  ['toBoiler',31.71,0,17.53,31.25,2.374,23.18],
  ['switchRoom',-19.31,0,.42,-22.61,1.78,0],
  ['relayFace',-27.39,0,-7.36,-29.29,1.73,-7.87],
  ['obliqueFeeder',-27.84,0,-9.26,-29.32,1.74,-8.05],
  ['openRelay',26.61,0,-19.91,29.236,1.648,-19.97],
  ['ladder',11.75,0,3.97,7.12,3.61,3.33],
  ['terminal',10.24,.02,-2.1,6.6,2,0],
  ['brackets',-8.6,3.6,-9.67,-5.57,9.17,-2.38],
  ['steamHangers',-8.6,3.6,-9.67,-5,8.37,-6.1],
  ['boilerShoes',8.57,0,20,12,4.4,16.99],
  ['controller',9.201,0,24.31,7.35,1.64,24.694],
  ['cooler',-16.88,0,-22.52,-17.18,2.06,-20.78],
  ['drainPot',-17.81,0,-22.23,-17.58,.393,-20.929],
  ['returnSeat',8.974,0,23.764,7.36,1.098,23.94],
];
const args = process.argv.slice(2);
const names = args.filter(k => !k.startsWith('--'));
const zoom = new Set(['terminal','westBranch','southCabinet','nearChiller','rearValve',
  'relayFace','obliqueFeeder','brackets','steamHangers','boilerShoes','controller','cooler','drainPot','returnSeat']);
const defaults = args.includes('--service') ? serviceViews : locations;
const sequence = names.length ? names : defaults.map(c => c[0]);
const prone = new Set(['drainPot','returnSeat']);
const setPosture = sequence.some(name => prone.has(name));
const views = sequence.map(name => {
  const pose = [...locations,...serviceViews].find(c => c[0] === name);
  if (!pose) throw Error('Unknown Caldera view ' + name);
  const low = prone.has(name);
  const eye = low ? .52:1.65;
  const aim = pose.slice();
  aim[5] += 1.65-eye;
  const posture = setPosture ?
    `{const p=__game.player;p.prone=p.crouching=${low};p.eyeHeight.x=p.eyeHeight.target=${eye};p.eyeHeight.v=0;}`:'';
  return {
    ...cameraPose(aim), frames:5,
    eval:posture+'__game.ambience.time=0;__game.settings.fov='+(zoom.has(name)?64:95),
    read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions]',
  };
});
if (args.includes('--clay')) views.push(clayView(views[0]));
if (args.includes('--glass')) {
  // Shoot the same pane from both sides with a fixed rifle. Keep the
  // camera centered on the break between shots and on the return trip.
  views.length=0;
  const gallery=[8.6,3.6,-9.67], trench=[9,0,-23];
  const target=[8.790625,9.315,-14];
  for(const [name,p,action] of [
    ['galleryIntact',gallery,0],['galleryCrack',gallery,1],['galleryOpen',gallery,2],
    ['reverseOpen',trench,0],['trenchIntact',trench,-1],['trenchOpen',trench,3],['returnOpen',gallery,0],
  ]) {
    const fire=`{
      const g=__game, from=g.player.position.clone(), aim=from.clone().set(${target});
      from.y+=1.65;
      const dir=aim.clone().sub(from).normalize(), d=aim.distanceTo(from)+.8;
      const rifle={id:'qa',velocity:900,penetration:1,damage:[30,22],range:[20,40],headMult:1};
      if (${action}<0) g.glass.reset();
      for(let i=0;i<${action};i++) {
        const b=g.ballistics.fire(g.player,from,dir,rifle);
        for(let j=0;j<20 && g.ballistics.bullets.includes(b);j++) g.ballistics.update(1/60);
      }
      window.calderaShot=[g.glass.broken,!g.ballistics._worldHit(from,dir,d),
        g.physics.lineOfSight(from,from.clone().addScaledVector(dir,d))];
    }`;
    views.push({
      ...cameraPose([name,...p,...target]),frames:4,
      eval:'__game.ambience.time=0;__game.settings.fov='+(p===gallery?66:52)+';'+fire,
      read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,calderaShot]',
    });
  }
}
const job = {
  map:'caldera', tag:'calderaField', w:1088, h:612, match:false,
  bootSettings: {quality:1,qualityAuto:false,adaptiveQuality:false,fpsCounter:false,
    dynamicRes:false,upscaling:'off',upscalingAuto:false},
  setup:"{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  script:'__game.level.contactInfo', views,
};
nativeFrame(job,args);
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'], {encoding:'utf8'}).trim());
