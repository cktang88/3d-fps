// node tools/qa/finish_gl.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

const entry=resolve('tools/qa/finish_stage.js');
const result=await build({
  configFile:false,logLevel:'error',publicDir:false,
  build:{lib:{entry,formats:['iife'],name:'finishTests'},write:false,minify:false},
});
const executablePath=process.env.QA_CHROMIUM ||
  ['/opt/pw-browsers/chromium','/usr/bin/chromium','/usr/bin/chromium-browser'].find(existsSync);
const browser=await chromium.launch({ executablePath,args:['--enable-unsafe-swiftshader'] });
try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if (m.type()==='error'||/GL_INVALID|INVALID_OPERATION|FRAMEBUFFER_INCOMPLETE/.test(m.text())) errors.push(m.text());
  });
  await page.addScriptTag({content:[result].flat()[0].output.find(f=>f.isEntry).code});
  const {samples:s,error}=await page.evaluate(()=>finishTests.examine());
  console.log(s,error);
  assert.deepEqual(errors,[]);
  assert.ok(error<1e-5,'equal grain after undoing position quantization');
  const [r,g,b]=s.AK47LaminatedWoodPBR;
  assert.ok(r>.15&&r<.24&&g>.04&&g<.07&&b>.01&&b<.03);
  assert.ok(s.AK47BakeliteMagazine[1]<g*.8);
  assert.ok(s.AK47BluedReceiverSteel[0]<.055&&s.AK47BluedReceiverSteel[2]>.035);
  assert.ok(s.M_M4A1[1]>.032&&s.M_M4A1[1]<.05);
  assert.ok(s.gun_atlas[1]>.014&&s.gun_atlas[1]<.036);
  assert.ok(Object.values(s).every(a=>a[3]>.398&&a[3]<.65));
} finally {
  await browser.close();
}
