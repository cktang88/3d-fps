import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, Raycaster, ShaderLib, Vector2, Vector3 } from 'three';
import { canvasDocument, loadMap } from './depot_fixture.mjs';
import { G, groups } from '../../src/core/Physics.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { Level } from '../../src/world/Level.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { coldUnits } from '../../src/world/maps/CalderaBulkheads.js';
import { returnElbow } from '../../src/world/maps/CalderaDetail.js';
import { relayFittings } from '../../src/world/maps/CalderaRelays.js';
import { calderaPrint, switchPosition } from '../../src/world/maps/CalderaPrint.js';
import { service, servicePanel, localControl, disconnect } from '../../src/world/maps/CalderaService.js';
import { signPanel } from '../../src/world/maps/Signage.js';

const sides = [-1,1];
test('all return bends carry the zinc finish round the corner without pinching through the inside',()=>{
  for (const s of sides) for(const a of sides) for(const j of sides) for(const y of [.91,1.23]) {
    const z=20+2.23*s+(j<0?-1.64:1.728),x=6.5*s;
    const g=returnElbow(x,y,z,a,j);
    const {position:p,normal,uv}=g.attributes;
    const n=new Vector3(), pos=new Vector3();
    assert(g.userData.detailUV);
    const step=25;
    for(let i=0;i<p.count;i++) {
      n.fromBufferAttribute(normal,i);
      pos.fromBufferAttribute(p,i).addScaledVector(n,-.066);
      const r=(pos.x-x)*a,u=(pos.z-z)*j;
      if(i<step) assert(Math.hypot(r-.88,u)<2e-6);
      if(i>=p.count-step) assert(Math.hypot(r-.780,u-.086)<2e-6);
      else assert(Math.abs(Math.hypot(r-.794,u)-.086)<2e-6);
      if(i%step===0)assert(n.y<-.999,'keep seam underneath the return');
    }
    const delta=(i,j,att,V)=>new V().fromBufferAttribute(att,i).sub(new V().fromBufferAttribute(att,j));
    for(let i=0;i<g.index.count;i+=3) {
      const [a,b,c]=g.index.array.subarray(i,i+3);
      const face=delta(b,a,p,Vector3).cross(delta(c,a,p,Vector3));
      const grain=delta(b,a,uv,Vector2).cross(delta(c,a,uv,Vector2));
      const ratio=Math.abs(grain)*.86**2/face.length();
      assert(ratio>.99 && ratio<1.01,'keep projected area within one percent');
      assert(face.normalize().dot(n.fromBufferAttribute(normal,a))>.98,'no folded triangles');
    }
  }
});

test('Caldera relay banks carry service labels only on the electrical equipment', () => {
  const plates=[];
  relayFittings({ box() {}, rod() {}, bolt() {} }, (id,x,y,z,yaw,w,h) => {
    plates.push({id,x,y,z,yaw,w,h});
  });
  for(const side of sides) for(const z of [-19,-7,7,19]) {
    const station=plates.filter(p=>p.x*side>30 && Math.abs(p.z-z)<3);
    assert.deepEqual(station.map(p=>p.id).sort(),[service.feeder,service.caution]);
    for(const p of station) {
      assert(Math.abs(Math.abs(p.z-z)-2.51)<1e-6,'Mounted on a relay door');
      assert.equal(Math.sign(Math.sin(p.yaw)),side,'Visible from the work side');
      assert(p.w<=.23 && p.h<.16,'Fits a small voltage warning or disconnect');
    }
  }
});

test('Caldera chillers face a service aisle and increase in number west to east', () => {
  const units = sides.flatMap(coldUnits).sort((a,b)=>a.x-b.x);
  assert.deepEqual(units.map(p=>p.number),[1,2,3,4]);
  assert.deepEqual(units.map(p=>p.front),[-1,1,-1,1]);
  for (const {z,front} of units) {
    const aisle = z+front*(1.928+1);
    assert(aisle > -26 && aisle < -14.4,'Leave a meter at the drain');
  }
});

test('Caldera local controls have raised hardware and consistent working states', t=>{
  globalThis.document = canvasDocument();
  t.after(()=>{ delete globalThis.document; });
  const labels = new Set();
  document.createElement('canvas').getContext('2d').fillText = label=>labels.add(label);
  const { cells,relief,instruments } = calderaPrint();
  for(const old of ['A','B','C','D','COLD RUN','GALLERY','TURBINES','FLASH UNIT','CALDERA']) assert(!labels.has(old),old);
  for(const caption of ['TURBINE HALL','COOLING BAY','BOILER HOUSE','EXTRACT FAN','MOTOR','CONDENSATE','LEVEL','COOLING LOOP','SUPPLY',
    'COOLING WATER','PUMP HEADER','FIELD SUPPLY','HAND','OFF','AUTO','MODE',
    '14.0 °C','18.5 °C','MOTOR SUPPLY','400 V AC','CH01','CH02','CH03','CH04']) {
    assert(labels.has(caption),caption);
  }
  for (const id of [service.fan,service.return,service.cooler,service.feeder]) {
    const panels = relief[id];
    const feeder=id===service.feeder;
    assert.equal(panels.filter(p=>p[5]).length,feeder?1:6,'Round switches and lenses');
    const [w,h]=feeder ? disconnect : localControl;
    if(!feeder) {
      const [,,width,height]=cells[id];
      assert(width-8>=670 && height-8>=730,'Cover the 4K inspection view');
      for(const [,,u,v,depth,n,type] of panels.filter(p=>p[5])) {
        const diameter=type==='selector' ? .0298 : .0296;
        assert(Math.abs(u*w-diameter)<.0001 && Math.abs(v*h-diameter)<.0001,'Check outside of barrel');
        assert.equal(depth,{flush:.010,pilot:.011,selector:.0279}[type]);
        // At the controller the close side projects at 1.7 px/mm.
        assert((1-Math.cos(Math.PI/n))*diameter*850<.4,'Silhouette exceeds the arc tolerance');
      }
    }
    const g=servicePanel(w,h,panels);
    const {uv,normal,position} = g.attributes;
    assert(uv.array.every(n=>n>=0 && n<=1));
    if(!feeder) {
      const operators=panels.filter(p=>p[5]);
      assert.deepEqual(operators.map(p=>p[6]).sort(),['flush','flush','pilot','pilot','pilot','selector']);
      for(const [u,v,du,dv,depth,,type] of operators.filter(p=>p[6]!=='pilot')) {
        const cx=(u+du/2-.5)*w,cy=(.5-v-dv/2)*h;
        const local=[];
        for(let i=0;i<position.count;i++) {
          const x=position.getX(i)-cx,y=position.getY(i)-cy;
          if(Math.hypot(x,y)<.015) local.push({x,y,z:position.getZ(i)-.009});
        }
        const lip=Math.max(...local.map(p=>p.z));
        assert(Math.abs(lip-depth)<.0001);
        if(type==='flush') {
          const cap=local.find(p=>Math.hypot(p.x,p.y)<.0001);
          assert(Math.abs(lip-cap.z-.0015)<.0001,'Start and stop sit inside the rim');
        } else {
          // The long axis of the grip should point up and right toward AUTO.
          const top=local.filter(p=>Math.abs(p.z-lip)<.0001);
          const span=s=>Math.max(...top.map(p=>Math.abs(p.x+s*p.y)));
          assert(span(1)>2*span(-1),'Grip and mode indicator disagree');
        }
      }
    }
    const vector=new Vector3();
    for(let i=0;i<position.count;i++) {
      assert(Math.abs(vector.fromBufferAttribute(normal,i).length()-1)<1e-5);
      assert(Math.abs((uv.getX(i)-.5)*w-position.getX(i))<1e-5);
      assert(Math.abs((uv.getY(i)-.5)*h-position.getY(i))<1e-5);
    }
    // Concave shoulders can turn the normals inside out. Check the
    // averaged vertex normal against the winding on every triangle.
    const a=new Vector3(),b=new Vector3(),n=new Vector3();
    for(let i=0;i<g.index.count;i+=3) {
      const [p,q,r]=g.index.array.subarray(i,i+3);
      vector.fromBufferAttribute(position,p);
      a.fromBufferAttribute(position,q).sub(vector).cross(b.fromBufferAttribute(position,r).sub(vector));
      n.fromBufferAttribute(normal,p).add(b.fromBufferAttribute(normal,q)).add(vector.fromBufferAttribute(normal,r));
      assert(a.dot(n)>0,'Folded button face or inside-out normal');
    }
  }
  for (const id of instruments.keys()) {
    const on = (row,col)=>switchPosition(id,row,col).state>0;
    assert(on(0,0) && on(0,4),'Running in automatic mode');
    assert(!on(0,1) && !on(0,2) && !on(0,3) && !on(0,5),'Hold, test, reset and manual off');
    assert(!on(1,4) && !on(1,5),'No simultaneous trip or acknowledge');
  }
});

// Project a printed rectangle and an upright box onto their common Y
// axis and both sets of horizontal axes. This catches partial burial in
// a rotated wall even when all four corners remain outside the wall.
function cutsFace(p,r,[x,y,z,w,h,d,yaw=0]) {
  const epsilon=.0001;
  if(Math.abs(p.y-y)>=r.y+h/2-epsilon) return false;
  const dx=p.x-x, dz=p.z-z, c=Math.cos(yaw), s=Math.sin(yaw);
  const a=Math.abs(c), b=Math.abs(s);
  return Math.abs(dx)<r.x+a*w/2+b*d/2-epsilon &&
    Math.abs(dz)<r.z+b*w/2+a*d/2-epsilon &&
    Math.abs(c*dx-s*dz)<w/2+a*r.x+b*r.z-epsilon &&
    Math.abs(s*dx+c*dz)<d/2+b*r.x+a*r.z-epsilon;
}

test('Caldera fixtures, glazing and equipment sight lines', async t=>{
  const structure=t.mock.method(Level.prototype,'box');
  const tubes=t.mock.method(Level.prototype,'cyl');
  const beams=t.mock.method(Level.prototype,'beam');
  const fixtures=t.mock.method(DetailLayer.prototype,'box');
  const surfaces=t.mock.method(Level.prototype,'mesh');
  const parts=t.mock.method(Level.prototype,'_push');
  const details=t.mock.method(DetailLayer.prototype,'add');
  const game=await loadMap('caldera');
  t.after(()=>game.physics.world.free());
  const boxes=[];
  for(const {arguments:[,x,y,z,w,h,d,opt={}]} of structure.mock.calls) {
    if(opt.render!==false) boxes.push([x,y,z,w,h,d,opt.rot]);
  }
  for(const {arguments:[x,y,z,w,h,d,,,,yaw,rx,rz]} of fixtures.mock.calls) {
    if(!rx && !rz) boxes.push([x,y,z,w,h,d,yaw]);
  }
  const opaque=[], rays=new Raycaster(), segment=new Box3();
  game.level.group.updateMatrixWorld(true);
  game.level.group.traverse(m=>{
    if(!m.isMesh || m.material.transparent || m.material.name==='calderaPanels') return;
    // Cull whole static batches for a short ray. Their local bounding
    // spheres can otherwise extend across the full 85 m building.
    const tiles=m.userData.batchRanges?.map(({box,start,end})=>({
      box:box.clone().applyMatrix4(m.matrixWorld),start,end,
    }));
    opaque.push({mesh:m,tiles});
  });
  const flushVertices=signPanel(1,1).attributes.position.count;
  const {cells,canvas,instruments}=calderaPrint();
  const faces=[...cells.map((cell,id)=>({cell,id})),...instruments.map(({cell})=>({cell,id:9}))].filter(Boolean);
  // The UV centre can move vertically as well as horizontally. Rolled
  // panels use a ring, while a plain film quad has two horizontal rows.
  function cellId(g) {
    const uv=g.attributes.uv;
    const x=canvas.width*(uv.getX(0)+uv.getX(1)+uv.getX(2)+uv.getX(3))/4;
    const y=canvas.height*(1-(uv.getY(0)+uv.getY(2))/2);
    return faces.find(({cell:[u,v,w,h]})=>Math.abs(x-u-w/2)<.01 && Math.abs(y-v-h/2)<.01)?.id;
  }
  const plates=[];
  const ph=game.physics, down=new Vector3(0,-1,0);
  const body=new ph.R.Capsule(MOVE.standHeight/2-MOVE.radius,MOVE.radius);
  const rotation={x:0,y:0,z:0,w:1};
  let checked=0,controls=0;
  function canRead(eye, target) {
    rays.set(eye,target.clone().sub(eye).normalize());
    rays.far=eye.distanceTo(target)-.002;
    segment.setFromPoints([eye,target]);
    const hits=[];
    for(const {mesh,tiles} of opaque) {
      if(!tiles) rays.intersectObject(mesh,false,hits);
      else {
        const g=mesh.geometry, {start,count}=g.drawRange;
        for(const t of tiles) if(t.box.intersectsBox(segment)) {
          g.setDrawRange(t.start,t.end-t.start);
          rays.intersectObject(mesh,false,hits);
        }
        g.setDrawRange(start,count);
      }
    }
    assert(!hits.length,'Reading '+target.toArray()+' from '+eye.toArray()+' blocked by '+hits[0]?.object.name);
  }
  for(const {arguments:[mat,g]} of surfaces.mock.calls) {
    if(mat.name!=='calderaPanels') continue;
    // The printed face is the first quad on both raised and flat labels.
    const face=new Box3().setFromArray(g.attributes.position.array.subarray(0,12));
    const p=face.getCenter(new Vector3()), r=face.getSize(new Vector3()).multiplyScalar(.5);
    const id=cellId(g);
    assert.notEqual(id,undefined,'Unknown artwork at '+p.toArray());
    plates.push({id,p,width:2*Math.max(r.x,r.z),height:2*r.y});
    const hit=boxes.find(box=>cutsFace(p,r,box));
    assert(!hit,'Sign at '+p.toArray()+' intersects box '+hit);
    // Search behind the central 80% of the legend. Allow a backing
    // bracket for dimensional panels and a narrow lift for adhesive film.
    const depth=g.attributes.position.count===4 ? .006 : .0092+Math.min(.048,(2*r.y+.018)*.09);
    const normal=new Vector3().fromBufferAttribute(g.attributes.normal,0);
    const behind=normal.clone().multiplyScalar(-depth/2);
    const foot=p.clone().add(behind);
    const half=r.clone().multiplyScalar(.8).add(new Vector3(Math.abs(behind.x),0,Math.abs(behind.z)));
    assert(boxes.some(box=>cutsFace(foot,half,box)),'Unsupported sign at '+p.toArray());
    // A clear printed surface can still have a cable or pipe in front
    // of it. Cast from a standing eye towards each projecting control.
    if (g.attributes.position.count>flushVertices) {
      const eye=p.clone().addScaledVector(normal,Math.max(.82,2*r.x,2*r.z));
      eye.y=(p.y>4 ? 3.6 : 0)+1.67;
      canRead(eye,p);
      // The operator also needs room to stand within reach. A clear
      // sight line from down the aisle cannot prove that the space
      // immediately in front of this cover is free of collision.
      const near=p.clone().addScaledVector(normal,.46);
      near.y=eye.y-1.67+.18;
      const floor=ph.raycast(near,down,.35,G.WORLD);
      assert(floor && floor.normal.y>.9,'No floor by '+p.toArray());
      const origin=floor.point.clone();
      origin.y+=MOVE.standHeight/2+.02;
      assert(!ph.world.intersectionWithShape(origin,rotation,body,undefined,groups(0xffff,G.WORLD)),
        'No standing room at '+p.toArray());
      near.y=floor.point.y+1.67;
      assert(ph.lineOfSight(near,p),'Control behind collision at '+p.toArray());
      canRead(near,p);
      controls++;
    }
    checked++;
  }
  assert(checked && boxes.length,'Map fixtures or panel artwork missing');
  assert.equal(controls,55,'Every operating position remains accessible');
  t.diagnostic(checked+' faces checked against '+boxes.length+' upright boxes, '+controls+' controls at two distances');
  await t.test('Room plates identify just the far side of the pressure locks',()=>{
    // Look at the top corners as well as the centre. A cable tray used
    // to hide part of the lettering when approaching from the gallery.
    const names=plates.filter(p=>[service.cooling,service.hall,service.boiler].includes(p.id));
    assert.equal(names.length,6);
    for(const [x,z] of [[0,-7.86],[-10,7.85],[10,7.85]]) for(const side of sides) {
      const [plate,extra]=names.filter(({p})=>Math.abs(p.x-x)<.001 && (p.z-z)*side>0);
      assert(plate && !extra);
      const {p,id,width,height}=plate;
      assert.equal(id,side===Math.sign(z)?service.hall:z>0?service.boiler:service.cooling);
      assert(Math.abs(width-.32)<.001 && Math.abs(height-.076)<.001);
      assert(Math.abs(p.z-z)<.8);
      for(const u of [-1,0,1]) canRead(new Vector3(x,1.67,p.z+side*1.84),
        p.clone().add(new Vector3(u*width*.43,height*.34,0)));
    }
  });
  await t.test('Caldera station equipment uses the same fittings in the aisle and on the machinery',t=>{
    let area=0;
    const counts=new Map();
    for(const {id,p,width,height} of plates) {
      area+=width*height;
      counts.set(id,(counts.get(id)||0)+1);
      assert(width<=.405 && height<=.451,'Oversized insert at '+p.toArray());
      if(id>=service.fan && id<=service.cooler) {
        assert(Math.abs(width+.018-localControl[0])<.001 && Math.abs(height+.018-localControl[1])<.001);
      } else if(id===service.feeder) {
        assert(Math.abs(width+.011-disconnect[0])<.001 && Math.abs(height+.011-disconnect[1])<.001);
      } else if(id===9) {
        assert(Math.abs(102/252*(width+.018)-.144)<.001,'144 mm analog meter bezel');
      } else if(id===service.caution) {
        assert(width<.092 && height<.072,'Small adhesive voltage warning');
      } else if(id>service.boiler) {
        assert(width<=.213 && height<=.069,'Small pipe or case tag');
      }
    }
    for(let i=0;i<4;i++) assert.equal(counts.get(service.chiller+i),1,'One equipment ID per chiller');
    t.diagnostic(plates.length+' printed front faces, '+area.toFixed(2)+' m² including equipment');
  });
  await t.test('Each generator serves the aisle with one protected fan and one panel',()=>{
    const fans=game.level.motions.find(({root})=>root.name==='caldera-cooling').root;
    assert.equal(fans.count,2);
    const screens=surfaces.mock.calls.filter(({arguments:[mat,g]})=>
      mat.name==='calderaMaintenance' && g.attributes.position.count>500);
    assert.equal(screens.length,2);
    for(const [i,s] of sides.entries()) {
      const at=new Matrix4();
      fans.getMatrixAt(i,at);
      const centre=new Vector3().setFromMatrixPosition(at);
      assert(centre.distanceTo(new Vector3(s*2.873,2.263,s*4.127))<.001,'Keep both sound sources at the working fans');
      // Measure the static screen in the spinning shaft's frame.
      // The rear face of the screen must sit clear of the blade tips.
      const inverse=at.invert(),p=new Vector3();
      const [{arguments:[,guard]}]=screens.filter(({arguments:[,g]})=>g.attributes.position.getX(0)*s>0);
      let outer=0;
      for(let j=0;j<guard.attributes.position.count;j++) {
        p.fromBufferAttribute(guard.attributes.position,j).applyMatrix4(inverse);
        assert(p.z>.06 && p.z<.075,'Keep guard in the rolled inlet lip');
        outer=Math.max(outer,Math.hypot(p.x,p.y));
      }
      assert(outer>.475 && outer<.54);
      const positions=plates.filter(({id,p})=>id===9 && Math.abs(p.z-2*s)<.01);
      assert.equal(positions.length,1,'No duplicate exciter on the ladder');
      assert(Math.abs(positions[0].p.x-s*2.381)<.001);
    }
  });
  await t.test('The generator leads leave the gland plate and land on the foundation',()=>{
    // Check all interfaces in the local coordinates of the inclined
    // face. A shared world-space box can hide a gap at a diagonal.
    for(const s of sides) {
      const parts=[];
      for(const {arguments:[g]} of details.mock.calls) {
        const a=g.attributes.position;
        if(Math.abs(a.getX(0)-s*6.85)>1.2 || Math.abs(a.getZ(0)-s*.12)>1.2 || a.getY(0)>3) continue;
        const b=new Box3();
        for(let i=0;i<a.count;i++) {
          const x=(a.getX(i)*s-5)*Math.SQRT1_2,z=(a.getZ(i)*s-2)*Math.SQRT1_2;
          b.expandByPoint(new Vector3(-x-z,a.getY(i),x-z));
        }
        parts.push(b);
      }
      const get=(u,y,r)=> {
        const b=parts.find(b=>b.getCenter(new Vector3()).distanceTo(new Vector3(u,y,r))<.001);
        assert(b,'Missing connection at '+[u,y,r]);
        return b;
      };
      const housing=get(-.264,2.267,2.462), plate=get(.098,2.475,2.585), entry=get(.7915,.855,2.585);
      assert(housing.intersectsBox(plate));
      assert(entry.min.y<.84 && entry.max.x+entry.max.z<2.65*Math.SQRT2);
      for(let j=0;j<6;j++) {
        const r=2.585+(j%2 ? .04 : -.04), y=2.672-.079*j, u=.989-.079*j;
        const bend=parts.find(b=>Math.abs(b.max.x-u-.016)<.001 && Math.abs(b.max.y-y-.016)<.001);
        const cable=[plate,get(.128,y,r),get(.1585,y,r),get(.185,y,r),bend,get(u,1.375,r),entry];
        for(let i=1;i<cable.length;i++) assert(cable[i] && cable[i].intersectsBox(cable[i-1]),'Open lead '+j);
      }
    }
  });
  await t.test('Locked access fits inside both plinths and reaches a clear deck',()=>{
    const grey=new MeshBasicMaterial({side:DoubleSide});
    const machine=[];
    function add(g) {
      const b=new Box3().setFromBufferAttribute(g.attributes.position);
      if(b.max.y<0 || b.min.y>9 || b.min.z>5 || b.max.z< -5 || b.min.x>8 || b.max.x< -8) return;
      g.computeBoundingBox();
      machine.push(new Mesh(g,grey));
    }
    for(const {arguments:[g]} of details.mock.calls) add(g);
    for(const {arguments:[,g]} of surfaces.mock.calls) add(g);
    for(const {arguments:[,,,,,,,opt],result:g} of structure.mock.calls) if(opt?.render!==false) add(g);
    function distance(p,n,max) {
      rays.far=max;
      rays.set(p,n);
      return rays.intersectObjects(machine,false)[0]?.distance??Infinity;
    }
    for(const s of sides) {
      const at=(x,y,z=0)=>new Vector3(s*(5+x),y,s*(2+z));
      const inward=new Vector3(-s,0,0);
      for(const y of [.28,1.67]) {
        const hit=ph.raycast(at(3.55,y),inward,1,G.WORLD);
        assert(hit && Math.abs(hit.distance-.9)<.001 && ph.dataOf(hit.collider).surface==='metal');
      }
      for(const z of [-.4,-.15,0,.15,.4]) for(const sign of sides) {
        const p=at(2.65+MOVE.radius+.01*sign,MOVE.standHeight/2+.02,z);
        const blocked=ph.world.intersectionWithShape(p,rotation,body,undefined,groups(0xffff,G.WORLD));
        assert.equal(!!blocked,sign<0,'Retain the approach along the concrete face');
      }
      // Below the lock a rung must exist behind the steel, with toe
      // room in the concrete recess. Check up to the step across.
      for(let i=1;i<=22;i++) for(const u of [-.19,0,.19]) {
        const y=i*6.28/22;
        const front=distance(at(2.63,y,u),inward,.02);
        const back=distance(at(2.59,y,u),inward,.38);
        assert(Math.abs(front-.0123)<.001 && back>.164 && back<.35,'Rung '+i+' at '+u);
      }
      // Start 30 mm beyond the rung to miss its own surface.
      const top=at(2.605-.03,6.284);
      assert(Math.abs(distance(top,inward,.3)+.03-.199)<.001,'Step across to the steel sill');
      for(let i=0;i<=32;i++) {
        const a=.55+i*(2*Math.PI-1.1)/32;
        const p=at(2.197*Math.sin(a),6.31,2.197*Math.cos(a));
        assert(Math.abs(distance(p,down,.04)-.03)<.005,'Continuous landing');
        assert(distance(p,new Vector3(0,1,0),2.1)>2.1,'Do not route under the branch pipes');
      }
    }
    grey.dispose();
  });
  await t.test('Gallery steps use separate cuts of painted steel above the collision ramp',()=>{
    const cuts=new Set(),rows=new Map(sides.map(s=>[s,new Set()]));
    for(const {arguments:[mat,,,,w,,d],result} of structure.mock.calls) {
      if(w!==3.4 || Math.abs(d-.28)>.0001) continue;
      assert.equal(mat,'calderaTread');
      const {position:p,uv,normal:n}=result.attributes;
      const top=Math.max(...Array.from({length:p.count},(_,i)=>p.getY(i)));
      const corner=Array.from({length:p.count},(_,i)=>i).find(i=>Math.abs(n.getX(i))>.99 &&
        p.getY(i)===top && p.getZ(i)<-10 && n.getX(i)*p.getX(i)>0);
      assert.notEqual(corner,undefined);
      const phase=v=>Math.round((v-Math.floor(v))*1024);
      cuts.add([phase(uv.getX(corner)),phase(uv.getY(corner))].join(','));
      rows.get(Math.sign(p.getX(corner))).add(phase(uv.getY(corner)));
    }
    assert.equal(cuts.size,40,'Repeated patch at the top of a riser');
    for(const row of rows.values()) assert.equal(row.size,20,'Riser wear repeats a row within a flight');
  });
  await t.test('Two ten-riser flights per approach with clear headroom above the noses',()=>{
    const stairs=game.level.footSurfaces.filter(q=>q.width===3.4 && q.z===-10);
    assert.equal(stairs.length,4);
    assert.equal(game.materials.surface(game.materials.get('calderaTread')),'metal');
    const up=new Vector3(0,1,0);
    for(const s of sides) for(const [x,h] of [[20,0],[14.8,1.8]]) {
      const stair=stairs.find(q=>Math.abs(q.x-s*x)<.001);
      assert(stair && stair.y===h && stair.dx===-s);
      assert.equal(stair.steps,10);
      assert(Math.abs(stair.run/stair.steps-.28)<.0001);
      assert(Math.abs(stair.rise/stair.steps-.18)<.0001);
      for(const z of [-10.82,-9.21]) {
        for(let i=0;i<10;i++) {
          const p=new Vector3(s*(x-i*.28),h+(i+1)*.18+.01,z);
          assert(!ph.raycast(p,up,2.03,G.WORLD),'Headroom above '+p.toArray());
        }
        const floor=ph.raycast(new Vector3(16*s,1.9,z),down,.2,G.WORLD);
        assert(floor && Math.abs(floor.point.y-1.8)<.001 && floor.normal.y>.999,'Level crossing');
      }
    }
  });
  await t.test('A shot can pass between grips and strike the actual tubes and posts',()=>{
    const north=new Vector3(0,0,-1),south=new Vector3(0,0,1);
    function tube(p,n,z,r) {
      const h=ph.raycast(p,n,1.2,G.WORLD,undefined,true);
      assert(h && h.data.surface==='metal' && Math.abs(h.point.z-z+n.z*r)<.001,
        'Tube at '+[p.x,p.y,z]+' hit '+h?.point.toArray());
    }
    for(const s of sides) {
      for(const [x,h] of [[20,0],[14.8,1.8]]) {
        for(const u of [.7,1.86]) {
          const y=h+.18+u*.18/.28;
          const at=(k,z=-10.83)=>new Vector3(s*(x-u),y+k,z);
          tube(at(.918),south,-9.97,.0212);
          tube(at(.918),north,-11.572,.0212);
          tube(at(.918,-9.17),south,-8.37,.0212);
          tube(at(.535),north,-11.69,.01685);
          tube(at(1.053),north,-11.69,.0212);
          for(const n of [north,south]) {
            const p=at(.37);
            assert(ph.raycast(p,n,1.1,G.WORLD)?.data.clip,'Exclude a player');
            assert(!ph.raycast(p,n,1.1,G.WORLD,undefined,true),'Allow a shot through space');
          }
        }
        const mid=new Vector3(s*(x-1.26),h+1.22,-10.83);
        tube(mid,north,-11.69,.0212);
        tube(mid,south,-9.97,.0212);
      }
      tube(new Vector3(7*s,4.62,-9.1),south,-8.3,.0212);
      tube(new Vector3(7*s,4.06,-9.1),south,-8.3,.01685);
    }
  });
  await t.test('Climb and descend in either lane and cross at the break between rails',()=>{
    const player=game.player=new Player(game);
    let drift=0;
    function walk(p,yaw,arrived,hz=60,sprint=false,settle=10) {
      const z=p.z;
      player.spawn(p,yaw);
      for(let i=0;i<4*hz;i++) {
        const moveY=i<settle?0:1;
        player.update(1/hz,{moveX:0,moveY,sprint:moveY===1 && sprint});
        ph.step(1/hz);
        if(Math.abs(yaw)===Math.PI/2) drift=Math.max(drift,Math.abs(player.position.z-z));
        if(arrived(player.position)) return;
      }
      assert.fail('Blocked at '+player.position.toArray()+' from '+p.toArray());
    }
    for(const s of sides) {
      for(const z of [-10.82,-9.21]) {
        const up=p=>s*p.x<11.25 && Math.abs(p.y-3.6)<.07;
        const down=p=>s*p.x>20.75 && Math.abs(p.y)<.07;
        // Change the phase of the controller's sweep over the diagonal
        // of the old triangle ramp. An otherwise successful trip from
        // x=-21 could deflect the player sideways by 228 mm.
        for(const shift of [-.05,0,.05,.1,.15]) {
          walk(new Vector3((21+shift)*s,.02,z),s*Math.PI/2,up);
          walk(new Vector3((11-shift)*s,3.62,z),-s*Math.PI/2,down);
        }
        for(const hz of [24,60,120]) for(const sprint of [false,true]) {
          walk(new Vector3(20.95*s,.03,z),s*Math.PI/2,up,hz,sprint,14);
          walk(new Vector3(11.05*s,3.63,z),-s*Math.PI/2,down,hz,sprint,14);
        }
      }
      for(const d of sides)
        walk(new Vector3(16*s,1.82,-10-d*.95),d===1?Math.PI:0,
          p=>d*(p.z+10)>.95 && Math.abs(p.y-1.8)<.07);
    }
    assert(drift<.015,'Threshold or wedge deflected a straight trip by '+drift+' m');
    t.diagnostic('88 gallery trips, four crossings, max drift '+(1000*drift).toFixed(2)+' mm');
  });
  await t.test('Gallery sockets bear on the stringers with both anchors on the plate',()=>{
    const fittings=[];
    for(const {arguments:[g]} of details.mock.calls) {
      const b=new Box3().setFromBufferAttribute(g.attributes.position);
      const c=b.getCenter(new Vector3());
      if(Math.abs(Math.abs(c.z+10)-1.7)<.08 && c.y>3.617 && c.y<4.65) {
        fittings.push({b,c,size:b.getSize(new Vector3())});
      }
    }
    const z=-8.3;
    for(let x=-11.25;x<12;x+=1.5) {
      const at=(y,dz=0)=>fittings.find(({c})=>c.distanceTo(new Vector3(x,y,z+dz))<.001);
      const foot=at(3.623), socket=at(3.667), tee=at(4.62), stem=at(4.59);
      assert(foot && socket && tee && stem,'Missing joint at '+[x,z]);
      assert(foot.size.distanceTo(new Vector3(.075,.01,.14))<.001);
      assert(boxes.some(([u,y,v,w,h,d])=>x===u && v===z && w>=foot.size.x && d>=foot.size.z &&
        Math.abs(y+h/2-foot.b.min.y)<.001 && y-h/2<=3.6065),'Plate needs a seat across the beam');
      assert(socket.b.intersectsBox(foot.b) && Math.abs(socket.b.max.y-foot.b.min.y-.089)<.001);
      assert(tee.b.intersectsBox(stem.b) && Math.abs(tee.c.y-stem.b.min.y-.06)<.001);
      for(const {size} of [socket,tee,stem]) {
        assert(size.x>.05 && size.x<.06 && size.z>.05 && size.z<.06,'Keep clearance for the 42 mm tube');
      }
      for(const k of sides) {
        const bolt=at(foot.b.max.y+.003,k*.051);
        assert(bolt && bolt.b.intersectsBox(foot.b) && bolt.size.z<.024,'Seat anchor head at '+[x,z]);
      }
    }
  });
  await t.test('Deck joints keep a dull edge and stop before the perforations',()=>{
    const decks=[];
    for(const {arguments:[mat,g,opt]} of surfaces.mock.calls) {
      if(mat!=='grating') continue;
      const b=new Box3().setFromBufferAttribute(g.attributes.position);
      if(Math.abs(b.max.y-3.605)>.001) continue;
      assert(opt.worldUV*20/1024<.02,'Check the slot width above the crossing');
      b.expandByVector(new Vector3(0,.005,0));
      decks.push(b);
    }
    assert.equal(decks.length,10);
    let edges=0;
    for(const {arguments:[g]} of details.mock.calls) {
      if(!g.attributes.color) continue;
      const p=g.attributes.position;
      for(let i=0;i<p.count;i+=4) {
        if(Math.abs(p.getY(i)-3.605)>.005) continue;
        const strip=new Box3().setFromArray(p.array.subarray(i*3,(i+4)*3));
        assert(!decks.some(b=>b.intersectsBox(strip)),'Solid wear or seam on open grating');
        // The raised lip of each joint can be 0.15 px wide at 1080p.
        // Bare zinc here reads as a dashed white line across the deck.
        if(strip.max.z-strip.min.z<3 || strip.max.x-strip.min.x>.009) continue;
        const c=g.attributes.color;
        for(let j=i;j<i+4;j++) {
          assert(.2126*c.getX(j)+.7152*c.getY(j)+.0722*c.getZ(j)<.08,'Bright lip on a dark panel');
        }
        edges++;
      }
    }
    assert.equal(edges,5);
  });
  await t.test('The paired fan return supports reach both clamps and the baffle',()=>{
    const supports=[],clamps=[];
    for(const {arguments:[g]} of details.mock.calls) {
      const b=new Box3().setFromBufferAttribute(g.attributes.position);
      const c=b.getCenter(new Vector3()), size=b.getSize(new Vector3());
      if(Math.abs(Math.abs(c.x)-6.5)>1 || Math.abs(c.y-1.07)>.17) continue;
      if(Math.abs(size.y-.631)<.001) supports.push({b,c});
      if(Math.abs(size.z-.046)<.001 && Math.abs(size.y-.154)<.001) clamps.push(b);
    }
    assert.equal(supports.length,8);
    assert.equal(clamps.length,16);
    for(const {b,c} of supports) {
      const x=Math.sign(c.x)*6.5;
      const face=x+.75*Math.sign(c.x-x);
      assert(b.min.x<=face && b.max.x>=face,'Bracket stops short of concrete');
      assert.equal(clamps.filter(clamp=>b.intersectsBox(clamp)).length,2,'Each rail takes a pair of returns');
    }
  });
  await t.test('Steam collars and shoes take the load without cutting through the roof braces', ()=>{
    // The mains run into walls at both ends. A connected-component
    // check alone misses a hanger that hangs clear of the pipe.
    const pipes=[],supports=[];
    for(const {mesh} of opaque) {
      if(['boiler','steel'].includes(mesh.material.name)) pipes.push(mesh);
      if(mesh.material.name.startsWith('detail-')) supports.push(mesh);
    }
    function bearing(centre,end) {
      // Cast inwards from the support, then outwards from the pipe.
      // The two front faces must meet along the actual load path.
      const length=end.distanceTo(centre);
      rays.far=length;
      rays.set(end,centre.clone().sub(end).normalize());
      const pipe=rays.intersectObjects(pipes,false)[0]?.distance;
      rays.set(centre,end.clone().sub(centre).normalize());
      const shoe=rays.intersectObjects(supports,false)[0]?.distance;
      assert(pipe+shoe<=length+.001,'No bearing at '+end.toArray());
    }
    for(const s of sides) {
      for(const z of [6.1*s,10.1*s]) {
        bearing(new Vector3(5*s,7.8,z),new Vector3(5*s,7.31,z));
        for(const k of sides) bearing(new Vector3(5*s,8.66,z),new Vector3(5*s+.563*k,8.66,z));
      }
      for(const x of [3*s,12*s,23*s]) for(const z of [16.6,17.38,22.6,23.4]) {
        bearing(new Vector3(x,4.51,z),new Vector3(x,4.04,z));
      }
    }
    const hangers=new Box3(new Vector3(-30,3.97,15.95),new Vector3(30,5.14,24.05));
    for(const {arguments:[,a],result:g} of beams.mock.calls) {
      const bounds=new Box3().setFromBufferAttribute(g.attributes.position);
      assert(!bounds.intersectsBox(hangers),'Knee inside boiler pipe rack at '+a.toArray());
    }
  });
  await t.test('Each intake light sits in its slot without lighting the underside of the housing', ()=>{
    const doors=game.level.doors.filter(d=>d.name==='Intake');
    assert.equal(doors.length,4);
    for(const {x,z} of doors) {
      const atDoor=structure.mock.calls.map(c=>c.arguments)
        .filter(([,u,,v])=>u===x && v===z);
      const [,,cy,,w,h,d]=atDoor.find(([material])=>material==='lightCool');
      const [,,by,,,bh]=atDoor.find(([material])=>material==='metalDark');
      const sources=game.level.interiorLights.map(l=>l.position)
        .filter(p=>Math.abs(p.x-x)<w/2 && Math.abs(p.z-z)<d/2 && Math.abs(p.y-cy)<h/2);
      assert.equal(sources.length,1,'Emitter outside the diffuser at '+[x,z]);
      assert(sources[0].y>=by-bh/2,'The downlight washes its own back plate at '+[x,z]);
    }
  });
  await t.test('Paired pressure lamps do not shine back onto the underside of each lock',()=>{
    const locks=game.level.doors.filter(d=>d.name==='Turbine lock');
    assert.equal(locks.length,3);
    for(const {x,z,top} of locks) {
      const [lamp,extra]=game.level.interiorLights.filter(l=>l.position.x===x && l.position.z===z);
      assert(lamp && !extra,'Share a single point between both lamps');
      assert(lamp.position.y>=top && lamp.position.y<top+.01,'A low source lights the underside at '+[x,z]);
      const area=4*Math.PI*lamp.userData.lampRadius**2;
      assert(Math.abs(area-2*1.18*.09)<.01,'Contact shadow samples must fit the two emitters');
    }
  });
  await t.test('Both air conditioner brackets bear on the isolators at each chiller', ()=>{
    // Bounds include the dangling drain. Intersect the steel angles
    // themselves where they meet the pads under the back of the case.
    const cases=[], surface=new MeshBasicMaterial({side:DoubleSide});
    for(const batch of game.level.propBatches) if(batch.name==='prop_aircon') {
      for(let i=0;i<batch.instanceCount;i++) {
        const part=new Mesh(batch.geometry,surface);
        part.applyMatrix4(batch.getMatrixAt(i,new Matrix4()));
        part.updateMatrixWorld();
        cases.push(part);
      }
    }
    for(const {x,z} of sides.flatMap(coldUnits)) {
      const feet=boxes.filter(([u,y,v,w,h,d])=>Math.abs(x-u)<.4 && Math.abs(z-v)<.1 &&
        Math.abs(y-h/2-3.829)<.005 && w<.1 && d<.4);
      assert.equal(feet.length,2);
      for(const [u,y,v,w,h,d] of feet) {
        for(const dx of [-.004,0,.004]) for(const dz of [-.169,-.161,-.153]) {
          assert(Math.abs(dx)<w/2 && Math.abs(z+dz-v)<d/2,'Pad under bracket');
          const at=new Vector3(u+dx,y,z+dz);
          const hit=new Raycaster(at,new Vector3(0,1,0),0,h).intersectObjects(cases,false)[0];
          assert(hit && Math.abs(hit.distance-h/2)<.004,'Unseated bracket at '+at.toArray());
        }
      }
    }
    surface.dispose();
  });
  await t.test('No isolated lamp, cap or fixture group hangs above the station', t=>{
    // A coarse test before the static merge. Allow 18 mm for proud
    // artwork and fasteners. Rotated parts can overlap in bounds yet
    // miss in reality, so check the joins in the field views as well.
    const items=[];
    const add=(name,bounds)=>items.push({name,bounds:bounds.expandByScalar(.009)});
    for(const {arguments:[m,g]} of parts.mock.calls) {
      if(!m.transparent) add(m.name,new Box3().setFromBufferAttribute(g.attributes.position));
    }
    for(const {arguments:[g,,kind]} of details.mock.calls) {
      add(kind || 'paint',new Box3().setFromBufferAttribute(g.attributes.position));
    }
    for(const m of game.level.propBatches) {
      const bounds=new Box3().setFromBufferAttribute(m.geometry.attributes.position);
      for(let i=0;i<m.instanceCount;i++) add(m.name,bounds.clone().applyMatrix4(m.getMatrixAt(i,new Matrix4())));
    }
    // Sweep along X, joining each intersecting pair to the same group.
    items.sort((a,b)=>a.bounds.min.x-b.bounds.min.x);
    const links=items.map((_,i)=>i);
    const root=i=>links[i]===i ? i : (links[i]=root(links[i]));
    for(const [i,{bounds:a}] of items.entries()) {
      for(let j=i+1;j<items.length && items[j].bounds.min.x<=a.max.x;j++) {
        if(a.intersectsBox(items[j].bounds)) links[root(j)]=root(i);
      }
    }
    const slab=items.findIndex(i=>i.name==='concreteFloor');
    assert(slab>=0,'Concrete floor missing');
    const floor=root(slab);
    const detached=items.filter((_,i)=>root(i)!==floor);
    assert.deepEqual(detached.slice(0,4).map(i=>[i.name,i.bounds.getCenter(new Vector3()).toArray()]),[]);
    t.diagnostic(items.length+' opaque parts and prop instances connected to the floor');
  });
  await t.test('The clerestory opens through the drawn wall and its collision host in both directions',()=>{
    const glass=new GlassBreak(game);
    assert.equal(glass.panes.length,80,'Eight lights in each of the ten windows');
    for(const pane of glass.panes) {
      assert(pane.material.transparent && pane.hosts?.size,'Clear glazing set into the pressure wall');
      for(const side of sides) {
        // Before the repair the apparent hole stopped at the dark
        // mounting plate, 43.5 mm behind the painted mountain view.
        const from=pane.c.clone().addScaledVector(pane.n,.64*side);
        const to=pane.c.clone().addScaledVector(pane.n,-.64*side);
        const dir=to.clone().sub(from).normalize();
        canRead(from,to);
        const wall=ph.raycast(from,dir,1.28);
        assert(wall && pane.hosts.has(wall.collider.handle));
        for(let i=0;i<3;i++) glass.bullet({},from,dir,wall.distance,null,wall);
        assert(pane.broken);
        assert(ph.lineOfSight(from,to) && !ph.raycast(from,dir,1.28));
        glass.reset();
        assert(!pane.broken && ph.raycast(from,dir,1.28));
      }
    }
  });
  await t.test('Caldera paint, concrete and rail finishes survive shader composition', ()=>{
    const snippets=new Map([
      ['concreteFloor',['float openHall =','float nearDrain =']],
      ['concreteWall',['float bore =']],['concreteDirty',['float bore =']],
      ['boiler',['float seep =']],['safetyRail',['diffuseColor.rgb *= .66;','float bare =']],
    ]);
    game.level.group.traverse(({material})=>{
      const expected=snippets.get(material?.name);
      if(!expected) return;
      const sh={...ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(sh);
      for(const fragment of expected) assert(sh.fragmentShader.includes(fragment),material.name+' missing '+fragment);
      if(material.name==='safetyRail') {
        const wear=sh.fragmentShader.match(/float grip =[\s\S]*?float wash =/);
        assert(wear && !wear[0].includes('totalEmissiveRadiance'),'Painted grip must not emit light');
      }
      snippets.delete(material.name);
    });
    assert.equal(snippets.size,0,'Missing materials '+[...snippets.keys()]);
  });
});
