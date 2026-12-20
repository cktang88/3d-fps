import { deckHousing } from './KeelLanes.js';

const sides = [-1,1], half = Math.PI/2;
const zinc = 0x85929a, iron = 0x232d32, ochre = 0xd19932;
const name = side => side < 0 ? 'West' : 'East';

export const gearStores = [
  // x, z, side of the working aisle, inventory
  [-16,18.67,1,'oil'], [-4.4,25.63,-1,'tools'], [10.92,18.37,1,'slings'],
  [17.62,17,-1,'fuel'], [-25.3,16,-1,'fuel'],
];

// One recessed locker per crew member, four at each end of the muster
// room. Door seams and handle positions follow the outer frame.
function lockers(d,plate,s,t) {
  const x=39.57*s, z=12.2*t;
  d.box(x,1.245,z-.048*t,1.92,1.89,.124,iron);
  d.box(x,.29,z-.092*t,1.93,.14,.12,zinc,'metal');
  for(let i=0;i<4;i++) {
    const u=x+(1.5-i)*.463*t;
    d.box(u,1.25,z-.118*t,.448,1.794,.032,s>0?0x536d78:0x89554b,'metal');
    d.box(u-.141*t,1.252,z-.137*t,.038,.132,.015,iron);
    d.box(u-.141*t,1.25,z-.148*t,.012,.085,.018,zinc,'metal');
    for (let j=0;j<4;j++) d.box(u,1.89+.032*j,z-.135*t,.174,.008,.007,iron);
    plate('peg'+(i+(t>0?4:0)),u,1.717,z-.136*t,.037,t<0?0:Math.PI);
  }
}

// A pair of service leaves opens onto the broad stair landing. The narrow
// slot on the opposite side is for cooling and carries no operator controls.
function liftDrive(d,plate,s) {
  const {z,depth}=deckHousing(s), x=3.6*s;
  const edge = x+1.225*s;
  const face = (off,y,u,thick,h,w,paint,kind) =>
    d.box(edge+off*s,y,z-u*s,thick,h,w,paint,kind);
  face(.006,4.684,0,.021,2.16,1.818,iron);
  for(const a of sides) {
    face(.021,4.679,.444*a,.014,2.094,.878,a<0?0x9d3f2b:0xa34330,'metal');
    // Short folded pulls and surface-mounted hinge barrels.
    const handle=z-.091*s*a;
    d.rod([edge+.064*s,4.443,handle],[edge+.064*s,4.598,handle],.009,zinc,'metal',8);
    for(const y of [4.447,4.594]) face(.045,y,.091*a,.044,.017,.015,iron);
    for(const y of [3.88,4.66,5.47]) {
      face(.031,y,.854*a,.009,.064,.067,zinc,'metal');
      const v=z-.889*s*a;
      d.rod([edge+.031*s,y-.044,v],[edge+.031*s,y+.044,v],.008,iron,'paint',6);
    }
    face(.031,3.98,.444*a,.009,.266,.49,iron);
    for(let j=0;j<6;j++)
      d.box(edge+.044*s,3.878+.042*j,z-.444*s*a,.049,.01,.474,0x813526,'paint',0,0,0,.59*s);
    face(.011,4.685,(depth/2-.043)*a,.037,2.547,.058,0x71372e);
  }
  plate('lift'+name(s),edge+s*.03,5.014,z+s*.444,.158,s*half);
  plate('shock',edge+s*.03,5.007,z-s*.444,.092,s*half);
  face(.044,5.766,0,.126,.022,1.866,0x70382e);
  // The raised sill is welded to a zinc shoe at deck level.
  face(.018,3.49,0,.045,.165,2.552,zinc,'metal');
  d.box(x-1.239*s,3.504,z,.06,.181,depth,zinc,'metal');
  for (const side of sides) {
    const r=z+side*depth/2;
    d.box(x,4.239,r+side*.013,1.48,.479,.026,iron);
    for(let k=0;k<8;k++) d.box(x,4.04+k*.056,r+side*.04,1.449,.018,.068,0x853928,'paint',0,0,.29*side);
  }
}

// Each disconnect is on the side of the enclosure facing its winch.
// The short conduit dives into the slab toward the corresponding motor.
function feeder(d,plate,x,z) {
  const s=-Math.sign(x), edge=x+.85*s;
  const part=(off,y,u,a,b,c,tint,finish) =>
    d.box(edge+off*s,y,z-u*s,a,b,c,tint,finish);
  part(.013,1.735,0,.038,2.465,3.781,iron);
  for(const i of [-1,0,1]) {
    const u=i*1.24;
    part(.034,1.731,u,.032,2.395,1.214,i?0x335068:0x476477,'metal');
    for(const y of [.871,1.738,2.658])
      part(.053,y,u-.572,.012,.079,.046,zinc,'metal');
    for(const h of [1.287,1.435]) part(.066,h,u+.5,.043,.017,.022,iron);
    const dz=z-s*(u+.5);
    d.rod([edge+.086*s,1.283,dz],[edge+.086*s,1.439,dz],.009,zinc,'metal',8);
    // Air intakes low on the equipment side, high on the return side.
    part(.051,.836,u,.008,.208,.621,iron);
    for(let j=0;j<6;j++) part(.058,.756+.031*j,u,.017,.012,.598,0x416179);
  }
  plate('feeder'+name(-s),edge+.052*s,1.747,z,.152,s*half);
  plate('shock',edge+.052*s,1.907,z,.095,s*half);
  // One hand spans the isolator. The nominal 96 mm instruments and
  // 24 mm indicators are read at arm's length on separate leaves.
  part(.057,1.419,0,.018,.143,.143,0xdbac49,'powder');
  const hub=[edge+.066*s,1.419,z];
  d.rod(hub,[edge+.091*s,1.419,z],.051,iron,'powder',20);
  part(.104,1.439,0,.036,.103,.024,0xad3522,'powder');
  for(const i of sides) {
    const y=1.61, a=z-s*(i*1.237);
    d.box(edge+s*.059,y,a,.022,.114,.114,iron,'powder',.003);
    plate(i<0?'volts':'rpm'+name(-s),edge+.072*s,y,a,.099,s*half);
    for(const t of sides) for(const u of sides)
      d.bolt(edge+s*.070,y+.0517*t,a+.0517*u,.0023,zinc,s,0,0);
    if(i<0) {
      // A rotary phase selector belongs below the voltmeter.
      d.rod([edge+.046*s,1.412,a],[edge+.075*s,1.412,a],.03,iron,'powder',16);
      part(.081,1.423,1.237*i,.029,.064,.019,zinc,'metal');
    } else for(const q of [-.051,.051]) {
      const lens=a+s*q;
      plate(q>0?'RUN':'TRIP',edge+.051*s,y+.211,lens,.042,s*half);
      d.rod([edge+.046*s,y+.165,lens],[edge+.065*s,y+.165,lens],.019,iron,'powder',14);
      d.rod([edge+.063*s,y+.165,lens],[edge+.072*s,y+.165,lens],.012,
        q>0?0x64b770:0x732322,q>0?'light':'powder',14);
    }
    const f=edge+s*.039;
    d.rod([f,0,z-i*.483],[f,.38,z-i*.483],.022,iron,'paint',6);
    d.box(f,.438,z-i*.483,.088,.141,.079,zinc,'metal');
  }
}

// The two outdoor fuel tanks have a fill point and a bund. The indoor
// service stores open towards the marked aisle or the machine they serve.
function storeFront(d,plate,x,z,s,job) {
  const v=z+.81*s, yaw=s>0?0:Math.PI;
  const part=(u,y,off,w,h,a,color,kind)=>
    d.box(x+s*u,y,v+s*off,w,h,a,color,kind);
  if(job==='fuel') {
    plate('diesel',x,1.381,v+.002*s,.197,yaw);
    part(0,.29,.034,2.416,.28,.113,0x4b5351);
    part(0,.958,.018,.416,.312,.075,iron);
    const nozzle=x-s*.065;
    d.rod([nozzle,1,v+.053*s],[nozzle,1,v+.118*s],.046,zinc,'metal',10);
    d.rod([nozzle,1,v+.114*s],[nozzle,1,v+.144*s],.039,ochre,'paint',6);
    for (const u of [.081,.139]) part(u,.977,.071,.031,.162,.038,zinc,'metal');
  } else {
    part(0,1.286,.019,1.731,1.971,.046,iron);
    for(const t of sides) {
      part(.425*t,1.282,.043,.827,1.903,.03,job==='oil'?0x8e4b2a:0x863b2c,'metal');
      for (const y of [1.105,1.343]) part(.071*t,y,.077,.021,.023,.04,iron);
      const u=x+s*.071*t;
      d.rod([u,1.101,v+.096*s],[u,1.347,v+.096*s],.01,zinc,'metal',8);
      for(const y of [.62,1.895]) part(.832*t,y,.059,.039,.089,.017,zinc,'metal');
      for(let i=0;i<4;i++) part(.425*t,.583+i*.032,.06,.336,.009,.011,iron);
    }
    if(job==='oil') plate(job,x-.425*s,1.561,v+.06*s,.129,yaw);
    // The keyed right leaf engages the centre post. Leave clearance
    // above both pulls for gloved hands.
    const key=x+s*.063;
    d.rod([key,1.482,v+s*.052],[key,1.482,v+s*.075],.039,iron,'paint',8);
    d.rod([key,1.482,v+s*.069],[key,1.482,v+s*.084],.029,zinc,'metal',10);
    part(.063,1.482,.084,.003,.018,.003,iron);
  }
}

// Local controls for the centre shutter. The cable follows the wall
// and bends into the drive at the eastern end of the roller casing.
function shutterDrive(d,plate) {
  const z=12.56;
  // A surface-mounted station with two 24 mm buttons and a larger
  // stop head. Its back plate turns into the existing transfer wall.
  d.box(4.65,1.47,z,.091,.362,.194,iron);
  d.box(4.597,1.47,z,.037,.328,.168,0x5d7780,'powder',.009);
  d.box(4.58,1.445,z,.02,.232,.082,zinc,'metal');
  for(const [i,key] of ['STOP','CLOSE','OPEN'].entries()) {
    const y=1.376+i*.071;
    d.rod([4.574,y,z],[4.559,y,z],.022,iron,'powder',20);
    d.rod([4.562,y,z],[4.543,y,z],i?.012:.019,i?iron:0x994730,'powder',20);
    plate(key,4.542,y,z,i?.018:.027,-half);
  }
  d.box(4.576,1.592,z,.018,.026,.106,ochre,'powder');
  d.rod([4.636,1.64,z],[4.636,4.083,z],.017,zinc,'metal',7);
  d.rod([4.636,4.08,z],[4.636,4.08,13.585],.017,zinc,'metal',7);
  d.rod([4.636,4.08,13.585],[2.425,4.08,13.585],.02,zinc,'metal',7);
  for(const y of [2.09,3.79]) d.box(4.65,y,z,.084,.029,.068,iron);
  d.box(2.312,4.08,13.59,.474,.451,.425,iron);
  d.box(2.312,4.08,13.368,.393,.377,.036,0x935142);
}

export function shiftGear(d,plate,powerUnits) {
  shutterDrive(d,plate);
  for (const s of sides) {
    liftDrive(d,plate,s);
    for (const t of sides) lockers(d,plate,s,t);
  }
  for (const [x,z] of powerUnits) feeder(d,plate,x,z);
  for (const storage of gearStores) storeFront(d,plate,...storage);
}
