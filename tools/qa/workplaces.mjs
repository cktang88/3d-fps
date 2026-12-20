// Inspect each room from the approach, the working side and the way out.
// node tools/qa/workplaces.mjs depot [counter clerk ...] [--rain] [--clay]
import { execFileSync } from 'node:child_process';
import { cameraPose } from '../../src/world/MapViews.js';
import { clayView } from './map_inspection.mjs';

const cameras = {
  tideway: [
    ['arrival', -16.69,0,-1.46, -16.66,1.81,-3.127],
    ['arrivalTurn', -13.2,0,.7, -16.66,2.1,-3.13],
    ['sales', -17.12,0,-6.69, -17.45,1.54,-4.43],
    ['changes', -15.14,0,-6.01, -15.73,1.38,-4.4],
    ['counterEnd', -13.54,0,-5.18, -16.03,1.5,-3.99],
    ['staff', 8.21,0,-8.97, 7.55,1.23,-6.4],
    ['ticketWindow', 7.61,0,-3.49, 7.3,1.31,-5.5],
    ['staffTurn', 3.47,0,-7.47, 7.19,1.27,-5.82],
    ['departures', -5.5,0,.09, -.285,4.05,0],
    ['machines', -1.57,0,3.38, -1.56,1.36,5.26],
    ['menu', -1.98,0,4.47, -1.98,1.52,5.25],
    ['interchange', 1.56,0,3.28, 1.61,1.78,5.26],
    ['eastClockIn', 11.45,0,0, 15,3.94,0],
    ['eastClockOut', 18.15,0,-.67, 15,3.94,0],
    ['westClockIn', -11.45,0,0, -15,3.94,0],
    ['westClockOut', -18.15,0,.67, -15,3.94,0],
  ],
  depot: [
    ['parcelBoard', 33.62,.04,32.45, 31.83,1.94,32.399],
    ['parcelExit', 35,.04,36.16, 38,2.54,34.15],
    ['parcelTurn', 39.01,0,34.22, 31.84,2,34.26],
    ['files', -12.6,.06,35.79, -12.15,1.34,37.23],
    ['notices', 5.6,.06,36.37, 5.78,1.77,37.98],
    ['briefing', -9.67,3.4,40.3, -9.69,4.22,40.94],
    ['topLanding', 7.78,3.4,41.73, 4.55,4.9,38],
    ['stairLamp', 7.9,.22,33.5, 7.86,4.5,39.84],
    ['entrances', .5,0,22.4, 1.1,2.55,32],
    ['canopy', -5.1,0,29.1, -2.4,2.58,31.7],
    ['counter', -2.35,.06,33.6, .38,1.3,35.4],
    ['checkin', .48,.06,33.9, .65,1.22,35.4],
    ['clerk', 1.53,.06,36.66, .56,1.2,35.44],
    ['wayOut', 3.8,.06,36.7, 1.2,1.94,32],
    ['dispatch', -9.3,.06,33.09, -9.2,1.11,34.45],
    ['records', -11.45,.06,39.22, -11.3,1.015,40.7],
    ['lodgment', -.24,.06,36.29, -.02,1.182,35.49],
    ['scanStation', .7,.06,36.26, .685,1.423,35.26],
    ['monitor', -9.29,.06,33.58, -9.23,1.158,34.46],
    ['printing', 1.65,.06,40.09, 1.65,1.01,41.23],
    ['control', .52,3.4,34.7, .58,4.48,35.75],
    ['shipping', 2.25,.06,39.75, 1.32,1.16,41.1],
    ['upstairs', -8.4,3.4,39.55, -9.7,4.67,41],
    ['stairDoor', 4.48,0,26.65, 5.7,2.22,32],
    ['backDoor', -6,0,49.5, -9.5,2.2,44],
  ],
};

const [map,...args] = process.argv.slice(2);
if (!cameras[map]) throw Error('Expected one of ' + Object.keys(cameras));
const names = args.filter(a => !a.startsWith('--'));
const weather = args.includes('--rain') ? 'rain' : 'clear';
const fov=args.includes('--zoom')?60:95;
const views = (names.length ? names : cameras[map].map(v => v[0])).map(name => {
  const v = cameras[map].find(c => c[0] === name);
  if (!v) throw Error('Unknown view ' + name);
  return { ...cameraPose(v), frames: 6,
    eval: '__game.ambience.time=0;__game.settings.fov='+fov,
    read: '[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,__game.renderer.hdrExposure]' };
});
if (args.includes('--pair')) {
  const pairs=views.flatMap(v=>[0,1].map(on=>({...v,name:v.name+(on?'-lit':'-base'),
    eval:v.eval+';__game.level.lighting.contacts.uContactGain.value='+on})));
  views.splice(0,views.length,...pairs);
}
if (args.includes('--clay')) views.push(clayView(views[0]));
const job = { map, tag: map+'Work', w: 1088, h: 612, match: false,
  bootSettings: { quality:1, qualityAuto:false, adaptiveQuality:false, fpsCounter:false, dynamicRes:false, upscaling:'off', upscalingAuto:false },
  setup: `{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='${weather}';g.level.beginConditions()}`,
  script:'__game.level.contactInfo',views };
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
