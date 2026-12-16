// Short lateral passes through known problem areas. Keep the camera parallel
// and the ambient clock fixed so a moving texture edge is easy to localize.
// Run once on each revision with the shared QA runner active.
import { execFileSync } from 'node:child_process';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';

const routes = {
  orchard: ['cellar', 'chateau', 'eastloft'],
  tideway: ['westgate', 'tram', 'hall'],
  saffron: ['arcade', 'terrace', 'alley'],
  caldera: ['turbines', 'boiler', 'ravine'],
  keel: ['winch', 'northshore', 'ribs'],
  depot: ['officedesk', 'southeast', 'warehouse'],
};
const args = process.argv.slice(2);
const wire = args.includes('--fence');
const selected = wire ? ['depot'] : args.length ? args : Object.keys(routes);
for (const map of selected) {
  if (!Object.hasOwn(routes, map)) throw Error('Unknown map ' + map);
  const poses = [...(views[map] ?? []), ...inspection[map]];
  const stops = wire
    ? [['near', 19.5, 0, -16, 22.5, 1.4, -16], ['far', 5, 0, 25, 22.5, 1.4, 25]]
    : routes[map].map((name) => poses.find((p) => p[0] === name));
  const sequence = [];
  for (const stop of stops) {
    const v = cameraPose(stop);
    const { name } = v;
    const [x, y, z] = v.pos;
    for (const [i, offset] of [-0.065, 0, 0.065].entries()) {
      sequence.push({
        ...v,
        name: name + i,
        pos: [x + offset * Math.cos(v.yaw), y, z - offset * Math.sin(v.yaw)],
        frames: 5,
        eval: '__game.ambience.time=0;__game.settings.fov=95',
        read: '[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions]',
      });
    }
  }
  const job = {
    map,
    tag: wire ? 'wireCheck' : map + 'Motion',
    w: 768,
    h: 432,
    match: false,
    views: sequence,
    bootSettings: {
      quality: 1,
      qualityAuto: false,
      adaptiveQuality: false,
      fpsCounter: false,
      dynamicRes: false,
      upscaling: 'off',
      upscalingAuto: false,
    },
    setup:
      "{const g=__game;g.menu.close();g.settings.timeOfDay='day';g.settings.weather='clear';g.level.beginConditions();}",
  };
  console.log(
    execFileSync(process.execPath, ['tools/qa/submit.mjs', 'maps', JSON.stringify(job), '--nowait'], {
      encoding: 'utf8',
    }).trim(),
  );
}
