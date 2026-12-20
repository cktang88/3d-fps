import * as THREE from 'three';

// The plate plane is the datum, normal points towards the operator.
// The contact block and the switching travel sit inside the enclosure.
// See the dimensioned drawings linked in PHOTOGRAPHIC_REALISM.md.
export const switchPitch = .045;
const gasket = 0x292829, nickel = 0xa9aaa2;
function stem(layer, centre, nx, nz) {
  const [x,y,z] = centre;
  const at = d => [x + nx*d, y, z + nz*d];
  return (lo,hi,r,tone,finish='metal',end=r) =>
    layer.rod(at(lo),at(hi),r,tone,finish,16,end);
}

export function pushButton(layer, centre, nx, nz, color) {
  const part = stem(layer,centre,nx,nz);
  part(-.002,.001,.015,gasket,'paint');
  part(.0009,.0078,.0148,nickel,'metal',.0141);
  part(.0077,.0084,.0114,gasket,'paint');
  part(.0083,.009,.0105,color,'paint',.0101);
}

export function emergencyStop(layer, centre, nx, nz) {
  const part = stem(layer,centre,nx,nz);
  const red=0xbd3025;
  part(-.002,.002,.015,gasket,'paint');
  part(.0019,.007,.0147,nickel);
  part(.0069,.023,.0123,0x292a29,'paint');
  part(.0229,.031,.016,red,'paint',.0198);
  part(.0309,.036,.020,red,'paint');
  part(.0359,.0395,.020,red,'paint',.015);
}

export function doorStation(layer, inset, x, z, nx, nz) {
  const y = 1.283;
  inset(x,y,z,.134,.170,894,808,124,157,Math.atan2(nx,nz));
  for (const [i,color] of [0x327863,0xd69428,0xa82d23].entries()) {
    pushButton(layer,[x-nz*.039,y+.027-i*switchPitch,z+nx*.039],nx,nz,color);
  }
  for (const u of [-.059,.059]) for (const v of [-.077,.077]) {
    layer.bolt(x+nz*u,y+v,z-nx*u,.003,nickel,nx,0,nz);
  }
}

// A red lockable rotary isolator on a square yellow plate. The handle
// follows the I mark while the supply to the photocell is connected.
export function lampSwitch(layer, inset, x,y,z) {
  const yellow=0xe7b52e, red=0xba321d;
  layer.box(x,y,z-.002,.060,.060,.004,yellow,'paint',.0018);
  inset(x,y,z-.0044,.058,.058,817,176,118,118,Math.PI);
  const part = stem(layer,[x,y,z-.0044],0,-1);
  part(-.001,.004,.016,gasket,'paint');
  part(.0039,.011,.015,red,'paint');
  layer.box(x,y,z-.025,.013,.042,.022,red,'paint',.002);
  layer.box(x,y+.014,z-.0363,.002,.009,.0009,0xe1dcd0,'paint');
}

export function controlLabels(c) {
  c.save();
  c.fillStyle='#efbf28';
  c.fillRect(817,176,118,118);
  c.fillStyle='#1b1a18';
  c.textAlign='center';
  c.font='bold 16px sans-serif';
  c.fillText('I',876,194); c.fillText('O',918,241);
  c.fillStyle='#d7d6cf';
  c.fillRect(530,176,259,102);
  c.fillStyle='#202525';
  c.font='bold 20px sans-serif';
  c.fillText('WORKSHOP AIR',659,202);
  c.fillStyle='#343b3e'; c.fillRect(535,210,249,2);
  const captions=['START','RESET','STOP'];
  for (const [i,text] of captions.entries()) c.fillText(text,574+i*86,237,69);
  c.font='14px sans-serif'; c.fillText('ISOLATE BEFORE SERVICING',659,266,220);
  c.restore();
  // The room-lit face uses two spare rows in the workshop atlas. Leave
  // the pointer and the two screw heads to the actual dial assembly.
  c.save();
  c.translate(160,480);
  const shade=c.createRadialGradient(0,7,74,0,1,126);
  shade.addColorStop(0,'#f6f5ee');
  shade.addColorStop(.82,'#e7e8e4');
  shade.addColorStop(1,'#c4c6c4');
  c.fillStyle=shade;
  c.fillRect(-128,-128,256,256);
  c.fillStyle='#15171a';
  c.textAlign='center';
  c.textBaseline='middle';
  c.font='bold 23px sans-serif';
  for(let i=0;i<=50;i++) {
    const a=(.75+i*.03)*Math.PI, major=i%5===0;
    if(i%10===0) c.fillText(String(i/5),74*Math.cos(a),74*Math.sin(a),i===50?22:14);
    c.save();
    c.rotate(a);
    c.fillRect(major?90:98,major?-1.65:-1,major?19:11,major?3.3:2);
    c.restore();
  }
  c.font='bold 17px sans-serif';
  c.fillText('bar',0,80);
  c.restore();
}

// Repair faces west. Use millimetres relative to the port centre for the
// hardware and convert once, where it meets the workshop coordinates.
export function airDrop(layer, inset, place, panel) {
  const axis=122;
  const at=(x,y,out=axis)=>place(1.07+x/1000,1.747+y/1000,out/1000);
  const pin=(a,b,r,color,kind='metal',n=12,end=r)=>
    layer.rod(at(...a),at(...b),r/1000,color,kind,n,end/1000);
  const nut=(a,b,flats,color)=>{
    const g=pin(a,b,flats/Math.sqrt(3),color,'metal',6);
    // A hex union needs six flats instead of interpolated round normals.
    g.copy(g.toNonIndexed());
    g.computeVertexNormals();
  };
  const block=(x,y,out,w,h,d,tone,kind='powder',bevel=0)=>
    layer.box(...at(x,y,out),d/1000,h/1000,w/1000,tone,kind,bevel/1000);
  const iron=0x495153, zinc=0xa9ada9, brass=0xb49256, casting=0xa2a9a9;
  const black=0x212629, red=0xa13a2c;

  // A 3/8-inch branch crosses the closed tool-store wall. Two split
  // clips hold the drop at the same offset as the regulator.
  const feed=-134;
  pin([feed,983,-536],[feed,983,axis-14],8.6,zinc);
  pin([feed,983,-2],[feed,983,6],27,iron,'metal',16,24);
  pin([feed,983,5],[feed,983,12],13,zinc);
  pin([feed,14],[feed,969],8.6,zinc);
  for(const y of [240,797]) {
    panel(1.07+feed/1000,1.747+y/1000,.002,.042,.021,.006,iron);
    pin([feed,y,3],[feed,y,axis],4,zinc,'metal',8);
    pin([feed,y-8],[feed,y+8],11,iron);
    block(feed,y,axis,36,14,3,zinc,'metal');
    for(const s of [-1,1]) layer.bolt(...at(feed+s*14,y,axis+1),.003,zinc,-1,0,0);
  }
  // A cubic quarter circle keeps the inner radius positive on each
  // socket elbow, even at the shoulders of the threaded joints.
  for(const top of [true,false]) {
    const turn=(a,b)=>top?at(feed,983-b,axis-a):at(feed+a,b);
    const bend=new THREE.CubicBezierCurve3(...[turn(17.5,0),turn(7.84,0),
      turn(0,7.84),turn(0,17.5)].map(p=>new THREE.Vector3(...p)));
    layer.add(new THREE.TubeGeometry(bend,7,.0116,10),zinc,'metal');
    for(const flip of [true,false]) {
      const end=t=>flip?turn(t,0):turn(0,t);
      layer.rod(end(16),end(23),.013,iron);
    }
  }

  // Open two-port finger valve. The thumb tab lies along the supply.
  pin([-115,0],[-31,0],8.3,brass);
  for(const x of [-98,-48]) nut([x-8,0],[x+8,0],19,zinc);
  block(-73,0,axis,35,22,28,0x808783,'powder',2);
  pin([-73,0,axis],[-73,0,axis+20],9,black,'powder');
  pin([-73,0,axis+19],[-73,0,axis+26],9,red,'powder',16,8);
  block(-73,0,axis+30,16,4,10,red,'powder',.7);

  // Folded steel neck bracket with a pair of wall anchors. The bell,
  // lock collar, fluted adjustment knob and bowl share a vertical axis.
  block(0,21,1,70,56,4,iron,'metal');
  for(const s of [-1,1]) layer.bolt(...at(25*s,18,2),.006,zinc,-1,0,0);
  block(0,46,77,66,2.3,152,zinc,'metal');
  block(0,0,axis,70,41,61,casting,'powder',3);
  block(0,0,axis,31,33,75,casting,'powder',1.3);
  block(0,-26,axis,70,17,66,0x767d7d,'powder',2);
  pin([0,18],[0,32],31,black,'powder',16,26);
  pin([0,31],[0,55],21,black,'powder',16);
  pin([0,47],[0,54],25,iron,'metal',12);
  pin([0,55],[0,90],21,black,'powder',20);
  pin([0,57],[0,60],21.6,0x383e3f,'powder',20);
  pin([0,89],[0,92],21,black,'powder',20,19);
  for(let j=0;j<12;j++) {
    const a=j*Math.PI/6;
    layer.box(...at(21*Math.sin(a),76,axis-21*Math.cos(a)),.0022,.026,.003,black,'powder',0,-a);
  }
  // Open slots in the guard reveal the smoke-coloured sediment bowl.
  pin([0,-119],[0,-32],25,0x4c4c42,'laminate',16);
  pin([0,-49],[0,-34],29,casting,'powder',20);
  for(let j=0;j<6;j++) {
    const start=j*Math.PI/3+.084;
    layer.add(new THREE.CylinderGeometry(.029,.029,.066,4,1,true,start,Math.PI/3-.168)
      .translate(...at(0,-81)),casting,'powder');
    for(const a of [start,start+Math.PI/3-.168]) {
      layer.box(...at(27*Math.cos(a),-81,axis-27*Math.sin(a)),.004,.066,.0009,casting,'powder',0,a-Math.PI/2);
    }
  }
  pin([0,-120],[0,-113],29,casting,'powder',20);
  pin([0,-133],[0,-119],12,casting,'powder',20,29);
  pin([0,-144],[0,-132],7,black,'powder',8);
  pin([0,-147],[0,-142],8.5,brass,'metal',8);

  // Centre-back gauge. The external 55 mm lip rolls back inside the
  // case, in front of both the warm-white paper and the moving hand.
  nut([0,0,158],[0,0,176],14,brass);
  pin([0,0,172.5],[0,0,197],25.4,0x999f9d,'stainless',36);
  pin([0,0,196.8],[0,0,198],24.5,black,'powder',36);
  const rim=new THREE.LatheGeometry([
    [25.2,195.5],[27,196.7],[27.5,198],[27.5,201],[26.3,202.5],
    [24.5,202.5],[23.2,201.5],[22.9,200],[22.9,197.7],
  ].map(([r,d])=>new THREE.Vector2(r/1000,d/1000)),36);
  layer.add(rim.rotateZ(Math.PI/2).translate(...at(0,0,0)),0xe1e2df,'stainless');
  inset(...at(0,0,198.25),.047,.047,32,352,256,256,-Math.PI/2,0,true,true);
  for(const x of [-2.7,2.7]) pin([x,-9.5,197.9],[x,-9.5,198.7],.96,zinc,'metal',8);
  const angle=Math.PI*(.75+1.5*6.3/10);
  const hand=r=>[r*Math.cos(angle),-r*Math.sin(angle),200.1];
  pin(hand(0),hand(19.3),.74,0x111518,'powder',6,.22);
  const [face]=at(...hand(0));
  pin(hand(0),hand(-7.2),.84,0x111518,'powder',6,2.3)
    .translate(-face,0,0).scale(.2,1,1).translate(face,0,0);
  pin([0,0,197.9],[0,0,200.9],1.98,black,'powder');
  pin([0,0,200.8],[0,0,201.2],.84,zinc,'stainless',8);

  // A push fitting grips 21 mm of tube inside the outlet. Keep the
  // tails straight at both collets and leave slack over the bumper.
  nut([34,0],[46,0],21,zinc);
  pin([45,0],[55,0],9.5,black,'powder');
  pin([54,0],[57.5,0],8.3,0x9dacab,'powder');
  const hose=[at(36.5,0),at(80,0),at(117,-7,128),at(140,-39,141),
    at(142,-119,159),at(153,-154,164),at(170,-167,164)];
  // 52 mm coil OD, 10 mm tube, 16 turns. Wind from the wall side so
  // both ends leave along the horizontal tangent, clear of the drain.
  for(let i=0;i<=192;i++) {
    const a=i*Math.PI/6;
    hose.push(at(188+21*Math.sin(a),-170-15*i/12,185-21*Math.cos(a)));
  }
  hose.push(at(205,-413,164),at(228,-430,167),at(253,-538,177),
    at(291,-626,185),at(358,-620,183),at(386,-529,171),
    at(390,-401,axis),at(390,-340),at(390,-294));
  const line=new THREE.CatmullRomCurve3(hose.map(p=>new THREE.Vector3(...p)));
  line.arcLengthDivisions=720;
  layer.add(new THREE.TubeGeometry(line,252,.005,6),0xb65a28,'laminate');

  // A spring clip catches the neck of the parked check socket. Its
  // release sleeve and recessed bore remain accessible above the clip.
  panel(1.46,1.455,.003,.037,.052,.007,iron);
  layer.bolt(...at(390,-308,6),.004,zinc,-1,0,0);
  block(390,-292,59,18,15,108,iron,'metal');
  for(const s of [-1,1]) block(390+s*10,-292,axis,2,13,24,zinc,'metal');
  const socket=(a,b,r,color,kind='metal',n=14)=>
    pin([390,a],[390,b],r,color,kind,n);
  socket(-315,-311,8.5,black,'powder');
  socket(-312,-284,9.6,brass);
  nut([390,-303],[390,-299],19,zinc);
  socket(-285,-278,12.4,black,'powder');
  socket(-279,-260,14,zinc,'stainless');
  socket(-276,-263,14.2,0x828786);
  socket(-261,-253,11.4,brass);
  socket(-254,-252,9,black,'powder');
  const lip=[[9,-253.5],[9.2,-250.2],[8.4,-249.8],[6.1,-249.8],[6.1,-252.4]];
  layer.add(new THREE.LatheGeometry(lip.map(([r,h])=>new THREE.Vector2(r/1000,h/1000)),16)
    .translate(...at(390,0)),nickel,'stainless');
}
