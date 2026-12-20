// Side-by-side captures on the same build. Disable both geometry bakes or isolate one with --only.
// node tools/qa/daylight.mjs orchard [pressCourt cellar ...] [--time=dawn] [--weather=mist]
import { execFileSync } from 'node:child_process';
import { cameraPose, views } from '../../src/world/MapViews.js';
import { daylightGrids } from '../../src/render/DaylightGrid.js';
import { joins, inspection } from './map_inspection.mjs';

const [map, ...args] = process.argv.slice(2);
if (map !== 'tideway' && !Object.hasOwn(daylightGrids, map)) throw Error('Choose a valid map');
const options = Object.fromEntries(args.filter(a => a.startsWith('--')).map(a => a.slice(2).split('=')));
const { time = 'day', weather = 'clear', quality = '1', width = '960', fsr = 'off', only = 'both' } = options;
const names = args.filter(a => !a.startsWith('--'));
const routes = {
  orchard: ['pressCourt','chateau','arbour','entry','cellar'],
  depot: ['eastBay','warehouse','officedesk','southeast','rear'],
  saffron: ['arcTurn','stalls','arcade','souk','tower'],
  keel: ['crew','ice','ribs','ridge','hall'],
  tideway: ['ticketoffice','ticketexit','uppertransfer','westticket'],
  caldera: ['ravine','turbines','transfer','boilerReturn','intake'],
};
const poses = [...joins[map], ...(views[map] ?? []), ...inspection[map]];
const job = {
  map, match: false, w: +width, h: Math.round(+width*9/16), tag: map + 'Daylight',
  bootSettings: { quality: +quality, qualityAuto: false, adaptiveQuality: false, dynamicRes: false,
    fpsCounter: false, upscaling: fsr, upscalingAuto: false },
  setup: `{const g=__game;g.menu.close();g.settings.fov=95;
    g.settings.timeOfDay=${JSON.stringify(time)};g.settings.weather=${JSON.stringify(weather)};
    g.level.beginConditions();
    if (g.level.mapId !== 'tideway' && !g.level.lighting.daylight.uDayGrid.value) throw Error('Missing daylight texture')}`,
  script: '__game.level.contactInfo',
  views: (names.length ? names : routes[map]).flatMap(name => {
    const pose = poses.find(p => p[0] === name);
    if (!pose) throw Error('Unknown camera ' + name);
    return [0,1].map(on => ({
      ...cameraPose(pose), name: name + (on ? '-lit' : '-base'), frames: 5,
      eval: `__game.ambience.time=0;__game.level.lighting.daylight.uDayStrength.value=${only==='contacts'?1:on};
        __game.level.lighting.contacts.uContactGain.value=${only==='daylight'?1:on}`,
      read: '[__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls,__game.player.canStand(),__game.level.conditions,__game.renderer.hdrExposure]',
    }));
  }),
};
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','graphics',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
