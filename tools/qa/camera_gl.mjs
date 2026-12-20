// node tools/qa/camera_gl.mjs
// Compile the actual pass shaders, including EffectPass's uniform prefixes.
// A private, in-memory entry point avoids starting a server or loading a map.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';
import { cameraProfiles } from '../../src/render/CameraProfiles.js';
import { dayResponse, nightResponse } from '../../src/render/CameraGrade.js';
import { develop } from '../lighting/export_camera.mjs';

const entry = resolve('tools/qa/camera_stage.js');
const result = await build({
  configFile: false, logLevel: 'error', publicDir: false,
  build: { lib: {entry, formats:['iife'], name:'cameraTest'}, write:false, minify:false },
});
const executablePath = process.env.QA_CHROMIUM ||
  ['/opt/pw-browsers/chromium','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
const browser = await chromium.launch({ executablePath, args:['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type()==='error' || /GL_INVALID|INVALID_OPERATION|FRAMEBUFFER_INCOMPLETE/.test(m.text())) errors.push(m.text());
  });
  const { code } = [result].flat()[0].output.find(f=>f.type==='chunk' && f.isEntry);
  await page.addScriptTag({content:code});
  // Half-float-exact RGB patches from near black through sunlit highlights.
  const samples=Array.from({length:192},(_,i)=>[0,2,4].map(shift=>
    ((i>>shift)&3) * 2**((i%19)-13)));
  const {cards,...measures} = await page.evaluate(input=>cameraTest.run(input),samples);
  assert.deepEqual(errors,[]);
  measures.actionError=Math.max(...[dayResponse,nightResponse].map((profile,p)=>{
    const expected=samples.flatMap(rgb=>develop(rgb,profile,cameraProfiles.action));
    return Math.max(...cards[p].map((value,i)=>Math.abs(value-expected[i])));
  }));
  console.log(measures);
  assert.ok(measures.actionError < .0001, 'Action reference for external LUTs agrees with both live curves');
  assert.ok(measures.spreadError < .0003 && measures.falloff > .04 && measures.falloff < .055,
    'native image spread preserves energy and increases near the edge');
  assert.ok(measures.neutralError < .0005, 'neutral control');
  assert.ok(measures.shutterExtra > 2 && measures.shutterExtra < 6, 'finite horizontal shutter footprint');
  assert.ok(measures.resetError < 1e-5, 'no history on reset');
  assert.ok(measures.energyError < 1e-4, 'preserve integrated light');
  for(const m of measures.travel) {
    // The center of a unit-width column loses the bilinear weight at
    // either side. A turn moves the sample in the opposite direction.
    const f=.5*m.h/Math.tan(35*Math.PI/180), limit=2.5*Math.min(1,m.h/720);
    const turn=f*2*Math.sin(.005/2)*60/110, far=f*.08*60/110/9;
    const peak=s=>1-.4*Math.min(1,.2*s)-.4*Math.min(1,.4*s);
    const expected={close:peak(limit),shortened:peak(limit),energy:1,
      far:peak(far*far/2.65),against:peak(limit-turn),withTurn:peak(limit+turn)};
    for (const [name,value] of Object.entries(expected)) {
      assert.ok(Math.abs(m[name]-value)<.003,`Travel at ${m.h}p, ${name} gave ${m[name]}, expected ${value}`);
    }
    assert.ok(m.offError<.0005,'still, sky, cut, paused, aiming and disabled states preserve the column');
  }
  const [open,partial,shelter]=measures.turnPeaks;
  assert.ok(open[0]>partial[0] && partial[0]>shelter[0] && open[0]>shelter[0]*1.8,
    'clear-day shutter retains more contrast in a turn');
  for(const [,energy] of measures.turnPeaks) assert.ok(Math.abs(energy-1)<1e-4);
  const [middle,rise,paused,ads,drop,sun,dark,night]=measures.gains;
  assert.equal(middle,0,'dead band at middle gray');
  assert.ok(rise>.01 && rise<.021 && rise===paused && rise===ads,'bounded gain and no changes at rest or ADS');
  assert.ok(drop<0 && rise-drop<.021,'half stop per second maximum');
  assert.ok(Math.abs(sun+.18)<.0002 && Math.abs(dark-.20)<.0002,'position and clock cuts');
  assert.ok(Math.abs(night+.18)<.0002,'changing to the night meter is also a cut');
  const [dusk,room,roomNight,invalid,recovered]=measures.gains.slice(8);
  assert.ok(Math.abs(dusk+.0567)<.0005 && Math.abs(room-.1407)<.0005,
    'use the outdoor twilight reference only in open sky');
  assert.ok(Math.abs(roomNight+.0518)<.0005,'night lighting keeps its own reference indoors');
  assert.ok(invalid===0 && recovered===rise,'invalid scene taps never poison the next exposure');
  assert.ok(measures.shadowGain > 1 && measures.highlightGain < 1, 'phone adapts locally');
  assert.ok(measures.pathError < .008, 'foreground response at output resolution');
  assert.ok(measures.fieldDrift < .003, 'exposure invariance within the valid log range');
  assert.ok(measures.nightShadow > measures.dayShadow && measures.dayShadow < 1, 'protect night detail');
} finally {
  await browser.close();
}
