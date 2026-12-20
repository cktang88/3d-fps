// node tools/qa/range_rig.mjs [cardBack trackBack side shoe] [--strike] [--native=1080|2160] [--camera=mirrorless]
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { cameraPose } from '../../src/world/MapViews.js';
import { nativeFrame } from './native_frame.mjs';

// Standing foot position, look-at point and horizontal field of view.
// Keep the in-game rifle, camera and range session in the shot.
export const rangeCameras = [
  ['cardBack', -24.19,0,8.88, -24.79,1.99,10, 66],
  ['trackBack', -26.15,0,2.25, -26.23,4.16,5, 64],
  ['side', -25.48,0,10.81, -24.81,2.01,10, 66],
  ['shoe', -23.92,0,6.72, -25.68,4.23,5, 57],
];

export function rangeRig(args = []) {
  const names = args.filter(k => !k.startsWith('--'));
  const selected = names.length ? names.map(name => {
    const view = rangeCameras.find(v => v[0] === name);
    if (!view) throw Error('Unknown range view ' + name);
    return view;
  }) : rangeCameras;
  const view = pose => ({
    ...cameraPose(pose), frames: 6,
    // Match the slider's position at the inner end of the left track.
    eval: `{const g=__game; g.ambience.time=0; g.settings.fov=${pose[7]}; g.mode.range.gallery.time=.86;}`,
    read: `(()=>{
      const g=__game, p=g.player, session=g.mode.range, gallery=session.gallery;
      if (!gallery.active || !p.canStand() || !p.grounded || Math.hypot(p.position.x-(${pose[1]}),p.position.z-${pose[3]})>.05)
        throw Error('Range inspection pose is obstructed');
      return { eye:g.renderer.camera.position.toArray(), canStand:p.canStand(),
        slider:gallery.targets.find(d=>d.moving).center.toArray(),
        marks:gallery.targets.map(d=>d.strikes), points:session.points,
        exposure:g.renderer.hdrExposure, calls:g.renderer.lastFrameCalls };
    })()`,
  });
  const views = selected.map(view);
  if (args.includes('--strike')) {
    // Use a real trigger pull. Compare the immediate hit feedback to the
    // paper after the feedback expires, without resetting the session.
    views.push(
      { ...view(['flash', -24.8,0,11.24, -24.74,2.09,10, 65]), frames: 1, fire: true },
      { ...view(['tear', -25.04,0,10.94, -24.78,2.07,10, 68]), frames: 12 });
  }
  const job = {
    map: 'depot', match: 'range', tag: 'rangeRig', w: 1088, h: 612,
    bootSettings: { quality: 1, qualityAuto: false, adaptiveQuality: false, dynamicRes: false,
      fpsCounter: false, upscaling: 'off', upscalingAuto: false,
      loadout: { primary: 'm4', secondary: 'p226', attachments: {} } },
    setup: "{const g=__game; g.settings.timeOfDay='day'; g.settings.weather='clear'; g.level.beginConditions();}",
    views,
    script: '({shots:__game.matchStats.shots, hits:__game.matchStats.hits})',
  };
  nativeFrame(job,args);
  // Comparing profiles must keep the same puncture on the paper.
  let fired = false;
  for (const v of job.views) if (v.fire) {
    v.fire = !fired;
    fired = true;
  }
  return job;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const job = rangeRig(process.argv.slice(2));
  console.log(execFileSync(process.execPath,['tools/qa/submit.mjs','graphics',JSON.stringify(job),'--nowait'],{encoding:'utf8'}).trim());
}
