import * as THREE from 'three';
import { airGrille } from './KeelVents.js';

const sides=[-1,1];
const trim={collide:false,nav:false,map:false,cast:false};
const high={nav:false,map:false};
const face=s=>s>0?0:Math.PI;
const steel='steel',dark='metalDark';

// The two deck lifts pass the centreline on opposite sides. Fit their
// handles, vents, snow skirts and covers against the same shell.
export const deckHousing=s=>({z:-21-0.96*s,depth:2.58});
export const powerUnits=[[-10.15,21.3],[9.32,22.98]];
// Cross-shaft centres and signed angular velocity, in radians per second.
export const millDrums=[[-6,18,.61],[5.2,25.82,-.48]];

// The exits open either side of the team. Outside, two long steel
// screens shelter the whole room while keeping both end runs open.
export const berthGates=[-6.4,6.4];
export const screenZ=z=>Math.sign(z)*10.96;
export const screenDepth=12.36;

export const trackRuns = [
  // Upper landing, west to east around both drive housings.
  [3.409,[[-10.83,-21.37],[-7.55,-21.8],[-3.56,-22.65],[-1.62,-22.0],[1.56,-20.03],[3.62,-19.34],[7.3,-19.95],[10.74,-20.79]]],
  // Ice shelf around both ends, and a path under the deck back to the shipway.
  [0,[[-20.43,-21.19],[-20.61,-24.91],[-16.3,-25.59],[-9.04,-25.77],[-3.3,-25.57],[.13,-25.68],[8.24,-25.83],[12.31,-25.66],[18.54,-25.77],[20.71,-24.49],[21.46,-21.07]]],
  [0,[[.21,-25.83],[.36,-23.51],[-.71,-20.68],[-.34,-17.44],[1.8,-15.42],[5.25,-14.42],[6.14,-12.16],[5.65,-10.25],[2.29,-9.65],[1.62,-8.88]]],
  // Opposite crew doors. Follow the inside bend at each blast screen.
  [0,[[-36.78,6.42],[-35.29,6.39],[-34.46,5.67],[-34.54,4.03],[-32.98,2.93],[-28.75,2.26]]],
  [0,[[36.78,-6.32],[35.35,-6.23],[34.67,-5.55],[34.23,-3.83],[32.55,-3.31],[28.57,-2.19]]],
];

// The refrigerated freight now rides above the lanes, on the glacier
// and on the flat roof over the mill's locked service annexes.
export const freightDecks=[
  [20.4,26.3,-0.55,'containerRed',5.1],[-24,27.26,0.53,'containerWhite',5.42],
  // The doors open over the lower loading ledges. Leave room inside
  // for a mechanic between each condenser and the central cut.
  [-7.18,-29.36,Math.PI-.022,'containerTan',5.66],[7.18,-29.36,.022,'containerTan',5.66],
];
// General cargo at rail level uses the same twenty-foot footprint and
// door hardware as the refrigerated units above the yard.
export const yardBox=s=>[23*s,2.4*s,-.34,'containerBlue',0];

// The exposed edges run clockwise from the edge facing the yard.
// The same dimensions locate the collision core and the ice along the cut.
export const iceCuts=[
  [
    [-31.04,-28.41,2.32,7.15,10.3,0,'FR'],
    [-25.44,-31.95,8.88,6.24,3.22,0,'FR'],
    [-24.58,-21.84,3.08,4.61,7.64,-0.32,'FRBL'],
    [-23.33,-20.52,2.2,3.51,4.5,0,'RB'],
  ],[
    [23.3,-29.88,4.6,5.46,7.36,0,'FL'],
    [28.9,-28.46,6.6,6.74,10.2,0,'FL'],
  ],
];
export const reeferShelf=s=>[7.1*s,-30.05,7.8,5.66,7.02,0,'FRL'];
export const iceSpur=[0,-30.88,6.4,7.9,5.36,0,'FRL'];

// The cut beside the condensers only needs vertical sides at working
// height. Above them the bank rises towards the glacier, with a swept
// shoulder above the west aisle and a hollow behind the exposed edge.
// Warp the core and the broken outer skin in the same world coordinates.
export function windSlab(p) {
  const lip=iceSpur[1]+iceSpur[4]/2, h=iceSpur[3];
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if (y<=5.79) continue;
    const rise=THREE.MathUtils.smoothstep(y,5.79,h);
    const front=THREE.MathUtils.smoothstep(z,lip-2.25,lip+.25);
    const corner=THREE.MathUtils.smoothstep(Math.abs(x),1.56,3.27);
    const crest=Math.exp(-.44*(x+1.21+.28*(z-lip))**2);
    const scoop=Math.exp(-1.54*(x-1.29+.53*(z-lip))**2);
    const drift=.89*crest+.31*Math.sin(.73*z+.61*x)-.42*scoop;
    const wind=.081*Math.sin(3.1*x+z)+.044*Math.cos(4.7*z-5.81*x);
    // Both side walls were cut to the height of the maintenance aisle.
    // Keep that vertical section. The cleft opens towards the shipway.
    const lipHeight=.23+drift+wind-front*.37;
    const bank=Math.max(.035,lipHeight+.18*front);
    const inset=THREE.MathUtils.smoothstep(y,h-1.33,h);
    p.setXYZ(i,x,y+rise*THREE.MathUtils.lerp(lipHeight,bank,corner),
      z-front*inset*(1-corner)*(.35-.28*crest+.26*scoop));
  }
}

// A fracture cuts back into the brow above head height. Keep the
// foot close to the collider and the top flat beneath the reefer skids.
function iceFoot(level,ice,x,z,w,h,d,rot=0) {
  const spur=x===iceSpur[0] && z===iceSpur[1];
  level.box(ice,x,h/2,z,w,h,d,{render:false,rot,collide:!spur,nav:!spur});
  const g=new THREE.BoxGeometry(w,h,d,Math.ceil(w*3),11,Math.ceil(d*2));
  const p=g.attributes.position;
  for (let i=0;i<p.count;i++) {
    const u=x+p.getX(i), y=h/2+p.getY(i), v=z+p.getZ(i);
    const f=Math.sin(u*1.59+y*0.51+v*0.36), split=Math.max(0,f)**7;
    const depth=0.06+0.26*THREE.MathUtils.smoothstep(y,1.9,4);
    const bend=spur ? 0 : (0.42*f+0.29*Math.cos(u*2.8-y*3.9)-1.17*split)*depth;
    p.setXYZ(i,u,y+0.057*Math.sin(y*5+u)*Math.sin(Math.PI*y/h),v+bend);
  }
  if (rot) g.translate(-x,0,-z).rotateY(rot).translate(x,0,z);
  if (spur) {
    windSlab(p);
    // A box would stop shots above the low shoulder and leave a false
    // foothold. Use the same bank for physics and the navigation raster.
    const material={surface:level.mats.surface(ice)};
    level.game.physics.addTrimesh(new THREE.Mesh(g),material);
    // Rapier treats a trimesh as a hollow shell. Fill the interior below
    // the crest so spawn and clearance queries cannot stand inside it.
    level.game.physics.addStaticBox(new THREE.Vector3(x,3.4,z),
      new THREE.Vector3(w/2-.01,3.39,d/2-.01),new THREE.Quaternion(),material);
    level.navGeos.push(g);
  }
  g.computeVertexNormals();
  level.mesh(ice,g,{worldUV:3.75});
}

export function fitDryDock(level,plate,{teal,oxide,safety,snow,ice,white}) {
  const box=level.box.bind(level);
  const art=(m,x,y,z,w,h,d)=>box(m,x,y,z,w,h,d,trim);
  // Refrigeration skid. The centre cut meets a blind face, with the
  // Rib stair to the west and the crate run around the east end.
  box(teal,-1.44,1.93,-11.87,12.38,3.86,1.1);
  art(steel,-1.44,3.86,-11.87,12.48,0.14,1.28);
  art(snow,-1.44,3.97,-11.87,12.51,0.11,1.34);
  for (const s of sides) {
    const front=-11.87+0.566*s;
    for (const x of [-6.36,-2.59,-0.1,3.7]) {
      art(dark,x,1.78,front,1.46,2.75,0.059);
      airGrille(level,x,1.78,front+.0295*s,0,s,1.374,32,.083);
    }
    plate('coolant',s<0?-4.47:1.8,1.517,-11.87+.552*s,.123,face(s));
    for (const y of [0.34,3.48]) art(steel,-1.44,y,front,12.41,.049,.074);

    // Two cuts per broadside. The outboard cuts sit between the second
    // and third ribs. Only the north cut has a stair immediately behind it.
    const z=8.5*s;
    const cuts=[{x:-1.6*s,w:3},{x:10.8*s,w:3.68}];
    level.wall(oxide,-18,z,18,z,0,4.42,0.42,
      cuts.map(({x,w})=>({at:18+x,w,y0:0,y1:3.08})),
      {doorFrame:steel,name:'Hull cut'});
    // The yard face is flush plate with a modest welded seam. The
    // opposite face shows the two angles bracing each lower strake.
    const [a,b]=[...cuts].sort((a,b)=>a.x-b.x);
    for(const [left,right] of [[-18,a.x-a.w/2-.1],[a.x+a.w/2+.1,b.x-b.w/2-.1],[b.x+b.w/2+.1,18]]) {
      const x=.5*(left+right), width=right-left;
      art(oxide,x,2.087,z+.211*s,width,.012,.006);
      for(const y of [.893,2.479]) {
        art(oxide,x,y,z-.246*s,width,.012,.083);
        art(oxide,x,y-.025,z-.280*s,width,.048,.011);
      }
    }
    for (const t of sides) {
      // A continuous rub rail marks the top edge above both openings.
      art(dark,0,4.301,z+t*.228,35.92,.058,.062);
      for (const {x,w} of cuts) {
        art(steel,x,3.144,z+.278*t,w+.126,.044,.171);
        if (t===s) art('light',x,3.107,z+.313*t,1.071,.033,.063);
      }
      box(teal,23.3*t,1.94,8.28*s,10.6,3.88,0.58);
      level.rainShelter(box('corrugated',23.35*t,3.95,10.18*s,10.62,0.22,4.62,high));
      art(snow,23.35*t,4.094,10.18*s,10.69,0.087,4.71);
      art(oxide,23.35*t,3.81,12.45*s,10.73,0.36,0.18);
      for (const x of [19.17,23.38,27.55])
        art(steel,x*t,3.72,10.52*s,0.17,0.29,3.93);
    }

    // The west ice shelf has broken away. The detached floe leaves a
    // winding passage between the stair and the sheer face of the cliff.
    const shelf=reeferShelf(s);
    iceFoot(level,ice,...shelf);
    // A strip of dark granular fill insulates the prepared load bed.
    art('concreteDirty',shelf[0],shelf[3]+.014,-30.126,7.608,.072,6.477);
    for (const cut of iceCuts[s<0 ? 0 : 1]) iceFoot(level,ice,...cut);
    for (const t of sides) {
      box(teal,38.34*s,3.54,28.58*t,12.28,7.08,9.96);
      box(teal,40.68*s,3.31,17.9*t,7.6,6.62,11.4);
      for (const x of [38.14,41.02,43.9]) art(steel,x*s,2.68,12.14*t,0.17,5.3,0.22);
      art(dark,40.68*s,0.31,12.16*t,7.65,0.63,0.175);
      art(white,40.68*s,3.24,12.17*t,7.66,.052,.091);
    }
    box(teal,24.5*s,2.02,-18.03,9.4,4.04,0.46);

    art(snow,24.5*s,4.062,-18.03,9.54,0.14,0.6);
    for (const x of [20.06,22.35,26.65,28.94])
      art(steel,x*s,1.97,-18.03,0.123,3.97,0.55);
    for (const t of sides) {
      if (s<0 && t<0) continue;
      art(steel,24.5*s,3.38,-18.03+t*.232,9.33,.048,.066);
    }

    // The hall's carriageway continues behind a pair of loading sheds.
    const inner=-3+17.2*s,outer=29.2*s;
    const span=Math.abs(outer-inner),mid=(outer+inner)/2;
    level.wall('corrugated',inner,20,outer,20,0,4.94,0.36,
      [{at:Math.abs(23.6*s-inner),w:3.7,y0:0,y1:3.75}],
      {doorFrame:steel,name:'Mill siding'});
    if (s<0) {
      box('corrugated',-26.2,2.71,28.69,12,5.42,9.74);
    } else {
      // An enclosed transfer line takes the floor around the back of
      // the mill. The suspended freight rests on its upper loading deck.
      box('corrugated',29.25,2.71,28.69,5.9,5.42,9.74);
      box('corrugated',20.25,2.71,31.78,12.1,5.42,3.56);
      box(teal,19.74,2.47,22.9,3.08,4.94,5.44);
      level.rainShelter(box('metalDark',20.25,5.01,27.31,12.1,0.18,5.52,high));
      const annex=new THREE.Box3(new THREE.Vector3(14,-0.5,20),new THREE.Vector3(26.3,5,30));
      annex.userData={chunk:'I3',fill:[0.16,0.13,0.1]};
      level.indoorVolumes.push(annex);
      art('concreteFloor',20.25,0,25,12.08,0.021,9.98);
      for (const [x,z] of [[16.24,23.5],[23.93,23.4],[20.6,27.86]]) {
        art(steel,x,4.849,z,1.363,.158,.154);
        art('light',x,4.759,z,1.262,.036,.115);
        level.interiorLight(x,3.84,z,0xffb972,31,7);
      }
      for (const t of sides) {
        const x=19.74+1.56*t;
        for (const z of [20.67,25.29]) art(oxide,x,2.42,z,0.18,4.88,0.26);
        for (let i=0;i<6;i++) art(dark,x,0.64+i*0.16,22.76,0.081,0.086,2.13);
        art(safety,x,3.45,22.93,.069,.106,5.23);
        for (let i=0;i<8;i++)
          art(safety,19.74+t*2.12,0.015,21.06+i*0.95,0.105,0.006,0.55);
      }
      art(safety,19.74,3.45,25.64,3.14,.106,.078);
      for (let k=0;k<9;k++) art(white,16.39+k*0.95,0.015,26.18,0.56,0.006,0.11);
    }
    level.rainShelter(box('metalDark',mid,5.01,22,span+0.34,0.18,5.1,high));
    art(oxide,mid,4.94,19.47,span,0.39,0.18);
    art(white,mid,4.94,19.36,span-0.14,0.09,0.082);
    art(steel,outer,4.811,22,.135,.223,3.64);
    if (s<0) for (const t of sides) art('light',mid+t*span*.24,4.896,22,1.214,.062,.111);
    for (const t of sides) {
      for (const x of [21.41,25.79]) art(oxide,x*s,2.31,20+0.19*t,0.22,4.63,0.15);
    }
    const rear=s<0?23.82:30, length=s<0?span:12.1, cx=s<0?mid:20.25;
    art(teal,cx,1.32,rear-0.03,length-0.12,0.71,0.11);
    art(white,cx,0.79,rear-0.035,length-0.15,0.16,0.135);
    for (let x=s<0?28.76:25.76;x>Math.abs(inner);x-=2.79)
      art(steel,x*s,2.31,rear-0.14,0.17,4.63,0.2);
  }

  // Enclose two transfer bays against the machine hall. Leave clear
  // sky over the western loading yard and a short covered run to the east.
  for (const x of [-13.74,4.93]) {
    box('corrugated',x,2.42,11.25,.5,4.84,5.08);
    const side=-Math.sign(x);
    art(dark,x+side*.239,.232,11.25,.097,.48,5.12);
    art(steel,x+side*.249,4.785,11.25,.223,.181,5.117);
    for(const t of sides)
      art(steel,x+side*.264,2.389,11.25+t*2.354,.149,4.82,.167);
    if(side>0) art(snow,x,4.887,11.25,.66,.112,5.231);
  }
  level.rainShelter(box('corrugated',9.3,4.96,11.24,9.28,0.25,5.48,high));

  // A split salvage panel blocks a direct sightline from the hull to
  // the loading door. The east end leaves room for a two-way turn.
  box(oxide,8.67,1.76,11.25,6.98,3.52,1.04);
  art(steel,8.67,3.49,11.25,7.03,0.14,1.14);
  for (const s of sides) {
    art(dark,8.67,0.33,11.25+s*0.526,6.93,0.66,0.079);
    for (const x of [5.84,11.46]) art(steel,x,1.72,11.25+s*0.54,0.11,3.41,0.12);
  }

  // Power enclosures opposite the two winches offset the mill crossing.
  for (const [x,z] of powerUnits) {
    box(teal,x,1.58,z,1.7,3.16,5.1);
    art(steel,x,3.17,z,1.84,0.14,5.22);
    art(dark,x,0.23,z,1.77,0.42,5.18);
    for (const t of sides) {
      const u=x+t*0.864;
      for (const a of sides) {
        art(steel,u,1.74,z+2.08*a,0.089,2.6,0.133);
        art(safety,u,1.156,z+2.08*a,.094,.047,.14);
      }
    }
  }
  // Roller shutters seal the old rear yard and the front centre bay.
  for (const [x,z] of [[0,14],[-15,30],[0,30],[8.6,30]]) {
    for (const q of z===14?sides:[-1]) {
      const v=z+q*0.228;
      art(dark,x,2.12,v,4.54,4.23,0.112);
      // A rolling door has interlocking slats on roughly 80 mm
      // centres. A shallow return catches the light under each lip.
      const slats=new THREE.PlaneGeometry(4.19,3.808,1,48*4), p=slats.attributes.position;
      for(let i=0;i<p.count;i++) {
        const row=Math.floor(i/2), bend=row%4;
        const down=(Math.floor(row/4)+[0,.128,.814,.93][bend])*3.808/48;
        p.setXYZ(i,p.getX(i),1.904-down,[0,.011,.017,.013][bend]);
      }
      slats.computeVertexNormals();
      level.mesh(steel,slats.rotateY(face(q)).translate(x,2.032,v+q*.061),{worldUV:1.5,cast:false});
      art(dark,x,.181,v+q*.074,4.239,.049,.049);
      art(oxide,x,4.03,v+q*0.089,4.62,0.38,0.25);
      for(const a of sides) {
        art(steel,x+a*2.13,1.994,v+q*.075,.084,3.992,.071);
        art(dark,x+a*2.131,.427,v+q*.092,.116,.841,.091);
      }
      art(dark,x,.083,v+q*.072,4.25,.165,.067);
    }
  }
  box('corrugated',-3,3.92,31.88,34.4,7.84,3.36);
  iceFoot(level,ice,...iceSpur);
}
