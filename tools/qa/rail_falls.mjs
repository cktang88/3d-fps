// node tools/qa/rail_falls.mjs [caldera keel]
// Use the shipped skeleton at real rail positions. Compare contacts using
// the same shot mesh and clips with and without the optional rail records.
import assert from 'node:assert/strict';
import { Line3, Vector3 } from 'three';
import { FallContacts } from '../../src/game/bots/FallContacts.js';
import { Ragdoll } from '../../src/game/bots/Ragdoll.js';
import { characterTemplate } from './character_fixture.mjs';
import { loadMap } from './depot_fixture.mjs';

const plans={
  // x, feet, z, signed z impulse. Start on a landing and on each side
  // of a centre rail. All coordinates use the unstepped movement floor.
  caldera:[[-16,1.8,-8.85,1],[-16,1.8,-11.03,-1],[-19.3,.45,-10.53,1],[-19.3,.45,-9.34,-1]],
  keel:[[15.3,1.7,-23.4,-1],[15.3,1.7,-18.6,1],[18.8,.425,-21.4,-1],[18.8,.425,-22.5,1]],
};
const v=(x,y,z)=>new Vector3(x,y,z);
const template=await characterTemplate();
const median=a=>a.sort((a,b)=>a-b)[a.length>>1];
const micros=()=>{const {user,system}=process.cpuUsage();return user+system;};

function profile(physics,origin) {
  const setup=[],solve=[],p=v();
  let nearby=0;
  for(let i=0;i<9;i++) {
    const start=micros();
    const c=new FallContacts(physics,origin);
    setup.push(micros()-start);
    nearby=c.rails.length;
    const begin=micros();
    for(let j=0;j<720;j++) {
      p.copy(origin);
      p.x+=Math.sin(j*.123)*.55;
      p.z+=Math.cos(j*.53)*.67;
      p.y+=j%32*.043;
      c.resolve(p,.1);
    }
    solve.push((micros()-begin)/10);
  }
  return {nearby,setupUs:median(setup),solve72Us:Math.round(median(solve))};
}

function checkFall(game,[x,y,z,sign],stock) {
  const ch=template.instance(1),position=v(x,y,z);
  const actor={game,position,velocity:v(),alive:true,yaw:-Math.PI/2,pitch:0,crouch:0};
  ch.stanceYaw=-.42;
  ch.gaitPhase=.3;
  ch.onSpawn(actor);
  for(let j=0;j<45;j++)ch.update(1/60,actor);
  actor.health=0;
  const hit={point:v().setFromMatrixPosition(ch.bones.spine2.matrixWorld),part:'torso'};
  const rag=new Ragdoll(ch,actor,hit,v(0,0,sign));
  // An independent point-to-line check on every physics tick. The
  // straight sections are measured to the tube, including its radius.
  const q=v(), spans=stock.filter(([l])=>l.closestPointToPoint(position,true,q).distanceTo(position)<3.5);
  assert(spans.length,'No rail near '+position.toArray());
  let peak=0;
  for(let j=0;j<258;j++) {
    const done=rag.update(1/90,ch.root);
    for(const a of rag.points) {
      assert(Number.isFinite(a.p.lengthSq()),'Invalid pose');
      for(const [l,r] of spans) {
        const separation=l.closestPointToPoint(a.p,true,q).distanceTo(a.p);
        peak=Math.max(peak,a.radius+r-separation);
      }
    }
    if(done)return peak;
  }
  assert.fail('Fall did not settle near '+position.toArray());
}

const ids=process.argv.slice(2);
for(const id of ids.length?ids:Object.keys(plans)) {
  assert(plans[id],'No measured rail poses on '+id);
  const game=await loadMap(id),ph=game.physics,records=[];
  ph.world.forEachCollider(c=>{
    const data=ph.dataOf(c);
    if(data?.fallRails)records.push([data,data.fallRails]);
  });
  const rods=records.flatMap(([,groups])=>groups.flatMap(g=>g.rails));
  const spans=rods.flatMap(rod=>rod.segments.map(({a,axis})=>[new Line3(a,a.clone().add(axis)),rod.radius]))
    .filter(([l])=>l.distance()>.06);
  const original=Math.random;
  try {
    for(const use of [false,true]) {
      for(const [data,groups] of records)data.fallRails=use?groups:undefined;
      const near=profile(ph,v(...plans[id][0])),far=profile(ph,v(0,0,28));
      assert.equal(far.nearby,0);
      const peak=plans[id].map(plan=>{
        let seed=13;
        Math.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
        return checkFall(game,plan,spans);
      });
      console.log(id,use?'segmented':'mesh',near,far,'peak mm',peak.map(n=>(1000*n).toFixed(2)));
      if(use)assert(Math.max(...peak)<.002,'Rail penetrates a particle over 2 mm');
    }
  } finally {
    Math.random=original;
    for(const [data,groups] of records)data.fallRails=groups;
    ph.world.free();
  }
}
