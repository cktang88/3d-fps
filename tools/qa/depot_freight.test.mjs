import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { drySide, drySideProfile, imprint, pressFinish, smoothRail } from '../../src/world/ContainerSkin.js';
import { dryHeight, leafFrame, locks } from '../../src/world/DepotContainer.js';
import { freightSerial } from '../../src/world/DepotStencils.js';
import { rackLabel } from '../../src/world/DepotDetail.js';
import { Level } from '../../src/world/Level.js';
import { doorStation, emergencyStop, lampSwitch } from '../../src/world/DepotControls.js';

const near = (a,b,tolerance=1e-6) => assert(Math.abs(a-b)<tolerance,a+' vs '+b);

test('Switches register with their legend and project only the exposed hardware', () => {
  const layer = {
    rods:[], bolt() {},
    rod(...args) { this.rods.push(args); },
    box(...args) { this.boxes.push(args); },
    boxes:[]
  };
  for (const [nx,nz] of [[-1,0],[1,0],[0,-1]]) {
    layer.rods.length = 0;
    doorStation(layer,(x,y,z,w,h,u,v,du,dv,yaw) => {
      near(Math.sin(yaw),nx); near(Math.cos(yaw),nz);
      near(h,.170);
    },2,-4,nx,nz);
    const caps = layer.rods.filter(([, ,r])=>r===.0105);
    assert.equal(caps.length,3);
    for (const [i,[, [x,y,z]]] of caps.entries()) {
      near((x-2)*nx+(z+4)*nz,.009);
      near((x-2)*nz-(z+4)*nx,-.039);
      // Minimum 40 mm mounting pitch. Allow a 2 mm legend margin.
      if(i>0) assert(caps[i-1][1][1]-y>=.04);
      near(808+2+(.5-(y-1.283)/.17)*153,862+i*41,2);
    }
  }
  layer.rods.length = 0;
  emergencyStop(layer,[0,0,0],0,1);
  near(Math.max(...layer.rods.map(([,,r])=>2*r)),.040);
  near(layer.rods.at(-1)[1][2],.0395);
  lampSwitch(layer,()=>{},0,0,0);
  assert.deepEqual(layer.boxes[0].slice(3,5),[.06,.06]);
});

test('Each freight ID has a unique six-digit serial and a check digit valid for ILNU', () => {
  const seen = new Set();
  for(let i=0;i<128;i++) {
    const id = freightSerial(i);
    assert.match(id,/^\d{7}$/);
    assert(!seen.has(id));
    seen.add(id);
    const fields = [19,23,25,32,...id.slice(0,6).split('').map(Number)];
    const sum = fields.reduceRight((n,value)=>n*2+value,0);
    assert.equal(+id[6],(sum%11)%10);
  }
});

test('Four lock rods fit the end frame and each leaf pivots around fixed hinge pins', () => {
  for (const side of [-1,1]) {
    for (const h of [.2,.89,1.42,2.09]) {
      const pin = new Vector3(-.596*side,h,.042);
      const closed = pin.clone().applyMatrix4(leafFrame(side,false));
      const open = pin.clone().applyMatrix4(leafFrame(side,true));
      near(closed.z,1.18*side);
      near(open.distanceTo(closed),0);
    }
  }
  for (const open of [false,true]) {
    let rods=0;
    locks({add(g){
      g.computeBoundingBox();
      const {min,max}=g.boundingBox;
      assert(min.y>0 && max.y<dryHeight);
      if (max.y-min.y>2 && g.type==='CylinderGeometry') {
        rods++;
        near(max.z-min.z,.032);
        near(max.x-min.x,.032);
      }
      g.dispose();
    }},{world:new Matrix4(),open});
    assert.equal(rods,4);
  }
});

test('The steel lining sits 2 mm inside, the winding faces its viewer, and ink rides every fold', () => {
  const a=new Vector3(), b=new Vector3(), c=new Vector3(), normal=new Vector3();
  for (const side of [-1,1]) for (const inside of [true,false]) {
    const g=drySide(side,inside,2);
    const {position:p,normal:n,uv}=g.attributes;
    for (const [i,[x,z]] of drySideProfile.entries()) {
      near(p.getX(i*2),x);
      near(p.getZ(i*2),side*(z-(inside ? .002 : 0)));
      near(normal.fromBufferAttribute(n,2*i).length(),1);
    }
    near(uv.getX(p.count-1)-uv.getX(0),20/8);
    for(let i=0;i<g.index.count;i+=3) {
      const j=g.index.getX(i);
      a.fromBufferAttribute(p,j);
      b.fromBufferAttribute(p,g.index.getX(i+1));
      c.fromBufferAttribute(p,g.index.getX(i+2));
      assert(b.sub(a).cross(c.sub(a)).normalize().dot(normal.fromBufferAttribute(n,j))>.9);
    }
    g.dispose();
  }
  const print=imprint(1.27,.113,drySideProfile);
  const {position:p,uv}=print.attributes;
  assert(p.count>100);
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i);
    const j=drySideProfile.findIndex(([u])=>x<=u);
    const [l,z]=drySideProfile[j-1], [r,t]=drySideProfile[j];
    near(p.getZ(i),z+(t-z)*(x-l)/(r-l));
    near(uv.getX(i),x/1.27+.5);
  }
  print.dispose();
});

test('Timber and all nine blocks turn together and support the next pallet or load', () => {
  for (const wide of [false,true]) {
    const parts=[], width=wide ? 1.2 : .8, yaw=.48;
    const level={box(mat,x,y,z,w,h,d,opt) {
      near(opt.rot,yaw);
      assert.equal(opt.collide,false);
      const u=(x-1)*Math.cos(yaw)-(z-2)*Math.sin(yaw);
      const v=(z-2)*Math.cos(yaw)+(x-1)*Math.sin(yaw);
      assert(Math.abs(u)+w/2<.60001 && Math.abs(v)+d/2<width/2+.00001);
      parts.push({u,v,w,d,top:y+h/2,foot:y-h/2,mat});
    }};
    const height=Level.prototype.pallets.call(level,1,2,.5,3,{y:.55,collide:false,wide,skew:-.02});
    near(height,.432);
    assert.equal(parts.length,3*(wide?22:20));
    assert.equal(parts.filter(p=>p.mat==='woodDark').length,27);
    near(Math.max(...parts.map(p=>p.top)),.55+height);
    for (const a of parts) {
      if (a.foot<.55001) { near(a.foot,.55); continue; }
      assert(parts.some(b=>Math.abs(b.top-a.foot)<1e-6 &&
        Math.abs(a.u-b.u)<(a.w+b.w)/2 && Math.abs(a.v-b.v)<(a.d+b.d)/2));
    }
  }
});

test('narrow beams stay on a flat strip and sample the long axis at a constant scale',()=>{
  for(const [w,h,d] of [[5.71,.062,.068],[.172,2.354,.047],[.151,.148,2.116]]) {
    for(let seed=0;seed<10;seed++) {
      const g=smoothRail(w,h,d,seed);
      const {normal:n,uv}=g.attributes;
      for(let i=0;i<24;i+=4) {
        const extent=f=>{
          const corners=[0,1,2,3].map(j=>f(i+j));
          return Math.max(...corners)-Math.min(...corners);
        };
        const width=extent(j=>uv.getX(j)), length=extent(j=>uv.getY(j));
        assert(width>0 && width<.0161);
        near(length*2.44,Math.max(n.getX(i)?d:w,n.getY(i)?d:h));
      }
      g.dispose();
    }
  }
});

test('door scan follows five horizontal folds and opposite linings can age separately',()=>{
  const g=pressFinish(imprint(2.292,1.108,[[-1,0],[-.44,.031],[0,.031],[.44,.031],[1,0]]),.44,3,.61);
  const {uv,position}=g.attributes;
  for(let i=0;i<uv.count;i++){
    near(uv.getX(i)*8,3.375+position.getX(i)/.44);
    near((uv.getY(i)-.61)*2.44,position.getY(i));
  }
  g.dispose();
  const a=drySide(1,false,1,.152,2.523,.13), b=drySide(1,false,1,.152,2.523,.39);
  for(let i=0;i<a.attributes.uv.count;i++){
    near(a.attributes.uv.getX(i),b.attributes.uv.getX(i));
    near(a.attributes.uv.getY(i)+.26,b.attributes.uv.getY(i));
  }
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  a.dispose();
  b.dispose();
});

test('the twelve pick positions have unique labels beside the gauge and outside the enamel plates',()=>{
  const codes=new Set(), cells=[];
  for(let row=0;row<6;row++) for(const side of [-1,1]) {
    const {code,u,v}=rackLabel(row,side);
    assert.equal(code, (row<3?'A':'B')+(1+row%3)+(side<0?'1':'2'));
    assert(u>=292 && u+100<=510 && v>=324 && v+46<=636);
    assert(cells.every(([a,b])=>Math.abs(a-u)>=104 || Math.abs(b-v)>=50));
    cells.push([u,v]);
    codes.add(code);
  }
  assert.equal(codes.size,12);
});
