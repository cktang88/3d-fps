// node tools/qa/orchard_work.mjs [bin stamp ...] [--clay] [--rain] [--low] [--glass-cost] [--native=2160]
// Each position is the player's feet. Last coordinate is horizontal FOV.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cameraPose } from '../../src/world/MapViews.js';
import { clayView } from './map_inspection.mjs';
import { nativeFrame } from './native_frame.mjs';

const cameras = [
  ['bin', 0,0,-12.09, 0,1.27,-17.54, 95],
  ['stamp', -2.76,0,-15.07, -3.2,1.11,-17.4, 64],
  ['rackEnd', 5.98,0,-15.14, 3.81,1.52,-17.41, 75],
  ['inside', 0,0,-16.71, 2.55,1.34,-13.06, 95],
  ['vault', -1.53,0,-2.11, -.13,2.16,-8.2, 88],
  ['flight', 20.56,0,-15.62, 13.26,2.62,-13.28, 90],
  ['landing', -9.32,3,-12.63, -17.85,1.39,-12.94, 92],
  ['terrace', 1.14,3,-12.34, 4.15,4.28,-14.55, 76],
  ['turn', -30.39,0,-.19, -26.66,2.29,0, 95],
  ['deliveries', 20.2,0,16.97, 16.32,1.79,16.46, 95],
  ['tuns', 12.25,0,29.64, 12.44,2.42,24.3, 95],
  ['workshop', 6.13,0,19.17, 8.72,1.67,20.62, 95],
  ['basket', 2.1,0,7.46, 3.88,1.73,4.91, 88],
  ['pressHandle', 5.24,0,2.48, 4.17,2.62,4.97, 69],
  ['tap', 2.01,0,6.12, 3.23,.619,5.77, 62],
  ['pour', -3.18,0,16.54, -3.84,1.22,18.04, 65],
  ['host', -4.8,0,19.055, -4.04,1.22,17.93, 95],
];
const details = [
  ['stairRest',14.51,1.5,-14.05, 12.05,2.65,-13,78],
  ['oakReturn',-18.85,0,-12.77, -17.76,.985,-13.04,51],
  ['stoneEdge',18.58,0,-14.01, 16.83,.75,-14.11,66],
  ['postFeet',-18.74,0,-11.96, -17.49,.451,-11.74,79],
  ['gateSide',16.14,0,-16.86, 14.14,1.34,-13.15,91],
  ['grip', 4.43,0,3.084, 4.31,1.409,3.737, 73],
  ['wheel', 2.1,0,7.46, 4,1.839,5, 68],
  ['spindle', 5.24,0,2.48, 4,2.62,5, 59],
  // Keep repeatable views of the former sign locations after their removal.
  ['plan', -30.39,0,-.19, -27.042,1.563,0, 72],
  ['arrow', -27.5,0,-5.07, -23.821,1.87,-6.6, 86],
  ['cellarPlate', -.5,0,.136, 0,3.518,-5.27, 74],
  ['ledger', -2.36,0,-16.78, -2.54,.902,-17.54, 70],
  ['hose', 4.8,0,-16.81, 4.74,1.245,-17.64, 74],
  ['cradle', 5.793,0,-14.09, 4.1,.52,-15.2, 76],
  ['riser', 17.48,0,2.125, 18.86,1.29,2.015, 72],
  ['wires', 21.88,0,2.516, 20.139,2.02,3.84, 95],
  ['private', 11.212,0,11.99, 10.92,1.39,14.06, 95],
  ['bung', -3.95,0,-14.23, -4,.78,-15.32, 59],
  ['cases', -3.08,0,-16.78, -2.64,1.27,-17.56, 77],
  ['tray', -5.72,3,-13.033, -4.51,4.426,-14.57, 60],
  ['ratchet', 4.43,0,3.084, 4.04,1.822,4.84, 55],
  ['pawl', 5.2,0,3.51, 4.098,1.829,4.815, 45],
  ['pail', 2.31,0,6.627, 3,.271,6.113, 54],
  ['glass', -4,0,16.884, -4.514,1.218,17.79, 52],
  ['bureau', 28.28,0,-1.08, 33,1.887,.22, 98],
  ['welcome', -29.4,0,3.42, -32.9,1.553,0, 91],
  ['pier', 10.36,0,-15.618, 9.04,1.792,-17.85, 84],
  ['ridgeline', 8.06,3,-11.18, 15.67,5.986,-23.2, 87],
  ['hatch', 10.035,0,26.857, 10.842,1.31,25.187, 57],
  ['draw', 14.97,0,27.21, 14.628,1.17,25.397, 68],
  ['tunSide', 8.31,0,24.77, 10.842,1.719,24.26, 95],
  ['drain', 11.477,0,26.51, 10.842,.604,25.509, 67],
  ['iron', 2.934,3,-14.621, 4.3,3.75,-14.53, 78],
  ['puncheon', 2.67,0,-15.165, 1.5,.688,-15.514, 74],
  ['deck', -.94,3,-12.82, 0,3.006,-13.417, 55],
];
export const orchardCameras = [...cameras,...details];

// Movement paths use ground plan coordinates [x,z,y] with an optional
// floor height. Walking the path is independent of the camera's gaze.
export const orchardRoutes = {
  welcome:[[-31.78,0],[-30.15,2.51],[-26.82,5.36],[-24.88,5.36]],
  office:[[31.78,0],[31.78,-3.23],[27,-5.33],[24.88,-5.33]],
  behind:[[-6.72,15.54],[-6.69,18.76],[-6.57,19.053],[-4.8,19.055],[-2.65,19.057],[-1.39,19.047],[-.38,18.845],[-.14,15.53]],
  gate:[[-31.78,2.55],[-29.42,3.847],[-26.82,5.33],[-25.11,5.62],[-25.11,12.5],[-24,14.6],[-18,15.68],[-12.91,15.68],[-12,15],[-8,15],[-4,16.19]],
  delivery:[[18.65,16.3],[18.65,21.1],[17.3,24.2],[16.38,26.65],[12.35,27.22],[8.21,26.91],[6.7,24.675],[6.71,18.2],[6.21,15.659],[1.024,15.5],[-3.941,16.19]],
  staff:[[-3.941,16.19],[1.49,15.5],[5.88,14.42],[7.62,12.11],[10.75,12.1],[10.75,9.35],[10.75,5.28],[10.275,1.358],[7.464,.74],[5.323,1.21],[4.31,3.09]],
  cellar:[[4.31,3.09],[2.04,3.15],[1.68,5.69],[2.09,6.564],[1.02,6.16],[.1,4.872],[0,.13],[0,-5.81],[0,-10.997],[0,-12.51],[0,-16.78],[-3.09,-16.78]],
  loft:[[-21,-13],[-18.89,-14],[-14.25,-14,1.5],[-10.13,-14,3],[-6.6,-13.21,3],[-3.49,-13.03,3],[0,-13,3],[7.02,-13,3],[10.21,-12,3],[14.5,-12,1.5],[18.99,-12],[20.5,-13.8]],
  cellarShort:[[0,2.45],[0,-6],[0,-11.99],[-2.9,-13.043],[-2.57,-14.624],[-2.678,-16.73],[-4.168,-16.74]],
  handRoute:[[10.75,12.09],[10.75,6.3],[10.75,1.745],[6.15,1.325],[4.47,2.63],[2.249,3.148],[1.734,5.59],[2.3,6.7]],
  terrace:[[-19.94,-13],[-18.91,-12],[-14.78,-12,1.5],[-10.62,-12,3],[-6.755,-13.427,3],[-5.201,-13.015,3],[-2.466,-13,3],[.87,-13,3]],
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const args = process.argv.slice(2);
  const names = args.filter(a => !a.startsWith('--'));
  const poses = (names.length ? names.map(name => {
    const camera = orchardCameras.find(v => v[0] === name);
    if (!camera) throw Error('Unknown Orchard view ' + name);
    return camera;
  }) : cameras);
  const views = poses.map(p => ({
    ...cameraPose(p), frames: 5,
    eval: '__game.ambience.time=0;__game.settings.fov='+p[7],
    read: '[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,__game.renderer.hdrExposure,__game.settings.quality]',
  }));
  if (args.includes('--glass-cost')) {
    const last=views.at(-1);
    if (!['glass','pour'].includes(last.name))throw Error('End the list with glass or pour to measure stemware');
    const mat="__game.level.group.children.find(m=>m.material?.name==='tastingGlass').material";
    // A data-only view skips rendering in the shared runner. Capture a
    // real frame and restore the material immediately after reading it.
    views.push({...last, name:'withoutGlass',
      eval:last.eval+';'+mat+'.visible=false',
      read:'(()=>{const snapshot='+last.read+';'+mat+'.visible=true;return snapshot})()'});
  }
  if (args.includes('--clay')) views.push(clayView(views[0]));
  const weather = args.includes('--rain') ? 'rain' : 'clear';
  const job = {
    map: 'orchard', match: false, tag: 'orchardWork', w: 1088, h: 612,
    bootSettings: { quality: args.includes('--low') ? 0 : 1, qualityAuto: false, adaptiveQuality: false,
      dynamicRes: false, fpsCounter: false, upscaling: 'off', upscalingAuto: false },
    setup: `{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='${weather}';g.level.beginConditions()}`,
    script: '__game.level.contactInfo', views,
  };
  nativeFrame(job,args);
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
}
