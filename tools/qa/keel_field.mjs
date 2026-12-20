// Capture one side of an assembly and the route that approaches it.
// node tools/qa/keel_field.mjs ascent landing hoist walk --clay
// node tools/qa/keel_field.mjs --sheds
// node tools/qa/keel_field.mjs --freight
// node tools/qa/keel_field.mjs bank northCrown --dawn --mist --native=1080 --camera=mirrorless
// node tools/qa/keel_field.mjs --poses hose drive > /tmp/keel-poses.json
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cameraPose } from '../../src/world/MapViews.js';
import { nativeFrame } from './native_frame.mjs';
import { clayView } from './map_inspection.mjs';

const cameras = [
  ['ascent', 22.54,0,-22.42, 15.86,1.63,-21],
  ['landing', 10.67,3.4,-20.17, 17.44,.92,-21.76],
  ['nosing', 20.38,0,-23.21, 18.67,.41,-23.05, 64],
  ['hoist', -5.15,3.4,-22.75, -3.6,4.79,-21.35, 64],
  ['walk', -7.61,3.4,-21.58, 8,4.2,-21.94],
  ['back', .07,3.4,-19.05, -4.3,4.22,-17.24],
  ['ribStair', -9.38,0,-9.66, -9.25,2.77,-16.36],
  ['shelter', -1.77,0,-23.98, 2.83,1.46,-18.05],
  ['northExit', -39.3,0,-6.14, -32.15,2,-8.27],
  ['northTurn', -35.24,0,-4.96, -33.76,1.83,-6.34],
  ['southExit', 40.36,0,6.18, 32.41,1.82,7.57],
  ['rearGate', 34.83,0,5.35, 36.83,1.69,6.41],
  ['skid', -2,0,10.25, 8.41,1.62,11.56],
  ['fuel', -15.52,0,21.32, -16,1.57,19.49, 64],
  ['cabinet', -8.05,0,22.62, -9.35,1.73,21.12, 64],
  ['bay', 2.04,0,22.71, 2.77,2.7,29.89],
  ['trolley', 13.03,0,20.64, 1.55,4.14,21.9],
  ['dockTurn', 16.41,0,24.13, 21.29,1.52,25.69],
  ['millReturn', 23.64,0,22.81, 23.45,2.58,19.96],
  ['yard', 30.8,0,15.37, 16.23,2.4,19.77],
];
const outside = [
  ['eastBerth', 28.3,0,2, 36.3,3.5,-2],
  ['westBerth', -30.9,0,-1.2, -36.3,3.5,-10.95],
  ['shelfEnd', 24,0,-21, 34.85,4.86,-23.42],
  ['transferEnd', 30.4,0,18.9, 36.3,3,22],
  ['underTower', 16,0,6.3, 36.6,2,-11],
];
const freight = [
  ['eastLocks', 28.088,0,4.143, 25.913,1.56,3.423, 64],
  ['eastBlind', 17.65,0,.51, 20.069,1.51,1.38, 64],
  ['eastSide', 21.345,0,7.085, 22.55,1.354,3.684],
  ['westLocks', -17.97,0,-.622, -20.09,1.56,-1.36, 64],
  ['westBlind', -27.87,0,-4.141, -25.91,1.51,-3.423, 64],
  ['westSide', -21.35,0,-7.107, -22.55,1.354,-3.684],
];
const details = [
  ['locker', -40.1,0,-9.3, -39.56,1.3,-12.1, 64],
  ['diesel', -25.3,0,13.5, -25.3,1.325,15.18, 64],
  ['drive', 6.96,3.4,-22.02, 4.83,4.68,-21.98, 64],
  ['feeder', 6.78,0,22.98, 8.41,1.63,22.98, 64],
  ['grille', -5.3,0,-14.3, -3.4,1.93,-12.7, 64],
  ['shelf', .05,0,-25.68, 14.29,1.56,-26.96],
  ['platform', -2.36,3.4,-22.5, -7.2,5.78,-26.8, 64],
  ['serac', .6,0,-26.8, -6,2.1,-34],
  ['fissure', -13.45,4.56,-29, -5.13,9.6,-33.5],
  ['upperRib', -9.08,3.4,-17.45, -9.08,.5,-10.62],
  ['intake', 32.42,0,1.79, 36.29,2.17,2.42],
  ['shutter', 1.654,0,11.21, 4.57,1.86,12.57, 64],
  ['millEntry', .54,0,11.34, .08,1.84,14],
  ['reefer', 12.27,4.56,-30.94, 9.756,6.9,-30.1, 64],
  ['westHeader', -23.06,0,22, -20.57,3.96,22, 64],
  ['eastHeader', 17.06,0,22, 14.57,3.96,22, 64],
  ['underpass', 0,0,-26.64, 0,2.44,-24.90],
  ['hose', -39.31,0,1.16, -37.02,1.658,1.26, 64],
  ['bend', 10.49,0,9.31, 10.949,1.63,10.782],
  ['runway', -6.9,0,22.7, -10.4,5.72,22, 64],
];
// Named close inspections keep the usual route groups and their comparison
// counts unchanged. The original hose view crops the left half of the valve.
const instruments = [
  ['hoseAll', -39.31,0,1.16, -37.02,1.548,.727, 64],
  ['pressure', -37.88,0,.276, -37.1995,2.025,.276, 64],
  ['voltageWest', -8.55,0,22.54, -9.24,1.61,22.54, 64],
  ['rpmWest', -8.55,0,20.06, -9.24,1.61,20.06, 64],
  ['heater', -39.31,0,-2.04, -37.05,2.08,-2.43, 64],
];
// Isolate the outside knee, the lower strake and the rail where it
// passes the cooler. The shelf service leaves face the east approach.
const framing = [
  ['frameKnee', 10.67,3.4,-20.17, 3.6,7.52,-10.38, 38],
  ['lowerPlate', -13.2,0,-4.65, -9.62,2.14,-8.5, 72],
  ['railReturn', -9.05,0,-9.5, -7.755,.94,-11.18, 51],
  ['coolerDoors', 21.13,0,-24.42, 20,1.36,-26.77, 76],
];
// Compare the skyline behind the rib stair and check that both
// refrigeration panels and the doors have room on their load beds.
const bank = [
  ['bank', -9.12,3.4,-17.45, -9.12,10.65,-33.3, 84],
  ['northCrown', -9.38,0,-9.66, -19.86,14.82,-32.5, 49],
  ['westPad', -12.64,4.56,-29.61, -10.11,7.16,-29.53, 77],
  ['eastPad', 12.64,4.56,-29.61, 10.11,7.16,-29.53, 77],
  ['westSlot', -3.61,5.66,-27.14, -3.72,6.97,-29.95, 84],
  ['eastSlot', 3.61,5.66,-27.14, 3.72,6.97,-29.95, 84],
];
export const keelCameras = [...cameras,...outside,...details,...freight,...instruments,...framing,...bank];

function run(args) {
  const names = args.filter(k => !k.startsWith('--'));
  const sheds = args.includes('--sheds');
  const group = sheds ? outside : args.includes('--details') ? details
    : args.includes('--freight') ? freight : cameras;
  const poses = names.length ? names.map(name => {
    const pose = keelCameras.find(v => v[0] === name);
    if (!pose) throw Error('Unknown Keel view ' + name);
    return pose;
  }) : group;
  // map_photo.mjs --poses reads these metre coordinates and optional FOVs.
  // Keep the sunset camera separate as it follows the current sun vector.
  if (args.some(k => k.startsWith('--poses='))) throw Error('Use --poses and redirect stdout to a JSON file');
  if (args.includes('--poses')) {
    console.log(JSON.stringify({keel:poses}));
    return;
  }

  const weather = args.includes('--rain') ? 'rain' : args.includes('--mist') ? 'mist' : 'clear';
  const time = args.includes('--dawn') ? 'dawn' : args.includes('--dusk') ? 'dusk' : 'day';
  const views = poses.map(pose => {
    return { ...cameraPose(pose), frames:5,
      eval:'__game.ambience.time=0;__game.settings.fov='+(pose[7] ?? 95),
      read:'[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,__game.renderer.hdrExposure]',
    };
  });
  if (args.includes('--clay')) views.push(clayView(views[0]));
  if (sheds) {
    // Same camera placement and dusk sun as the sky review.
    views.push({ ...cameraPose(['sunset-gantry',16,0,6.3,-3,6,-6]), frames:4,
      eval:`{const g=__game;g.settings.timeOfDay='dusk';g.level.beginConditions();g.ambience.time=0;
        const s=g.level.sunDir;g.player.yaw=Math.atan2(-s.x,-s.z);g.player.pitch=Math.asin(s.y);}`,
      read:views[0].read,
    });
  }
  const job = {
    map:'keel', tag:sheds?'keelSheds':'keelField', match:false, w:sheds?960:1088, h:sheds?540:612,
    bootSettings:{ quality:args.includes('--low')?0:1, qualityAuto:false, adaptiveQuality:false,
      dynamicRes:false, upscaling:'off', upscalingAuto:false, fpsCounter:false },
    setup:`{const g=__game;g.menu.close();g.settings.timeOfDay='${time}';g.settings.weather='${weather}';g.level.beginConditions();}`,
    script:'__game.level.contactInfo', views,
  };
  nativeFrame(job,args);
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  run(process.argv.slice(2));
