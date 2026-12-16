// One scene, three lighting changes and a live objective move. Check both
// marker elevation and the restored shadow projection in the same session.
import { execFileSync } from 'node:child_process';
const bootSettings = { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false,
  dynamicRes: false, botCount: 3, timeOfDay: 'dawn', weather: 'clear' };
const job = {
  map: 'saffron', tag: 'conditions', w: 1088, h: 612, match: false, bootSettings,
  views: [
    { name: 'home', frames: 5, read: "Array.from(document.querySelectorAll('.location img'), i => i.naturalWidth)" },
    ...[['dawn','clear'],['day','mist'],['dusk','rain']].map(([time,weather]) => ({
      name: time, frames: 4, pos: [-9,0.05,4], yaw: -1.16, pitch: 0.08,
      eval: `{ const g = __game; g.menu.close(); g.settings.timeOfDay = '${time}'; g.settings.weather = '${weather}'; g.level.beginConditions(); }`,
      read: '[__game.level.conditions,__game.level.sun.position.toArray(),__game.ambience.weather.rainAmount]',
    })),
    { name: 'rotation', startMatch: 'rotation', frames: 3, sim: 4, read: '__game.mode.control.site' },
    { name: 'move', eval: '__game.mode.control.remaining = 0.01', frames: 4, sim: 1, read: '__game.mode.control.site' },
    { name: 'map', keys: ['KeyM'], frames: 6, read: '__game.hud.depotMap.zone.style.cssText' },
    { name: 'chart', frames: 3, release: ['KeyM'] },
  ],
};
console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{ encoding:'utf8' }).trim());
