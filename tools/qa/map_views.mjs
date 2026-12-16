// Run against the shared QA runner. Stand at six saved locations, then play a
// live Control round with the same scene and the normal player camera.
import { execFileSync } from 'node:child_process';
import { views, cameraPose } from '../../src/world/MapViews.js';
const inspection = {
orchard:[['cellar',-0.6,0,-8.6,0,2,-17],['eastloft',21,0,-15.4,14,2.4,-13],['arbourend',21,0,15.4,19,2.4,22],['pressfront',-2,0,6.5,4,1.7,5]],
keel:[['crew',-40.4,0,-13.6,-32,2.6,-14],['underdeck',0,0,-13.1,0,2,-22],['millend',23,0,20.6,14,2.2,25],['northshore',0.6,0,-26.8,-6,2.1,-34]],
depot:[['northwest',-42,0,-49,-29,2,-54],['eastcourt',43,0,-34,29,2.3,-33],['southwest',-26.6,0,30.6,-36,2,44],['rear',14,0,50,0,2.1,51],['southeast',44,0,33,36,2.6,19],['westlink',-26,0,-7,-17,2,-3],['northlink',4,0,-16,0,2.5,-28],['office',-2,0,26,-3,2.2,40],['officedesk',-2.35,0,33.6,-0.3,1.85,36.15],['warehouse',0,0,-36,8,2.5,-33]],
caldera:[['backhall',-8.6,0,7,-15,2.1,13],['undergallery',3.6,0,-7,11,2.3,-13],['eastcold',24,0,-20,32,2.1,-18],['westboiler',-23,0,19,-29,1.8,22]],
saffron:[['northback',19,0,-21.6,27,2,-24],['towerrear',8,0,-8,2,2.4,-14],['eastcourt',27,0,9,33,2,8],['marketrear',0,0,12.3,-8,2.2,15]],
tideway:[['lifeboats',-4,3,-21.3,-10.3,4.3,-33.85],['tramdoors',8.8,0,17.62,9.2,1.52,20.05],['clock',9,0,1.2,15,3.3,0],['coffee',-7.75,0,3.62,-8.37,1.72,6.1],['eastlink',26,0,0,33,2.1,2],['outertram',0,0,20.8,12,1.8,23],['piergate',24.8,0,-19.6,32,2,-22],['westgate',-36.6,0,9.4,-28,2,12]]
};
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
      ...cameraPose(view), frames: 2,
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
