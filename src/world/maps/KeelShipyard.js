import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { berthGates, deckHousing, powerUnits, screenZ, trackRuns } from './KeelLanes.js';
import { intakeOffset } from './KeelBerths.js';
import { shiftGear } from './KeelOperations.js';
import { panelGrille } from './KeelVents.js';

const sides = [-1,1], oxide = 0xa74630, amber = 0xe5a541, zinc = 0x82929d, iron = 0x28333b;
const field = new ImprovedNoise();
const variation = (x,z) => field.noise(x,z,0.331);

// A wind-scoured crown, a blue shoulder and an irregular skirt. Bury
// both ends in the support so there is no visible side seam at grazing angles.
function drift(d,x,y,z,length,width,height,alongZ=false) {
  const count = Math.max(4, Math.ceil(length*2.65)+1);
  // A deep bank spreads around each exposed rib foot. Give this shape
  // a rounded skirt. The thinner lips on beams need only three strips.
  const wide=y<.1 && width>2.3, rows=wide?7:3;
  const g = new THREE.PlaneGeometry(1,1,count,rows);
  const p = g.attributes.position, colors = [];
  const shape=wide ? [0,.14,.58,.94,.82,.43,.12,0] : [0,1,.68,0];
  for (let k=0;k<p.count;k++) {
    const i=k%(count+1), row=Math.floor(k/(count+1));
    const f=2*row/rows-1;
    const u=length*(i/count-.5)*(wide ? 1-.19*f*f : 1);
    const ripple=variation(x+u*1.76,z+row*0.82);
    const swell=variation(z-u*0.73,x+0.28);
    const end=Math.min(i,count-i,2)*0.5;
    const v=.5*f*width*(wide ? .67+.36*end+.16*swell+.17*variation(x+u*2,z+f)
      : .61+.49*end+.34*ripple+.41*swell);
    const h=height*shape[row]*Math.min(end*1.45,1)*Math.max(.17,1+.77*ripple+.8*swell);
    p.setXYZ(k,x+(alongZ ? v : u),y+h-0.016,z+(alongZ ? -u : v));
    const grain=0.87+ripple*0.37;
    colors.push(grain*0.81,grain*0.96,grain*1.03);
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// People see the bottom of the windbreaks and motor cases at arm's
// length. Curl the skirt into the ground on all four edges and darken
// the toe where slush mixes with grit. Use the same contours on both
// sides of a strip so a gust cannot fold the triangles back on themselves.
function skirt(d,x,y,z,length,width,height,alongZ=false) {
  const nx=18, nz=alongZ ? 8 : 18;
  const g=new THREE.PlaneGeometry(1,1,nx,nz), p=g.attributes.position;
  const colors=[];
  for(let i=0;i<p.count;i++) {
    const a=2*(i%(nx+1))/nx-1, b=2*Math.floor(i/(nx+1))/nz-1;
    const u=a*length*.5*(1-.125*b*b+.085*variation(x+b*3,z));
    const v=b*width*.5*(1-.136*a*a+.16*variation(z+a*3,x));
    const ripple=variation(x+2.5*u,z+2.6*v);
    // Round the four corners and keep the whole boundary below grade.
    const edge=Math.pow(a**4+b**4,.25);
    const apron=1-THREE.MathUtils.smoothstep(edge,alongZ ? .06 : .55,1);
    const h=height*apron*(.97+.41*ripple+.45*variation(x+u,z+v));
    const shade=(.22+.59*THREE.MathUtils.smoothstep(h,.006,.094))*(1+.23*ripple);
    p.setXYZ(i,x+(alongZ?v:u),y+h-.008,z+(alongZ?-u:v));
    colors.push(.86*shade,.95*shade,shade);
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// Under the cap the short tapers form clusters where melt runs off.
// One open pyramid per spike. The wide end always intersects the lip.
function fringe(d,x,y,z,length,alongZ=false) {
  const faces=[];
  for(let u=-length/2;u<length/2;u+=0.094+0.041*Math.sin(u*57.41)) {
    const n=variation(x+u*2.2,z+0.46);
    if(n<0.015) continue;
    const f=variation(z-u*5.37,x);
    const a=x+(alongZ?0:u), b=z+(alongZ?u:0);
    const r=0.018+0.011*f, h=0.061+0.167*n+0.13*f;
    if(h<0.045) continue;
    const corners=[[a-r,y,b-r],[a+r,y,b-r],[a+r,y,b+r],[a-r,y,b+r]];
    for(let i=0;i<4;i++) faces.push(...corners[i],...corners[(i+1)%4],a+0.012*f,y-h,b);
  }
  if(!faces.length) return;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(faces,3));
  g.computeVertexNormals();
  d.add(g,0xb6dcff,'stone');
}

// Twin lattice chords under a maintenance walk. The lights sit between
// truss faces, with slack in the service lines at each junction.
function gantry(d,x) {
  d.box(x,10.938,0,1.437,.063,22.16,iron,'metal');
  // Cross ties pick up the lower chords over both knees. The sheeted
  // end is closed. At the open end a self-closing gate admits a crew
  // from a mobile lifting platform during servicing.
  for(const end of sides) {
    const z=end*10.897;
    d.box(x,9.851,end*10.702,1.289,.116,.111,oxide);
    if(Math.sign(x)===end) {
      for(const y of [11.501,12.03]) d.rod([x-.672,y,z],[x+.672,y,z],y>12?.0212:.0168,amber,'paint',6);
      d.box(x,11.014,z,1.341,.126,.015,iron);
    } else {
      const u=x+end*.623;
      for(const y of [11.501,12.03]) {
        d.rod([x-.636,y,z],[x+.636,y,z],.0168,amber,'paint',6);
        d.box(u,y,z,.096,.109,.065,zinc,'metal');
      }
      for(const s of sides) d.rod([x+s*.626,11.486,z],[x+s*.626,12.042,z],.0168,amber,'paint',6);
      d.box(x-end*.649,11.843,z,.084,.084,.078,iron);
    }
  }
  for(const s of sides) {
    const a=x+s*0.584;
    d.box(a,9.83,0,.116,.095,21.59,oxide);
    d.box(a,10.84,0,.123,.141,21.59,oxide);
    for(let i=0;i<20;i++) {
      const z=(i-9.5)*1.08;
      d.box(a,10.335,z,.053,1.468,.056,oxide,'paint',0,0,i%2?.819:-.819);
    }
    const edge=x+s*0.672;
    for(const y of [11.501,12.03]) d.rod([edge,y,-10.897],[edge,y,10.897],y>12?.0212:.0168,amber,'paint',6);
    for(let k=-5;k<=5;k++) {
      d.box(edge,11.482,k*2.18,.038,1.113,.038,amber);
      if(k%2===0) d.box(a,10.32,k*2.18,.083,1.07,.069,iron);
    }
    d.box(edge,11.014,0,.015,.126,22.01,iron);
    d.box(edge,11.084,0,.049,.024,22.04,0xe0eff4,'stone');
    for (let i=0;i<3;i++) {
      const z=(i-1)*5.65;
      const drop=0.72+0.63*variation(x,z+s);
      d.pipe([[a,9.87,z-2.83],[a,9.83-drop,z-1.22],[a,9.78-drop,z+0.55],[a,9.87,z+2.83]],.011,iron,'metal',4,7);
    }
  }
}

// The clipped ends of the hull panels carry local disconnects. Their
// looms curl back into the kick plate, clear of the walking surface.
function switchbox(d,x,z,s,glands=false) {
  d.box(x,1.586,z,.126,.61,.452,iron,'metal');
  d.box(x+.066*s,1.59,z,.061,.569,.428,oxide,'powder',.014);
  d.box(x+.098*s,1.563,z,.014,.193,.294,zinc,'metal');
  for(const t of sides) {
    d.box(x+.108*s,1.566,z+t*.07,.014,.145,.113,iron,'powder');
    d.box(x+.126*s,1.563,z+t*.07,.043,.079,.04,amber,'powder',0,0,t*.35);
  }
  // A plate marks the cable entry on the berth wall. The tails must
  // turn normal to the wall before they pass through their brass glands.
  if(glands) d.box(x,.397,z+s*.096,.108,.266,.447,zinc,'metal');
  for(let i=-1;i<=1;i++) {
    const b=z+i*.128, end=b+s*.096;
    d.rod([x,1.296,b],[x,1.231,b],.031,zinc,'metal',6);
    if (glands) {
      const y=0.405+i*0.064;
      d.rod([x,y,end],[x+s*0.111,y,end],.036,iron,'metal',6);
      d.rod([x+s*0.071,y,end],[x+s*0.115,y,end],.028,amber,'paint',6);
      d.pipe([[x,1.26,b],[x+0.07*s,0.88,b],[x+0.22*s,0.53+i*0.08,end],
        [x+0.154*s,y,end],[x+0.01*s,y,end]],.018,iron,'metal',4,9);
    } else {
      d.pipe([[x,1.26,b],[x+0.043*s,0.88,b],[x+0.108*s,0.53+i*0.08,end],
        [x-0.087*s,0.36+i*0.06,end]],.018,iron,'metal',4,7);
    }
  }
}

function ridge(d,s,t) {
  const x=4.4*s,z=-21+t*3.67;
  drift(d,x,4.494,z,6.23,0.379,0.084);
  drift(d,x,3.412,z-0.14*t,6.57,0.73,0.113);
  fringe(d,x,4.465,z-t*0.184,6.28);
  // One caged marker at the end facing each stair landing.
  const a=s*6.44,b=z-.183*t, h=4.21;
  d.rod([a,h,b],[a,h,b-.03*t],.048,iron,'paint',8);
  d.rod([a,h,b-.026*t],[a,h,b-.055*t],.032,0xffcb85,'light',8,.025);
  for(const v of sides) d.box(a,h+v*.013,b-.057*t,.069,.005,.007,iron);
  d.box(a,h,b-.057*t,.005,.077,.007,iron);
  d.box(a,3.819,z-.192*t,.018,.725,.019,zinc,'metal');
}

// The path turns right at a blind wall. A single guarded task light
// serves the bend. Its sleeve goes through the snow into the ground.
function iceway(d) {
  const x=-27.92, z=-30.121;
  const tube=(a,b,r,color,kind='metal',r2=r)=>d.rod([x,a,z],[x,b,z],r,color,kind,12,r2);
  tube(-.082,.334,.036,iron);
  tube(.329,.372,.041,zinc);
  tube(.369,2.117,.024,oxide,'powder');
  for(const y of [.44,1.898]) {
    d.rod([x,y,-30.37],[x,y,z],.012,zinc,'metal',8);
    tube(y-.016,y+.016,.028,zinc);
  }
  d.box(x,1.071,z,.095,.112,.078,iron,'powder',.006);
  d.rod([x-.081,1.057,z],[x-.044,1.057,z],.015,zinc,'metal',8);
  tube(2.101,2.164,.031,iron,'metal',.076);
  tube(2.163,2.179,.077,iron);
  d.level.cyl('light',new THREE.Vector3(x,2.176,z),new THREE.Vector3(x,2.356,z),.052,12,{cast:false});
  for(let k=0;k<6;k++) {
    const a=k*Math.PI/3-Math.PI/9;
    const u=x+.066*Math.sin(a),v=z+.066*Math.cos(a);
    d.rod([u,2.17,v],[u,2.365,v],.003,zinc,'metal',6);
  }
  tube(2.353,2.376,.089,iron);
  tube(2.375,2.399,.087,oxide,'powder',.044);
  tube(2.393,2.411,.052,0xe2eff8,'stone',.041);
  // The ice projects to within 118 mm of the bulb. At 1.7 decay the
  // marker reaches 3.8 there before tint, surface angle or reflectance.
  d.level.interiorLight(x,2.265,z,0xffcd92,.10,1.35);

  // The supply comes up in conduit at the mouth of the cut. The cord
  // hangs from clips and enters the gland on the side of the mast.
  const u=-29.686, start=-23.78;
  d.rod([u,-.064,start],[u,1.086,start],.016,zinc,'metal',8);
  d.box(u,1.12,start,.105,.148,.13,iron,'powder',.009);
  d.box(u+.053,1.12,start,.012,.136,.113,oxide,'powder');
  let last=start;
  for(const p of [start,-26.67,-29.84]) {
    d.rod([-30,1.12,p],[u,1.12,p],.012,zinc,'metal',6);
    if(p===start) continue;
    d.box(u,1.12,p,.035,.055,.049,zinc,'metal');
    d.pipe([[u,1.12,last],[u,.89,(last+p)/2],[u,1.12,p]],.007,amber,'powder',6,10);
    last=p;
  }
  const lead=[[u,1.12,last],[-29.35,1.06,-30.058],[-28.66,.91,z],[x-.072,1.057,z]];
  d.pipe(lead,.007,amber,'powder',6,12);
}

export function winterYard(d,plate) {
  iceway(d);
  transferHeat(d);
  dockTracks(d);
  shiftGear(d,plate,powerUnits);
  for(const s of sides) {
    berth(d,plate,s);
    stair(d,plate,s);
    for(const i of [3.6,18]) gantry(d,i*s);
    const x=3.6*s,{z,depth}=deckHousing(s);
    skirt(d,x,3.409,z,3.23,depth+1.12,.16);
    drift(d,x,6.04,z,2.49,depth+0.03,0.13);
    drift(d,10.24*s,3.04,-1.28*s,7.45,1.101,0.14);
    drift(d,6*s,4.04,-4.27*s,8.56,1.26,0.137,true);
    switchbox(d,13.977*s,-1.28*s,s);
    for(const t of sides) {
      ridge(d,s,t);
      const u=x+t*1.16;
      fringe(d,x,6,z+t*(depth/2+0.015),2.49);
      fringe(d,x+t*1.25,6,z,depth,true);
      d.box(u,4.69,z,0.062,2.58,depth+0.042,oxide);
      for(const y of [3.59,4.74,5.81]) d.bolt(u,y,z+t*(depth/2+.019),.012,zinc,0,0,t);
      const a=10.24*s,b=-1.28*s+t*0.559;
      drift(d,a,0.012,b,7.91,1.02,0.27);
      fringe(d,a,3.022,b,7.37);
      for(const k of sides) d.box(a+3.59*k,1.51,b,0.118,2.94,0.088,oxide);
      // Snow deposited on both the sole plates and the ground around them.
      for(const i of [3.6,8.4,13.2,18]) {
        const v=i*s,q=t*8.5;
        // The upper skirt tucks into the steel cap. The sheltered foot
        // sees less snow than the flange facing out into the yard.
        const lee=variation(.38*v,q*.7)+.16*t;
        drift(d,v,.011,q,2.47+.49*lee,2.57+.37*lee,.287+.139*lee);
        drift(d,v,3.831,q,.96,.732,.118+.073*lee);
        for(const y of [0.45,2.15,3.41]) {
          // Rivets through the outer flange and the web.
          d.bolt(v+s*.469,y,q-.49*t,.019,0x967360,s,0,0);
        }
      }
      // Slotted tie plates and spikes anchoring the transfer rails.
      for(let i=2;i<=18;i+=2) {
        const v=i*s,q=t*4.5;
        d.box(v,0.022,q,0.204,0.016,0.524,0x62564b,'metal');
        for (const k of sides) d.bolt(v,.029,q+k*.19,.022,0x8b735e,0,1,0);
      }
      for(const z of berthGates) {
        const v=s*33.84,q=screenZ(z);
        skirt(d,v,0,q+1.64*t,2.9,.92,.17,true);
        fringe(d,v,4.685,q+5.84*t,0.17,true);
        // Bring the service conduit into the top of the vent box.
        d.pipe([[v,2.95,q+t*1.81],[v+s*0.117,2.49,q+t*1.89],[v+s*0.155,1.61,q+t*1.96],[v,1.18,q+t*1.46]],.016,iron,'metal',4,7);
      }
    }
  }
}

// The return line sits in a recessed heater cabinet beside the rear
// landing. Continue the wall columns across the ceiling as deck joists.
function transferHeat(d) {
  const blue=0x225165;
  for (const x of [15.52,17.39,22.97,25.76]) {
    d.box(x,4.811,27.27,.017,.232,5.55,zinc,'metal');
    d.box(x,4.68,27.27,.174,.018,5.59,iron,'metal');
    d.box(x,4.49,29.61,.071,.064,.83,iron,'metal',0,0,0.62);
  }
  // Carrier on the side of the equipment island. The unit on the far
  // wall is fed by the pair of insulated risers above the hall doorway.
  d.box(19.74,0.22,25.64,3.042,0.42,0.148,iron,'metal');
  d.box(19.74,4.39,25.67,3.072,0.293,0.177,blue);
  for(const z of [25.42,26]) {
    d.rod([14.17,3.51,z],[14.33,3.51,z],.139,iron,'metal',10);
    d.rod([14.256,3.51,z],[14.365,3.51,z],.11,zinc,'metal',10);
  }
  const mid=27.16;
  d.box(14.223,1.78,mid,0.156,2.73,3.02,blue);
  d.box(14.301,1.76,mid,0.071,2.34,2.66,iron,'metal');
  d.box(14.318,3.106,mid,0.18,0.16,3.047,oxide);
  for (const z of [25.82,28.5]) {
    d.box(14.347,1.78,z,0.153,2.39,.083,oxide);
    for (const y of [0.8,1.78,2.76]) d.bolt(14.422,y,z,.014,zinc,1,0,0);
  }
  for (const y of [0.83,2.69]) {
    d.rod([14.39,y,25.96],[14.39,y,28.36],.057,zinc,'metal',8);
    for (const z of [26.07,28.19])
      d.rod([14.39,y,z],[14.39,y,z+.064],.073,iron,'metal',8);
  }
  for (let i=0;i<13;i++) {
    const z=26.27+i*0.147;
    d.rod([14.388,0.86,z],[14.388,2.65,z],.024,0x8e8574,'metal',6);
  }
  for(const y of [1.23,2.34]) d.box(14.414,y,mid,.046,.031,2.74,iron,'metal');
  // Keep the blind end of the cabinet visible from the tight turn.
  d.box(14.34,3.976,27.79,.284,.088,1.233,blue);
  d.box(14.414,3.92,27.79,.093,.028,1.098,0xffdbac,'light');
}

// Heat and power meet the air handler on the other side of the
// standpipe. Seat the shutter blades inside a bolted two-piece frame.
// The larger insulated steam line needs clearance behind a 280 mm flange.
const feedRadius = s => s<0 ? .108 : .067;
const feedOffset = s => s<0 ? .235 : .177;
function airHandler(d,s) {
  const x=36.92*s,z=intakeOffset*s;
  const blue=0x2c586c;
  d.box(x,1.81,z,0.128,3.57,3.65,blue);
  d.box(x+s*0.082,0.28,z,0.166,0.554,3.7,iron);
  d.box(x+s*0.079,2.21,z,0.103,2.05,2.74,0x13191e,'paint');
  for (const t of sides) {
    d.box(x+s*.124,1.79,z+1.381*t,.12,3.49,.047,zinc,'metal');
    d.box(x+s*.115,2.21+t*1.053,z,.147,.053,2.807,zinc,'metal');
    for (const y of [0.69,1.68,2.73,3.47]) d.bolt(x+s*0.183,y,z+1.381*t,.012,iron,s,0,0);
  }
  panelGrille(d,x+s*.1305,2.21,z,s,0,2.687,24,.083,0x8f9da4);
  for (const t of sides) for(let k=-2;k<=2;k++)
    d.bolt(x+s*0.186,2.21+t*1.053,z+.541*k,.011,0x584b3f,s,0,0);
  d.box(x+s*.232,2.21,z,.024,2.066,.021,blue);
  const a=x+s*feedOffset(s), radius=feedRadius(s);
  d.pipe([[a,3.87,s*.14],[a,3.87,s*1.22],[a,3.87,s*2.15],
    [a,3.76,s*2.35],[a,3.51,z]],radius,zinc,'metal',10,12);
  d.box(x+s*.118,3.5,z,.391,.179,.478,iron,'metal');
  for(const k of [.88,1.93]) d.rod([a,3.87,k*s],[a,3.87,(k+.067)*s],radius+.019,iron,'metal',8);
}

// Flanged stop valve. The casting sits between two gasketed joints. A
// tap above the valve supplies a gauge where it can be read past the rim.
function stopValve(d,plate,a,s,z) {
  const brass=0xb0804d, casting=0x796655;
  const across=(u,v,y,b,r,c,n=10,r2=r) =>
    d.rod([a+s*u,y,b],[a+s*v,y,b],r,c,'metal',n,r2);
  for (const t of sides) {
    const y=1.49+t*0.167;
    d.rod([a,y,z],[a,1.49,z],0.09,casting,'metal',12,0.131);
    // NPS 6 Class 150. Two 25.5 mm faces sandwich the compressed gasket.
    d.rod([a,y-.002,z],[a,y+.002,z],.108,iron,'metal',16);
    for(const side of sides)
      d.rod([a,y+side*.0015,z],[a,y+side*.027,z],.14,casting,'metal',20);
    for(let i=0;i<8;i++) {
      const angle=(i+.5)*Math.PI/4;
      const x=a+.12065*Math.cos(angle), b=z+.12065*Math.sin(angle);
      d.rod([x,y-.05,b],[x,y+.05,b],.009525,zinc,'metal',6);
      for(const side of sides)
        d.rod([x,y+side*.026,b],[x,y+side*.044,b],.0183,brass,'metal',6);
    }
  }
  across(0.066,0.132,1.49,z,0.089,casting,10,0.071);
  across(0.118,0.147,1.49,z,0.09,zinc);
  across(.147,.222,1.49,z,.016,brass,8);
  const x=a+s*0.211;
  d.add(new THREE.TorusGeometry(0.127,0.013,7,28).rotateY(s*Math.PI/2)
    .translate(x,1.49,z),0xb72e1e,'powder');
  for(let i=0;i<6;i++) {
    const angle=i*Math.PI/3+.21;
    d.rod([x,1.49,z],[x,1.49+.125*Math.cos(angle),z+.125*Math.sin(angle)],
      .011,0xb72e1e,'powder',7,.006);
  }
  across(.199,.218,1.49,z,.026,oxide,14);
  d.bolt(x+.006*s,1.49,z,.021,casting,s,0,0);

  // The NS 100 gauge has a 101 mm rolled rim on a 99 mm case. The
  // half-inch inlet sits 15.5 mm forward of the back, 87 mm below centre.
  const b=z-.226*s, y=2.025, tap=a+s*.019;
  d.pipe([[tap,1.776,z],[tap,1.776,b+s*.036],[tap,1.815,b],[tap,y-.082,b]],.008,brass,'metal',7,20);
  d.rod([tap,y-.099,b],[tap,y-.079,b],.014,brass,'metal',6);
  d.rod([tap,y-.087,b],[tap,y-.046,b],.022/Math.sqrt(3),zinc,'metal',6);
  across(.0035,.04,y,b,.0495,iron,40);
  const bezel=new THREE.LatheGeometry([
    [.0495,.037],[.0505,.041],[.0505,.049],[.048,.053],[.045,.053],[.0438,.05],[.0438,.042],
  ].map(([r,h])=>new THREE.Vector2(r,h)),40);
  d.add(bezel.rotateZ(-s*Math.PI/2).translate(a,y,b),0x939994,'metal');
  d.rod([a+s*.037,y,b],[a+s*.043,y,b],.0445,0xf6f0df,'powder',40);
  plate('pressure',a+s*.0445,y,b,.09,s*Math.PI/2);
  const needle=a+s*.0485;
  d.rod([needle,y,b],[needle,y+.027,b-s*.027],.00115,iron,'metal',6,.00049);
  // The broad end is a flattened counterweight, clear of the scale.
  d.rod([needle,y,b],[needle,y-.012,b+s*.012],.0012,iron,'metal',5,.0048)
    .translate(-needle,0,0).scale(.24,1,1).translate(needle,0,0);
  across(.042,.051,y,b,.0039,iron,12);
  across(.051,.052,y,b,.0026,zinc,10);
}

// A fixed DN25 reel. The feed enters the back of the swivel so the
// pressed disc can revolve without winding the inlet around its shaft.
function hoseReel(d,wall,z) {
  const red=0xb63222, hose=0x1e2025, y=1.534, a=wall-.146;
  // The mounting plate spans the two corrugations. The right end carries
  // the nozzle spring clip, clear of the path of the outer rim.
  d.box(wall-.0685,1.53,z+.124,.008,.258,.584,iron,'metal');
  for(const t of sides) for(const u of [-.079,.36])
    d.bolt(wall-.072,1.53+t*.097,z+u,.008,zinc,-1,0,0);
  d.rod([wall-.071,y,z],[a-.006,y,z],.044,zinc,'metal',14);
  const inlet=wall-.109;
  d.rod([inlet,1.04,z],[inlet,y,z],.0167,zinc,'metal',10);
  d.rod([wall-.021,1.04,z],[inlet-.017,1.04,z],.024,iron,'metal',10);
  d.rod([inlet,1.098,z],[inlet,1.172,z],.027,0xab8759,'metal',8);
  d.rod([inlet,1.137,z],[inlet-.054,1.137,z],.012,zinc,'metal',8);
  d.box(inlet-.055,1.175,z,.009,.103,.016,red,'powder');

  d.rod([a,y,z],[a-.006,y,z],.271,red,'powder',40);
  d.rod([a-.005,y,z],[a-.137,y,z],.218,hose,'powder',28);
  for(const t of [-.048,-.016,.016,.048])
    d.add(new THREE.TorusGeometry(.229,.016,6,28)
      .rotateY(Math.PI/2).translate(a-.073+t,y,z),hose,'powder');

  // Rolled lip and two concentric pressed shoulders on one 550 mm face.
  const disc=new THREE.LatheGeometry([
    [.073,.136],[.27,.136],[.275,.139],[.275,.144],[.271,.148],
    [.254,.148],[.241,.143],[.229,.142],[.178,.142],[.169,.147],
    [.163,.149],[.112,.149],[.104,.155],[.096,.156],[.071,.156],
  ].map(([r,h])=>new THREE.Vector2(r,h)),40);
  d.add(disc.rotateZ(Math.PI/2).translate(a,y,z),red,'powder');
  d.rod([a-.141,y,z],[a-.16,y,z],.078,iron,'metal',28);
  d.rod([a-.158,y,z],[a-.168,y,z],.019,zinc,'metal',8);
  for(let i=0;i<5;i++) {
    const angle=i*2*Math.PI/5;
    d.bolt(a-.159,y+.063*Math.cos(angle),z+.063*Math.sin(angle),.005,zinc,-1,0,0);
  }

  // The last turn leaves tangentially, then hangs below the clamped jet.
  const b=z+.34, grip=a-.074, tail=grip-.047;
  d.pipe([[tail,1.414,z+.195],[tail,1.262,z+.101],[tail+.009,1.186,z+.082],
    [tail+.024,1.113,z+.111],[grip-.01,1.07,z+.176],[grip,1.072,z+.254],
    [grip,1.12,z+.316],[grip,1.194,b],[grip,1.477,b]],.016,hose,'powder',8,44);
  d.box(wall-.143,1.528,b,.147,.019,.041,iron,'metal');
  d.rod([grip,1.459,b],[grip,1.491,b],.0195,zinc,'metal',12);
  d.rod([grip,1.487,b],[grip,1.589,b],.019,red,'powder',12);
  d.rod([grip,1.522,b],[grip,1.534,b],.022,zinc,'metal',12);
  d.rod([grip,1.587,b],[grip,1.612,b],.0195,0xbb9459,'metal',12,.013);
  d.rod([grip,1.611,b],[grip,1.613,b],.009,hose,'powder',10);
}

// Scraped snow breaks into a low, dirty apron at the foot of each wall.
// The buried edge sits against the kick plate. Each lump fades toward
// the wet concrete at its base, leaving the broken upper face pale.
function berthSnow(d,s,from,to) {
  const steps=Math.ceil((to-from)*9);
  const g=new THREE.PlaneGeometry(1,1,steps,4), p=g.attributes.position, colors=[];
  for(let j=0;j<p.count;j++) {
    const i=j%(steps+1), k=Math.floor(j/(steps+1));
    const z=from+(to-from)*i/steps;
    const grit=variation(z*4.2,s*1.26+k*1.41);
    // Wind pushes a little snow past each jamb. Heat from the steam
    // line clears the centre of the room before the rest of the slab.
    const spill=1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(z)-6.4),2.17,3.89);
    const pile=Math.max(0,0.52+variation(s*1.533,z*1.65))*spill;
    const apron=(0.19+pile*0.54)*(1+grit*0.23);
    const rise=(0.13+grit*0.09)*pile*[1.45,1.21,0.87,0.45,0][k];
    const y=Math.min(i,steps-i,1)*rise-0.012;
    p.setXYZ(j,s*(36.88+apron*k*0.25),y,z);
    const c=Math.min(1,0.15+4.52*rise+0.22*grit);
    colors.push(c,c*0.98,c*(0.91+rise));
  }
  // Keep the winding facing up on opposite sides of the dock.
  if(s>0) {
    const index=g.index.array;
    for(let i=0;i<index.length;i+=3) [index[i],index[i+2]]=[index[i+2],index[i]];
  }
  g.computeVertexNormals();
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  d.add(g,0xffffff,'stone');
}

// Worn heel and paired chevrons in the thin layer of grit. The tracks
// curve across the room and turn out through the open ends of both gates.
function crewTracks(d,s) {
  for(let i=0;i<25;i++) {
    const side=i%2 ? 1 : -1;
    const t=Math.PI*(i-12)/25;
    const grain=variation(i*.86,s*1.315);
    if(grain<-.24) continue;
    // Alternate across the path normal, even as it turns through the gate.
    const tangent=Math.atan2(-s*3.28*Math.sin(t),6.34*Math.cos(t));
    const x=s*(36.97+3.28*Math.cos(t)+.18*grain)+side*.134*Math.cos(tangent);
    const z=6.34*Math.sin(t)+.13*Math.sin(1.21*i)-side*.134*Math.sin(tangent);
    const yaw=tangent+.13*side+.36*grain;
    boot(d,x,.0108,z,yaw,i,grain,false);
  }
}

// The outer prints follow continuous curves between the actual openings.
// Sample by arc length so each stride spans the same distance on a bend.
function dockTracks(d) {
  for(const [y,path] of trackRuns) {
    const track=new THREE.CatmullRomCurve3(path.map(([x,z])=>new THREE.Vector3(x,y,z)));
    const count=Math.floor(track.getLength()/.647);
    for(let i=0;i<count;i++) {
      const t=(i+.5)/count, p=track.getPointAt(t), v=track.getTangentAt(t);
      const grain=variation(p.x*2.29,p.z*1.84);
      if(grain<-.08) continue;
      const side=i%2?1:-1, step=side*(.114+grain*.041);
      const x=p.x+step*v.z, z=p.z-step*v.x;
      const yaw=Math.atan2(v.x,v.z)+.108*side+.18*grain;
      boot(d,x,y+.0048,z,yaw,i,grain,y===0);
    }
  }
}

function boot(d,x,y,z,yaw,i,grain,ice) {
  // A boot lands on one side of the heel and rolls off the opposite
  // toe. Where little grit remains only part of that tread transfers.
  const heel=variation(x*.76,z*1.45);
  const roll=variation(z*.91,i*.53);
  const size=.97+.23*grain;
  const vertices=[], indices=[];
  for(const k of [-.123,-.086,-.012,.028,.069,.107,.143]) {
    for(const v of sides) {
      const worn=variation(z*2.79+k*20,v*1.08+x);
      const contact=worn-.13*grain+(k<0?heel:-heel)*.54+roll*v*k*4;
      if(contact<-.21) continue;
      const w=(Math.abs(k)>.12?.049:.068)+.014*worn;
      const h=Math.min(.03,.019+.016*contact);
      const a=.008*v,b=w*v;
      const slit=.023+.011*heel;
      const lug=[[a,k],[b,k-slit],[b,k-slit+h],[a,k+h]];
      const base=vertices.length/3;
      for(const [u,r] of lug) vertices.push(u*size,0,r*size);
      for(const j of (v<0?[0,1,2,0,2,3]:[0,2,1,0,3,2])) indices.push(base+j);
    }
  }
  if(!indices.length) return;
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setIndex(indices);
  const stain=new THREE.Color(ice?0x617581:0x40352d).lerp(new THREE.Color(ice?0xacc0c9:0x74675a),.48+.54*grain);
  d.add(g.rotateY(yaw).translate(x,y,z),stain,'stone');
}

// The port heater uses steam. A separate water inlet serves the hose.
// A distribution box and cable trunk feed the heaters on the other berth.
function berth(d,plate,s) {
  airHandler(d,s);
  crewTracks(d,s);
  for(const t of sides) {
    berthSnow(d,s,3.5*t-.92,3.5*t+.92);
    berthSnow(d,s,9.34*t-.92,9.34*t+.92);
  }
  const x=36.92*s,z=berthGates[s<0?1:0], yaw=s*Math.PI/2;
  const left=z+3.56*s, right=z-3.03*s;
  const color=s<0?oxide:0x326481;
  // The gussets pick up both the overhead feed and the jamb at 2.05 m.
  d.box(x,1.81,left+.81*s,.10,3.54,4.28,color);
  for(let i=0;i<10;i++) d.box(x+s*.051,1.81,left+s*(i*.439-1.16),.031,3.56,.029,color);
  d.box(x+s*0.05,0.28,left+0.81*s,0.161,0.55,4.29,iron);
  for(const t of sides) {
    // Roof joists land on bolted shoes above the pipe.
    const b=2.41*t;
    d.box(40.66*s,5.028,b,7.65,.334,.019,iron,'metal');
    d.box(40.66*s,4.865,b,7.65,.016,.144,iron,'metal');
    d.box(x,4.971,b,0.146,0.401,0.428,0x674e3e,'metal');
    for(const k of sides) d.bolt(x+0.066*s,4.947,b+k*.145,.012,zinc,s,0,0);
  }
  const a=x+s*feedOffset(s), feed=z+s*6.35, reel=z+s*5.394;
  // Both branches turn into the door casing. Only the steam feed
  // needs a wheel and pressure gauge. The cable goes into a gland.
  const radius=feedRadius(s);
  d.rod([a,3.87,z+s*2.01],[a,3.87,z+s*6.53],radius,0xbcc3c9,'metal',14);
  d.rod([a,0,feed],[a,3.87,feed],s<0 ? .08415 : radius*.79,0xbcc3c9,'metal',12);
  for(const y of [.69,2.67,3.51]) {
    d.box(x+s*.087,y,feed,.186,.056,.125,iron);
    d.rod([a,y,feed],[a,y+.051,feed],radius,iron,'metal',8);
  }
  d.rod([a,3.87,z+s*6.49],[a,3.87,z+s*6.554],radius+.019,iron,'metal',10);
  for(const q of [2.18,4.1,5.62]) {
    d.rod([a,3.87,z+s*q],[a,3.87,z+s*(q+.047)],radius+.019,iron,'metal',10);
    d.box(a-s*.117,3.88,z+s*q,.24,.331,.043,iron);
    const b=z+s*(q+.021);
    d.box(x+s*.094,3.68,b,.144,.234,.083,iron);
    d.bolt(x+s*.164,3.611,b,.014,0x99846b,s,0,0);
  }
  if(s<0) {
    stopValve(d,plate,a,s,feed);
    hoseReel(d,x,reel);
  } else {
    // The cable enclosure bears on both ribs at its back.
    d.box(x+s*.1335,1.53,reel,.138,.826,.822,iron,'metal');
    for(const t of sides) for(const u of sides)
      d.bolt(x+s*.2,1.53+t*.371,reel+u*.352,.011,zinc,s,0,0);
    d.box(a+s*.079,1.53,reel,.134,.748,.718,0x788d96,'metal');
    plate('shock',a+s*.148,1.67,reel,.084,yaw);
    for(let i=-1;i<=1;i++) {
      d.box(a+s*.151,1.345,reel+i*.191,.066,.14,.117,iron);
      d.box(a+s*.182,1.352,reel+i*.191,.072,.097,.064,amber,'paint',0,0,i*.31);
      d.rod([a,1.24,reel+i*.191],[a,0,reel+i*.191],.039,iron,'metal',6);
    }
    d.pipe([[a,3.87,reel],[a,3.65,reel],[a,1.86,reel]],.04,iron,'metal',8,5);
  }
  const disconnect=right-s*1.307;
  switchbox(d,x,disconnect,s,true);
  d.rod([x,1.873,disconnect],[x,3.88,disconnect],.026,zinc,'metal',6);
  d.box(x,3.78,disconnect,.152,.216,.171,iron);
  d.pipe([[x,1.3,disconnect],[x+s*0.122,0.65,disconnect-s*0.357],
    [x+s*0.149,0.82,disconnect-s*0.76],[x+s*0.131,3.65,disconnect-s*0.76],
    [x-s*.08,3.87,disconnect-s*1.04]],.021,iron,'metal',6,14);
}

// One bent 42.4 mm tube, with the ends returning to the shoes. Both
// bends meet the inclined rail tangentially even on the steeper return.
function handrail(d,x,z,run,yaw,color,finish) {
  const slope=3.4/run, a=Math.atan(slope), r=.0212, turn=.097;
  const point=(u,y)=>[x+u*Math.cos(yaw),y,z-u*Math.sin(yaw)];
  const y0=1.1-turn*(1-Math.sin(a))/Math.cos(a);
  const y1=4.5-turn*(1+Math.sin(a))/Math.cos(a);
  for(const end of [false,true]) {
    const arc=Math.PI/2+a;
    const elbow=new THREE.TorusGeometry(turn,r,8,end ? 6 : 4,end ? arc : Math.PI-arc);
    if(!end) elbow.rotateZ(arc);
    const centre=point(end ? run-turn : turn,end ? y1 : y0);
    d.add(elbow.rotateY(yaw).translate(...centre),color,finish);
  }
  const u=turn*(1-Math.sin(a)), v=run-turn*(1+Math.sin(a));
  d.rod(point(u-.002,y0+turn*Math.cos(a)-.002*slope),
    point(v+.002,y1+turn*Math.cos(a)+.002*slope),r,color,finish,8);
  d.rod(point(0,.61),point(run,4.01),.01685,color,finish,8);
  return f=>f===0 ? y0+.002 : f===1 ? y1+.002 : 1.1+3.4*f;
}

function stair(d,plate,s) {
  // The east rail would pass through the cooler if hung off the
  // stringer. Anchor each shoe 135 mm inboard, on top of a tread.
  const railX=-9.12+1.365*s, going=6.5/17;
  const post=handrail(d,railX,-10.6-going/2,16*going,Math.PI/2,zinc,'metal');
  d.box(-9.12+1.503*s,1.635,-13.85,.032,.164,Math.hypot(3.4,6.5),iron,
    'paint',0,0,Math.atan2(3.4,6.5));
  for (const i of [0,3,6,10,13,16]) {
    const z=-10.6-going*(i+.5), y=.2*(i+1);
    d.rod([railX,y,z],[railX,post(i/16),z],.0212,zinc,'metal',8);
    d.box(railX,y+.005,z,.096,.018,.102,iron);
    d.rod([railX,y+.012,z],[railX,y+.056,z],.0265,zinc,'metal',8);
  }
  // On the two main flights each post shoe bites into the end
  // of its tread without reducing the navigable stair width.
  for(const t of sides) {
    const z=-21+t*2.95;
    const top=handrail(d,19.5*s,z,8.5,s>0 ? Math.PI : 0,amber,'paint');
    // Sloping cheeks collect the post brackets below the tread ends.
    const len=Math.hypot(8.5,3.4), turn=-s*Math.atan(.4);
    d.box(15.25*s,1.606,z-.046*t,len,.181,.014,iron,'paint',0,0,0,turn);
    d.box(15.25*s,1.521,z-.034*t,len,.012,.043,zinc,'metal',0,0,0,turn);
    for(let i=0;i<=6;i++) {
      const x=s*(19.5-i*8.5/6);
      const tread=Math.min(17,1+Math.floor(i*17/6))*.2;
      d.rod([x,tread-.021,z],[x,top(i/6),z],.0212,amber,'paint',8);
      d.box(x,tread-.014,z-t*.044,.126,.022,.158,iron);
      d.box(x,tread-.067,z-t*.05,.114,.099,.021,iron);
      d.rod([x,tread-.012,z],[x,tread+.051,z],.0265,zinc,'metal',8);
    }
    for(let i=0;i<17;i++) {
      const x=(19.234-i*.5)*s;
      // Wind scoops clean pockets along the exposed rail, while the
      // bank facing the glacier retains more snow. Keep the centre open.
      const pack=variation(x*.69,z)+.43*variation(x*2.16,z-.7)-.16*t;
      if(pack<.057) continue;
      // Seat the low cap inside the scuffed, partly melted crust at
      // the rail. Avoid isolated pockets along the walking line.
      const width=.127+.256*pack;
      drift(d,x-.034*s,.2*(i+1),z-t*(.081+width*.491),.347,width,.031+.047*pack);
    }
  }
  // The climbable shelf is shielded by insulated refrigeration panels.
  // All vents and piping sit against the cladding, below the shelf edge.
  const z=-26.77;
  for(let k=0;k<5;k++) {
    const x=(12+k*2)*s;
    d.box(x,2.269,z,1.96,4.33,0.058,k%2?0x4d83a4:0x527b94);
    d.box(x,1.85,z+.035,2,.032,.019,zinc,'metal');
    d.box(x+s*0.921,2.28,z+.031,.034,4.49,.031,zinc,'metal');
    for (const j of sides) d.bolt(x+s*j*0.811,1.85,z+.044,.011,zinc);
    // Keep the intake low and the exhaust high on a separate bay.
    // The service pair faces the clear end of the path, out of the
    // deepest drift, with two catches each and a folded rain cap.
    if(k===4) {
      d.box(x,1.325,z+.046,1.302,1.694,.044,iron,'paint');
      for(const t of sides) {
        d.box(x+.317*t,1.325,z+.071,.622,1.646,.018,0x697f8c,'paint');
        for(const y of [.748,1.902]) {
          d.box(x+.622*t,y,z+.082,.024,.103,.025,zinc,'metal');
          d.box(x+.117*t,y,z+.084,.141,.061,.014,iron,'powder');
          d.box(x+.102*t,y,z+.094,.082,.015,.012,zinc,'metal');
        }
      }
      d.box(x,2.188,z+.096,1.358,.016,.149,zinc,'metal');
      d.box(x,2.167,z+.168,1.358,.036,.008,zinc,'metal');
    }
    if(k!==0 && k!==2) continue;
    const y=k===2 ? 1.14 : 3.26;
    d.box(x,y,z+.057,1.5,.865,.084,zinc,'metal');
    panelGrille(d,x,y,z+.099,0,1,1.387,9,.083,0x5e7f8f);
    if(k===2) plate('coolant',x+s*.41,2.016,z+.031,.109);
  }
  drift(d,15.07*s,0,z+.14,8.28,1.02,.421);
  drift(d,16*s,4.601,z,10.07,0.44,0.156);
  fringe(d,16*s,4.56,z+0.029,9.98);
}
