import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, DoubleSide, Mesh, Raycaster, Vector3 } from 'three';
import { DetailLayer } from '../../src/world/DetailLayer.js';
import { underpassBatten } from '../../src/world/maps/tideway.js';
import { pierConduit, ticketMachine, wallPlant } from '../../src/world/maps/TidewayDetail.js';
import { fareKeys } from '../../src/world/maps/TidewayPrint.js';
import { recessedTicketMachine } from '../../src/world/maps/TidewayHall.js';
import { bikeStands, feederCabinet, lifebuoys } from '../../src/world/maps/TidewayPier.js';
import { canvasDocument } from './depot_fixture.mjs';

function bounds(g) {
  g.computeBoundingBox();
  return g.boundingBox;
}
const center = b => b.getCenter(new Vector3());
const size = b => b.getSize(new Vector3());
const near = (a,b) => assert.ok(Math.abs(a-b)<1e-5, a+' differs from '+b);

test('the pier feeders have sealed ends, flush doors and service hardware on the aisle face', () => {
  for (const [x,z,s,id] of [[21,-23.8,1,0], [-21,-23.8,-1,1], [-22.15,-15.5,-1,2]]) {
    const d = new DetailLayer();
    feederCabinet(d,x,z,s,id);
    const meshes = [];
    for (const [kind,parts] of d.batches) for (const {geometry} of parts) {
      const m = new Mesh(geometry);
      m.name = kind;
      meshes.push(m);
    }
    const check = (origin, dir, distance, kind) => {
      const ray = new Raycaster(new Vector3(...origin), new Vector3(...dir), 0, 0.15);
      const hit = ray.intersectObjects(meshes, false)[0];
      assert.equal(hit?.object.name, kind, 'first surface from '+origin);
      near(hit.distance, distance);
      near(hit.face.normal.dot(ray.ray.direction), -1);
    };
    assert.equal(d.batches.has('glass'), false);
    assert.equal(d.batches.get('light').length, 2);
    for (const {geometry,tint} of d.batches.get('light')) {
      const dim = size(bounds(geometry));
      assert.ok(tint.g > tint.r && tint.g > tint.b);
      near(dim.x,.003); near(dim.y,.0206); near(dim.z,.0206);
    }
    for (const end of [-1,1]) {
      // The lid, doors, rear and end sheets should meet the metal
      // collision box. A shot mark can disappear behind a thicker skin.
      const middle = end * .7;
      const front = (u,y) => [x-s*.8, y, z+s*(middle+u)];
      check([x,1.34,z+middle], [0,-1,0], .10, 'paint');
      check([x,.62,z+end*1.5], [0,0,-end], .10, 'paint');
      check([x+s*.8,.62,z+s*middle], [-s,0,0], .10, 'paint');
      for (const u of [-.332,.332]) check(front(u,.62), [s,0,0], .10, 'paint');
      check(front(0,.62), [s,0,0], .112, 'rubber');
      check(front(.11,.962), [s,0,0], .089, 'light');
      for (const y of [.362,.878]) {
        // Inside the 7 mm square, the base is 4 mm behind the collar.
        check(front(.068+.0034,y+.0034), [s,0,0], .096, 'rubber');
        check(front(.068+.004,y), [s,0,0], .092, 'stainless');
      }
      for (const k of [-1,1]) {
        const floor = z < -20 ? .0075 : 0;
        check([x+k*.714,floor+.1,z+end*1.31], [0,-1,0], .091, 'metal');
      }
    }
  }
});

test('the payment controls face approaching users and only the failed unit is dark', t => {
  const old = globalThis.document;
  t.after(() => { if(old) globalThis.document=old; else delete globalThis.document; });
  globalThis.document = canvasDocument();
  let faults = 0;
  for (const s of [-1,1]) for (const z of [-3.47,3.47]) {
    const stickers = [], notice = [];
    const d = new DetailLayer({mesh(m,g){ notice.push([m,bounds(g)]); }});
    const put = (...args) => stickers.push(args);
    put.flat = ()=>{};
    ticketMachine(d,put,s,z);
    const [,x,y,,w,h,yaw] = stickers.find(a=>a[0]==='fare');
    assert.ok(s*x>32 && Math.sin(yaw)*s<0);
    near(w,.51); near(h,.85); near(y,1.1);
    const keycaps = d.batches.get('powder').map(({geometry})=>bounds(geometry));
    const labels = stickers.filter(a=>a[0]==='fare' && a[7]?.crop);
    const plate = bounds(d.batches.get('metal').find(p=>p.tint.getHex()===0x575e60).geometry);
    assert.equal(keycaps.length,12);
    assert.equal(labels.length,12);
    assert.equal(new Set(labels.map(a=>a[7].crop.join())).size,12);
    for (let i=0;i<12;i++) {
      const [,kx,ky,kz,kw,kh,rotation] = labels[i];
      const cap=keycaps[i], v=center(cap), dim=size(cap);
      near(rotation,yaw); near(v.y,ky); near(v.z,kz);
      near(dim.z,.019); near(dim.y,.018);
      assert.ok(dim.z>kw && dim.y>kh && cap.intersectsBox(plate));
      near(s*(v.x-kx)-dim.x/2,.0003);
      if (i%3) near(s*(kz-labels[i-1][3]),.023);
      if (i>=3) near(labels[i-3][2]-ky,.023);
      const source=fareKeys[i];
      for (const a of [0,23]) {
        // A three-pixel border is removed from the full panel. A stray
        // uncovered print edge would read as a second keypad at an angle.
        const py=y-((source.y+a-3)/634-.5)*h, pz=z+s*((source.x+a-3)/378-.5)*w;
        assert.ok(py>plate.min.y && py<plate.max.y && pz>plate.min.z && pz<plate.max.z);
      }
    }
    const [,rx,ry,,rw,rh] = stickers.find(a=>a[0]==='tap');
    assert.ok(s*(rx-x)<0 && rw<.10 && ry-rh/2>.38 && ry+rh/2<1.22);
    const offline = s===1 && z<0;
    assert.equal(d.batches.has('light'), !offline);
    if (offline) {
      faults++;
      assert.equal(notice.length,1);
      const [m,b] = notice[0];
      near(size(b).z,.21); near(size(b).y,.148);
      assert.ok(m.emissive.getHex()===0);
      assert.ok(center(b).x<x);
    } else assert.equal(notice.length,0);
  }
  assert.equal(faults,1);
});

test('wall terminals sit on the substrate with reachable keys and a return lip', () => {
  for (const [z,yaw] of [[5.286,Math.PI],[-12.493,0]]) {
    const d = new DetailLayer(), hardware = new Box3(), labels = [];
    const data = { add(_,g){ hardware.union(bounds(g)); } };
    const print = (id,w,h,m) => labels.push({id,w,h,pos:new Vector3().setFromMatrixPosition(m)});
    recessedTicketMachine(d,data,print,0,z,yaw);
    for (const parts of d.batches.values()) for (const {geometry} of parts) hardware.union(bounds(geometry));
    near(yaw ? hardware.max.z : hardware.min.z,z);
    near(size(hardware).z,.065);
    assert.equal(labels.filter(l=>l.id.startsWith('tvmKey')).length,16);
    for (const {h,pos} of labels) {
      assert.ok(pos.y-h/2>=.38 && pos.y+h/2<=1.22);
      assert.ok((pos.z-z)*Math.cos(yaw)>0);
    }
    const trims = d.batches.get('stainless').map(p=>bounds(p.geometry));
    const lip = trims.find(b=>size(b).z<.005);
    assert.ok(lip && center(lip).y>.53);
    assert.ok(trims.some(b=>size(b).z>.03 && b.intersectsBox(lip)));
  }
});

test('both wheels meet the paving, clear the frame and reach the hub on 2 mm spokes', () => {
  const d = new DetailLayer();
  bikeStands(d);
  const tires = d.batches.get('rubber').map(p=>p.geometry).filter(g=>g.type==='TorusGeometry');
  assert.equal(tires.length,2);
  const centers = tires.map(g=>center(bounds(g)));
  near(centers[0].distanceTo(centers[1]),1.04);
  const axle = new Vector3(Math.cos(.102),Math.sin(.102),0);
  for (const tire of tires) {
    near(tire.boundingBox.min.y,0);
    const p=tire.attributes.position;
    const depth=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i).dot(axle));
    near(Math.max(...depth)-Math.min(...depth),.028);
  }
  const wires = d.batches.get('wire');
  assert.equal(wires.length,64);
  for (const {geometry:g} of wires) {
    near(g.parameters.radiusTop,.001);
    const p = g.attributes.position;
    const distances = Array.from({length:p.count},(_,i)=>{
      const v = new Vector3().fromBufferAttribute(p,i);
      return Math.min(...centers.map(c=>v.distanceTo(c)));
    });
    assert.ok(Math.min(...distances)<.04 && Math.max(...distances)>.291 && Math.max(...distances)<.294);
  }
  // Signed distance to the actual tyre surface catches a single tube
  // through the centre of a fork as well as stays pinching the tread.
  let gap=1;
  for (const {geometry:g} of Array.from(d.batches.values()).flat()) {
    if (tires.includes(g)) continue;
    const p = g.attributes.position;
    for (let i=0;i<p.count;i++) for (const c of centers) {
      const point=new Vector3().fromBufferAttribute(p,i).sub(c);
      const depth=point.dot(axle), radial=point.addScaledVector(axle,-depth).length();
      gap=Math.min(gap,Math.hypot(radial-.325,depth)-.014);
    }
  }
  assert.ok(gap>0 && gap<.002,'the rims meet the tyres and no hardware enters the tread');
});

test('the saddle has a continuous rolled cover, both calipers grip rims and the lock hangs from steel', () => {
  const d = new DetailLayer();
  bikeStands(d);
  const select = (kind,rgb) => d.batches.get(kind).filter(p=>p.tint.getHex()===rgb).map(p=>p.geometry);
  const [seat]=select('rubber',0x292925);
  const cover=seat.clone().rotateZ(-.102);
  const dims=size(bounds(cover));
  near(dims.z,.265); near(dims.x,.143);
  const edges=new Map(), v=cover.attributes.position;
  let volume=0;
  for(let i=0;i<cover.index.count;i+=3) {
    const ids=[0,1,2].map(j=>cover.index.getX(i+j));
    const [a,b,c]=ids.map(id=>new Vector3().fromBufferAttribute(v,id).sub(center(cover.boundingBox)));
    volume+=a.dot(b.cross(c))/6;
    for (let j=0;j<3;j++) {
      const a=ids[j], b=ids[(j+1)%3];
      const key=Math.min(a,b)*v.count+Math.max(a,b);
      edges.set(key,(edges.get(key)??0)+(a<b?1:-1));
    }
  }
  assert.ok(volume>.0004 && volume<.0006 && [...edges.values()].every(n=>n===0));
  const pads=select('rubber',0x232424);
  assert.equal(pads.length,4);
  const rims=d.batches.get('metal').filter(p=>p.geometry.type==='LatheGeometry');
  assert.equal(rims.length,2);
  const axle=new Vector3(Math.cos(.102),Math.sin(.102),0);
  for(const g of pads) {
    const start=center(bounds(g));
    const hit=rims.map(({geometry})=>{
      const dir=axle.clone().multiplyScalar(Math.sign(center(bounds(geometry)).sub(start).dot(axle)));
      return new Raycaster(start,dir,0,.01).intersectObject(new Mesh(geometry))[0]?.distance;
    }).find(Number.isFinite);
    near(hit,.005);
  }
  const [lock]=select('metal',0x383938);
  const bar=select('enamel',0x2b5367).find(g=>size(bounds(g)).z>.6);
  const ray=new Raycaster(new Vector3(11.338,1.1,-11.04),new Vector3(0,-1,0));
  const height=g=>ray.intersectObject(new Mesh(g))[0].point.y;
  assert.ok(Math.abs(height(lock)-.013-height(bar))<.001);
});

test('hall cooling units sit on the wall and expose the impeller through a welded guard', () => {
  for (const f of [-1,1]) for (const z of [-15.45, f<0 ? 3.1 : 0]) {
    const wall=-f*32.75, y=4.487, hub=y+.02, axis=z+.62;
    const d=new DetailLayer({});
    wallPlant(d,wall,y,z,f);
    const shapes = kind => d.batches.get(kind).map(q=>q.geometry);
    const wires = shapes('wire'), rods = wires.filter(g=>size(bounds(g)).z>.5);
    const distance = b => Math.min((b.min.x-wall)*f,(b.max.x-wall)*f);
    assert.equal(rods.length,49);
    assert.equal(wires.length-rods.length,7);
    for (const [i,g] of rods.entries()) {
      near(g.parameters.radiusTop,.0012);
      near(center(bounds(g)).y,hub+(i-24)*.012);
    }
    const metal = shapes('metal').map(bounds);
    const plates=metal.filter(b=>Math.abs(size(b).y-.2)<1e-4);
    assert.equal(plates.length,2);
    for (const b of plates) near(distance(b),0);
    const frame=metal.filter(b=>size(b).y>.8);
    assert.equal(frame.length,2);
    for (const b of frame) near(distance(b),0);
    const powder=shapes('powder');
    const shroud = powder.find(g=>g.type==='ExtrudeGeometry' && g.parameters.shapes.holes.length);
    const rotor = powder.filter(g=>g.type==='ExtrudeGeometry' && g!==shroud);
    assert.equal(rotor.length,3);
    const hit = (gs,v,h) => new Raycaster(new Vector3(wall+f,hub+h,axis+v),new Vector3(-f,0,0))
      .intersectObjects(gs.map(g=>new Mesh(g)),false)[0];
    assert.equal(hit([shroud],0,0), undefined);
    near(hit([shroud],.29,0).distance,.62);
    let visible=0, free=0;
    for (let j=0;j<72;j++) {
      const a=j*Math.PI/36, v=.19*Math.sin(a), h=.19*Math.cos(a);
      assert.equal(hit([shroud],v,h),undefined);
      const blade=hit(rotor,v,h);
      if (blade) {
        assert.ok(blade.distance>.62 && blade.distance<.657);
        visible++;
      } else free++;
    }
    assert.ok(visible>12 && free>12);
    for (const parts of d.batches.values()) for (const {geometry} of parts)
      assert.ok(bounds(geometry).max.y<5.2, 'valve cover and trunking below the coping');
  }
});

test('throw ring tape meets both neighbours and the four grabline lengths hang clear of the shell',()=>{
  const d=new DetailLayer();
  lifebuoys(d);
  for(const s of [-1,1]) {
    const parts=k=>d.batches.get(k).map(b=>b.geometry).filter(g=>Math.sign(center(bounds(g)).x)===s);
    const arcs=parts('powder').filter(g=>g.type==='TorusGeometry');
    assert.equal(arcs.length,8);
    const at=(g,row,end)=>{
      const n=g.parameters.tubularSegments;
      return new Vector3().fromBufferAttribute(g.attributes.position,row*(n+1)+(end?n:0));
    };
    for(const [i,g] of arcs.entries()){
      const {radius,tube,radialSegments,arc}=g.parameters;
      near((radius+tube)*2,.738);
      near((radius-tube)*2,.486);
      if(i%2===0) near(arc*radius,.051);
      for(let j=0;j<=radialSegments;j++){
        const h=arcs[(i+1)%8];
        assert(at(g,j,true).distanceTo(at(h,j,false))<.000004);
      }
    }
    const lines=parts('rubber'),ends=[];
    assert.equal(lines.length,4);
    for(const [index,g] of lines.entries()){
      const {radius,path,tubularSegments:n,radialSegments:r}=g.parameters;
      near(radius,.005);
      assert(Math.abs(path.getLength()-.767)<.0001);
      ends.push(path.getPoint(0),path.getPoint(1));
      const mid=path.getPointAt(.5);
      if(index===0) {
        assert(Math.abs(mid.y-1.27-.085)<.003 && s*mid.x>9.3,'top line sags in front');
      } else if(index===2) {
        assert(Math.abs(mid.y-1.27+.516)<.003,'lower loop hangs free');
      } else {
        assert(Math.abs(mid.y-1.27+.088)<.003 && Math.abs(mid.z+21.8)>.37,'side has weight');
      }
      const p=g.attributes.position;
      const v=new Vector3(), centre=new Vector3(), tan=new Vector3();
      let min=Infinity, max=0;
      for(let j=0;j<p.count;j++){
        if(j%(r+1)===0){
          const u=j/(r+1)/n;
          path.getPointAt(u,centre);
          const t=path.getTangentAt(u);
          if(j>0) assert(tan.angleTo(t)<.3,'no sharp bend at the webbing');
          tan.copy(t);
        }
        const radial=v.fromBufferAttribute(p,j).distanceTo(centre);
        min=Math.min(min,radial);
        max=Math.max(max,radial);
        const dr=Math.hypot(p.getZ(j)+21.8,p.getY(j)-1.27)-.306;
        const depth=p.getX(j)-s*9.237;
        // Clear the weld and the folded tape even at the ends.
        assert(Math.hypot(dr/.063,depth/.056)>1.011);
      }
      assert(Math.abs(max-radius)<.00001 && Math.abs(min-radius+.00057)<.00001);
    }
    for(const a of ends) {
      near(Math.abs(a.z+21.8),.265);
      near(Math.abs(a.y-1.27),.265);
      assert.equal(ends.filter(b=>a.distanceTo(b)<.0001).length,2);
    }
    const shelf=parts('metal').find(g=>size(bounds(g)).x>.14);
    near(bounds(shelf).max.y,1.27+.306-.063);
  }
});

test('the line passes through eight open web loops with a mould seam underneath',()=>{
  const d=new DetailLayer();
  lifebuoys(d);
  const shells=d.batches.get('powder').map(b=>b.geometry);
  const loops=shells.filter(g=>g.type==='ExtrudeGeometry').map(g=>new Mesh(g));
  assert.equal(loops.length,8);
  for(const m of loops)m.material.side=DoubleSide;
  const hits=(p,v)=>new Raycaster(p,v,0,.014).intersectObjects(loops);
  for(const {geometry:g} of d.batches.get('rubber')){
    const {path,radialSegments:r,tubularSegments:n}=g.parameters;
    assert(n/path.getLength()>=5/.0275);
    const {color,normal}=g.attributes;
    // Three strands around the line. At each end the tangent passes
    // through the webbing, with the 10 mm line inside its crown.
    const row=Math.round(n/2)*(r+1);
    near(color.getX(row),color.getX(row+r/3));
    assert(color.getX(row)>color.getX(row+1)*1.15);
    assert(new Vector3().fromBufferAttribute(normal,row).distanceTo(
      new Vector3().fromBufferAttribute(normal,row+r))<1e-5);
    for(const u of [0,1]){
      const p=path.getPointAt(u),axis=path.getTangentAt(u);
      const radial=new Vector3(0,p.y-1.27,p.z+21.8).normalize();
      assert(hits(p,axis).length===0 && hits(p,axis.negate()).length===0);
      const surface=hits(p,radial);
      near(surface[0].distance,.0064);
      near(surface.at(-1).distance,.0079);
      for(const sign of [-1,1])assert(hits(p,new Vector3(sign,0,0))[0].distance>.0063);
    }
  }
  for(const g of shells.filter(g=>g.type==='TorusGeometry')){
    const p=new Vector3().fromBufferAttribute(g.attributes.position,0);
    near(Math.hypot(p.y-1.27,p.z+21.8),.36932);
  }
});

test('both underpass runs are supported at every clear beam and sealed against risers and stair walls', () => {
  const d=new DetailLayer();
  pierConduit(d);
  const parts=[...d.batches.values()].flat().map(({geometry:g})=>{
    const b=bounds(g);
    return {type:g.type, b, c:b.getCenter(new Vector3()), size:b.getSize(new Vector3())};
  });
  const near=(a,b)=>Math.abs(a-b)<.00001;
  assert(parts.every(p=>p.b.min.y>2.38 && p.b.max.y<2.57501));
  for (const s of [-1,1]) {
    const bank=parts.filter(o=>Math.sign(o.c.z+20)===s);
    const lines=bank.filter(o=>o.size.x>2);
    const rods=bank.filter(o=>o.size.y>.18);
    const struts=bank.filter(o=>o.size.z>.5);
    const bands=bank.filter(o=>o.type==='ExtrudeGeometry' && o.size.x<.02);
    assert.equal(lines.length,8);
    assert.equal(rods.length,16);
    assert.equal(struts.length,8);
    assert.equal(bands.length,32);
    const left=-2*s-.57, right=left+1.14;
    for (const o of bank) assert(o.b.max.x<left+.00001 || o.b.min.x>right-.00001);
    for (const beam of struts) {
      assert(near(beam.size.x,.041) && near(beam.size.y,.041));
      assert(near(beam.c.x/2.25,Math.round(beam.c.x/2.25)));
      const suspension=rods.filter(o=>near(o.c.x,beam.c.x));
      assert.equal(suspension.length,2);
      for (const rod of suspension) {
        assert(near(rod.b.max.y,2.575) && near(rod.size.z,.010));
        assert(rod.b.intersectsBox(beam.b));
      }
      const spans=lines.filter(o=>o.b.min.x<beam.c.x && beam.c.x<o.b.max.x).sort((a,b)=>a.size.y-b.size.y);
      assert.deepEqual(spans.map(o=>Math.round(o.size.y*1e5)),[2134,2667,4826,6033]);
      for (const tube of spans) {
        assert(near(beam.b.max.y,tube.b.min.y));
        assert(suspension.every(o=>!o.b.intersectsBox(tube.b)));
        const band=bands.find(o=>near(o.c.x,beam.c.x) && near(o.c.z,tube.c.z));
        assert(band && near(band.size.x,.018) && near(band.b.max.y-tube.b.max.y,.0016));
      }
    }
    for (const tube of lines) {
      const seal=bank.filter(o=>near(o.c.z,tube.c.z) && near(o.size.x,.003));
      assert(near(tube.b.min.x,-10) || near(tube.b.min.x,right));
      assert(near(tube.b.max.x,10) || near(tube.b.max.x,left));
      assert(seal.some(o=>near(o.b.min.x,tube.b.min.x)));
      assert(seal.some(o=>near(o.b.max.x,tube.b.max.x)));
      const splices=bank.filter(o=>near(o.c.z,tube.c.z) && (near(o.size.x,.072)||near(o.size.x,.048)) && tube.b.containsPoint(o.c));
      const ends=[tube.b.min.x,...splices.map(o=>o.c.x).sort((a,b)=>a-b),tube.b.max.x];
      for (let i=1;i<ends.length;i++) assert(ends[i]-ends[i-1]<=3.04801);
      for (const join of splices) assert(bands.every(o=>!o.b.intersectsBox(join.b)));
    }
  }
});

test('sealed luminaires attach to the beam, face the route and keep the light above the opal', () => {
  const boxes=[], lamps=[];
  underpassBatten((...a)=>boxes.push(a), (x,y,z,tint,power)=>{
    const lamp={x,y,z,tint,power,userData:{}};
    lamps.push(lamp);
    return lamp;
  }, -4.5);
  assert.equal(lamps.length,1);
  const [light]=lamps;
  assert.equal(light.userData.down,true);
  assert(light.power>0 && light.power<10);
  const [,x,y,z,w,h,l]=boxes.find(b=>b[0]==='lightCool');
  const near=(a,b)=>Math.abs(a-b)<1e-6;
  assert(light.x===x && light.z===z && light.y>y+h/2 && light.y<y+h/2+.005);
  assert(w<=.15 && l<1.5 && h<=.04 && y-h/2>=2.48);
  assert.equal(boxes.filter(b=>b[0]==='steel' && b[4]===.002).length,6);
  assert(near(Math.max(...boxes.map(b=>b[2]+b[5]*.5)),2.575));
  assert(boxes.every(b=>Math.abs(b[3]+20)+b[6]/2<=.75));
});
