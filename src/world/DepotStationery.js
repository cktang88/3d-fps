import { ageSign } from './maps/Signage.js';
import { MeshStandardMaterial } from 'three';

// The same atlas drives the yard terminals, radio and parcel display.
// The dark anti-glare surface catches the lights in the room. Only the
// panel image loses intensity off axis, leaving that reflection intact.
export function displayMaterial(map, mats) {
  const panel = new MeshStandardMaterial({
    color:0x171b20, roughness:.345, emissive:0xffffff, emissiveMap:map,
    emissiveIntensity:.455,
  });
  panel.name = 'depotLCD';
  panel.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      float lcdEdge = 1. - saturate(dot(normal, normalize(vViewPosition)));
      totalEmissiveRadiance *= 1. - lcdEdge * (.30 + .42 * lcdEdge);
    `);
  };
  panel.customProgramCacheKey = () => 'depotLCD';
  mats.applyUnify(panel,{grime:0,contact:0,streaks:0,wet:0,rmin:.1,sat:1,occ:false});
  return panel;
}

// A shared drawing for the paper diagram, backlit panel and desk copies.
// The number identifies the column (hundreds) and the line (units).
export const yardLines = ['ARRIVAL','SERVICE','TRANSFER','DISPATCH','SIDING'];
export const switchId = (row, column) => (column+1)*100+row+1;
export const crossover = (row, column) => row<yardLines.length-1 && row!==column;

export function trackDisplay(c, text) {
  const label = '#acbabe', amber = '#fdb856';
  for (const [row,line] of yardLines.entries()) {
    const y=52+28*row;
    text(9,y,line,11,row===2 ? amber : label,65);
    c.fillStyle='#747e81';
    c.fillRect(76,y-1,309,2);
    for(let col=0; col<3; col++) {
      const x=103+col*103+row*7, id=switchId(row,col);
      if (crossover(row,col)) {
        c.beginPath(); c.moveTo(x,y); c.lineTo(x+28,y+28);
        c.strokeStyle='#737f84'; c.lineWidth=1.8; c.stroke();
      }
      const hold=id===203;
      c.fillStyle=hold ? amber : '#91a0a5';
      c.fillRect(x-4,y-3,8,6);
      if (hold) c.fillRect(x+3,y-1.5,44,3);
      text(x-9,y-9,String(id),10,hold ? amber : label,24);
      c.fillStyle=hold ? '#ff6855' : id===101 || id===304 ? '#76df91' : '#46585c';
      c.beginPath(); c.arc(x+14,y-7,3.2,0,2*Math.PI); c.fill();
    }
  }
  c.fillStyle='#3a3330'; c.fillRect(0,181,396,31);
  text(10,197,'203   INSPECTION   /   HOLD 024',16,amber);
}

// The wall sheets and the documents on the desks are printed on A4.
// Only the archive copy has a release stamp. The driver's copy is blank.
export const forms = [[401,808],[825,1028],[825,1250],[412,1478],[572,1478],[732,1478],
  [0,1833],[160,1833],[320,1833],[480,1833],[640,1833]];

export const paperwork = [
  ['WAYBILL','NY-016  /  101',['Steel coils','West yard','Outbound','Bay 01'],'Records copy'],
  ['SHIFT LOG','NORTH YARD',['01  Accept 911','02  Hold 024','03  Inspect 203','04  Pack 165','05  6 of 8'],'Relay at handoff'],
  ['HOLD  203','TRANSFER',['Lot    NY-024','Isolate points','Check switch','Confirm by radio','Release by'],'Control only'],
  ['DRIVERS','CHECK IN',['Bring waybill','Sign register','Wait for call','Collect pass'],'Desk 03'],
  ['PPE','YARD ACCESS',['Safety boots','Hi-vis vest','Hard hat','Eye protection'],'Use marked paths'],
  ['CARTONS','PACKING LIST',['NY-165   304','Brass fittings','01 / 02 / 03','04 / 05 / 06','07 / 08   due'],'6 of 8 packed'],
  ['ARRIVAL','DRIVER COPY',['Reference','Registration','Driver','Time in','Signature'],'Hand to clerk'],
  ['ROUTING','NY-165   304',['Collect labels','Shipping  04','Move to shed','Parcels   06'],'Scan each carton'],
  ['RADIO LOG','CH 2  /  YARD',['01   Dispatch','024   Held','02   Control','203   Inspect','03   Parcels','165   Two due'],'Read back orders'],
  ['HANDOVER','NORTH YARD',['024   Held','203   Inspect','165   Pack 2','Incoming clerk','Outgoing clerk'],'Sign both copies'],
  ['WORK LIST','DISPATCH',['101  Steel coils','203  On hold','304  Brass','305  Fuel pumps','202  Brake shoes'],'Confirm with ops'],
];

export function officePaper(c,text) {
  // Only the green channel readout is luminous. The controls are on the
  // same matte faceplate as the speaker slots and four mounting screws.
  c.fillStyle='#5c6c6b'; c.fillRect(802,1834,218,115);
  c.fillStyle='#1d2c30'; c.fillRect(824,1844,105,29);
  for (let row=0; row<4; row++) for (let col=0; col<3; col++) {
    const x=948+col*20, y=1846+row*23;
    c.fillStyle=col===2 && row===3 ? '#935141' : '#222e31';
    c.fillRect(x,y,17,19);
    text(x+4,y+10,'123456789*0#'[row*3+col],13,'#d3dec6',13);
  }
  c.fillStyle='#242726';
  for (let j=0;j<8;j++) c.fillRect(817,1886+j*6,39,3);
  for (const x of [810,1011]) for (const y of [1841,1942]) {
    c.fillStyle='#b0ada1'; c.beginPath(); c.arc(x,y,3,0,Math.PI*2); c.fill();
    c.fillStyle='#364445'; c.fillRect(x-2,y,4,1);
  }
  text(866,1934,'VOL    SQ',9,'#e3ddbe',62);
  c.fillStyle='#7eaa8d'; c.fillRect(804,1955,208,50);
  text(813,1981,'CH 02   YARD',25,'#12292b',187);

  for(const [i,[title,sub,rows,foot]] of paperwork.entries()) {
    const [x,y]=forms[i];
    const safety=i===2 || i===4, col=safety ? '#823823' : i===5 || i===7 ? '#38594d' : '#234654';
    const stock=safety?'#efd196':i===6?'#eee8d6':i===7?'#c6d8d3':'#e2dcc4';
    c.fillStyle=stock; c.fillRect(x,y,154,212);
    c.fillStyle=col; c.fillRect(x+5,y+5,144,32);
    text(x+11,y+22,title,21,'#fff6dc',132);
    text(x+10,y+51,sub,14,col,134);
    c.fillStyle=col; c.fillRect(x+10,y+63,134,1);
    for (const [r,row] of rows.entries()) {
      const yy=y+75+r*18;
      c.fillStyle='#9a947d'; c.fillRect(x+9,yy+9,136,0.9);
      if (i===3 || i===4 || i===5) {
        c.strokeStyle=col; c.lineWidth=1;
        c.strokeRect(x+11,yy-4,8,8);
        if (i===5 && r<4) {
          c.beginPath(); c.moveTo(x+12,yy-2); c.lineTo(x+15,yy+2);
          c.lineTo(x+20,yy-6); c.strokeStyle='#244169'; c.lineWidth=1.6; c.stroke();
        }
        text(x+25,yy,row,11,'#383931',118);
      } else {
        text(x+11,yy,row,i===6?10:12,i===6?'#595851':'#293947',132);
      }
    }
    if (i===0) {
      c.save(); c.translate(x+80,y+153); c.rotate(-0.15);
      c.strokeStyle='#8b372b'; c.lineWidth=2; c.strokeRect(-48,-12,96,24);
      text(-42,0,'CLEARED',19,'#8b372b',84); c.restore();
    }
    if (i===5) {
      c.fillStyle=col;
      for(let j=0;j<8;j++) {
        c.fillStyle=j<6?col:'#b4ae98'; c.fillRect(x+11+j*16.5,y+165,14,10);
      }
    }
    text(x+10,y+190,foot,13,col,133);
    text(x+10,y+202,'NY / '+String(i+1).padStart(2,'0')+'     OPERATIONS',7,'#635f52',130);
    if(i!==6) ageSign(c,x,y,154,212,430+i,'paper');
  }
}

const departments = ['WAYBILLS','RELEASES','DRIVERS','CARTONS','ROUTING','SURVEYS','POINTS','RADIO'];
const deskTabs = {
  collection: ['A - H','I - P','Q - Z'],
  records: ['JAN FEB','MAR APR','MAY JUN','JUL AUG','SEP OCT','NOV DEC'],
  planning: ['100 LINE','200 LINE','300 LINE'],
};

// A column reads from the top down. The second column is on the
// worker's right even on the opposite wall. Each office files its own
// series of numbered records. Pickup binders use the driver's surname.
export function fileIndex(banks) {
  const cards = [], drawers = [], binders = {};
  const card = (name, range, stock) => cards.push({name,range,stock})-1;
  for (const [i,[,,,cols,side,rows=4]] of banks.entries()) {
    const ids = [];
    for (let n=0; n<cols*rows; n++) {
      const from = String(n*100+1).padStart(3,'0');
      ids[n] = card(departments[i], from+'–'+(n+1)*100, i%4);
    }
    drawers.push((column, row) => ids[(side>0 ? column : cols-1-column)*rows + rows-1-row]);
  }
  for (const [i,[job,tabs]] of Object.entries(deskTabs).entries()) {
    binders[job] = tabs.map(tab=>card(['PICKUP','RETURNS','TRACKS'][i],tab,i));
  }
  return { cards, drawers, binders };
}

export function labelRect(id) {
  return [2+(id%15)*68,1696+Math.floor(id/15)*22,66,22];
}
