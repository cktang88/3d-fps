// Verify comparison metadata before visual review. Supply the baseline ID
// followed by one or more retake IDs from the same map, in capture order.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const ids=process.argv.slice(2);
assert(ids.length>=2,'node tools/qa/check_photos.mjs <baseline job> <retake job> ...');
const original=new Map(), last=new Map();
let map;
for (const id of ids) {
  assert.match(id,/^[\w-]+$/);
  const root=new URL('./results/'+id+'/',import.meta.url);
  const read=name=>JSON.parse(readFileSync(new URL(name,root),'utf8'));
  const job=read('job.json'), result=read('result.json');
  assert.equal(result.id,id);
  assert(!result.error,result.error);
  assert.deepEqual(result.logs,[],id+' browser diagnostics');
  map ??= job.map;
  assert.equal(job.map,map);
  const shots=new Set(result.shots.map(path=>basename(path,'.png')));
  for(const view of job.views) {
    const name=view.name;
    if(view.shot===false || name==='clay')continue;
    const key=id+' '+name;
    assert(shots.has(name) && statSync(new URL(name+'.png',root)).size>0,key);
    const [eye,calls,standing,conditions]=result.data[name];
    assert(eye.length===3 && eye.every(Number.isFinite) && calls>0,key);
    // Keep excluded angles available for diagnosis, without counting
    // them as evidence of what a standing player sees.
    if(!standing) {console.log(key+' excluded (clearance)');continue;}
    const pose=[job.w,job.h,job.bootSettings,job.setup,view.eval,view.yaw,view.pitch,conditions];
    const first=original.get(name), sample={id,eye,pose,calls};
    if(!first) original.set(name,sample);
    else {
      assert.deepEqual(pose,first.pose,key+' settings or rotation changed');
      assert(Math.hypot(...eye.map((x,i)=>x-first.eye[i]))<.025,key+' moved');
      last.set(name,sample);
    }
  }
}
assert(last.size>0,'no matched standing views');
for(const [name,retake] of last) {
  const base=original.get(name);
  console.log(map,name,base.id,'→',retake.id,base.calls,'→',retake.calls,'draws');
}
console.log(map,last.size,'matched,',original.size,'unique standing views');
