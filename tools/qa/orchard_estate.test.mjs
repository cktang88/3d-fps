// node --test tools/qa/orchard_estate.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Quaternion, Raycaster, RepeatWrapping, ShaderChunk, ShaderLib, Triangle, Vector3 } from 'three';
import { G, groups } from '../../src/core/Physics.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { MOVE, Player } from '../../src/game/Player.js';
import { cameraPose } from '../../src/world/MapViews.js';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { extractEmitters } from '../../src/world/Emitters.js';
import { archBlock } from '../../src/world/maps/OrchardAshlar.js';
import { ironHoop, oakBoard, oakHead, stavedShell } from '../../src/world/maps/OrchardCask.js';
import { puncheons } from '../../src/world/maps/OrchardCellar.js';
import { cellar, flowerBox, frame, galleryFloor } from '../../src/world/maps/OrchardDetail.js';
import { flight } from '../../src/world/maps/OrchardGallery.js';
import { bailWire, drainZ, grateTop, outlet, ratchetProfile } from '../../src/world/maps/OrchardPress.js';
import { loadMap } from './depot_fixture.mjs';
import { orchardCameras, orchardRoutes } from './orchard_work.mjs';

test('each arch face has a 6 mm mortar bed and a 2.5 mm bevel, including the key',()=>{
  const point=(p,j)=>new Vector3().fromBufferAttribute(p,j);
  for(const cellar of [false,true])for(const facing of [-1,1]) {
    const z=cellar?-5.507:-9.53, spring=cellar?2.11:5.67;
    const base=z+facing*(cellar?.19:.39);
    for(let i=0;i<15;i++) {
      const detail=new DetailLayer({});
      const block=archBlock(detail,{x:-5,spring,z,i,facing,cellar});
      const parts=detail.batches.get('stone');
      assert.equal(parts.length,1);
      const {position:p,normal:n}=parts[0].geometry.attributes;
      const backing=[18,19,17,16].map(j=>point(block.attributes.position,j));
      // Check every triangle in the cap and the return from both sides.
      for(let k=0;k<p.count;k+=3) {
        const normal=new Triangle(...[k,k+1,k+2].map(j=>point(p,j))).getNormal(new Vector3());
        assert.ok(normal.dot(point(n,k))>.99999);
        if(k<6) assert.ok(normal.z*facing>.99999);
        else {
          const j=Math.floor((k-6)/12);
          const dir=backing[(j+1)%4].clone().sub(backing[j]).normalize();
          assert.ok(normal.x*dir.y-normal.y*dir.x>.7);
          assert.ok(normal.z*facing>=-1e-5);
        }
      }
      for(let j=0;j<4;j++) {
        const a=backing[j], b=backing[(j+1)%4];
        const dir=b.clone().sub(a).normalize();
        const margin=v=>dir.x*(v.y-a.y)-dir.y*(v.x-a.x);
        const k=6+12*j;
        for(let m=0;m<6;m++)assert.ok(Math.abs(margin(point(p,k+m))-.003)<3e-6);
        const bevel=Array.from({length:6},(_,m)=>point(p,k+6+m));
        const width=Math.max(...bevel.map(margin))-Math.min(...bevel.map(margin));
        assert.ok(Math.abs(width-.0025)<3e-6);
        const h=(p.getZ(0)-base)*facing;
        assert.ok(h>.0075 && h<.0145);
      }
    }
  }
});

test('shutter boards butt into the stiles and the trough lifts out of its bent straps',()=>{
  const close=(a,b)=>assert(Math.abs(a-b)<.00001,a+' should meet '+b);
  for(const rot of [0,Math.PI/2]) {
    const window=new DetailLayer(), planter=new DetailLayer();
    frame(window,0,4.75,0,rot,(_,x,y,z,w,h,t,yaw)=>window.box(x,y,z,w,h,t,0,'wood',0,yaw));
    flowerBox(planter,0,4.75,0,rot);
    const bounds=(layer,key)=>layer.batches.get(key).map(({geometry})=>{
      geometry.rotateY(-rot).computeBoundingBox();
      return geometry.boundingBox;
    });
    const cuts=window.batches.get('wood').filter(({geometry:g})=>g.userData.detailUV);
    assert.equal(cuts.length,10);
    assert.equal(new Set(cuts.map(({geometry:g})=>g.attributes.uv.getY(0).toFixed(4))).size,10);
    for(const {geometry:g} of cuts) {
      const uv=g.attributes.uv;
      close(uv.getX(1)-uv.getX(0),.103/1.72);
      close(uv.getY(0)-uv.getY(2),1.89/2.24);
    }
    const boards=bounds(window,'wood').filter(b=>Math.abs(b.max.y-b.min.y-1.892)<.00001)
      .sort((a,b)=>a.min.x-b.min.x);
    const straps=bounds(window,'metal').filter(b=>b.max.x-b.min.x>.5);
    assert.equal(boards.length,6);
    for(const i of [0,3]) {
      const [left,field,right]=boards.slice(i,i+3);
      close(left.max.x,field.min.x);
      close(right.min.x,field.max.x);
      close(right.max.x-left.min.x,.602);
      const across=straps.filter(b=>b.min.x<left.max.x && b.max.x>right.min.x);
      assert.equal(across.length,2);
      for(const b of across) {
        close(b.min.z,left.max.z);
        close(b.min.z,right.max.z);
      }
    }
    const [pot,lip]=bounds(planter,'stone');
    const iron=bounds(planter,'metal');
    for(const s of [-1,1]) {
      const [seat,stop]=iron.filter(b=>b.min.x*s>0).sort((a,b)=>a.min.y-b.min.y);
      close(seat.max.y,pot.min.y);
      close(seat.max.y,stop.min.y);
      close(seat.max.z,stop.max.z);
      close(stop.min.z-pot.max.z,.002);
      close(lip.min.y-stop.max.y,.007);
    }
  }
});

test('the boards in every cask size meet without cracks or overlaid faces',()=>{
  for(const [radius,boards] of [[.327,7],[.355,8],[.386,8],[.768,8],[.819,10]]) {
    const {index,attributes:{position:p}}=oakHead(radius,-47.507,boards);
    const edges=new Map();
    let area=0;
    for(let i=0;i<index.count;i+=3) {
      const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
      const piece=((p.getX(b)-p.getX(a))*(p.getY(c)-p.getY(a))-
        (p.getY(b)-p.getY(a))*(p.getX(c)-p.getX(a)))/2;
      assert(piece>0);
      area+=piece;
      for(const [start,end] of [[a,b],[b,c],[c,a]]) {
        const u=[p.getX(start),p.getY(start)],v=[p.getX(end),p.getY(end)];
        const key=[String(u),String(v)].sort().join('|');
        if(!edges.has(key))edges.set(key,[]);
        edges.get(key).push([u,v]);
      }
    }
    assert(area>.99*Math.PI*radius**2 && area<=Math.PI*radius**2);
    // Only the outside of the circle may have an unpaired edge.
    for(const [first,...opposite] of edges.values()) {
      if(opposite.length)assert.deepEqual(opposite,[[first[1],first[0]]]);
      else for(const point of first)assert(Math.abs(Math.hypot(...point)-radius)<1e-6);
    }
  }
});

test('hoops follow the stave through a shoulder and the rim has flat end grain',()=>{
  const profile=[[.374,-.552],[.42,-.361],[.456,0],[.42,.361],[.374,.552]];
  const shell=stavedShell(profile,24,1,.032,.043);
  // This hoop spans the change of slope. The riveted lap is away
  // from the chosen facet. Check the entire width against the wood.
  const band=ironHoop(profile,24,.35,.033,2);
  const wood=new Mesh(shell), iron=new Mesh(band);
  const a=Math.PI/24, radial=new Vector3(Math.sin(a),0,Math.cos(a));
  for(const y of [.334,.34,.35,.36,.361,.364,.366]){
    const origin=radial.clone().multiplyScalar(.5);
    origin.y=y;
    const ray=new Raycaster(origin,radial.clone().negate());
    const strap=ray.intersectObject(iron)[0], stave=ray.intersectObject(wood)[0];
    assert(Math.abs((stave.distance-strap.distance)-.003*Math.cos(a))<.00002);
    assert(Math.abs(strap.normal.y)<.27);
  }
  const start=radial.clone().multiplyScalar(.354);
  start.y=.61;
  const end=new Raycaster(start,new Vector3(0,-1,0)).intersectObject(wood)[0];
  assert(Math.abs(end.point.y-.552)<.00001);
  assert(end.normal.y>.9999);
  wood.material.dispose();
  iron.material.dispose();
  shell.dispose();
  band.dispose();
});

test('grain follows cask battens and table boards through the bevel and end cuts',()=>{
  const d=new DetailLayer();
  for(const [w,h,depth,r,a] of [[2,.112,.084,.008,0],[.56,.117,.025,0,-.74],[2.036,.058,.271,.005,0]]) {
    const bar=oakBoard(d,10,1.7,25,w,h,depth,0x855631,r,a);
    const {index,attributes:{position:p,uv}}=bar;
    assert(bar.userData.detailUV);
    for(let i=0;i<index.count;i+=3) {
      const u=index.getX(i), v=index.getX(i+1), t=index.getX(i+2);
      const area=(uv.getX(v)-uv.getX(u))*(uv.getY(t)-uv.getY(u))-
        (uv.getX(t)-uv.getX(u))*(uv.getY(v)-uv.getY(u));
      assert(Math.abs(area)>1e-8);
    }
    // Points mirrored across the centre vary along V, with constant U.
    bar.translate(-10,-1.7,-25).rotateZ(-a);
    let pairs=0;
    for(let i=0;i<p.count;i++)for(let j=i+1;j<p.count;j++) {
      if(Math.abs(p.getX(i)-p.getX(j))<w*.95 ||
        Math.abs(p.getY(i)-p.getY(j))>.00001 || Math.abs(p.getZ(i)-p.getZ(j))>.00001)continue;
      assert(Math.abs(uv.getX(i)-uv.getX(j))<.00001);
      assert(Math.abs(uv.getY(i)-uv.getY(j))>w*.75);
      pairs++;
    }
    assert(pairs>=4);
  }
});

test('the terrace boards meet, with each end joint and fixing over a cellar joist',()=>{
  const floor=new DetailLayer(), room=new DetailLayer();
  galleryFloor(floor);
  cellar(room);
  const bounds=({geometry:g})=>{g.computeBoundingBox();return g.boundingBox;};
  const joists=room.batches.get('wood').map(bounds).filter(b=>b.min.y<2.6 && b.max.z-b.min.z>6);
  const supported=(x1,x2)=>joists.some(b=>x1>=b.min.x && x2<=b.max.x);
  const rows=new Map();
  for(const part of floor.batches.get('wood')) {
    if(!part.geometry.userData.detailUV)continue;
    const box=bounds(part), z=box.min.z;
    if(!rows.has(z))rows.set(z,[]);
    rows.get(z).push(box);
    assert(box.min.y>3 && box.max.y<=3.007);
    const n=part.geometry.attributes.normal;
    for(let k=0;k<n.count;k++)assert(n.getY(k)>.95);
  }
  let far=-Infinity, joints=0;
  for(const [z,row] of [...rows].sort(([a],[b])=>a-b)) {
    if(!Number.isFinite(far))assert(z<=-16.32);
    else assert.equal(z,far);
    row.sort((a,b)=>a.min.x-b.min.x);
    far=row[0].max.z;
    assert(row[0].min.x< -10.66 && row.at(-1).max.x>10.66);
    for(const [j,{min,max}] of row.entries()) {
      assert.equal(max.z,far);
      if(j) {
        assert.equal(row[j-1].max.x,min.x);
        assert(supported(min.x,min.x));
        joints++;
      }
    }
  }
  assert(far>=-9.68);
  const caps=floor.batches.get('metal').map(bounds).filter(b=>b.max.z-b.min.z<.04);
  assert.equal(caps.length,4*joints);
  for(const {min,max} of caps)assert(supported(min.x,max.x));
});

test('the pawl seats on the tooth face and lifts clear on the return stroke',()=>{
  const {rim,pawl,pivot}=ratchetProfile();
  const axis=pivot.clone().normalize();
  const clearance=p=>{
    for(let i=0;i<rim.length;i++) {
      const a=rim[i], b=rim[(i+1)%rim.length];
      if(a.cross(p)<0 || p.cross(b)<0)continue;
      const edge=b.clone().sub(a);
      return p.clone().sub(a).cross(edge)/edge.length();
    }
    assert.fail('point outside the angular coverage of the wheel');
  };
  assert.equal(rim.length,52);
  const outer=Math.max(...rim.map(p=>p.length()));
  for(let k=0;k<=24;k++)for(let j=0;j<pawl.length;j++)for(let i=0;i<=24;i++){
    const p=pawl[j].clone().lerp(pawl[(j+1)%pawl.length],i/24);
    p.rotateAround(pivot,-k*Math.PI/720);
    const gap=clearance(p);
    assert(gap>0 && p.dot(axis)<.25);
    if(k===0&&j===2)assert(gap<.0002);
    if(k===24)assert(p.length()>outer+.001);
  }
});

test('the pail bail can lift past the rolled rim',()=>{
  const {attributes:{position},index}=bailWire();
  // Rotation about the pin axis preserves X and distance to the pivot.
  // At every height swept by the handle the outer corner of the lip
  // is the farthest point on the shell. Check whole triangles so a
  // short chord through the rim cannot hide between two clear vertices.
  const lip=Math.hypot(.181,.381-.321), origin=new Vector3();
  const p=i=>new Vector3().fromBufferAttribute(position,index.getX(i));
  for(let i=0;i<index.count;i+=3) {
    const a=p(i), b=p(i+1), c=p(i+2);
    if([a,b,c].every(v=>v.x*Math.sign(a.x)>.183))continue;
    const nearest=new Triangle(a,b,c).closestPointToPoint(origin,new Vector3());
    assert(nearest.length()>lip+.014);
  }
  for(let i=0;i<position.count;i++) {
    if(Math.abs(position.getX(i))>.062)continue;
    const offset=Math.hypot(position.getY(i)+.06,position.getZ(i)-.202);
    assert(offset<.00351);
  }
});

test('Orchard working areas',async t=>{
  const game=await loadMap('orchard');
  const {physics,level}=game;
  t.after(()=>physics.world.free());
  const player=game.player=new Player(game);
  const stand=(x,y,z)=>{
    player.spawn(new Vector3(x,y,z),0);
    return player.canStand();
  };
  const cast=(p,dir,range,shot=true)=>physics.raycast(new Vector3(...p),
    new Vector3(...dir),range,undefined,undefined,shot);
  const down=[0,-1,0], back=[0,0,-1], front=[0,0,1];
  const cover=p=>level.rainShelters.some(b=>b.containsPoint(new Vector3(...p)));

  await t.test('all estate inspection views fit a standing player',()=>{
    for(const [name,x,y,z] of orchardCameras)assert(stand(x,y+.02,z),name);
  });

  await t.test('the entrance skim uses the local stone shader and keeps its relief inputs',()=>{
    for(const key of ['plaster','plasterWhite','concreteDirty','concreteWall','chalk']){
      const m=level.mats.get(key);
      const shader={...ShaderLib.standard,uniforms:{}};
      m.onBeforeCompile(shader,game.renderer);
      assert.match(m.customProgramCacheKey(),/\|estateStone3/);
      const frag=shader.fragmentShader.replace('#include <normal_fragment_begin>',ShaderChunk.normal_fragment_begin);
      const base=frag.indexOf('vec3 nonPerturbedNormal');
      const layer=frag.indexOf('float skim =');
      assert(base>=0 && layer>base);
      assert.match(frag.slice(layer),/mix\(normal, nonPerturbedNormal, [^)]*skim\)/);
      assert.equal(shader.uniforms.estateRelief.value,level.mats.get('paving').normalMap);
      assert.equal(shader.uniforms.estateCoat.value.y>0,key!=='chalk'&&key!=='concreteWall');
    }
    assert.doesNotMatch(level.mats.get('brick').customProgramCacheKey(),/estateStone/);
  });

  await t.test('planing follows the coopered oak through the timber batch',()=>{
    const mesh=level.group.getObjectByName('detail-wood');
    const {geometry:{attributes:{uv},index},material:m}=mesh;
    const shader={...ShaderLib.standard,uniforms:{}};
    m.onBeforeCompile(shader,game.renderer);
    const frag=shader.fragmentShader;
    assert.match(m.customProgramCacheKey(),/\|cooperedOak/);
    assert.doesNotMatch(level.mats.get('wood').customProgramCacheKey(),/cooperedOak/);
    const scan=frag.indexOf('float grainLuma'), finish=frag.indexOf('float planing');
    assert(scan>=0 && scan<finish && finish<frag.indexOf('#include <color_fragment>'));
    assert.match(frag,/#include <normal_fragment_maps>[^#]*#if[^#]*mix\(normal,nonPerturbedNormal,planing\)/);
    for(const t of [m.map,m.normalMap,m.roughnessMap]) {
      assert.equal(t.wrapS,RepeatWrapping);
      assert.equal(t.repeat.x,1);
    }
    const group=u=>Math.abs(u-32)<2?'stave':Math.abs(u-40)<2?'head':'rough';
    // A triangle crossing texture ranges would mix materials and lose
    // the grain at its edges. Check the merged indices including LOD.
    for(let i=0;i<index.count;i+=3) {
      const tile=group(uv.getX(index.getX(i)));
      for(const k of [1,2]) assert.equal(group(uv.getX(index.getX(i+k))),tile);
    }
    const surface=(p,dir)=>group(new Raycaster(new Vector3(...p),new Vector3(...dir))
      .intersectObject(mesh,false)[0].uv.x);
    assert.equal(surface([10.7,1.36,26],back),'head');
    assert.equal(surface([9.41,1.713,24.215],[1,0,0]),'stave');
    assert.equal(surface([10.5,.61,26],back),'rough');
    assert.equal(surface([.9,4.1,-13.42],down),'rough');
  });

  function walk(name,path) {
    const [x0,z0,y0=0]=path[0];
    assert(stand(x0,y0,z0),name+' blocked at start');
    for(const [x,z,y=0] of path.slice(1)) {
      const dt=1/60;
      for(let i=0;i<480;i++){
        const p=player.position;
        if(Math.hypot(p.x-x,p.z-z)<.13)break;
        player.yaw=Math.atan2(p.x-x,p.z-z);
        player.update(dt,{moveX:0,moveY:1});
        physics.step(dt);
      }
      const p=player.position;
      assert(Math.hypot(p.x-x,p.z-z)<.13 && Math.abs(p.y-y)<.18,
        name+' blocked at '+p.toArray()+' heading for '+[x,y,z]);
    }
  }
  await t.test('the camera routes are walkable in both directions without jumping',()=>{
    for(const [name,path] of Object.entries(orchardRoutes)) {
      walk(name,path);
      walk(name,[...path].reverse());
    }
  });

  await t.test('a loaded cart can turn at the cooperage and reach both service stops',()=>{
    // A 0.80 × 1.20 m deck has a half diagonal of 0.7212 m. The
    // extra radius covers every orientation and half a sample step.
    const cart=new physics.R.Cylinder(.66,.75), q=new Quaternion();
    const center=new Vector3(), world=groups(0xffff,G.WORLD);
    const road=[
      [30.15,5.4],[25.1,5.4],[25.1,13.8],[24.45,14.55],[22.5,14.09],
      [20.29,13.56],[18.6,13.5],[18.6,16.2],[18.6,21.1],
      // Take a wider turn than a player at the projecting tun plinth.
      [17.54,24.2],[17.4,25.5],[16.5,26.65],...orchardRoutes.delivery.slice(4),
      // From the counter, use the east arch. The press gate is closed.
      ...orchardRoutes.staff.slice(1,-2),[0,1.07],[0,-15.78],
    ];
    for(let i=1;i<road.length;i++){
      const [x,z]=road[i-1],dx=road[i][0]-x,dz=road[i][1]-z;
      const steps=Math.ceil(Math.hypot(dx,dz)/.04);
      for(let j=0;j<=steps;j++){
        center.set(x+dx*j/steps,.695,z+dz*j/steps);
        assert(!physics.world.intersectionWithShape(center,q,cart,undefined,world),
          'cart blocked at '+center.toArray());
      }
    }
  });

  await t.test('casks retain side vaults and reachable tops under the cellar joists',()=>{
    function climb(x,y,z,yaw,type,finish,crouch=false) {
      player.spawn(new Vector3(x,y+.02,z),yaw);
      assert(player.canStand());
      assert(player.tryMantle(true));
      assert.equal(player.mantle.type,type);
      assert.equal(player.mantle.crouchAfter,crouch);
      for(let i=0;i<90&&player.mantle;i++){
        player._updateMantle(1/60);
        physics.step(1/60);
      }
      assert(!player.mantle);
      assert(player.canStand(crouch?MOVE.crouchHeight:MOVE.standHeight));
      for(let i=0;i<20;i++){
        player.update(1/60,{moveX:0,moveY:0,crouch});
        physics.step(1/60);
      }
      assert(player.grounded);
      assert(Math.abs(player.position.y-finish)<.04);
    }
    for(const {x,z,i} of puncheons) {
      for(const s of [-1,1]) {
        climb(x+1.16*s,0,z,s*Math.PI/2,'vault',0);
        assert((x-player.position.x)*s>.7);
      }
      climb(x,0,z+1.16,0,'climb',1.13,true);
      // The last pair is against the stone piers, beyond the rack aisle.
      if(i!==2)climb(x,0,z-1.16,Math.PI,'climb',1.13,true);
    }
    for(const s of [-1,1]) {
      climb(4.3*s,3,-13.41,0,'climb',4.196);
      climb(4.61*s,3,-12.22,Math.PI,'climb',4.187);
    }
    for(const x of [-4.85,-4,-3])climb(x,0,16.64,Math.PI,'climb',1.12);
  });

  await t.test('a standing player reaches the staff door and both banks of stock',()=>{
    // Follow the arch, pass between the front casks, then turn into each
    // aisle. The pillars stop the path before the third pair of casks.
    for(const side of [-1,1]) {
      walk('rack aisle',[[0,-4.7],[0,-16.792],[side*4.92,-16.792]]);
      assert(player.canStand());
      assert(!stand(side*3.09,0,-17.53));
      assert(cover([side*4.7,1.62,-17.677]));
    }
    assert.equal(cast([0,1.04,-16.7],back,2).data.surface,'wood');
    assert(!cover([0,4.7,-13]));
  });

  await t.test('the approaches are bare and printing is confined to working surfaces',()=>{
    const [material,{geos}]=[...level.batches].find(([m])=>m.name==='estate');
    assert.equal(material.emissiveIntensity,0);
    assert.equal(material.map.image.height,1024);
    let books=0,rooms=0;
    for(const {g} of geos) {
      g.computeBoundingBox();
      const size=g.boundingBox.getSize(new Vector3());
      const span=Math.max(size.x,size.z), mid=g.boundingBox.getCenter(new Vector3());
      if(span>.18) {
        books++;
        assert(size.y<.001&&span<.4&&Math.abs(mid.y-.882)<.002,'large lettering outside the book');
      }
      if(Math.abs(mid.x)>20) {
        rooms++;
        assert(Math.abs(mid.x)>32.85&&Math.abs(mid.z)<.1,'printing away from the occupied rooms');
      }
    }
    assert.equal(books,1);
    assert.equal(rooms,2);
    for(const s of [-1,1]) {
      const toward=[-s,0,0];
      const screen=cast([s*28.5,1.563,0],toward,2);
      assert.equal(screen.data.surface,'concrete');
      assert(Math.abs(screen.point.x-26.995*s)<.001);
      for(const z of [-6.6,6.6]) {
        const wall=cast([s*25,1.87,z],toward,2);
        assert.equal(wall.data.surface,'concrete');
        assert(Math.abs(wall.point.x-23.785*s)<.001);
      }
    }
    for(const x of [-.21,0,.21]) {
      const arch=cast([x,3.518,-5],back,.6);
      assert.equal(arch.data.surface,'concrete');
      assert(Math.abs(arch.point.z+5.53)<.001);
    }
  });

  await t.test('reflectors face the handling aisle and the transfer gear clears the shelf',()=>{
    const {lamps,vpls}=extractEmitters(level);
    const work=p=>Math.abs(p.x)<5&&p.z< -10&&p.z> -17&&p.y<2.68;
    const fixtures=lamps.filter(({pos})=>work(pos));
    const lights=vpls.filter(v=>v.kind==='point'&&work(v.p));
    assert.equal(fixtures.length,2);
    assert.equal(lights.length,2);
    for(const {pos,facing} of fixtures) {
      assert(facing.y<-.8&&pos.y>2.22);
      assert(lights.some(({p,light})=>p.distanceTo(pos)<.05&&light.userData.down));
      assert(stand(pos.x,0,pos.z));
    }
    const wheel=puncheons.find(c=>c.mobile);
    assert.equal(cast([wheel.x+.362,.054,wheel.z+1],back,1).data.surface,'metal');
    // Through the middle of the coil, reach the wall panel. Offset to
    // the right to strike a hose fitting. Check space below the union.
    assert.equal(cast([4.74,1.502,-16.8],back,1.2).data.surface,'wood');
    assert.equal(cast([5.123,1.116,-16.8],back,1.2).data.surface,'metal');
    assert.equal(cast([5.123,.96,-16.8],back,1.2).data.surface,'wood');
  });

  await t.test('vessels, cupboard doors and backing stop shots at the wood',()=>{
    for(const {x,z,i} of puncheons) {
      const head=cast([x+.219,.66,z+1],back,1);
      assert.equal(head.data.surface,'wood');
      assert(Math.abs(head.point.z-z-.516)<.002);
      const phase=x*17.7+z*9.39;
      const card=cast([x+.085*Math.cos(phase*.519),.801+.048*Math.sin(phase),z+1],back,1);
      assert(Math.abs(card.point.z-z-.52)<.001);
      // The new tag leaves the centre line on the actual head.
      assert(Math.abs(cast([x,.71,z+1],back,1).point.z-z-.516)<.001);
      assert(Math.abs(cast([x,1.7,z],down,1).point.y-1.147)<.002);
      const hoop=cast([x+.72,.666,z+(i===1?.124:.144)],[-1,0,0],.6);
      assert.equal(hoop.data.surface,'metal');
      assert(!stand(x,0,z));
    }
    const cupboard=cast([3,.475,-16.74],back,2);
    const body=cast([4,1.27,-16.72],back,2,false);
    const backing=cast([4,1.27,-16.72],back,2);
    assert(body.data.clip);
    assert(Math.abs(cupboard.point.z-(-17.684+.2745))<.002);
    assert(Math.abs(body.point.z-cupboard.point.z)<.032);
    assert.equal(backing.data.surface,'wood');
    assert(body.point.z-backing.point.z>.5);
  });

  await t.test('press hardware and the wooden loading door report their own surfaces',()=>{
    assert(stand(4.43,0,3.084));
    assert.equal(cast([4,2.09,3.26],front,2).data.surface,'metal');
    assert.equal(cast([4.34,1.36,3.26],front,.53).data.surface,'metal');
    assert.equal(cast([4.31,1.41,3.26],front,.53).data.surface,'wood');
    assert.equal(cast([3.01,.224,6.83],back,1).data.surface,'metal');
    const pail=cast([3,.43,drainZ],down,.5);
    assert.equal(pail.data.surface,'metal');
    assert(Math.abs(pail.point.y-(grateTop+.047))<.002);
    assert.equal(cast([2.9,1.84,3.87],front,2).data.surface,'wood');
    assert.equal(cast([4,3.02,3.36],front,2).data.surface,'wood');
    assert.equal(cast([20.2,1.1,16.97],[-1,0,0],4).data.surface,'wood');
    assert(stand(11.212,0,11.99));
    assert.equal(cast([10.92,1.1,12],front,3).data.surface,'wood');
    assert(stand(-4.8,0,19.055));
    const counter=cast([-4.21,1.32,17.68],down,.4);
    assert.equal(counter.data.surface,'concrete');
    assert(Math.abs(counter.point.y-1.12)<.002);
  });

  await t.test('the press has a hand-sized grip and clear space either side of the spindle',()=>{
    // Measure the actual collider at the middle of the leather. Cast
    // across the lever, then move up half a hand to check free space.
    const yaw=.24, c=Math.cos(yaw), s=Math.sin(yaw);
    const u=1.306, y=1.849-(u-.391)*.483;
    let thickness=.24;
    for(const side of [-1,1]){
      const p=[4+s*u+side*.12*c,y,5-c*u+side*.12*s];
      const dir=[-side*c,0,-side*s];
      const grip=cast(p,dir,.12);
      assert.equal(grip.data.surface,'wood');
      thickness-=grip.distance;
      p[1]+=.056;
      assert.equal(cast(p,dir,.24),null);
      for(const h of [2.19,2.456,2.63]){
        const thread=cast([4,h,5-.21*side],[0,0,side],.2);
        assert.equal(thread.data.surface,'metal');
        const radius=.21-thread.distance;
        assert(radius>.045 && radius<.061);
        assert.equal(cast([4+side*.068,h,4.79],front,.42),null);
      }
    }
    assert(thickness>.037 && thickness<.044);
  });

  await t.test('pail wire passes through the hand grip and pivots on the side tabs',()=>{
    const x=4+1.47*Math.sin(outlet), z=drainZ, pivot=grateTop+.321, h=pivot-.06;
    const inside=cast([x,h,z+.18],front,.02);
    const outside=cast([x,h,z+.24],back,.075);
    assert.equal(inside.data.surface,'wood');
    const r=(outside.point.z-inside.point.z)/2;
    const reach=Math.hypot(outside.point.z-z-r,pivot-outside.point.y);
    assert(r>.012 && r<=.0131 && reach-r>Math.hypot(.181,.06)+.007);
    for(const s of [-1,1]){
      const pin=cast([x+.26*s,pivot,z],[-s,0,0],.1);
      assert.equal(pin.data.surface,'metal');
      assert(Math.abs(pin.distance-.065)<.001);
      const wire=cast([x+.067*s,h,z+.24],back,.075);
      assert.equal(wire.data.surface,'metal');
      assert(Math.abs(wire.distance-.0345)<.002);
      for(const u of [0,.04,.061]) {
        const grip=cast([x+u*s,h,z+.24],back,.075);
        assert.equal(grip.data.surface,'wood');
        assert(Math.abs(grip.distance-.025)<.001);
      }
    }
  });

  await t.test('the pail bears on the grate with air between its rim and the stone cap',()=>{
    const x=4+1.47*Math.sin(outlet), z=drainZ;
    const gap=[x,grateTop+.378,6.024];
    const cap=cast(gap,back,.04), rim=cast(gap,front,.04);
    assert.equal(cap.data.surface,'concrete');
    assert.equal(rim.data.surface,'metal');
    assert(rim.point.z-cap.point.z>.018);
    // Trace up to the underside and down to a rib within each quadrant
    // of the base, on both sides of the joint between the two panels.
    const grate=level.group.getObjectByName('detail-metal');
    const ray=new Raycaster(new Vector3(),new Vector3(...down),0,.01);
    for(const a of [-1,1])for(const b of [-1,1]){
      const u=x+a*.077,v=z+b*.074;
      ray.ray.origin.set(u,.007,v);
      const top=ray.intersectObject(grate,false)[0].point.y;
      const foot=cast([u,.001,v],[0,1,0],.012);
      assert.equal(foot.data.surface,'metal');
      assert(Math.abs(top-foot.point.y)<1e-5 && top<=.0061);
    }
  });

  await t.test('the whole drip edge lands in the pail and clears the moving handle',()=>{
    const x=4+1.47*Math.sin(outlet), z=drainZ;
    const metal=level.group.getObjectByName('detail-metal').geometry.attributes.position;
    let tip=-Infinity, count=0;
    for(let i=0;i<metal.count;i++) {
      const u=metal.getX(i), y=metal.getY(i), v=metal.getZ(i);
      if(Math.abs(u-x)>.22 || v<5.94 || v>6.44 || y<.45 || y>.59)continue;
      tip=Math.max(tip,v);
      if(y>=.5)continue;
      // The inscribed circle stays inside every facet of the mouth.
      assert(Math.hypot(u-x,v-z)<.172*Math.cos(Math.PI/22)-.018);
      count++;
    }
    assert(count>=4);
    // The bail swings from the near side to vertical. Throughout the
    // lift the 13 mm sleeve radius bounds its reach behind the pivot.
    assert(z-.013-tip>.018);
    // A worker can draw the vessel out 21 cm before lifting the base
    // clear of the drain. No part of the rim then lies under the lip.
    assert(z+.21-.181>tip+.05);
    assert(stand(x,0,z+.81));
    for(const side of [-1,0,1]) {
      const p=[x+side*.176,grateTop+.378,z+.211];
      assert.equal(cast(p,[0,1,0],1.25),null);
    }
  });

  await t.test('the terrace casks have iron on their shoulders and clear oak on the bilge',()=>{
    for(const x of [-4.3,4.3]){
      for(const y of [.031,.123,.298,.842,1.017,1.109]){
        const strap=cast([x+.002,3+y,-13.742],back,.58);
        assert.equal(strap.data.surface,'metal');
        // The upper and lower hoops hug the taper rather than an
        // oversized cylinder. Move into the bare wood between bands.
        if(y<.06||y>1.08)assert(Math.abs(strap.point.z+14.105)<.008);
      }
      const mid=cast([x+.002,3.57,-13.742],back,.58);
      assert.equal(mid.data.surface,'wood');
      assert(Math.abs(mid.point.z+14.072)<.002);
    }
  });

  await t.test('the tun ledge catches rounds and keeps the cart turn clear of the stone lip',()=>{
    const lip=cast([8.76,.74,25.486],down,.34);
    assert.equal(lip?.data.surface,'concrete');
    assert(Math.abs(lip.point.y-.529)<.001);
    for(const side of [-1,1]) {
      const x=12.52+side*4.13;
      for(const [y,extent] of [[.47,3.783],[.29,3.718],[.15,3.753]]) {
        const edge=cast([x,y,24.77],[-side,0,0],.5);
        assert(Math.abs(edge.point.x-12.52-side*extent)<.001);
      }
    }
    // The turn used to admit the 350 mm capsule 47 mm into the cap.
    const intersects=x=>physics.world.intersectionWithShape(
      new Vector3(x,.92,25.562),new Quaternion(),player.standShape,
      undefined,groups(0xffff,G.WORLD));
    assert(intersects(8.437));
    assert(!intersects(8.35));
    const path=[[8.31,24.77],[8.31,25.97],[9.13,26.9],[10.67,27.24],[11.13,26.71]];
    walk('tun ledge',path);
    walk('tun ledge reverse',path.reverse());
  });

  await t.test('both tuns clear the rear wall and have a drain, hatch and tray below the tap',()=>{
    for (const x of [10.842,14.198]) {
      assert(stand(x,0,26));
      assert(stand(x+.43,0,26));
      const atGap=[x+.848,1.713,23.185];
      const rear=cast(atGap,front,.1), masonry=cast(atGap,back,.1);
      assert.equal(rear.data.surface,'wood');
      assert.equal(masonry.data.surface,'concrete');
      assert(Math.abs((rear.distance+masonry.distance)-.045)<.001);
      assert(Math.abs(rear.normal.z)>.999);
      // A capped transfer line passes through the front saddle.
      const plug=cast([x,.602,26],back,.8);
      assert.equal(plug.data.surface,'metal');
      assert(Math.abs(plug.point.z-25.539)<.001);
      assert.equal(cast([x+.056,.602,25.31],back,.54),null);
      assert.equal(cast([x+.093,.602,25.31],back,.54).data.surface,'wood');
      assert.equal(cast([x,1.291,26],back,1).data.surface,'metal');
      for (const y of [1.685,1.963]) {
        const bar=cast([x+.234,y,26],back,1);
        assert.equal(bar.data.surface,'wood');
        assert(Math.abs(bar.point.z-25.216)<.002);
      }
      const tap=x+.43;
      assert.equal(cast([tap,1.166,26],back,1).data.surface,'metal');
      const handle=cast([tap,1.317,26],back,1);
      assert.equal(handle.data.surface,'wood');
      assert(Math.abs(handle.point.z-25.265)<.003);
      const grille=cast([tap,1.04,25.365],down,.6);
      assert.equal(grille.data.surface,'metal');
      assert(Math.abs(grille.point.y-.584)<.002);
    }
  });

  await t.test('standing rounds strike the visible surfaces in the working views',()=>{
    // Use the game projectile against the actual world. The comparison
    // ray sees the render batches, including any thin paper over the wood.
    const stats={velocity:900,penetration:1,damage:[30,20],range:[20,40]};
    // Keep the original inspection rays through every former sign position.
    const expected={turn:'concrete',plan:'concrete',arrow:'concrete',welcome:'wood',bureau:'wood',deliveries:'wood',private:'wood',stamp:'wood',
      rackEnd:'wood',bung:'wood',ledger:'wood',hose:'wood',cradle:'metal',cellarPlate:'concrete',wheel:'metal',grip:'wood',spindle:'metal',pressHandle:'concrete',
      ratchet:'metal',pawl:'metal',tap:'metal',pail:'metal',host:'concrete',hatch:'metal',draw:'metal',deck:'wood',
      tunSide:'wood',drain:'metal',iron:'wood',puncheon:'wood'};
    const impacts=[];
    const shot=new Ballistics({physics,player,mode:{},actors:[],bots:[],
      onBulletImpact:(point,normal,surface)=>impacts.push({point,surface})});
    level.group.updateMatrixWorld(true);
    for(const [name,surface] of Object.entries(expected)) {
      const {pos,yaw,pitch}=cameraPose(orchardCameras.find(row=>row[0]===name));
      player.spawn(new Vector3(...pos),yaw);
      const eye=player.eyePosition.clone();
      const dir=new Vector3(-Math.sin(yaw),Math.tan(pitch),-Math.cos(yaw)).normalize();
      impacts.length=0;
      shot.fire(player,eye,dir,stats);
      shot.update(1/60);
      assert.equal(impacts[0]?.surface,surface,name);
      // Match the first 60 Hz step, including drop.
      dir.multiplyScalar(stats.velocity);
      dir.y-=9.81/60;
      const ray=new Raycaster(eye,dir.normalize(),.01,8);
      const visual=ray.intersectObjects(level.group.children,false)
        .find(h=>h.object.visible && h.object.material.visible);
      assert(visual && visual.point.distanceTo(impacts[0].point)<.007,name);
      if(name==='bung')assert.equal(impacts.length,1,'full cask');
    }
  });

  await t.test('tasting glasses keep one transparent pass and the rim, foot and stem UVs',()=>{
    const glasses=level.group.children.filter(m=>m.material?.name==='tastingGlass');
    assert.equal(glasses.length,1);
    const {material,geometry}=glasses[0];
    assert(material.transparent && !material.depthWrite && material.forceSinglePass);
    assert(!material.transmission);
    const {position,uv}=geometry.attributes;
    const stations=new Map([[0,1.121],[1,1.124],[5,1.191],[10,1.277],[12,1.275]]);
    const found=new Set();
    for(let i=0;i<uv.count;i++) {
      const ring=Math.round(uv.getY(i)*12);
      if(!stations.has(ring))continue;
      assert(Math.abs(position.getY(i)-stations.get(ring))<.0001);
      found.add(ring);
    }
    assert.equal(found.size,stations.size);
  });

  await t.test('service leaves can swing clear of the stock and their approaches are usable',()=>{
    // Sweep the opening arc from the hinge to the latch. Project down
    // from the top of each moving leaf to catch even the lowest barrel.
    for(const [x,z,yaw,width,height] of [[0,-18,0,1.17,2.22],
      [10.92,14.06,Math.PI,1.14,2.22],[16.3,16.2,Math.PI/2,2.65,2.86]]) {
      const c=Math.cos(yaw), s=Math.sin(yaw), pair=width>2;
      const length=pair?width/2:width;
      for(const hand of pair?[-1,1]:[-1])for(let i=1;i<=18;i++)for(let j=1;j<=12;j++) {
        // Hinge centre lies 11 mm beyond the leaf and 53 mm in front
        // of the outer planks. Sweep that face about the offset pintle.
        const angle=i*Math.PI/36, reach=length*j/12+.011;
        const u=hand*(width/2+.011-reach*Math.cos(angle)-.053*Math.sin(angle));
        const w=.134+reach*Math.sin(angle)-.053*Math.cos(angle);
        const p=[x+c*u+s*w,height,z-s*u+c*w];
        assert.equal(cast(p,down,height-.045),null,'door blocked at '+p);
      }
    }
    for(const s of [-1,1]) {
      assert(stand(s*31.78,0,0));
      assert.equal(cast([s*31.78,1.02,0],[s,0,0],1.4).data.surface,'wood');
    }
  });

  await t.test('each glazed opening has room for the shutters and solid backing',()=>{
    let count=0,stayed=0;
    const leaves=level.batches.get(level.mats.get('shutter')).geos
      .map(({g})=>g).filter(g=>g.parameters?.height===1.892);
    assert.equal(leaves.length,128);
    for(const [material,{geos}] of level.batches) {
      if(material.userData.glass?.type!=='plate') continue;
      const shader={...ShaderLib.standard,uniforms:{}};
      material.onBeforeCompile(shader,game.renderer);
      assert.match(material.customProgramCacheKey(),/estate-panes2/);
      assert.match(shader.fragmentShader,/vPane \/ vec2\(\.60,\.468\)/);
      assert.doesNotMatch(shader.fragmentShader,/float plan =/);
      for(const {g} of geos) {
        // Vertex 16 starts the outward (+Z) face of each rotated box.
        const outward=new Vector3().fromBufferAttribute(g.attributes.normal,16);
        assert.equal(g.index.count,12);
        for(const i of g.index.array) {
          const normal=new Vector3().fromBufferAttribute(g.attributes.normal,i);
          assert(Math.abs(normal.dot(outward))>.999,'exposed edge of a plate');
        }
        assert(g.parameters.depth<=.03,'both faces should break as one light');
        const along=new Vector3(outward.z,0,-outward.x);
        const centre=g.boundingBox.getCenter(new Vector3());
        for(const s of [-1,1]) {
          // Locate each pin from the jamb, then independently from the
          // timber leaf. Check angled and flat pairs against the same axis.
          const pin=centre.clone().addScaledVector(outward,.102).addScaledVector(along,s*.632);
          const index=leaves.findIndex(leaf=>{
            const n=new Vector3().fromBufferAttribute(leaf.attributes.normal,16);
            const pivot=leaf.boundingBox.getCenter(new Vector3())
              .addScaledVector(n,.022).addScaledVector(new Vector3(n.z,0,-n.x),-s*.33);
            return pivot.distanceTo(pin)<.0001;
          });
          assert(index>=0,'detached shutter at '+pin.toArray());
          const [leaf]=leaves.splice(index,1);
          const n=new Vector3().fromBufferAttribute(leaf.attributes.normal,16);
          if(n.dot(outward)<.99)stayed++;
          const pos=leaf.attributes.position;
          for(let k=0;k<pos.count;k++) {
            const v=new Vector3().fromBufferAttribute(pos,k).sub(centre);
            assert(v.dot(outward)>.06,'shutter intersects the stone reveal');
            assert(v.dot(along)*s>.64,'shutter overlaps the glazing');
          }
        }
        const p=centre.addScaledVector(outward,.043);
        assert.equal(cast(p.toArray(),outward.toArray(),1.23),null,'blocked window at '+p.toArray());
        for(const u of [-1.246,-.549,0,.549,1.246])for(const h of [-.876,0,.876]) {
          const q=p.clone().addScaledVector(along,u);
          q.y+=h;
          const hit=cast(q.toArray(),outward.clone().negate().toArray(),.31);
          assert(hit?.distance>.03,'unsupported or buried trim at '+q.toArray());
          assert.equal(cast(q.toArray(),outward.toArray(),.32),null,'obstructed shutter at '+q.toArray());
        }
        count++;
      }
    }
    assert.equal(count,64);
    assert.equal(stayed,6);
    const glass=new GlassBreak(game,{scene:null});
    assert.equal(glass.panes.length,count,'one target per glazed unit');
    for(const pane of glass.panes) {
      assert.equal(pane.refs[0].verts.length,8,'break both faces together');
      assert(pane.hosts?.size,'missing wall behind glass at '+pane.c.toArray());
      assert(Math.abs(pane.n.y)<.001,'horizontal edge registered as a pane');
    }
  });

  await t.test('roof gutters fall to their outlet and each downpipe stops rounds',()=>{
    const metal=level.group.getObjectByName('detail-metal');
    const ray=new Raycaster();
    ray.far=.32;
    for(const hand of [-1,1]) {
      for(const [x,z,h,face,outlet] of [[13,-5.4,8.4,-1,1.637],[8,-20.4,13.6,1,-1.63]]) {
        const bottom=(u,f)=>{
          ray.set(new Vector3(hand*(x+u),h-.3,z+f*3.009),new Vector3(0,1,0));
          const hit=ray.intersectObject(metal,false)[0];
          assert(hit,'no trough at '+ray.ray.origin.toArray());
          return hit.point.y;
        };
        // At the middle of the opposite wall the roof catchment stands
        // about 18 mm above the turning point on the downpipe side.
        const fall=bottom(0,-face)-bottom(0,face);
        assert(fall>.015&&fall<.021,'gutter has wrong fall '+fall);
        const hit=cast([hand*(x+outlet),1.35,z+face*2.817],[0,0,-face],.29);
        assert.equal(hit?.data.surface,'metal');
        assert(hit.distance>.187 && hit.distance<.199);
      }
    }
  });

  await t.test('the cypresses clear the roof slopes',()=>{
    const roofs=level.group.children.filter(mesh=>mesh.material?.name==='slate');
    const ray=new Raycaster();
    let count=0;
    for(const {geos} of level.batches.values())for(const {g} of geos) {
      if(!g.userData.cypressTop)continue;
      const p=g.boundingBox.getCenter(new Vector3());
      p.y=g.userData.cypressTop;
      ray.set(p,new Vector3(0,-1,0));
      ray.far=p.y-g.boundingBox.min.y;
      assert.equal(ray.intersectObjects(roofs,false).length,0,'tree through roof at '+p.toArray());
      count++;
    }
    assert.equal(count,46);
    assert(roofs.length>0);
  });

  await t.test('both landings connect the two clear lanes and keep socketed ends',()=>{
    const {bottom,run,width,z,going,steps,rise}=flight;
    const faces=level.group.getObjectByName('detail-stone');
    const count=level.footSurfaces.filter(f=>f.steps && [z-1,z+1].includes(f.z));
    assert.equal(count.length,8);
    for(const s of [-1,1]) {
      for(const t of [-1,1]) {
        const a=z+t*width/4,b=z-t*width/4;
        const path=[[s*(bottom+.84),a],[s*(bottom-run/2),a,rise/2],
          [s*(bottom-run/2),b,rise/2],[s*(bottom-run-.84),b,rise]];
        walk('changing sides on the rest',path);
        walk('crossing back',path.reverse());
      }
      for(const f of count.filter(f=>Math.sign(f.x)===s)) {
        assert.equal(f.steps,9);
        const h=f.rise/f.steps;
        for(let j=0;j<f.steps;j++) {
          const point=new Vector3(f.x-s*going*(j+.5),f.y+h*(j+1)+.03,f.z);
          const hit=new Raycaster(point,new Vector3(...down),0,.05).intersectObject(faces,false)[0];
          assert(hit && hit.distance>.022 && hit.distance<.029,'missing tread under boot '+point.toArray());
        }
        for(const end of [false,true]) {
          const u=end ? f.run-.5*going : .5*going;
          const x=f.x-s*u, y=f.y+.96+(end?f.rise:1.5*h)-(end?.12:.118);
          const at=dy=>cast([x,y+dy,z-.11],[0,0,1],.15);
          assert.equal(at(.024)?.data.surface,'wood','exposed metal in the bend');
          assert.equal(at(0)?.data.surface,'metal');
          assert.equal(at(-.043)?.data.surface,'metal');
          assert(Math.abs(at(0).distance-(.11-.0235))<.001);
        }
      }
    }
  });

  await t.test('railings follow both stair slopes and leave line of sight through the gaps',()=>{
    for(const s of [-1,1]) {
      const {bottom,run,going,steps,z,width,rise}=flight;
      const reach=width/4+.02, stride=going+rise/steps;
      assert(stride>.55 && stride<.7);
      assert(run-steps*going*2>=1.84);
      for(const t of [-1,1])for(const i of [0,1]){
        const dir=[0,0,t],lane=z+t*width/4;
        const start=i*(run-steps*going);
        for(const j of [1,4,7]) {
          const h=i*rise/2+(j+1)*rise/(steps*2);
          const point=[s*(bottom-start-j*going),h+.69,lane];
          assert(cast(point,dir,reach,false)?.data.clip);
          assert(!cast(point,dir,reach),'gap '+point);
          for(const aim of [dir,[0,0,-t]]) {
            point[1]=h+.96;
            const cap=cast(point,aim,reach);
            assert.equal(cap?.data?.surface,'wood',point+' '+aim);
            assert(Math.abs(cap.distance-(aim===dir?.867:.979))<.002);
          }
          point[1]=h+.42;
          assert.equal(cast(point,dir,reach)?.data.surface,'metal');
          // Every narrow picket stops a shot. A point 10 mm off
          // centre is inside the gap.
          point[0]-=s*going/6;
          point[1]=h+.71;
          assert.equal(cast(point,dir,reach)?.data.surface,'metal');
          point[0]+=.01;
          assert(!cast(point,dir,reach),'picket too wide '+point);
        }
        const cross=[s*(bottom-run/2),rise/2+.63,lane];
        assert(!cast(cross,[0,0,-t],1.7,false),'landing not passable');
      }
      const tabletop=cast([s*4.78,4.6,-14.57],down,1);
      assert(Math.abs(tabletop.point.y-4.196)<.001);
    }
  });

  await t.test('wine bunches keep individual skins and the picked samples balance on the dish',()=>{
    const batches=[...level.batches].filter(([m])=>m.name==='berry');
    assert.equal(batches.length,1);
    const tray=[];
    let hanging=0;
    for(const {g} of batches[0][1].geos) {
      const {position,normal,uv}=g.attributes;
      const berries=[], centre=new Vector3();
      let grams=0;
      for(let i=0;i<position.count;i+=4) {
        const offset=new Vector3().fromBufferAttribute(normal,i), r=Math.abs(offset.x);
        const p=new Vector3().fromBufferAttribute(position,i).sub(offset);
        const mass=4/3*Math.PI*(r*100)**3*1.06;
        assert(r>.006 && r<.0085);
        assert.equal(uv.getY(i)>.75,uv.getY(0)>.75);
        for(const other of berries)assert(p.distanceTo(other.p)>r+other.r-.0005);
        berries.push({p,r});
        centre.addScaledVector(p,mass);
        grams+=mass;
      }
      assert(grams>=100 && grams<=200);
      centre.divideScalar(grams);
      if(centre.y>1.3) {
        hanging++;
        continue;
      }
      const feet=[];
      for(const {p,r} of berries) {
        const clearance=p.y-r-1.134;
        assert(clearance>-.00001 && Math.hypot(p.x+3.9,p.z-18.05)+r<.16);
        if(clearance<.00001)feet.push(p.clone().setY(0));
        for(const other of tray)assert(p.distanceTo(other.p)>r+other.r);
      }
      assert.equal(feet.length,3);
      assert(new Triangle(...feet).containsPoint(centre.setY(0)));
      tray.push(...berries);
    }
    assert.equal(hanging,58);
    assert.equal(batches[0][1].geos.length-hanging,2);
  });

  await t.test('every leafy triangle has one exposure and stays inside one atlas cell',()=>{
    const meshes=level.group.children.filter(mesh=>mesh.material?.name==='vineCanopy');
    const exposures=new Set();
    assert(meshes.length);
    for(const {material,geometry} of meshes) {
      assert.equal(material.map.wrapS,RepeatWrapping);
      const {uv}=geometry.attributes, index=geometry.index;
      for(let i=0;i<index.count;i+=3) {
        const k=index.getX(i);
        const column=Math.floor(uv.getX(k)*2),row=Math.floor(uv.getY(k)*2);
        exposures.add(column>>1);
        for(let j=1;j<3;j++) {
          const b=index.getX(i+j);
          assert.equal(Math.floor(uv.getX(b)*2),column);
          assert.equal(Math.floor(uv.getY(b)*2),row);
        }
      }
    }
    assert(exposures.size>8);
  });
});
