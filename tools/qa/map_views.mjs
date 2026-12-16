// Run against the shared QA runner. Stand at six saved locations, then play a
// live Control round with the same scene and the normal player camera.
import { execFileSync } from 'node:child_process';
import { views, cameraPose } from '../../src/world/MapViews.js';
const maps = process.argv.slice(2);
for (const map of maps.length ? maps : Object.keys(views)) {
  const job = {
    map, tag: map, w: 1088, h: 612, match: false,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, fpsCounter: false, botCount: 5,
      dynamicRes: false, upscaling: 'off', upscalingAuto: false },
    setup: '__game.menu.close()',
    views: views[map].map(view => ({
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
  console.log(execFileSync(process.execPath, ['tools/qa/submit.mjs','maps',JSON.stringify(job),'--nowait'],{ encoding:'utf8' }).trim());
}
