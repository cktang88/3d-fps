import * as THREE from 'three';
import { photo } from './TidewayArtwork.js';

// Printed matter in the station newsagent. A cover has one rectangle in
// the existing 1024 × 2048 sheet. Allocate whole copies to each bay so a
// post never cuts a title in half. The same publication can be two deep.
export const editions = [
  ['Shore','boats','Boat yards','Summer on the hard','#bc3827'],
  ['INLAND','bridge','Railways','Crossing the river','#256076'],
  ['Explore','cove','South bound','Quiet beaches by train','#f5be3b'],
  ['Harbour','lighthouse','After dark','A keeper’s diary','#273a48'],
  ['WAYFARER','dome','City walks','Eight days on foot','#f6f1d9'],
  ['Passage','surf','Pilot guide','Reading the swell','#2c7384'],
  ['TRAIL','ridge','Open hills','Coastal paths and maps','#df642d'],
  ['Viewfinder','night','Night ports','Long exposures on film','#e3d997'],
  ['Fieldwork','clouds','Down to earth','A year of wildflowers','#315739'],
  ['Living','cafe','Small spaces','The light by the window','#f9f0e7'],
  ['Studio','christmas','At home','The winter collection','#912c3c'],
  ['Horizons','headland','Out west','A weekend by the sea','#454d66'],
  ['SPECTRUM','sky','Late light','The science of sunsets','#c91b26'],
  ['Island','shade','Beyond the bay','Ferries to the islands','#e7bf57'],
  ['Weather','sunrise','Sea change','When the tides turn','#325b80'],
  ['DIVER','wreck','The last trip','A wreck in shallow water','#1e4246'],
  ['CROSSWORD',null,'200 grids','The cryptic selection','#195993'],
  ['WORD PLAY',null,'Travel size','Puzzles for all ages','#bc3d51'],
];
const novels = [
  ['HOMEWARD','A. MORROW','sunrise'], ['THE HARBOUR','M. HUGHES','boats'],
  ['LOW WATER','J. KELLER','headland'], ['NORTH SEA','P. FENNER','lighthouse'],
  ['SALT','E. MARTIN','surf'], ['THE CROSSING','H. REID','night'],
];
const flavors = [
  ['#c53130','Ready salted'], ['#1562a0','Cheese & onion'], ['#1a7256','Salt & vinegar'],
  ['#ac3964','Prawn cocktail'], ['#5b315d','Smoky bacon'], ['#b77229','Roast chicken'],
];
const sweets = [
  ['#663326','Cocoa','95p'], ['#d59226','Honeycomb','£1.15'], ['#98334a','Fruit Chews','85p'],
  ['#2f6952','After Mint','£1.35'], ['#295881','Crisp Bar','£1.00'], ['#885127','Caramel','£1.20'],
  ['#b32c23','Wafers','95p'], ['#663c82','Hazelnut','£1.25'],
];
const ink = '#192634', paper = '#faf6e9';
const rect = (c,x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
function type(c,str,x,y,size,color,width,font='sans-serif',weight='bold') {
  c.font=weight+' '+size+'px '+font;
  c.fillStyle=color;
  c.fillText(str,x,y,width);
}
function bars(c,x,y,w) {
  rect(c,x,y,w,16,'#faf8f1');
  for(let i=0;i<17;i++) rect(c,x+2+i*(w-4)/17,y+2,i%3===2?1.7:.8,11,ink);
}
function fade(c,w,h,alpha=.75) {
  const shade=c.createLinearGradient(0,0,0,h);
  shade.addColorStop(0,'rgba(0,0,0,.32)');
  shade.addColorStop(.47,'rgba(0,0,0,0)');
  shade.addColorStop(1,'rgba(0,0,0,'+alpha+')');
  rect(c,0,0,w,h,shade);
}
function cell(c,[x,y,w,h],draw) {
  c.save();
  c.translate(x,y);
  c.beginPath(); c.rect(0,0,w,h); c.clip();
  c.textAlign='left';
  draw(w,h);
  c.restore();
}

function issue(i) { return [i%6*170,[0,1,7][Math.floor(i/6)]*256,170,256]; }
function book(i) { return [i*112,512,112,210]; }
function spine(i) { return [672+i*29,512,29,210]; }
function packet(i) { return [i*164,768,164,226]; }
function bar(i) { return [128*i,1024,128,200]; }
function price(i) { return [128*i,1224,128,52]; }
const bands = ['#235163','#c64536','#456b51','#be8948','#692c43','#37405c'];
export function newsPrint(c, photos) {
  accessoryPrint(c);
  paperPrint(c,photos);
  for (const [i,[title,picture,line,story,accent]] of editions.entries()) {
    cell(c,issue(i),(w,h)=>{
      const serif=i%3===0, typeface=serif?'Georgia,serif':'sans-serif';
      if (picture) photo(c,photos,picture,0,0,w,h,.5,i%2?.35:.65);
      else {
        rect(c,0,0,w,h,'#f5dc80');
        c.translate(-4,8);
        for(let y=0;y<10;y++) for(let x=0;x<12;x++) {
          const color=(x*x+13*y+i)%5===0?ink:paper;
          rect(c,9+14*x,53+14*y,13,13,color);
          if (color===paper) type(c,String.fromCharCode(65+(x*23+y*7+i)%26),12+14*x,63+14*y,10,ink,10);
        }
        c.translate(4,-8);
      }
      fade(c,w,h);
      const light=i%3===1 || i===2 || i===13;
      if (i%4!==0) rect(c,0,0,w,50,accent);
      if (i%4===0) rect(c,0,0,w,5,accent);
      type(c,title,7,38,serif?39:31,light && i%4!==0?ink:paper,156,typeface,'900');
      type(c,'NO. '+(52+i*7)+'     •     £'+(i%3+3)+'.50',10,65,10,paper,141);
      rect(c,8,155,41,5,accent);
      type(c,line,8,185,24,paper,153,typeface);
      type(c,story,8,204,13,paper,150);
      type(c,i%2?'IN THIS ISSUE':'SPECIAL EDITION',9,231,9,paper,95);
      bars(c,118,224,42);
      rect(c,1,0,4,h,'rgba(0,0,0,.18)');
    });
  }
  for(const [i,[title,writer,pic]] of novels.entries()) {
    cell(c,book(i),(w,h)=>{
      photo(c,photos,pic,0,0,w,h); fade(c,w,h);
      c.textAlign='center';
      type(c,title,w/2,43,22,paper,w-10,'Georgia,serif');
      rect(c,37,55,38,2,paper);
      type(c,writer,w/2,h-16,12,paper,w-12);
    });
    for (const variant of [0,1]) cell(c,spine(i+6*variant),(w,h)=>{
      const back=variant?paper:bands[i], fg=variant?bands[i]:paper;
      rect(c,0,0,w,h,back); rect(c,4,12,w-8,4,fg); rect(c,6,h-22,w-12,9,fg);
      c.translate(w*.67,24); c.rotate(Math.PI/2);
      type(c,title,0,0,13,fg,85); type(c,writer,93,0,10,fg,63);
    });
  }
  for(const [i,[col,name]] of flavors.entries()) cell(c,packet(i),(w,h)=>{
    rect(c,0,0,w,h,col); c.textAlign='center';
    for (let x=5;x<w;x+=6) {
      rect(c,x,0,2,10,'rgba(0,0,0,.23)'); rect(c,x,h-11,2,11,'rgba(0,0,0,.23)');
    }
    rect(c,0,53,w,45,'#fbf2d0');
    type(c,'Kettle Yard',w/2,86,29,ink,w-16,'Georgia,serif');
    type(c,name,w/2,122,15,paper,w-12);
    for(let j=0;j<4;j++) {
      c.fillStyle=['#c67823','#eba942','#ffe19a','#f8c962'][j];
      c.beginPath(); c.ellipse(65+13*j,163-3*(j%2),32,16,j-.4,0,2*Math.PI); c.fill();
    }
    type(c,'POTATO CRISPS     /     40 g',w/2,204,9,paper,w-12);
    // Stock film catches narrow, broken highlights at the crimp.
    for(let f=0;f<19;f++) {
      const x=8+(f*37+11*i)%(w-16);
      c.save();
      c.translate(x,f%2?11:h-12); c.rotate(.45*Math.sin(f+i));
      rect(c,0,0,1+f%2,(f%2?1:-1)*(7+f%8*3),'#ffffff28');
      c.restore();
    }
    for(const side of [0,w-16]) rect(c,side,0,16,h,'rgba(0,0,0,.09)');
  });
  for(const [i,[col,name,value]] of sweets.entries()) {
    cell(c,bar(i),(w,h)=>{
      rect(c,0,0,w,h,col);
      for (let x=0;x<w;x+=8) {
        rect(c,x,0,4,12,'#ffffff32'); rect(c,x,h-12,4,12,'#ffffff32');
      }
      rect(c,0,126,w,20,'#e6b060');
      c.translate(84,176); c.rotate(-Math.PI/2);
      type(c,name,0,0,38,paper,152,'Georgia,serif');
    });
    cell(c,price(i),(w,h)=>{
      rect(c,0,0,w,h,paper);
      rect(c,0,0,7,h,col);
      type(c,name,11,22,16,ink,65);
      bars(c,12,29,44);
      type(c,value,77,35,24,ink,45);
    });
  }
}

// Keep a card on its own hooks. Price, shape and colour stay with the SKU.
const accessories = [
  ['Fast charger','#1d2227','plug','12.99'], ['Travel adapter','#1f5fb8','plug','8.99'],
  ['Power bank','#213443','bank','19.99'], ['USB-C cable','#f4f4f0','coil','6.50'],
  ['Earphones','#f4f4f0','buds','9.99'], ['Lightning cable','#c3d4e5','coil','10.99'],
];
function card(i) { return [12+i*166,1294,142,210]; }
function accessoryPrint(c) {
  for (const [i,[name,bg,kind,cost]] of accessories.entries()) cell(c,card(i),(w,h)=>{
    const color = i>2 ? ink:paper;
    rect(c,0,0,w,h,bg); rect(c,0,0,w,15,'#00000024');
    rect(c,58,6,26,5,'#393c40');
    rect(c,10,53,w-20,116,'#ffffff45');
    c.textAlign='center';
    type(c,name,w/2,42,17,color,w-14);
    type(c,'£'+cost,w/2,h-12,20,color,w-10);
    c.strokeStyle = '#99a0a6'; c.lineWidth = 5;
    if (kind==='coil') {
      for(let j=0;j<3;j++) {
        c.beginPath(); c.arc(70,109,24+j*7,0,Math.PI*2); c.stroke();
      }
      rect(c,88,90,16,28,paper); rect(c,91,82,10,9,'#c9b99f');
    } else if (kind==='buds') {
      for (const x of [50,90]) {
        c.beginPath(); c.arc(x,86,14,0,Math.PI*2);
        c.fillStyle='#86878a'; c.fill(); rect(c,x-4,97,8,50,'#c1c1bf');
      }
    } else if (kind==='plug') {
      rect(c,40,94,62,50,ink); rect(c,48,80,6,14,'#c9a25f'); rect(c,90,80,6,14,'#c9a25f');
      rect(c,68,70,6,24,'#c9a25f'); rect(c,59,122,24,8,paper);
    } else {
      rect(c,39,67,64,88,ink); rect(c,56,77,30,12,'#668393');
      for (let j=0;j<4;j++) rect(c,54+10*j,143,4,4,paper);
    }
  });
}
const papers = [
  ['The Coast Courier','#c8202a','STORM DELAYS FERRY','surf'],
  ['Harbour Gazette','#13283a','PIER PLAN APPROVED','boats'],
  ['EVENING SIGNAL','#1b1d20','FARES TO RISE 4%','bridge'],
];
function spread(i) { return [2+204*i,1546,196,246]; }
function paperPrint(c,photos) {
  // Newsprint columns. A 3 px rule across this crop would print as a
  // solid 4 mm stripe, visible from the other side of the concourse.
  const serif='Georgia,serif';
  const copy=(x,y,w,h,story)=>{
    const lines=[''];
    c.font='4.7px '+serif;
    for (const word of story.split(' ')) {
      const line=lines.at(-1);
      const next=line?line+' '+word:word;
      if(line && (c.measureText?.(next)?.width??next.length*2.35)>w) lines.push(word);
      else lines[lines.length-1]=next;
    }
    const pitch=Math.min(6.1,h/lines.length);
    for(let i=0;i<lines.length;i++) type(c,lines[i],x,y+pitch*(i+.81),Math.min(4.7,pitch*.88),'#413e38',w,serif,'normal');
  };
  for (const [i,[name,col,head,pic]] of papers.entries()) cell(c,spread(i),(w,h)=>{
    rect(c,0,0,w,h,i===1?'#eee9da':'#e6e4da');
    if(i!==1) rect(c,0,0,w,35,col);
    c.textAlign='center';
    type(c,name,w/2,22,19,i===1?col:'#fff',w-12,i===1?serif:'sans-serif','900');
    const small=i===1?col:'#fff';
    type(c,['Morning edition','Coastal edition','City final'][i],98,31,5,small,62,serif,'normal');
    type(c,['Page 1    £1.20','Page 1    £1.50','Page 1    95p'][i],164,31,5,small,47,serif);
    c.textAlign='left';
    type(c,'Thursday 17 December',8,31,5,small,57,serif,'normal');
    if (i===0) {
      type(c,head,7,58,22,'#191a1b',w-14,'sans-serif','900');
      photo(c,photos,pic,7,65,116,106);
      type(c,'Gusts hit quay',129,73,9,col,60,serif);
      copy(129,78,60,90,
        'Strong winds kept a ferry in port for two hours yesterday as heavy seas swept across the harbour. Spray ' +
        'reached the top of the sea wall just before dusk. Crews added extra lines to the ship at Pier 06. The ' +
        'master sailed on the ebb tide.');
      rect(c,7,178,182,.65,'#78776b');
      copy(7,183,87,56,
        'The port asked passengers to check with staff before travelling. People already at the terminal watched ' +
        'crews work from the hall windows. The café stayed open until its usual closing time. A second sailing ' +
        'to Bay Central was called off.');
      copy(100,183,88,56,
        'Trams continued to run along the waterfront despite the weather. At Old Port, shopkeepers took in ' +
        'pavement boards as the wind rose. A harbour patrol inspected the footpath and landing steps this ' +
        'morning. Both have reopened.');
    } else if(i===1) {
      rect(c,7,34,182,1,col);
      photo(c,photos,pic,7,40,182,77);
      type(c,head,7,140,21,col,w-14,serif);
      copy(7,148,57,90,
        'The old fish pier will reopen to the public under plans approved on Tuesday. The council voted to ' +
        'repair the timber deck and replace rusted iron steps at the east end. Local boat owners will keep ' +
        'access to the inner berth throughout the work.');
      copy(70,148,57,90,
        'A survey last spring found rot in the timber where it meets the piles. Repairs will start at the shore ' +
        'end when the spring tides ease. Each section of the old deck will be lifted by hand to protect the ' +
        'ironwork beneath.');
      copy(132,148,57,90,
        'At the hearing, residents asked for another bench near the landing. The harbour master favours leaving ' +
        'the turning area clear for the fish vans. A final decision on seating will follow a site visit next ' +
        'month.');
    } else {
      rect(c,0,34,w,3,'#aa392b');
      photo(c,photos,pic,98,43,91,135);
      type(c,head,7,60,18,'#202427',86);
      type(c,'Bridge tolls go up in April',7,74,7,'#993726',85);
      copy(7,80,85,98,
        'Passengers on the cross-river coaches will pay more from April after the bridge company announced a ' +
        'rise in tolls. The operator said it could no longer absorb the cost of daily crossings. A monthly ' +
        'season ticket bought before the new fares come into force will remain valid until it expires. The first ' +
        'coach of the day leaves from the east bank and connects with the early island ferry.');
      rect(c,7,184,182,.65,'#78776b');
      copy(7,190,87,49,
        'Regular commuters asked for more evening journeys on the route. At present the last coach leaves before ' +
        'the late shift finishes at the docks. The company will consult drivers on a revised timetable.');
      copy(100,190,88,49,
        'Fares on local trams are set separately by the town council and will stay at their current level. The ' +
        'change will also leave the price of a combined ferry and tram ticket unchanged.');
    }
    rect(c,0,0,3,h,'#00000015');
  });
}

// The refrigerated cabinet has a diffuse label atlas. Only the narrow
// lamps inside the jambs emit light, including when the shop is closed.
const drinks = [
  ['Port Cola','#ad2927','#321f1b','#c12a21','1.95'],
  ['Cola Zero','#292c36','#301e1a','#141a20','1.95'],
  ['Citrus','#ef8a22','#d58627','#30724c','1.85'],
  ['Cloudy Apple','#658938','#a7a347','#396638','1.85'],
  ['Still','#31669b','#c0d8de','#328bb1','1.25'],
  ['Sparkling','#197268','#8cb0ab','#247d57','1.45'],
  ['Lime','#368755','#479e5c','#ced4d8','1.50'],
  ['Tonic','#c16e37','#af663a','#ced4d8','1.50'],
];
function wrap(i) { return [i%4*128,Math.floor(i/4)*208,128,166]; }
function cost(i) { return [i%4*128,Math.floor(i/4)*208+166,128,42]; }
const thermostat = [0,416,192,88];
// The street cooler uses the same bottling and ticket sheet at half
// resolution in its existing atlas. Leave a texel guard on each side.
export function drinkCrop(k, price=false) {
  const [x,y,w,h]=k<0?thermostat:price?cost(k):wrap(k);
  return [(x+3)/512,(y+3)/512,(w-6)/512,(h-6)/512];
}
export function drinkPrint(c) {
  for (const [i,[name,brand,body,cap,value]] of drinks.entries()) {
    cell(c,wrap(i),(w,h)=>{
      rect(c,0,0,w,h,body);
      rect(c,0,0,w,13,cap);
      if(i<6) {
        // Moulded cap, retaining ring, shoulder and the fluid meniscus.
        for(let x=0;x<w;x+=5) rect(c,x,0,2,12,'#ffffff42');
        rect(c,0,13,w,14,'#bfdbe676');
        rect(c,0,14,w,3,cap);
        rect(c,0,26,w,2,'#ffffff99');
        rect(c,0,28,w,3,'#1c090a63');
      }
      rect(c,0,63,w,64,brand); rect(c,0,64,w,2,paper); rect(c,0,124,w,2,paper);
      c.textAlign='center';
      type(c,name,w/2,96,20,paper,54,'Georgia,serif');
      type(c,i<6?'500 ml':'330 ml',w/2,112,8,paper,44);
      for (let j=0;j<5;j++) rect(c,6,77+j*5,19,2,'#ffffff6e');
      bars(c,100,91,24);
      if (i>=6) {
        rect(c,0,0,w,8,'#c4c8c9');
        rect(c,0,8,w,3,'#6f797e');
        rect(c,0,h-5,w,5,'#aeb6bc');
      } else {
        for(const y of [51,134,139,144]) {
          rect(c,0,y,w,2,'#fff9ee42');
          rect(c,0,y+2,w,2,'#25131833');
        }
        for(let x=0;x<w;x+=26) rect(c,x,h-11,8,11,'#130b1233');
      }
      const foot=c.createLinearGradient(0,h-21,0,h);
      foot.addColorStop(0,'#02060c00'); foot.addColorStop(1,'#02060c83');
      rect(c,0,h-21,w,21,foot);
    });
    cell(c,cost(i),(w,h)=>{
      rect(c,0,0,w,h,paper); rect(c,0,0,8,h,brand);
      type(c,name,10,28,16,ink,68);
      type(c,'£'+value,81,28,17,ink,43);
    });
  }
  cell(c,thermostat,(w,h)=>{
    rect(c,0,0,w,h,'#131919');
    type(c,'3.6°C',12,61,45,'#a9e0ad',116,'monospace');
    for(const y of [16,50]) rect(c,146,y,29,22,'#4b5050');
  });
}

// Inset the trim on each UV island so that the adjacent title does not
// bleed into its edge. Preserve the old atlas sizes and two draw batches.
function trim(g,[x,y,w,h],small=false) {
  const uv=g.attributes.uv, W=small?512:1024, H=small?512:2048;
  for (let i=0;i<uv.count;i++)
    uv.setXY(i,(x+2+uv.getX(i)*(w-4))/W,1-(y+2+(1-uv.getY(i))*(h-4))/H);
  return g;
}
// Work from the folded bottom edge up. Every copy rests on the
// preceding one, with a few millimetres of side slip. The top sheet
// curls at the free corner and rolls over the spine towards the viewer.
export function foldedPaper(d,P,m,i) {
  const copies=[3,1,5][i], thickness=.0042, r=thickness/2;
  const f=fixture(d,P,m);
  for(let j=0;j<copies;j++) {
    const x=.003*Math.sin(i*4+j*2), z=thickness*j, w=.263, h=.35-r;
    const top=j===copies-1;
    const lift=(u,v)=>top?.006*Math.pow(u,6)*Math.pow(v,4):0;
    const edge=new THREE.BoxGeometry(w,h,thickness,4,4,1);
    const p=edge.attributes.position;
    for(let n=0;n<p.count;n++) {
      const u=p.getX(n)/w+.5, v=p.getY(n)/h+.5;
      const lip=p.getZ(n)>0?lift(u,v):0;
      p.setZ(n,z+p.getZ(n)+thickness/2+lip);
    }
    edge.computeVertexNormals();
    const stock=[0xbab6a8,0xd6d3c9,0xc9c7bc][(i+j)%3];
    f.add(edge.translate(x,r/2,0),stock);
    const fold=new THREE.CylinderGeometry(r,r,w,4,1,false,0,Math.PI);
    f.add(fold.rotateZ(-Math.PI/2).translate(x,-.175+r,z+r),stock);
    if (!top) continue;
    const cover=new THREE.PlaneGeometry(w,h,4,4), q=cover.attributes.position;
    for(let n=0;n<q.count;n++) {
      const u=q.getX(n)/w+.5, v=q.getY(n)/h+.5;
      q.setZ(n,z+thickness+.0005+lift(u,v));
    }
    cover.computeVertexNormals();
    f.print(cover.translate(x,r/2,0),spread(i));
  }
}
function fixture(d,P,m) {
  const add=(g,c,k='laminate')=>d.add(g.applyMatrix4(m),c,k);
  function box(x,y,z,w,h,t,c,k) {
    add(new THREE.BoxGeometry(w,h,t).translate(x,y,z),c,k);
  }
  function print(g,uv,cool=false) {
    P.add(cool?P.drinks:P.goods,trim(g,uv,cool).applyMatrix4(m));
  }
  function front(x,y,z,w,h,uv,cool) {
    print(new THREE.PlaneGeometry(w,h).translate(x,y,z),uv,cool);
  }
  return {add,box,print,front};
}

// The aisle faces local +Z. Measurements in metres begin on the finished
// slab and on the back wall so that trim changes cannot lift the stock.
function bay(x,z,yaw) { return new THREE.Matrix4().makeRotationY(yaw).setPosition(x,0,z); }
const rail=0x394149, upright=0x67503d, board=0xac8863;
const lean=-.19, copies=[.018,.036,.024,.042], offsets=[0,4,9,14];
function reading(f,x,y,width,index) {
  // Slight recline against the rack. Stop the lower edges at a raised lip.
  const tilt=(w,h,t,u,v)=>new THREE.BoxGeometry(w,h,t).translate(0,h/2,v)
    .rotateX(lean).translate(u,y,.235);
  f.add(tilt(width,.237,.012,x,-.006),0x594434);
  f.box(x,y+.012,.200,width,.024,.024,board);
  f.box(x,y+.013,.292,width,.026,.009,rail,'powder');
  f.box(x,y+.012,.107,width,.024,.162,board);
  for(let j=0;j<4;j++) {
    const k=(index+offsets[j])%editions.length, u=x+(j-1.5)*width/4;
    const h=[.282,.295,.265,.277,.268][k%5], w=h*.707, t=copies[(index*3+j)%4];
    f.add(tilt(w,h,t,u,t/2),0xe4dfd0);
    f.print(new THREE.PlaneGeometry(w,h).translate(0,h/2,t+.00065)
      .rotateX(lean).translate(u,y,.235),issue(k));
  }
}
function fiction(f,x,y,width,index) {
  // One face-out copy with the reserve stock spine-out alongside.
  const n=width>.8?4:3;
  for(let j=0;j<n;j++) {
    const k=(j+index)%6, u=x+(j-(n-1)/2)*width/n, h=.206+.005*(k%3);
    const w=.13, thick=.026+.004*(k%3);
    f.box(u-.036,y+h/2,.21,w,h,thick,0xd9d2c3);
    f.front(u-.036,y+h/2,.21065+thick/2,w,h,book(k));
    for(let m=0;m<2;m++) {
      const xx=u+.042+(m+.5)*thick;
      f.box(xx,y+h/2,.161,thick-.001,h,w,0xd6cbb6);
      f.front(xx,y+h/2,.2266,thick-.001,h,spine(k+(index%2)*6));
    }
  }
}
// Two creased faces close along the crimp and the side gussets. The
// narrow seam at the bottom bears directly on the shelf, including when
// the package leans or the next one has slipped towards the back.
function snackBag(seed) {
  const h=.215+.006*(seed%4), w=.157;
  const us=[0,.075,.25,.48,.68,.915,1], vs=[0,.045,.14,.35,.64,.87,.95,1];
  const pos=[], uv=[], index=[];
  for(const sign of [1,-1]) for(const [j,v] of vs.entries()) for(const [i,u] of us.entries()) {
    const side=i===0||i===us.length-1, hem=j===0||j===vs.length-1;
    const roll=Math.sin(Math.PI*v);
    const crown=hem||side?0:Math.pow(Math.sin(Math.PI*u)*roll,.55);
    const crimp=(j===1||j===vs.length-2)?.004:.046;
    const fold=.0035*Math.sin(6*u+seed+3*j)*Math.sin(8*v+2*i+seed);
    const x=(u-.5)*w*(1-.15*roll)+.005*Math.sin(seed*7+j*2);
    const y=h*v+(j===vs.length-1?.005*Math.sin(i+seed*11):0);
    const z=-.022*v+fold+sign*crown*(crimp+.003*Math.sin(i*3+seed*8+sign*j));
    const a=pos.length/3, b=a-us.length;
    pos.push(x,y,z);
    uv.push(sign>0?u:.09*(1-u),v);
    if(i&&j) {
      // Join each crimp corner to the interior. A diagonal from seam to
      // seam here would flatten both faces onto the same tiny triangle.
      if((i===1&&j===vs.length-1)||(i===us.length-1&&j===1))
        index.push(...(sign>0?[b-1,b,a-1,b,a,a-1]:[b-1,a-1,b,b,a-1,a]));
      else index.push(...(sign>0?[b-1,b,a,b-1,a,a-1]:[b-1,a,b,b-1,a-1,a]));
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
function savoury(f,x,y,width,index) {
  const n=5;
  f.box(x,y+.012,.304,width,.024,.007,rail,'powder');
  for(let j=0;j<n;j++) {
    const seed=j+index*3, u=x+(j-(n-1)/2)*width/n;
    if(seed%13===4) continue;
    const z=seed%7===0?.148:.226+.006*(seed%3);
    const crop=packet((index+(j>=3?1:0))%6);
    f.print(snackBag(seed).rotateY(.14*Math.sin(seed*5)).translate(u,y,z),crop);
    // The deeper channels carry a second packet of the same flavour.
    if(z>.2 && seed%5===0)
      f.print(snackBag(seed+7).rotateY(-.08).translate(u,y,.101),crop);
  }
}
// A partly sold tray of wrapped bars on the customer side, next to
// small travel accessories. Thin crimped ends fold against a stouter core.
function wrapped(f,x,y,k) {
  const w=.046, h=.126+(k%3)*.007;
  const shell=new THREE.BoxGeometry(w,h,.024,1,3,1);
  const skin=new THREE.PlaneGeometry(w,h,1,3);
  for (const g of [shell,skin]) {
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const tip=Math.abs(p.getY(i))>h*.4;
      p.setY(i,Math.sign(p.getY(i))*(h*.5-(tip?0:.012)));
      const depth=tip?.0012:.012;
      p.setZ(i,g===skin?depth+.0005:Math.sign(p.getZ(i))*depth);
    }
    g.computeVertexNormals();
    g.rotateZ(-Math.PI/2).translate(x,y,.012);
  }
  f.add(shell,0x63453a);
  f.print(skin,bar(k));
}
export function tillStock(d,P,m) {
  const f=fixture(d,P,m);
  // The plinth and full front panel can take a knock from a case.
  // Only the tray projects into the aisle. Clear the worktop for bags.
  const tray=fixture(d,P,m.clone().multiply(new THREE.Matrix4().makeRotationX(-1).setPosition(-.272,.682,.434)));
  tray.box(0,.081,-.003,.603,.162,.006,rail,'powder');
  tray.box(0,-.003,.012,.603,.006,.028,rail,'powder');
  f.box(-.272,.658,.434,.603,.044,.012,rail,'powder');
  for(let i=-2;i<=2;i++) tray.box(i*.149,.075,.011,.002,.15,.022,rail,'powder');
  for(const [j,[k,n]] of [[0,3],[1,1],[6,2],[5,3]].entries()) {
    const u=(j-1.5)*.149;
    f.front(u-.272,.658,.4407,.067,.028,price(k));
    // A partly sold row slides against the outer lip of the shelf.
    for(let slot=0;slot<n;slot++) wrapped(tray,u,(slot+.5)*.046,k);
  }
  // Easy to reach from the queue. The peg goes through the card slot.
  for(const [j,k] of [3,4,5].entries()) {
    const x=.155+.158*j;
    f.box(x,.795,.315,.033,.053,.03,rail,'powder');
    f.box(x,.798,.366,.006,.006,.087,0x8d9493,'stainless');
    f.box(x,.732,.377,.102,.144,.045,0x374558);
    f.front(x,.732,.4001,.102,.144,card(k));
  }
}

// Packaging and spare receipt rolls within the clerk's reach. The
// cabinets below the shelves close off reserve stock from the aisle.
function supplies(f,x,y,bay) {
  if(bay===1) {
    for(const side of [-1,1]) for (let j=0;j<3;j++) {
      const u=x+side*.177, v=y+j*.055;
      f.box(u,v+.0275,.174,.322,.055,.249,0xb88c58+j*0x050505);
      for(const k of [-1,1]) f.box(u+.087*k,v+.0275,.299,.014,.055,.002,0xe9cfaa);
    }
  } else {
    const hand=bay===0?-1:1;
    f.box(x+.156*hand,y+.093,.182,.397,.186,.259,0xa88055);
    f.box(x+.156*hand,y+.093,.312,.055,.186,.002,0xdcbd8b);
    for(let i=0;i<3;i++) for(let j=0;j<2;j++) {
      const u=x-hand*(.129+i*.086), v=y+.04+j*.08;
      f.add(new THREE.CylinderGeometry(.039,.039,.08,10).translate(u,v,.214),0xe3e0d6);
      if(j) f.add(new THREE.CylinderGeometry(.008,.008,.001,7).translate(u,v+.0405,.214),0x604b36);
    }
  }
}
function cupboards(f,x,y,width) {
  for(const side of [-1,1]) {
    f.box(x+side*width/4,y+.177,.338,width/2-.004,.351,.018,0x595454);
    f.box(x+side*.04,y+.28,.354,.016,.082,.014,0x909394,'stainless');
  }
}
function hanging(f,x,y,width,index) {
  for(let i=0;i<4;i++) for(let j=0;j<2;j++) {
    if (j===0 && (i+index)%4===1) continue;
    const u=x+(i-1.5)*width/4, v=y+.097+j*.174, k=(index*2+((i+j)>>1))%6;
    // Peg enters the slot centred 6 mm below the top edge.
    f.box(u,v+.066,.145,.006,.006,.242,0x6a6c69,'stainless');
    f.box(u,v,.215,.102,.144,.045,0x303f56);
    f.front(u,v,.238,.102,.144,card(k));
  }
}
export function stockShelves(d,P,glow) {
  for(const long of [true,false]) {
    const f=fixture(d,P,long?bay(8.25,9.8,Math.PI):bay(11.52,6.5,-Math.PI/2));
    const count=long?6:3, step=long?.95:.8, span=step*count, width=step-.026;
    const tiers=long?[.14,.52,.90,1.28,1.66,2]:[.14,.52,.9,1.28,1.66];
    const top=tiers.at(-1)+.06;
    f.box(0,top/2,.013,span,top,.026,upright);
    f.box(0,.064,.176,span,.128,.30,rail,'powder');
    for(let j=0;j<=count;j++)
      f.box((j-count/2)*step,(top+.128)/2,.196,.026,top-.128,.34,board);
    for(let j=0;j<count;j++) {
      const x=(j-(count-1)/2)*step;
      for(const [i,y] of tiers.entries()) {
        f.box(x,y,.196,width,.024,.34,0xcec1a8);
        f.box(x,y+.004,.372,width,.037,.012,rail,'powder');
        if(i===0&&!long) cupboards(f,x,y+.012,width);
        else if(i===0) savoury(f,x,y+.012,width,j);
        else if(i===tiers.length-2) fiction(f,x,y+.012,width,j+(long?0:2));
        else if(i===tiers.length-1) continue;
        else if(long) reading(f,x,y+.012,width,(i-1)*6+j);
        else if(i===1) supplies(f,x,y+.012,j);
        else hanging(f,x,y+.012,width,j);
      }
    }
    // A single down-facing strip recessed behind the pelmet, off the
    // sightline from the concourse. No light at the skirting or shelf feet.
    f.box(0,top-.032,.393,span+.026,.064,.03,board);
    for(let j=0;j<count;j++)
      f.box((j-(count-1)/2)*step,top-.076,.342,width,.008,.027,glow(0xfff0d6,1.55),'light');
  }
}

export function drinkBottle(k,sides=10) {
  const can=k>=6, h=can?.123:k>=4?.221:.237;
  const profile=can?
    [[.029,0],[.033,.005],[.033,.111],[.029,.118],[.029,h],[0,h]]:
    [[.03,0],[.034,.009],[.034,h*.7],[.031,h*.77],[.015,h-.034],[.014,h-.019],
      [.016,h-.019],[.016,h],[0,h]];
  const g=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),sides);
  const uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++) uv.setY(i,profile[i%profile.length][1]/h);
  return g.rotateY(Math.PI);
}
export function drinkCooler(d,P,glow,level,glass) {
  const m=bay(11.52,8.6,-Math.PI/2), f=fixture(d,P,m);
  const steel=0x424548, casing=0x2a2d30;
  f.box(0,.1,.35,1.4,.2,.7,casing,'powder');
  f.box(0,1.91,.35,1.4,.18,.7,casing,'powder');
  f.box(0,1.01,.034,1.32,1.62,.068,0xc6cbca,'powder');
  for(let j=0;j<6;j++) f.box(.3,.055+j*.017,.703,.647,.008,.006,0x121617,'powder');
  // A removable vent and a small working thermostat, clear of both doors.
  for(let i=0;i<5;i++) f.box(-.139,1.866+.019*i,.702,.91,.007,.004,0x121617,'powder');
  f.front(.558,1.91,.701,.094,.043,thermostat,true);
  for (const sign of [-1,1]) {
    f.box(sign*.68,1.01,.35,.04,1.62,.7,casing,'powder');
    f.box(sign*.6545,1.01,.609,.011,1.54,.014,glow(0xf4f8ff,1.45),'light');
    f.box(sign*.665,1.01,.702,.035,1.555,.03,steel,'powder');
    f.box(sign*.017,1.01,.702,.03,1.555,.03,steel,'powder');
    f.add(new THREE.CylinderGeometry(.0105,.0105,.53,8).translate(sign*.064,1.05,.767),0xb9bec2,'stainless');
    for(const y of [.8,1.3]) {
      const start=new THREE.Vector3(sign*.017,y,.713), end=new THREE.Vector3(sign*.064,y,.767);
      f.add(new THREE.TubeGeometry(new THREE.LineCurve3(start,end),1,.008,8),0xb9bec2,'stainless');
    }
    level.mesh(glass,new THREE.PlaneGeometry(.617,1.558).translate(sign*.34,1.01,.698)
      .applyMatrix4(m),{cast:false});
  }
  for(const y of [.215,1.805]) f.box(0,y,.702,1.36,.035,.03,steel,'powder');
  const types=[[4,4,5,5],[6,6,7,7],[2,3,0,1],[0,0,1,1],[4,5,2,3]];
  for(const [row,names] of types.entries()) {
    const y=.24+.32*row;
    f.box(0,y,.337,1.318,.012,.538,0x969fa3,'powder');
    f.box(0,y-.004,.611,1.265,.038,.01,0x4f545a,'powder');
    for(const [i,k] of names.entries()) {
      const u=(i-1.5)*.292+(i<2?-.03:.03);
      f.front(u,y-.004,.617,.112,.034,cost(k),true);
      for(let j=-1;j<=1;j++) {
        const seed=11*row+7*i+j;
        // A few front bottles have sold. Show the next one in line.
        const z=seed%13===0?.435:.534+.006*Math.sin(seed);
        const stock=drinkBottle(k).rotateY(.24*Math.sin(seed*7)).translate(u+j*.09,y+.006,z);
        if(k>=6 && seed%5!==0)
          f.print(stock.clone().translate(0,.123,0),wrap(k),true);
        f.print(stock,wrap(k),true);
      }
    }
  }
}
