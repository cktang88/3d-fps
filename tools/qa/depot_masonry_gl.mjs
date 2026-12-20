// node tools/qa/depot_masonry_gl.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderStage } from './render_stage.mjs';

const images={};
for(const [field,name] of Object.entries({map:'Color',normalMap:'NormalGL',roughnessMap:'Roughness'})){
  images[field]=await readFile('public/assets/textures/Bricks097/'+name+'.webp','base64');
}
const s=await renderStage('tools/qa/depot_masonry_stage.js',input=>stage.measure(input),images);
console.log(s);
assert.ok(s.original.every(v=>v>.92),'control must resolve both scan periods');
assert.ok(s.office.every(v=>v<.77),'both old periods should disappear');
assert.ok(s.close>5 && s.mid>5 && s.grazing>4,'keep masonry relief and separation');
assert.ok(s.rowDeviation<.35*s.mid && s.far<s.mid,'avoid alternating bands at two pixels per course');
assert.ok(s.pan99<2,'a one-pixel pan must carry the joints without sparkling');
assert.ok(s.seamError<.5,'restarting geometry at the jamb must not move the bond');
assert.ok([...s.dusk,s.colourOnly].every(x=>Number.isFinite(x)&&x>1),'lit optional paths');
