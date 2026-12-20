import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, FrontSide, Mesh, Raycaster, ShaderLib, Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { underRoof } from '../../src/world/ambience/PlaceAudio.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { Level } from '../../src/world/Level.js';
import { produce } from '../../src/world/maps/SaffronDetail.js';
import { citrusFront } from '../../src/world/maps/SaffronFronts.js';
import { fruitStack, fruitStand, preserveGlass } from '../../src/world/maps/SaffronProduce.js';
import { loadMap } from './depot_fixture.mjs';

// Check the rendered, faceted surfaces independently of the placement
// solver. Dimensions are in metres. The largest grade is a 92 mm orange.
function fruitMesh(p, slot, variety) {
  let mesh;
  produce({mesh(_,g){mesh=g;}},{add(){}},null,0,0,0,variety,slot,p);
  const vertices = mesh.attributes.position;
  return (x,y,z) => {
    let extent = -Infinity;
    for (let i=0; i<vertices.count; i++) extent = Math.max(extent,
      vertices.getX(i)*x + vertices.getY(i)*y + vertices.getZ(i)*z);
    return extent/Math.hypot(x,y,z);
  };
}

test('Saffron citrus fits its slats and rests on the tray or a lower fruit', () => {
  for (const variety of [-1,0,1]) for (const seed of [-41.7,2.65,48.5,66.2]) {
    const batch = fruitStack(variety,seed);
    assert.deepEqual(batch,fruitStack(variety,seed));
    assert.equal(batch.filter(p=>!p.raised).length,24);
    assert(batch.length > 24);
    const radius = batch.map((p,i)=>fruitMesh(p,i,variety));
    const [low,high] = variety===-1 ? [.068,.078] : [.081,.092];
    for (const [i,p] of batch.entries()) {
      assert(2*p.r>=low && 2*p.r<=high);
      for (const s of [-1,1]) {
        assert(s*p.u+radius[i](s,0,0) < .275);
        assert(s*p.v+radius[i](0,0,s) < .188);
      }
      if (!p.raised) {
        assert(Math.abs(p.h-radius[i](0,-1,0)-.014)<.002);
        continue;
      }
      let gap = Infinity;
      for (const [j,q] of batch.entries()) {
        if (q.raised) continue;
        const u=q.u-p.u, h=q.h-p.h, v=q.v-p.v;
        gap = Math.min(gap,Math.hypot(u,h,v)-radius[i](u,h,v)-radius[j](-u,-h,-v));
      }
      assert(gap>=-.002 && gap<=.004, 'upper fruit gap '+gap);
    }
  }
});

const counters = [[6,-3.6,1,false],[-6.6,4.8,-1,false],[-7.8,20.5,1,true],[7.8,24.5,-1,true]];

test('case floors, lid boards, jars and scale feet bear on solid supports', () => {
  const glass = preserveGlass();
  let count = 0;
  for (const [x,z,face] of counters) {
    const detail = new DetailLayer(), shells = [];
    fruitStand({mesh(material,g) {
      if (material===glass) shells.push(g);
    }},detail,()=>{},null,x,z,face,glass);
    // The six cases share one saw cut per component. Identify them by
    // width, which stays constant as the trays tip toward the customer.
    const part = geometry=>{
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      return {mesh:new Mesh(geometry),box,center:box.getCenter(new Vector3())};
    };
    const parts = (kind,...widths) => detail.batches.get(kind).map(({geometry})=>part(geometry))
      .filter(({box})=>!widths.length || widths.some(w=>Math.abs(box.max.x-box.min.x-w)<.00001));
    const planks = (...widths)=>parts('wood',...widths).map(p=>p.mesh);
    const floors = planks(.58), sides = planks(.016);
    const risers = planks(.45,.596), battens = parts('wood',.542);
    const lids = parts('wood',.579), feet = parts('metal',.029);
    assert.deepEqual([floors.length,battens.length,lids.length,feet.length],[6,12,10,4]);
    // Test the actual surfaces on both sides of a joint. Allow up to
    // 2 mm of bedding or 1 mm of clearance. The worktop is 1 m high.
    function contact(part,supports,dx,dz,up=false) {
      const y = up ? part.box.max.y : part.box.min.y;
      const from = new Vector3(part.center.x+dx,y+(up?-.01:.01),part.center.z+dz);
      const ray = new Raycaster(from,new Vector3(0,up?1:-1,0),0,.04);
      const hit = ray.intersectObjects(supports,false)[0];
      const gap = hit ? hit.distance-.01 : supports===risers ? y-1 : Infinity;
      assert(gap>=-.002 && gap<=.001,'gap '+gap+' at '+from.toArray());
    }
    for (const s of [-1,1]) {
      for (const batten of battens) {
        contact(batten,floors,.22*s,0,true);
        contact(batten,risers,.22*s,0);
      }
      for (const lid of lids) contact(lid,sides,.281*s,0);
    }
    for (const foot of feet) contact(foot,risers,0,0);
    const fillings=parts('leaf',.0792), caps=parts('stainless');
    for (const jar of shells.map(part)) {
      count++;
      for (const u of [-.026,.026]) for (const v of [-.026,.026]) contact(jar,risers,u,v);
      const sameAxis = ({center})=>Math.hypot(center.x-jar.center.x,center.z-jar.center.z)<.0001;
      const filling=fillings.find(sameAxis), cap=caps.find(sameAxis);
      assert(filling && cap);
      assert(Math.abs(filling.box.min.y-jar.box.min.y-.004)<.0001);
      assert(Math.abs(cap.box.min.y-filling.box.max.y-.00635)<.0001);
      assert(Math.abs(jar.box.max.y-cap.box.min.y-.0005)<.0001);
    }
  }
  assert.equal(count,42);
});

test('Saffron market access, sightlines and support', async t => {
  const surrounds = [], thresholds = [], hangers = [], globes = [];
  const beds = [], stems = [], trunks = [];
  const original = Level.prototype.box;
  t.mock.method(Level.prototype,'box',function (...args) {
    const [mat,x,y,z,w,h,d,options] = args;
    if (mat==='ground' && y>0) beds.push({x,z,w,d,top:y+h/2});
    if (mat==='limestone' && w===1.48 && h===2.12 && d===.12)
      surrounds.push({x,y,z,yaw:options.rot});
    return original.apply(this,args);
  });
  const cylinder = Level.prototype.cyl;
  t.mock.method(Level.prototype,'cyl',function (...args) {
    const [material,a,b,radius] = args;
    if (material==='woodDark' && radius===.18 && b.y-a.y>2) trunks.push(a);
    if (material==='metalDark' && radius===.021) hangers.push([a,b]);
    if (material==='light') globes.push(a.clone().lerp(b,.5));
    return cylinder.apply(this,args);
  });
  const rod = DetailLayer.prototype.rod;
  t.mock.method(DetailLayer.prototype,'rod',function (a,b,r,color,kind,...rest) {
    if (kind==='leaf' && r===.0037) stems.push(a);
    return rod.call(this,a,b,r,color,kind,...rest);
  });
  const addBox = DetailLayer.prototype.box;
  t.mock.method(DetailLayer.prototype,'box',function (...args) {
    const [x,y,z,w,h,d,,kind,,yaw] = args;
    if (kind==='stone' && y===.042 && h===.077 && d===.224)
      thresholds.push({x,z,width:w-.32,yaw});
    return addBox.apply(this,args);
  });
  const game = await loadMap('saffron');
  const {level, nav, physics} = game;
  t.after(()=>physics.world.free());
  await t.test('the preserve glass uses one front surface pass for the four stands', () => {
    const jars=level.group.children.filter(o=>o.material?.name==='preserveGlass');
    assert.equal(jars.length,1);
    const {material:m,castShadow}=jars[0];
    assert(!castShadow && m.transparent && !m.depthWrite && m.side===FrontSide);
    assert(!m.transmission && m.userData.glass===false && m.opacity>0 && m.opacity<.15);
    const shader={...ShaderLib.standard,uniforms:{}};
    m.onBeforeCompile(shader);
    assert.match(shader.fragmentShader,/float rim =/);
    assert.match(shader.fragmentShader,/vec3 glassSpec = totalSpecular/);
    assert.match(shader.fragmentShader,/outgoingLight \+= glassSpec/);
  });
  // The static batches can span the whole city. Restrict each short
  // sightline to tiles touching the segment, retaining the full geometry.
  level.group.updateMatrixWorld(true);
  const surfaces = level.group.children.filter(m=>m.isMesh && !m.material.transparent).map(mesh=>({
    mesh, tiles:mesh.userData.batchRanges?.map(({box,start,end})=>({
      bounds:box.clone().applyMatrix4(mesh.matrixWorld),start,count:end-start,
    })),
  }));
  const ray = new Raycaster(), segment = new Box3();
  function sightline(eye,target) {
    const origin = new Vector3(...eye), end = new Vector3(...target);
    segment.setFromPoints([origin,end]).expandByScalar(.005);
    const direction = end.sub(origin);
    const distance = direction.length();
    ray.set(origin,direction.normalize());
    ray.far = distance+.005;
    const hits = [];
    for (const {mesh,tiles} of surfaces) {
      if (!tiles) ray.intersectObject(mesh,false,hits);
      else {
        const geometry = mesh.geometry, {start,count} = geometry.drawRange;
        for (const tile of tiles) if (tile.bounds.intersectsBox(segment)) {
          geometry.setDrawRange(tile.start,tile.count);
          ray.intersectObject(mesh,false,hits);
        }
        geometry.setDrawRange(start,count);
      }
    }
    return hits[0];
  }
  function printedFace(eye,target) {
    const hit = sightline(eye,target);
    assert.equal(hit?.object.material.name,'prices','unreadable print at '+target);
    assert(hit.point.distanceTo(new Vector3(...target))<.001);
  }
  function standing(x,z) {
    const v = new Vector3(x,0,z);
    const p = nav.query.findNearestPoly(v,{halfExtents:{x:.06,y:.22,z:.06}});
    assert(p.nearestRef && Math.hypot(p.nearestPoint.x-x,p.nearestPoint.z-z)<.06, 'no floor at '+x+', '+z);
  }
  function solid(p) {
    let found = false;
    physics.world.intersectionsWithPoint(p,c=>{
      if (c.shapeType()===1) found=true;
      return true;
    });
    return found;
  }
  for (const [x,z,face,end] of counters) {
    const signs = [], crops = [[],[],[]];
    // Record the individual fruit centers before static merging. The
    // sightline check below uses the actual merged surfaces in the level.
    const stand = {mesh(material,g) {
      if (material!==null) return;
      g.computeBoundingSphere();
      crops[Math.floor(3*g.attributes.uv.getY(0))].push(g.boundingSphere.center);
    }};
    fruitStand(stand,new DetailLayer(level),(...v)=>signs.push(v),null,x,z,face,preserveGlass());
    const customer = [x,1.67,z+2.32*face];
    const prices = signs.filter(([id])=>id.startsWith('price'));
    assert.equal(prices.length,3);
    for (const [,u,y,v,w,h,yaw,roll] of prices) {
      assert(Math.abs(u-x)<1.4 && y>1 && y<1.4);
      assert((v-z)*face>.5 && w<.22 && h<.15 && Math.cos(yaw)*face>.99);
      printedFace(customer,[u,y,v]);
      // The customer needs to see both the name and the price near
      // the corners. A visible center alone can hide an overlapping box.
      const c = Math.cos(roll), s = Math.sin(roll);
      const read = (a,b)=>printedFace(customer,[u+face*(a*c-b*s),y+a*s+b*c,v]);
      for (const a of [-.39*w,.39*w]) for (const b of [-.36*h,.36*h]) read(a,b);
      // Check the inside edges of the origin and grade either side of the clip.
      for (const a of [-.115*w,.115*w]) read(a,-.4*h);
    }
    const dial = signs.filter(([id])=>id==='dial');
    assert.equal(dial.length,2);
    assert(Math.cos(dial[0][6]-dial[1][6])<-.99);
    const [,u,,v,,,yaw] = dial[0];
    assert(Math.abs(end ? Math.sin(yaw) : Math.cos(yaw))>.99);
    const seller = end ? [x-2.21*face,v] : [u,z-1.26*face];
    standing(...seller);
    assert(Math.hypot(seller[0]-u,seller[1]-v)<.81);
    printedFace([seller[0],1.67,seller[1]],[u,dial[0][2],v]);
    standing(x,z+face*1.48);
    const operator = end ? [seller[0],1.67,seller[1]] : [x,1.67,z-1.33*face];
    standing(operator[0],operator[2]);
    for (const [variety,fruit] of crops.entries()) {
      fruit.sort((a,b)=>b.y-a.y);
      for (const eye of [customer,operator]) {
        const visible = fruit.some(center=>{
          const hit = sightline(eye,center.toArray());
          return hit?.object.material.name==='citrus' && Math.floor(3*hit.uv.y)===variety;
        });
        assert(visible,'hidden citrus tray '+variety+' from '+eye);
      }
    }
  }
  for (const s of [-1,1]) {
    const {center,windows} = citrusFront(s);
    standing(center,-5.68);
    for (const x of windows) assert(Math.abs(x-center)-.835 > 1.152);
    for (const z of [9.42,14.56]) standing(s*19,z);
    for (const f of [-1,1]) {
      standing(s*33.34,f*13.94);
      standing(s*38.1,f*24.1);
      standing(s*41.16,f*5.28);
      standing(s*26.25,f*30.11);
    }
  }
  for (const x of [-1.91,1.76]) standing(x,30.1);
  await t.test('the stone rims retain soil around the palms and flower stems', () => {
    assert.equal(beds.length,14);
    assert.equal(trunks.length,beds.length);
    const inside = (x,z)=>beds.find(b=>Math.abs(x-b.x)<b.w/2 && Math.abs(z-b.z)<b.d/2);
    for (const [x,y,z] of [...stems,...trunks]) {
      const bed = inside(x,z);
      assert(bed && bed.top>y && bed.top-y<.01,'unrooted plant at '+[x,y,z]);
    }
    for (const bed of beds) {
      const {x,z,w,d,top} = bed;
      assert(stems.some(([u,,v])=>inside(u,v)===bed));
      for (const [u,v] of [[w/2+.06,0],[-w/2-.06,0],[0,d/2+.06],[0,-d/2-.06]]) {
        const hit = sightline([x+u,top+.04,z+v],[x+u,top,z+v]);
        assert(hit && hit.point.y>top+.01 && hit.point.y<top+.04,'exposed soil edge');
      }
    }
  });
  await t.test('the packing boards stay level with the bench collider', () => {
    for (const [x,z] of counters) for (let i=0;i<8;i++) {
      const v=z+(i-3.5)*.1925;
      const board=sightline([x,1.002,v],[x,.99,v]);
      assert(board && Math.abs(board.point.y-1)<.0001,'missing board at '+[x,v]);
    }
  });
  await t.test('canvas shelters the stock and shop aprons while the lanes stay open to rain', () => {
    const dry = (x,z,y=1.67)=>underRoof(level,new Vector3(x,y,z));
    for (const [x,z] of counters) {
      for (const u of [-1.5,0,1.5]) for (const v of [-.61,.61]) assert(dry(x+u,z+v));
    }
    for (const s of [-1,1]) {
      const x = citrusFront(s).center;
      assert(dry(x,-5.68) && !dry(x,-4.38));
      assert(dry(18.55*s,.35*s));
    }
    assert(dry(0,-22,4.47) && !dry(0,-22,7.6));
    assert(!dry(0,4.5) && !dry(2.1,0) && !dry(0,-16,2));
  });
  await t.test('market signs face the street at the turns and the stair', () => {
    for (const s of [-1,1]) {
      printedFace([34.42*s,1.67,.2*s],[31.219*s,2.25,0]);
      printedFace([18.1*s,1.67,2.4],[19*s,5.43,6.87]);
      printedFace([19*s,1.67,20.4],[19*s,5.43,17.13]);
      printedFace([28.22*s,1.67,4.1*s],[29.756*s,2.194,4.69*s]);
    }
    printedFace([0,4.47,-22.6],[0,4.543,-24.303]);
    printedFace([6.38,1.67,-11.23],[6.6,2.31,-14.39]);
    printedFace([0,1.67,26.2],[-1.91,2.985,30.842]);
  });
  await t.test('the citrus seal fits the exposed return from both approaches', () => {
    for (const eye of [[.611,1.67,23.33],[3.31,1.67,25.19]]) {
      standing(eye[0],eye[2]);
      for (let i=0;i<12;i++) {
        const a = i*Math.PI/6;
        const x = 3.37+.469*Math.cos(a), y = 2.07+.469*Math.sin(a);
        assert(solid(new Vector3(x,y,26.65)));
        assert(!solid(new Vector3(x,y,26.36)));
        const hit = sightline(eye,[x,y,26.53]);
        assert.equal(hit?.object.material.name,'detail-stone','hidden rim at '+[x,y]);
        assert(Math.abs(hit.point.z-26.517)<.005,'blocked from '+eye+' at '+[x,y]);
      }
    }
  });
  await t.test('each lantern reaches a support and glowing lamps have a source', () => {
    assert(hangers.length>0 && globes.length>0);
    const lights = level.interiorLights;
    assert.equal(lights.length,globes.length);
    const occupied = new Set();
    for (const [base,top] of hangers) {
      // Pass beside the suspension rod, finishing just inside the beam.
      const x = top.x+.04;
      const mount = sightline([x,top.y-.215,top.z],[x,top.y+.012,top.z]);
      assert(mount,'unsupported lantern at '+base.toArray());
      const glass = base.clone();
      glass.y-=.315;
      const nearest = lights.filter(l=>l.position.distanceTo(glass)<.68);
      const glowing = globes.some(g=>g.distanceTo(glass)<.005);
      assert.equal(nearest.length,glowing?1:0);
      if (glowing) {
        // Trading-hour lamps light sheltered shops and passageways.
        // The open lane uses reflected daylight on its amber glass.
        assert(underRoof(level,glass),'lit fixture in open daylight at '+glass.toArray());
        occupied.add(nearest[0]);
      }
      const foot = new Vector3(base.x,base.y>5?2.8:0,base.z);
      const below = nav.query.findNearestPoly(foot,{halfExtents:{x:.34,y:.21,z:.34}});
      assert(below.nearestRef && base.y-.64-below.nearestPoint.y>2.1);
    }
    assert.equal(occupied.size,lights.length);
  });
  await t.test('all closed entries have a clear approach, backing and readable street number', () => {
    assert(thresholds.length>0);
    for (const {x,z,width,yaw} of thresholds) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      // The threshold projects 99 mm beyond the face of the wall.
      const at = (u,y,v)=>new Vector3(x+u*cos+(v-.099)*sin,y,z-u*sin+(v-.099)*cos);
      const eye = at(0,1.67,.95);
      standing(eye.x,eye.z);
      printedFace(eye.toArray(),at(width/2+.287,1.856,.089).toArray());
      for (const u of [-width/2-.095,0,width/2+.095]) for (const y of [.28,1.1,2.125]) {
        assert(solid(at(u,y,-.18)),'unsupported entrance at '+x+', '+z);
        assert(!solid(at(u,y,.31)),'obstructed entrance at '+x+', '+z);
      }
    }
  });
  await t.test('window corners have backing and clear the adjoining roofs', () => {
    assert(surrounds.length>0);
    for (const {x,y,z,yaw} of surrounds) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const point = (u,h,v) => new Vector3(x+u*cos+v*sin,y+h,z+v*cos-u*sin);
      assert(solid(point(0,0,-.26)), 'no wall at '+x+', '+z);
      for (const u of [-.73,-.36,0,.36,.73]) for (const h of [-.92,0,.92]) {
        const p = point(u,h,.265);
        assert(!solid(p),'window inside building at '+p.toArray());
      }
    }
  });
  await t.test('window trim leaves masonry between openings on the same wall', () => {
    // Rapier sees the wall behind both windows. Test the actual reveal
    // spacing as well, including the sill and projecting head.
    for (const [i,a] of surrounds.entries()) {
      const nx = Math.sin(a.yaw), nz = Math.cos(a.yaw);
      for (const b of surrounds.slice(i+1)) {
        if (Math.cos(a.yaw-b.yaw)<.99) continue;
        const dx = b.x-a.x, dz = b.z-a.z;
        if (Math.abs(nx*dx+nz*dz)>.01) continue;
        const span = Math.abs(nz*dx-nx*dz);
        const rise = Math.abs(b.y-a.y);
        assert(span>=1.67+.1 || rise>=1.09+1.125+.1,
          'shutters share trim at '+[a.x,a.y,a.z]+' and '+[b.x,b.y,b.z]);
      }
    }
  });
  await t.test('a player can use each counter for cover and back out', () => {
    const player = game.player ??= new Player(game);
    function move(frames,cmd={}) {
      for (let i=0; i<frames; i++) {
        player.update(1/60,{moveX:0,moveY:0,...cmd});
        physics.step(1/60);
      }
    }
    for (const [x,z,face] of counters) {
      player.spawn(new Vector3(x,.023,z+face*2.32),face<0 ? Math.PI : 0);
      move(8);
      move(44,{moveY:1});
      const gap = (player.position.z-z)*face-.77-MOVE.radius;
      assert(gap>=0 && gap<.08 && player.grounded && !player.mantle);
      move(1,{crouchPressed:true});
      move(22,{aim:true,leanLeft:true});
      assert(player.crouching && player.lean<-.65);
      move(31,{aim:true,leanRight:true});
      assert(player.lean>.65);
      move(1,{crouchPressed:true});
      move(19,{aim:true});
      assert(!player.crouching && player.canStand());
      move(20,{moveY:-1});
      assert((player.position.z-z)*face>2 && !player.mantle);
    }
  });
});
