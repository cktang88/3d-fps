// A separate visual layer over the cylinders used for collision and the
// visibility bake. All low fittings sit on the existing 5.3 m square plinth.
import * as THREE from 'three';
import { DetailLayer } from '../DetailLayer.js';

const pi = Math.PI;
const iron = 0x394551, zinc = 0xc7cacc, joint = 0x161d25, ivory = 0xe6debd;
const brass = 0xb17843, caution = 0xf2ad30, oxide = 0xd73b22;
const sides = [-1, 1];

export function dressGenerators(level) {
  const d = new DetailLayer(level);
  for (const side of sides) {
    const x = side * 5, z = side * 2;
    const enamel = side < 0 ? 0x509b9b : 0x5088a9;
    const stripe = side < 0 ? 0x8de8e1 : 0xaccded;
    // Local coordinates are tangential distance, height above floor and
    // distance from the centre shaft. Positive depth faces away from it.
    function station(a) {
      const s = Math.sin(a), c = Math.cos(a);
      const point = (u, y, r) => [x + c * u + s * r, y, z - s * u + c * r];
      const box = (u, y, r, w, h, depth, color, radius = 0, kind = 'paint') =>
        d.box(...point(u, y, r), w, h, depth, color, kind, radius, a);
      const disk = (u, y, r, depth, radius, color, kind = 'metal', steps = 16) =>
        d.rod(point(u, y, r), point(u, y, r + depth), radius, color, kind, steps);
      const hoop = (u, y, r, radius, wire, color, kind = 'metal') => {
        const g = new THREE.TorusGeometry(radius, wire, 5, 24);
        d.add(g.rotateY(a).translate(...point(u, y, r)), color, kind);
      };
      const bolt = (u, y, r, radius = 0.028) => d.bolt(...point(u, y, r), radius, zinc, s, 0, c);
      const pipe = (points, radius, color, kind = 'metal') =>
        d.pipe(points.map(p => point(...p)), radius, color, kind, 7, points.length * 2);
      return { point, box, disk, hoop, bolt, pipe };
    }

    // Split steel cooling jacket with rolled bands and pinned radial ribs.
    // Rings are open sleeves so the underlying gaskets stay visible.
    const sleeve = (r, y, h, color, kind = 'metal') => {
      const g = new THREE.CylinderGeometry(r, r, h, 48, 1, true);
      d.add(g.translate(x, y, z), color, kind);
    };
    sleeve(2.317, 2.43, 2.58, enamel, 'paint');
    sleeve(2.217, 4.89, 1.63, iron);
    // A continuous diffuser sits flush with the gold shoulder. Its old
    // recessed lip showed through at isolated pixels when viewed from below.
    sleeve(2.535,3.911,0.079,0x86e6f0,'light');
    d.add(new THREE.RingGeometry(2.226,2.535,48)
      .rotateX(-pi/2).translate(x,3.95,z),iron,'metal');
    for (let i = 0; i < 11; i++) {
      const y = 4.13 + i * 0.149;
      const g = new THREE.CylinderGeometry(2.235, 2.337, 0.102, 48, 1, true);
      d.add(g.translate(x, y, z), i % 4 ? enamel : stripe, 'paint');
    }
    for (const y of [1.16, 3.63, 6.04]) sleeve(y > 5 ? 2.48 : 2.394, y, 0.081, zinc);
    for (let i = 0; i < 16; i++) {
      const { point, box } = station(i * pi / 8);
      box(0, 4.91, 2.348, 0.141, 1.69, 0.137, iron);
      box(0, 4.91, 2.422, 0.068, 1.53, 0.026, zinc);
      for (const y of [1.27, 2.47, 3.56]) {
        d.rod(point(0, y - 0.065, 2.4), point(0, y + 0.065, 2.4), 0.137, brass, 'metal', 8);
      }
      // Anchorage ears and fasteners, sized so the corner feet still
      // sit on concrete when the casing curves away from the base.
      box(0, 0.914, 2.464, 0.326, 0.149, 0.307, iron);
      d.bolt(...point(0, 0.99, 2.557), 0.061, zinc, 0, 1, 0);
      d.bolt(...point(0, 6.302, 2.19), 0.076, zinc, 0, 1, 0);
      // Shoulder brackets under the inspection rail.
      d.rod(point(0, 5.62, 2.32), point(0, 6.1, 2.87), 0.07, iron, 'paint', 5);
      d.rod(point(0, 6.16, 2.85), point(0, 7.23, 2.85), 0.037, caution, 'paint', 7);
    }
    // A maintenance balcony below the two steam outlets.
    const lip = new THREE.RingGeometry(1.83, 2.93, 48);
    d.add(lip.rotateX(-pi / 2).translate(x, 6.16, z), iron, 'metal');
    sleeve(2.93, 6.12, 0.155, iron);
    sleeve(2.937, 6.18, 0.047, caution, 'paint');
    for (const y of [6.75, 7.22]) {
      const g = new THREE.TorusGeometry(2.85, 0.04, 6, 48);
      d.add(g.rotateX(pi / 2).translate(x, y, z), caution);
    }
    for (const y of [8.34, 10.61]) {
      sleeve(1.073, y, 0.085, zinc);
      for (let j = 0; j < 12; j++) {
        const { point } = station(j * pi / 6);
        d.bolt(...point(0, y + 0.105, 0.97), 0.048, iron, 0, 1, 0);
      }
    }

    for (const sign of sides) {
      // Enclose the old indicator plate with a gasket, door hinges,
      // overhanging lamp hood and a gland plate for the incoming cables.
      const control = station(sign * pi / 2);
      const { box, bolt, pipe } = control;
      box(0, 2, 2.47, 1.51, 1.9, 0.25, enamel, 0.042);
      box(0, 2.035, 2.598, 1.32, 1.46, 0.017, joint);
      box(0, 2.94, 2.543, 1.53, 0.066, 0.244, zinc, 0.018, 'metal');
      box(0, 2.89, 2.628, 1.14, 0.028, 0.047, 0xffdfa7, 0, 'light');
      for (const u of sides) {
        box(u * 0.688, 2, 2.618, 0.091, 1.81, 0.061, iron);
        for (const y of [1.29, 2.05, 2.71]) bolt(u * 0.688, y, 2.657);
        box(u * 0.48, 1.196, 2.609, 0.296, 0.087, 0.03, caution);
      }
      for (let j = 0; j < 4; j++) {
        const u = j * 0.08 - 0.12;
        pipe([[u, 2.22, 2.59], [u, 2.55, 2.332], [u, 3.14, 2.415],
          [u + 0.06, 3.27, 2.405], [u + 0.21, 3.4, 2.396], [u + 0.21, 3.81, 2.32]],
          0.03, j === 2 ? oxide : joint, 'paint');
      }
      // Brackets behind the broad FLASH UNIT board tie its ends back
      // to the shell. Bolts sit beyond the illuminated lettering.
      const face = station(sign > 0 ? 0 : pi);
      for (const j of sides) {
        face.box(j * 1.46, 2.91, 2.18, 0.113, 0.77, 0.65, iron);
        face.box(j * 1.614, 2.91, 2.49, 0.078, 0.94, 0.17, zinc);
        for (const y of [2.55, 3.27]) face.bolt(j * 1.61, y, 2.584);
      }
      face.box(0, 3.427, 2.49, 3.33, 0.088, 0.265, enamel, 0.018);
      face.box(0, 3.462, 2.625, 3.25, 0.018, 0.012, stripe);
      // Floor-level service grille below the painted unit number.
      face.box(0, 1.776, 2.423, 1.22, 0.823, 0.2, iron, 0.042);
      face.box(0, 1.776, 2.529, 1.08, 0.684, 0.032, joint);
      for (let n = 0; n < 6; n++) face.box(0, 1.53 + 0.1 * n, 2.55, 1.032, 0.043, 0.057, zinc);
      for (const j of sides) {
        face.box(j * 1.92, 0.428, 2.666, 0.147, 0.758, 0.065, iron);
        for (const y of [0.2, 0.635]) face.bolt(j * 1.92, y, 2.714, 0.043);
      }
      coolingFan(d, station(sign * pi / 2 + pi / 4), enamel);
      manifold(d, station(sign * pi / 2 - pi / 4), enamel);
    }
  }
  // Cable ladders beneath the gallery and on the two switching walls.
  // Keep the centre clear beneath the deck for the long work lights.
  for (const s of sides) {
    const z = -10 + 1.08*s;
    for (const a of sides) d.box(0,3.021,z+0.314*a,23.8,0.137,0.043,zinc,'metal');
    for (let i=-19;i<=19;i++) d.box(i*0.6,2.973,z,0.084,0.042,0.646,iron);
    for (let k=-1;k<=1;k++) {
      const u = z+k*0.168;
      d.rod([-11.86,3.067,u],[11.86,3.067,u],0.071,k===s?caution:joint,'paint',7);
    }
    for (const side of sides) {
      const u = -10 + side*1.45;
      d.box(11.776*s,1.31,u,0.093,1.33,0.078,brass,'metal');
      for (const y of [0.79,1.82]) d.bolt(11.72*s,y,u,0.042,zinc,-s,0,0);
    }
    for (const zz of [-19,-7,7,19]) for (const a of sides) {
      const u = zz + a*2.64;
      // Segmented lamp guards replace the door-like strips on closed panels.
      for(let k=0;k<6;k++) d.box(29.247*s,2.48+k*0.28,u,0.062,0.137,0.218,iron);
      for(const offset of [-0.37,0.37]) {
        d.box(29.286*s,2.04,u+offset,0.086,3.74,0.069,zz<0?0x328297:brass);
      }
      for(let k=0;k<3;k++) {
        const t = zz + (0.949+0.084*k)*a;
        d.pipe([[29.398*s,2.646,t],[29.32*s,2.84,t],[29.36*s,2.96,t+0.43*a],
          [29.39*s,3.13,t+0.81*a],[29.46*s,3.72,t+0.81*a]],0.033,k===0?brass:joint,'metal',6,8);
      }
    }
  }
  hallShell(d);
  serviceAisles(d);
  returnLine(d);
  d.finish();
}

// Diagonal corners have room for a bearing housing, service hatch and
// seven swept vanes behind a welded wire guard.
function coolingFan(d, { point, box, disk, hoop, bolt }, enamel) {
  box(0, 1.86, 2.584, 1.076, 1.971, 0.432, enamel, 0.067);
  box(0, 1.177, 2.64, 1.21, 0.43, 0.535, iron, 0.031);
  box(0, 1.028, 2.739, 1.27, 0.11, 0.493, zinc);
  for (const s of sides) {
    box(s * 0.418, 1.644, 2.838, 0.121, 0.497, 0.122, zinc);
    bolt(s * 0.418, 1.291, 2.917, 0.05);
    box(s * 0.445, 2.91, 2.541, 0.12, 0.311, 0.26, iron);
    bolt(s * 0.445, 3.012, 2.671, 0.041);
  }
  const h = 2.263;
  disk(0, h, 2.58, 0.342, 0.626, zinc, 'metal', 32);
  disk(0, h, 2.923, 0.041, 0.518, joint, 'paint', 32);
  for (let i = 0; i < 12; i++) {
    const a = i * pi / 6;
    bolt(Math.cos(a) * 0.572, h + Math.sin(a) * 0.572, 2.93, 0.033);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * pi * 2 / 7;
    const at = (r, angle, depth) => point(Math.cos(angle) * r, h + Math.sin(angle) * r, depth);
    const positions = [at(0.1,a,2.987), at(0.487,a+0.21,3.036), at(0.448,a+0.78,2.991), at(0.1,a+0.52,2.976)];
    const blade = new THREE.BufferGeometry();
    blade.setAttribute('position', new THREE.Float32BufferAttribute(positions.flat(), 3));
    blade.setIndex([0,1,2,0,2,3]);
    d.add(blade, 0x9ba7a9, 'metal');
  }
  disk(0, h, 2.966, 0.111, 0.135, caution, 'paint');
  bolt(0, h, 3.086, 0.047);
  for (const r of [0.232, 0.36, 0.49]) hoop(0, h, 3.076, r, 0.013, iron);
  for (let k = 0; k < 3; k++) {
    const dx = 0.483 * Math.cos(k * pi / 3), dy = 0.483 * Math.sin(k * pi / 3);
    d.rod(point(dx,h+dy,3.074),point(-dx,h-dy,3.074),0.012,zinc,'metal',5);
  }
  for (const s of sides) {
    d.rod(point(s * 0.49, h, 2.903), point(s * 0.49, h, 3.093), 0.023, zinc);
    d.rod(point(s * 0.23, 1.44, 2.823), point(s * 0.23, 1.635, 2.823), 0.068, brass);
  }
}

function manifold(d, { point, box, disk, hoop, bolt, pipe }, enamel) {
  // Split risers feed the top bearing. The two slim copper tubes return
  // beneath the cut-off wheel, with common supports at the wall.
  for (const s of sides) {
    const u = s * 0.322;
    pipe([[u, 0.852, 2.666],[u, 2.572, 2.666],[u, 3.361, 2.667],
      [u, 3.66, 2.691],[u, 3.967, 2.68],[u, 4.18, 2.544],[u, 4.212, 2.212]],
      0.143, s < 0 ? brass : zinc);
    for (const y of [1.09, 1.169, 2.99, 3.069]) {
      d.rod(point(u, y, 2.666), point(u, y + 0.061, 2.666), 0.21, iron, 'paint');
    }
    for (const y of [1.237, 3.136]) for (let k = 0; k < 6; k++) {
      d.bolt(...point(u + 0.177 * Math.cos(k*pi/3), y, 2.666 + 0.177 * Math.sin(k*pi/3)), 0.025, zinc, 0, 1, 0);
    }
    const x = s * 0.065;
    pipe([[x, 0.88, 2.81],[x, 1.24, 2.81],[x, 1.49, 2.898],
      [x, 1.642, 2.913],[x, 1.775, 2.863]], 0.041, brass);
  }
  for (const y of [1.45, 2.771, 3.564]) {
    box(0, y, 2.578, 1.052, 0.174, 0.499, enamel, 0.033);
    for (const s of sides) bolt(s*0.43, y, 2.835);
  }
  box(0, 1.917, 2.651, 0.914, 0.411, 0.464, iron, 0.08);
  disk(0,1.917,2.846,0.16,0.21,brass);
  disk(0,1.917,2.98,0.24,0.068,zinc);
  hoop(0,1.917,3.141,0.317,0.039,oxide,'paint');
  for (let k = 0; k < 3; k++) {
    const r = 0.305, dx = Math.cos(k*pi/3)*r, dy = Math.sin(k*pi/3)*r;
    d.rod(point(-dx,1.917-dy,3.141), point(dx,1.917+dy,3.141), 0.022, oxide, 'paint', 6);
  }
  disk(0,2.449,2.401,0.435,0.205,iron);
  disk(0,2.449,2.839,0.042,0.183,ivory,'paint');
  hoop(0,2.449,2.883,0.176,0.022,zinc);
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) * pi / 8, dx = Math.sin(a), dy = Math.cos(a);
    d.rod(point(0.118*dx,2.449+0.118*dy,2.892),point(0.148*dx,2.449+0.148*dy,2.892),0.008,iron,'paint',4);
  }
  d.rod(point(-0.033,2.419,2.899),point(0.096,2.537,2.899),0.013,oxide,'paint',5);
  bolt(0,2.449,2.9,0.024);
}

// The clerestory sits above the service ducts and below the top chord.
// The outer roof ends here. Diffusing glass follows each truss bay.
function hallShell(d) {
  const cool = 0x317785, rust = 0x9f462e;
  for (const s of sides) {
    const tint = s < 0 ? cool : rust;
    for (const x of [-21,-10,0,10,21]) {
      const w = Math.abs(x)===21 ? 8 : 6.45;
      const y = 9.315;
      d.box(x,y,13.56*s,w+0.21,1.795,0.155,joint);
      for (let j=0;j<8;j++) {
        const u=x+((j+0.5)/8-0.5)*w;
        const shade=[0xc7dadd,0xb9cacc,0xe4e5dd,0xa7b8bd,0x9baeb1][(j*3+Math.abs(x))%5];
        const glass = new THREE.PlaneGeometry(w/8-0.055,1.555);
        if (s>0) glass.rotateY(pi);
        d.add(glass.translate(u,y,13.439*s),shade,'light');
      }
      d.box(x,y-0.461,s*13.41,w,0.058,0.098,iron);
      for (const k of sides) d.box(x,y+k*0.846,s*13.4,w+0.19,0.124,0.41,zinc,'metal');
    }
    // Painted wall returns stop short of each open door. Each bank has a
    // skirting, cable route, fasteners and a pressure relief grille.
    for(const a of sides) {
      const x=4.23*a;
      d.box(x,1.237,13.57*s,4.44,2.37,0.106,tint);
      d.box(x,2.436,13.55*s,4.51,0.089,0.143,ivory);
      d.box(x,0.208,13.49*s,4.524,0.37,0.151,joint);
      d.box(x,1.37,13.433*s,1.79,1.36,0.19,iron,'metal');
      d.box(x,1.37,13.322*s,1.64,1.222,0.071,joint);
      for(let i=0;i<9;i++) d.box(x,0.862+0.125*i,13.272*s,1.58,0.061,0.093,zinc,'metal',0,0,s*0.35);
      for (const k of sides) {
        const u=x+1.64*k;
        d.rod([u,0.09,13.396*s],[u,6.395,13.396*s],0.082,k>0?tint:zinc,'paint',8);
        for (const y of [0.39,2.4,4.02,5.89]) {
          d.box(u,y,13.445*s,0.246,0.11,0.311,iron,'metal');
          d.bolt(u,y,13.289*s,0.038,ivory,0,0,-s);
        }
      }
    }
    for(const y of [6.25,6.58]) {
      d.rod([-29.56,y,13.283*s],[29.56,y,13.283*s],0.136,y<6.5?tint:zinc,'paint',10);
      for(let x=-27;x<=27;x+=6) d.box(x,y,13.4*s,0.19,0.312,0.486,iron);
    }
    // The long columns either side of the hall used to read as uninterrupted
    // concrete from the boiler approach. Give each an anchored steel foot
    // and a pair of bent delivery lines running into the head beam.
    for(const a of sides) {
      const x=16*s, z=4.2*a;
      for(const b of sides) {
        const p=z+b*1.87;
        d.box(x,2.97,p,1.49,4.58,0.18,iron,'metal');
        d.box(x,0.36,p,1.66,0.72,0.326,tint);
        for(const y of [0.23,0.58]) d.bolt(x-s*0.836,y,p,0.06,zinc,-s,0,0);
        const r=x-s*0.803;
        d.pipe([[r,0.27,p],[r,2.53,p],[r,4.2,p],[r,4.54,p-0.29*b],
          [r,4.54,p-0.74*b],[x,4.54,p-0.87*b]],0.085,b<0?brass:tint,'paint',7,12);
        for(const y of [1.07,2.52,3.74]) d.box(r,y,p,0.24,0.112,0.27,zinc,'metal');
      }
      d.box(x-s*0.645,1.985,z,0.111,1.71,2.976,tint);
      d.box(x-s*0.704,1.345,z,0.055,0.094,2.97,ivory);
      d.box(x-s*0.729,2.081,z,0.122,0.46,1.741,joint);
      for(let j=-3;j<=3;j++) d.box(x-s*0.802,2.081,z+0.232*j,0.043,0.136,0.184,
        j===-1 ? 0x874d24 : 0xffd895,'light');
    }
  }
}

// Project small floor inlays on one face only. The deck underneath stays
// walkable, so there are no tiny raised steps at crossings.
function serviceAisles(d) {
  // Emit four vertices per mark directly. Local batches avoid building a
  // separate PlaneGeometry for every screw, chipped edge and tread slot.
  const tiles = new Map(), shade = new THREE.Color();
  function strip(x,z,w,h,color,angle=0,y=0.006) {
    const key = Math.floor(x/6)+32*Math.floor(z/6)+(y>3?512:0);
    if (!tiles.has(key)) tiles.set(key,{p:[],c:[],i:[]});
    const {p,c,i}=tiles.get(key), base=p.length/3;
    const a=Math.cos(angle), b=Math.sin(angle);
    shade.set(color);
    for(const s of sides) for(const t of sides) {
      const u=w*t*0.5, v=h*s*0.5;
      p.push(x+u*a+v*b,y,z+v*a-u*b);
      c.push(shade.r,shade.g,shade.b);
    }
    i.push(base,base+2,base+1,base+1,base+2,base+3);
  }
  // Both decks use the same removable tread plates with a rolled lip,
  // recessed pulls and slotted drains. Alternate scuffed replacement lids.
  function channel(x,z,y,n,step) {
    const width=n*step;
    strip(x,z,width,0.836,joint,0,y+0.003);
    for(const k of sides) strip(x,z+k*0.398,width,0.024,zinc,0,y+0.007);
    for(let i=0;i<n;i++) {
      const u=x+step*(i-(n-1)/2);
      strip(u,z,step-0.036,0.738,[0x56646c,0x454d52,0x586169,0x72675c][i%4],0,y+0.006);
      for(const k of sides) {
        strip(u+(step/2-0.128)*k,z,0.061,0.222,joint,0,y+0.009);
        for(const t of sides) strip(u+(step/2-0.107)*k,z+t*0.287,0.052,0.052,zinc,0,y+0.009);
      }
      for(let j=-4;j<=4;j++) {
        strip(u+j*0.089,z,0.042,0.457,joint,0,y+0.009);
        strip(u+j*0.089+0.027,z,0.012,0.457,0x96a3aa,0,y+0.009);
      }
    }
  }
  for(let i=-7;i<=7;i++) {
    const x=1.53*i;
    strip(x,-10,0.024,2.949,joint,0,3.602);
    strip(x+0.031,-10,0.019,2.949,0x899199,0,3.602);
  }
  for(const s of sides) {
    channel(s*5,s*5.934,0,10,1.34);
    channel(s*7.998,-8.941,3.6,6,1.302);
    strip(0,-10+s*1.484,23.829,0.08,caution,0,3.608);
    for(let i=0;i<84;i++) {
      const x=(i-41.5)*0.324;
      // Broken safety paint and scratches along the handling route.
      const k=i%2?1:-1;
      const z=s*6.82+0.214*k;
      strip(x,z+0.026*Math.sin(i),0.084+0.056*Math.sin(i*31),0.041,0x60584c,i*2.7,0.012);
      const r=s*(7.39+0.112*Math.sin(0.61*x));
      strip(x,r,0.248+0.068*Math.cos(1.3*i),0.092+0.044*Math.cos(i),
        [0x5e574d,0x473e33,0x6d6252][i%3],-s*0.061*Math.cos(0.61*x),0.008);
      strip(x+0.094,r-0.061,0.118,0.021,0x92877b,-0.1,0.011);
      strip(x*0.83,-10+s*(0.3+0.113*Math.sin(x)),0.135+0.109*Math.cos(i),0.054,
        i%3 ? 0x464745 : 0x686460,0.151*Math.cos(i*0.3),3.608);
    }
  }
  for (const s of sides) {
    const teal = 0x42b2ca;
    const tint = s<0 ? teal : caution;
    // Recessed access channels wrap around each steam drum.
    const x=5*s, z=2*s;
    for(const r of sides) {
      for(const axis of [0,pi/2]) {
        const line = (offset,l,w,c,y) =>
          strip(x+(axis===0 ? 0 : offset*r),z+(axis===0 ? offset*r : 0),l,w,c,axis,y);
        line(2.942,axis===0?6.15:5.608,0.267,joint,0.004);
        line(2.942,axis===0?6.11:5.586,0.182,iron,0.006);
        line(3.264,axis===0?6.65:6.385,0.128,oxide,0.005);
        for(let i=-7;i<=7;i++) {
          const u=i*0.371;
          strip(x+(axis===0?u:2.942*r),z+(axis===0?2.942*r:u),0.027,0.212,joint,axis,0.009);
        }
      }
    }
    // Under-gallery walkway with segmented lids, pull slots and painted
    // clearance marks at the direction changes.
    for(const k of sides) {
      const p=-10+1.341*k;
      if (s<0) {
        strip(0,p,23.4,0.132,teal);
        strip(0,p+0.151*k,23.4,0.049,ivory);
        strip(0,p-0.324*k,23.4,0.335,joint);
        for(let i=-8;i<=8;i++) {
          const t=i*1.37;
          strip(t,p-0.324*k,1.33,0.297,iron,0,0.009);
          for(const a of sides) strip(t+0.56*a,p-0.325*k,0.048,0.145,joint,0,0.012);
        }
      }
      const edge=6.82*s;
      strip(0,edge+0.214*k,28.45,0.057,caution);
      if (k>0) for(let i=-9;i<=9;i++) strip(1.52*i,edge,0.041,1.65,joint,0,0.002);
    }
    // Paired lift hatches on the two ends of the hot and cold service aisles.
    for(const z of [-18.15,20.78]) {
      const mx=26.7*s;
      strip(mx,z,1.93,1.032,joint);
      for(const t of sides) {
        const u=mx+t*0.462;
        strip(u,z,0.893,0.947,iron,0,0.009);
        strip(u+t*0.321,z,0.066,0.287,joint,0,0.012);
        for(let i=-2;i<=2;i++) strip(u-t*0.102,z+i*0.136,0.442,0.062,joint,0,0.012);
        strip(mx,z+t*0.627,1.938,0.081,z<0?teal:caution);
      }
    }
    for(const t of [-23,-9,0,9,23]) {
      const width=t===0?3.18:4.066;
      strip(t,13.88*s,width,1.093,joint,0,0.003);
      for(let i=0;i<7;i++) strip(t+(i-3)*width/7,13.88*s,width/7-0.04,1.015,iron);
      for(const k of sides) {
        strip(t,13.88*s+0.63*k,width,0.108,tint);
        const u=t+k*(width/2+0.247);
        d.box(u,2.33,s*13.479,0.188,2.921,0.142,iron,'metal');
        d.box(u,2.31,s*13.398,0.077,2.739,0.031,zinc);
        for(const h of [0.32,0.65]) d.box(u,h,s*13.451,0.258,0.115,0.148,caution);
        d.rod([u,3.83,s*13.387],[u-0.44*k,4.184,s*13.387],0.098,iron,'metal',5);
        const length = s<0 && Math.abs(t)<10 ? 1.49 : 2.34;
        strip(t+k*(width/2-0.18),(13.185-length/2)*s,0.09,length,tint);
      }
    }
    for(const k of sides) {
      for(const x of [12.69,19.51]) {
        d.box(k*x,0.176,13.542*s,2.548,0.341,0.21,iron);
        d.box(k*x,0.343,13.514*s,2.54,0.044,0.242,zinc,'metal');
        strip(k*x,13.327*s,2.531,0.3,0x403c37);
      }
    }
  }
  for(const {p,c,i} of tiles.values()) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    g.setIndex(new THREE.Uint16BufferAttribute(i,1));
    d.add(g,0xffffff);
  }
  // A service log hangs on the inner face of the gallery rail. Two bent
  // steel hooks loop over the top bar. The sightline above stays clear.
  for(const x of [5.83,-7.86]) {
    for (const k of sides) {
      const u=x+0.104*k;
      d.pipe([[u,4.559,-8.23],[u,4.68,-8.23],[u,4.681,-8.38],[u,4.509,-8.38]],0.014,zinc,'metal',5,9);
    }
    d.box(x,4.329,-8.38,0.373,0.491,0.026,brass);
    d.box(x,4.331,-8.397,0.321,0.44,0.012,ivory);
    d.box(x,4.556,-8.408,0.147,0.043,0.032,iron,'metal');
    d.box(x,4.499,-8.406,0.255,0.031,0.009,oxide);
    for(let i=0;i<7;i++) {
      d.box(x,4.415-0.041*i,-8.405,0.267,0.006,0.007,iron);
      if(i<4) d.box(x+0.108,4.427-0.041*i,-8.412,0.025,0.009,0.012,0x346879,'paint',0,0,0,-0.46);
    }
  }
}

// The red tunnel carries the return line. Collars break up uninterrupted
// runs. Steam cuts across the ceiling in pairs of lower-diameter tubes.
function returnLine(d) {
  for(const s of sides) {
    for(const u of [4.33,9.39,15.67,20.02,26.37,28.33]) {
      const x = u*s;
      d.box(x,1.385,25.944,0.333,2.76,0.213,iron);
      for(const y of [0.244,2.505]) d.box(x,y,25.653,0.176,0.119,0.662,zinc,'metal');
      d.box(x,1.374,25.355,0.052,2.369,0.042,iron);
    }
    for(const y of [0.64,1.35,2.06]) {
      for(const i of [0.76,4.33,9.39,15.67,20.02,26.37,28.33]) {
        const x=i*s;
        d.rod([x-0.086,y,25.65],[x+0.086,y,25.65],0.31,y>1?zinc:brass,'metal',10);
        d.box(x,y,25.336,0.092,0.25,0.056,y>1?oxide:caution);
      }
    }
    for(const z of [16.59,17.38,22.61,23.4]) {
      for(const i of [3.58,11.34,14.67,19.71,28.13]) {
        const x=i*s;
        d.rod([x-0.06,4.51,z],[x+0.06,4.51,z],0.348,z<19?zinc:brass,'paint',12);
      }
    }
    for(const x of [3*s,12*s,23*s]) {
      d.box(x,5.375,20,0.582,0.286,10.99,iron);
      for (const z of [16.99,23]) {
        d.box(x,4.046,z,0.25,0.148,2.08,iron);
        for(const side of sides) d.box(x,4.569,z+0.936*side,0.138,1.138,0.141,brass);
      }
    }
    for(const x of [2*s,12*s,24*s]) {
      for(const t of sides) {
        const u=x+0.561*t;
        d.pipe([[u,2.1,24.74],[u,2.74,24.74],[u+0.29*t,3.03,24.74],
          [u+0.29*t,3.13,25.67],[u+0.29*t,3.41,26]],0.083,t>0?brass:iron,'metal',7,12);
        d.box(u,2.28,24.74,0.245,0.157,0.235,joint);
        d.box(x+t*0.822,1.119,23.82,0.12,2.32,0.137,oxide);
      }
      d.box(x,2.27,24.455,1.896,0.075,1.293,zinc,'metal');
      for(let i=0;i<2;i++) d.box(x,0.131+i*0.123,23.804,1.497,0.063,0.093,iron);
    }
    // Vertical coolant manifolds in the outdoor aisle connect the top tanks
    // to the recessed filters. Preserve existing face labels and valves.
    for(const [xx,z] of [[6,-19.2+2*s],[17,-21-2*s]]) {
      const x=xx*s;
      for(const k of sides) {
        const face=x+1.47*k;
        for(const t of sides) {
          const u=z+t*0.81;
          d.rod([face,0.88,u],[face,2.805,u],0.081,brass,'metal',8);
          for(const y of [1.23,2.52]) d.box(face,y,u,0.213,0.129,0.227,iron);
        }
        d.box(face,2.804,z,0.224,0.176,2.119,iron);
        d.box(face,3.366,z,0.139,0.57,2.214,joint);
        for(let i=0;i<8;i++) d.box(x+1.557*k,3.12+0.07*i,z,0.12,0.041,2.149,zinc,'metal');
      }
    }
  }
}
