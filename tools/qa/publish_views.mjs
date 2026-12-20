// Encode inspected, native-size game captures. Run from the repository root.
// node tools/qa/publish_views.mjs <job id> [<job id> ...]
// Each job must come from map_photo.mjs --study/--joins or readme_views.mjs.
// Example for a larger review job: --only=icegate,bluepass <job id>
// ImageMagick handles format conversion and resizing. There is no color filter.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';

const shots = 'docs/screenshots';
const hero = { depot:'eastBay', orchard:'pressCourt', keel:'ribs', saffron:'arcTurn', caldera:'gallery', tideway:'ferry' };
const extra = {
  depot:['range','sights','inspect','receiving','bridge','warehouse','catwalk','courtyard','eastYard'],
  orchard:['explore','explore-pause'],
  saffron:['dawn','day','dusk'],
  caldera:['gallery'], tideway:['hall','ferry','walk'], keel:['ribs'],
};
// Keep the existing public screenshot URLs in incoming links and bookmarks.
const depotJpeg = {
  warehouse:'warehouse', catwalk:'catwalk', courtyard:'courtyard',
  receiving:'action', eastYard:'containers', bridge:'sun',
};
function save(args,out,quality=90) {
  mkdirSync(dirname(out),{recursive:true});
  execFileSync('convert',[...args,'-strip','-quality',String(quality),out],{env:{...process.env,MAGICK_THREAD_LIMIT:'1'}});
}
const args=process.argv.slice(2);
const ids=args.filter(x=>!x.startsWith('--only='));
const only=args.find(x=>x.startsWith('--only='))?.slice(7).split(',');
const found=new Set();
assert(ids.length,'Pass the IDs of inspected screenshot jobs.');
for (const id of ids) {
  assert(/^\d+_maps_\w+$/.test(id));
  const base='tools/qa/results/'+id+'/';
  const json=name=>JSON.parse(readFileSync(base+name+'.json','utf8'));
  const {map,views,bootSettings:s,tag}=json('job'), result=json('result');
  const study=tag===map+'Joins1080';
  assert(Object.hasOwn(hero,map) && (study||tag==='readme'+map+'1080'));
  assert.equal(result.id,id);
  assert(!result.error && !result.logs.length,'Check console output on '+id);
  assert(s.quality===2 && s.cameraProfile==='action' && s.upscaling==='off' && !s.dynamicRes && s.renderScale===1);
  const frames=new Map();
  for(const {name,shot} of views) {
    if(only && !only.includes(name)) continue;
    if(shot===false || (!study&&!extra[map].includes(name))) continue;
    assert(/^\w[\w-]*$/.test(name));
    const data=result.data[name];
    const [internal,output]=study?data.slice(4):[data.internal,data.output];
    for(const size of [internal,output]) assert(size.w===1920&&size.h===1080,name);
    assert((study?data[2]:data.clear) && internal.scale===1 && output.pixelRatio===1,name);
    const source=base+name+'.png';
    assert.equal(execFileSync('identify',['-format','%wx%h',source],{encoding:'utf8'}),'1920x1080');
    frames.set(name,source);
    found.add(name);
  }
  for(const [name,source] of frames) {
    if(map==='depot' && Object.hasOwn(depotJpeg,name)) {
      save([source,'-sampling-factor','4:4:4'],shots+'/'+depotJpeg[name]+'.jpg',93);
      continue;
    }
    const file=name==='sights'?'zoom':name;
    const folder=['range','zoom','inspect','explore','explore-pause'].includes(file)?shots:
      ['dawn','day','dusk'].includes(file)?'docs/maps/conditions':shots+'/'+map;
    save([source],folder+'/'+file+'.webp');
    if(hero[map]===name) save([source,'-resize','384x216'],'public/assets/maps/'+map+'.webp',88);
  }
  if(study && map==='depot' && ['westBay','eastBay','dispatch','repair'].every(k=>frames.has(k))) {
    const row=(a,b)=>['(',frames.get(a),frames.get(b),'-resize','960x540','+append',')'];
    save([...row('westBay','eastBay'),...row('dispatch','repair'),'-append'],shots+'/depot-views.webp');
  }
  console.log(map,result.build.stamp,[...frames.keys()].join(', '));
}
for(const name of only||[]) assert(found.has(name),'Missing picture '+name);
