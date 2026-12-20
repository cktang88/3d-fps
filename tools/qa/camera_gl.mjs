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
  const [open,partial,shelter]=measures.turnPeaks;
  assert.ok(open[0]>partial[0] && partial[0]>shelter[0] && open[0]>shelter[0]*1.8,
    'clear-day shutter retains more contrast in a turn');
  for(const [,energy] of measures.turnPeaks) assert.ok(Math.abs(energy-1)<1e-4);
  assert.ok(measures.shadowGain > 1 && measures.highlightGain < 1, 'phone adapts locally');
  assert.ok(measures.pathError < .008, 'foreground response at output resolution');
  assert.ok(measures.fieldDrift < .003, 'exposure invariance within the valid log range');
  assert.ok(measures.nightShadow > measures.dayShadow && measures.dayShadow < 1, 'protect night detail');
} finally {
  await browser.close();
}
