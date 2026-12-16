// Caldera • twin flash-steam generators cut into a basalt mountainside.
import * as THREE from 'three';

const v = (x, y, z) => new THREE.Vector3(x, y, z);
const detail = { map: false, nav: false, collide: false, cast: false };
const high = { map: false, nav: false };
const P = Math.PI, SIDES = [-1, 1];

// Single atlas for the illuminated wayfinding panels, switchboards and hazard bands.
function labels(l) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  const entries = [
    ['A', 'COLD RUN', '#6ce6ff'], ['B', 'TURBINES', '#ffb84b'], ['C', 'BOILER', '#ff6133'],
    ['↑', 'GALLERY', '#ffd95a'], ['1', 'FLASH UNIT', '#ffc451'], ['2', 'FLASH UNIT', '#ffc451'],
    ['W', 'INTAKE', '#93e4ff'], ['E', 'OUTFLOW', '#ff9448'],
  ];
  entries.forEach(([id, caption, ink], i) => {
    const y = 128 * i;
    ctx.fillStyle = '#141f29'; ctx.fillRect(0, y, 512, 128);
    ctx.fillStyle = ink; ctx.fillRect(6, y + 6, 109, 116);
    ctx.fillRect(127, y + 102, 370, 5);
    ctx.fillStyle = '#15212a'; ctx.font = 'bold 94px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(id, 60, y + 98);
    ctx.fillStyle = '#f3f1df'; ctx.font = 'bold 64px sans-serif';
    ctx.fillText(caption, 310, y + 86, 355);
  });
  ctx.fillStyle = '#181e23'; ctx.fillRect(512, 0, 512, 1024);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = '#e69a18'; ctx.beginPath();
    const x = i * 64 + 512;
    ctx.moveTo(x, 64); ctx.lineTo(x + 26, 0); ctx.lineTo(x + 60, 0); ctx.lineTo(x + 34, 64);
    ctx.fill();
  }
  for (let i = 0; i < 12; i++) {
    const y = 84 + i * 34;
    for (let j = 0; j < 14; j++) {
      ctx.fillStyle = j < 2 ? ['#5cc5e3','#e97d43','#ece292'][(i + j) % 3] : '#475461';
      ctx.fillRect(536 + 33 * j, y, 22, 12);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map }); mat.name = 'calderaPanels';
  return (id, x, y, z, ry = 0, w = 3.2, h = w / 4) => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    const [u0, v0, dv] = id === 9 ? [512, 72, 420] : id === 8 ? [512, 0, 64] : [0, id * 128, 128];
    for (let j = 0; j < 4; j++) uv.setXY(j, (u0 + 2 + 508 * uv.getX(j)) / 1024,
      1 - (v0 + 2 + (dv - 4) * (1 - uv.getY(j))) / 1024);
    l.mesh(mat, g.rotateY(ry).translate(x, y, z), detail);
  };
}

export function build(l) {
  const box = l.box.bind(l), cyl = l.cyl.bind(l), beam = l.beam.bind(l), prop = l.prop.bind(l);
  const trim = (mat, x, y, z, w, h, d, rot = 0) => box(mat, x,y,z,w,h,d,{ ...detail, rot });
  const sign = labels(l);
  const paint = (name, color, base='metalPainted') => {
    const mat = l.mats.get(base).clone();
    delete mat.userData.unify;
    mat.name = name; mat.color.set(color); l.mats.surfaceOf.set(mat, 'metal');
    l.mats.applyUnify(mat, 'prop');
    return mat;
  };
  const gold = paint('ochre', 0xffae26), teal = paint('coolant', 0x18bbd0), red = paint('boiler', 0xf6471c);
  const led = color => new THREE.MeshStandardMaterial({ color: 0x040406, emissive: color, emissiveIntensity: 4 });
  const hot = led(0xff4b0c), ice = led(0x2cceff);
  hot.name = 'hot'; ice.name = 'ice';
  const dark = 'metalDark', steel = 'steel', wall = 'concreteWall';
  // Broken columnar basalt at the cut edge of the excavation.
  const basalt = paint('basalt', 0x74787c, 'concreteDirty');
  const formation = (x, z, y, width, depth, lean) => {
    const rock = new THREE.CylinderGeometry(width * 0.83, width, y, 6, 3).toNonIndexed();
    const a = rock.attributes.position;
    for(let i=0; i<a.count; i++) {
      const u=a.getX(i), h=a.getY(i)/y+0.5, t=a.getZ(i);
      const k=0.93 + 0.12*Math.cos(t+u*3+x+h*4);
      a.setXYZ(i, x+u*k+lean*h, h*(y+Math.sin(x+u*0.5+t)*1.7)-0.3, z+t*depth*k/width);
    }
    rock.computeVertexNormals();
    l.mesh(basalt,rock,{worldUV:3.2});
  };
  // Pipe flanges with a red cast wheel and a recessed gauge. Mounted on
  // service cabinets and concrete pillars, outside the walking surface.
  const valve = (x, y, z, facing) => {
    const point = (d, h=0, offset=0) => v(x + d*facing, y+h, z+offset);
    cyl(steel,point(0),point(0.24),0.085);
    cyl(dark,point(0.02),point(0.11),0.16,14);
    const wheel = new THREE.TorusGeometry(0.26,0.033,6,20);
    l.mesh(red,wheel.rotateY(P/2).translate(x+facing*0.24,y,z),detail);
    for(let i=0;i<3;i++) {
      const a = i*P/3;
      cyl(red,point(0.24),point(0.24,0.25*Math.sin(a),0.25*Math.cos(a)),0.027,6,detail);
    }
    cyl(gold,point(0.21),point(0.29),0.058,8,detail);
    cyl(steel,point(0.049,0.03),point(0.049,0.51),0.035,8,detail);
    cyl(dark,point(0,0.51),point(0.153,0.51),0.143,16,detail);
    cyl('paint',point(0.15,0.51),point(0.16,0.51),0.115,16,detail);
    beam(red,point(0.165,0.51),point(0.165,0.568,-0.061),0.018,0.02,detail);
  };
  const zone = (x, z, w, d, h, fill) => {
    const b = new THREE.Box3(v(x-w/2,-1,z-d/2), v(x+w/2,h,z+d/2));
    b.userData = { chunk: 'I0', fill };
    l.indoorVolumes.push(b);
  };
  l.indoorVolumes = [];
  l.doors = [];
  l.bounds = 43;
  zone(0, 20, 60, 12, 5.6, [0.14,0.072,0.042]);
  zone(0, 0, 60, 28, 12.5, [0.088,0.108,0.127]);
  box('concreteFloor', 0,-0.25,0,85,0.5,53,{ uv: 3.5, baseGround: true, map: false });
  for (const s of SIDES) {
    zone(s*36,0,12,52,7.2,[0.11,0.115,0.115]);
    box(wall,42.4*s,5,0,0.8,10,53);
    box(wall,0,5,26.4*s,84,10,0.8);
    box('concrete',36*s,7.25,0,12,0.5,52,high);
    box('concrete',s*17.5,12.25,0,25,0.5,28,high);
    box('concrete',0,12.25,s*11,10,0.5,6,high);
    // Gated flank links with an angled shoulder below the lintel.
    const z = s*14, tint = s < 0 ? teal : red;
    let from = -30;
    for (const x of [-23,-9,0,9,23]) {
      const half = x === 0 ? 1.7 : 2.15;
      box(wall,(from+x-half)/2,6,z,x-half-from,12,0.8,{uv:3.1});
      box(wall,x,8,z,2*half,8,0.8,high);
      l.doors.push({name:s < 0 ? 'Cold Run' : 'Boiler', x, z, nx:0,nz:s,y0:0,top:3.8,w:2*half});
      for (const a of SIDES) {
        trim(tint,x+a*(half+0.13),2,z,0.27,4.15,1.03);
        trim(dark,x+a*(half+0.13),0.42,z,0.35,0.84,1.08);
        trim(tint,x,4,z+a*0.47,2*half+0.56,0.2,0.16);
        trim(s < 0 ? ice : hot,x,3.95,z+a*0.57,1.15,0.07,0.08);
        sign(a === s ? 1 : s < 0 ? 0 : 2,x,4.68,z+a*0.415,a>0 ? 0:P,2.8);
      }
      from=x+half;
    }
    box(wall,(from+30)/2,6,z,30-from,12,0.8);
    for (const k of [-27,-16,-5,5,16,27]) {
      trim(tint,k,1.32,z,3,0.55,0.843);
      trim(dark,k,0.26,z,3.12,0.48,0.92);
      l.decalA('leak'+Math.abs(k)%4,v(k,3.1,z-s*0.43),v(0,0,-s),2,5.8);
    }
    // Four turns out of each team vestibule. A staggered double wall
    // separates the starting pads from long lines through the turbine hall.
    for (const [lo, hi] of [[-26,-21],[-17,-9],[-5,5],[9,17],[21,26]]) {
      const x = 35*s, zc = (lo+hi)/2;
      box(wall,x,3.5,zc,0.75,7,hi-lo);
      trim(dark,x,0.3,zc,0.84,0.6,hi-lo);
      trim(s<0 ? teal : red,x,1.58,zc,0.8,0.34,hi-lo);
      sign(s<0?6:7,x+0.42*s,3.05,zc,s*P/2);
    }
    for (const zz of [-19,-7,7,19]) {
      // Recessed threshold and lit reveals so routes can be read at spawn.
      trim('metalPainted',35*s,0.007,zz,1.48,0.012,3.98);
      for(const i of SIDES) {
        trim(dark,35*s,2.36,zz+i*2,0.97,4.72,0.21);
        trim(s<0?ice:hot,35.5*s,2.1,zz+i*2,0.045,3.17,0.057);
        trim(gold,35*s,0.24,zz+i*2,1,0.48,0.24);
        trim(steel,35*s,0.49,zz+i*2,1,0.052,0.24);
        trim('paint',34.87*s,0.024,zz+i*1.38,4.1,0.016,0.074);
      }
      trim(dark,35*s,4.71,zz,0.95,0.23,4.2);
      trim('lightCool',35*s,4.56,zz,0.4,0.063,1.73);
      l.interiorLight(35.84*s,3.78,zz,s<0?0xb1e4ff:0xffb168,89,11);
      l.decalA('oil1',v(34.1*s,0.013,zz),v(0,1,0),2.44,1.67);
      for(const offset of [-2.51,2.51]) {
        trim(steel,30.45*s,1.76,zz+offset,0.18,3.35,1.24);
        trim(dark,30.55*s,1.76,zz+offset,0.09,3.18,1.09);
        sign(9,30.61*s,2.21,zz+offset,s*P/2,0.93,1.13);
        for(let k=0;k<5;k++) trim(steel,30.61*s,0.46+k*0.1,zz+offset,0.09,0.058,0.84);
      }
      sign(8,30.47*s,0.61,zz,s*P/2,3.41,0.26);
      l.interiorLight(s*32,3.04,zz,0xffdbad,23,8);
      box(wall,s*30,6,zz,0.8,12,8.8);
      trim('corrugated',30*s,2.8,zz,0.9,5.6,7.7);
      for (const a of SIDES) trim(gold,30*s,2.9,zz+a*4,0.95,5.8,0.23);
      sign(zz < -13 ? 0 : zz > 13 ? 2 : 1,35.51*s,4.87,zz,s*P/2);
      trim(dark,35*s,4.87,zz,0.98,1.01,4.17);
      for (const j of SIDES) for (const k of SIDES) {
        // Twin sets of chevrons mark the two turns at the end of the vestibule.
        for (let i=0; i<2; i++) beam(s<0 ? ice : hot,
          v(30.52*s,1.77+0.38*k,zz+(0.47+i*0.5)*j),
          v(30.52*s,1.77,zz+(0.83+i*0.5)*j),0.085,0.11,detail);
      }
      l.fluoroLamp(37.6*s,zz,0,6.8);
      l.interiorLight(37.6*s,5.6,zz,0xd8efff,43,11);
    }
    for (const zz of [-24,-13,0,13,24]) {
      trim(dark,s*30,6.8,zz,0.9,0.4,zz===0?5.3:3.7);
      trim('lightCool',s*30,6.57,zz,0.2,0.12,1.5);
    }
    for (const zz of [-21,-9,9,21]) {
      trim(steel,s*41.9,3.5,zz,0.3,7,0.46);
      prop('utilityBox',41.9*s,zz+1.1,-s*P/2,{mount:true,y:2.3});
    }
    for (const y of [4.22,4.65,5.08]) cyl(y>5 ? gold:steel,v(41.62*s,y,-26),v(41.62*s,y,26),0.18);
    for (const zz of [-13,0,13]) box('concreteDirty',39.75*s,2,zz,4.5,4,0.4);
    // Tall shoulders define a smaller chamber at either end of the hall.
    for (const side of SIDES) {
      const zz=side*4.2;
      box(wall,16*s,6,zz,1.25,12,4.15);
      trim(dark,16*s,0.48,zz,1.46,0.96,4.36);
      trim(gold,16*s,3.5,zz,1.38,0.8,4.3);
      trim('light',16*s,3.47,zz-side*2.15,0.76,0.09,0.11);
      prop('utilityBox2',16.69*s,zz,s*P/2,{mount:true,y:1.45});
    }
    box(wall,16*s,9,0,1.25,6,4.25,high);
    for(const side of SIDES) sign(1,16*s+0.64*side,6.88,0,side*P/2,3.85);
    // Lateral approach baffle isolates the two turbine entrances.
    box('concreteDirty',24*s,1.85,0,2.7,3.7,5.3);
    trim(dark,24*s,3.78,0,2.84,0.2,5.45);
    trim(teal,24*s,1.34,0,2.84,0.34,5.4);
    for (const side of SIDES) {
      sign(1,24*s+side*1.36,2.5,0,side*P/2);
      sign(8,24*s+side*1.36,0.53,0,side*P/2,3.8,0.22);
    }
    prop('generator',20*s,5.55,0.18*s);
    prop('barrel2',20.45*s,7.22,0);
    prop('barrel1',19.58*s,7.2,0);
    prop('wetSign',22*s,2.63,0.3);
    prop('cardboard',24*s,-3.17,0.4);
    prop('barrel3',25*s,-3.48,0);
    l.interiorLight(s*21,5,-1,0xffd7a3,80,15);
    for (const zz of [-6,7]) {
      l.wire(v(s*16,7,zz),v(s*30,6,zz),1);
      trim(dark,23*s,7.1,zz,14,0.25,0.48);
      trim('lightCool',23*s,6.95,zz,2.22,0.08,0.29);
    }
  }
  // North gallery is a loop over the cold-run connections.
  box('metalPainted',0,3.39,-10,24,0.42,3.4);
  for (const s of SIDES) {
    l.stairs('metalDark',20*s,-10,-s*P/2,3.4,3.6,8);
    sign(3,s*17.8,3.4,-13.56,0,2.68);
    for (const z of [-8.3,-11.7]) {
      // The rails sit right at the edge of the walkable slab. Detour
      // already erodes that edge. Preserve the air between the two bars.
      for (const y of [0.46,1.02]) {
        beam(gold,v(s*20,y,z),v(s*12,y+3.6,z),0.075,0.075);
        const tilt = new THREE.Quaternion().setFromAxisAngle(v(0,0,1), -s*Math.atan2(3.6,8));
        l.game.physics.addStaticBox(v(16*s,1.8+y,z),v(Math.hypot(4,1.8),0.0375,0.0375),tilt,{surface:'metal'});
      }
      for (let i=0;i<=8;i+=2) trim(dark,s*(20-i),i*0.45+0.51,z,0.105,1.08,0.105);
      trim(gold,s*6,3.54,z,12,0.19,0.2);
      for (const y of [4.06,4.62]) box(gold,s*6,y,z,12,0.065,0.07,{ ...high, cast:false });
      for (let x=0.75;x<12;x+=1.5) trim(dark,x*s,4.11,z,0.084,1.04,0.084);
      trim('lightCool',6*s,3.15,z,2.4,0.06,0.2);
    }
    box('metalPainted',s*3,4.69,-10-0.67*s,2,2.18,1.72);
    trim(steel,s*3,5.84,-10-0.67*s,2.1,0.15,1.85);
    sign(9,s*4.01,4.68,-10-0.67*s,s*P/2,1.41,1.62);
    l.patrolPoints.push(v(8*s,3.6,-10),v(22*s,0,-10));
  }
  l.patrolPoints.push(v(0,3.6,-10));
  // Pair of independent steam drums. A narrow crossing between their
  // bases and a wider bypass beneath the bridge allow mid-round rotations.
  for (const s of SIDES) {
    const x=5*s, z=2*s;
    const ring=(r,y,h,m) => cyl(m,v(x,y,z),v(x,y+h,z),r,32,{uv:2.5});
    box('concreteDirty',x,0.42,z,5.3,0.84,5.3);
    ring(2.53,0.84,0.28,dark);
    ring(2.3,1.12,2.67,'metalPainted');
    ring(2.2,3.79,2.12,'corrugated');
    ring(2.45,5.91,0.37,steel);
    ring(1.9,6.28,0.65,'metalPainted');
    cyl(dark,v(x,6.93,z),v(x,7.9,z),1.78,32,{r2:0.96});
    ring(0.87,7.89,4.5,'rustPipe');
    for (const [y,r] of [[1.3,2.37],[2.4,2.36],[3.75,2.52],[4,2.3],[5.76,2.34],[6.62,2],[8.36,1.05],[10.6,1.05]]) ring(r,y,0.14,gold);
    ring(2.47,3.88,0.06,ice);
    ring(2.38,5.78,0.045,hot);
    for(let i=0;i<16;i++){
      const a=i*P/8, c=Math.cos(a), d=Math.sin(a);
      cyl(steel,v(x+2.4*c,1,z+2.4*d),v(x+2.4*c,3.74,z+2.4*d),0.087,8);
      trim(dark,x+2.21*c,4.91,z+2.21*d,0.2,1.72,0.11,-a);
      trim(gold,x+2.34*c,6.32,z+2.34*d,0.115,0.14,0.115);
    }
    const body = new THREE.CylinderGeometry(2.39,2.39,5.4,20).translate(x,3.54,z);
    l.game.physics.addTrimesh(new THREE.Mesh(body), {surface:'metal'});
    l.navGeos.push(body);
    for(const side of SIDES){
      trim(dark,x,2.91,z+side*2.5,3.2,0.93,0.13);
      sign(s<0?4:5,x,2.91,z+side*2.57,side>0?0:P,3.1);
      sign(8,x,0.48,z+side*2.66,4.9,0.22);
      trim(dark,x+side*2.51,2.02,z,0.18,1.8,1.4);
      sign(9,x+side*2.61,2.04,z,side*P/2,1.21,1.34);
    }
    l.blob(x,z,9,9,0,0.012,1);
    l.interiorLight(x,5.3,z-s*3.2,0x94ebff,76,12);
    for(const y of [7.8,8.66]){
      cyl('rustPipe',v(x,y,z),v(x,y,s*14),0.35,16);
      for(let i=4;i<14;i+=2) cyl(steel,v(x,y,s*i),v(x,y,s*(i+0.18)),0.45,16);
    }
    // Orange gantries frame the opening to the sky.
    for(const k of [5.9,14,26.5]){
      const xx=k*s;
      trim(steel,xx,11.4,0,0.48,0.25,28);
      trim(gold,xx,10.06,0,0.44,0.28,28);
      for(let j=-14;j<14;j+=2) beam(gold,v(xx,j%4?11.38:10.1,j),v(xx,j%4?10.1:11.38,j+2),0.16,0.16);
      for(const a of SIDES) {
        trim(steel,xx,5,a*13.51,0.48,10,0.25);
        beam(steel,v(xx,7.75,13.51*a),v(xx,10.06,10.6*a),0.29,0.31);
        trim('lightCool',xx,9.87,6*a,0.21,0.1,4);
      }
    }
    for (let k=-13;k<14;k+=2) trim(gold,k*2,0.009,6.84*s,1.8,0.012,0.092);
    for (const x of [-14,0,14]) l.decalA('oil0',v(x,0.002,s*4.4),v(0,1,0),3.8,2.55,s);
    // Southern conduit. Full-height alternating baffles and open riser
    // links to the hall divide the corridor into three short encounters.
    for (const X of [6.5,17.6]) {
      const z = X < 10 ? 20+s*2.23 : 20-s*2.23;
      box(wall,X*s,2.75,z,1.5,5.5,7.23);
      trim(red,X*s,2.03,z,1.65,1.07,7.29);
      trim(dark,X*s,0.3,z,1.75,0.6,7.32);
      for (const a of SIDES) {
        sign(8,X*s+a*0.835,1.69,z,a*P/2,5,0.19);
        if (X>10) sign(2,X*s+a*0.77,3.42,z,a*P/2,2.8);
        else {
          // Two extraction fans at the turn. Ducts feed their drums into
          // the overhead red steam lines, with guard cages over the rotors.
          const point = (depth, dy=0, dz=0) => v(X*s+a*depth, 3.14+dy, z+dz);
          cyl(dark,point(0.75),point(0.94),1.14,32);
          cyl(steel,point(0.72,1.08),point(0.72,2.36),0.34,14);
          for(let i=0;i<8;i++) {
            const r=i*P/4;
            beam('metalPainted',point(0.97),point(0.97,0.92*Math.sin(r),0.92*Math.cos(r)),0.18,0.17);
          }
          cyl(red,point(0.93),point(1.12),0.27,14);
          for(const radius of [0.57,0.96,1.09]) {
            const hoop = new THREE.TorusGeometry(radius,radius>1?0.065:0.026,6,30);
            l.mesh(radius>1?gold:steel,hoop.rotateY(P/2).translate(X*s+a*1.11,3.14,z),detail);
          }
          for(let i=-3;i<=3;i++) {
            const h = Math.sqrt(1.08**2-(i*0.27)**2);
            cyl(steel,point(1.13,-h,i*0.27),point(1.13,h,i*0.27),0.024,6,detail);
          }
          // The valve and fan stay legible when the point-light budget
          // is assigned to a neighbouring passage.
          trim(steel,X*s+a*1.08,3.89,z-1.92,0.74,0.16,1.62);
          trim('light',X*s+a*1.34,3.79,z-1.92,0.24,0.082,1.48);
          trim(hot,X*s+a*0.893,2.41,z-2.36,0.045,0.054,0.42);
          for (const edge of SIDES) {
            const edgeLamp = new THREE.TorusGeometry(0.999,0.016,5,14,1.12)
              .rotateZ(edge*P/2-0.56).rotateY(P/2).translate(X*s+a*1.091,3.14,z);
            l.mesh(hot,edgeLamp,detail);
          }
          l.interiorLight(X*s+a*2.35,3.43,z-1.31,0xffa752,42,7);
        }
      }
      trim(hot,X*s,2.12,z-Math.sign(z-20)*3.66,1.34,0.062,0.08);
      for (const side of SIDES) {
        trim(dark,X*s+side*0.78,1.96,z-2.36,0.2,3.89,0.56);
        valve(X*s+side*0.88,1.15,z-2.36,side);
        trim(steel,X*s+side*0.79,1.32,z+2.46,0.16,2.48,1.04);
        sign(9,X*s+side*0.88,1.51,z+2.46,side*P/2,0.9,1.28);
      }
    }
    for (const x of [3,12,23]) {
      l.interiorLight(x*s,4.32,20,0xff955d,48,12);
      trim(dark,x*s,5.12,20,0.4,0.38,11.6);
      trim('light',x*s,4.89,20,0.2,0.12,2.6);
      beam(steel,v(x*s,5,16.7),v(x*s,3.1,14.46),0.28,0.33);
      beam(steel,v(x*s,5,23.3),v(x*s,3.1,25.8),0.28,0.33);
      trim(dark,x*s,1.7,25.8,0.32,3.4,0.34);
      trim(red,x*s,0.015,20,0.15,0.02,11.4);
    }
    for(const z of [16.6,17.38,22.6,23.4]) {
      const mat=z<20?red:steel;
      cyl(mat,v(0,4.51,z),v(s*30,4.51,z),0.31,14);
      for(let i=1;i<30;i+=3) cyl(dark,v(s*i,4.51,z),v(s*(i+0.2),4.51,z),0.39,12);
    }
    for (const y of [0.64,1.35,2.06]) cyl(y>1?dark:red,v(0,y,25.65),v(s*30,y,25.65),0.26);
    for (const x of [2,12,24]) {
      box('metalPainted',s*x,1.12,24.46,1.8,2.24,1.23);
      sign(9,x*s,1.23,23.83,P,1.46,1.56);
      trim(hot,x*s,2.1,23.82,1.52,0.043,0.05);
    }
    for(const z of [18.25,21.75]) trim('paint',s*14.6,0.009,z,29.2,0.01,0.118);
    prop('generator',s*14,16.1,0);
    prop('barrel1',s*12.4,16.13,0);
    prop('propane',s*11.72,16.16,0);
    l.decalA('oil1',v(s*13.2,0.007,16.8),v(0,1,0),3,2.7);
    // Cold run. Full-height heat exchangers hide the entry to each bend.
    for (const [xx,z] of [[6,-19.2+2*s],[17,-21-2*s]]) {
      const x=xx*s;
      box('concreteDirty',x,0.42,z,3.05,0.84,3.54);
      box('corrugated',x,2.25,z,2.82,2.86,3.3);
      for(const a of SIDES){
        trim(teal,x,2.29,z+a*1.63,2.9,2.96,0.24);
        trim(dark,x+a*1.4,2.28,z,0.2,2.96,0.19);
        trim(ice,x+a*1.46,2.97,z,0.16,0.05,2.94);
        sign(8,x+a*1.54,0.5,z,a*P/2,3.33,0.22);
      }
      trim(steel,x,3.79,z,3.1,0.25,3.56);
      for(const side of SIDES) {
        sign(9,x,2.09,z+1.76*side,side>0?0:P,0.84,1.09);
        trim(steel,x,2.09,z+1.747*side,0.96,1.24,0.02);
        sign(0,x,3.18,z+1.76*side,side>0?0:P,2.2);
        valve(x+1.51*side,1.66,z,side);
      }
      prop('aircon',x,z,0,{mount:true,y:3.92});
      l.blob(x,z,5.5,6.15);
    }
    for (const z of [-16.1,-24]) trim(teal,s*14.9,0.022,z,29.8,0.014,0.135);
    cyl(teal,v(0,4.95,-25.48),v(s*30,4.95,-25.48),0.39,20);
    for(let i=1;i<30;i+=3) cyl(steel,v(i*s,4.95,-25.48),v((i+0.13)*s,4.95,-25.48),0.51,12);
    for (const i of [5,13,21,28]) {
      const x=i*s;
      trim(steel,x,3.22,-25.86,0.51,6.44,0.38);
      trim(dark,x,4.29,-25.26,0.37,0.23,1.51);
      beam(steel,v(x,3.27,-25.8),v(x,4.26,-24.76),0.16,0.17);
      trim(ice,x,4.14,-25.24,0.14,0.04,0.72);
      trim(teal,x,1,-25.7,0.54,0.29,0.15);
      sign(8,x,0.75,-25.642,0,0.49,0.089);
      sign(0,x,6.01,-25.652,0,2.3);
      l.blob(x,-25.88,3.7,3);
    }
    for(const j of [-0.09,0.09]) {
      l.wire(v(5*s+j,3.87,-25.77),v(13*s+j,3.87,-25.77),0.84+j);
      l.wire(v(13*s+j,3.87,-25.77),v(21*s+j,3.87,-25.77),0.66+j);
      l.wire(v(21*s+j,3.87,-25.77),v(28*s+j,3.87,-25.77),0.93+j);
    }
    prop('barrier',s*12,-20.4,P/2);
    prop('barrel2',s*12.85,-19.7,0);
    prop('barrel3',s*12.72,-20.47,0);
    prop('woodCrate',s*26,-17,0.15*s);
    prop('jerrycan',s*25.23,-16.77,0);
    for(let k=0;k<7;k++) {
      const x=s*(2+k*4.34);
      const y=12+6*Math.cos(x*0.83);
      formation(x,-28.25,y,2.86,1.95,Math.sin(k));
      formation(x-1.15,-28.83,y*1.09,1.24,2.49,Math.sin(x)*0.87);
      trim(steel,x,4.38,-25.48,0.4,0.34,0.91);
      l.decalA('leak'+k%4,v(x,3,-25.95),v(0,0,1),3.2,5.84);
    }
    // Deep recesses between pairs of starts shield adjacent FFA spawns.
    for (const z of [-19,-7,7,19]) {
      box('concreteDirty',39.75*s,2.6,z,4.5,5.2,0.82);
      trim(dark,39.75*s,0.33,z,4.61,0.67,0.93);
      trim(steel,37.47*s,2.62,z,0.17,5.24,0.93);
      trim(s<0?teal:red,39.75*s,1.43,z,4.52,0.27,0.86);
      trim(s<0?ice:hot,37.35*s,2.4,z,0.08,2.1,0.06);
      for (const i of SIDES) {
        sign(8,38.34*s,0.49,z+i*0.47,i>0?0:P,1.59,0.15);
        l.decalA('leak1',v(38.43*s,2.44,z+i*0.41),v(0,0,i),1.07,4.72);
        l.decalA('sign1',v(38.4*s,2.17,z+i*0.41),v(0,0,i),0.69,0.69);
        trim(steel,37.91*s,2.6,z+i*0.43,0.15,5.2,0.11);
      }
    }
    for (const z of [-13,0,13]) {
      valve(35.43*s,1.31,z+1.85,s);
      l.decalA('leak2',v(35.39*s,3.5,z+1.41),v(s,0,0),2.82,6.86);
      sign(9,35.41*s,2.02,z-1.96,s*P/2,0.64,0.73);
    }
    for(const z of [-20.55,-16,-10,-4,4,10,16,20.55]) {
      const pos = v(s*40.6,0,z);
      const yaw = Math.atan2(s*4,z-Math.sign(z)*(Math.abs(z)>13?19:7));
      l.spawns[s===-1?0:1].push({pos,yaw});
      // Each free-for-all pad has an independent sightline check, including the start jitter.
      const shared = s < 0 ? [-20.55,-16,-10,-4,16,20.55] : [-20.55,-16,-4,16,20.55];
      if (shared.includes(z)) l.spawns.ffa.push({pos:pos.clone(),yaw});
    }
    for(const [x,z] of [[37,7],[37,-7],[37,-19],[37,19],[32,0],[25,13],[23,-21],[23,20],[18,0],[11,6],[21,20],[4,19],[9,-12.8],[1,6],[7,-6]]) l.patrolPoints.push(v(s*x,0,z));
  }
  trim(dark,0,0.22,25.96,60,0.44,0.11);
  box('concreteDirty',0,5.75,20,60,0.5,12,high);
  for (let i=-11;i<=11;i++) {
    const x=i*4.3, h=14+12*Math.sin(i*0.47+1)**2;
    formation(x,-31,h,4.3,3.2,0.72*Math.sin(i));
  }
  // Five additional FFA sites face away from the protective slab into
  // the lane or cross-passage. The other eleven share the intake vestibules.
  for (const [x,z,angle] of [[-27.5,-2,4], [25.5,22,29], [31.5,8,-165],
    [-31.5,9,166], [27.5,-1,4]]) {
    l.spawns.ffa.push({pos:v(x,0,z),yaw:angle*P/180});
  }
  l.patrolPoints.push(v(0,0,0),v(0,0,-21),v(0,0,20));
}
