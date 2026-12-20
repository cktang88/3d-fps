import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Matrix4, Raycaster, ShaderLib, Vector3 } from 'three';
import { canvasDocument, loadMap } from './depot_fixture.mjs';
import { G, groups } from '../../src/core/Physics.js';
import { MOVE } from '../../src/game/Player.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { Level } from '../../src/world/Level.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { coldUnits } from '../../src/world/maps/CalderaBulkheads.js';
import { relayFittings } from '../../src/world/maps/CalderaRelays.js';
import { calderaPrint, switchPosition } from '../../src/world/maps/CalderaPrint.js';
import { service, servicePanel } from '../../src/world/maps/CalderaService.js';
import { signPanel } from '../../src/world/maps/Signage.js';

const sides = [-1,1];
const goalZ = [-24,0,24,-13]; // Cold Run, turbines, boiler, gallery
const arrow = id => id === service.left ? -1 : id === service.right ? 1 : 0;

function relaySigns() {
  const signs = [];
  relayFittings({ box() {}, rod() {}, bolt() {} }, (id,x,y,z,yaw,w,h) => {
    signs.push({ id,x,y,z,yaw,w,h });
  });
  return signs;
}

test('Caldera exit directories point to real crossings on both sides of the intake', () => {
  const signs = relaySigns();
  for (const s of sides) for (const bank of sides) {
    const visible = signs.filter(p=>s*p.x>30 && Math.abs(p.z-bank*7)<1.5);
    const destinations = visible.filter(p=>p.id<4);
    assert.deepEqual(destinations.map(p=>p.id).sort(), bank<0?[0,1,3]:[1,2]);
    for (const label of destinations) {
      const [a,other] = visible.filter(p=>!!arrow(p.id) && p.y===label.y);
      assert(a && !other, 'One arrow per label');
      assert.equal(a.yaw,label.yaw);
      assert.equal(Math.sign(Math.sin(label.yaw)),s,'Directory faces doorway');
      // A viewer looking into the panel sees positive local X on the right.
      const dir = -Math.sin(a.yaw)*arrow(a.id);
      assert.equal(Math.sign(dir),Math.sign(goalZ[label.id]-a.z));
      assert.equal(Math.sign(a.z-label.z),Math.sign(dir),'Arrow at travel end');
      assert(Math.abs(a.z-label.z)>(a.w+label.w)/2,'Independent enamel panels');
    }
  }
});

test('Caldera crossing markers clear the aisle and point inwards in either direction', () => {
  const signs = relaySigns().filter(p=>Math.abs(p.x)>30 && Math.abs(Math.cos(p.yaw))>.99);
  const legends = signs.filter(p=>p.id<4);
  assert.equal(legends.length,12);
  for(const label of legends) {
    const [a,other] = signs.filter(p=>!!arrow(p.id) && p.z===label.z && p.x*label.x>0);
    assert(a && !other);
    assert.equal(a.yaw,label.yaw);
    assert(Math.abs(label.z-goalZ[label.id])<2,'Destination within 2 m of turn');
    assert(Math.min(a.y-a.h/2,label.y-label.h/2)>2.9);
    assert(Math.cos(a.yaw)*arrow(a.id)*a.x<0,'Towards the center of the plant');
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
  const { relief,instruments } = calderaPrint();
  for(const caption of ['EXTRACT FAN','MOTOR','CONDENSATE','LEVEL','COOLING LOOP','SUPPLY',
    'COOLING WATER','PUMP HEADER','FIELD SUPPLY',
    '14.0 °C','18.5 °C','MOTOR SUPPLY','400 V AC','CH01','CH02','CH03','CH04']) {
    assert(labels.has(caption),caption);
  }
  for (const id of [service.fan,service.return,service.cooler,service.feeder]) {
    const panels = relief[id];
    const feeder=id===service.feeder;
    assert.equal(panels.filter(p=>p[5]).length,feeder?1:6,'Round switches and lenses');
    const w=feeder ? .645 : .82, h=feeder ? .435 : .914;
    const {uv,normal,position} = servicePanel(w,h,panels).attributes;
    assert(uv.array.every(n=>n>=0 && n<=1));
    const vector=new Vector3();
    for(let i=0;i<position.count;i++) {
      assert(Math.abs(vector.fromBufferAttribute(normal,i).length()-1)<1e-5);
      assert(Math.abs((uv.getX(i)-.5)*w-position.getX(i))<1e-5);
      assert(Math.abs((uv.getY(i)-.5)*h-position.getY(i))<1e-5);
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
  const {cells,canvas}=calderaPrint();
  const plannedArrows=relaySigns().filter(p=>arrow(p.id) && Math.abs(Math.abs(p.z)-7)<1.5);
  const ph=game.physics, down=new Vector3(0,-1,0);
  const body=new ph.R.Capsule(MOVE.standHeight/2-MOVE.radius,MOVE.radius);
  const rotation={x:0,y:0,z:0,w:1};
  let checked=0,controls=0,directories=0,locks=0;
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
    // Both signPanel and the simple hazard film start with their
    // front quad. The folded lip behind it seats in the back plate.
    const face=new Box3().setFromArray(g.attributes.position.array.subarray(0,12));
    const p=face.getCenter(new Vector3()), r=face.getSize(new Vector3()).multiplyScalar(.5);
    const hit=boxes.find(box=>cutsFace(p,r,box));
    assert(!hit,'Sign at '+p.toArray()+' intersects box '+hit);
    // Search behind the central 80% of the legend. Allow a backing
    // bracket for dimensional panels and a narrow lift for hazard film.
    const depth=g.attributes.position.count===4 ? .013 : .068;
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
    if (Math.abs(p.x)>30 && Math.abs(p.x)<31 && Math.abs(Math.abs(p.z)-7)<1.5) {
      canRead(new Vector3(Math.sign(p.x)*35.42,1.67,Math.sign(p.z)*5.65),p);
      // The second arrow in a pair uses reversed artwork. Verify the
      // direction present on the mesh, including the UV orientation.
      const i=plannedArrows.findIndex(a=>Math.abs(a.z-p.z)<.001 && Math.abs(a.y-p.y)<.001 && a.x*p.x>0);
      if(i>=0) {
        const uv=g.attributes.uv, left=uv.getX(0), right=uv.getX(2);
        const center=canvas.width*(left+right)/2;
        const id=[service.left,service.right].find(id=>Math.abs(center-cells[id][0]-cells[id][2]/2)<.01);
        assert.equal(arrow(id)*Math.sign(right-left),arrow(plannedArrows[i].id));
        plannedArrows.splice(i,1);
      }
      directories++;
    }
    // The top half of TURBINES at the north pressure lock previously
    // slipped behind the lower lip of the cable tray under the gallery.
    if (Math.abs(p.x)<.01 && p.z<-8 && p.z>-9) {
      for(const side of sides) canRead(new Vector3(0,1.67,-10.49),p.clone().add(new Vector3(.57*r.x*side,.57*r.y,0)));
      locks++;
    }
    checked++;
  }
  assert(checked && boxes.length,'Map fixtures or panel artwork missing');
  assert.equal(directories,20,'Both arrows and labels visible through all four doors');
  assert.equal(plannedArrows.length,0,'Every planned arrow has a printed face');
  assert.equal(locks,1,'Turbine lock sign visible under the gallery');
  assert(controls>0);
  t.diagnostic(checked+' faces checked against '+boxes.length+' upright boxes, '+controls+' controls at two distances');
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
      ['boiler',['float seep =']],['safetyRail',['float bare =']],
    ]);
    game.level.group.traverse(({material})=>{
      const expected=snippets.get(material?.name);
      if(!expected) return;
      const sh={...ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(sh);
      for(const fragment of expected) assert(sh.fragmentShader.includes(fragment),material.name+' missing '+fragment);
      snippets.delete(material.name);
    });
    assert.equal(snippets.size,0,'Missing materials '+[...snippets.keys()]);
  });
});
