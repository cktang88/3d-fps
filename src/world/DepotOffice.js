import * as THREE from 'three';

// The room numbers on the street match the destination side of the door.
// A driver coming from the yard needs Check-in. Operations staff take the
// second entrance straight to the stairs. The rear door is the records room.
export const officeDoors = [
  { x:-2.4, z:32, outside:Math.PI, room:2, canopy:-1 },
  { x:5.7, z:32, outside:Math.PI, room:7, canopy:-1 },
  { x:-9.5, z:44, outside:0, room:1, canopy:1 },
  { x:-14, z:35.5, outside:-Math.PI/2, room:0 },
  { x:10, z:42, outside:Math.PI/2, room:3 },
];

// Local X is the worker's right, positive Z runs toward their chair.
// The rear of the standing counter faces the public entrance at Z = 32.
export const officeDesks = [
  [-9,34.3,'dispatch'], [-11.6,40.7,'records'],
  [.45,35.4,'reception'], [2.07,35.4,'collection'], [1.2,41.1,'shipping'],
  [-9,35.25,'planning'], [-9.65,40.95,'briefing'],
  [.8,35.6,'control'], [2.42,35.6,'radio'], [1.05,41.15,'handover'],
].map(([x,z,job],i) => {
  const standing = job === 'reception' || job === 'collection';
  const base = i < 5 ? .06 : 3.4;
  const height = standing ? .99 : .78;
  const side = standing ? 1 : -1;
  return { x,z,job,base,height,top:base+height,standing,side,axis:x+side*.235 };
});

export function officeCanopies(level, solid, box) {
  for (const { x,z,canopy:s } of officeDoors) {
    if (!s) continue;
    // The single canopy casting the shadow also stops the rain. Both
    // diagonal stays land on brick, outside the door trim and the glass.
    const roof = level.box('metalPainted',x,3.41,z+s*1.28,4.64,.14,2.59,
      { map:false, nav:false, collide:false });
    level.rainShelter(roof);
    solid.box(x,3.35,z+s*2.57,4.72,.225,.14,0x385b5e,'paint',.014);
    solid.box(x,3.467,z+s*2.615,4.77,.042,.15,0x738587,'metal',.008);
    for (const k of [-1,1]) {
      const u=x+k*2.05;
      solid.box(u,2.89,z+s*.204,.16,1.23,.105,0x344049,'metal',.009);
      solid.rod([u,2.4,z+s*.25],[u,3.24,z+s*2.39],.047,0x899594,'metal');
      solid.box(u,3.27,z+s*1.41,.12,.14,2.38,0x556f72,'paint');
      for (const y of [2.34,2.56,3.19]) solid.bolt(u,y,z+s*.258,.026,0x99a29f,0,0,s);
    }
    // The visitor sees the room plate on the fascia. A single weatherproof
    // fitting lights the threshold from just behind it.
    solid.box(x,3.296,z+s*1.25,1.16,.09,.16,0x4d5658,'metal',.015);
    box(0xeee5cf,x,3.237,z+s*1.25,1.06,.031,.129,0,true);
    solid.rod([x+.47,3.31,z+s*.15],[x+.47,3.31,z+s*1.25],.014,0x68726f);
  }
}

// File fronts face an aisle and the low banks double as archive shelves.
// Preserve one solid cabinet hull for collision and navigation.
export const officeFiles = [
  [-12.5,37.55,.06,3,-1], [-6.5,42.95,.06,3,-1],
  [1.2,38.45,.06,4,1,2], [6.05,40.75,.06,2,-1],
  [-5.36,37.55,3.4,3,-1], [-12.35,43.42,3.4,3,-1,2],
  [1.55,38.45,3.4,3,1], [3.1,43.42,3.4,3,-1,2],
];

const ink = 0x23292d, steel = 0x808681, paper = 0xe0d4b8;
const screens = ['reception', 'dispatch', 'shipping', 'control'];
export const forms = [[401,808],[825,1028],[825,1250],[412,1478],[572,1478],[732,1478]];
const records = [
  ['016','Steel coils','101','OUT','West yard'],
  ['911','Coal hoppers','302','IN','Service'],
  ['024','Transfer','203','HOLD','Inspection'],
  ['165','Brass fittings','304','PACK','Parcels'],
  ['933','Fuel pumps','305','PARK','Siding'],
  ['782','Brake shoes','202','WAIT','Service'],
  ['193','Empty flats','105','PARK','Siding'],
];

// Static operational states stay consistent when a match changes the hour.
// 024 is held at transfer switch 203 on both consoles and on the wall sheet.
function officeAtlas(c) {
  c.save();
  c.textBaseline='middle';
  const text = (x,y,label,px,color,w=370) => {
    c.font='bold '+px+'px monospace';
    c.fillStyle=color;
    c.fillText(label,x,y,w);
  };
  const label = '#e1edf1', green = '#a4dfb9', amber = '#ffbd67', blue = '#83beca';
  for (const [i,job] of screens.entries()) {
    c.save();
    c.translate((i%2)*404,1028+222*Math.floor(i/2));
    c.fillStyle='#101d27'; c.fillRect(0,0,396,212);
    c.fillStyle='#254354'; c.fillRect(0,0,396,32);
    text(12,18,['DRIVER CHECK-IN','DISPATCH    /    TRANSFER','SHIPPING    /    LOT 165','NORTH YARD    /    SWITCHES'][i],18,label);
    if (job==='reception') {
      text(18,60,'BOOKING REFERENCE',16,blue);
      c.fillStyle='#436371'; c.fillRect(17,76,361,46);
      text(33,100,'NY - _ _ _ - _ _',24,label);
      text(17,149,'SCAN OR ENTER WAYBILL',17,green);
      text(17,187,'F2   LOOK UP       F4   REPRINT',14,blue);
    } else if (job==='dispatch') {
      text(12,43,'LOT   CONSIGNMENT       TRACK   STATE   DESTINATION',11,blue);
      for (const [j,[lot,goods,track,state,to]] of records.entries()) {
        const y=61+j*18;
        c.fillStyle=j===2?'#81432b':j%2?'#203b45':'#162e39'; c.fillRect(6,y-8,384,17);
        text(12,y,lot,13,blue);
        text(50,y,goods,13,label,129);
        text(191,y,track,13,label);
        text(246,y,state,13,j===2?amber:green);
        text(299,y,to,13,label,89);
      }
      c.fillStyle='#254354'; c.fillRect(0,182,396,30);
      text(12,197,'024  /  Inspect switch 203 before release',14,amber);
    } else if (job==='shipping') {
      text(15,57,'BRASS FITTINGS',21,label);
      text(15,87,'TRACK 304     /     CARTONS',17,blue);
      text(15,122,'06 / 08',28,green);
      for (let j=0;j<8;j++) {
        c.fillStyle=j<6?'#6ab497':'#435869'; c.fillRect(15+45*j,144,40,12);
      }
      text(15,178,'NEXT    NY-165-07   /   PRINT LABEL',15,label);
      text(15,198,'LABELS   READY       LAST    NY-165-06',11,blue);
    } else {
      for (let j=0;j<3;j++) {
        const y=57+j*42;
        text(12,y,['102','103','104'][j],15,label);
        c.fillStyle=j===1?amber:green; c.fillRect(55,y-2,278,4);
        for (const x of [116,255]) {
          c.fillRect(x-6,y-6,12,12);
          if (x===116) text(x-13,y-12,String(202+j),13,label);
        }
        text(345,y,String(302+j),15,label);
      }
      text(12,186,'203   INSPECTION   /   HOLD 024',17,amber);
    }
    c.restore();
  }
  // Full-size and staggered key groups survive minification as one print
  // instead of several hundred subpixel, high-contrast box edges per desk.
  c.fillStyle='#151919'; c.fillRect(0,808,396,146);
  for (let r=0;r<6;r++) for(let k=0;k<17;k++) {
    if ((r===5 && k>3 && k<10) || k===14 && r<4) continue;
    const x=6+22.6*k+(k<14 && r>1 && r<5?(r-2)*3:0), y=814+23*r;
    c.fillStyle=r===0?'#474b4d':'#3b4041';
    c.fillRect(x,y,r===5&&k===3?156:20,20);
    const legends=[' 1234567890-=  PS',' 1234567890-=  HI',' QWERTYUIOP[]  ED',' ASDFGHJKL;:   PU',' ZXCVBNM,./    ↑ ','              ←↓→'];
    if (legends[r][k] && legends[r][k]!==' ') text(x+4,y+9,legends[r][k],10,'#bbbeba');
    else if (r<5) { c.fillStyle='#969d99'; c.fillRect(x+4,y+6,9,2); }
    c.fillStyle='#5b5e5e'; c.fillRect(x,y,19,1);
  }
  // Two additional sheets share the narrow strip beside the screens.
  for(let j=0;j<2;j++) {
    const [x,y]=forms[j+1];
    c.fillStyle=j?'#ceb578':'#ded8c0'; c.fillRect(x,y,154,212);
    c.fillStyle=j?'#6a3127':'#1a4249'; c.fillRect(x+7,y+8,140,35);
    text(x+14,y+26,j?'HOLD   203':'SHIFT LOG',21,'#fff0cc',126);
    text(x+10,y+62,j?'CHECK SWITCH':'NORTH YARD',15,'#3f3e37',135);
    for(let r=0;r<7;r++) {
      c.fillStyle='#837768'; c.fillRect(x+9,y+83+r*17,133,1);
      if (r<(j?3:5)) {
        c.fillStyle='#46444a'; c.fillRect(x+12,y+78+r*17,11,2);
        c.fillRect(x+34,y+78+r*17,22+(r*41)%65,2);
      }
    }
  }
  // Parcel sorting board. Keep its UVs separate from the office keyboards.
  c.fillStyle='#12212b'; c.fillRect(0,1478,396,212);
  c.fillStyle='#304957'; c.fillRect(0,1478,396,38);
  text(12,1498,'06  PARCELS     /     OUTBOUND',19,label);
  text(14,1537,'LOT       TRACK    CARTONS    STATUS',14,blue);
  text(14,1572,'NY-165    304      06 / 08    PACK',17,green);
  text(14,1608,'NY-024    203         —       HOLD',17,amber);
  text(14,1661,'LABELS   /   COLLECT AT SHIPPING 04',15,label);
  for(const [j,head,sub,foot] of [
    [3,'DRIVERS','CHECK IN','Documents ready'],
    [4,'PPE','YARD ACCESS','Safety boots'],
    [5,'CARTONS','PACKING LIST','Lot 165   6 of 8'],
  ]) {
    const [x,y]=forms[j], hue=j===3?'#285668':j===4?'#873621':'#436452';
    c.fillStyle='#e6dbbe'; c.fillRect(x,y,154,212);
    c.fillStyle=hue; c.fillRect(x+5,y+5,144,38);
    text(x+13,y+25,head,23,'#fff5d7',128);
    text(x+11,y+64,sub,18,hue,132);
    for(let k=0;k<4;k++) {
      c.fillStyle='#6c6456'; c.fillRect(x+10,y+89+k*19,10,9);
      c.fillRect(x+28,y+89+k*19,71+((k+1)*j*3)%48,3);
      c.fillRect(x+28,y+96+k*19,44+k*15,2);
    }
    text(x+10,y+187,foot,13,'#534837',134);
  }
  for(let j=0;j<24;j++) {
    const x=2+(j%8)*127,y=1702+Math.floor(j/8)*54;
    c.fillStyle=['#eee1be','#c9dcdb','#e1bb83'][Math.floor(j/8)]; c.fillRect(x,y,124,51);
    text(x+7,y+14,['FREIGHT','OPERATIONS','ARCHIVE'][Math.floor(j/8)],13,'#303737',111);
    text(x+8,y+35,String(j*40+1).padStart(3,'0')+' – '+String((j+1)*40).padStart(3,'0'),18,'#423d38',110);
  }
  c.restore();
}

export function dressOffice(solid, box, inset, c) {
  officeAtlas(c);
  for (const {x,z,job,base,top,axis,standing,side:s} of officeDesks) {
    const yaw = s===1?0:Math.PI, h = top-base;
    const slab = (u,v,w,a,b,d,tint,kind='laminate',round=0) =>
      solid.box(x+u*s,top+v,z+w*s,a,b,d,tint,kind,round);
    const sheet = (u,w,i,turn=0,v=.006) => {
      const [px,py]=forms[i];
      inset(x+u*s,top+v,z+w*s,.21,.291,px,py,154,212,yaw+turn,-Math.PI/2,true);
    };
    // Rounded edge band, a writing surface, inset apron and toe clearance.
    // One 43 cm steel pedestal stays left of the 92 cm knee space.
    slab(0,-.035,0,1.6,.061,.8,0x524136,'laminate',.008);
    slab(0,-.005,0,1.595,.01,.796,0x9f805e,'oak');
    const bottom = standing ? .086 : .295;
    slab(0,-(h-bottom+.06)/2,-.349,1.516,h-bottom-.06,.036,standing?0x41585b:0x657471,'powder');
    if (standing) {
      slab(0,-h+.053,-.321,1.49,.10,.032,0x252e30,'powder');
      slab(0,-.113,-.374,1.52,.023,.018,0xa2aaa5,'metal');
    }
    const dh=h-.132;
    slab(-.5,-.066-dh/2,0,.44,dh,.643,0x364347,'powder',.009);
    slab(-.5,-h+.034,0,.403,.068,.562,0x252c2c,'powder');
    let rowY=-.066;
    for (const depth of [dh*.245,dh*.285,dh*.47]) {
      slab(-.5,rowY-depth/2,.326,.414,depth-.009,.016,0x5b6a6b,'powder',.004);
      slab(-.5,rowY-.06,.34,.173,.033,.014,ink);
      slab(-.5,rowY-.051,.353,.175,.017,.025,0xa3a59f,'metal');
      rowY-=depth;
    }
    for (const edge of [-.296,.296]) {
      slab(.72,-(h+.06)/2,edge,.055,h-.06,.055,steel,'metal');
      slab(.72,-h+.013,edge,.067,.026,.067,ink);
    }
    slab(.72,-.105,0,.055,.08,.63,steel,'metal');
    const index=screens.indexOf(job);
    if(index>=0) {
      const lift = standing?.075:0, face=top+.286+lift;
      slab(.235,.012,-.179,.255,.024,.173,ink,'laminate',.009);
      slab(.235,.116+lift/2,-.198,.057,.21+lift,.041,0x353e43);
      slab(.235,.286+lift,-.166,.559,.319,.046,0x272d30,'laminate',.008);
      inset(axis,face+.005,z-.141*s,.531,.284,index%2*404,1028+222*Math.floor(index/2),396,212,yaw,0,false);
      box(0x70e3b1,axis+.234*s,face-.149,z-.141*s,.01,.003,.003,0,true);
      // Rear ventilation slots, service sticker and power through the desk.
      for (let j=0;j<4;j++) slab(.235,.375+lift+.007*j,-.19,.298,.003,.004,0x11191c);
      slab(.079,.208+lift,-.19,.085,.029,.003,0x918e7a);
      const gx=axis-.203*s;
      solid.rod([gx,top,z-.296*s],[gx,top+.005,z-.296*s],.032,ink,'laminate');
      solid.pipe([[axis-.058*s,face-.106,z-.19*s],[axis-.073*s,top+.051,z-.249*s],
        [gx,top+.012,z-.296*s],[gx,top-.05,z-.296*s]],.005,ink,'laminate',6,9);
      // A wired keyboard and a mouse to the right. The narrower station
      // leaves enough room on the left for the driver to sign a document.
      slab(.235,.013,.18,.412,.026,.154,0x21272b,'laminate',.008);
      inset(axis,top+.027,z+.18*s,.404,.145,0,808,396,146,yaw,-Math.PI/2,true);
      solid.pipe([[axis-.13*s,top+.013,z+.11*s],[gx-.03*s,top+.006,z-.04*s],
        [gx,top+.012,z-.296*s]],.0028,ink,'laminate',5,7);
      slab(.54,.002,.17,.174,.004,.216,0x374144);
      slab(.542,.022,.18,.064,.037,.106,0x202628,'laminate',.016);
      slab(.542,.039,.161,.008,.005,.024,0x63676b);
      slab(.235,-.154,-.253,.294,.173,.079,0x343e40);
    }
    if (job==='reception' || job==='shipping' || job==='records') {
      const at = job==='reception'?-.14:.14, angle=job==='shipping'?.14:0;
      solid.box(x-s*.45,top+.009,z+at*s,.247,.018,.327,0x795430,'wood',.005,angle);
      sheet(-.45,at,0,job==='reception'?Math.PI:angle,.019);
      const clip = job==='reception' ? 1 : -1;
      slab(-.45+.133*clip*Math.sin(angle),.023,at+.133*clip*Math.cos(angle),.091,.009,.021,steel,'metal',.003);
      if (job==='reception') {
        // The pen and slip are on the driver's side. Keep the queue private.
        solid.rod([x-.285,top+.006,z-.174],[x-.255,top+.006,z-.027],.006,0x22354f);
        // Counter scanner, angled toward the clerk on the other side of
        // the clipboard. The reader and the keyboard share a cable gland.
        slab(-.509,.018,.185,.138,.036,.119,ink,'laminate',.013);
        slab(-.509,.076,.167,.044,.099,.041,0x4e575a);
        slab(-.509,.139,.182,.137,.097,.086,ink,'laminate',.016);
        slab(-.509,.143,.225,.105,.063,.006,0x5e6465);
        slab(-.509,.143,.23,.095,.05,.006,0x341c20,'glass');
        box(0x75c49f,x-.509,top+.182,z+.223,.016,.005,.004,0,true);
        solid.pipe([[x-.453,top+.015,z+.163],[x-.21,top+.006,z+.109],
          [x-.132,top+.006,z-.19],[x+.032,top+.01,z-.296]],.0033,ink,'laminate',5,10);
      } else if (job==='shipping') {
        // Thermal labels feed toward the operator from the rear of the desk.
        slab(-.482,.087,-.216,.239,.174,.242,0x404c54,'laminate',.019);
        slab(-.482,.145,-.208,.231,.084,.236,0x747f7b,'laminate',.015);
        slab(-.482,.096,-.086,.171,.029,.018,ink);
        slab(-.482,.094,-.052,.131,.003,.076,paper);
        for(let i=0;i<17;i++) slab(-.53+i*.006,.096,-.047,i%3?.002:.004,.002,.028,ink);
        solid.pipe([[x+.477,top+.061,z+.33],[x+.41,top+.009,z+.354],
          [x+.22,top+.006,z+.313],[x-.032,top+.011,z+.296]],.004,ink,'laminate',6,10);
        box(0x74c68d,x+.392,top+.134,z+.088,.01,.009,.008,0,true);
      }
    }
    if (['collection','records','planning'].includes(job)) {
      const n=job==='records'?6:3;
      for (let i=0;i<n;i++) {
        const u=(job==='collection'?-.44:-.17)+i*.079, height=.304+(i%3)*.008;
        slab(u,height/2,-.175,.072,height,.251,[0x416e72,0x96422a,0x445063,0xb09259][i%4],'laminate',.004);
        slab(u,.207,-.047,.058,.111,.005,paper);
        inset(x+u*s,top+.207,z-.043*s,.054,.021,2+i*127,job==='records'?1810:1702,124,51,yaw,0,true);
        slab(u,.071,-.046,.026,.024,.007,ink);
      }
    }
    if (job==='control' || job==='radio' || job==='handover' || job==='planning') {
      sheet(-.47,.112,job==='control'?2:1,job==='planning'?-.28:.05,.003);
    }
    if (job==='briefing') {
      // The pendant is a reading light over a marked-up route sheet.
      slab(.065,.006,0,.70,.012,.475,0x866546,'wood');
      sheet(-.103,0,1,-.024,.013);
      sheet(.182,.012,2,.067,.013);
      solid.rod([x-.487,top+.006,z+.14],[x-.54,top+.006,z-.038],.006,0xa13227);
    }
    if (!standing) {
      // Varnished plywood seat, slight rake on the back and a painted tube
      // frame. The back posts meet the underside of the seat and rise just
      // behind the backrest. Pads keep the tubes clear of the tile.
      const cz=z-.42;
      solid.box(axis,base+.45,cz,.447,.038,.418,0xb28058,'oak',.013);
      solid.box(axis,base+.759,cz-.196,.442,.215,.036,0xa16e4a,'oak',.011,0,-.089);
      for(const dx of [-.184,.184]) {
        const rear=[axis+dx,base+.423,cz-.201], front=[axis+dx,base+.423,cz+.17];
        solid.rod(rear,front,.013,0x687675,'powder',8);
        for(const [i,end] of [rear,front].entries()) {
          const foot=[end[0],base+.016,end[2]+(i?.029:-.028)];
          solid.rod(foot,end,.014,0x5c6f6d,'powder',8);
          solid.rod([foot[0],base,foot[2]],foot,.018,ink,'laminate',8);
        }
        solid.rod(rear,[axis+dx,base+.833,cz-.232],.013,0x657874,'powder',8);
        for (const y of [.703,.808]) solid.bolt(axis+dx,base+y,cz-.177-(y-.759)*.089,.009,steel,0,0,1);
      }
    }
    if (job==='dispatch') {
      const mx=x+.49,mz=z-.047;
      solid.rod([mx,top,mz],[mx,top+.105,mz],.044,0x4b8581,'laminate',16,.047);
      solid.rod([mx,top+.105,mz],[mx,top+.108,mz],.048,paper,'laminate',16);
      solid.rod([mx,top+.108,mz],[mx,top+.11,mz],.041,0x341f16,'laminate',16);
      solid.add(new THREE.TorusGeometry(.03,.0065,6,14).translate(mx+.046,top+.058,mz),0x4b8581,'laminate');
    }
  }
  // Powder-coated archive banks. Recessed bases and folded drawer lips
  // catch the overhead light without making the cabinet a black mirror.
  for (const [bank,[x,z,y,cols,s,rows=4]] of officeFiles.entries()) {
    const w=cols*.55,h=rows*.44+.09, face=z+s*.32;
    solid.box(x,y+h/2,z,w,h,.637,0x485050,'powder',.012);
    solid.box(x,y+.041,face,.99*w,.075,.017,0x313936,'powder');
    for (let col=0;col<cols;col++) {
      const u=x-w/2+col*.55+.275;
      for(let j=0;j<rows;j++) {
        const v=y+.28+j*.44, id=(bank*12+col*rows+rows-j-1)%24;
        solid.box(u,v,face,.533,.425,.024,bank===0||bank===3?0x8d948b:0x708380,'powder',.005);
        solid.box(u,v+.071,face+s*.018,.144,.061,.012,0x5d6764,'metal');
        inset(u,v+.071,face+s*.025,.132,.051,2+(id%8)*127,1702+Math.floor(id/8)*54,124,51,s>0?0:Math.PI,0,true);
        solid.box(u,v-.018,face+s*.018,.174,.042,.012,ink,'laminate');
        solid.box(u,v,face+s*.034,.179,.021,.041,0xb8b6a3,'stainless',.004);
      }
    }
  }
  // Safety and shift notices at the stair, two older slips still pinned
  // underneath. Clear waybills belong with the outgoing parcels.
  solid.box(5.89,1.76,37.909,1.47,1.22,.04,0x4d4135,'wood');
  solid.box(5.89,1.76,37.883,1.421,1.17,.036,0xa37e57,'wood');
  for(const [i,x,y,j] of [[0,5.48,2.04,3],[1,6.22,2.07,4],[2,5.83,1.62,1],[3,6.17,1.52,2]]) {
    inset(x,y,37.859,.252,.35,...forms[j],154,212,Math.PI,0,true);
    solid.bolt(x,y+.15,37.854,.013,i===1?0xbf4828:0x366e74,0,0,-1);
  }
}
