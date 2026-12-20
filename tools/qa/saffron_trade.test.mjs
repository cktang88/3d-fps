import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, FrontSide, Mesh, Raycaster, ShaderLib, Vector3 } from 'three';
import { MOVE, Player } from '../../src/game/Player.js';
import { underRoof } from '../../src/world/ambience/PlaceAudio.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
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

test('upper citrus settles into stable pockets on the inclined and level trays',()=>{
  let cases=0, fifth=0;
  for(const [x,z,,covered] of counters) {
    const seed=x*7.32+z*.84;
    const grade=x>0 ? [1,-1,0] : [-1,0,1];
    for(const tray of [0,1,2,covered ? 4 : x<0 ? 3 : 5]) {
      const angle=tray<3 ? .224+.024*Math.sin(seed+tray) : 0;
      const variety=grade[tray%3];
      const fruit=fruitStack(variety,seed+tray*2.37,angle);
      const radius=fruit.map((p,i)=>fruitMesh(p,i,variety));
      const floor=fruit.filter(p=>!p.raised);
      if(floor.length===30) {
        assert.equal(variety,-1);
        assert(angle>0);
        fifth++;
      } else assert.equal(floor.length,24);
      assert(fruit.length>floor.length);
      // A packed lemon rests on its side. The pile should also have
      // fruit turned across the tray, along the tray and facing away.
      if(variety<0) assert(floor.every(p=>Math.abs(Math.cos(p.tilt))<.5));
      for(const axis of [Math.sin,Math.cos]) for(const s of [-1,1])
        assert(floor.some(p=>s*axis(p.turn)>.7));
      for(const [i,p] of fruit.entries()) {
        for(const s of [-1,1]) {
          assert(s*p.u+radius[i](s,0,0)<.275);
          assert(s*p.v+radius[i](0,0,s)<.188);
        }
        if(!p.raised) assert(Math.abs(p.h-.014-radius[i](0,-1,0))<.00001);
        if(i<6) assert(.188-p.v-radius[i](0,0,1)<.001);
        const supports=[];
        for(let j=0;j<i;j++) {
          const q=fruit[j], u=q.u-p.u, v=q.v-p.v, h=q.h-p.h;
          const distance=Math.hypot(u,h,v);
          if(distance>.1)continue;
          const gap=distance-radius[i](u,h,v)-radius[j](-u,-h,-v);
          assert(gap>-.00161,'excess compression at '+[x,z,tray,i,j]);
          if(!q.raised && gap<.001)
            supports.push(Math.atan2(v+h*Math.tan(angle),u));
        }
        if(!p.raised)continue;
        // Looking down gravity, no open half-plane through the upper
        // centre should hold every support. Check the wraparound too.
        assert(supports.length>=3,'too few contacts at '+[x,z,tray,i]);
        supports.sort((a,b)=>a-b);
        supports.push(supports[0]+2*Math.PI);
        for(let n=1;n<supports.length;n++)assert(supports[n]-supports[n-1]<Math.PI);
      }
      cases++;
    }
  }
  assert.equal(cases,16);
  assert(fifth>0 && fifth<4);
});

test('case floors, lid boards, jars and scale feet bear on solid supports', () => {
  const glass = preserveGlass();
  let count = 0;
  for (const [x,z,face] of counters) {
    const detail = new DetailLayer(), shells = [], pulp = [], paper = [];
    fruitStand({mesh(material,g) {
      if (material===glass) shells.push(g);
    }},detail,{print(){},surface(id,g){(id.startsWith('jam') ? paper : pulp).push(g);}},null,x,z,face,glass);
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
    const fillings=pulp.map(part), wraps=paper.map(part), caps=parts('stainless');
    for (const jar of shells.map(part)) {
      count++;
      for (const u of [-.026,.026]) for (const v of [-.026,.026]) contact(jar,risers,u,v);
      const sameAxis = ({center})=>Math.hypot(center.x-jar.center.x,center.z-jar.center.z)<.0001;
      const filling=fillings.find(sameAxis), cap=caps.find(sameAxis), band=wraps.find(sameAxis);
      assert(filling && cap && band);
      assert(Math.abs(filling.box.min.y-jar.box.min.y-.004)<.0001);
      assert(Math.abs(cap.box.min.y-filling.box.max.y-.00635)<.0001);
      assert(Math.abs(jar.box.max.y-cap.box.min.y-.0005)<.0001);
      const ray=new Raycaster();
      const p=new Vector3(), outward=new Vector3();
      // A shopper faces the printed center, even on a turned jar.
      const origin=band.center;
      ray.set(p.copy(origin).addScaledVector(outward.set(0,0,face),.06),outward.negate());
      const [ink]=ray.intersectObject(band.mesh,false);
      assert(ink && Math.abs(ink.uv.x-.5)<.15);
      // The paper must fit the glass all the way round.
      for (let i=0;i<56;i++) {
        const angle=i*Math.PI/28;
        outward.set(Math.cos(angle),0,Math.sin(angle));
        ray.set(p.copy(origin).addScaledVector(outward,.06),outward.negate());
        const [outer]=ray.intersectObject(band.mesh,false);
        const [inner]=ray.intersectObject(jar.mesh,false);
        assert(outer && inner);
        const depth=inner.distance-outer.distance;
        assert(depth>.00028 && depth<.00031,'label thickness '+depth);
        // The rolled lower edge of the cap must meet the neck.
        // Trace the lip just inside both ends of their overlap.
        for (const end of [0,1]) {
          ray.ray.origin.y=end ? jar.box.max.y-.00004 : cap.box.min.y+.00004;
          const [rim]=ray.intersectObject(jar.mesh,false);
          const [lid]=ray.intersectObject(cap.mesh,false);
          assert(rim && lid && (end ? rim.distance>lid.distance : lid.distance>rim.distance));
        }
      }
      // Check through the curved shoulder at every meridian. The body
      // and the glass can be rotated differently to vary the peel.
      const {position}=filling.mesh.geometry.attributes;
      for (let i=0;i<position.count;i++) {
        p.fromBufferAttribute(position,i);
        outward.subVectors(p,jar.center).setY(0);
        if (outward.lengthSq()<1e-9) continue;
        outward.normalize();
        ray.set(p.addScaledVector(outward,.05),outward.negate());
        const hit=ray.intersectObject(jar.mesh,false)[0];
        const clearance=.05-(hit?.distance??Infinity);
        assert(clearance>.001 && clearance<.01,'marmalade outside shoulder '+clearance);
      }
    }
  }
  assert.equal(count,42);
});

test('Saffron market access, sightlines and support', async t => {
  const surrounds = [], glazing = [], vines = [], thresholds = [], hangers = [], globes = [], hoods = [];
  const boards = [], plaques = [], rugs = [], mounts = [], pegs = [], guards = [], bars = [];
  const beds = [], mounds = [], stems = [], tips = [], heads = [], trunks = [];
  const tracks=[], sockets=[], stops=[], stiles=[], ironwork=[];
  let preserves=0;
  // Measure individual hanging stock and sign faces before static merging.
  function panel(collection,g) {
    g.computeBoundingBox();
    const size=g.boundingBox.getSize(new Vector3());
    const corners=[0,1,2,3].map(i=>new Vector3().fromBufferAttribute(g.attributes.position,i));
    collection.push({width:Math.max(size.x,size.z),height:size.y,corners});
  }
  const mesh = Level.prototype.mesh;
  t.mock.method(Level.prototype,'mesh',function (m,g,...rest) {
    const name = typeof m==='string'?m:m?.name;
    if (name==='bougainvillea') {
      g.computeBoundingBox();
      vines.push(g.boundingBox.clone());
    }
    if (name==='saffronGlazing' && g.type==='PlaneGeometry') {
      g.computeBoundingBox();
      glazing.push({center:g.boundingBox.getCenter(new Vector3()),
        normal:new Vector3().fromBufferAttribute(g.attributes.normal,0),width:g.parameters.width,height:g.parameters.height});
    }
    if (name==='prices') {
      // Only the preserves should receive the edge transmission term.
      const gel=g.type==='LatheGeometry', {uv}=g.attributes;
      if (gel) preserves++;
      for (let i=0;i<uv.count;i++) assert.equal(uv.getX(i)>.6042 && uv.getY(i)<.3333,gel);
    }
    if (name==='ground' && g.attributes.position.getY(0)>.8) {
      const {position,uv}=g.attributes;
      for (let i=0;i<uv.count;i++) {
        assert(Math.abs(position.getX(i)-uv.getX(i)*.94)<1e-5);
        assert(Math.abs(position.getZ(i)-uv.getY(i)*.94)<1e-5);
      }
      mounds.push(new Mesh(g));
    }
    if (name==='palmBark') {
      g.computeBoundingBox();
      const root=g.boundingBox.getCenter(new Vector3());
      root.y=g.boundingBox.min.y;
      trunks.push(root);
      // The seam is split for sampling, but must close in space and
      // shading. Validate both edges independently of ring count.
      const {position,normal,uv}=g.attributes;
      const edges=[[],[]];
      for (let i=0;i<uv.count;i++) {
        const u=uv.getX(i);
        if (u===0 || u===1) edges[u].push([
          ...new Vector3().fromBufferAttribute(position,i),
          ...new Vector3().fromBufferAttribute(normal,i),uv.getY(i),
        ]);
      }
      assert(edges[0].length>1);
      assert.deepEqual(edges[1],edges[0]);
    } else if (name==='gazania') {
      const {position}=g.attributes;
      for (let i=0;i<position.count;i++) heads.push(new Vector3().fromBufferAttribute(position,i));
    } else if (name==='saffronSilk') {
      const {uv}=g.attributes;
      const v=Array.from({length:uv.count},(_,i)=>uv.getY(i));
      const lo=Math.min(...v), hi=Math.max(...v);
      if (lo>.5 && g.parameters?.width) {
        const {width,height,widthSegments} = g.parameters;
        const top=Array.from({length:widthSegments+1},(_,i)=>new Vector3().fromBufferAttribute(g.attributes.position,i));
        rugs.push({width,height,top});
      }
      if (hi<.25 && hi-lo>.05) panel(boards,g);
    } else if (name==='laneTile' || (name==='prices' && g.parameters?.height>.1 && g.type==='PlaneGeometry')) {
      panel(plaques,g);
    } else if (name==='wood' && g.type==='BoxGeometry') {
      g.computeBoundingBox();
      mounts.push(g.boundingBox.clone());
    }
    return mesh.call(this,m,g,...rest);
  });
  const original = Level.prototype.box;
  t.mock.method(Level.prototype,'box',function (...args) {
    const [mat,x,y,z,w,h,d,options] = args;
    if (mat==='ground' && y>0) beds.push({x,z,w,d,top:y+h/2});
    // The lintel remains in place whether the shutters are tied back or shut.
    const scale=h/.078;
    if (mat==='limestone' && Math.abs(w-1.475*scale)<1e-6 && Math.abs(d-.246*.62*scale)<1e-6) {
      const yaw=options.rot, v=.107*.62*scale;
      surrounds.push({x:x-Math.sin(yaw)*v,y:y-1.045*scale,z:z-Math.cos(yaw)*v,yaw,scale});
    }
    const g=original.apply(this,args);
    if (options?.render!==false && ['woodDark','celadon','metalDark'].includes(mat)) {
      g.computeBoundingBox();
      mounts.push(g.boundingBox.clone());
    }
    if (mat==='metalDark' && h>.9 && Math.max(w,d)<.04) bars.push({x,y,z,w,h,d});
    if (mat==='limestone' && w===2.46 && d===1.17) guards.push({x,y:y+h/2,z,yaw:options.rot});
    return g;
  });
  const cylinder = Level.prototype.cyl;
  t.mock.method(Level.prototype,'cyl',function (...args) {
    const [material,a,b,radius] = args;
    if (material==='metalDark' && radius===.004) hangers.push([a,b]);
    if (material==='metalDark' && radius>.10 && radius<.12 && b.y-a.y>.08 && b.y-a.y<.12)
      hoods.push({center:a.clone().lerp(b,.5),width:2*radius,scale:(b.y-a.y)/.21});
    if (material==='light') globes.push(a.clone().lerp(b,.5));
    return cylinder.apply(this,args);
  });
  const rod = DetailLayer.prototype.rod;
  t.mock.method(DetailLayer.prototype,'rod',function (a,b,r,color,kind,...rest) {
    if (kind==='leaf' && r===.0022) {
      stems.push(a);
      tips.push(new Vector3(...b));
    }
    if (kind==='wood' && r===.0075 && b[1]>a[1]) pegs.push([a,b]);
    return rod.call(this,a,b,r,color,kind,...rest);
  });
  const addBox = DetailLayer.prototype.box;
  t.mock.method(DetailLayer.prototype,'box',function (...args) {
    const [x,y,z,w,h,d,,kind,,yaw=0,rx=0,rz=0] = args;
    if (kind==='stone' && y===.028 && h===.056 && d===.181)
      thresholds.push({x,z,width:w-.24,yaw});
    const g=addBox.apply(this,args);
    if(kind==='metal' && h===.023 && d===.024 && w>1.5) tracks.push({x,y,z,w,yaw});
    if(kind==='metal' && h===.042 && d===.044) sockets.push(new Box3().setFromBufferAttribute(g.attributes.position));
    if(kind==='metal' && z===-7.512) ironwork.push(new Box3().setFromBufferAttribute(g.attributes.position));
    if(kind==='wood' && Math.abs(w-1.404)<.00001 && y>2.25) stops.push(new Box3().setFromBufferAttribute(g.attributes.position));
    if(kind==='wood' && w===.084 && Math.abs(h-2.2165)<.00001) stiles.push(new Box3().setFromBufferAttribute(g.attributes.position));
    if ((kind==='wood' || kind==='stone') && !rx && !rz && Math.abs(Math.sin(2*yaw))<.001) {
      g.computeBoundingBox();
      mounts.push(g.boundingBox.clone());
    }
    return g;
  });
  const game = await loadMap('saffron');
  const {level, nav, physics} = game;
  t.after(()=>physics.world.free());
  await t.test('leave the route unlettered except for the street name and water warning', () => {
    assert.equal(boards.length,0);
    assert.equal(plaques.length,2);
    assert.deepEqual(plaques.map(({width,height})=>[Math.round(width*1000),Math.round(height*1000)]).sort(),
      [[192,124],[392,172]]);
    for (const {corners} of plaques) for (const p of corners)
      assert(mounts.some(b=>b.distanceToPoint(p)<.003),'unbacked notice at '+p.toArray());
  });
  await t.test('each textile meets its rail or the two pegs on a drying line', () => {
    // Two former loft balconies carried drapes. Neither belongs on the store vents.
    assert.equal(rugs.length,109);
    for (const {width,height} of rugs) assert(width<=1.2 && height<=2);
    let onLine=0;
    for (const {top} of rugs) {
      const a=top[0], b=top.at(-1);
      if (Math.abs(a.y-b.y)<.001) {
        for (const p of top) assert(mounts.some(r=>r.containsPoint(p)),'missing rail at '+p.toArray());
      } else {
        // A hanging panel follows its wire and gets a peg on either side.
        onLine++;
        const clips=pegs.filter(([[x,y,z],[,v,u]])=>{
          if (x<a.x || x>b.x || a.z>z || a.z<u) return false;
          const h=a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x);
          return y<h && h<v;
        });
        assert.equal(clips.length,2);
        const [left,right]=clips.map(([p])=>p[0]-(a.x+b.x)/2);
        assert(left*right<0);
      }
    }
    assert.equal(onLine,12);
  });
  await t.test('the preserve glass uses one front surface pass for the four stands', () => {
    const jars=level.group.children.filter(o=>o.material?.name==='preserveGlass');
    assert.equal(preserves,42);
    assert.equal(jars.length,1);
    assert.equal(jars[0].userData.treatAsOpaque,true,'the AO mask would draw all 42 shells again');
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
  function sightline(eye,target,batches=surfaces) {
    const origin = new Vector3(...eye), end = new Vector3(...target);
    segment.setFromPoints([origin,end]).expandByScalar(.005);
    const direction = end.sub(origin);
    const distance = direction.length();
    ray.set(origin,direction.normalize());
    ray.far = distance+.005;
    const hits = [];
    for (const {mesh,tiles} of batches) {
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
  const visitor=game.player ??= new Player(game);
  function standing(x,z) {
    visitor.spawn(new Vector3(x,.02,z),0);
    assert(visitor.canStand(),'blocked footway at '+x+', '+z);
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
    fruitStand(stand,new DetailLayer(level),{print:(...v)=>signs.push(v),surface(){}},null,x,z,face,preserveGlass());
    const customer = [x,1.67,z+2.32*face];
    const prices = signs.filter(([id])=>id.startsWith('price'));
    assert.equal(prices.length,3);
    for (const [,u,y,v,w,h,yaw,roll] of prices) {
      assert(Math.abs(u-x)<1.4 && y>1 && y<1.4);
      assert((v-z)*face>.5 && w<.13 && h<.08 && Math.cos(yaw)*face>.99);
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
    assert.equal(mounds.length,beds.length);
    assert.equal(stems.length,189);
    for (const tip of tips) assert(heads.some(p=>p.distanceToSquared(tip)<1e-10),'unsupported bloom at '+tip.toArray());
    const inside = (x,z)=>beds.find(b=>Math.abs(x-b.x)<b.w/2 && Math.abs(z-b.z)<b.d/2);
    for (const [x,y,z] of [...stems,...trunks]) {
      const bed = inside(x,z);
      assert(bed && bed.top>y && bed.top-y<.01,'unrooted plant at '+[x,y,z]);
    }
    for (const bed of beds) {
      const {x,z,w,d,top} = bed;
      assert(stems.some(([u,,v])=>inside(u,v)===bed));
      // Soil should meet the palm on all sides. A ray just outside
      // the shaft must find a mound and clear the neighboring flowers.
      for (let i=0;i<16;i++) {
        const angle=i*Math.PI/8;
        const point=r=>new Vector3(x+r*Math.sin(angle),top+.1,z+r*Math.cos(angle));
        const ray=new Raycaster(point(.2),new Vector3(0,-1,0),0,.1);
        const hit=ray.intersectObjects(mounds,false)[0];
        assert(hit && hit.point.y>top && hit.point.y<top+.04);
        ray.ray.origin.copy(point(.29));
        assert.equal(ray.intersectObjects(mounds,false).length,0);
      }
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
  await t.test('the water notice and the street plaque face their readers', () => {
    printedFace([0,4.47,-22.6],[0,4.487,-24.33]);
    printedFace([-28.22,1.67,-4.1],[-29.834,2.68,-4.69]);
  });
  await t.test('slender ironwork closes all three open edges of each balcony', () => {
    assert.equal(guards.length,19);
    assert(!guards.some(g=>Math.abs(Math.abs(g.x)-33.62)<.01),'a loading loft has a balcony');
    for (const {x,y,z,yaw} of guards) {
      const s=Math.sin(yaw), c=Math.cos(yaw);
      const near=bars.filter(b=>Math.abs(b.y-b.h/2-y)<.003).map(b=>({
        u:(b.x-x)*c-(b.z-z)*s, v:(b.z-z)*c+(b.x-x)*s, w:b.w,
      })).filter(b=>Math.abs(b.u)<1.13 && Math.abs(b.v)<.53);
      const gap=(a,b)=>b.u-a.u-(a.w+b.w)/2;
      function check(row) {
        row.sort((a,b)=>a.u-b.u);
        for(const [i,r] of row.entries()) {
          assert(r.w<=.022,'bulky iron at '+[x,y,z]);
          if (i) assert(gap(row[i-1],r)<.1,'open railing at '+[x,y,z]);
        }
      }
      const front=near.filter(b=>b.v>.51);
      assert.equal(front.length,22);
      check(front);
      for (const hand of [-1,1]) {
        const edge=near.filter(b=>b.u*hand>1.11).map(b=>({...b,u:b.v}));
        assert.equal(edge.length,11);
        check(edge);
      }
    }
  });
  await t.test('each lantern reaches a support and glowing lamps have a source', () => {
    assert.equal(hangers.length,26);
    assert.equal(hoods.length,hangers.length);
    assert.equal(globes.length,17);
    const lights = level.interiorLights;
    assert.equal(lights.length,globes.length);
    const occupied = new Set();
    for (const [base,top] of hangers) {
      // Pass beside the suspension rod, finishing just inside the beam.
      const x = top.x+.009;
      const mount = sightline([x,top.y-.215,top.z],[x,top.y+.012,top.z]);
      assert(mount,'unsupported lantern at '+base.toArray());
      const hood=hoods.find(({center})=>center.distanceTo(base)<.04);
      assert(hood,'missing hood at '+base.toArray());
      const glass = base.clone();
      glass.y-=.315*hood.scale;
      const nearest = lights.filter(l=>l.position.distanceTo(glass)<.68);
      const glowing = globes.some(g=>g.distanceTo(glass)<.005);
      assert(hood.width<=.231 && .72*hood.scale<.381);
      assert.equal(nearest.length,glowing?1:0);
      if (glowing) {
        // Trading-hour lamps light sheltered shops and passageways.
        // The open lane uses reflected daylight on its amber glass.
        assert(underRoof(level,glass),'lit fixture in open daylight at '+glass.toArray());
        occupied.add(nearest[0]);
      }
      const foot = new Vector3(base.x,base.y>5?2.8:0,base.z);
      const below = nav.query.findNearestPoly(foot,{halfExtents:{x:.34,y:.21,z:.34}});
      assert(below.nearestRef && base.y-.64*hood.scale-below.nearestPoint.y>2.1);
    }
    assert.equal(occupied.size,lights.length);
  });
  await t.test('stone risers, the boot contact edge and the real landings follow each other', () => {
    const flights=level.footSurfaces.filter(s=>s.steps && s.z<-13);
    assert.equal(flights.length,5);
    const stone=surfaces.filter(({mesh})=>mesh.material.name==='detail-stone');
    for (const f of flights) {
      const g=f.run/f.steps, h=f.rise/f.steps;
      assert(g>=.30-1e-7 && 2*h+g>=.62 && 2*h+g<=.64);
      const at=(a,y,w=0)=>[f.x+a*f.dx+w*f.dz,y,f.z+a*f.dz-w*f.dx];
      for (let i=0;i<f.steps;i++) {
        const y=f.y+h*(i+1), a=g*(i+.5);
        // The collider is the ramp. The boot lands on the dressed stone
        // directly above it and climbs early at the projecting lip.
        const ramp=physics.raycast(new Vector3(...at(a,y+.1)),new Vector3(0,-1,0),.4);
        assert(Math.abs(ramp.point.y-(y-h*.5))<.001);
        for (const w of [-.37*f.width,.13,.37*f.width]) {
          const top=sightline(at(a,y+.035,w),at(a,y-.01,w),stone);
          assert(top && Math.abs(top.point.y-y)<.007,'unsupported stone at '+at(a,y,w));
        }
        const face=sightline(at(g*i-.06,y-.04,.13),at(g*i,y-.04,.13),stone);
        assert(face && Math.abs(.06-face.distance-f.lip)<.011,'tread edge misses the bot support');
      }
    }
    for (const side of [-1,1]) {
      const [first,second]=flights.filter(f=>f.x*side>1).sort((a,b)=>a.y-b.y);
      assert(Math.abs(first.y+first.rise-second.y)<.001 && Math.abs(second.y+second.rise-2.8)<.001);
      const rest=Math.abs(first.x-second.x)-first.run;
      assert(rest+first.run/first.steps>1.25);
      for (const t of [.08,.5,.92]) {
        const x=second.x+side*rest*t, y=second.y;
        const floor=sightline([x,y+.03,-22],[x,y-.004,-22],stone);
        assert(floor && Math.abs(floor.point.y-y)<.007);
      }
      const gripY=.918+(2.4-.542)*2.8/(17*.3);
      const grip=sightline([14.6*side,gripY,-22+2.29*side],[14.6*side,gripY,-22+2.5*side]);
      assert.equal(grip.object.material.name,'detail-metal');
      assert(Math.abs(grip.distance-.1225)<.003,'grip clearance to the supporting wall');
      const channel=u=>sightline([side*1.89,2.8*u+.06,-13.86-5.64*u],
        [side*1.89,2.8*u-.04,-13.86-5.64*u],stone);
      const grate=sightline([side*1.86,.05,-13.73],[side*1.86,0,-13.73]);
      assert.equal(grate.object.material.name,'detail-metal');
      assert(Math.abs(grate.point.y-channel(.0003).point.y)<.003);
      assert(Math.abs(channel(.9997).point.y-2.8)<.01);
    }
  });
  await t.test('keep both directions clear on all three approaches and a hand within reach of the tap', () => {
    const tick=(cmd={})=>{
      visitor.update(1/60,{moveX:0,moveY:0,...cmd});
      physics.step(1/60);
    };
    assert(solid(new Vector3(-17,1.6,-19.35)) && !solid(new Vector3(-17,1.6,-19.65)),'blind slot by the bath house');
    const shutter=sightline([-15.13,2.21,-21.17],[-17.33,1.81,-20.39]);
    assert(shutter.point.x< -17.10 && shutter.point.x> -17.3,'west stair clips the shutter');
    for (const [x,z,dx,dz,len] of [[-17,-22,1,0,7],[17,-22,-1,0,7],[0,-13.86,0,-1,5.64]]) {
      for (const dir of [-1,1]) {
        const a=dir===1?-.8:len+.8;
        visitor.spawn(new Vector3(x+a*dx,dir===1?.03:2.83,z+a*dz),Math.atan2(-dir*dx,-dir*dz));
        for (let i=0;i<10;i++) tick();
        const start=visitor.position.clone();
        let travelled=0;
        for (let i=0;i<180 && travelled<len+1.32;i++) {
          const y=visitor.eyePosition.y+visitor.stepOffset;
          tick({moveY:1,sprint:true});
          assert(visitor.grounded && !visitor.mantle);
          assert(Math.abs(visitor.eyePosition.y+visitor.stepOffset-y)<.075,'step in the view');
          const p=visitor.position;
          travelled=dir*((p.x-start.x)*dx+(p.z-start.z)*dz);
        }
        assert(travelled>=len+1.32 && Math.abs(visitor.position.y-(dir===1?2.8:0))<.055);
      }
    }
    printedFace([0,4.47,-19.85],[0,4.487,-24.33]);
    visitor.spawn(new Vector3(0,2.84,-19.85),0);
    for (let i=0;i<85;i++) tick({moveY:1});
    const shoulder=visitor.eyePosition.clone().add(new Vector3(0,-.27,0));
    const handle=new Vector3(0,4.219,-24.24);
    assert(shoulder.distanceTo(handle)<.63 && physics.lineOfSight(shoulder,handle));
    // Sight down the stairs clears both piers. Their solid flanks still
    // protect someone crossing the shaded walk.
    assert(physics.lineOfSight(new Vector3(0,1.1,-13),shoulder));
    for (const s of [-1,1])
      assert(!physics.lineOfSight(new Vector3(0,3.9,-22),new Vector3(6*s,4.45,-22)));
  });
  await t.test('all closed entries have a clear approach, backing and readable street number', () => {
    assert.equal(thresholds.length,40);
    for (const {x,z,width,yaw} of thresholds) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      // Reconstruct the adjacent wall from the actual sill center.
      const at = (u,y,v)=>new Vector3(x+u*cos+(v-.07812)*sin,y,z-u*sin+(v-.07812)*cos);
      const eye = at(0,1.67,.95);
      standing(eye.x,eye.z);
      printedFace(eye.toArray(),at(width/2+(width>1.8 ? .376 : .316),1.856,.01364).toArray());
      for (const u of [-width/2-.095,0,width/2+.095]) for (const y of [.28,1.1,2.125]) {
        assert(solid(at(u,y,-.18)),'unsupported entrance at '+x+', '+z);
        assert(!solid(at(u,y,.31)),'obstructed entrance at '+x+', '+z);
      }
    }
  });
  await t.test('each springing bears on stone and the soffit follows the clear span', () => {
    const stone=surfaces.filter(({mesh})=>mesh.material.name==='detail-stone');
    assert.equal(level.doors.length,22);
    for (const {name,x,z,nx,nz,y0,top,w} of level.doors) {
      const crown=y0+top+w/2;
      const soffit=sightline([x,y0+1.67,z],[x,crown+.01,z],stone);
      assert(soffit && Math.abs(soffit.point.y-(crown-.008))<.004,name+' arch intrados');
      for (const s of [-1,1]) {
        const at=(y,v)=>[x+v*nx+s*(w/2+.33)*nz,y0+y,z+v*nz-s*(w/2+.33)*nx];
        for (const h of [.08,top-.059]) {
          const lip=sightline(at(h,.48),at(h,.275),stone);
          assert(lip && lip.distance>.119 && lip.distance<.175,name+' pier course');
        }
      }
    }
  });
  await t.test('the two houses behind the colonnade have entrances off the covered walk', () => {
    for (const s of [-1,1]) {
      const home=thresholds.find(({x,z,width,yaw})=>
        Math.abs(x-s*(13.5-.07812))<.001 && Math.abs(z-(s<0 ? 3.48 : -3.29))<.001 &&
        Math.abs(width-.95)<.001 && Math.abs(yaw+s*Math.PI/2)<.001);
      assert(home,'house has no entrance on side '+s);
      // Look through the opening from the opposite lane. The inner
      // door is inside the room at the head of the return stair.
      const eye=[s*14.995,1.67,5.86*s];
      standing(eye[0],eye[2]);
      const hit=sightline(eye,[s*14.95,6.04,-1.814*s]);
      assert.equal(hit?.object.material.name,'detail-wood');
      assert(Math.abs(hit.point.z+1.786*s)<.002);
      // Come in at the arch, then go either way along the covered walk.
      for (let i=0;i<=10;i++) standing(s*(10.91+i*.2),home.z);
      for (let i=-26;i<=26;i++) {
        standing(s*12.93,i*.2);
        assert(underRoof(level,new Vector3(s*12.93,1.67,i*.2)));
      }
    }
  });
  await t.test('the grain follows the door joinery and the head rails meet the stiles', () => {
    const timber=surfaces.filter(({mesh})=>mesh.material.name==='detail-wood');
    for (const {x,z,width,yaw} of thresholds) {
      if (width>1.8) continue; // corrugated loading shutter
      const shop=width>1.1, h=shop?2.31:2.12;
      const sin=Math.sin(yaw), cos=Math.cos(yaw);
      const spot=(u,y,v)=>[x+u*cos+(v-.07812)*sin,y,z-u*sin+(v-.07812)*cos];
      const cut=(u,y)=>{
        const hit=sightline(spot(u,y,.26),spot(u,y,0),timber);
        assert.equal(hit?.object.material.name,'detail-wood','joinery at '+spot(u,y,0));
        return hit;
      };
      // Read the final UVs from the merged surfaces. The long grain runs along U.
      function grain(u,y,upright) {
        const a=cut(u,y), b=cut(u+.014,y), c=cut(u,y+.014);
        const horizontal=Math.abs(b.uv.x-a.uv.x), vertical=Math.abs(c.uv.x-a.uv.x);
        assert(upright ? vertical>.008 && horizontal<.0001 : horizontal>.008 && vertical<.0001);
        return a.distance;
      }
      for (const center of shop ? [-.36,.36] : [0]) {
        grain(center,.51,true);
        if (!shop) {
          grain(0,1.33,true);
          // Sight along the backing just behind the rails. Its end grain
          // used to share the upper and lower faces of the frame.
          const head=sightline(spot(0,h-.013,.059),spot(0,h-.04,.059),timber);
          const foot=sightline(spot(0,.06,.059),spot(0,.08,.059),timber);
          assert(Math.abs(head.point.y-(h-.0285))<.0005 && Math.abs(foot.point.y-.071)<.0005);
        }
        const rail=grain(center,h-.136,false);
        assert(Math.abs(cut(center,h-.031).distance-rail)<1e-5,'short head rail');
        assert(Math.abs(cut(center,.074).distance-rail)<1e-5,'short kick rail');
        const span=width/(shop?2:1)-.036;
        for (const s of [-1,1]) {
          const stile=grain(center+s*(span/2-.042),h-.136,true);
          const joint=cut(center+s*(span/2-.08475),h-.136);
          assert(rail-stile>.001 && rail-stile<.005,'head rail depth');
          assert(joint.distance>rail+.007,'head joint painted over');
        }
      }
    }
  });
  await t.test('window corners have backing and clear the adjoining roofs', () => {
    assert.equal(surrounds.length,172);
    for (const {x,y,z} of surrounds) {
      assert(Math.abs(Math.abs(x)-36.79)>.01,'window in a gate return');
      if (Math.abs(Math.abs(x)-34.2)<.01) assert(y<3.5,'window over a loading shutter');
      if (Math.abs(Math.abs(x)-13.5)<.01 && Math.abs(z)<6) assert(y<4.8,'two-sided upper passage');
    }
    assert(surrounds.every(({scale})=>Math.abs(scale-.84)<1e-6 || Math.abs(scale-.74)<1e-6 || scale===1));
    for (const {x,y,z,yaw,scale} of surrounds) {
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      const point = (u,h,v) => new Vector3(x+u*cos+v*sin,y+h,z+v*cos-u*sin);
      assert(solid(point(0,0,-.26)), 'no wall at '+x+', '+z);
      for (const u of [-.73,-.36,0,.36,.73]) for (const h of [-.92,0,.92]) {
        const p = point(u*scale,h*scale,.265*scale);
        assert(!solid(p),'window inside building at '+p.toArray());
      }
    }
  });
  await t.test('the fruit seller can swing each shutter over its trough', () => {
    for (const side of [-1,1]) {
      const {windows}=citrusFront(side);
      for (const [i,x] of windows.entries()) {
        const flowers=vines.filter(b=>b.max.z< -5.75 && b.min.z> -6.36 &&
          b.max.y<2.4 && b.min.x<x+.62 && b.max.x>x-.62);
        const folded=(side<0)===(i===0);
        assert.equal(flowers.length,folded?0:4);
        const window=surrounds.find(w=>Math.abs(w.x-x)<.01 && Math.abs(w.z+6.5)<.01 && w.y<3);
        const bottom=window.y-.914*window.scale;
        for (const flower of flowers) assert(bottom-flower.max.y>.05,'leaves foul a shutter at '+x);
      }
    }
  });
  await t.test('curtain tracks land in wall sockets and the shop and stair rails butt cleanly',()=>{
    assert.equal(tracks.length,29);
    assert.equal(sockets.length,2*tracks.length);
    for(const {x,y,z,w,yaw} of tracks) for(const s of [-1,1]){
      const at=(r,h)=>new Vector3(x+s*r*Math.cos(yaw),y+h,z-s*r*Math.sin(yaw));
      const end=at(w/2,0);
      const socket=sockets.find(box=>box.containsPoint(end));
      assert(socket,'unseated track at '+end.toArray());
      // Cast just above the end cap to locate the actual plaster face.
      const hit=sightline(at(w/2-.01,.036).toArray(),at(w/2+.06,.036).toArray());
      assert(hit && hit.object.material.name==='detail-stone');
      assert(socket.containsPoint(hit.point.clone().setY(y)),'gap behind track socket');
    }
    assert.equal(stops.length,11);
    for(const stop of stops){
      const frame=stiles.filter(box=>box.intersectsBox(stop.clone().expandByScalar(.001)));
      assert.equal(frame.length,4);
      for(const stile of frame)assert(Math.abs(stile.max.y-stop.min.y)<.00001);
    }
    const middle=ironwork.find(b=>b.min.x<0 && b.max.x>0 && b.min.y<4.87 && b.max.y>4.87);
    const cross=ironwork.filter(b=>b.min.y>4.95 && b.max.y<5.01);
    assert(middle);
    assert.equal(cross.length,2);
    for(const piece of cross) {
      const gap=piece.max.x>0 ? piece.min.x-middle.max.x : middle.min.x-piece.max.x;
      assert(Math.abs(gap)<.00001);
    }
  });
  await t.test('shop doors and casements reveal sealed rooms through separate lights', () => {
    const [batch,...others]=level.group.children.filter(o=>o.material?.name==='saffronGlazing');
    assert(batch && !others.length && batch.material.transparent && !batch.material.transmission);
    assert(batch.userData.treatAsOpaque && !batch.castShadow && !batch.material.depthWrite);
    const stairs=glazing.filter(g=>g.width===.329);
    assert.equal(stairs.length,4);
    const windows=glazing.filter(g=>g.width!==.49 && g.width!==.329);
    assert.equal(glazing.length-windows.length-stairs.length,11*4,'shop lights');
    assert.equal(windows.length,44*3,'exposed casement leaves');
    let tested=0;
    for (const {center,normal,width,height} of glazing) {
      if (width===.329) continue;
      const shop=width===.49;
      // Sample the middle light of each exposed sash and the larger
      // lower light of each shop leaf. Keep the rays between the rails.
      if (shop && height<.6) continue;
      if (!shop && !windows.some(other=>other.center.x===center.x && other.center.z===center.z &&
        other.center.y<center.y && other.height<height)) continue;
      tested++;
      const across=new Vector3(normal.z,0,-normal.x);
      const at=(u,v)=>center.clone().addScaledVector(across,u).addScaledVector(normal,v);
      assert(solid(at(0,-.42)),'walkable space through a closed pane');
      const hit=sightline(at(0,.24).toArray(),at(0,-3.03).toArray());
      assert(hit && hit.distance>.24+(shop ? .93 : .14),'missing depth at '+center.toArray());
      if (shop) assert(sightline(at(-.136,.24).toArray(),at(1.71,-3.03).toArray()));
    }
    assert.equal(tested,44+22);
    const light=sightline([.177,4.7455,-6.93],[.177,4.7455,-11.93]);
    assert(light && light.point.z< -7.62,'stair light lacks its deep stone return');
  });
  await t.test('breaking one light leaves the timber partition and body barrier in place', () => {
    const glass=new GlassBreak(game);
    const group=glass.panes.filter(p=>p.material.name==='saffronGlazing');
    assert.equal(group.length,glazing.length);
    assert(group.every(p=>p.hosts?.size===1 && p.openings?.length===1));
    const pane=group.find(p=>Math.abs(p.c.x+17.72)<.001 && Math.abs(p.c.z+6.508)<.001 && p.c.y<1.5);
    assert(pane,'west fruit door lacks its lower light');
    const point=distance=>pane.c.clone().addScaledVector(pane.n,distance);
    const eye=point(.62), behind=point(-.4);
    assert(!physics.lineOfSight(eye,behind));
    glass.damage(pane,150,pane.c.clone(),pane.n.clone().negate(),{silent:true});
    assert(pane.broken && physics.lineOfSight(eye,behind));
    const rear=physics.raycast(eye,pane.n.clone().negate(),12,1);
    assert(rear?.data?.backstop && Math.abs(rear.point.z+9.36)<.01,'shot crossed a visible stockroom wall');
    assert(!physics.lineOfSight(eye,point(-4)));
    assert(!glass.climbs.length && solid(behind));
    assert(!physics.lineOfSight(eye.clone().setY(1.945),behind.clone().setY(1.945)));
    // The upper rail and corner spandrels are solid, even if all four
    // lights on the private stair have shattered.
    const lights=group.filter(p=>Math.abs(p.c.z+7.522)<.001);
    assert.equal(lights.length,4);
    for (const p of lights) glass.damage(p,150,p.c.clone(),p.n.clone().negate(),{silent:true});
    const clear=(x,y)=>physics.lineOfSight(new Vector3(x,y,-6.9),new Vector3(x,y,-7.8));
    assert(clear(.177,4.7455) && !clear(.177,4.977) && !clear(.46,5.33));
    glass.reset();
    assert(!pane.broken && !physics.openings.size && !physics.lineOfSight(eye,behind));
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
        const [upper,lower] = a.y>b.y ? [a,b] : [b,a];
        assert(span>=.835*(a.scale+b.scale)+.1 || rise>=1.09*upper.scale+1.125*lower.scale+.1,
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
