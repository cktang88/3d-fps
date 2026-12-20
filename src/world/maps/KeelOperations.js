import { ageSign } from './Signage.js';
import { berthGates, deckHousing, millDrums } from './KeelLanes.js';

const sides = [-1,1], half = Math.PI/2;
const zinc = 0x85929a, iron = 0x232d32, ochre = 0xd19932;
const name = side => side < 0 ? 'West' : 'East';

// Face inwards from a crew room. At the screen, a right turn leads
// north for the east team, south for the west team.
export function gateTurns(side, gate) {
  const outer = gate < 0 ? 'ICEWAY' : 'MILL';
  return side * gate > 0 ? [outer, 'RIBS'] : ['RIBS', outer];
}

export const gearStores = [
  // x, z, side of the working aisle, inventory
  [-16,18.67,1,'oil'], [-4.4,25.63,-1,'tools'], [10.92,18.37,1,'slings'],
  [17.62,17,-1,'fuel'], [-25.3,16,-1,'fuel'],
];

// Additional cells on the existing shipyard sheet. Keep the four arrow
// layouts distinct so the lettering stays readable on opposite walls.
export const yardSheetHeight = 1520;
export function equipmentLabels(ctx, fill, text) {
  const ink='#182a33', white='#e7e5d7', gold='#f1bb4e';
  const regions = {};
  for (const s of sides) for (const gate of berthGates) {
    const turns = gateTurns(s,gate);
    const x = (s>0?512:0)+(gate>0?256:0), y = 1152;
    regions[turns.join('-')] = [x,y,256,112];
    fill(white,x,y,256,112);
    fill(ink,x+3,y+3,250,106);
    fill('#7a8b8a',x+9,y+55,238,2);
    for(const i of [0,1]) {
      const u=x+(i?208:48), v=y+29+54*i, sign=i?1:-1;
      ctx.fillStyle=gold;
      ctx.beginPath();
      ctx.moveTo(u,v-6);
      for (const [a,b] of [[15,-6],[15,-16],[37,0],[15,16],[15,6],[0,6]])
        ctx.lineTo(u+a*sign,v+b);
      ctx.fill();
      const number = {ICEWAY:'06', RIBS:'07', MILL:'08'}[turns[i]];
      text(white,turns[i],x+(i?12:61),v+12,31,128);
      text(gold,number,x+(i?152:199),v+11,28,44,'monospace');
    }
    ageSign(ctx,x,y,256,112,234+x,'enamel');
  }
  for(const s of sides) for(const lift of [false,true]) {
    const x = (s>0?256:0)+(lift?512:0), y=1264;
    const side = name(s);
    regions[(lift?'lift':'feeder')+side]=[x,y,256,96];
    fill('#b4b4ae',x,y,256,96);
    fill(ink,x+4,y+4,248,88);
    text(white,side.toUpperCase()+(lift?' LIFT':' WINCH'),x+16,y+35,27,174);
    text(gold,(lift?'H':'M')+(s<0?'1':'2'),x+198,y+35,25,42,'monospace');
    fill('#93a2a4',x+16,y+43,224,2);
    text(white,lift?'HOIST DRIVE':'MAIN ISOLATOR',x+16,y+64,15,135);
    text(gold,'400 V',x+174,y+64,16,63,'monospace');
    text(white,'ISOLATE BEFORE SERVICE',x+16,y+82,13,215,'monospace');
    ageSign(ctx,x,y,256,96,50+x,'enamel');
  }
  for(const [i,[key,word,desc]] of [
    ['tools','TOOLS','RETURN AFTER USE'], ['oil','OIL','HYDRAULIC  /  ISO 32'],
    ['slings','RIGGING','SLINGS AND SHACKLES'],
  ].entries()) {
    const x=i*192, y=1360;
    regions[key]=[x,y,192,96];
    fill(ink,x,y,192,96);
    fill('#c4c7bf',x+5,y+5,182,86);
    text(ink,word,x+15,y+56,49,162);
    text(ink,desc,x+16,y+78,15,161,'monospace');
    ageSign(ctx,x,y,192,96,87+i,'enamel');
  }
  for(const s of sides) {
    // The same open doorway is west of the shutter from both sides.
    // It is to the right when looking into the hall from the shipway.
    const x=576, y=1360+(s>0?48:0);
    regions[s<0?'millEntry':'millExit']=[x,y,192,48];
    fill(ink,x,y,192,48);
    fill(gold,x+3,y+3,186,42);
    const left=x+(s<0?9:46);
    text(ink,'BAY CLOSED',left,y+24,21,132);
    text(ink,'USE WEST DOOR',left+2,y+40,13,130,'monospace');
    ctx.save();
    ctx.translate(x+(s<0?145:47),y+24);ctx.scale(-s,1);
    ctx.fillStyle=ink;
    ctx.beginPath();ctx.moveTo(0,-4);
    for(const [u,v] of [[19,-4],[19,-13],[35,0],[19,13],[19,4],[0,4]])
      ctx.lineTo(u,v);
    ctx.fill();ctx.restore();
    ageSign(ctx,x,y,192,48,514+s,'enamel');
  }
  // The voltmeter and two tachometers share the last 64 px strip.
  // Match each needle to the angular speed of its actual shaft.
  const meters = [['volts',400,500,'V']];
  for(const [x,,speed] of millDrums)
    meters.push(['rpm'+name(x),Math.abs(speed)*30/Math.PI,20,'RPM']);
  for(const [i,[key,value,limit,unit]] of meters.entries()) {
    const x=768+64*i,y=1360;
    regions[key]=[x,y,64,64];
    fill('#172027',x,y,64,64);
    ctx.save();
    ctx.translate(x+32,y+32);
    ctx.fillStyle=white;
    ctx.beginPath(); ctx.arc(0,0,26,0,Math.PI*2); ctx.fill();
    const sweep=v=>Math.PI*(.78+1.44*v);
    for(let j=0;j<=20;j++) {
      ctx.save();ctx.rotate(sweep(j/20));
      fill(ink,j%5?21:17,-.86,j%5?3:7,1.72);
      ctx.restore();
    }
    text(ink,unit,-10,16,9,21,'monospace');
    text(ink,'0',-16,8,7,6);
    text(ink,''+limit,9,8,7,11);
    ctx.rotate(sweep(value/limit));
    fill('#b52c19',-3,-1,26,2);
    fill(ink,-3,-3,6,6);
    ctx.restore();
  }
  for(const [i,key] of ['RUN','TRIP'].entries()) {
    const x=960,y=1360+32*i;
    regions[key]=[x,y,64,32];
    fill(white,x,y,64,32);
    text(ink,key,x+7,y+24,22,50);
  }
  for (let i=0;i<8;i++) {
    const x=768+i*32, y=1424;
    regions['peg'+i]=[x,y,32,32];
    fill('#c7c8b8',x,y,32,32);
    text(ink,'0'+(i+1),x+5,y+23,18,22,'monospace');
  }
  // Each unit repeats its serial on the doors, flanks and blind end.
  // Only the right door carries the mass and capacity table.
  const serials=['5631842','5692719','5521402','5519745','2715575','2720611'];
  for (const [i,serial] of serials.entries()) {
    const x=i*128,y=1456;
    regions['unit'+i]=[x,y,128,64];
    fill('#1b3242',x,y,128,64);
    text(white,'KYDU '+serial.slice(0,6),x+9,y+28,19,91,'monospace');
    fill(white,x+103,y+10,17,23);
    text(ink,serial[6],x+106,y+29,19,13,'monospace');
    text(white,i<4?'22R1':'22G1',x+54,y+53,19,43,'monospace');
    ageSign(ctx,x,y,128,64,6346+i,'salt');
  }
  for(const [i,data] of [['32000','2860','29140','28.1'],['30480','2350','28130','33.2']].entries()) {
    const x=768+i*128,y=1456;
    regions[i?'dryMass':'coldMass']=[x,y,128,64];
    fill('#b7b9af',x,y,128,64);
    for (const [j,caption] of ['GROSS','TARE','NET','CAP'].entries()) {
      const row=y+15+13*j;
      text(ink,caption,x+9,row,12,42,'monospace');
      text(ink,data[j].padStart(5)+(j<3?' KG':' M³'),x+57,row,12,62,'monospace');
    }
    ageSign(ctx,x,y,128,64,6446+i,'enamel');
  }
  return regions;
}

// One recessed locker per crew member, four at each end of the muster
// room. Door seams and handle positions follow the outer frame.
function lockers(d,plate,s,t) {
  const x=39.57*s, z=12.2*t;
  d.box(x,1.245,z-.048*t,1.92,1.89,.124,iron);
  d.box(x,.29,z-.092*t,1.93,.14,.12,zinc,'metal');
  for(let i=0;i<4;i++) {
    const u=x+(1.5-i)*.463*t;
    d.box(u,1.25,z-.118*t,.448,1.794,.032,s>0?0x536d78:0x89554b,'metal');
    d.box(u-.141*t,1.252,z-.145*t,.067,.173,.023,iron);
    d.box(u-.141*t,1.25,z-.167*t,.022,.111,.029,zinc,'metal');
    for (let j=0;j<4;j++) d.box(u,1.89+.048*j,z-.134*t,.26,.021,.021,iron);
    plate('peg'+(i+(t>0?4:0)),u,1.717,z-.135*t,.115,t<0?0:Math.PI);
  }
}

// A pair of service leaves opens onto the broad stair landing. The narrow
// slot on the opposite side is for cooling and carries no operator controls.
function liftDrive(d,plate,s) {
  const {z,depth}=deckHousing(s), x=3.6*s;
  const edge = x+1.225*s;
  const face = (off,y,u,thick,h,w,paint,kind) =>
    d.box(edge+off*s,y,z-u*s,thick,h,w,paint,kind);
  face(.012,4.684,0,.037,2.18,1.86,iron);
  for(const a of sides) {
    face(.032,4.679,.444*a,.038,2.06,.866,a<0?0x9d3f2b:0xa34330,'metal');
    face(.056,4.52,.103*a,.027,.282,.068,iron);
    face(.076,4.52,.103*a,.025,.202,.023,zinc,'metal');
    for(const y of [3.88,4.66,5.47]) face(.057,y,.866*a,.041,.12,.083,zinc,'metal');
    face(.057,3.98,.444*a,.021,.396,.638,iron);
    for(let j=0;j<5;j++) face(.075,3.83+.071*j,.444*a,.034,.035,.602,0x7f3830);
    face(.013,4.685,(depth/2-.061)*a,.068,2.547,.112,0x71372e);
    face(.021,3.553,(depth/2-.061)*a,.076,.196,.118,ochre);
  }
  plate('lift'+name(s),edge+s*.054,5.127,z+s*.444,.661,s*half);
  plate(13,edge+s*.055,5.136,z-s*.444,.62,s*half);
  face(.057,5.784,0,.153,.062,1.967,0x70382e);
  // The raised sill is welded to a zinc shoe at deck level.
  face(.026,3.487,0,.087,.154,2.552,zinc,'metal');
  d.box(x-1.239*s,3.504,z,.06,.181,depth,zinc,'metal');
  for (const side of sides) {
    const r=z+side*depth/2;
    d.box(x,4.239,r+side*.013,1.92,.82,.04,iron);
    for(let k=0;k<6;k++) d.box(x,3.93+k*.121,r+side*.053,1.86,.058,.069,0x853928,'paint',0,0,.29*side);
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
      part(.055,y,u-.572,.037,.135,.078,zinc,'metal');
    part(.057,1.361,u+.5,.029,.255,.065,iron);
    part(.082,1.361,u+.5,.034,.187,.03,zinc,'metal');
    // Air intakes low on the equipment side, high on the return side.
    part(.056,.836,u,.029,.356,.886,iron);
    for(let j=0;j<5;j++) part(.069,.701+.06*j,u,.033,.034,.852,0x416179);
  }
  plate('feeder'+name(-s),edge+.052*s,1.945,z,.814,s*half);
  plate(13,edge+.052*s,2.436,z,.872,s*half);
  // An interlocked handle with the two instrument groups at eye level.
  part(.073,1.419,0,.055,.382,.38,0xdbac49);
  const hub=[edge+.101*s,1.419,z];
  d.rod(hub,[edge+.145*s,1.419,z],.143,iron,'paint',12);
  part(.151,1.45,0,.068,.224,.066,0xad3522);
  for(const i of sides) {
    const y=1.61, a=z-s*(i*1.237);
    part(.067,y,1.237*i,.047,.295,.311,iron);
    plate(i<0?'volts':'rpm'+name(-s),edge+.092*s,y,a,.258,s*half);
    if(i<0) {
      // A rotary phase selector belongs below the voltmeter.
      d.rod([edge+.046*s,1.296,a],[edge+.084*s,1.296,a],.082,iron,'paint',10);
      part(.093,1.316,1.237*i,.043,.117,.031,zinc,'metal');
    } else for(const q of [-.089,.089]) {
      const lens=a+s*q;
      plate(q>0?'RUN':'TRIP',edge+.052*s,y+.346,lens,.123,s*half);
      d.rod([edge+.046*s,y+.264,lens],[edge+.073*s,y+.264,lens],.036,iron,'paint',8);
      d.rod([edge+.071*s,y+.264,lens],[edge+.086*s,y+.264,lens],.024,
        q>0?0x64b770:0x732322,q>0?'light':'paint',8);
    }
    const f=edge+s*.039;
    d.rod([f,0,z-i*.483],[f,.38,z-i*.483],.042,iron,'paint',6);
    d.box(f,.438,z-i*.483,.124,.144,.161,zinc,'metal');
  }
}

// The two outdoor fuel tanks have a fill point and a bund. The indoor
// service stores open towards the marked aisle or the machine they serve.
function storeFront(d,plate,x,z,s,job) {
  const v=z+.81*s, yaw=s>0?0:Math.PI;
  const part=(u,y,off,w,h,a,color,kind)=>
    d.box(x+s*u,y,v+s*off,w,h,a,color,kind);
  if(job==='fuel') {
    plate(12,x,1.728,v+.023*s,1.53,yaw);
    part(0,.29,.034,2.416,.28,.113,0x4b5351);
    part(0,.958,.018,.775,.545,.075,iron);
    const nozzle=x-s*.135;
    d.rod([nozzle,1,v+.053*s],[nozzle,1,v+.147*s],.121,zinc,'metal',10);
    d.rod([nozzle,1,v+.141*s],[nozzle,1,v+.181*s],.095,ochre,'paint',6);
    for (const u of [.109,.211]) part(u,.977,.08,.059,.27,.055,zinc,'metal');
  } else {
    part(0,1.286,.019,1.731,1.971,.046,iron);
    for(const t of sides) {
      part(.425*t,1.282,.043,.827,1.903,.03,job==='oil'?0x8e4b2a:0x863b2c,'metal');
      for (const y of [1.105,1.343]) part(.094*t,y,.086,.042,.045,.07,iron);
      part(.094*t,1.224,.118,.039,.279,.033,zinc,'metal');
      for(const y of [.62,1.895]) part(.832*t,y,.066,.074,.148,.037,zinc,'metal');
      for(let i=0;i<4;i++) part(.425*t,.583+i*.059,.061,.562,.024,.021,iron);
    }
    plate(job,x-.425*s,1.737,v+.061*s,.703,yaw);
    // The keyed right leaf engages the centre post. Leave clearance
    // above both pulls for gloved hands.
    const key=x+s*.063;
    d.rod([key,1.482,v+s*.052],[key,1.482,v+s*.075],.039,iron,'paint',8);
    d.rod([key,1.482,v+s*.069],[key,1.482,v+s*.084],.029,zinc,'metal',10);
    part(.063,1.482,.084,.008,.038,.006,iron);
  }
}

// Local controls for the centre shutter. The cable follows the wall
// and bends into the drive at the eastern end of the roller casing.
function shutterDrive(d) {
  const z=12.56;
  d.box(4.63,1.59,z,.15,.882,.552,iron);
  d.box(4.548,1.59,z,.061,.818,.467,0x5d7780,'paint',.018);
  d.box(4.517,1.511,z,.048,.565,.222,zinc,'metal');
  for(const [i,tint] of [0x994730,iron,iron].entries()) {
    const y=1.338+i*.177;
    d.rod([4.499,y,z],[4.45,y,z],.069,iron,'paint',8);
    d.rod([4.458,y,z],[4.412,y,z],.05,tint,'paint',8);
  }
  d.box(4.502,1.893,z,.05,.064,.291,ochre);
  d.rod([4.601,2.02,z],[4.601,4.083,z],.042,zinc,'metal',7);
  d.rod([4.601,4.08,z],[4.601,4.08,13.585],.042,zinc,'metal',7);
  d.rod([4.601,4.08,13.585],[2.425,4.08,13.585],.045,zinc,'metal',7);
  for(const y of [2.66,3.63]) d.box(4.61,y,z,.239,.061,.145,iron);
  d.box(2.312,4.08,13.59,.474,.451,.425,iron);
  d.box(2.312,4.08,13.368,.393,.377,.036,0x935142);
}

export function shiftGear(d,plate,powerUnits) {
  shutterDrive(d);
  for (const s of sides) {
    liftDrive(d,plate,s);
    for (const t of sides) lockers(d,plate,s,t);
  }
  for (const [x,z] of powerUnits) feeder(d,plate,x,z);
  for (const storage of gearStores) storeFront(d,plate,...storage);
}
