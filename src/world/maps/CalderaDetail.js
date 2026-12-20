// A separate visual layer over the cylinders used for collision and the
// visibility bake. All low fittings sit on the existing 5.3 m square plinth.
import { boilerOffset, coldUnits, highWindows, windowCenter } from './CalderaBulkheads.js';
import { relayFittings } from './CalderaRelays.js';
import * as THREE from 'three';
import { drumPanel, switchPosition } from './CalderaPrint.js';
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

export function* dressGenerators(level, mark, sign) {
  const d = new StationDetail(level);
  const coolers = [];
  for (const side of sides) {
    yield;
    const x = side * 5, z = side * 2;
    const enamel = side < 0 ? 0x387780 : 0x356683;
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

    jacket(d,station,x,z,side,enamel);
    inspectionAccess(d,station,x,z,side);
    // A flanged collar closes the penetration at the skylight edge.
    d.rod([x,11.945,z],[x,12.54,z],1.061,iron,'metal',32);
    d.rod([x,11.792,z],[x,11.951,z],.938,zinc,'metal',32);
    for (const y of [8.34, 10.61]) {
      d.rod([x,y-.043,z],[x,y+.042,z],1.073,zinc,'metal',48);
      for (let j = 0; j < 12; j++) {
        const { point } = station(j * pi / 6);
        d.bolt(...point(0, y + .042, .97), .026, iron, 0, 1, 0);
      }
    }

    yield;
    {
      const control=station(-side*pi/2);
      // Enclose the old indicator plate with a gasket, door hinges,
      // overhanging lamp hood and a gland plate for the incoming cables.
      const { box, bolt, pipe, print } = control;
      switchCaps(d,control,side>0?3:0);
      box(0,1.6,2.309,.52,.751,.115,iron);
      box(0,1.6,2.47,.616,.914,.25,enamel,.013);
      box(0,drumPanel.y,2.598,.388,.494,.017,joint);
      box(0,2.06,2.529,.637,.029,.251,zinc,.005,'metal');
      box(0,2.039,2.628,.366,.018,.041,0xffdfa7,0,'light');
      for (const u of sides) {
        box(u*.251,1.6,2.601,.034,.838,.023,iron);
        for (const y of [1.225,1.652,1.991]) {
          bolt(u*.251,y,2.612,.009);
          print('runoff',u*.251,y-.036,2.6127,.024,.051);
        }
      }
      // A bent 10 mm pull returns to the latch side of the enclosure.
      for (const y of [1.422,1.586]) {
        box(-.279,y,2.611,.046,.069,.033,zinc,0,'metal');
        d.rod(control.point(-.298,y-.037,2.627),control.point(-.298,y+.037,2.627),.011,iron,'metal',8);
        box(.251,y,2.618,.029,.035,.021,iron);
        print('scrape',-.276,y,2.628,.022,.041,.07);
      }
      pipe([[.251,1.422,2.623],[.251,1.422,2.662],[.251,1.44,2.672],
        [.251,1.568,2.672],[.251,1.586,2.662],[.251,1.586,2.623]],.005,brass);
      // Four glands at the top, with a saddle to support the wires
      // before they fan out beneath the bolted casing joint.
      box(0,2.656,2.377,.271,.038,.143,iron);
      for(const k of sides) bolt(k*.119,2.656,2.449,.008);
      for (let j = 0; j < 4; j++) {
        const u = j * .053 - .0795;
        d.rod(control.point(u,2.072,2.492),control.point(u,2.099,2.492),.021,zinc,'metal',6);
        pipe([[u,2.06,2.492],[u,2.191,2.492],[u,2.352,2.416],[u,3.14,2.415],
          [u+.06,3.27,2.405],[u+.21,3.4,2.396],[u+.21,3.81,2.32]],
          .014, j === 2 ? oxide : joint, 'paint');
      }
    }
    yield;
    for (const sign of sides) {
      const control = station(sign*pi/2);
      const face = station(sign > 0 ? 0 : pi);
      // The removable inspection lid carries the only serial plate.
      if(sign===-side) {
        face.box(0,1.906,2.303,.948,1.017,.145,iron);
        face.box(0,1.906,2.393,.934,1.003,.042,enamel,.008,'powder');
        for(const k of sides) for(const y of [1.457,1.906,2.355]) {
          face.bolt(k*.418,y,2.414,.013);
        }
        face.print('plate'+Number(side>0),.229,2.257,2.4147,.194,.049);
        for(const k of sides) face.bolt(.229+k*.103,2.257,2.414,.004);
        face.print('runoff',-.418,2.285,2.415,.031,.153);
      }
      for (const j of sides) {
        face.box(j * 1.92, 0.428, 2.666, 0.147, 0.758, 0.065, iron);
        for (const y of [0.2, 0.635]) face.bolt(j * 1.92, y, 2.698, 0.043);
        face.print('runoff',j*1.92,0.362,2.6987,0.14,0.514);
      }
      const fan=station(sign*pi/2+pi/4), feed=station(sign*pi/2-pi/4);
      if(sign===-side) coolers.push(coolingFan(d,fan,enamel));
      else terminals(d,fan,enamel);
      manifold(d,feed,enamel,side>0 && sign<0);
      bearingPad(d,control,side>0 && sign<0,side===sign);
    }
  }
  yield;
  fanBank(level, 'caldera-cooling', coolers, 7, 0.453, 73);
  // Cable ladders beneath the gallery and on the two switching walls.
  // Keep the centre clear beneath the deck for the long work lights.
  for (const s of sides) {
    yield;
    // The short tray clears the lock. Both ends enter the inclined walls.
    const z=s>0 ? -9.41 : -11.08, half=s>0 ? 6.48 : 11.87;
    const y=s>0 ? 3.057 : 3.021;
    for (const a of sides) {
      const edge=z+.314*a;
      d.box(0,y-.024,edge,2*half,.092,.015,zinc,'metal');
      // Pick up every fifth rung from the underside of the deck.
      for(let i=1.8; i<half; i+=3) for(const dir of sides) {
        d.box(dir*i,(y+3.19)/2,edge,.034,3.191-y,.027,iron,'metal');
      }
      if(s<0) d.box(a*11.845,3.043,z,.239,.279,.788,iron);
    }
    for (let i=-Math.floor(half/.6);i<=half/.6;i++) d.box(i*.6,y-.048,z,.04,.017,.646,iron);
    for (let k=-1;k<=1;k++) {
      const u = z+k*0.168;
      d.rod([-half,y-.017,u],[half,y-.017,u],.024,k===s?brass:joint,'paint',7);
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
        // Fan the leads out above the cabinet. The innermost lead runs
        // highest so its bend clears the two neighbouring sockets.
        const t = zz + (0.949+0.084*k)*a, y = 2.925-0.082*k;
        d.pipe([[29.398*s,2.646,t],[29.32*s,y-0.065,t],[29.32*s,y,t+0.07*a],
          [29.34*s,y,t+0.49*a],[29.47*s,y,t+0.71*a]],.015,k===0?brass:joint,'metal',6,8);
      }
    }
  }
  yield;
  hallShell(d);
  yield;
  relayBays(d,mark);
  yield;
  relayFittings(d,sign);
  yield;
  serviceAisles(d,mark);
  yield;
  returnLine(d);
  yield;
  stationFittings(d,mark,sign);
  yield;
  stationJunctions(d);
  yield;
  d.finish();
}

// Large removable covers share a horizontal flanged joint. Only four
// filtered openings exhaust air over the coils. The return pipes land
// in the unvented sectors and the outboard cover stays clear of the feet.
function jacket(d,station,x,z,side,enamel) {
  const shell = (r,y,h,color,kind='metal') => {
    const g=new THREE.CylinderGeometry(r,r,h,64,1,true);
    if(kind==='paint') {
      const uv=g.attributes.uv;
      // Unroll the scan around the machine. Start the seam at the
      // grille and take a different cut for each production batch.
      for(let j=0;j<uv.count;j++) uv.setXY(j,uv.getX(j)*6+.27*side,uv.getY(j)*h/2.43-.09*side);
      g.userData.detailUV=true;
    }
    d.add(g.translate(x,y,z),color,kind);
  };
  shell(2.316,2.449,2.586,enamel,'paint');
  shell(2.319,4.89,2.062,enamel,'powder');
  for(const y of [1.186,3.707,3.943,5.749]) d.rod([x,y-.027,z],[x,y+.027,z],2.344,enamel,'metal',48);
  for(let i=0;i<16;i++) {
    const {point,box,angle,bolt}=station(i*pi/8);
    if(i%2) {
      // Folded edges cover the vertical joints between two curved sheets.
      for(const [y,h] of [[2.443,2.526],[4.862,1.91]]) {
        box(0,y,2.321,.077,h,.027,enamel,0,'powder');
        for(const k of [-1,0,1]) bolt(0,y+k*(h*.5-.15),2.335,.014);
      }
    } else if(i%8===0 || i%8===6) {
      box(0,4.897,2.275,1.206,1.302,.127,enamel,.018,'powder');
      box(0,4.897,2.345,1.12,1.212,.018,joint);
      for(let j=0;j<13;j++) {
        d.box(...point(0,4.351+.091*j,2.37),1.105,.009,.116,0x465766,'powder',0,angle,.674);
      }
      for(const s of sides) {
        box(.565*s,4.897,2.378,.018,1.213,.082,enamel);
        for(const y of [4.333,5.462]) bolt(.583*s,y,2.339,.01);
      }
    }
    // Leave space for the ladder and the pair of terminal supports.
    if(i===(side>0?4:12) || i===(side>0?6:14)) continue;
    box(0,.901,2.42,.195,.122,.291,iron);
    d.bolt(...point(0,.965,2.512),.025,zinc,0,1,0);
  }
}

// The ladder sits in a recess in the square foundation. During service
// the shield opens onto the floor and the spring gate swings inwards.
// Stop both ends of the platform before the low steam pipes.
function inspectionAccess(d,station,x,z,side) {
  const gate=side*pi/2, angle=side>0?0:pi;
  const {box,bolt,point}=station(gate);
  const rail=0xd29b39, rim=2.93, deck=6.28;
  const ledge=(a,span,n)=>{
    const ring=(y,underside)=>{
      const g=new THREE.RingGeometry(2.378,rim,n,1,a-pi/2,span);
      g.rotateX(-pi/2);
      if(underside) {
        const index=g.index.array;
        for(let j=0;j<index.length;j+=3) [index[j+1],index[j+2]]=[index[j+2],index[j+1]];
        g.computeVertexNormals();
      }
      d.add(g.translate(x,y,z),iron,'metal');
    };
    ring(deck+.004);
    ring(6.136,true);
    for(const [y,h,c] of [[6.208,.152,iron],[6.332,.096,rail]]) {
      const g=new THREE.CylinderGeometry(rim,rim,h,n,1,true,a,span);
      d.add(g.translate(x,y,z),c);
    }
    for(const y of [6.806,7.341]) {
      const g=new THREE.TorusGeometry(2.85,y>7?.0212:.01685,7,n,span);
      g.rotateZ(a-pi/2).rotateX(-pi/2);
      d.add(g.translate(x,y,z),rail);
    }
    for(const t of [a,a+span]) {
      const {box}=station(t);
      box(0,6.21,2.65,.019,.149,.565,iron);
    }
  };
  ledge(angle+pi/8,5*pi/16,10);
  ledge(angle+9*pi/16,21*pi/16,42);
  for(let i=1;i<=15;i++) {
    if(i===4) continue;
    const p=station(angle+i*pi/8).point;
    d.rod(p(0,5.565,2.285),p(0,6.151,2.852),.034,iron,'paint',6);
    d.rod(p(0,deck,2.85),p(0,7.343,2.85),.0212,rail,'paint',8);
  }
  for(const s of sides) {
    const wall=station(angle+s*pi/8);
    const end=station(gate+s*pi/16);
    for(const y of [6.806,7.341]) {
      d.rod(wall.point(0,y,1.57),wall.point(0,y,2.85),.01685,rail,'paint',8);
      d.rod(end.point(0,y,2.85),point(.35*s,y,2.341),.01685,rail,'paint',8);
    }
    wall.box(0,6.331,2.265,.017,.096,1.32,rail);
    for(const p of [wall.point(0,deck,1.712),end.point(0,deck,2.85),point(.35*s,deck,2.341)]) {
      d.rod(p,[p[0],7.343,p[2]],.0212,rail,'paint',8);
    }
    const u=.246*s;
    box(u,3.164,2.604,.031,6.272,.049,zinc,0,'metal');
    d.rod(point(u,deck,2.604),point(.35*s,6.648,2.341),.01685,rail,'paint',8);
    for(const y of [.485,2.526,4.498,5.783]) {
      box(u,y,2.44,.026,.044,.318,iron);
      bolt(u,y,2.63,.009);
    }
    box(.266*s,1.078,2.631,.027,2.105,.061,iron);
    box(-.285,1.078+s*.798,2.649,.032,.081,.031,zinc,0,'metal');
  }
  for(let i=1;i<=22;i++) {
    const y=deck*i/22;
    d.rod(point(-.246,y,2.605),point(.246,y,2.605),.0127,zinc,'metal',10);
  }
  // The fixed landing ends 199 mm inside the top rung. The two
  // handrails turn back to a spring gate above that steel threshold.
  box(0,6.283,2.369,.631,.008,.074,iron,0,'metal');
  for(const y of [6.806,7.341]) {
    d.rod(point(-.322,y,2.341),point(.322,y,2.341),.01685,rail,'paint',8);
    box(-.332,y,2.341,.063,.077,.059,iron);
    box(.324,y,2.358,.047,.053,.035,iron);
  }
  d.rod(point(.302,6.806,2.341),point(.302,7.341,2.341),.01685,rail,'paint',8);
  box(.255,1.227,2.657,.105,.034,.021,iron);
  box(.237,1.196,2.672,.042,.059,.025,brass);
  bolt(.237,1.196,2.684,.008);
}

// Drum instrument doors share the same artwork. Fit the tilting rockers
// to its scale, leaving the printed legends clear above each switch.
function switchCaps(d,{point,angle,disk},id) {
  const {width:w,height:h,y:center}=drumPanel, face=2.619;
  for(let row=0; row<3; row++) for(let col=0; col<6; col++) {
    const {u,v,state,depth} = switchPosition(id,row,col);
    const x = (u-128)*w/252, y = center+(167-v)*h/332, r = face+depth;
    if(row===2) {
      disk(x,y,r-.002,.007,.012,iron,'metal',10);
      const tilt = (2-state)*0.55;
      d.box(...point(x,y,r+.009),.008,.019,.012,joint,'paint',0,angle,0,tilt);
      d.box(...point(x-.005*Math.sin(tilt),y+.005*Math.cos(tilt),r+.015),
        .003,.006,.001,ivory,'paint',0,angle,0,tilt);
    } else {
      // Pivot just inside the bezel. Derive the lens seat from the
      // rocker angle, keeping the raised edge on the pressed switch.
      const a = state ? -0.285 : 0.285;
      d.box(...point(x,y,r+.004),.024,.023,.012,0x293338,'paint',0,angle,a);
      const lens = state===1?0xffad40:state===2?0x82eab0:0x6b7168;
      d.box(...point(x,y+.005*Math.cos(a)-.006*Math.sin(a),
        r+.004+.005*Math.sin(a)+.006*Math.cos(a)),
        .017,.005,.001,lens,state===1||state===2?'light':'paint',0,angle,a);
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
        print('runoff',29.309,0.535,pipe,0.673,0.667);
        mark('grease',[28.993*s,0.001,pipe],0.671,0.739,yaw,0,true);
      }
      if (z*s>0) print('scrape',29.341,2.574,board+0.209,0.774,0.114);
      if (z>13) {
        box(29.303,.895,board,.084,.116,.452,iron);
        print('hot',29.26,.895,board,.395,.094);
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

// One auxiliary fan per unit faces the operating aisle. The rotor turns
// inside the intake with 20 mm radial clearance at the narrowest point.
function coolingFan(d,{angle,point,box,disk,bolt,print},enamel) {
  const h=2.263;
  box(0,h,2.321,1.146,1.149,.344,enamel,.021,'powder');
  disk(0,h,2.489,.057,.484,joint,'paint',40);
  for(const s of sides) {
    const u=s*.322;
    box(u,.866,2.724,.191,.052,.435,iron);
    box(u,1.386,2.71,.075,1.001,.115,iron);
    box(u,1.833,2.683,.14,.122,.355,enamel);
    for(const r of [2.56,2.89]) d.bolt(...point(u,.892,r),.02,zinc,0,1,0);
    for(const k of sides) bolt(s*.525,h+k*.526,2.494,.016);
    const [x,y,z]=point(u,.842,2.722);
    d.level.blob(x,z,.29,.53,angle,y);
  }
  print('grease',.335,.8408,2.751,.345,.613,0,true);
  // Rolled intake lip, inner throat and a motor on four rear stays.
  const profile=[[.52,2.478],[.52,3.016],[.544,3.028],[.544,3.081],
    [.534,3.089],[.486,3.089],[.473,3.072],[.473,2.481]];
  const shroud=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),48);
  d.add(shroud.rotateX(pi/2).rotateY(angle).translate(...point(0,h,0)),enamel,'powder');
  for(let k=0;k<4;k++) {
    const a=pi/4+k*pi/2;
    d.rod(point(0,h,2.724),point(.493*Math.cos(a),h+.493*Math.sin(a),2.724),.019,iron,'paint',6);
  }
  disk(0,h,2.697,.262,.132,iron,'paint',24);
  disk(0,h,2.935,.128,.106,0x4c575c,'metal',28);
  disk(0,h,3.058,.01,.051,joint,'paint',20);
  for(let i=0;i<12;i++) {
    const a=i*pi/6;
    bolt(Math.cos(a)*.512,h+Math.sin(a)*.512,3.089,.012);
  }
  // Fixed screen 36 mm ahead of the closest blade tip.
  print('screen',0,h,3.074,.0444,.0444);
  return new THREE.Matrix4().makeRotationY(angle).setPosition(...point(0,h,3.008));
}

// The outboard terminal box projects from the stator. Six 32 mm
// insulated leads turn on a common centre into a cleated floor entry.
// The inner bend radius is 395 mm. All six stay inside the corner.
function terminals(d,{box,bolt,point,angle},enamel) {
  const caseU=-.264;
  box(caseU,2.267,2.462,.712,1.195,.589,enamel,.016,'powder');
  box(caseU,2.267,2.758,.742,1.219,.01,joint);
  box(caseU,2.267,2.778,.754,1.243,.035,enamel,.008,'powder');
  for(const s of sides) {
    for(const y of [1.694,2.267,2.84]) bolt(caseU+.337*s,y,2.795,.012);
    const u=caseU+.247*s;
    box(u,1.648,2.482,.066,.062,.49,iron);
    box(u,1.23,2.546,.056,.797,.053,iron);
    box(u,.857,2.546,.139,.036,.184,iron);
    for(const k of sides) d.bolt(...point(u,.875,2.546+.059*k),.013,zinc,0,1,0);
  }
  const R=2.585, turn=1.882, cleat=.7915, jacket=0x73382c;
  // The glands seat in the side wall of the cabinet, behind its
  // front cover. Stagger the two rows to clear the compression nuts.
  box(.098,2.475,R,.026,.545,.187,enamel,0,'powder');
  for(const k of sides) for(const s of sides) {
    d.bolt(...point(.111,2.475+k*.246,R+s*.071),.008,zinc,Math.cos(angle),0,-Math.sin(angle));
  }
  box(cleat,.855,R,.524,.032,.172,iron);
  for(const s of sides) box(cleat+.236*s,1.265,R-.078,.032,.834,.041,zinc,0,'metal');
  for(const y of [1.104,1.647]) {
    for(const k of [-1,0,1]) box(cleat,y,R+k*.062,.506,.039,.034,iron);
    for(const s of sides) {
      box(cleat+.236*s,y,R,.033,.031,.124,iron);
      bolt(cleat+.236*s,y,R+.079,.009);
    }
  }
  for(let i=0;i<6;i++) {
    const r=.79-i*.079, h=turn+r, u=.199+r, row=R+(i%2 ? .04 : -.04);
    d.rod(point(.107,h,row),point(.149,h,row),.033,zinc,'metal',6);
    d.rod(point(.146,h,row),point(.171,h,row),.023,joint,'paint',10);
    d.rod(point(.168,h,row),point(.202,h,row),.016,jacket,'powder',8);
    const bend=new THREE.TorusGeometry(r,.016,8,14,pi/2);
    d.add(bend.rotateY(angle).translate(...point(.199,turn,row)),jacket,'powder');
    d.rod(point(u,.865,row),point(u,turn+.003,row),.016,jacket,'powder',8);
    d.rod(point(u,.87,row),point(u,.903,row),.031,zinc,'metal',6);
    d.rod(point(u,.893,row),point(u,.93,row),.022,joint,'paint',8);
  }
}

function manifold(d, station, enamel, servicing) {
  const { point, box, disk, hoop, bolt, pipe, print, angle } = station;
  // Split risers feed the top bearing. The two slim copper tubes return
  // beneath the cut-off wheel, with common supports at the wall.
  for (const s of sides) {
    const u = s * 0.322;
    pipe([[u, 0.835, 2.666],[u, 2.572, 2.666],[u, 3.361, 2.667],
      [u, 3.66, 2.691],[u, 3.967, 2.68],[u, 4.18, 2.544],[u, 4.212, 2.212]],
      0.092, s < 0 ? brass : zinc);
    for (const y of [1.09, 1.169, 2.99, 3.069]) {
      d.rod(point(u, y, 2.666), point(u, y + 0.061, 2.666), .149, iron, 'paint');
    }
    for (const y of [1.237, 3.136]) for (let k = 0; k < 6; k++) {
      d.bolt(...point(u + 0.121 * Math.cos(k*pi/3), y-0.008, 2.666 + 0.121 * Math.sin(k*pi/3)), .014, zinc, 0, 1, 0);
    }
    // Packing and flanged sockets embed in the plinth. The drips land
    // at the perimeter, outside the two anchor pads.
    d.rod(point(u,0.837,2.666),point(u,0.897,2.666),.159,iron,'paint',12);
    d.rod(point(u,0.892,2.666),point(u,0.964,2.666),.119,s<0?0x83603b:0x8f8d7b,'metal',10,.098);
    print('grease',u,0.8403,2.745,0.525,0.651,s*0.06,true);
    for (const k of sides) d.bolt(...point(u+.088*k,.895,2.771),.012,brass,0,1,0);
    const x = s * 0.065;
    d.rod(point(x,0.839,2.81),point(x,0.924,2.81),.029,brass,'metal',6);
    d.rod(point(x,0.923,2.81),point(x,0.942,2.81),.025,joint,'paint',8);
    pipe([[x, 0.837, 2.81],[x, 1.24, 2.81],[x, 1.49, 2.898],
      [x, 1.642, 2.913],[x, 1.775, 2.863]], .013, brass);
  }
  for (const y of [1.45, 2.771, 3.564]) {
    box(0, y, 2.578, 1.052, 0.174, 0.499, enamel, 0.033);
    for (const s of sides) {
      bolt(s*0.43, y, 2.827);
      print('runoff',s*0.43,y-0.021,2.828,0.116,0.065);
    }
    if (y<2) print('scrape',-0.225,y+0.014,2.828,0.338,0.079);
  }
  print('hot',0,2.771,2.828,.194,.046);
  box(0, 1.917, 2.651, 0.914, 0.411, 0.464, iron, 0.08);
  for (const s of sides) {
    bolt(s*0.352,1.917,2.882,0.049);
    // Stay on the flat seat, inside the housing's 80 mm corner radius.
    print('runoff',s*0.347,1.869,2.8835,0.059,0.142);
  }
  disk(0,1.917,2.846,.16,.119,brass);
  disk(0,1.917,3.004,.038,.077,iron);
  disk(0,1.917,3.04,.124,.034,zinc);
  disk(0,1.917,3.161,.018,.041,0x75311e,'paint');
  disk(0,1.917,3.177,.009,.033,zinc);
  bolt(0,1.917,3.186,.022);
  // Rubbed-through enamel follows the grip around the handwheel. Tint the
  // actual curved surface, including the back, so it holds up in profile.
  const rim = new THREE.TorusGeometry(.184,.016,8,44);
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
    const r = .183, dx = Math.cos(k*pi/3)*r, dy = Math.sin(k*pi/3)*r;
    d.rod(point(-dx,1.917-dy,3.141), point(dx,1.917+dy,3.141), .009, oxide, 'paint', 6);
  }
  // A small impulse tube carries pressure from the valve body.
  d.rod(point(0,2.11,2.814),point(0,2.301,2.814),.009,brass,'metal',8);
  disk(0,2.359,2.776,.064,.091,iron,'metal',24);
  disk(0,2.359,2.84,.015,.086,ivory,'paint',32);
  print('gauge',0,2.359,2.8555,.16,.16);
  hoop(0,2.359,2.855,.083,.005,zinc);
  const reading = servicing?10.6:8.3+1.2*Math.sin(angle);
  const a=(reading/16-0.5)*1.5*pi, u=Math.sin(a), v=Math.cos(a);
  d.rod(point(-.018*u,2.359-.018*v,2.86),point(.066*u,2.359+.066*v,2.86),.004,oxide,'paint',5,.001);
  disk(0,2.359,2.854,.011,.01,joint);
  bolt(0,2.359,2.865,.006);
  if (servicing) repairKit(d,station);
}

function repairKit(d, { angle, point, disk, pipe, box, print }) {
  // The card hangs from a tie around the rim. Derive the hole position
  // from its tilted centre. The tie comes forward of the painted grip.
  const tilt=-.131, u=.169, h=1.731;
  const pin=u-.058*Math.sin(tilt), top=h+.058*Math.cos(tilt);
  d.box(...point(u,h,3.172),.09,.157,.002,ivory,'paint',0,angle,0,tilt);
  print('ticket',u,h,3.1734,.089,.156,tilt);
  disk(pin,top,3.172,.003,.008,brass,'metal',10);
  disk(pin,top,3.174,.003,.004,joint,'paint',8);
  pipe([[pin,top,3.17],[.18,1.846,3.118],[.151,1.859,3.118],
    [.158,1.862,3.141],[.158,1.857,3.164],[pin,top,3.177]],.002,zinc);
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

function bearingPad(d,{box,bolt,print},servicing,ladder) {
  // Old impact strip and anchor plates lie against the actual 5.3 m
  // concrete face. Oil has run off the work corner and into the joint.
  if(ladder) {
    for(const k of sides) box(k*1.469,.76,2.661,2.348,.129,.024,0x686154,0,'metal');
  } else box(0,.76,2.661,5.286,.129,.024,0x686154,0,'metal');
  print('scrape',servicing?-1.82:1.28,.761,2.674,1.455,.12);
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
        strip(u+(step/2-0.128)*k,z,.028,.105,joint,0,y+0.009);
        for(const t of sides) strip(u+(step/2-0.107)*k,z+t*0.287,.022,.022,zinc,0,y+0.009);
      }
      for(let j=-4;j<=4;j++) {
        strip(u+j*0.089,z,.018,.457,joint,0,y+0.009);
        strip(u+j*0.089+.012,z,.006,.457,0x96a3aa,0,y+0.009);
      }
    }
  }
  // Six solid infill sheets between the grated bays. Keep the joints
  // on these sheets so they don't show through the slots next door.
  for(let i=-2;i<=2;i++) {
    const x=1.365*i;
    strip(x,-10,.01,3.03,joint,0,3.602);
    // At deck height the rolled edge is less than a pixel across.
    // Match the dark sheet so it won't sparkle along the whole joint.
    strip(x+.009,-10,.008,3.03,iron,0,3.602);
  }
  for(const s of sides) {
    channel(s*5,s*5.934,0,10,1.34);
    channel(s*7.998,-8.941,3.6,6,1.302);
    strip(0,-10+s*1.54,23.829,.051,caution,0,3.608);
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
        // Fasten the guide to its side flange. Keep the slide clear.
        for(const h of [1.016,3.642]) d.bolt(u+k*.071,h,s*13.409,.012,zinc,0,0,-s);
        d.rod([u,3.83,s*13.387],[u-0.44*k,4.184,s*13.387],0.098,iron,'metal',12);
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
  // The operator's A4 log and looped test leads hang together on
  // the inside of the deck rail. Each hook bears on its 42 mm tube.
  const folder=5.83;
  for(const s of sides) {
    const x=folder+.062*s;
    d.pipe([[x,4.592,-8.267],[x,4.64,-8.271],[x,4.644,-8.3],
      [x,4.64,-8.331],[x,4.587,-8.342]],.0035,zinc,'metal',5,12);
  }
  d.box(folder,4.452,-8.342,.234,.321,.006,brass,'paint',.002);
  d.box(folder,4.449,-8.346,.21,.297,.003,ivory,'paint',0,0,0,.031);
  d.box(folder,4.448,-8.348,.21,.297,.002,ivory);
  mark('log',[folder,4.448,-8.3493],.21,.297,pi);
  d.box(folder,4.593,-8.35,.095,.022,.009,iron,'metal');
  d.rod([folder-.052,4.586,-8.356],[folder+.052,4.586,-8.356],.004,zinc,'metal',8);
  for (const s of sides) d.bolt(folder+.035*s,4.598,-8.355,.004,brass,0,0,-1);
  // Pencil retained by a sprung clip and a note for the next shift.
  d.rod([folder-.11,4.387,-8.351],[folder-.11,4.544,-8.351],.0035,caution,'paint',6);
  d.rod([folder-.11,4.387,-8.351],[folder-.11,4.373,-8.351],.0035,ivory,'paint',6,.0006);
  d.box(folder-.11,4.501,-8.35,.012,.011,.014,iron,'metal');
  d.box(folder-.037,4.365,-8.351,.119,.06,.002,ivory,'paint',0,0,0,.097);
  mark('note',[folder-.037,4.365,-8.3524],.118,.059,pi,-.097);
  // Coiled 11 mm rubber cable. The loaded section rests in the
  // turned-up cradle below the inner bend of the hook.
  const x=6.296;
  d.pipe([[x,4.568,-8.264],[x,4.64,-8.269],[x,4.643,-8.3],
    [x,4.64,-8.331],[x,4.538,-8.358],[x,4.536,-8.416],
    [x,4.558,-8.423]],.005,zinc,'metal',6,18);
  for (let j=-1;j<=1;j++) {
    const g=new THREE.TorusGeometry(.127+j*.004,.0055,6,28).scale(1,1.36,1);
    d.add(g.rotateZ(.039*j).translate(x,4.368-j*.005,-8.39-j*.012),joint);
  }
  d.box(x+.127,4.367,-8.39,.024,.021,.041,caution);
  d.pipe([[x+.13,4.368,-8.4],[x+.141,4.23,-8.415],[x+.118,4.122,-8.42],
    [x+.084,4.059,-8.42]],.0055,joint,'paint',6,9);
  d.rod([x+.086,4.062,-8.42],[x+.061,4.014,-8.42],.017,oxide,'paint',8);
  d.rod([x+.063,4.017,-8.42],[x+.055,4.002,-8.42],.013,iron,'metal',8);
}

// A 132 mm tube on an 86 mm centre radius. The old interpolation through
// five control points tightened to less than the radius of the tube and
// folded the inner ring back on itself. Keep the final 14 mm straight so
// it seats inside the flange. The texture follows each radius around the
// corner, with a single longitudinal seam on the underside.
export function returnElbow(x,y,z,side,end) {
  const rings=10,n=24, scan=.86;
  const p=[],norm=[],uv=[],index=[];
  const origin=x+.19*z, across=y+.31*z;
  for(let i=0;i<=rings+1;i++) {
    const t=pi*.5*Math.min(1,i/rings),leg=i>rings?.014:0;
    const c=Math.cos(t),s=Math.sin(t);
    for(let j=0;j<=n;j++) {
      const a=j*2*pi/n-pi*.5, ca=Math.cos(a),sa=Math.sin(a);
      const r=.086+.066*ca;
      p.push(x+side*(.794+r*c-leg),y+.066*sa,z+end*r*s);
      norm.push(side*c*ca,sa,end*s*ca);
      uv.push((origin+(t-pi*.25)*r+leg)/scan,(across+.066*a)/scan);
      if(i>0 && j>0) {
        const d=i*(n+1)+j,l=d-1,b=d-n-1,h=b-1;
        if(side===end) index.push(h,b,l,l,b,d);
        else index.push(h,l,b,l,d,b);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(norm,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.userData.detailUV=true;
  return g.setIndex(index);
}

// The red tunnel carries the return line. Collars break up uninterrupted
// runs. Steam cuts across the ceiling in pairs of lower-diameter tubes.
function returnLine(d) {
  for(const s of sides) {
    // The paired returns below each fan use one finish through the
    // bend. A short sleeve covers each seam at the elbow tangent.
    for(const a of sides) {
      const point = (r,y,u) => [6.5*s+a*r,y,20+2.23*s+u];
      for(const y of [.91,1.23]) {
        d.rod(point(.88,y,-1.643),point(.88,y,1.731),.066,zinc,'metal',20);
        for(const j of sides) {
          const u=j<0?-1.64:1.728;
          const at=(r,d)=>point(r,y,u+j*d);
          d.add(returnElbow(...point(0,y,u),a,j),zinc,'metal');
          d.rod(at(.88,-.015),at(.88,.012),.071,iron,'metal',20);
          d.rod(at(.745,.086),at(.786,.086),.106,iron,'metal',24);
          for(const k of sides) d.bolt(...point(.786,y+k*.088,u+j*.086),.009,zinc,a,0,0);
        }
      }
      for(const u of [-1.48,1.54]) {
        // Back to the concrete at r=.75. The 77 mm strap radius leaves
        // 53 mm between pipe clamp and wall for the rail to bridge.
        d.box(...point(.778,1.07,u),.064,.631,.066,iron,'metal',.003);
        for(const y of [.91,1.23]) {
          d.rod(point(.88,y,u-.023),point(.88,y,u+.023),.077,brass,'metal',20);
        }
        for(const y of [.79,1.35]) d.bolt(...point(.81,y,u),.011,zinc,a,0,0);
      }
      // Only the eastern baffle carries the three large wall mains.
      // Close its rear edge into the retaining wall and let the sleeve
      // bridge the casing and concrete above and below the painted band.
      if(s>0) {
        d.box(...point(.799,1.35,3.429),.112,2.112,.69,iron,'metal',.006);
        for(const y of [.64,1.35,2.06]) {
          d.rod(point(.846,y,3.42),point(.902,y,3.42),.302,zinc,'metal',32);
          d.rod(point(.9,y,3.42),point(.938,y,3.42),.274,iron,'metal',32);
          for(const k of sides) d.bolt(...point(.902,y+k*.281,3.42),.012,iron,a,0,0);
        }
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
