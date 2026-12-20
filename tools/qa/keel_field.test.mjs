// node tools/qa/keel_field.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { Box3, CatmullRomCurve3, Matrix4, Raycaster, ShaderLib, Texture, Triangle, Vector3 } from 'three';
import { G } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { DECAL_ATLAS } from '../../src/world/Materials.js';
import { cameraPose } from '../../src/world/MapViews.js';
import { contacts, decodeContacts, receiverKey } from '../../src/render/ContactAtlas.js';
import { berthGates, deckHousing, freightDecks, iceCuts, millDrums, powerUnits, screenZ, trackRuns, yardBox } from '../../src/world/maps/KeelLanes.js';
import { gearStores } from '../../src/world/maps/KeelOperations.js';
import { intakeOffset } from '../../src/world/maps/KeelBerths.js';
import { crewFinish, shipwayFinish, treadFinish } from '../../src/world/maps/KeelWeather.js';
import { loadMap } from './depot_fixture.mjs';
import { keelCameras } from './keel_field.mjs';

test('Keel working routes', async t => {
  const game = await loadMap('keel');
  t.after(() => game.physics.world.free());
  const player = game.player = new Player(game);
  const { query } = game.nav;
  const sides = [-1, 1];
  game.level.group.updateWorldMatrix(true,true);

  await t.test('the field cameras have unique names and room to stand at each eye point', () => {
    const names = new Set();
    for (const pose of keelCameras) {
      const {name,pos,yaw,pitch} = cameraPose(pose);
      assert(!names.has(name), 'Duplicate camera ' + name);
      names.add(name);
      assert([...pos,yaw,pitch].every(Number.isFinite), 'Bad pose for ' + name);
      player.spawn(new Vector3(...pos),yaw);
      assert(player.canStand(), 'Blocked camera ' + name);
    }
    for (const name of ['drive','cabinet','hose','walk','eastLocks','eastSide'])
      assert(names.has(name), 'Missing field camera ' + name);
  });

  function checkPanel(position,panel) {
    player.spawn(position,0);
    assert(player.canStand());
    const eye = position.clone();
    eye.y += 1.67;
    const toPanel = panel.clone().sub(eye);
    const ray = new Raycaster(eye,toPanel.clone().normalize(),0,toPanel.length()+.02);
    const [hit] = ray.intersectObjects(game.level.group.children,true);
    assert(hit?.object.name.startsWith('lvl_shipyard') && hit.point.distanceTo(panel)<.018,
      'Covered or reversed marking at '+panel.toArray());
  }

  await t.test('crew doors and mill entrances clear people and overhead loads', () => {
    function clear(from,dx) {
      const ray=new Raycaster(from,new Vector3(Math.sign(dx),0,0),0,Math.abs(dx));
      const [hit]=ray.intersectObjects(game.level.group.children,true);
      assert(!hit,'Low header at '+from.toArray()+' on '+hit?.object.name);
    }
    for (const side of sides) for (const h of [1.67,4.11]) {
      for(const gate of berthGates) clear(new Vector3(38*side,h,gate),-2.7*side);
      clear(new Vector3(-3+18.1*side,h,22),-2.2*side);
    }
  });

  await t.test('an operator can round the east end of the transfer wall from both aisles', () => {
    for (const s of sides) {
      const z = 11.25+s*1.61, opposite = 11.25-s*1.61;
      const start = new Vector3(10.49,.02,z);
      player.spawn(start,s>0?0:Math.PI);
      // The east turn is left when entering the mill and right on exit.
      const east = player.right(new Vector3()).multiplyScalar(s);
      const turn = start.clone().addScaledVector(east,2.42);
      assert(turn.x>12.9);
      const points = [turn,new Vector3(turn.x,.02,opposite),new Vector3(start.x,.02,opposite)];
      for (const target of points) {
        for (let frame=0;frame<100 && player.position.distanceTo(target)>.21;frame++) {
          const p = player.position;
          player.yaw = Math.atan2(p.x-target.x,p.z-target.z);
          player.update(1/60,{moveX:0,moveY:1});
          game.physics.step(1/60);
        }
        assert(player.position.distanceTo(target)<=.21 && player.canStand(),
          'Blocked at transfer bend near '+player.position.toArray());
      }
    }
  });

  await t.test('the yard has only small equipment labels and unbacked freight stencils', t => {
    let parts=0, area=0, equipmentArea=0;
    const boxes=[...freightDecks, ...sides.map(yardBox)];
    game.level.group.traverse(mesh => {
      if(!mesh.name.startsWith('lvl_shipyard@')) return;
      assert.equal(mesh.material.emissiveIntensity,0);
      assert(mesh.material.alphaTest>0,'Letters need clear space between them');
      const {position:p}=mesh.geometry.attributes;
      // Each clipped strip of a folded stencil has a separate quad.
      // Count its actual area, including the unprinted space.
      assert.equal(p.count%4,0);
      for(let i=0;i<p.count;i+=4) {
        const a=new Vector3().fromBufferAttribute(p,i);
        let h=0,w=0;
        for(let k=1;k<4;k++) {
          const b=new Vector3().fromBufferAttribute(p,i+k);
          h=Math.max(h,Math.abs(b.y-a.y));
          w=Math.max(w,Math.hypot(b.x-a.x,b.z-a.z));
        }
        assert(h>0 && h<.34 && w<=.83,'Overscale marking at '+a.toArray());
        const cargo=boxes.some(([x,z,,,base])=>
          Math.hypot(a.x-x,a.z-z)<3.32 && a.y>base+1.4 && a.y<base+2.4);
        if(!cargo) {
          const onLift=Math.abs(a.x)<5 && a.y>4.9 && a.y<5.12;
          assert(a.y<2.4 || onLift,'High board away from cargo at '+a.toArray());
          assert(w<=.2 && h<=.1,'Oversize equipment identification at '+a.toArray());
          equipmentArea+=w*h;
        }
        parts++;
        area+=w*h;
      }
    });
    assert(parts>0 && area<6.25 && equipmentArea<.38);
    t.diagnostic(area.toFixed(2)+' m² before alpha cutout, '+equipmentArea.toFixed(2)+' m² outside freight');
  });

  await t.test('each equipment face opens onto a standing position', () => {
    function service(x, y, z, dx, dz, label) {
      const normal = new Vector3(dx, 0, dz);
      const point = new Vector3(x, y, z).addScaledVector(normal, 1.05);
      player.spawn(point, 0);
      assert(player.canStand(), label + ' has no operator clearance at ' + point.toArray());
      const ray = point.clone();
      ray.y += 1.3;
      const front = game.physics.raycast(ray, normal.negate(), 1.16, G.WORLD);
      assert(front && Math.abs(ray.distanceTo(front.point) - 1.05) < .08,
        label + ' control obstructed or displaced from enclosure');
    }
    for (const [x,z,s,id] of gearStores) service(x,0,z+.81*s,0,s,id);
    for (const [x,z] of powerUnits) {
      const s = -Math.sign(x);
      service(x+.85*s,0,z,s,0,'feeder');
    }
    for (const s of sides) {
      service(4.825*s,3.4,deckHousing(s).z,s,0,'lift');
      service(36.315*s,0,intakeOffset*s,-s,0,'intake');
      for (const t of sides) service(39.57*s,0,12.2*t,0,-t,'locker');
    }
    service(4.68,0,12.56,-1,0,'roller shutter controls');
  });

  await t.test('the cases stay over solid cover and their feet settle in the snow', () => {
    const snow=game.level.group.children.filter(m=>m.name.startsWith('lvl_snow@'));
    const down=new Vector3(0,-1,0), matrix=new Matrix4();
    let cases=0;
    for(const batch of game.level.propBatches) if(batch.name==='prop_crate') {
      const {attributes:{position},index}=batch.geometry;
      for(let i=0;i<batch.instanceCount;i++) {
        batch.getMatrixAt(i,matrix);
        const {start,count}=batch.getGeometryRangeAt(batch.getGeometryIdAt(i));
        const ids=new Set(index.array.subarray(start,start+count));
        const points=Array.from(ids,k=>new Vector3().fromBufferAttribute(position,k).applyMatrix4(matrix));
        const low=Math.min(...points.map(p=>p.y));
        let feet=0;
        for(const p of points) {
          // Include the lid edges in the footprint, even though only the feet touch the snow.
          const hit=game.physics.raycast(new Vector3(p.x,2,p.z),down,2);
          assert(hit && Math.abs(hit.point.y-1.14)<.001,'Unsupported case at '+p.toArray());
          if(p.y>low+.005) continue;
          const [cap]=new Raycaster(new Vector3(p.x,1.22,p.z),down,0,.1).intersectObjects(snow,false);
          assert(cap && cap.point.y>=p.y && cap.point.y-p.y<.01,'Loose case foot at '+p.toArray());
          feet++;
        }
        assert(feet>=4);
        cases++;
      }
    }
    assert.equal(cases,2);
  });

  await t.test('the reel and distribution box land on two ribs above solid walls', () => {
    const metal=game.level.group.getObjectByName('detail-metal');
    const paint=game.level.group.getObjectByName('detail-paint');
    for(const s of sides) for(const edge of [-1,0,1]) for(const z of [-s*.927,-s*1.366]) {
      const y=1.53+edge*(s<0 ? .12 : .405);
      const inward=new Vector3(-s,0,0);
      const wall=game.physics.raycast(new Vector3(38.5*s,y,z),inward,2);
      assert(wall && Math.abs(wall.point.x*s-36.885)<.001);
      const [rib]=new Raycaster(new Vector3(37.085*s,y,z),inward,0,.25).intersectObject(paint,false);
      const [rear]=new Raycaster(new Vector3(36.90*s,y,z),new Vector3(s,0,0),0,.28).intersectObject(metal,false);
      assert(rib && rear,'Missing mounting surface at '+[s,y,z]);
      const seat=(rib.point.x-rear.point.x)*s;
      assert(seat>=0 && seat<.005,'Backplate misses rib at '+[s,y,z]);
    }
  });

  await t.test('the ice bend has one guarded lamp visible from both approaches', () => {
    const lights=game.level.interiorLights.filter(l=>l.position.z<-30 && l.position.x<-20);
    assert.equal(lights.length,1);
    const fixture=lights[0].position;
    const parts=game.level.group.children.filter(m=>m.isMesh && !m.isBatchedMesh);
    for(const [x,z] of [[-28.1,-19.85],[-22.25,-28.56]]) {
      player.spawn(new Vector3(x,.02,z),0);
      assert(player.canStand(),'Bad standing view at '+[x,z]);
      const eye=new Vector3(x,1.67,z);
      for(const h of [.12,.35,.72,1.071,1.58,1.898,2.15,fixture.y,2.37]) {
        const target=fixture.clone().setY(h);
        const ray=new Raycaster(eye,target.clone().sub(eye).normalize(),0,target.distanceTo(eye));
        const [hit]=ray.intersectObjects(parts,false);
        assert(hit && hit.point.distanceTo(target)<.095 && hit.object.name!=='detail-stone',
          'Ice obscures the mast at '+h+' from '+eye.toArray());
        if(h===fixture.y) assert.equal(hit.object.material.name,'light','Lens obscured at the bend');
      }
    }
  });

  await t.test('drive doors keep steel grain at scale without duplicating the adjacent leaf', () => {
    const metal=game.level.group.getObjectByName('detail-metal');
    for(const s of sides) {
      const panel=(z,y)=>{
        const p=new Vector3(4.87*s,y,deckHousing(s).z+z);
        const ray=new Raycaster(p,new Vector3(-s,0,0),0,.03);
        return ray.intersectObject(metal,false)[0].uv;
      };
      const directions=sides.map(a=>{
        const origin=panel(.43*a,4.24);
        const along=panel(.43*a,5.10).sub(origin);
        const across=panel(.63*a,4.24).sub(origin);
        assert(Math.abs(along.length()-1)<.0001 && Math.abs(across.length()*.86-.2)<.0001);
        assert(Math.abs(along.dot(across))<.0001,'Stretched sheet');
        assert(Math.abs(along.x)>.2 && Math.abs(along.y)>.2,'Vertical tile repeat');
        return along;
      });
      assert(Math.abs(directions[0].dot(directions[1]))<.9,'Same scan orientation on both doors');
    }
  });

  await t.test('short tyre marks stay on the pavement and clear of machinery', () => {
    const [x,y,w,h]=DECAL_ATLAS.rects.tyre.map(n=>n/DECAL_ATLAS.size);
    const down=new Vector3(0,-1,0);
    let hall=false, yard=false;
    for(const m of game.level.group.children.filter(o=>o.material?.name==='decals')) {
      const {position,uv}=m.geometry.attributes, index=m.geometry.index;
      for(let i=0;i<index.count;i+=3) {
        const j=index.getX(i), u=uv.getX(j), v=1-uv.getY(j);
        if(u<x || u>x+w || v<y || v>y+h) continue;
        const p=[0,1,2].map(k=>new Vector3().fromBufferAttribute(position,index.getX(i+k)).applyMatrix4(m.matrixWorld));
        assert(p[0].distanceTo(p[1])<1.6 && p[1].distanceTo(p[2])<1.6 && p[2].distanceTo(p[0])<1.6,
          'Oversized tyre imprint');
        for(const a of [...p,p[0].clone().add(p[1]).add(p[2]).multiplyScalar(1/3)]) {
          if(a.z>14) hall=true; else yard=true;
          assert(Math.abs(a.y-(a.z>14 ? .0095 : .008))<.0001,'Floating tyre mark at '+a.toArray());
          const hit=game.physics.raycast(a.clone().addScaledVector(down,-2.6),down,2.59,G.WORLD,undefined,true);
          assert(!hit,'Tyre track through equipment at '+a.toArray());
        }
      }
    }
    assert(hall && yard,'Expected tracks at both entrances');
  });

  await t.test('outdoor louver blades shed rain and retain their 2 mm wall', () => {
    const parts=game.level.group.children.filter(m=>m.name==='detail-powder'||m.name.startsWith('lvl_steel@'));
    const slope=37.5*Math.PI/180;
    function blade(x,y,z,nx,nz,pitch) {
      const depth=.9*pitch/Math.tan(slope);
      const p=new Vector3(x+nx*depth/2,y+.09*pitch,z+nz*depth/2);
      const n=new Vector3(nx*Math.sin(slope),Math.cos(slope),nz*Math.sin(slope));
      const faces=sides.map(side=>{
        const ray=new Raycaster(p.clone().addScaledVector(n,.01*side),n.clone().multiplyScalar(-side),0,.02);
        const [face]=ray.intersectObjects(parts,false);
        assert(face && face.face.normal.dot(n)*side>.999,'Wrong blade pitch or direction at '+p.toArray());
        return face.point;
      });
      assert(Math.abs(faces[0].distanceTo(faces[1])-.002)<.00002,'Blade wall at '+p.toArray());
    }
    for(const s of sides) {
      const {z,depth}=deckHousing(s);
      for(const t of sides) {
        blade(4.856*s,3.98+.021,z+.444*t,s,0,.042);
        blade(3.6*s,4.239+.028,z+(depth/2+.003)*t,0,t,.056);
      }
      blade(16*s,1.14,-26.668,0,1,.083);
      blade(36.22*s,2.19+.0415,intakeOffset*s+.21,-s,0,.083);
      blade(37.0535*s,2.21+.0415,intakeOffset*s+.21,s,0,.083);
      blade(-6.36,1.78+.0415,-11.87+.5955*s,0,s,.083);
    }
  });

  await t.test('the steam line, hose and cabinet hardware retain their manufactured sizes', () => {
    const metal=game.level.group.getObjectByName('detail-metal');
    const paint=game.level.group.getObjectByName('detail-powder');
    const X=new Vector3(1,0,0), Z=new Vector3(0,0,1);
    function span(mesh,centre,axis,mm) {
      const origin=new Vector3(...centre), r=mm/2000;
      for(const s of sides) {
        const start=origin.clone().addScaledVector(axis,s*(r+.004));
        const ray=new Raycaster(start,axis.clone().multiplyScalar(-s),0,.01);
        const [hit]=ray.intersectObject(mesh,false);
        assert(hit && Math.abs(hit.distance-.004)<.00005,
          'Expected '+mm+' mm across '+centre+' on side '+s);
      }
    }
    const feed=berthGates[1]-6.35;
    span(metal,[-37.155,1.67,feed],Z,280);
    span(metal,[-37.201,2.025,feed+.226],Z,101);
    span(metal,[-37.174,1.963,feed+.226],X,22);
    span(metal,[-37.14,1.479,berthGates[1]-5.394+.34],Z,39);
    span(paint,[-37.208,1.534,berthGates[1]-5.394],Z,550);
    for(const [x,z] of powerUnits) {
      const s=-Math.sign(x);
      for(const t of sides) span(paint,[x+.905*s,1.61,z+1.237*t],Z,96);
      span(metal,[x+.904*s,1.412,z+1.237*s],Z,48);
    }
  });

  await t.test('the steam scale sits behind the needle and the shutter legends fit their buttons', () => {
    const hardware=game.level.group.children.filter(m=>
      /^(lvl_shipyard@|detail-powder|detail-metal)/.test(m.name));
    const isInk=h=>h.object.name.startsWith('lvl_shipyard@');
    function surface(x,y,z,gap) {
      const ray=new Raycaster(new Vector3(x-.08,y,z),new Vector3(1,0,0),0,.1);
      const hits=ray.intersectObjects(hardware,false);
      const print=hits.find(isInk), part=hits.find(h=>!isInk(h));
      assert(print && part,'Missing ink or mounting surface at '+[x,y,z]);
      const offset=part.distance-print.distance;
      if(gap===null) assert(offset<-.004,'Spindle or needle hidden behind the dial');
      else assert(Math.abs(offset-gap)<.00015,'Incorrect ink offset at '+[x,y,z]);
    }
    // Sample all four quadrants of the printed sweep and its central spindle.
    const z=berthGates[1]-6.35+.226;
    for(const s of sides) {
      surface(-37.1995,2.025+.04*s,z,.0015);
      surface(-37.1995,2.025,z+.04*s,.0015);
    }
    surface(-37.1995,2.025,z,null);
    surface(-37.1995,2.048,z+.023,null);
    // Every corner of the legend should have a button directly underneath.
    for(const [y,w] of [[1.376,.027],[1.447,.018],[1.518,.018]]) {
      for(const a of sides) for(const b of sides) surface(4.542,y+w*.24*a,12.56+w*.49*b,.001);
    }
  });

  await t.test('meter scales retain fine graduations and the reel has its own pressed finish', () => {
    const cells=new Set();
    let faces=0, gauges=0;
    for(const mesh of game.level.group.children) {
      if(!mesh.name.startsWith('lvl_shipyard@')) continue;
      const {position:p,uv}=mesh.geometry.attributes;
      const {width,height}=mesh.material.map.image;
      for(let i=0;i<p.count;i+=4) {
        // Both 86 mm inserts and the 90 mm pressure scale have their own cells.
        const span=f=>Math.max(...[0,1,2,3].map(k=>Math.abs(f(i+k)-f(i))));
        const size=p.getX(i)<-36 ? .09 : .086;
        if(Math.abs(span(k=>p.getY(k))-size)>.0001 ||
           Math.abs(span(k=>p.getZ(k))-size)>.0001) continue;
        if(size===.09) gauges++;
        assert(span(k=>uv.getX(k))*width>=180 && span(k=>uv.getY(k))*height>=180);
        cells.add([uv.getX(i),uv.getY(i)].join());
        faces++;
      }
    }
    assert.equal(faces,5);
    assert.equal(gauges,1);
    assert.equal(cells.size,4,'Only the two voltmeters repeat a reading');
    const reel=berthGates[1]-5.394;
    for(let i=0;i<8;i++) {
      const angle=(i+.5)*Math.PI/4;
      for(const [r,height] of [[.12,.149],[.2,.142],[.26,.148]]) {
        const eye=new Vector3(-37.6,1.534+r*Math.cos(angle),reel+r*Math.sin(angle));
        const ray=new Raycaster(eye,new Vector3(1,0,0),0,.45);
        const [face]=ray.intersectObjects(game.level.group.children,true);
        assert.equal(face?.object.name,'detail-powder','A wall rib crossed the drum');
        assert(Math.abs(face.point.x+37.066+height)<.00015,'Missing pressed shoulder at '+r);
      }
    }
  });

  await t.test('yard box identifiers and ratings are visible between the rods and ribs', () => {
    const panels = [
      // Local centre and outward-facing normal in the horizontal plane.
      [3.032,-.607,2.076,1,0], [3.032,-.607,1.622,1,0],
      [-3.034,.481,2.046,-1,0], [2.121,1.2218,2.116,0,1], [2.121,-1.2218,2.116,0,-1],
    ];
    for (const side of sides) {
      const [x,z,a] = yardBox(side);
      const local = (u,v,h) => new Vector3(u,h,v).applyAxisAngle(new Vector3(0,1,0),a).add(new Vector3(x,0,z));
      for (const [u,v,h,du,dv] of panels) {
        checkPanel(local(u+du*1.51,v+dv*1.51,0),local(u,v,h));
      }
    }
  });

  await t.test('all four corner castings on each cargo unit stand over the load bed', () => {
    const beds = game.level.group.children.filter(o => /^lvl_(snow|glacier|metalDark|corrugated|concreteDirty)@/.test(o.name));
    const up = new Vector3(0,1,0);
    const down = new Raycaster(new Vector3(),new Vector3(0,-1,0),0,.2);
    for (const [x,z,yaw,,base] of [...freightDecks, ...sides.map(yardBox)]) {
      for (const side of sides) for (const end of sides) {
        const p = new Vector3(2.94*end,base+.1,1.14*side);
        p.applyAxisAngle(up,yaw).add(new Vector3(x,0,z));
        down.ray.origin.copy(p);
        const hits = down.intersectObjects(beds,false);
        assert(hits.some(h => Math.abs(h.point.y-base)<.005), 'Unsupported container at '+p.toArray());
        if (z < -25) assert(hits.some(h => h.object.name.startsWith('lvl_concreteDirty') &&
          Math.abs(h.point.y-base-.05)<.005), 'Missing prepared ice bed at '+p.toArray());
      }
    }
  });

  await t.test('the cold freight has clear door swings, compressor aisles and supporting skids', () => {
    const bank=game.level.group.children.filter(m=>m.name==='detail-stone'||m.name.startsWith('lvl_glacier@'));
    const bed=game.level.group.children.filter(m=>m.name.startsWith('lvl_concreteDirty@'));
    // The two leaves turn from the centre to 90 degrees. Include the
    // handles, and leave 730 mm beyond the grille at the opposite end.
    const swing=new Box3(new Vector3(3.026,.09,-1.2),new Vector3(4.27,2.5,1.2));
    const aisle=new Box3(new Vector3(-3.89,.09,-1.2),new Vector3(-3.03,2.5,1.2));
    const tri=new Triangle(), down=new Vector3(0,-1,0);
    const units=freightDecks.filter(q=>q[1]<0);
    assert.equal(units.length,2);
    for(const [x,z,yaw,,base] of units) {
      assert(x*Math.cos(yaw)>0,'Cold freight doors face the spur');
      const world=new Matrix4().makeRotationY(yaw).setPosition(x,base,z);
      for(const mesh of bank) {
        const local=world.clone().invert().multiply(mesh.matrixWorld);
        const p=mesh.geometry.attributes.position, ix=mesh.geometry.index.array;
        const n=mesh.userData.mainCount ?? ix.length;
        for(let i=0;i<n;i+=3) {
          tri.a.fromBufferAttribute(p,ix[i]).applyMatrix4(local);
          tri.b.fromBufferAttribute(p,ix[i+1]).applyMatrix4(local);
          tri.c.fromBufferAttribute(p,ix[i+2]).applyMatrix4(local);
          assert(!swing.intersectsTriangle(tri),'Obstructed cold freight door at x = '+x);
          assert(!aisle.intersectsTriangle(tri),'Ice in compressor aisle at x = '+x);
        }
      }
      const checkFill=(u,v)=>{
        const start=new Vector3(u,.16,v).applyMatrix4(world);
        const [hit]=new Raycaster(start,down,0,.19).intersectObjects(bed,false);
        assert(hit && Math.abs(hit.point.y-base-.05)<.005,'Missing fill at '+start.toArray());
      };
      for(const side of sides) {
        for(const u of [-3.17,-2.94,-1.5,0,1.5,2.94,3.17])
          for(const v of [1.101,1.21,1.317]) checkFill(u,side*v);
        const station=side<0 ? -3.54 : 3.491;
        for(const v of [-.96,-.52,0,.52,.96]) {
          checkFill(station,v);
          player.spawn(new Vector3(station,.05,v).applyMatrix4(world),yaw);
          assert(player.canStand(),'No operator clearance beside the unit at x = '+x);
        }
      }
    }
  });

  await t.test('a mechanic can walk around each high reefer in either direction', t => {
    let frames=0, metres=0;
    const previous=new Vector3();
    const walk=moveY=>{
      previous.copy(player.position);
      player.update(1/60,{moveX:0,moveY,walk:true});
      game.physics.step(1/60);
      assert(player.canStand() && Math.abs(player.position.y-5.68)<.04,
        'Left the service aisle at '+player.position.toArray());
      metres+=previous.distanceTo(player.position);
      frames++;
    };
    for(const s of sides) for(const reverse of [false,true]) {
      const stops=[[3.61,-27.26],[3.61,-31.84],[10.675,-31.84],[10.675,-27.26],[3.61,-27.26]]
        .map(([x,z])=>new Vector3(s*x,5.68,z));
      if(reverse) stops.reverse();
      player.spawn(stops[0],0);
      for(const target of stops.slice(1)) {
        for(let i=0;i<240 && player.position.distanceTo(target)>.066;i++) {
          player.yaw=Math.atan2(player.position.x-target.x,player.position.z-target.z);
          walk(1);
        }
        assert(player.position.distanceTo(target)<=.066,'Blocked near '+target.toArray());
        // Include the stopping distance and the turn onto each narrow ledge.
        for(let i=0;i<10;i++) walk(0);
      }
    }
    t.diagnostic(frames+' frames, '+metres.toFixed(2)+' m around the cold freight');
  });

  await t.test('the glacier crest between the freight decks follows the physical cut', t => {
    const cores=game.level.group.children.filter(m=>m.name.startsWith('lvl_glacier@'));
    const down=new Vector3(0,-1,0), ray=new Raycaster();
    const heights=[];
    for(let i=-5;i<=5;i++) for(let j=0;j<8;j++) {
      const start=new Vector3(.46*i,10,-29.22-.375*j);
      ray.set(start,down);
      const [core]=ray.intersectObjects(cores,false);
      const hit=game.physics.raycast(start,down,4,G.WORLD,undefined,true);
      assert(core && hit && Math.abs(core.point.y-hit.point.y)<.003,
        'Visual cut and shot collision differ at '+start.toArray());
      assert.equal(hit.data.surface,'ice');
      heights.push(core.point.y);
    }
    const low=Math.min(...heights), high=Math.max(...heights);
    assert(low<7.78 && high>8.55 && high-low>1.25, 'Missing hollow or windward shoulder');
    t.diagnostic(heights.length+' shot probes, core height '+low.toFixed(2)+' to '+high.toFixed(2)+' m');
  });

  await t.test('each exposed ice formation has a broken crest with matching impact heights', t => {
    assert.equal(game.level.surfaceAt(new Vector3(-28.25,.02,-19.85)),'snow');
    const banks=game.level.group.children.filter(m=>m.name.startsWith('lvl_glacier@'));
    const up=new Vector3(0,1,0), down=new Vector3(0,-1,0), ray=new Raycaster();
    let checks=0, smallest=Infinity;
    for(const [x,z,w,h,d,yaw=0] of iceCuts.flat()) {
      const heights=[];
      for(let i=-3;i<=3;i++) for(let j=-3;j<=3;j++) {
        const eye=new Vector3(.123*w*i,0,.123*d*j).applyAxisAngle(up,yaw).add(new Vector3(x,12,z));
        ray.set(eye,down);
        const [surface]=ray.intersectObjects(banks,false);
        if(!surface || surface.point.y<h*.61) continue;
        const origin=surface.point.clone().addScaledVector(up,.08);
        const hit=game.physics.raycast(origin,down,.16,G.WORLD,undefined,true);
        assert(hit && Math.abs(surface.point.y-hit.point.y)<.003,
          'Impact differs from the broken crest at '+surface.point.toArray());
        assert.equal(hit.data.surface,'ice');
        heights.push(surface.point.y);
      }
      const span=Math.max(...heights)-Math.min(...heights);
      assert(heights.length>=18 && span>1.1,'Missing angled crown at '+[x,z]);
      checks+=heights.length;
      smallest=Math.min(smallest,span);
    }
    t.diagnostic(checks+' crest rays, smallest height change '+smallest.toFixed(2)+' m');
  });

  await t.test('the wind slab covers the collision wall and the fjord closes around the yard', () => {
    const bank=game.level.group.getObjectByName('detail-stone');
    const ridge=game.level.group.children.filter(m=>m.name.startsWith('lvl_snow@'));
    const ray=new Raycaster();
    for(const side of sides) for(let x=-44;x<45;x+=4) {
      ray.set(new Vector3(x,12.4,29*side),new Vector3(0,0,side));
      ray.near=0;
      ray.far=6;
      assert(ray.intersectObject(bank,false).length,'Open cut at '+ray.ray.origin.toArray());
      ray.ray.origin.y=16.75;
      assert(!ray.intersectObject(bank,false).length,'Isolated spike above the bank at x = '+x);
    }
    ray.near=90;
    ray.far=230;
    for(let i=0;i<96;i++) {
      const a=(i+.5)*Math.PI/48;
      ray.set(new Vector3(0,8,0),new Vector3(Math.sin(a),0,Math.cos(a)));
      assert(ray.intersectObjects(ridge,false).length,'Missing coastline at angle '+a);
    }
  });

  await t.test('dry freight lettering follows the folded ends and sides', t => {
    const surfaces=game.level.group.children.filter(mesh=>
      /^(lvl_(containerBlue|shipyard)@|detail-paint)/.test(mesh.name));
    const up=new Vector3(0,1,0);
    let tests=0;
    for(const side of sides) {
      const [x,z,yaw]=yardBox(side);
      function ink(u,v,h,du,dv) {
        const start=new Vector3(u,h,v).applyAxisAngle(up,yaw).add(new Vector3(x,0,z));
        const normal=new Vector3(du,0,dv).applyAxisAngle(up,yaw);
        const hits=new Raycaster(start,normal,0,.25).intersectObjects(surfaces,false);
        const print=hits[0], body=hits.find(hit=>!hit.object.name.startsWith('lvl_shipyard@'));
        assert(print?.object.name.startsWith('lvl_shipyard@') && body,'Missing print at '+start.toArray());
        const gap=body.distance-print.distance;
        assert(gap>.0015 && gap<.0021,'Floating print at '+start.toArray()+' gap '+gap);
        tests++;
      }
      for(let k=-8;k<=8;k++) {
        for(const face of sides) ink(2.121+.049*k,1.293*face,2.116,0,-face);
        ink(-3.134,.481+.049*k,2.046,1,0);
      }
    }
    t.diagnostic(tests+' print to shell offsets within 0.3 mm of 1.8 mm');
  });

  await t.test('the rolled plate and mill luminaires use flat stock with no freight rib normal', () => {
    const {level}=game, stock=level.mats.get('metalPainted');
    for(const name of ['oxide','polar']) {
      const plate=level.group.children.find(o=>o.material?.name===name)?.material;
      assert(plate && plate.normalMap && plate.normalMap===stock.normalMap,'Rolled plate normal on '+name);
      const shader={...ShaderLib.standard,uniforms:{}};
      plate.onBeforeCompile(shader,{});
      assert(!shader.uniforms.uRibs && !shader.uniforms.uPaint,'Freight paint or ribs on '+name);
      assert(shader.uniforms.uUni2.value.w>0,'The stock needs a calibrated linear mean');
    }
  });

  await t.test('both flanges turn continuously through all sixteen hull knees', () => {
    const frame=game.level.group.children.filter(o=>o.material?.name==='oxide');
    for(const span of [3.6,8.4,13.2,18]) for(const s of sides) for(const t of sides) {
      // Cast between the toes of the flanges, clear of the central
      // web. A square-ended beam missed the outer face from 7.398
      // to 7.449 m. Check the approach, the mitre and the departure.
      for(const y of [7.35,7.413,7.425,7.441,7.52,7.625,7.69]) for(const side of sides) {
        const p=new Vector3(s*span+.124,y,t*10.38);
        const ray=new Raycaster(p,new Vector3(0,0,t*side),.18,.49);
        const [hit]=ray.intersectObjects(frame,false);
        assert(hit,'Open flange at '+p.toArray()+' face '+side);
        assert(hit.face.normal.dot(ray.ray.direction)<-.88,'Expected formed steel at '+p.toArray());
      }
    }
  });

  await t.test('the rib stair handrail clears the cooler and its shoes land on whole treads', () => {
    const parts=game.level.group.children;
    const tubes=parts.filter(o=>o.name==='detail-metal');
    const shoes=parts.filter(o=>o.name==='detail-paint');
    const treads=parts.filter(o=>o.material?.name==='keelTread');
    const casing=parts.filter(o=>o.material?.name==='polar');
    const going=.255;
    for(const side of [-1,0,1]) for(const upper of [0,1]) for(const step of [0,4,9]) {
      const p=new Vector3(-9.12+1.365*side,.17*(step+1)+.09+1.7*upper,-10.6-(step+.5)*going-3.95*upper);
      const along=new Raycaster(p.clone().add(new Vector3(.07,0,0)),new Vector3(-1,0,0),0,.1);
      const [post]=along.intersectObjects(tubes,false);
      assert(post && Math.abs(post.distance-.0488)<.002,'Missing post at '+p.toArray());
      const down=new Raycaster(p.clone().add(new Vector3(.034,0,0)),new Vector3(0,-1,0),0,.12);
      const [shoe]=down.intersectObjects(shoes,false);
      const [tread]=down.intersectObjects(treads,false);
      assert(shoe && tread && Math.abs(tread.distance-shoe.distance-.015)<.0001,'Footing at '+p.toArray());
    }
    const towardRail=new Vector3(-1,0,0);
    const p=new Vector3(-7.67,1.122+1.7*1.3/2.55,-11.9);
    const [tube]=new Raycaster(p,towardRail,0,.16).intersectObjects(tubes,false);
    const [wall]=new Raycaster(p,towardRail.clone().negate(),0,.16).intersectObjects(casing,false);
    assert(tube && wall && tube.distance+wall.distance>.10,'Allow room to grip the rail beside the cooler');
  });

  await t.test('only the first and last steps of each flight have high-visibility nosings', () => {
    const lips=game.level.group.children.filter(o=>['hoist','steel'].includes(o.material?.name));
    const flights=game.level.footSurfaces.filter(p=>p.steps);
    assert.equal(flights.length,6);
    for(const f of flights) {
      const h=f.rise/f.steps, g=f.run/f.steps;
      assert.equal(f.steps,10);
      assert(Math.abs(2*h+g-(f.width>4?.62:.595))<1e-5);
      for(let i=0;i<f.steps;i++) {
        const along=i*g+.014, across=Math.abs(f.dx)>.5 ? 0 : .44;
        const p=new Vector3(f.x+f.dx*along+across,f.y+h*(i+1)+.05,f.z+f.dz*along);
        const [lip]=new Raycaster(p,new Vector3(0,-1,0),0,.06).intersectObjects(lips,false);
        assert.equal(lip?.object.material.name,i===0 || i===f.steps-1 ? 'hoist' : 'steel','Lip at '+p.toArray());
      }
    }
  });

  await t.test('all eight stair lanes and all three crossings are open both ways', t=>{
    let frames=0, walks=0, probes=0;
    function walk(from,to,hz) {
      const dir=to.clone().sub(from).setY(0).normalize();
      player.spawn(from.clone().add(new Vector3(0,.035,0)),Math.atan2(-dir.x,-dir.z));
      for(let i=0;i<hz*6;i++) {
        const dist=to.clone().sub(player.position);
        if(dist.dot(dir)<.15 && Math.abs(dist.y)<.075) {
          assert(player.canStand() && Math.abs(dir.z*dist.x-dir.x*dist.z)<.15);
          walks++;
          return;
        }
        player.update(1/hz,{moveX:0,moveY:1,walk:i<hz*.2});
        game.physics.step(1/hz); frames++;
      }
      assert.fail('Failed stair '+from.toArray()+' to '+to.toArray()+' at '+player.position.toArray());
    }
    for(const side of sides) {
      for(const hz of [24,60,120]) {
        for(const z of [-22.9,-21,-19.1]){
          const a=new Vector3(20.03*side,0,z),b=new Vector3(10.48*side,3.4,z);
          walk(a,b,hz);walk(b,a,hz);
        }
        const a=new Vector3(15.25*side,1.7,-22.92),b=new Vector3(15.25*side,1.7,-19.08);
        walk(a,b,hz);walk(b,a,hz);
      }
      const aim=new Vector3(0,0,1);
      for(const z of [-23.95,-21.944,-20.056,-18.05]) for(const upper of [0,1]) {
        for(const along of [.52,1.26,1.98]) {
          const p=new Vector3((19.5-5.7*upper-along)*side,upper*1.7+along*1.7/2.8+.41,z-.087);
          assert(game.physics.raycast(p,aim,.18,G.WORLD),'Missing body barrier');
          const shot=()=>game.physics.raycast(p,aim,.18,G.WORLD,undefined,true);
          assert.equal(!!shot(),along===1.26,'Gaps and upright at '+p.toArray());
          p.y+=.712;
          const hit=shot();
          assert(hit && Math.abs(hit.point.z-z+.0212)<.005,'Handrail at '+p.toArray());
          probes+=3;
        }
      }
    }
    for(const hz of [24,60,120]){
      for(const x of [-9.803,-8.437]) {
        const a=new Vector3(x,0,-10.03), b=new Vector3(x,3.4,-17.47);
        walk(a,b,hz);walk(b,a,hz);
      }
      const a=new Vector3(-9.97,1.7,-13.85), b=new Vector3(-8.27,1.7,-13.85);
      walk(a,b,hz);walk(b,a,hz);
    }
    const aim=new Vector3(1,0,0);
    for(const x of [-10.485,-9.12,-7.755]) for(const upper of [0,1]) {
      for(const along of [.52,1.1475,1.98]) {
        const p=new Vector3(x-.087,upper*1.7+along*1.7/2.55+.41,-10.6-3.95*upper-along);
        assert(game.physics.raycast(p,aim,.18,G.WORLD),'Missing rib barrier');
        const shot=()=>game.physics.raycast(p,aim,.18,G.WORLD,undefined,true);
        assert.equal(!!shot(),along===1.1475,'Rib upright at '+p.toArray());
        p.y+=.712;
        const hit=shot();
        assert(hit && Math.abs(hit.point.x-x+.0212)<.005,'Rib rail at '+p.toArray());
        probes+=3;
      }
    }
    t.diagnostic(walks+' crossings at 24/60/120 Hz in '+frames+' frames, '+probes+' rail probes');
  });

  await t.test('stair posts, service pulls and the crew diffusers retain their working dimensions', () => {
    const parts=game.level.group.children;
    const painted=parts.filter(mesh=>mesh.name==='detail-paint');
    const metal=parts.filter(mesh=>mesh.name==='detail-metal');
    const lights=parts.filter(mesh=>mesh.name.startsWith('lvl_lightCool@I'));
    function section(meshes,centre,axis,low,high) {
      let width=2*high;
      for(const side of sides) {
        const from=centre.clone().addScaledVector(axis,high*side);
        const ray=new Raycaster(from,axis.clone().multiplyScalar(-side),0,high);
        const [hit]=ray.intersectObjects(meshes,false);
        assert(hit,'Missing fitting at '+centre.toArray());
        width-=hit.distance;
      }
      assert(width>low && width<high,'Bad width '+width+' at '+centre.toArray());
    }
    const along=new Vector3(1,0,0), across=new Vector3(0,0,1);
    for(const side of sides) {
      for(const t of sides) {
        section(painted,new Vector3(15.25*side,2.54,-21+2.95*t),along,.038,.045);
        const pull=new Vector3(4.889*side,4.52,deckHousing(side).z+.091*t);
        section(metal,pull,across,.016,.021);
      }
      const centre=new Vector3(40.79*side,4.645,0);
      section(lights,centre,along,1.12,1.23);
      section(lights,centre,across,.07,.09);
    }
  });

  await t.test('every winch has clearance beneath its winding and an aisle-facing plate', () => {
    const fixed=game.level.group.children.filter(mesh=>/^lvl_(polar|metalDark|steel)@/.test(mesh.name));
    const drums=[...millDrums];
    for(const side of sides) {
      checkPanel(new Vector3(24*side,0,-13.31),new Vector3(24*side,.974,-14.438));
      checkPanel(new Vector3(27.5*side,0,11.93*side),new Vector3(27.5*side,.974,10.802*side));
      drums.push([24*side,-15.44],[27.5*side,9.8*side]);
    }
    for(const [x,z] of millDrums) {
      const aisle=Math.sign(22-z);
      checkPanel(new Vector3(x,0,z+2.13*aisle),new Vector3(x,.974,z+1.002*aisle));
    }
    const down=new Vector3(0,-1,0);
    for(const [x,z] of drums) {
      // The outside radius of a cable flange reaches down to 1.22 m.
      // Its full sweep must clear the housing and both retaining lips.
      for(const offset of [-1.6,0,1.6]) {
        const bottom=new Vector3(x+offset,1.21,z);
        const [bed]=new Raycaster(bottom,down,0,.25).intersectObjects(fixed,false);
        assert(bed && bed.distance>.11,'Missing tray below drum at '+bottom.toArray());
      }
    }
  });

  await t.test('the crane stays land on steel ties and the mill wheels ride on their flanges', () => {
    const children=game.level.group.children;
    const steel=children.filter(mesh=>mesh.name.startsWith('lvl_steel@'));
    const runway=children.filter(mesh=>mesh.name.startsWith('lvl_hoist@'));
    function elevation(meshes,x,y,z,dy) {
      const ray=new Raycaster(new Vector3(x,y,z),new Vector3(0,Math.sign(dy),0),0,Math.abs(dy));
      const [hit]=ray.intersectObjects(meshes,false);
      assert(hit,'Missing steelwork at '+ray.ray.origin.toArray());
      return hit.point.y;
    }
    for(const side of sides) {
      const h=side<0?14:16;
      // Check both halves of the cross tie under each stay.
      for(const [x,y,z] of [[29.9*side,h+2.22,-7*side],[11.9*side,h+4.64,-7*side-1.6]]) {
        for(const t of sides) {
          const top=elevation(steel,x,y+.13,z+.18*t,-.14);
          assert(Math.abs(top-y)<.045);
        }
      }
      for(const x of [-10.4,4.8]) for(const t of sides) {
        const u=x+.215*side,z=22+.491*t;
        const wheel=elevation(steel,u,6.46,z,.13);
        const flange=elevation(runway,u,6.6,z,-.14);
        assert(Math.abs(wheel-flange)<.004,'Separated wheel at '+[u,z]);
      }
    }
  });

  await t.test('the shipway edge has the same colour, normal and gloss on both sides', () => {
    // Two different scans meet at x = ±21 and z = ±8. Compare the
    // final shader patches on the actual meshes, after composition.
    const downward = new Raycaster(new Vector3(20.98,.2,3.68),new Vector3(0,-1,0),0,.23);
    const hits = downward.intersectObjects(game.level.group.children,true);
    function margin(key) {
      const mesh = hits.find(hit => hit.object.name.startsWith('lvl_'+key+'@'))?.object;
      assert(mesh, 'Missing '+key+' at the shipway edge');
      const shader = {...ShaderLib.standard,uniforms:{}};
      mesh.material.onBeforeCompile(shader,{});
      const fragment = shader.fragmentShader.split('#include <emissivemap_fragment>')[0];
      const start = fragment.lastIndexOf('if (uUnifyMode < 1.5)');
      assert(start >= 0, 'Missing low-quality finish on '+key);
      const patch = fragment.slice(start).replace(/\s+/g,'');
      assert(patch.includes('abs(uv)-vec2(21.,8.)'));
      for (const channel of ['diffuseColor.rgb=', 'normal=', 'roughnessFactor=', 'metalnessFactor*='])
        assert(patch.includes(channel), key+' has no shared '+channel);
      return patch;
    }
    assert.equal(margin('concreteDirty'),margin('snow'));
  });

  await t.test('a Keel finish uses its own contact chart when the underlying scan has different coverage', t => {
    const {level} = game;
    const materials = [
      ['concreteFloor', crewFinish(level)], ['concreteDirty', shipwayFinish(level)],
      ['metalPainted', level.mats.get(treadFinish(level))],
    ];
    const atlas = contacts.uContactMap.value;
    const placeholder = new Texture();
    contacts.uContactMap.value = placeholder;
    t.after(() => {
      contacts.uContactMap.value = atlas;
      placeholder.dispose();
    });
    function receives(material) {
      const shader = {...ShaderLib.standard, uniforms:{}};
      material.onBeforeCompile(shader, {});
      return shader.uniforms.uContactMap === contacts.uContactMap;
    }
    for (const [key, finish] of materials) {
      const original = level.mats.get(key);
      for (const material of [original, finish]) {
        const saved = material.userData.hasContacts;
        t.after(() => { material.userData.hasContacts = saved; });
      }
      for (const covered of [true,false]) {
        original.userData.hasContacts = !covered;
        finish.userData.hasContacts = covered;
        assert.equal(receives(finish), covered, key+' local finish');
        assert.equal(receives(original), !covered, key+' shared scan');
      }
    }
  });

  await t.test('snow at each lift and windbreak tapers into darker slush below grade', () => {
    const {position:p,color}=game.level.group.getObjectByName('detail-stone').geometry.attributes;
    // Cut both centre lines through the installed mesh. A flat floating
    // sheet can have upward normals and still show the metal shoe below it.
    function section(x,y,z,spanX,spanZ) {
      const row=[];
      for(let i=0;i<p.count;i++) {
        const u=p.getX(i)-x, v=p.getZ(i)-z, h=p.getY(i)-y;
        if(Math.abs(u)>(spanX || .0001) || Math.abs(v)>(spanZ || .0001) || Math.abs(h)>.33) continue;
        row.push({at:spanX ? u : v,h,shade:color.getZ(i)});
      }
      row.sort((a,b)=>a.at-b.at);
      const centre=row.find(q=>Math.abs(q.at)<.0001);
      assert(centre?.h>.06, 'Missing snow at '+[x,z]);
      for(const end of [row[0],row.at(-1)]) {
        assert(end.h<0, 'Floating snow edge at '+[x,z]);
        assert(centre.shade>end.shade*1.6, 'Lost snow to slush gradient at '+[x,z]);
      }
    }
    for(const s of sides) {
      section(3.6*s,3.409,deckHousing(s).z,1.85,0);
      section(3.6*s,3.409,deckHousing(s).z,0,2.2);
      for(const t of sides) for(const gate of berthGates) {
        const z=screenZ(gate)+1.64*t;
        section(33.84*s,0,z,.59,0);
        section(33.84*s,0,z,0,1.65);
      }
    }
  });

  await t.test('the contact bake retains snow caps and skips isolated faces on curved ice', t => {
    const file = new URL('../../public/assets/contacts/keel.bin', import.meta.url);
    const atlas = decodeContacts('keel', gunzipSync(readFileSync(file)));
    t.after(() => atlas.texture.dispose());
    const cliff = game.level.group.getObjectByName('detail-stone');
    const uv = atlas.uvs.get(receiverKey(cliff));
    assert(uv, 'Run the Keel contact bake after changing the ice');
    const geometry = cliff.geometry;
    const ix = geometry.index.array, count = cliff.userData.mainCount ?? ix.length;
    const uses = new Uint16Array(geometry.attributes.position.count);
    for (let i=0; i<count; i++) uses[ix[i]]++;
    const charted = i => uv[i*2] || uv[i*2+1];
    let receivers = 0;
    for (let i=0; i<count; i+=3) {
      const a=ix[i], b=ix[i+1], c=ix[i+2];
      if (!charted(a) && !charted(b) && !charted(c)) continue;
      assert(uses[a]>1 || uses[b]>1 || uses[c]>1, 'Detached contact on stone triangle '+i/3);
      receivers++;
    }
    assert(receivers>0, 'Missing contact charts on the flat caps');
    t.diagnostic(receivers+' stone triangles with contact charts');
  });

  await t.test('both feet follow the navigation surface on bends and beneath the deck', t => {
    let worst = 0, checks = 0;
    for (const [y,path] of trackRuns) {
      const track = new CatmullRomCurve3(path.map(([x,z]) => new Vector3(x,y,z)));
      const samples = Math.ceil(track.getLength()/.19);
      for (let i=0; i<=samples; i++) {
        const center = track.getPointAt(i/samples);
        const tangent = track.getTangentAt(i/samples);
        for (const side of sides) {
          const p = center.clone().addScaledVector(new Vector3(tangent.z,0,-tangent.x),.15*side);
          const nav = query.findClosestPoint(p, { halfExtents:{x:.5,y:.5,z:.5} });
          assert(nav.success && nav.polyRef, 'Stray tracks at '+p.toArray());
          const d = p.distanceTo(nav.point);
          assert(d < .26, 'Tracks over '+d+' m from the route at '+p.toArray());
          worst = Math.max(worst,d);
          checks++;
        }
      }
    }
    t.diagnostic(checks+' foot positions, maximum navigation error '+worst.toFixed(3)+' m');
  });

  await t.test('the recorded walk passes the west drive, drops clear and ends under the deck', t => {
    const route=JSON.parse(readFileSync(new URL('./keel_descent.json',import.meta.url),'utf8'));
    const dt=1/24, deg=Math.PI/180;
    let [x,y,z,yaw,pitch]=route.start;
    player.spawn(new Vector3(x,y,z),yaw*deg);
    const advance=(moveY,walk)=>{
      player.update(dt,{moveX:0,moveY,walk});
      game.physics.step(dt);
    };
    for(let i=0;i<14;i++) advance(0,false);
    let passed=false, dropped=false, landed=false, frames=0;
    for(const [count,az,el,...keys] of route.path) {
      assert(keys.every(k=>k==='KeyW'||k==='AltLeft'),'Unexpected input on the descent');
      for(let i=1;i<=count;i++) {
        const u=i/count, blend=u*u*(3-2*u);
        player.yaw=(yaw+(az-yaw)*blend)*deg;
        player.pitch=(pitch+(el-pitch)*blend)*deg;
        advance(+keys.includes('KeyW'),keys.includes('AltLeft'));
        frames++;
        const p=player.position;
        if(p.x>-2.3 && p.y>3.3 && player.grounded) passed=true;
        if(passed && !player.grounded && p.z<-24.9) dropped=true;
        if(dropped && player.grounded && p.y<.08 && p.z<-25) landed=true;
      }
      yaw=az;
      pitch=el;
    }
    const end=player.position;
    assert(landed && player.grounded && player.canStand() && Math.abs(end.x)<1.5 &&
      Math.abs(end.z+20)<1.3 && end.y<.08,'Bad descent at '+end.toArray());
    t.diagnostic(frames+' simulation frames ending at '+end.toArray().map(v=>v.toFixed(2)));
  });

  await t.test('a player can follow each set of prints both ways and stand after crouching', t => {
    const dt = 1/60;
    game.settings.holdCrouch = true;
    let distance = 0;
    for (const [y,path] of trackRuns) {
      const track = new CatmullRomCurve3(path.map(([x,z]) => new Vector3(x,y,z)));
      const points = track.getSpacedPoints(Math.ceil(track.getLength()/.42));
      for (const steps of [points,[...points].reverse()]) {
        player.spawn(steps[0].clone().add(new Vector3(0,.04,0)),0);
        let i=1;
        for (let frame=0; frame<30/dt; frame++) {
          const p=player.position;
          while (i<steps.length && p.distanceTo(steps[i])<.28) i++;
          if (i===steps.length) break;
          player.yaw=Math.atan2(p.x-steps[i].x,p.z-steps[i].z);
          player.update(dt,{moveX:0,moveY:1,crouchHeld:frame>=40 && frame<70});
          game.physics.step(dt);
          if (frame===60) assert(player.crouching);
        }
        assert.equal(i,steps.length,'Blocked at '+player.position.toArray());
        assert(!player.crouching && player.canStand());
        distance += track.getLength();
      }
    }
    t.diagnostic(2*trackRuns.length+' paths, '+distance.toFixed(1)+' m of boot tracks');
  });
});
