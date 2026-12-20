import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { airDrop } from '../../src/world/DepotControls.js';
import { printGeometry } from '../../src/world/DepotDetail.js';
import { combineDetail, DetailLayer } from '../../src/world/DetailLayer.js';
import { inputDevices, keys, mouseShell, pitch } from '../../src/world/DepotInput.js';
import { terminalCell, terminals } from '../../src/world/DepotTerminal.js';
import { Materials } from '../../src/world/Materials.js';
import { dressOffice, officeDesks, officeFiles } from '../../src/world/DepotOffice.js';
import { crossover, displayMaterial, fileIndex, forms, labelRect, paperwork, switchId, yardLines } from '../../src/world/DepotStationery.js';
import { canvasDocument } from './depot_fixture.mjs';

// Exercise the shipping drawings and geometry. Keep the poses in metres
// and the texture rectangles in atlas pixels so a change of scale is seen.
const boxes = [], labels = [], surfaces = [];
globalThis.document = canvasDocument();
const ctx = canvasDocument().createElement('canvas').getContext('2d');
const noop = () => {};
ctx.fillText = (value,x,y) => labels.push({value,x,y,ink:ctx.fillStyle});
dressOffice({
  box(x,y,z,w,h,d) { boxes.push({x,y,z,w,h,d}); },
  bolt:noop, rod:noop, pipe:noop, add:noop,
}, noop, (x,y,z,w,h,u,v,du,dv,yaw,pitch,print) =>
  surfaces.push({x,y,z,w,h,u,v,du,dv,yaw,pitch,print}), ctx);

test('The held transfer reads consistently from the register, control panel and desk copies', () => {
  const held = switchId(yardLines.indexOf('TRANSFER'),1);
  assert.equal(held,203);
  assert(crossover(2,1));
  const ids = new Set();
  for (const [row,name] of yardLines.entries()) {
    assert(labels.some(l => l.value === name));
    for (let col=0; col<3; col++) {
      const id = String(switchId(row,col));
      assert(!ids.has(id));
      ids.add(id);
      assert(labels.some(l => l.value === id && l.y === 43+row*28));
      if (row === yardLines.length-1) assert(!crossover(row,col));
    }
  }
  const lot = labels.find(l => l.value === '024');
  const row = labels.filter(l => l.y === lot.y && l.x >= 12).map(l => l.value);
  for (const word of ['Transfer',String(held),'HOLD','Inspection']) assert(row.includes(word));
  for (const word of ['203   INSPECTION   /   HOLD 024','Lot    NY-024','NY-024    203         —       HOLD',
    'NY-165    304      06 / 08    PACK','6 of 8 packed','NEXT    NY-165-07   /   PRINT LABEL']) {
    assert(labels.some(l => l.value === word),word);
  }
  assert.equal(labels.filter(l => l.value==='CLEARED').length,1);
  assert.equal(paperwork[6][1],'DRIVER COPY');
  assert(!paperwork[6].flat().includes('CLEARED'));
});

test('Every file front has its own readable range, from the operator’s left to right and top down', () => {
  const {cards,drawers,binders}=fileIndex(officeFiles);
  const seen = new Set();
  for (const [i,[,,,columns,side,rows=4]] of officeFiles.entries()) {
    let from = 1;
    for (let j=0; j<columns; j++) for (let row=rows-1; row>=0; row--) {
      const id = drawers[i](side>0 ? j : columns-j-1,row);
      const {name,range} = cards[id];
      assert(name && !seen.has(name+range));
      seen.add(name+range);
      const [lo,hi] = range.split('–').map(Number);
      assert.equal(lo,from);
      from=hi+1;
    }
  }
  assert.equal(seen.size,76);
  assert.equal(cards.length,seen.size+Object.values(binders).flat().length);
  for (const [id] of cards.entries()) {
    const [u,v,du,dv] = labelRect(id);
    assert(u>=0 && u+du<=1024 && v>=1690 && v+dv<1833);
    const uses = surfaces.filter(s=>s.u===u && s.v===v && s.du===du && s.dv===dv);
    assert.equal(uses.length,1,'drawer or binder '+id);
  }
});

test('All 87 raised keys fit the switch plate and face each operator', () => {
  const nearGap = (base,face) => {
    // 2.5 mm from each skirt edge to the printing area.
    assert(Math.abs(base-face-.005)<.00001);
  };
  assert.equal(keys.length,87);
  assert.equal(pitch,.01905);
  assert.equal(keys.find(k=>k.legend==='').width,6.25);
  for (const desk of officeDesks.filter(d=>terminals.includes(d.job))) {
    const {axis,side,top,z} = desk;
    const caps=[], glyphs=[];
    inputDevices({
      add(g,col) {
        if (col===0x242727) {
          g.computeBoundingBox();
          caps.push(g.boundingBox);
        }
        g.dispose();
      },
      pipe:noop
    },desk,noop,(...args)=>glyphs.push(args));
    assert.equal(caps.length,keys.length);
    assert.equal(glyphs.length,caps.length);
    for (const [i,cap] of caps.entries()) {
      const [x,y,d,w,h,u,v,du,dv,yaw,pitchAngle] = glyphs[i];
      const {min,max} = cap;
      assert(Math.abs(min.y-(top+.014))<.00001);
      assert(y>max.y && y<max.y+.0004);
      assert(Math.abs(x-axis)+w/2+.001<.367/2);
      assert(Math.abs(d-z-side*.18)+h/2+.001<.134/2);
      assert(Math.abs(x-(min.x+max.x)/2)<.00001);
      assert(Math.abs(d-(min.z+max.z)/2)<.00001);
      nearGap(max.x-min.x,w);
      nearGap(max.z-min.z,h);
      assert(u>=0 && u+du<=814 && v>1020 && v+dv<1340);
      assert(du>=36 && dv>=36);
      assert.equal(Math.cos(yaw),side);
      assert.equal(pitchAngle,-Math.PI/2);
      assert.deepEqual([u,v,du,dv],keys[i].uv);
      for (let j=0;j<i;j++) assert(!cap.intersectsBox(caps[j]),i+' over '+j);
      const next = keys[i+1];
      if (keys[i].legend==='G') {
        assert.equal(next.legend,'H');
        assert(Math.abs((glyphs[i+1][0]-x)*side-pitch)<1e-8);
      }
    }
  }
});

test('the mouse housing closes at the heel and recesses the wheel between the switches', () => {
  const g=mouseShell();
  g.computeBoundingBox();
  const dims=g.boundingBox.getSize(new Vector3());
  assert(dims.distanceTo(new Vector3(.062,.038,.113))<1e-6);
  const {position:p}=g.attributes, edges=new Set(), a=new Vector3(), b=new Vector3(), c=new Vector3();
  let triangles=0;
  for(let i=0;i<g.index.count;i+=3) {
    const [j,k,l]=[0,1,2].map(n=>g.index.getX(i+n));
    a.fromBufferAttribute(p,j);
    b.fromBufferAttribute(p,k).sub(a);
    c.fromBufferAttribute(p,l).sub(a);
    assert(b.cross(c).length()>1e-11,'zero-area triangle');
    for(const [from,to] of [[j,k],[k,l],[l,j]]) {
      const key=from*p.count+to;
      assert(!edges.has(key),'non-manifold edge');
      edges.add(key);
    }
    triangles++;
  }
  for(const e of edges)
    assert(edges.has((e%p.count)*p.count+Math.floor(e/p.count)),'open shell');
  assert.equal(p.count-edges.size/2+triangles,2);
  const profile=[];
  for(let i=0;i<p.count;i++) if(Math.abs(p.getZ(i)+.032)<1e-6) profile.push([p.getX(i),p.getY(i)]);
  const high=Math.max(...profile.map(([,h])=>h));
  const pocket=Math.max(...profile.filter(([x])=>Math.abs(x)<.004).map(([,h])=>h));
  assert(Number.isFinite(pocket)&&high-pocket>.006);
});

test('Only the four staffed jobs with a terminal have a monitor, clipboard and screen prints stay in bounds', () => {
  const expect = new Set(['dispatch','reception','shipping','control']);
  const lcd = surfaces.filter(s => !s.print && s.w===.531);
  assert.equal(lcd.length,expect.size);
  for (const s of lcd) {
    const desk = officeDesks.find(d=>Math.abs(s.x-d.axis)<.001 && Math.abs(s.z-d.z)<.21 && Math.abs(s.y-d.top)<.5);
    assert(desk && expect.delete(desk.job));
    assert.equal(s.yaw,desk.side>0 ? 0 : Math.PI);
    assert.equal(s.pitch,0);
    assert.deepEqual([s.u,s.v,s.du,s.dv],terminalCell(terminals.indexOf(desk.job)));
    assert(s.u>1024 && s.du>=900 && Math.abs(s.du/s.dv - s.w/s.h)<.01);
  }
  assert.equal(forms.length,paperwork.length);
  for (const [x,y] of forms) {
    const sheets = surfaces.filter(s=>s.u===x && s.v===y);
    assert(sheets.length>0,'unused form '+[x,y]);
    for (const s of sheets) {
      assert(s.print && s.du===154 && s.dv===212);
      assert(Math.abs(s.w/s.h - 210/297) < .015);
    }
  }
  for (const s of surfaces) assert(s.u>=0 && s.u+s.du<=2048 && s.v>=0 && s.v+s.dv<=2048);
  for (const m of ['Switch 203 blocked','NY-165-06 printed','Waiting for a booking number','203 held by control'])
    assert(labels.some(l => l.value === m),m);
});

test('Only display emission follows the viewing angle, while the anti-glare surface reflects room light', () => {
  const map = new Texture(), lcd=displayMaterial(map,Object.create(Materials.prototype));
  assert.equal(lcd.emissiveMap,map);
  assert.equal(lcd.map,null);
  assert(lcd.roughness>0 && lcd.roughness<.5 && lcd.metalness===0);
  const shader = {...ShaderLib.standard,uniforms:{}};
  lcd.onBeforeCompile(shader,{});
  assert.equal(shader.fragmentShader.match(/#include <emissivemap_fragment>/g)?.length,1);
  assert.match(shader.fragmentShader, /#include <emissivemap_fragment>\s*float lcdEdge/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= 1\. - lcdEdge/);
  assert.match(shader.fragmentShader, /totalDiffuse \+ totalSpecular \+ totalEmissiveRadiance/);
  lcd.dispose(); map.dispose();
});

test('Seated desks have a supported top and knee room under the actual operator position', () => {
  for (const desk of officeDesks.filter(d=>!d.standing)) {
    const {base,top,x,z,job,axis,side}=desk;
    const slab = boxes.find(b=>b.x===x && b.z===z && b.w===1.6 && Math.abs(b.y-top)<.04);
    assert(slab,job);
    const legs = boxes.filter(b=>b.y>base && b.y<top && b.y-b.h/2 < base+.001 &&
      Math.abs(b.x-x)<.8 && Math.abs(b.z-z)<.4);
    assert(legs.some(b=>b.w>.4 && b.d>.5) && legs.some(b=>b.h>.7),job);
    // Half a metre wide, 0.61 m high and 0.41 m deep into the desk.
    // Ignore the parked chair by only testing the space below the slab
    // where the worker's knees go, above the seat and below the apron.
    const blocked = boxes.filter(b=>b.y+b.h/2>base+.48 && b.y-b.h/2<base+.61 &&
      Math.abs(b.x-axis)<.25+b.w/2 && (b.z-z)*side+b.d/2>-.01 && (b.z-z)*side-b.d/2<.4);
    assert.deepEqual(blocked,[],job);
  }
});

// Use the actual west-facing installation, including its mounting pads.
function airStation() {
  const layer=new DetailLayer();
  const place=(u,y,out)=>[-39.765-out,y,-32.245+u];
  const panel=(u,y,out,w,h,d,c)=>layer.box(...place(u,y,out),d,h,w,c);
  const sheet={width:2048,height:2048};
  let dial,face;
  airDrop(layer,(x,y,z,w,h,u,v,du,dv,yaw,pitch,print,round)=>{
    assert.ok(print && round);
    assert.deepEqual([w,h,u,v,du,dv],[.047,.047,32,352,256,256]);
    dial=printGeometry(sheet,w,h,u,v,du,dv,round);
    face=dial.clone().rotateX(pitch).rotateY(yaw).translate(x,y,z);
  },place,panel);
  const parts=[...layer.batches.values()].flat().map(p=>p.geometry);
  return {dial,face,sheet,parts,stainless:layer.batches.get('stainless')};
}

test('all regulator triangles sample only the scale, including the closing seam', () => {
  const {sheet,dial}=airStation();
  const {uv,position:p}=dial.attributes;
  assert.equal(uv.count,p.count);
  assert.equal(uv.count,38);
  for (let j=0;j<uv.count;j++) {
    const x=uv.getX(j)*sheet.width-160;
    const y=(1-uv.getY(j))*sheet.height-480;
    assert.ok(Math.abs(x-126*p.getX(j)/.0235)<.001);
    assert.ok(Math.abs(y+126*p.getY(j)/.0235)<.001);
    assert.ok(Math.hypot(x,y)<=126.001);
  }
});

test('the 6.3 bar needle and spindle sit between the printed scale and the rolled rim', () => {
  const {face,parts}=airStation();
  const meshes=[face,...parts].map(g=>new Mesh(g));
  const ray=new Raycaster();
  function probe(right,up) {
    ray.set(new Vector3(-40.63,1.747+up/1000,-31.175+right/1000),new Vector3(1,0,0));
    const hit=ray.intersectObjects(meshes,false)[0];
    return {surface:hit.object.geometry,depth:1000*(-hit.point.x-39.765)};
  }
  const paper=probe(14,0);
  assert.equal(paper.surface,face);
  const read=(bar,r)=>{
    const angle=(135+bar*27)*Math.PI/180;
    return probe(r*Math.cos(angle),-r*Math.sin(angle));
  };
  const hand=read(6.3,16);
  assert.ok(hand.depth>paper.depth+1);
  for(const pressure of [6.1,6.5]) assert.equal(read(pressure,16).surface,face);
  const pivot=probe(0,0);
  assert.ok(pivot.depth>hand.depth);
  for(const s of [-1,1]) {
    const rim=probe(s*25.5,0);
    assert.ok(rim.depth>pivot.depth && Math.abs(rim.depth-paper.depth-4.25)<.1);
    assert.ok(probe(s*28,0).depth<paper.depth-20);
  }
});

test('the rolled gauge lip keeps its circumferential grain through batching', () => {
  const {stainless}=airStation();
  const rim=stainless.find(({geometry:g})=>g.type==='LatheGeometry' && g.userData.detailUV);
  assert.ok(rim);
  const g=rim.geometry, {uv,position}=g.attributes;
  const {segments,points}=g.parameters;
  // Bound the deviation from a circle in the closest 1080p inspection.
  assert.ok(466.9/2*(1-Math.cos(Math.PI/segments))<.3);
  const point=i=>new Vector3().fromBufferAttribute(position,i);
  for(let i=0;i<position.count;i++) {
    const row=i%points.length;
    assert.equal(uv.getY(i),uv.getY(row));
    assert.equal(uv.getX(i),6*Math.floor(i/points.length)/segments);
    if(row) {
      const length=point(i).distanceTo(point(i-1));
      assert.ok(Math.abs(length-.028*(uv.getY(i)-uv.getY(i-1)))<.000006);
    }
  }
  const batch=combineDetail([rim],'stainless');
  for(let i=0;i<g.index.count;i++) {
    const a=g.index.getX(i), b=batch.index.getX(i);
    assert.equal(batch.attributes.uv.getX(b),uv.getX(a));
    assert.equal(batch.attributes.uv.getY(b),uv.getY(a));
  }
});

test('the regulator grip has twelve flutes and the cast guard exposes the filter and bowl', () => {
  const meshes=airStation().parts.map(g=>new Mesh(g));
  const ray=new Raycaster();
  // Measure the visible radius from just outside the body in millimetres.
  function radius(degrees,y) {
    const a=degrees*Math.PI/180, inward=new Vector3(Math.cos(a),0,-Math.sin(a));
    const axis=new Vector3(-39.887,1.747+y/1000,-31.175);
    ray.set(axis.addScaledVector(inward,-.055),inward);
    return 55-1000*ray.intersectObjects(meshes,false)[0].distance;
  }
  for(let a=0;a<360;a+=30) {
    assert.ok(Math.abs(radius(a,76)-19.95)<.05);
    assert.ok(Math.abs(radius(a+15,76)-19)<.05);
    assert.ok(radius(a,91.5)<18.4);
  }
  for(const side of [-1,1]) {
    assert.ok(radius(side*22,-50)<21.1);
    assert.ok(radius(side*23,-50)>29.8);
  }
  assert.ok(radius(0,-67)>29.8);
  for(let a=45;a<360;a+=90) {
    for(const y of [-43,-82,-113]) {
      for(const side of [-1,1]) {
        const inside=radius(a+side*10,y);
        assert.ok(inside>19.5 && inside<21.1);
        assert.ok(radius(a+side*12,y)>29.8);
      }
    }
    for(const y of [-41,-115]) assert.ok(radius(a,y)>29.8);
  }
});

test('air hose enters both fittings, clears the rub rail and keeps the bends open', () => {
  const {parts}=airStation();
  const tubes=parts.filter(g=>g.type==='TubeGeometry');
  assert.equal(tubes.length,3);
  for(const {parameters:{path,radius}} of tubes) {
    const points=path.getSpacedPoints(600);
    for(let i=1;i<points.length-1;i++) {
      const a=points[i-1].clone().sub(points[i]), b=points[i+1].clone().sub(points[i]);
      // Circumradius of three neighbouring samples on the centreline.
      assert.ok(a.length()*b.length()*a.distanceTo(b)>2*radius*a.cross(b).length());
    }
  }
  const hose=tubes.find(g=>g.parameters.radius===.005);
  const {position}=hose.attributes;
  let crossing=0;
  for(let i=0;i<position.count;i++) {
    if(position.getY(i)<1.0845 || position.getY(i)>1.1965) continue;
    assert.ok(-position.getX(i)-39.765>.138+.02);
    crossing++;
  }
  assert.ok(crossing>0);
  const {path}=hose.parameters;
  const inlet=new Vector3(-39.887,1.747,-31.1175);
  const end=new Vector3(-39.887,1.432,-30.785);
  assert.ok(path.getPoint(0).add(new Vector3(0,0,.021)).distanceTo(inlet)<.0001);
  assert.ok(path.getPoint(1).sub(new Vector3(0,.021,0)).distanceTo(end)<.0001);
  assert.ok(path.getTangent(0).z>.999 && path.getTangent(1).y>.999);
});

test('the air branch reaches both fittings and the filter drain stays accessible', () => {
  const {parts}=airStation();
  const meshes=parts.map(g=>new Mesh(g));
  const ray=new Raycaster();
  function reaches(x,y) {
    ray.set(new Vector3(-40.63,1.747+y/1000,-31.175+x/1000),new Vector3(1,0,0));
    const hit=ray.intersectObjects(meshes,false)[0];
    return hit && -hit.point.x-39.765>.122;
  }
  // Check the full silhouette from the wall inlet to the push fitting
  // and across the second collet to the mouth of the parked socket.
  for(let y=0;y<=983;y+=3) assert.ok(reaches(-134,y));
  for(let x=-134;x<58;x++) assert.ok(reaches(x,.15));
  for(let y=-325;y<=-250;y++) assert.ok(reaches(390,y));
  // The 239 mm unit leaves a clear drop of 403 mm above the steel rail.
  assert.ok(reaches(0,91) && !reaches(0,93));
  assert.ok(reaches(0,-146) && !reaches(0,-148));
  for(let y=-150;y>-550;y-=5) assert.ok(!reaches(0,y));
});
