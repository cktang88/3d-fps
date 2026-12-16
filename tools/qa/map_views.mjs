// Run against the shared QA runner. Stand at six saved locations, then play a
// live Control round with the same scene and the normal player camera.
import { execFileSync } from 'node:child_process';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { inspection } from './map_inspection.mjs';
// Inspect a combination of landmarks and off-axis areas. The clay frame
// repeats one camera with neutral opaque surfaces under the same lights.
const closeups = {
  keel: ['winch','ice','crew','underdeck','millend','ribs','ridge','hall'],
  orchard: ['press','loft','arbour','cellar','entry','harvest','chateau','eastloft','arbourend'],
  caldera: ['drum','gallery','eastcold','westboiler','undergallery','boiler','backhall','turbines'],
  tideway: ['kiosk','underpass','outertram','eastlink','piergate','westgate','hall','ferry','coffee','tramdoors','lifeboats','clock'],
  saffron: ['stalls','terrace','eastcourt','towerrear','northback','arcade','marketrear','tower'],
};
const detail = process.argv.includes('--detail');
const full = process.argv.includes('--full');
const review = process.argv.includes('--review');
const clay = process.argv.includes('--clay');
const maps = process.argv.slice(2).filter(id => !id.startsWith('--'));
for (const map of maps.length ? maps : Object.keys(views)) {
  const available = [...(views[map] ?? []), ...inspection[map]];
  const selected = review && closeups[map] ? closeups[map].map(key => available.find(v => v[0] === key))
    : detail || map === 'depot' ? inspection[map] : full ? available : views[map];
  const job = {
    map, tag: map, w: 1088, h: 612, match: false,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false, botCount: 5,
      dynamicRes: false, upscaling: 'off', upscalingAuto: false },
    setup: '__game.menu.close()',
    views: selected.map(view => ({
      // Allow a full light reselection (3 ticks), fade (120 ms) and
      // replacement after teleporting. Only the last tick renders.
      ...cameraPose(view), frames: 8,
      read: '[__game.mapId,__game.renderer.camera.position.toArray(),__game.renderer.lastFrameCalls]',
    })),
    script: `(async () => {
      const g = __game;
      await g.startMatch('control');
      g.paused = false;
      const samples = [];
      for (let frame = 1; frame <= 600; frame++) {
        g.update(1 / 30);
        if (frame % 150 === 0) samples.push({ seconds: frame / 30, score: [...g.mode.score],
          teams: g.mode.control.enteredTeams, bots: g.bots.map(b => [b.team, ...b.position.toArray().map(Math.round), b.stats.kills]) });
      }
      return { map: g.mapId, nav: g.nav.baked, pvs: g.pvs.enabled, samples };
    })()`,
  };
  if (clay) {
    job.views.push({
      ...job.views[0], name: 'clay',
      eval: `{
        const level = __game.level;
        const Standard = level.mats.get('metalPainted').constructor;
        const clay = new Map();
        level.group.traverse(m => {
          if (!m.isMesh || !m.material?.isMeshStandardMaterial || m.material.transparent || m.material.alphaTest) return;
          const side = m.material.side;
          if (!clay.has(side)) clay.set(side, new Standard({color: 0xc9bcae, roughness: 0.88, side}));
          m.material = clay.get(side);
        });
      }`,
    });
  }
  const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7).split(',');
  if (only) {
    job.views = job.views.filter(v => only.includes(v.name));
    if (!job.views.length) throw new Error('No matching views for ' + map);
  }
  if (detail || clay || review || only) delete job.script;
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{ encoding:'utf8' }).trim());
}
