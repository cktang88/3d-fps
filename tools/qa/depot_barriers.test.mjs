import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, MeshStandardMaterial, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { Level } from '../../src/world/Level.js';
import { Materials } from '../../src/world/Materials.js';
import { dressApproaches } from '../../src/world/DepotApproaches.js';
import { contacts } from '../../src/render/ContactAtlas.js';
import { daylight } from '../../src/render/Daylight.js';

const near=(a,b,eps=.00001)=>assert.ok(Math.abs(a-b)<eps,`${a} differs from ${b}`);
const noop=()=>{};

function screens() {
  const solids=[], mats=new Materials({});
  for(const name of ['concrete','concreteDirty','decals','blobSoft','blob','asphalt']) {
    mats.mats[name]=new MeshStandardMaterial({name});
  }
  const game={ mapId:'depot', physics:{addStaticBox:(p,r,q,data)=>solids.push({p,r,data})} };
  const level=new Level(game,mats);
  // Use the real gap list and panel placement. Stop at the screens so no
  // container models, physics engine, canvas or navigation bake are needed.
  level.container=level.prop=noop;
  level.buildSpawnScreens();
  const parts=name=>level.batches.get(mats.get(name)).geos.map(({g})=>g);
  return {level,solids,parts,mats};
}

test('Depot casts match the playable hulls and close every join from either approach',()=>{
  const {level,solids,parts}=screens();
  const panels=level.spawnPanels, stem=parts('concrete'), foot=parts('concreteDirty');
  assert.equal(panels.length,74);
  assert.equal(level.minimapShapes.length,74);
  assert.equal(solids.length,148);
  assert.equal(level.navGeos.length,148);
  const shells=[stem,foot].map(row=>row.map(g=>new Mesh(g)));
  let joins=0;
  for (const [i,[skin,z,s]] of panels.entries()) {
    const x=skin-s*.15;
    for (const [j,y,w,h] of [[0,1.95,.30,2.9],[1,.25,1,.5]]) {
      const body=solids[i*2+j],g=shells[j][i].geometry;
      near(body.p.x,x);
      assert.equal(body.p.y,y);
      assert.equal(body.p.z,z);
      assert.deepEqual(body.r.toArray(),[w*.5,h*.5,.75]);
      assert.equal(body.data.surface,'concrete');
      g.computeBoundingBox();
      const bounds=g.boundingBox;
      near(bounds.max.x,x+w*.5);
      near(bounds.min.x,x-w*.5);
      near(bounds.min.y,y-h*.5);
      near(bounds.max.y,y+h*.5,.01);
      near(bounds.min.z,z-.75);
      near(bounds.max.z,z+.75);
      // Both triangles on each 45 degree bevel must use the same world
      // projection. A switch of axis stretches a 10 mm edge across metres.
      const {uv}=g.attributes;
      for(let k=0;k<uv.count;k++) {
        assert.ok(Number.isFinite(uv.getX(k))&&Number.isFinite(uv.getY(k)));
      }
      for (let k=0;k<g.index.count;k+=3) {
        const a=g.index.getX(k);
        for(const b of [g.index.getX(k+1),g.index.getX(k+2)]) {
          const p=g.attributes.position;
          const dist=Math.hypot(p.getX(a)-p.getX(b),p.getY(a)-p.getY(b),p.getZ(a)-p.getZ(b));
          const span=Math.hypot(uv.getX(a)-uv.getX(b),uv.getY(a)-uv.getY(b));
          // Physical scan width in metres. Cardinal faces must use
          // the entire span. Only the bevels can foreshorten it.
          const length=span*(j?2:1.1);
          const n=g.attributes.normal;
          const axis=Math.max(Math.abs(n.getX(a)),Math.abs(n.getY(a)),Math.abs(n.getZ(a)));
          if (axis===1) near(length,dist,.0001);
          else assert.ok(length<dist+.0001);
        }
      }
    }
    if(panels[i+1]?.[1]!==z+1.5) continue;
    joins++;
    for(const y of [.23,1.08,1.62,3.39]) for(const side of [-1,1]) for(const dz of [-.4,0,.4]) {
      const ray=new Raycaster(new Vector3(x+side,y,z+.75-dz),new Vector3(-side,0,dz).normalize());
      const row=shells[y<.5?1:0];
      assert.ok(ray.intersectObjects([row[i],row[i+1]],false).length,`open joint at ${x}, ${y}, ${z+.75}`);
    }
  }
  assert.equal(joins,65);
});

test('soft contact follows raised surfaces and stops at the seven open breaks',()=>{
  const {level,parts}=screens();
  const shades=parts('blobSoft').map(g=>{g.computeBoundingBox();return g.boundingBox;});
  const at=(x,z)=>shades.filter(({min,max})=>x>min.x&&x<max.x&&z>min.z&&z<max.z);
  for(const [x,z] of level.spawnPanels) for(const delta of [-.5,0,.5]) {
    const under=at(x,z+delta);
    assert.equal(under.length,1);
    near(under[0].min.y,level.groundTop(x,z+delta)+.0035);
  }
  for(const [x,openings] of [[-50,[-24,0,25.5]],[51.5,[-24,-7.5,9,24]]]) {
    for(const z of openings) assert.equal(at(x,z).length,0);
  }
});

function mounted() {
  const setup=screens(), {level,mats}=setup, housings=[];
  for(const m of [mats.get('concrete'),mats.get('concreteDirty')]) mats.applyUnify(m,'level');
  const layer={pipe:noop,rod:noop,bolt:noop,box:noop,add:noop};
  dressApproaches(level,layer,(_,x,y,z,w,h,d)=>{
    if((y===2.748&&h===.158)||y===2.749||y===2.397) housings.push({x,z,w,d});
  },noop);
  return {...setup,housings};
}

test('conduit boxes, clips, lamps and water marks fit the stepped faces',()=>{
  const {level,parts,housings}=mounted();
  const face=(x,z)=>level.spawnPanels.find(([u,v])=>Math.abs(x-u)<.35&&Math.abs(z-v)<.75);
  assert.equal(housings.length,79);
  for(const {x,z,w,d} of housings) {
    const [skin,zc,s]=face(x,z);
    near(x-s*w/2,skin);
    assert.ok(Math.abs(z-zc)+d/2<.740);
  }
  let checked=0;
  for(const g of parts('decals')) {
    const {position:p,normal:n}=g.attributes;
    if(Math.abs(n.getX(0))<.99) continue;
    const x=p.getX(0),z=p.getZ(0);
    const [skin,zc,s]=face(x,z);
    const plane=n.getX(0)*s>0 ? skin : skin-.3*s;
    for(let i=0;i<p.count;i++) {
      assert.ok(Math.abs(p.getX(i)-plane)<.0041);
      assert.ok(Math.abs(p.getZ(i)-zc)<=.74);
      assert.ok(p.getY(i)>=.5&&p.getY(i)<3.4001);
    }
    checked++;
  }
  assert.ok(checked>74);
});

test('precast shaders distinguish the two finishes and retain live contact and daylight keys',()=>{
  const {mats}=mounted(), keys=new Set();
  const grid=daylight.uDayGrid.value, atlas=contacts.uContactMap.value;
  try {
    for(const name of ['concrete','concreteDirty']) {
      const mat=mats.get(name);
      mat.userData.hasContacts=true;
      for(const sun of [false,true]) for(const occlusion of [false,true]) {
        daylight.uDayGrid.value=sun?new Texture():null;
        contacts.uContactMap.value=occlusion?new Texture():null;
        const shader={...ShaderLib.standard,uniforms:{}};
        mat.onBeforeCompile(shader);
        keys.add(mat.customProgramCacheKey());
        assert.match(shader.fragmentShader,/float panelX/);
        assert.equal(shader.fragmentShader.includes('float topRow'),name==='concrete');
        assert.equal(!!shader.uniforms.uDayGrid,sun);
        assert.equal(!!shader.uniforms.uContactMap,occlusion);
      }
    }
    assert.equal(keys.size,8);
  } finally {
    daylight.uDayGrid.value=grid;
    contacts.uContactMap.value=atlas;
  }
});
