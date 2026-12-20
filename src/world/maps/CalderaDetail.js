// A separate visual layer over the cylinders used for collision and the
// visibility bake. All low fittings sit on the existing 5.3 m square plinth.
import { boilerOffset, coldUnits, highWindows, windowCenter } from './CalderaBulkheads.js';
import { relayFittings } from './CalderaRelays.js';
import * as THREE from 'three';
import { switchPosition } from './CalderaPrint.js';
import { stationFittings, clerestory } from './CalderaStation.js';
import { stationJunctions } from './CalderaPortals.js';
import { DetailLayer } from '../DetailLayer.js';
import { fanBank } from '../FanBank.js';

const pi = Math.PI;
const iron = 0x394551, zinc = 0xc7cacc, joint = 0x161d25, ivory = 0xe6debd;
const brass = 0xb17843, caution = 0xf2ad30, oxide = 0xd73b22;
const sides = [-1, 1];

// Several hundred studs seat against opaque plates. Keep the visible
// six-sided head and lip, omitting the cap buried inside each plate.
const up = new THREE.Vector3(0,1,0);
function studHead() {
  const p=[], n=[], indices=[];
  for(let i=0; i<6; i++) {
    const a=i*pi/3, x=Math.sin(a), z=Math.cos(a);
    p.push(x,-0.12,z, x,0.74,z, x,0.74,z);
    n.push(x,0,z, x,0,z, 0,1,0);
    const j=i*3, k=(j+3)%18;
    indices.push(j,k,j+1, j+1,k,k+1);
    if(i>0 && i<5) indices.push(2,j+2,k+2);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  return g.setIndex(indices);
}
class StationDetail extends DetailLayer {
  head = studHead();
  bolt(x,y,z,r,color,nx=0,ny=0,nz=1) {
    const axis=new THREE.Vector3(nx,ny,nz).normalize();
    const q=new THREE.Quaternion().setFromUnitVectors(up,axis);
    const g=this.head.clone().scale(r,r,r).applyQuaternion(q);
    return this.add(g.translate(x,y,z),color,'metal');
  }
}

export function dressGenerators(level, mark, sign) {
  const d = new StationDetail(level);
  const coolers = [];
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
      const print = (key,u,y,r,w,h,spin=0,flat=false) => mark(key,point(u,y,r),w,h,a,spin,flat);
      return { angle: a, point, box, disk, hoop, bolt, pipe, print };
    }

    // Split steel cooling jacket with rolled bands and pinned radial ribs.
    // Rings are open sleeves so the underlying gaskets stay visible.
    const sleeve = (r, y, h, color, kind = 'metal') => {
      const g = new THREE.CylinderGeometry(r, r, h, 48, 1, true);
      d.add(g.translate(x, y, z), color, kind);
    };
    sleeve(2.317, 2.43, 2.58, enamel, 'paint');
    sleeve(2.217, 4.89, 1.63, iron);
    // A rolled lip closes the joint between the casting and louver bank.
    sleeve(2.535,3.911,0.079,zinc);
    d.add(new THREE.RingGeometry(2.226,2.535,48)
      .rotateX(-pi/2).translate(x,3.95,z),iron,'metal');
    for (let i = 0; i < 11; i++) {
      const y = 4.13 + i * 0.149;
      const g = new THREE.CylinderGeometry(2.235, 2.337, 0.102, 48, 1, true);
      // The projecting lip above shades the recessed edge of each vane.
      const pos = g.attributes.position;
      const ao = new THREE.Float32BufferAttribute(new Float32Array(pos.count*3),3);
      for(let j=0;j<pos.count;j++) {
        const light = pos.getY(j)>0 ? 0.29 : 0.89;
        ao.setXYZ(j,light,light,light);
      }
      g.setAttribute('color',ao);
      d.add(g.translate(x, y, z), i % 4 ? enamel : stripe, 'paint');
    }
    for (const y of [1.16, 3.63, 6.04]) sleeve(y > 5 ? 2.48 : 2.394, y, 0.081, zinc);
    const gate = side>0 ? 3:11;
    const access = gate*pi/8-pi/40;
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
      if (i!==gate) d.rod(point(0, 6.16, 2.85), point(0, 7.23, 2.85), 0.037, caution, 'paint', 7);
    }
    // A maintenance balcony below the two steam outlets.
    const lip = new THREE.RingGeometry(1.83, 2.93, 48);
    d.add(lip.rotateX(-pi / 2).translate(x, 6.16, z), iron, 'metal');
    sleeve(2.93, 6.12, 0.155, iron);
    sleeve(2.937, 6.18, 0.047, caution, 'paint');
    inspectionAccess(d,station(access),x,z);
    // A flanged collar closes the penetration at the skylight edge.
    d.rod([x,11.945,z],[x,12.54,z],1.061,iron,'metal',32);
    d.rod([x,11.792,z],[x,11.951,z],.938,zinc,'metal',32);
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
      const { box, bolt, pipe, print } = control;
      switchCaps(d,control,side>0?3:0);
      box(0, 2, 2.47, 1.51, 1.9, 0.25, enamel, 0.042);
      box(0, 2.035, 2.598, 1.32, 1.46, 0.017, joint);
      box(0, 2.94, 2.543, 1.53, 0.066, 0.244, zinc, 0.018, 'metal');
      box(0, 2.89, 2.628, 1.14, 0.028, 0.047, 0xffdfa7, 0, 'light');
      for (const u of sides) {
        box(u * 0.688, 2, 2.618, 0.091, 1.81, 0.061, iron);
        for (const y of [1.29, 2.05, 2.71]) {
          bolt(u * 0.688, y, 2.648);
          print('runoff',u*0.688,y-0.096,2.6486,0.09,0.19);
        }
        box(u * 0.48, 1.196, 2.609, 0.296, 0.087, 0.03, caution);
      }
      // Door hardware sits on the two projecting jambs, clear of the
      // indicator legends. The copper pull turns back into its end feet.
      print('plate'+Number(side>0),0,1.197,2.601,0.536,0.135);
      for (const y of [1.57,2.42]) {
        box(-0.715,y,2.649,0.103,0.205,0.044,zinc,0,'metal');
        d.rod(control.point(-0.761,y-0.11,2.67),control.point(-0.761,y+0.11,2.67),0.029,iron,'metal',8);
        box(0.684,y,2.672,0.094,0.129,0.058,iron);
        print('scrape',-0.712,y,2.671,0.073,0.131,0.07);
      }
      pipe([[0.68,1.57,2.67],[0.68,1.57,2.76],[0.68,1.64,2.785],
        [0.68,2.35,2.785],[0.68,2.42,2.76],[0.68,2.42,2.67]],0.024,brass);
      for (let j = 0; j < 4; j++) {
        const u = j * 0.08 - 0.12;
        pipe([[u, 2.22, 2.525], [u, 2.55, 2.332], [u, 3.14, 2.415],
          [u + 0.06, 3.27, 2.405], [u + 0.21, 3.4, 2.396], [u + 0.21, 3.81, 2.32]],
          0.03, j === 2 ? oxide : joint, 'paint');
      }
      // Brackets behind the broad FLASH UNIT board tie its ends back
      // to the shell. Bolts sit beyond the illuminated lettering.
      const face = station(sign > 0 ? 0 : pi);
      for (const j of sides) {
        face.box(j * 1.46, 2.91, 2.18, 0.113, 0.77, 0.65, iron);
        face.box(j * 1.614, 2.91, 2.49, 0.078, 0.94, 0.17, zinc);
        for (const y of [2.55, 3.27]) face.bolt(j * 1.61, y, 2.574);
      }
      face.box(0, 3.427, 2.49, 3.33, 0.088, 0.265, enamel, 0.018);
      face.box(0, 3.462, 2.625, 3.25, 0.018, 0.012, stripe);
      // Floor-level service grille below the painted unit number.
      face.box(0, 1.776, 2.423, 1.22, 0.823, 0.2, iron, 0.042);
      face.box(0, 1.776, 2.529, 1.08, 0.684, 0.032, joint);
      for (let n = 0; n < 6; n++) {
        const h=1.53+0.1*n;
        face.box(0,h,2.55,1.032,0.043,0.057,n===1?0x858984:zinc,0,'metal');
        if ((n+sign)%3===0) face.print('scrape',n===1?0.25:-0.145,h,2.579,0.48,0.042);
      }
      for (const k of sides) {
        face.box(k*0.565,1.77,2.547,0.053,0.73,0.063,iron);
        for (const h of [1.51,2.05]) face.bolt(k*0.565,h,2.578,0.022);
        face.print('runoff',k*0.566,1.94,2.579,0.05,0.2);
      }
      face.box(0,2.302,2.435,0.591,0.184,0.201,iron);
      face.print('plate'+Number(side>0),0,2.302,2.536,0.553,0.141);
      for(const k of sides) face.bolt(k*0.277,2.302,2.536,0.012);
      for (const j of sides) {
        face.box(j * 1.92, 0.428, 2.666, 0.147, 0.758, 0.065, iron);
        for (const y of [0.2, 0.635]) face.bolt(j * 1.92, y, 2.698, 0.043);
        face.print('runoff',j*1.92,0.362,2.6987,0.14,0.514);
      }
      const fan=station(sign*pi/2+pi/4), feed=station(sign*pi/2-pi/4);
      coolers.push(coolingFan(d,fan,enamel));
      manifold(d,feed,enamel,side>0 && sign<0);
      bearingPad(d,control,side>0 && sign<0);
    }
  }
  fanBank(level, 'caldera-cooling', coolers, 7, 0.453, 73);
  // Cable ladders beneath the gallery and on the two switching walls.
  // Keep the centre clear beneath the deck for the long work lights.
  for (const s of sides) {
    // From the middle of the return the edge of the shorter tray must
    // clear the Turbines lettering. Both ends enter the inclined walls.
    const z=s>0 ? -9.41 : -11.08, half=s>0 ? 6.48 : 11.87;
    const y=s>0 ? 3.057 : 3.021;
    for (const a of sides) {
      const edge=z+.314*a;
      d.box(0,y,edge,2*half,.137,.043,zinc,'metal');
      // Pick up every fifth rung from the underside of the deck.
      for(let i=1.8; i<half; i+=3) for(const dir of sides) {
        d.box(dir*i,(y+3.21)/2,edge,.077,3.18-y,.054,iron,'metal');
      }
      if(s<0) d.box(a*11.845,3.043,z,.239,.279,.788,iron);
    }
    for (let i=-Math.floor(half/.6);i<=half/.6;i++) d.box(i*.6,y-.048,z,.084,.042,.646,iron);
    for (let k=-1;k<=1;k++) {
      const u = z+k*0.168;
      d.rod([-half,y+.046,u],[half,y+.046,u],.071,k===s?caution:joint,'paint',7);
    }
    for (const zz of [-19,-7,7,19]) for (const a of sides) {
      const u = zz + a*2.64;
      // Pick up the high header at each isolation wheel. A pair of
      // saddles carries the riser down to the pressure gauge.
      d.rod([29.247*s,1.97,u],[29.247*s,4.337,u],.081,zinc,'metal',8);
      for(const y of [2.286,3.759]) d.box(29.272*s,y,u,.246,.092,.242,iron);
      d.box(29.32*s,4.3,u,.343,.211,.219,iron);
      for(const offset of [-0.37,0.37]) {
        d.box(29.286*s,2.04,u+offset,0.086,3.74,0.069,zz<0?0x328297:brass);
      }
      if(a===s || (s>0 && zz===-19)) for(let k=0;k<3;k++) {
        // Fan the leads out below the sign. The innermost lead runs
        // highest so its bend clears the two neighbouring sockets.
        const t = zz + (0.949+0.084*k)*a, y = 2.925-0.082*k;
        d.pipe([[29.398*s,2.646,t],[29.32*s,y-0.065,t],[29.32*s,y,t+0.07*a],
          [29.34*s,y,t+0.49*a],[29.47*s,y,t+0.71*a]],0.033,k===0?brass:joint,'metal',6,8);
      }
    }
  }
  hallShell(d);
  relayBays(d,mark);
  relayFittings(d,sign);
  serviceAisles(d,mark);
  returnLine(d);
  stationFittings(d,mark,sign);
  stationJunctions(d);
  d.finish();
}

// Inspection ladder on the service side of each drum. The guard closes
// over the lower rungs during operation. At the top a spring gate closes
// into the rail, with the two uprights fixed to the deck rim.
function inspectionAccess(d,{angle,box,bolt,point},x,z) {
  const half=.122;
  for(const y of [6.75,7.22]) {
    const g = new THREE.TorusGeometry(2.85,.04,6,46,2*pi-2*half);
    g.rotateZ(pi/2-angle+half).rotateX(pi/2);
    d.add(g.translate(x,y,z),caution);
    box(0,y,2.784,.672,.058,.063,0xe8bf58);
    box(-.337,y,2.813,.118,.146,.131,iron);
  }
  for(const a of sides) {
    const u=.247*a;
    box(.346*a,6.692,2.829,.073,1.126,.078,caution);
    box(u,3.552,3.066,.055,5.367,.084,zinc,0,'metal');
    d.rod(point(u,6.163,3.066),point(.346*a,6.72,2.828),.033,caution,'paint',7);
    for(const y of [.952,3.573,5.699]) {
      box(u,y,2.683,.064,.078,.826,iron);
      bolt(u,y,3.108,.023);
    }
  }
  for(let i=0;i<18;i++) {
    box(0,6.165-.283*i,3.063,.447,.031,.044,zinc,0,'metal');
  }
  box(0,2.146,3.127,.57,1.899,.052,0x757e7b,0,'metal');
  for(const a of sides) {
    box(.267*a,2.146,3.169,.038,1.91,.047,iron);
    box(-.292,2.146+a*.674,3.137,.061,.152,.075,zinc,0,'metal');
  }
  box(.238,1.838,3.198,.187,.076,.044,iron);
  box(.224,1.782,3.235,.074,.101,.058,brass);
  bolt(.224,1.782,3.265,.016);
}

// Drum instrument doors share the same artwork. Fit the tilting rockers
// to its scale, leaving the printed legends clear above each switch.
function switchCaps(d,{point,angle,disk},id,w=1.21,h=1.34,center=2.04,face=2.619) {
  for(let row=0; row<3; row++) for(let col=0; col<6; col++) {
    const {u,v,state,depth} = switchPosition(id,row,col);
    const x = (u-128)*w/252, y = center+(167-v)*h/332, r = face+depth;
    if(row===2) {
      disk(x,y,r-0.002,0.014,0.041,iron,'metal',10);
      const tilt = (2-state)*0.55;
      d.box(...point(x,y,r+0.022),0.027,0.067,0.029,joint,'paint',0,angle,0,tilt);
      d.box(...point(x-0.018*Math.sin(tilt),y+0.018*Math.cos(tilt),r+0.037),
        0.009,0.022,0.004,ivory,'paint',0,angle,0,tilt);
    } else {
      // Pivot just inside the bezel. Derive the lens seat from the
      // rocker angle, keeping the raised edge on the pressed switch.
      const a = state ? -0.285 : 0.285;
      d.box(...point(x,y,r+0.009),0.086,0.074,0.031,0x293338,'paint',0,angle,a);
      const lens = state===1?0xffad40:state===2?0x82eab0:0x6b7168;
      d.box(...point(x,y+0.016*Math.cos(a)-0.016*Math.sin(a),
        r+0.009+0.016*Math.sin(a)+0.016*Math.cos(a)),
        0.061,0.017,0.004,lens,state===1||state===2?'light':'paint',0,angle,a);
    }
  }
}

// Recessed banks on the four cross-passages. Local positive u is the
// viewer's right on both sides of the plant. Faces align with the original
// switchboard, the underlying painted door and the valve spine respectively.
function relayBays(d, mark) {
  for (const s of sides) {
    const yaw=-s*pi/2;
    const box=(x,y,z,depth,h,w,c)=>d.box(s*x,y,z,depth,h,w,c);
    const print=(name,x,y,z,w,h,spin=0)=>mark(name,[x*s,y,z],w,h,yaw,spin);
    for (const z of [-19,-7,7,19]) {
      const board=z+s*1.05;
      for (const k of sides) {
        const u=board+s*k*0.779;
        box(29.313,1.73,u,0.068,1.786,0.083,iron);
        for (const y of [0.928,2.51]) {
          d.bolt(29.28*s,y,u,0.024,zinc,-s,0,0);
          print('runoff',29.278,y-0.035,u,0.078,0.085);
        }
        const pipe=z+k*2.64;
        box(29.284,0.893,pipe,0.068,0.133,0.39,iron);
        print('arrow',29.249,0.893,pipe,0.205,0.118);
        print('runoff',29.309,0.535,pipe,0.673,0.667);
        mark('grease',[28.993*s,0.001,pipe],0.671,0.739,yaw,0,true);
      }
      if (z*s>0) print('scrape',29.341,2.574,board+0.209,0.774,0.114);
      if (z>13) {
        box(29.303,0.895,board,0.084,0.167,0.711,iron);
        print('hot',29.26,0.895,board,0.619,0.147);
      }
    }
  }

  // The east chiller has one removed louver. Thick leads end in the
  // gland bar. The smaller insulated conductors terminate in crimp shoes.
  const z=-20.05;
  d.box(29.302,1.748,z,0.088,1.65,1.501,joint);
  for (const y of [1.106,1.593]) d.box(29.222,y,z,0.103,0.105,1.46,zinc,'metal');
  d.box(29.222,2.378,z,.103,.105,1.46,0x586663,'powder');
  for (const k of sides) d.box(29.244,1.736,z+k*0.735,0.244,1.77,0.065,iron);
  for (let i=0;i<8;i++) {
    const a=z-0.58+i*0.165;
    const b=z-0.197+i*0.057;
    const tint=[0x6b8884,0x983e28,0xb08850,0x384856][i%4];
    d.box(29.175,2.316,b,.085,.043,.053,joint);
    d.pipe([[29.174,2.31,b],[29.155,2.191,b],[29.09-i*0.007,1.956,a],
      [29.174,1.755,a],[29.189,1.587,a]],0.023,tint,'paint',6,9);
    d.box(29.168,1.571,a,0.167,0.238,0.117,ivory);
    d.bolt(29.085,1.571,a,0.024,iron,-1,0,0);
    d.rod([29.178,1.478,a],[29.178,1.121,a],0.033,joint,'paint',6);
    d.rod([29.178,1.229,a],[29.178,1.297,a],0.037,tint,'paint',6);
  }
  // A folded filter cover over one side of the open enclosure.
  d.box(29.032,1.777,z-0.52,0.09,1.71,0.47,0x365960);
  for (const y of [1.213,2.381]) d.box(29.097,y,z-0.73,0.113,0.157,0.076,zinc,'metal');
  for (let i=0;i<7;i++) d.box(28.963,1.254+i*0.117,z-0.52,0.058,0.046,0.393,iron);
  mark('scrape',[28.986,2.177,z-0.52],0.439,0.231,-pi/2,-0.226);
  mark('runoff',[28.986,2.258,z-0.618],0.23,0.655,-pi/2);
}

// Diagonal corners have room for a bearing housing, service hatch and
// seven swept vanes behind a welded wire guard.
function coolingFan(d, { angle, point, box, disk, hoop, bolt, print }, enamel) {
  box(0, 1.86, 2.584, 1.076, 1.971, 0.432, enamel, 0.067);
  box(0, 1.177, 2.64, 1.21, 0.43, 0.535, iron, 0.031);
  box(0, 1.028, 2.739, 1.27, 0.11, 0.493, 0x888d8d);
  box(0, 0.908, 2.734, 1.23, 0.138, 0.487, iron);
  print('scrape',0.163,1.028,2.986,0.839,0.105);
  print('arrow',0,1.228,2.908,0.293,0.162);
  // Oil gathers in the joint at the front foot and wicks out over
  // the plinth. Keep the full decal within the diagonal concrete corner.
  print('grease',0,0.8408,2.956,1.102,0.43,0,true);
  box(0,0.848,2.74,1.248,0.02,0.539,joint);
  for (const s of sides) {
    // Split the contact shadow around the diagonal foot. Both lobes
    // stop at the edge of the plinth, clear of the walkway below.
    const [x,y,z] = point(s*0.24,0.843,2.97);
    d.level.blob(x,z,0.71,0.35,angle,y);
    const [sx,,sz] = point(s*0.611,y,2.722);
    d.level.blob(sx,sz,0.226,0.578,angle,y);
    box(s * 0.418, 1.644, 2.838, 0.121, 0.497, 0.122, 0x8a9094);
    bolt(s * 0.418, 1.291, 2.907, 0.05);
    print('runoff',s*0.418,1.203,2.908,0.237,0.224);
    box(s * 0.445, 2.91, 2.541, 0.12, 0.311, 0.26, iron);
    bolt(s * 0.445, 3.012, 2.67, 0.041);
  }
  const h = 2.263;
  disk(0, h, 2.58, 0.342, 0.626, 0x959a9d, 'metal', 32);
  disk(0, h, 2.923, 0.041, 0.518, joint, 'paint', 32);
  for (let i = 0; i < 12; i++) {
    const a = i * pi / 6;
    bolt(Math.cos(a) * 0.572, h + Math.sin(a) * 0.572, 2.921, 0.033);
  }
  disk(0, h, 2.966, 0.111, 0.135, caution, 'paint');
  bolt(0, h, 3.077, 0.047);
  for (const r of [0.232, 0.36, 0.49]) hoop(0, h, 3.076, r, 0.013, iron);
  for (let k = 0; k < 3; k++) {
    const dx = 0.483 * Math.cos(k * pi / 3), dy = 0.483 * Math.sin(k * pi / 3);
    d.rod(point(dx,h+dy,3.074),point(-dx,h-dy,3.074),0.012,zinc,'metal',5);
  }
  for (const s of sides) {
    d.rod(point(s * 0.49, h, 2.903), point(s * 0.49, h, 3.093), 0.023, zinc);
    d.rod(point(s * 0.23, 1.44, 2.823), point(s * 0.23, 1.635, 2.823), 0.068, brass);
  }
  return new THREE.Matrix4().makeRotationY(angle).setPosition(...point(0, h, 3.008));
}

function manifold(d, station, enamel, servicing) {
  const { point, box, disk, hoop, bolt, pipe, print, angle } = station;
  // Split risers feed the top bearing. The two slim copper tubes return
  // beneath the cut-off wheel, with common supports at the wall.
  for (const s of sides) {
    const u = s * 0.322;
    pipe([[u, 0.835, 2.666],[u, 2.572, 2.666],[u, 3.361, 2.667],
      [u, 3.66, 2.691],[u, 3.967, 2.68],[u, 4.18, 2.544],[u, 4.212, 2.212]],
      0.143, s < 0 ? brass : zinc);
    for (const y of [1.09, 1.169, 2.99, 3.069]) {
      d.rod(point(u, y, 2.666), point(u, y + 0.061, 2.666), 0.21, iron, 'paint');
    }
    for (const y of [1.237, 3.136]) for (let k = 0; k < 6; k++) {
      d.bolt(...point(u + 0.177 * Math.cos(k*pi/3), y-0.008, 2.666 + 0.177 * Math.sin(k*pi/3)), 0.025, zinc, 0, 1, 0);
    }
    // Packing and flanged sockets embed in the plinth. The drips land
    // at the perimeter, outside the two anchor pads.
    d.rod(point(u,0.837,2.666),point(u,0.897,2.666),0.221,iron,'paint',12);
    d.rod(point(u,0.892,2.666),point(u,0.964,2.666),0.172,s<0?0x83603b:0x8f8d7b,'metal',10,0.151);
    print('grease',u,0.8403,2.745,0.525,0.651,s*0.06,true);
    for (const k of sides) d.bolt(...point(u+0.13*k,0.895,2.804),0.024,brass,0,1,0);
    const x = s * 0.065;
    d.rod(point(x,0.839,2.81),point(x,0.924,2.81),0.064,brass,'metal',6);
    d.rod(point(x,0.923,2.81),point(x,0.942,2.81),0.059,joint,'paint',8);
    pipe([[x, 0.837, 2.81],[x, 1.24, 2.81],[x, 1.49, 2.898],
      [x, 1.642, 2.913],[x, 1.775, 2.863]], 0.041, brass);
  }
  for (const y of [1.45, 2.771, 3.564]) {
    box(0, y, 2.578, 1.052, 0.174, 0.499, enamel, 0.033);
    for (const s of sides) {
      bolt(s*0.43, y, 2.827);
      print('runoff',s*0.43,y-0.021,2.828,0.116,0.065);
    }
    if (y<2) print('scrape',-0.225,y+0.014,2.828,0.338,0.079);
  }
  print('hot',0,2.771,2.828,0.41,0.097);
  box(0, 1.917, 2.651, 0.914, 0.411, 0.464, iron, 0.08);
  for (const s of sides) {
    bolt(s*0.352,1.917,2.882,0.049);
    // Stay on the flat seat, inside the housing's 80 mm corner radius.
    print('runoff',s*0.347,1.869,2.8835,0.059,0.142);
  }
  disk(0,1.917,2.846,0.16,0.21,brass);
  disk(0,1.917,3.004,0.038,0.139,iron);
  disk(0,1.917,3.04,0.14,0.068,zinc);
  disk(0,1.917,3.177,0.027,0.084,0x75311e,'paint');
  disk(0,1.917,3.203,0.013,0.059,zinc);
  bolt(0,1.917,3.215,0.046);
  disk(0,1.917,3.247,0.005,0.021,joint,'paint',8);
  // Rubbed-through enamel follows the grip around the handwheel. Tint the
  // actual curved surface, including the back, so it holds up in profile.
  const rim = new THREE.TorusGeometry(0.317,0.039,8,44);
  const colors = [], c = new THREE.Color(), edge=new THREE.Color(0xb69f85);
  for (let j=0;j<=8;j++) for(let i=0;i<=44;i++) {
    const a=(i%44)*pi/22, b=(j%8)*pi/4;
    const wear = Math.cos(2*a+0.5)+0.71*Math.cos(5*a-1.5)+0.72*Math.sin(b);
    const fleck = Math.sin((i%44)*62.54+(j%8)*85.35);
    c.set(oxide).multiplyScalar(0.82+fleck*0.19).lerp(edge,THREE.MathUtils.clamp(wear+fleck*0.78-1.22,0,1));
    colors.push(c.r,c.g,c.b);
  }
  rim.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(rim.rotateY(angle).translate(...point(0,1.917,3.141)),0xffffff);
  for (let k = 0; k < 3; k++) {
    const r = 0.305, dx = Math.cos(k*pi/3)*r, dy = Math.sin(k*pi/3)*r;
    d.rod(point(-dx,1.917-dy,3.141), point(dx,1.917+dy,3.141), 0.022, oxide, 'paint', 6);
  }
  disk(0,2.449,2.398,0.446,0.205,iron,'metal',24);
  disk(0,2.449,2.84,0.041,0.183,ivory,'paint',32);
  print('gauge',0,2.449,2.8814,0.332,0.332);
  hoop(0,2.449,2.883,0.176,0.022,zinc);
  const reading = servicing?10.6:8.3+1.2*Math.sin(angle);
  const a=(reading/16-0.5)*1.5*pi, u=Math.sin(a), v=Math.cos(a);
  d.rod(point(-0.038*u,2.449-0.038*v,2.895),point(0.138*u,2.449+0.138*v,2.895),0.011,oxide,'paint',5,0.003);
  disk(0,2.449,2.88,0.022,0.023,joint);
  bolt(0,2.449,2.901,0.013);
  if (servicing) repairKit(d,station);
}

function repairKit(d, { angle, point, disk, pipe, box, print }) {
  // The card hangs from a tie around the rim. Derive the hole position
  // from its tilted centre. The tie comes forward of the painted grip.
  const tilt=-0.131, u=0.327, h=1.656;
  const pin=u-0.102*Math.sin(tilt), top=h+0.102*Math.cos(tilt);
  d.box(...point(u,h,3.198),0.158,0.277,0.004,ivory,'paint',0,angle,0,tilt);
  print('ticket',u,h,3.2004,0.157,0.276,tilt);
  disk(pin,top,3.198,0.006,0.016,brass,'metal',10);
  disk(pin,top,3.203,0.004,0.009,joint,'paint',8);
  pipe([[pin,top,3.195],[0.323,1.804,3.118],[0.276,1.853,3.097],
    [0.259,1.845,3.14],[0.27,1.824,3.19],[pin,top,3.209]],0.005,zinc);

  // A shallow parts pan sits within the diagonal corner of the plinth.
  // One oil-stained wipe drapes over the rolled front lip.
  const r=3.186;
  box(0,0.846,r,0.546,0.014,0.342,0x676b67,0,'metal');
  for (const s of sides) {
    box(s*0.267,0.873,r,0.012,0.04,0.348,zinc,0,'metal');
    box(0,0.873,r+s*0.17,0.522,0.04,0.012,iron);
  }
  print('grease',0.091,0.8532,r,0.309,0.27,0,true);
  print('scrape',0.048,0.873,r+0.1762,0.366,0.036);
  for (const [x,z,s] of [[0.155,-0.067,0.035],[0.07,0.067,0.038],[0.194,0.094,0.026]]) {
    const p=point(x,0.853,r+z);
    d.rod(p,point(x,0.853+s*0.74,r+z),s,z<0?brass:zinc,'metal',6);
    d.add(new THREE.CircleGeometry(s*0.54,10).rotateX(-pi/2)
      .translate(...point(x,0.854+s*0.74,r+z)),joint);
  }
  const ring=new THREE.TorusGeometry(0.059,0.006,5,20).rotateX(-pi/2);
  d.add(ring.translate(...point(0.041,0.859,r-0.052)),joint);
  const cloth=new THREE.PlaneGeometry(0.232,0.365,16,18).rotateX(-pi/2);
  const p=cloth.attributes.position, colors=[];
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i), z=p.getZ(i)+3.264+0.013*Math.cos(x*41);
    const roll=Math.sin(42*x+0.72*Math.cos(z*24));
    const pleat=Math.sin(x*52-z*28);
    const over=Math.exp(-((z-3.356)**2)/0.00128);
    const drop=THREE.MathUtils.smoothstep(z,3.367,3.43);
    const fold=(0.012+0.008*roll+0.004*pleat)*(1-drop*0.84);
    const y=0.853-0.013*drop+0.048*over+fold;
    p.setXYZ(i,...point(x-0.124+0.009*Math.sin(22*z),y,z));
    const oil=0.47*Math.exp(-((z-3.215)**2+(x+0.039)**2)*308);
    const edge=Math.abs(x)>0.106 ? 0.6 : 1;
    colors.push(edge*(0.74-oil),edge*(0.72-oil),edge*(0.68-oil));
  }
  cloth.computeVertexNormals();
  cloth.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(cloth,0x6b9a9b);
}

function bearingPad(d,{box,bolt,print},servicing) {
  // Old impact strip and anchor plates lie against the actual 5.3 m
  // concrete face. Oil has run off the work corner and into the joint.
  box(0,0.76,2.661,5.286,0.129,0.024,0x686154,0,'metal');
  print('scrape',servicing?-1.82:0.85,0.761,2.674,1.455,0.12);
  for (const s of sides) {
    const u=s*1.12;
    box(u,0.378,2.668,0.167,0.618,0.038,iron);
    for (const h of [0.152,0.62]) bolt(u,h,2.686,0.034);
    print('runoff',u,0.447,2.688,0.161,0.355);
    print('runoff',u+s*0.126,0.427,2.651,0.323,0.543);
  }
  if (servicing) {
    print('runoff',-2.115,0.373,2.651,0.818,0.672);
    print('runoff',-2.24,0.517,2.651,0.247,0.373);
    print('grease',-2.22,0.8408,2.249,0.67,0.737,0,true);
    print('grease',-2.157,0.001,2.995,0.948,0.64,0,true);
    d.level.decalA('oil1',new THREE.Vector3(1.52,0,-0.35),new THREE.Vector3(0,1,0),1.63,0.964,-0.327,{lift:0.002});
  }
}

// The clerestory sits above the service ducts and below the top chord.
// The outer roof ends here. Diffusing glass follows each truss bay.
function hallShell(d) {
  const pane = clerestory(d.level);
  const cool = 0x317785, rust = 0x9f462e;
  for (const s of sides) {
    const tint = s < 0 ? cool : rust;
    for (const [x,w] of highWindows) {
      const y = windowCenter;
      // The former dark backing plate became a wall when the glass
      // broke. Seat the panes in a real opening with individual steel
      // mullions and a sill spanning the full depth of the concrete.
      for (let j=0;j<8;j++) {
        const u=x+((j+0.5)/8-0.5)*w;
        const glass = new THREE.PlaneGeometry(w/8-0.055,1.555);
        if (s>0) glass.rotateY(pi);
        d.level.mesh(pane,glass.translate(u,y,14*s),{cast:false});
        if(j) d.box(u-w/16,y,14*s,.064,1.578,.126,joint);
      }
      d.box(x,y-.461,s*14,w,.058,.098,iron);
      for(const k of sides) {
        d.box(x+k*w/2,y,s*14,.089,1.583,.875,iron);
        d.box(x,y+k*.846,s*14,w+.19,.141,.948,zinc,'metal');
      }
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
    }
  }
}

// Project small floor inlays on one face only. The deck underneath stays
// walkable, so there are no tiny raised steps at crossings.
function serviceAisles(d,mark) {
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
    // The frames cast a narrow dark line between grating panels.
    // Paint only the top of each slat over the solid trench backing.
    for(let i=0;i<20;i++) {
      const u=i*1.48*s;
      // Both halves of the trench share one centre frame.
      for(let j=(s<0 && i===0 ? 1 : 0);j<11;j++)
        strip(u+j*1.48*s/11,-22.11,j?0.023:0.05,0.66,j?0x818583:zinc,0,0.02);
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
    for(const t of s<0 ? [-9,9] : [0]) {
      const width=3.056;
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
    d.box(x,4.329,-8.38,0.373,0.491,0.026,brass,'paint',0.008);
    d.box(x,4.328,-8.396,0.323,0.442,0.007,ivory,'paint',0,0,0,0.049);
    d.box(x,4.331,-8.402,0.321,0.44,0.006,ivory);
    mark('log',[x,4.331,-8.4053],0.321,0.44,pi);
    d.box(x,4.546,-8.414,0.144,0.045,0.02,iron,'metal');
    d.rod([x-0.084,4.541,-8.424],[x+0.084,4.541,-8.424],0.01,zinc,'metal',8);
    for (const s of sides) d.bolt(x+0.052*s,4.555,-8.425,0.008,brass,0,0,-1);
    // Pencil retained by a sprung clip, and a dog-eared carbon copy.
    d.rod([x-0.17,4.273,-8.405],[x-0.17,4.451,-8.405],0.008,caution,'paint',6);
    d.rod([x-0.17,4.273,-8.405],[x-0.17,4.251,-8.405],0.008,ivory,'paint',6,0.001);
    d.box(x-0.17,4.4,-8.407,0.027,0.026,0.036,iron,'metal');
    if (x<0) {
      d.box(x,4.278,-8.407,0.248,0.126,0.003,ivory,'paint',0,0,0,0.097);
      mark('note',[x,4.278,-8.409],0.247,0.125,pi,-0.097);
    }
    mark('scrape',[x-0.2,4.6595,-8.3],0.42,0.018,pi,0,true);
    mark('scrape',[x+0.11,4.62,-8.3395],0.43,0.018,pi);
  }
  // Coiled test lead on a bent rail hook. Secure the loose tail with
  // tape where it leaves the coil. The plug stays above the kickboard.
  const x=6.296;
  d.pipe([[x,4.548,-8.246],[x,4.674,-8.246],[x,4.674,-8.361],[x,4.52,-8.413],
    [x,4.52,-8.492],[x,4.562,-8.51]],0.013,zinc,'metal',6,14);
  for (let j=-1;j<=1;j++) {
    const g=new THREE.TorusGeometry(0.173+j*0.008,0.012,5,24).scale(1,1.42,1);
    d.add(g.rotateZ(0.062*j).translate(x,4.302-j*0.011,-8.45-j*0.023),joint);
  }
  d.box(x+0.171,4.3,-8.45,0.049,0.04,0.079,caution);
  d.pipe([[x+0.17,4.31,-8.465],[x+0.186,4.172,-8.48],[x+0.157,4.063,-8.488],
    [x+0.106,3.973,-8.482]],0.011,joint,'paint',6,9);
  d.rod([x+0.108,3.98,-8.482],[x+0.082,3.914,-8.482],0.028,oxide,'paint',8);
  d.rod([x+0.083,3.918,-8.482],[x+0.075,3.896,-8.482],0.022,iron,'metal',8);
}

// The red tunnel carries the return line. Collars break up uninterrupted
// runs. Steam cuts across the ceiling in pairs of lower-diameter tubes.
function returnLine(d) {
  for(const s of sides) {
    // The paired return lines drop back into the wall below each fan.
    // Keep the elbows inside the concrete plinth's footprint in plan,
    // with visible unions where the pipes pass through the casing.
    for(const a of sides) {
      const point = (r,y,u) => [6.5*s+a*r,y,20+2.23*s+u];
      for(const y of [.91,1.23]) for(const j of sides) {
        const u=j<0?-1.64:1.728;
        const at=(r,d)=>point(r,y,u+j*d);
        d.pipe([at(.88,-.017),at(.875,.036),at(.844,.072),
          at(.795,.086),at(.748,.086)],.066,zinc,'metal',8,7);
        d.rod(at(.745,.086),at(.786,.086),.106,iron,'metal',8);
      }
    }
    for(const u of [4.33,9.39,15.67,20.02,26.37,28.33]) {
      const x = u*s, dz = boilerOffset(x);
      d.box(x,1.385,25.944+dz,0.333,2.76,0.213,iron);
      for(const y of [0.244,2.505]) d.box(x,y,25.653+dz,0.176,0.119,0.662,zinc,'metal');
      d.box(x,1.374,25.355+dz,0.052,2.369,0.042,iron);
    }
    for(const y of [0.64,1.35,2.06]) {
      for(const i of [0.76,4.33,9.39,15.67,20.02,26.37,28.33]) {
        const x=i*s, dz = boilerOffset(x);
        d.rod([x-0.086,y,25.65+dz],[x+0.086,y,25.65+dz],0.31,y>1?zinc:brass,'metal',10);
        d.box(x,y,25.336+dz,0.092,0.25,0.056,y>1?oxide:caution);
      }
    }
    for(const z of [16.59,17.38,22.61,23.4]) {
      for(const i of [3.58,11.34,14.67,19.71,28.13]) {
        if(i===19.71 && (s<0 || z<19)) continue; // Inside pump house
        const x=i*s;
        d.rod([x-0.06,4.51,z],[x+0.06,4.51,z],0.348,z<19?zinc:brass,'paint',12);
      }
    }
    for(const x of [3*s,12*s,23*s]) {
      d.box(x,5.375,20,0.582,0.286,10.99,iron);
      for (const z of [16.99,23]) {
        d.box(x,4.046,z,0.25,0.148,2.08,iron);
        // Each hot line has a separate sliding shoe on the crossbar.
        for(const offset of z<20?[.39,-.39]:[.4,-.4]) {
          d.box(x,4.166,z+offset,0.192,0.116,0.21,brass,'metal');
        }
        for(const side of sides) d.box(x,4.569,z+0.936*side,0.138,1.138,0.141,brass);
      }
    }
    for(const x of [2*s,12*s,24*s]) {
      const dz = boilerOffset(x);
      for(const t of sides) {
        const u=x+0.561*t;
        d.pipe([[u,2.1,24.74+dz],[u,2.74,24.74+dz],[u+0.29*t,3.03,24.74+dz],
          [u+0.29*t,3.13,25.67+dz],[u+0.29*t,3.41,26+dz]],0.083,t>0?brass:iron,'metal',7,12);
        d.box(u,2.28,24.74+dz,0.245,0.157,0.235,joint);
        d.box(x+t*0.822,1.119,23.82+dz,0.12,2.32,0.137,oxide);
      }
      d.box(x,2.27,24.455+dz,1.896,0.075,1.293,zinc,'metal');
      for(let i=0;i<2;i++) d.box(x,0.131+i*0.123,23.804+dz,1.497,0.063,0.093,iron);
    }
    // Vertical coolant manifolds in the outdoor aisle connect the top tanks
    // to the recessed filters. Preserve existing face labels and valves.
    for(const {x,z,flanks} of coldUnits(s)) {
      for(const k of flanks) {
        const face=x+1.47*k;
        for(const t of sides) {
          const u=z+t*0.81;
          d.rod([face,0.88,u],[face,2.805,u],0.081,brass,'metal',8);
          for(const y of [1.23,2.52]) d.box(face,y,u,0.213,0.129,0.227,iron);
        }
        d.box(face,2.804,z,0.224,0.176,2.119,iron);
        d.box(face,3.366,z,0.139,0.57,2.214,joint);
        for(let i=0;i<8;i++) d.box(x+1.557*k,3.12+0.07*i,z,0.12,0.032,2.149,
          i===0?0x69625a:0x828788,'metal',0,0,0,-0.18*k);
      }
    }
  }
}
