import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { build } from 'vite';

export async function renderStage(entry, examine, input) {
  entry=resolve(entry);
  const result=await build({
    configFile:false,logLevel:'error',publicDir:false,
    build:{lib:{entry,formats:['iife'],name:'stage'},write:false,minify:false},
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
    const value=await page.evaluate(examine, input);
    if(errors.length) throw Error(errors.join('\n'));
    return value;
  } finally {
    await browser.close();
  }
}
