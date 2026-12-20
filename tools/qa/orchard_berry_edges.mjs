// node tools/qa/orchard_compare.mjs grapevine vineReverse
// node tools/qa/orchard_berry_edges.mjs <result-id> [<other-id> ...]
// Use matching geometry. Only test the two near bunches clear of the
// HUD and leaves. This measures a shader artefact, not scene brightness.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { Euler, Quaternion, Vector3 } from 'three';
import { cameraPose } from '../../src/world/MapViews.js';
import { loadMap } from './depot_fixture.mjs';

const view=cameraPose(['grapevine',-9,0,14.8,-8.5,2.1,13.3]);
const eye=new Vector3(-9,1.67,14.8);
const rotation=new Quaternion().setFromEuler(new Euler(view.pitch,view.yaw,0,'YXZ')).invert();
const width=1088, height=612, focal=width*.5/Math.tan(Math.PI/5); // 72° horizontal
const ray=(x,y)=>new Vector3(x+.5-width*.5,height*.5-y-.5,-focal).normalize();

// Each berry quad has one centre, recovered from its stored corner offsets.
function projectedFruit(level) {
  const fruit=[];
  level.group.updateMatrixWorld(true);
  for(const mesh of level.group.children) {
    if(mesh.material?.name!=='berry')continue;
    const {position,normal}=mesh.geometry.attributes;
    for(let i=0;i<position.count;i+=4) {
      const offset=new Vector3().fromBufferAttribute(normal,i);
      const c=new Vector3().fromBufferAttribute(position,i).sub(offset)
        .applyMatrix4(mesh.matrixWorld).sub(eye).applyQuaternion(rotation);
      if(c.z>=0)continue;
      const scale=focal/-c.z,r=Math.abs(offset.x),radius=r*scale;
      if(radius<2)continue;
      const x=width*.5+scale*c.x, y=height*.5-scale*c.y;
      fruit.push({x,y,c,k:c.lengthSq()-r*r});
    }
  }
  return fruit;
}

function measure(fruit,pixels,[x0,y0,x1,y1]) {
  const bunch=fruit.filter(b=>b.x>=x0-8 && b.x<x1+8 && b.y>=y0-8 && b.y<y1+8);
  let covered=0, dark=0, straddling=0, darkStraddling=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
    const dir=ray(x,y);
    let depth=Infinity, hit;
    for(const berry of bunch) {
      const t=dir.dot(berry.c), chord2=t*t-berry.k;
      if(chord2<=0)continue;
      const z=t-Math.sqrt(chord2);
      if(z<depth) {depth=z; hit=berry;}
    }
    if(!hit)continue;
    covered++;
    // Does the 2×2 fragment group cross the edge of the same sphere?
    const outside=(u,v)=>ray(u,v).dot(hit.c)**2<=hit.k;
    const edge=outside(x^1,y) || outside(x,y^1) || outside(x^1,y^1);
    const i=(y*width+x)*3;
    const black=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2]<4;
    if(edge)straddling++;
    if(black)dark++;
    if(edge&&black)darkStraddling++;
  }
  assert(covered>1000,'insufficient visible fruit');
  return {covered,dark,straddling,darkStraddling};
}

const ids=process.argv.slice(2);
assert(ids.length,'Supply one or more Orchard grapevine capture IDs');
const game=await loadMap('orchard');
const fruit=projectedFruit(game.level);
game.physics.world.free();
for(const id of ids) {
  assert.match(id,/^[\w-]+$/);
  const dir=new URL('results/'+id+'/',import.meta.url);
  const read=async file=>JSON.parse(await readFile(new URL(file,dir),'utf8'));
  const job=await read('job.json'), result=await read('result.json');
  const pose=job.views.find(v=>v.name===view.name);
  assert(job.map==='orchard' && pose?.pitch===view.pitch && pose.yaw===view.yaw);
  assert.match(pose.eval,/fov=72$/);
  assert.deepEqual(result.logs,[]);
  const [position,,standing,conditions]=result.data.grapevine;
  assert(standing && conditions.weather==='clear' && conditions.time==='day');
  assert(new Vector3(...position).distanceTo(eye)<.0001);
  assert(result.device.internal.w===width && result.device.internal.h===height);
  const {info,data}=await sharp(fileURLToPath(new URL('grapevine.png',dir)))
    .removeAlpha().raw().toBuffer({resolveWithObject:true});
  assert(info.width===width && info.height===height && info.channels===3);
  console.log(id,result.device.preset,
    'near',measure(fruit,data,[606,322,703,462]),
    'shade',measure(fruit,data,[470,412,529,499]));
}
