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
  // Scale on the regulator. Its 63 mm dial faces the repair aisle.
  c.save();
  c.translate(152,564);
  c.fillStyle='#eae7d9'; c.fillRect(-72,-72,144,144);
  c.fillStyle='#252827'; c.font='bold 14px sans-serif';
  c.textAlign='center'; c.textBaseline='middle';
  c.fillText('bar',0,27);
  for(let i=0;i<=50;i++) {
    const a=(.75+i*.03)*Math.PI, x=Math.cos(a), y=Math.sin(a);
    if(i%10===0) c.fillText(String(i/5),x*43,y*43);
    c.save(); c.rotate(a);
    c.fillRect(i%5===0 ? 54:59,-1,i%5===0 ? 11:6,2);
    c.restore();
  }
  c.rotate(1.695*Math.PI);
  c.fillStyle='#a53526'; c.fillRect(-9,-2,66,4);
  c.fillStyle='#252827'; c.beginPath(); c.arc(0,0,5,0,2*Math.PI); c.fill();
  c.restore();
}

// The compressor is on the service side of the tool store partition.
// On the workshop side a stop valve feeds a filter, regulator and air
// line. The free end returns to a clip above the steel rub rail.
export function airDrop(layer, inset, place, panel) {
  const u=1.07, d=.134;
  const iron=0x3e4346, zinc=0x909391, brass=0x967543;
  const at=(y,x=0,out=d)=>place(u+x,y,out);
  const shaft=(lo,hi,r,color)=>layer.rod(at(lo),at(hi),r,color,'metal',12);
  // Penetration, pressed collar and two split pipe clips.
  layer.rod(at(2.73,0,-.06),at(2.73,0,.051),.016,zinc);
  layer.rod(at(2.73,0,0),at(2.73,0,.012),.036,iron);
  layer.pipe([at(2.73,0,.051),at(2.72,0,.103),at(2.69,0,.131),at(2.63)],.016,zinc,'metal',10,8);
  shaft(1.845,2.63,.016,zinc);
  for(const y of [1.96,2.54]) {
    panel(u,y,.057,.038,.016,.116,iron);
    shaft(y-.009,y+.009,.0205,iron);
  }
  shaft(1.825,1.884,.022,brass);
  // Quarter-turn valve, handle aligned with flow.
  layer.rod(at(1.850),at(1.850,0,.175),.0085,brass);
  panel(u,1.901,.177,.018,.12,.006,0x963824);
  panel(u,1.745,.05,.211,.145,.104,iron);
  panel(u,1.745,d,.109,.167,.088,zinc);
  shaft(1.55,1.676,.027,iron);
  shaft(1.56,1.652,.0276,0x807563);
  shaft(1.533,1.555,.009,brass);
  layer.rod(at(1.747,0,.175),at(1.747,0,.201),.035,iron,'paint',24);
  inset(...at(1.747,0,.202),.063,.063,80,492,144,144,-Math.PI/2,0,true,true);
  layer.rod(at(1.73,.046),at(1.73,.1),.012,brass);
  // Thin spiral-return hose, 10 mm outside diameter. Keep the loops
  // clear of the bumper underneath even where the hose turns back up.
  const hose=[at(1.73,.099),at(1.728,.144,.144),at(1.684,.183,.169)];
  for (let i=0;i<=120;i++) {
    const a=i*Math.PI/4;
    hose.push(at(1.60-i*.005,.18+.036*Math.cos(a),.191+.036*Math.sin(a)));
  }
  hose.push(at(.926,.257,.201),at(.948,.338,.186),at(1.206,.364,.169),at(1.384,.352,.122));
  layer.pipe(hose,.005,0xa55a29,'paint',6,240);
  panel(u+.352,1.445,.062,.033,.031,.126,iron);
  layer.rod(at(1.38,.352,.122),at(1.427,.352,.122),.008,gasket);
  layer.rod(at(1.421,.352,.122),at(1.486,.352,.122),.012,brass);
  layer.rod(at(1.47,.352,.122),at(1.494,.352,.122),.014,zinc);
}
