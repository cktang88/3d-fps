// Close inspections at a narrower field of view, with a normal approach for scale.
// node tools/qa/map_wear.mjs [--clay] [--only=tramwear,hall] [mapId ...]
import { execFileSync } from 'node:child_process';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { clayView, inspection } from './map_inspection.mjs';

// Each pose lists feet, then target. Named wide views reuse map_views cameras.
const locations = {
  tideway: [
    ['tramwear',7.83,0,18.34,8.42,1.18,19.98],
    ['beanbar',-7.62,0,4.18,-8.22,1.47,5.94],
    ['eastfare',31.04,0,2.48,32.5,1.48,3.25],
    ['farefull',29.3,0,1.5,32.52,1.68,3.47],
    ['platformseat',7.02,0,16.83,7.66,1.08,14.62],
    ['timetable',-4.65,0,0.58,-0.285,4.93,0],
    ['cafemenu',-7.78,0,3.64,-8.24,2.11,7.05],
    ['oblique',26.25,0,11.47,29.02,2.01,8.75],
    ['boarding',25.1,0,8.75,29.02,2.05,8.75],
    'hall', 'outertram',
  ],
  caldera: [
    ['manifold',1.65,0,-1.37,2.985,2.02,-0.015],
    ['switchpanel',0.12,0,2.5,2.39,2.04,2],
    ['worklog',6.15,3.6,-9.65,5.83,4.33,-8.4],
    ['apron',0.28,0,0.7,2.526,0.83,0.23],
    ['flash',4.6,0,7.77,5,2.91,4.57],
    ['galleryplate',8.35,0,-10.15,11.81,1.69,-10],
    ['coldrelay',24.75,0,-20.1,29.32,2.39,-18.9],
    'drum','gallery',
  ],
  keel: [
    ['fuel',-15.52,0,21.32,-16,1.57,19.49],
    ['haul',-4.78,0,21.44,-6,1.26,19.1],
    'millend',
  ],
  orchard: [
    ['cellarpost',-26.80,0,-6.2,-23.82,1.95,-6.6],
    ['crush',3.35,0,7.53,4,0.99,5.91],
    'harvest',
  ],
  saffron: [
    ['citrus',-6.11,0,2.38,-6.6,0.79,3.98],
    ['mercato',14.54,0,0.25,12.405,2.15,0],
    'arcade',
  ],
  depot: [
    ['service',-5.42,0,50.83,-5,3.52,54.73],
    ['parcels',-10.9,0,50.2,-9.5,3.12,46.67],
    ['switchbox',-3.29,0,56.23,-2.54,1.54,57.15],
    ['motor',-2.55,0,54.6,-3.2,1.78,57.45],
    ['lane',-53.12,0,-13.8,-54.92,1.84,-17.04],
    ['yardplan',0.95,0,34.58,1.25,1.72,37.88],
    'rear',
  ],
};

const args = process.argv.slice(2);
const maps = args.filter(a => !a.startsWith('--'));
const only = args.find(a => a.startsWith('--only='))?.slice(7).split(',');
for (const map of maps.length ? maps : Object.keys(locations)) {
  if (!locations[map]) throw Error('No wear cameras for ' + map);
  const stock = [...(views[map] ?? []), ...inspection[map]];
  const shots = locations[map].map(pose => {
    const wide = typeof pose === 'string';
    const view = wide ? stock.find(v => v[0] === pose) : pose;
    if (!view) throw Error('Unknown camera ' + pose);
    return {
      ...cameraPose(view), frames: 8,
      eval: '__game.settings.fov = ' + (wide ? 100 : 64),
      read: '[__game.mapId,__game.renderer.camera.fov,__game.renderer.lastFrameCalls]',
    };
  }).filter(v => !only || only.includes(v.name));
  if (!shots.length) throw Error('No matching views for ' + map);
  if (args.includes('--clay')) shots.push(clayView(shots[0]));
  const job = {
    map, tag: 'wear' + map, w: 1088, h: 612, match: false,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false,
      dynamicRes: false, upscaling: 'off', upscalingAuto: false },
    setup: '__game.menu.close()', views: shots,
  };
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{ encoding:'utf8' }).trim());
}
