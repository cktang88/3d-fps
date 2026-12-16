// Submit fixed-camera pairs to the shared runner. Inspect both PNGs and result.json.
// node tools/qa/map_life.mjs [--weather=clear|mist|rain] [--only=wipers,platform] [mapId ...]
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { cameraPose } from '../../src/world/MapViews.js';

// Name, standing position, aim point, horizontal field of view and separation
// in 50 ms game ticks. Leave enough time for the local lights to settle.
const locations = {
  caldera: [
    ['boiler', 13,0,21.2, 7.53,3.14,22.23, 95,10],
    ['extractor', 10.7,0,22.3, 7.53,3.14,22.23, 74,10],
    ['return', -9.5,0,20.55, -7.53,3.14,17.77, 80,10],
    ['cooling', 1.6,0,5.4, 2.873,2.263,4.127, 74,10],
    ['drum', 0.3,0,3.8, 2.873,2.263,4.127, 95,10],
  ],
  depot: [
    ['warehouse', 0,0,-36, 11.14,4.18,-37.28, 95,21],
    ['hook', 13.8,0,-35.4, 11.14,4.18,-37.28, 68,21],
    ['downwash', 2,0,-36, 9,6.25,-31.2, 74,9],
    ['opposite', -12,0,-31.1, -9,6.25,-31.2, 80,9],
    ['catwalk', -10,4,-46.5, -9,6.25,-31.2, 80,9],
    ['rearac', -4.7,0,47.45, -4.6,4.772,44.54, 48,9],
  ],
  tideway: [
    ['extractors', 28,0,0, 32.48,4.49,0, 65,10],
    ['duct', 30.26,0,-1.83, 32.48,4.49,-0.66, 65,10],
    ['wipers', 1.65,0,21.5, 4.74,1.98,21.5, 66,10],
    ['platform', -2.9,0,19.84, -4.74,1.98,21.5, 90,10],
    ['harbour', 19,0,-25.05, 19,0,-30, 80,10],
    ['clock', 11.7,0,0, 14.8,3.94,0, 65,25],
  ],
  keel: [
    ['westhook', -12,0,-2.7, -11.9,7.6,5.4, 78,15],
    ['broadside', -16,0,2, -11.9,7.6,5.4, 69,15],
    ['easthook', 8,0,-6.5, 11.9,7.6,-8.6, 70,15],
    ['winch', -1.5,0,21.75, -6,1.9,18, 66,15],
    ['winchend', -1.4,0,18.35, -4.237,2.45,18, 64,15],
    ['millside', 1.1,0,24.8, 3.44,2.39,25.82, 66,15],
    ['gantry', 9,3.4,-21, 31,16,-45, 45,28],
  ],
  saffron: [
    ['tower', 3,0,4.6, -0.5,6,-9.7, 95,13],
    ['valance', 5.4,0,-0.5, 6,2.8,-2.32, 72,13],
    ['backhem', 5.4,0,-6.25, 6,2.8,-4.88, 72,13],
    ['rug', 3.1,0,3.3, 3,5.4,7.08, 75,13],
    ['festival', 21.25,0,2.4, 18,5.6,0.25, 80,13],
    ['palm', 1.5,0,-3.4, 3.5,3.75,-6.6, 76,13],
    ['jets', -0.2,0,0.7, -2.6,1.48,-1, 76,13],
    ['ac', 27,0,-8, 24.6,4.25,-7.89, 48,9],
  ],
  orchard: [
    ['arbour', -12,0,15, 1,2,15, 95,13],
    ['grapevine', -9,0,14.8, -8.5,2.1,13.3, 72,13],
    ['chateau', -3,0,4, 0,5,-16, 95,13],
    ['olive', -2.53,0,5.8, -4.77,3.5,2.78, 78,13],
    ['estateflag', -10.6,0,8, -12.15,14.53,-5.4, 44,13],
  ],
};

// Runs inside an isolated game page. The menu is closed before play starts,
// so the normal world camera can draw without a HUD, bots or viewmodel.
function prepare(weather) {
  const g = window.__game;
  g.menu.close();
  if (weather) {
    g.settings.weather = weather;
    g.settings.timeOfDay = g.mapId === 'tideway' ? 'dusk' : 'day';
    g.level.beginConditions();
    if (g.level.conditions.weather !== weather) throw Error('Incorrect weather');
  }
  const drawn = new Set();
  for (const { root } of g.level.motions) {
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      const after = mesh.onAfterRender;
      mesh.onAfterRender = function (...args) {
        if (args[2] === g.renderer.camera) drawn.add(root.name);
        after.apply(this, args);
      };
    });
  }
  let first;
  window.readMotion = (tick, isFirst) => {
    const c = g.renderer.camera, p = g.player.position;
    const floor = g.physics.raycast({ x: p.x, y: p.y + 0.15, z: p.z }, { x: 0, y: -1, z: 0 }, 0.3);
    if (!g.player.canStand() || !floor || Math.abs(floor.point.y - p.y) > 0.05) throw Error('Invalid standing position');
    const eye = c.position.toArray(), rotation = c.quaternion.toArray();
    const pose = [...eye, ...rotation, c.fov];
    if (isFirst) first = pose;
    if (pose.some((v, i) => Math.abs(v - first[i]) > 1e-6)) throw Error('Camera moved between captures');
    const time = g.ambience.time;
    if (Math.abs(time - tick / 20) > 1e-6) throw Error('Incorrect motion time ' + time);
    const submitted = [...drawn];
    drawn.clear();
    return { map: g.mapId, time, wind: g.ambience.wind.toArray(), conditions: g.level.conditions,
      rain: g.ambience.weather.rainAmount, eye, rotation, floor: floor.point.y,
      horizontalFov: g.settings.fov, verticalFov: c.fov, submitted, calls: g.renderer.lastFrameCalls };
  };
}

const { values, positionals } = parseArgs({
  options: { weather: { type: 'string' }, only: { type: 'string' } },
  allowPositionals: true,
});
const { weather } = values;
if (weather !== undefined && !['rain', 'clear', 'mist'].includes(weather)) throw Error('Unknown weather ' + weather);
const maps = positionals.length ? positionals : Object.keys(locations);
for (const id of maps) if (!Object.hasOwn(locations, id)) throw Error('No motion cameras for ' + id);
const only = values.only?.split(',');
for (const name of only ?? []) {
  if (!maps.some(id => locations[id].some(view => view[0] === name))) throw Error('Unknown camera ' + name);
}
for (const map of maps) {
  const views = [];
  for (const view of locations[map]) {
    const [name] = view, [fov, gap] = view.slice(7);
    if (only && !only.includes(name)) continue;
    const start = 8;
    // The runner may advance simulation between screenshots. Reset just the
    // ambient clock at each boundary and let Game.update drive every pose.
    for (const [suffix, offset, frames] of [['a', 0, start], ['b', start, gap]]) {
      views.push({
        ...cameraPose(view), name: name + '-' + suffix, frames,
        eval: `__game.settings.fov = ${fov}; __game.ambience.time = ${offset / 20}`,
        read: `readMotion(${offset + frames}, ${suffix === 'a'})`,
      });
    }
  }
  if (!views.length) continue;
  const job = {
    map, tag: 'life' + map, w: 960, h: 540, match: false,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false,
      dynamicRes: false, renderScale: 1, upscaling: 'off', upscalingAuto: false },
    setup: `(${prepare})(${JSON.stringify(weather)})`, views,
  };
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs', 'maps', JSON.stringify(job), '--nowait'], { encoding: 'utf8' }).trim());
}
