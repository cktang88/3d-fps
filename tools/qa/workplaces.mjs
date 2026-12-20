// Inspect each room from the approach, the working side and the way out.
// node tools/qa/workplaces.mjs depot [counter clerk ...] [--rain] [--clay] [--native=1080|2160]
// node tools/qa/workplaces.mjs tideway --overlap  (offline)
import { execFileSync } from 'node:child_process';
import { cameraPose } from '../../src/world/MapViews.js';
import { nativeFrame } from './native_frame.mjs';
import { clayView } from './map_inspection.mjs';

const cameras = {
  saffron: [
    ['bellAscent',1.04,0,-12.82, -.25,1.65,-17.96,80],
    ['cisternWest',-19.95,0,-22.58, -14.46,1.5,-22.65,86],
    ['bathShutter',-12.19,2.8*12/17,-20.08, -17.19,1.91,-20.42,62],
    ['bellGully',.92,0,-12.87, 1.80,.02,-13.86,61],
    ['bellTreads',-.81,0,-12.96, -1.42,.72,-15.06,71],
  ],
  tideway: [
    ['rackSaddle',11.96,0,-10.57,11.32,.946,-10.83,32],
    ['rackBrake',12.14,0,-11.97,11.35,.693,-11.568,33],
    ['rackRight',13.16,0,-11.07,11.42,.68,-11.12,65],
    ['rackLock',10.30,0,-10.61,11.37,.79,-11.04,42],
    ['rackChain',12.67,0,-11.80,11.469,.312,-10.82,44],
    ['fare',30.56,0,3.47,32.427,1.1,3.47,49],
    ['serviceSlip',31.18,0,-3.51,32.427,1.08,-3.54,42],
    ['lobbyTicket',35.24,0,-10.38,35.25,1.1,-12.46,55],
    ['caseTicket',-2.56,0,3.57,-1.81,1.1,5.26,57],
    ['payReader',34.47,0,11.81,33.30,1.09,11.799,42],
    ['ringFront',10.35,0,-22.53,9.237,1.264,-21.80,68],
    ['ringBracket',-10.18,0,-22.53,-9.237,1.49,-21.80,49],
    ['lifeRing',10.64,0,-22.53,9.25,1.27,-21.80,52],
    ['quayDoor',4.63,0,-15.12,6.15,1.28,-18,66],
    ['capRail',5.50,3,-19.11,7.48,3.95,-17.48,56],
    ['gully',-1.2,0,20.93, -1,.01,22.76],
    ['trench',-1.5,0,20.48, -1.92,.02,22.66],
    ['case',-.9,.25,16.3, -2.052,1.61,15.7],
    ['caseLow',-.9,.25,16.3, -2.052,1.61,15.7],
    ['caseFace',-.81,.25,16.09, -2.052,1.66,15.77],
    ['checkout', -22.42,.12,24.07, -22.66,1.25,25.6],
    // Look through the existing windows from both the raised platform
    // and the lower pavement. The wide views include the entrance.
    ['washRows', -29.26,.12,24.09, -29.22,1.20,27.60,69],
    ['washWide', -28.46,.12,23.92, -28.55,1.35,27.60,95],
    ['noodlePass', -11.42,.25,23.98, -11.95,1.47,27.98,69],
    ['noodleWide', -10.14,.25,23.48, -10.94,1.47,27.26,95],
    // Aim through the grill window at the mirrored east tram doors.
    ['grillGlass', 28,.12,24.84, 17.9,1.38,28.55,54],
    ['grillChiller',24.30,.12,24.12,23.15,1.22,27.73,52],
    ['grillCounter',26,.12,24.16,26,1.14,27.10,66],
    ['grillWells',26.82,.12,24.79,27.67,1.06,27.06,55],
    ['grillHot',30.53,.12,24.75,30.95,1.57,28.65,61],
    ['frontages', -7.62,.25,23.52, -5.15,2.37,25.39],
    ['booth', -29.95,0,16.48, -32.56,1.53,15.42],
    ['newsDoor', 5.93,0,5.22, 7.38,1.38,7.6],
    ['newsRegister', 7.65,0,5.87, 9.7,1.16,7.12],
    ['newsRack', 6.14,0,7.03, 6.58,.68,8.36],
    ['newsPages', 6.14,0,7.03, 6.55,1.05,8.37,60],
    ['newsTill', 8.58,0,5.05, 9.66,1.09,7.10,36],
    ['newsTurn', 9.95,0,4.25, 7.58,1.53,7.46],
    ['newsFront', 3.99,0,3.15, 8.01,2.34,7.1],
    ['luggage', -17.53,0,3.94, -15.25,2.11,5.4],
    ['lockerPay', -16.10,0,4.84, -15.205,1.49,5.54,44],
    ['lockerTurn', -17.39,0,4.36, -13.69,1.18,7.35,62],
    ['titles', 6.14,0,7.03, 6.60,1.32,9.52,38],
    ['chiller', 8.18,0,5.50, 10.87,1.56,8.56,44],
    ['chargers', 9.81,0,4.22, 11.28,1.14,5.87,44],
    ['transfer', -26,0,-23.5, -34.6,7.8,-29.9],
    ['assistance', -1.74,0,-3.46, -1.22,1.46,-5.56],
    ['lowBay', -3.13,0,-4.08, -3.02,.91,-5.56],
    ['leaflets', 1.93,0,-4.15, 1.85,.82,-5.24],
    ['portPhone', .26,0,-6.59, .09,1.23,-5.64],
    ['kneeRoom', 2.76,0,-7.37, 1.03,.626,-5.93],
    ['assistQueue', -3.61,0,-2.48, -.63,1.62,-5.54],
    ['duty', -1.71,0,-6.95, -1.62,1.306,-5.67],
    ['agent', 1.95,0,-7.48, .8,1.165,-5.713],
    ['egress', 3.03,0,-7.12, 4.62,1.39,-6.548],
    ['sliders', -6.41,0,-4.81, -7.91,1.572,-7.22],
    ['arrival', -16.69,0,-.96, -16.66,1.81,-3.127],
    ['arrivalTurn', -13.2,0,.7, -16.66,2.1,-3.13],
    ['changes', -17.12,0,-6.69, -17.45,1.54,-4.43],
    ['sales', -15.14,0,-6.01, -15.73,1.38,-4.4],
    ['counterEnd', -14.1,0,-5.47, -16.03,1.5,-3.99],
    ['staff', 3.24,0,-6.08, 4.62,1.3,-6.55],
    ['ticketWindow', 7.61,0,-3.49, 7.3,1.31,-5.5],
    ['staffTurn', -19.29,0,-5.17, -18.75,1.39,-3.89],
    ['departures', -5.5,0,.09, -.285,4.05,0],
    ['machines', -1.57,0,3.38, -1.56,1.36,5.26],
    ['espresso', -8.18,0,4.14, -9.1,1.33,6.48],
    ['cafeDoor', -3.25,0,6.43, -4.62,1.47,6.53],
    ['cafe', -7.34,0,4.08, -7.14,1.5,5.73],
    ['till', -8.2,0,4.41, -8.34,1.43,5.5],
    ['menu', -1.98,0,4.47, -1.98,1.52,5.25],
    ['interchange', 1.56,0,3.28, 1.61,1.78,5.26],
    ['eastClockIn', 12.7,0,1.06, 15,3.94,0],
    ['eastClockOut', 18.15,0,-.67, 15,3.94,0],
    ['westClockIn', -12.7,0,-1.06, -15,3.94,0],
    ['westClockOut', -18.15,0,.67, -15,3.94,0],
  ],
  depot: [
    ['parcelBoard', 33.62,.04,32.45, 31.83,1.94,32.399],
    ['parcelExit', 35,.04,36.16, 38,2.54,34.15],
    ['parcelTurn', 39.01,0,34.22, 31.84,2,34.26],
    ['files', -12.6,.06,35.79, -12.15,1.34,37.23],
    ['notices', 5.6,.06,36.37, 5.78,1.77,37.98],
    ['briefing', -9.67,3.4,40.14, -9.69,4.22,40.94],
    ['topLanding', 7.78,3.4,41.73, 4.55,4.9,38],
    ['stairLamp', 7.9,.22,33.5, 7.86,4.5,39.84],
    ['entrances', .5,0,22.4, 1.1,2.55,31.72],
    ['canopy', -4.94,0,29.02, -2.4,2.58,31.7],
    ['counter', -2.35,.06,33.6, .38,1.3,35.4],
    ['checkin', .48,.06,33.9, .65,1.22,35.4],
    ['clerk', 1.53,.06,36.66, .56,1.2,35.44],
    ['wayOut', 3.8,.06,36.7, 1.2,1.94,32],
    ['dispatch', -9.3,.06,33.09, -9.2,1.11,34.45],
    ['records', -11.45,.06,39.22, -11.3,1.015,40.7],
    ['lodgment', -.24,.06,36.29, -.02,1.182,35.49],
    ['scanStation', .7,.06,36.26, .685,1.423,35.26],
    ['monitor', -9.29,.06,33.5, -9.23,1.158,34.46],
    ['monitorSide', -7.851,.06,33.78, -9.23,1.158,34.46],
    ['monitorSeated', -9.29,.06,33.5, -9.23,1.158,34.46],
    ['printing', 1.65,.06,40.09, 1.65,1.01,41.23],
    ['control', .52,3.4,34.7, .58,4.48,35.75],
    ['radio', 2.04,3.4,34.71, 2.24,4.27,35.62],
    ['logbook', 2.95,3.4,34.62, 2.79,4.19,35.49],
    ['handover', 1.75,3.4,40.26, 1.02,4.3,41.04],
    ['power', -10.62,.06,34.51, -9.87,.64,34.53],
    ['cup', -8.35,.06,33.49, -8.57,.941,34.21],
    ['driverCopy', -.28,.06,34.18, .004,1.07,35.26],
    ['staffAccess', -1.23,.06,36.59, 2.44,2.16,37.92],
    ['shipping', 2.25,.06,39.75, 1.32,1.16,41.1],
    ['upstairs', -8.4,3.4,39.55, -9.7,4.67,41],
    ['stairDoor', 3.92,0,28.33, 5.7,2.22,32],
    ['backDoor', -6,0,49.5, -9.5,2.2,44],
  ],
};

const [map,...args] = process.argv.slice(2);
if (!cameras[map]) throw Error('Expected one of ' + Object.keys(cameras));
const names = args.filter(a => !a.startsWith('--'));
if (args.includes('--overlap')) {
  const { loadMap } = await import('./depot_fixture.mjs');
  const { scan } = await import('./map_overlap.mjs');
  const { MOVE, Player } = await import('../../src/game/Player.js');
  const { Vector3 } = await import('three');
  const game = await loadMap(map), player = new Player(game), eyes = new Map();
  const poses = names.length ? names.map(name => {
    const v = cameras[map].find(c => c[0] === name);
    if (!v) throw Error('Unknown view ' + name);
    return v;
  }) : cameras[map];
  try {
    for (const [name,x,y,z] of poses) {
      player.spawn(new Vector3(x,y+.03,z),0);
      if (!player.canStand()) throw Error(name+' is inside a collider');
      for (const h of [MOVE.eyeStand, MOVE.eyeCrouch, MOVE.eyeProne, 1.18])
        eyes.set(name+'/'+h,new Vector3(x,y+h+.02,z));
    }
    const hits = scan(game.level, eyes, true);
    console.log(map, eyes.size, 'eye samples,', hits.length, 'visible coplanar pairs');
    for (const hit of hits.slice(0,20)) console.log(...hit);
    if (hits.length) process.exitCode = 1;
  } finally {
    game.physics.world.free();
  }
  process.exit(process.exitCode ?? 0);
}
const weather = args.includes('--rain') ? 'rain' : 'clear';
const fov=args.includes('--zoom')?60:95;
const views = (names.length ? names : cameras[map].map(v => v[0])).map(name => {
  const v = cameras[map].find(c => c[0] === name);
  if (!v) throw Error('Unknown view ' + name);
  // The player stands on the same floor in both case studies. Lower the
  // eye for the second exposure to check legibility from a seated height.
  const h=name==='caseLow' || name==='monitorSeated'?1.18:1.65;
  const pose=cameraPose(v);
  if (h!==1.65) pose.pitch=Math.atan2(v[5]-v[2]-h,Math.hypot(v[1]-v[4],v[3]-v[6]));
  return { ...pose, frames: 6,
    eval: '__game.ambience.time=0;__game.settings.fov='+(v[7] ?? fov)+';__game.player.eyeHeight.x=__game.player.eyeHeight.target='+h,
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
nativeFrame(job, args);
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
