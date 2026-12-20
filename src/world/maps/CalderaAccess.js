import { railContacts } from '../RailContacts.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bentStock } from '../BentStock.js';
import { sheetWidth } from '../RoundStock.js';

const steps=10, going=.28, step=.18, run=2.8, rise=1.8, rest=2.4;
const slope=rise/run, width=3.4, starts=[0,run+rest], top=2*run+rest;
const side=-11.69, grip=-11.572, centre=-9.97, wall=-8.37;
const trim={nav:false,map:false,collide:false,cast:false};
const hand=.0212, knee=.01685;
const v=(x,y,z)=>new THREE.Vector3(x,y,z);

// The steel deck wears a light, low-gloss anti-slip coating. It uses
// the rolled stock scan already on site but is less reflective than
// the machinery paint. Keep the dry metal footfall and impact surface.
function stepFinish(l) {
  const key='calderaTread';
  if(!l.mats.get(key)) {
    const source=l.mats.get('metalPainted');
    const m=source.clone();
    m.name=key;
    m.color.setHex(0xabb5bb);
    m.metalness=.24;
    delete m.userData.unify;
    l.mats.applyUnify(m,{...source.userData.unify,grime:.23,wet:.17,rmin:.51});
    l.mats.mats[key]=m;
    l.mats.surfaceOf.set(m,l.mats.surface(source));
  }
  return key;
}

// Two enclosed steel flights rise over the cold-air return. Use the same
// 8 m envelope and a full-width service landing between the two pitches.
export function galleryAccess(l,s,yellow) {
  const point=(u,y,z)=>v(s*(20-u),y,z);
  const box=(m,u,y,z,w,h,d)=>l.box(m,s*(20-u),y,z,w,h,d,trim);
  const beam=(m,a,b,w,h)=>l.beam(m,point(...a),point(...b),w,h,trim);
  const bars=[],finish=stepFinish(l);
  const rod=(m,a,b,r,n=12)=>bars.push(l.cyl(m,point(...a),point(...b),r,n,trim));
  const tube=(m,points,r=hand,bend=.085)=>{
    const tile=m===yellow?sheetWidth.paint:sheetWidth.metal;
    const g=bentStock(points.map(q=>point(...q)),r,{bend,tile,sides:12});
    bars.push(l.mesh(m,g,trim));
  };
  // The thin envelopes exclude the player and bots. A bullet or a
  // visibility ray crosses the opening and can hit any actual tube.
  function clip(a,b,z,loA,loB,hiA,hiB) {
    const g=new THREE.BoxGeometry(b-a,1,hand*2),p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const right=p.getX(i)>0, high=p.getY(i)>0;
      const y=right?(high?hiB:loB):(high?hiA:loA);
      p.setXYZ(i,s*(20-(right?b:a)),y,z+p.getZ(i));
    }
    if(s>0) {
      const ix=g.index.array;
      for(let i=0;i<ix.length;i+=3)[ix[i],ix[i+1]]=[ix[i+1],ix[i]];
    }
    l.game.physics.addTrimesh(new THREE.Mesh(g),{surface:'metal',clip:true});
    l.navGeos.push(g);
  }
  // All room behind the shutter remains inaccessible, including under the
  // second ramp. The first 2.4 m of this same lid is the clear rest.
  l.box(finish,14.6*s,.9,-10,5.2,rise,width);
  box('steel',8.03,1.52,-10,.16,2.87,3.27);
  // Keep the air passage on the working side of the return. One louvred
  // opening below the landing and two lift-off covers expose the plenum.
  box('metalDark',4,.88,-11.714,1.982,1.16,.032);
  for(const dx of [-.97,0,.97]) box('steel',4+dx,.88,-11.736,.04,1.16,.029);
  for(const y of [.306,1.454]) box('steel',4,y,-11.739,1.984,.032,.035);
  for(let j=0;j<12;j++) {
    const g=new THREE.BoxGeometry(1.94,.062,.009).rotateX(-.54)
      .translate(16*s,.395+.088*j,-11.733);
    l.mesh('steel',g,{worldUV:1,cast:false});
  }
  for(const u of [5.94,7.21]) {
    box('metalDark',u,.96,-11.704,1.255,1.62,.014);
    box('metalPainted',u,.96,-11.715,1.231,1.594,.012);
    for(const e of [-1,1]) {
      // Leave gloved fingers 45 mm behind each pull. The legs
      // terminate in the removable face, clear of the return blades.
      const a=u+.428*e;
      const pull=[point(a,1.372,-11.718),point(a,1.372,-11.776),
        point(a,1.508,-11.776),point(a,1.508,-11.718)];
      bars.push(l.mesh('steel',bentStock(pull,.01,{bend:.022,quarter:4,sides:8}),trim));
    }
  }
  for(const [k,u]of starts.entries()) {
    const y=k*rise;
    l.stairs(finish,s*(20-u),-10,-s*Math.PI/2,width,rise,run,y,{steps,convex:true});
    beam('steel',[u,y-.08,-11.704],[u+run,y+rise-.08,-11.704],.028,.172);
    for(let j=0;j<steps;j++) {
      const at=u+j*going,h=y+step*(j+1);
      // A folded zinc carrier has a dark abrasive insert. Keep the lip
      // clear of the toe board and the base of the intermediate posts.
      box('steel',at+.024,h+.0005,-10,.056,.007,3.266);
      box('steel',at-.002,h-.0105,-10,.004,.015,3.266);
      box('metalDark',at+.025,h+.004,-10,.031,.002,3.24);
      box('steel',at+going/2,h+.034,-11.707,going,.144,.014);
    }
    // The intermediate grip ends inside each flight so the full width
    // of the landing remains available for crossing and moving tools.
    const a=u+.14,b=u+run-.14,mid=u+1.26;
    const height=t=>y+.918+Math.min(rise,step+(t-u)*slope);
    tube('steel',[[a,y+step,centre],[a,height(a),centre],
      [u+run-going,y+rise+.918,centre],[b,height(b),centre],[b,y+rise,centre]],hand,.079);
    rod('steel',[mid,y+5*step,centre],[mid,height(mid),centre],hand);
    for(const [d,h] of [[a,y+step],[mid,y+5*step],[b,y+rise]]) {
      box('steel',d,h+.005,centre,.106,.012,.134);
      rod('metalDark',[d,h+.01,centre],[d,h+.07,centre],.0275);
      for(const e of [-1,1])rod('steel',[d,h+.01,centre+e*.048],[d,h+.02,centre+e*.048],.009,6);
    }
    const turn=u+run-going;
    clip(a,turn,centre,y+step/2,y+rise-step,height(a)+hand,height(turn)+hand);
    clip(turn,b,centre,y+rise-step,y+rise-step/2,height(turn)+hand,height(b)+hand);
  }
  box('steel',4,1.834,-11.707,rest,.144,.014);
  box('metalDark',4,1.716,-11.706,rest,.164,.025);
  // Fix the small threshold plates only on the last tread. The far
  // end laps the next deck so the two surfaces can expand separately.
  for(const [u,h] of [[run,rise],[top,2*rise]]) {
    box('steel',u,h+.001,-10,.078,.005,3.255);
    // Flush countersinks are finish details. A body must follow the
    // continuous incline here without snagging a 3 mm screw head.
    for(const z of [-11.462,-10.75,-10,-9.25,-8.538])
      l.cyl('metalDark',point(u-.019,h+.003,z),point(u-.019,h+.004,z),.009,8,trim);
  }

  // Dimensions are taken above the line of the visible noses. Two
  // levels of yellow guard are needed only over the open cooling aisle.
  const flightY=u=>u<=run?Math.min(rise,step+u*slope):
    rise+Math.min(rise,Math.max(0,step+(u-starts[1])*slope));
  const elbows=[run-going,run+rest-going,top-going];
  const path=(a,b,z,h)=>[a,...elbows,b].map(u=>[u,flightY(u)+h,z]);
  const end=top-.072,entry=.14;
  const posts=[entry,1.26,2.38,3.52,4.64,5.34,6.46,7.58,end];
  const stops=[entry,run-going,run,run+rest-going,run+rest,top-going,end];
  const floor=u=>u<run?u*slope:rise+Math.max(0,(u-starts[1])*slope);
  for(let i=1;i<stops.length;i++) {
    const a=stops[i-1],b=stops[i];
    clip(a,b,side,floor(a),floor(b),flightY(a)+1.053+hand,flightY(b)+1.053+hand);
  }
  const base=u=>u<run?step*(1+Math.floor(u/going)):
    u<run+rest?rise:rise+step*(1+Math.floor((u-starts[1])/going));
  for(const u of posts) {
    const y=base(u),h=flightY(u);
    // Face-mounted box brackets carry the open edge. The grip is held
    // clear of the guard by a saddle below the gripping surface.
    box('steel',u,y-.051,side-.034,.107,.152,.018);
    box('steel',u,y+.006,side+.006,.126,.014,.093);
    if(u!==entry && u!==end) rod(yellow,[u,y+.011,side],[u,h+1.053,side],hand);
    rod('steel',[u,h+.815,side],[u,h+.815,grip],.011,8);
    rod('steel',[u,h+.815,grip],[u,h+.918,grip],.011,8);
    for(const dx of [-.033,.033])
      rod('steel',[u+dx,y-.066,side-.038],[u+dx,y-.066,side-.055],.01,6);
  }
  tube(yellow,[[entry,step+.011,side],...path(entry,end,side,1.053),[end,3.611,side]]);
  tube(yellow,path(entry,end,side,.535),knee);
  // Fingers clear the retaining wall and the upper guard. A welded
  // return at each free end leaves no open pipe to snag workwear.
  tube('steel',[[-.28,.918,-8.258],...path(-.28,end,wall,.918),[end,4.518,-8.258]],hand,.069);
  tube('steel',[[entry,flightY(entry)+.918,side],...path(entry,top+.23,grip,.918),
    [top+.23,4.518,-11.703]],hand,.071);
  for(const u of posts) {
    if(u===end) continue;
    const y=flightY(u)+.918;
    box('steel',u,y-.116,-8.264,.08,.128,.012);
    for(const dy of [-.044,.044]) rod('steel',[u,y-.116+dy,-8.269],[u,y-.116+dy,-8.278],.009,6);
    rod('steel',[u,y-.116,-8.269],[u,y-.116,wall],.012,8);
    rod('steel',[u,y-.116,wall],[u,y,wall],.012,8);
  }

  // The duct is a wall at the rear of the top deck. A guard stands on
  // the opposite edge only. Keep both bars continuous across the span.
  const z=-8.3;
  for(const [y,r] of [[4.06,knee],[4.62,hand]])
    rod(yellow,[20,y,z],[8,y,z],r);
  for(let x=.75;x<12;x+=1.5) {
    rod(yellow,[20-x,3.59,z],[20-x,4.62,z],hand);
    box('steel',20-x,3.612,z,.085,.012,.155);
  }
  box('steel',8.065,3.611,z,.1,.015,.123);
  rod(yellow,[8.065,3.61,z],[8.065,4.62,z],hand);
  box('steel',14,3.538,z,12,.137,.065);
  box('steel',14,3.656,z,12,.102,.009);
  clip(8,20,z,3.6,3.6,4.62+hand,4.62+hand);
  for(const v of [-8.3,-11.7])box('lightCool',14,3.163,v,1.213,.038,.095);

  l.game.physics.addTrimesh(new THREE.Mesh(mergeGeometries(bars)),{surface:'metal',fallRails:railContacts(bars)});
}
