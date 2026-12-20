import * as THREE from 'three';
import { bentStock } from '../BentStock.js';
import { solidParts } from './OrchardCollision.js';
import { oakBoard } from './OrchardCask.js';

const sides = [-1,1];
const iron=0x493c35, brass=0xb28a53, oak=0x996135;
export const flight={bottom:18,z:-13,width:4,rise:3,run:7,steps:9,going:.28};
const {bottom,z,width,rise,run,steps,going}=flight;
const climb=rise/2, step=climb/steps, length=going*steps;
const rest=run-2*length, pitch=climb/length;
const gripRadius=.021, railWidth=.044, offset=width/2-.112;
const up=[0,length+rest];

// Limestone with a worn front arris. The centre of each walking lane
// loses a few mm before the stone at the feet of the balusters does.
// A riser has a darker toe and a return under the lip. The terrace
// uses the same cuts without the front face.
function dress(d,side,u,y,depth,seed,flat=false) {
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const pos=[],tints=[],tex=[],ix=[], color=new THREE.Color();
  // Scatter the first joint so neighbouring courses seldom coincide.
  seed=Math.imul(seed,0x7feb352d)>>>0;
  const count=5+Math.floor(rand()*3);
  function section(w,k) {
    const foot=Math.max(0,1-1.5*Math.abs(Math.abs(w)-.96))**2;
    const wear=foot*(.002+.004*rand());
    // Water and dust collect against a rise. Wear softens the edge
    // where people step and exposes lighter stone at the high point.
    return flat ? [[.0005,.006,.95],[depth-.0005,.006,.95]] : [
      [-.003,-step+.004,.54],[-.003,-step+.027+.008*rand(),.81],
      [-.003,-.059,.95],[-.003,-.043,.65],
      [-.013,-.043,.58],[-.016,-.041,.8],
      [-.016+wear*.18,-.012-wear,.97],[-.012+wear,-.003-wear,1.03],
      [-.004+wear,.003-wear*.4,1.05],[.019,.005-wear*.3,1],
      [depth-.002,.007,k]
    ];
  }
  let end=-width/2, seam;
  for(let i=0;i<count;i++) {
    const start=end;
    end=i===count-1 ? width/2 : width*((i+1)/count-.5)+.26*(rand()-.5);
    const U=rand(), V=rand();
    const tone=new THREE.Color([0xc6b696,0xc7bda6,0xc3b499,0xbcae98,0xcabd9f][Math.floor(rand()*5)]);
    const a=start+.002,b=end-.002;
    const sections=[a,(a+b)/2,b].map(w=>[w,section(w,.83+rand()*.08)]);
    function vert(w,[forward,h,gain],fade) {
      pos.push(side*(bottom-u-forward),y+h,z+side*w);
      color.copy(tone).multiplyScalar(gain*fade);
      tints.push(color.r,color.g,color.b);
      tex.push(U+w/1.63,V+(h+forward)/1.63);
    }
    function join([w,A],[v,B],fade=1) {
      for(let j=1;j<A.length;j++) {
        const q=pos.length/3;
        vert(w,A[j-1],fade);vert(w,A[j],fade);
        vert(v,B[j-1],fade);vert(v,B[j],fade);
        ix.push(q,q+1,q+2,q+2,q+1,q+3);
      }
    }
    // Leave a 4 mm lime joint, recessed into the face and top.
    function lip([w,profile],s) {
      const q=profile.map(([f,h,g])=>[f+Math.max(0,.002-f*.15),h-(h>-.012?.002:0),g]);
      return [w+s*.0009,q];
    }
    const left=lip(sections[0],-1),right=lip(sections[2],1);
    // Both stones meet the same recessed profile even when wear
    // on their exposed edges differs.
    join([start,seam??left[1]],left,.54);
    join(left,sections[0],.8);
    join(sections[0],sections[1]);
    join(sections[1],sections[2]);
    join(sections[2],right,.75);
    seam=right[1];
    join(right,[end,seam],.53);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tints,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(tex,2));
  g.userData.detailUV=true;
  g.setIndex(ix);
  g.computeVertexNormals();
  d.add(g,0xffffff,'stone');
}

// Each cellar approach has two lines of travel. People can change
// sides at the level rest between the two flights.
export function orchardStairs(level,d,side) {
  const at=(u,y,w=0)=>[side*(bottom-u),y,z+w];
  const bars={metal:[],wood:[]};
  const top=u=>.96+up.reduce((h,start)=>h+THREE.MathUtils.clamp(u-start+going,0,length)*pitch,0);
  for(const [i,start] of up.entries()) {
    const base=i*climb;
    for(const s of sides) {
      level.stairs('chalk',side*(bottom-start),z+s*width/4,-side*Math.PI/2,width/2,
        climb,length,base,{steps,convex:true});
      level.footSurfaces.at(-1).lip=.015;
    }
    for(let j=0;j<steps;j++)
      dress(d,side,start+going*j,base+step*(j+1),going,2571*side+i*277+j*17);
  }
  level.box('chalk',...at(length+rest/2,climb/2),rest,climb,width,{map:false});
  level.box('chalk',...at(up[1]+length/2,climb/2),length,climb,width,{map:false});
  for(let j=0;j<4;j++)dress(d,side,length+rest*j/4,climb,rest/4,568*side+j*123,true);

  // A body meets a continuous guard. A shot only meets the struck
  // surface, so the air between bars stays open to sight and fire.
  function clip(w,a,b,y,h) {
    const g=new THREE.BoxGeometry(b-a,1.09,railWidth);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++) {
      const t=.5-side*p.getX(i)/(b-a);
      p.setY(i,p.getY(i)+.545+y+h*t);
    }
    g.translate(...at((a+b)/2,0,w));
    level.game.physics.addTrimesh(new THREE.Mesh(g),{surface:'metal',clip:true});
    level.navGeos.push(g);
  }
  function stock(path,wood) {
    const kind=wood?'wood':'metal',r=wood?gripRadius:.009;
    const profile=bentStock(path,r,{bend:wood?.072:.059,sides:wood?16:10,tile:wood?1.72:1.2});
    bars[kind].push(d.add(profile,wood?oak:iron,kind));
  }
  function upright(u,w,y,h,post,drop=0) {
    const a=post?.031:.013;
    const foot=y+(post?.011:0);
    // A ferrule receives the end grain of a returned grip. End the
    // post inside it, clear of the curved wood above the socket.
    if(drop) {
      h-=drop;
      const collar=(lo,hi,r,c)=>bars.metal.push(d.rod(at(u,h+lo,w),at(u,h+hi,w),r,c,'metal',16));
      collar(-.016,.013,.0235,0x715335);
      collar(.009,.014,.0241,brass);
    }
    bars.metal.push(d.box(...at(u,(foot+h)/2,w),a,h-foot,a,iron,'metal'));
    if(!post)return;
    bars.metal.push(d.box(...at(u,y+.006,w),.076,.012,.068,0x574b41,'metal'));
    for(const k of sides)d.bolt(...at(u+k*.028,y+.012,w),.005,brass,0,1,0);
    for(const t of [y+.05,h-.084])d.box(...at(u,t,w),.039,.013,.039,0x765e44,'metal');
  }
  for(const [i,start] of up.entries()) {
    const low=start+.5*going, high=start+length-.5*going;
    const wood=[at(low,top(low)-.118),at(low,top(low)),at(start+length-going,top(high)),
      at(high,top(high)),at(high,top(high)-.12)];
    stock(wood,true);
    for(const j of [.5,3.5,6.5,steps-.5]) {
      const u=start+j*going;
      upright(u,0,i*climb+(Math.floor(j)+1)*step,top(u),true,j===.5?.118:j===steps-.5?.12:0);
    }
    clip(0,low-.015,high+.015,climb*i+pitch*(low-.015-start),pitch*(high-low+.03));
  }
  for(const s of sides) {
    const w=s*offset;
    const toe=going/6, head=3.288;
    // The outside handrail follows the nosings, levels off across
    // the landing and turns back to the parapet over a corner post.
    for(const drop of [0,.54]) {
      const h=u=>top(u)-drop;
      const path=[toe,length-going,up[1]-going,run-going,run].map(u=>at(u,h(u),w));
      path.push(at(run,h(run),head*s));
      if(!drop)path.unshift(at(toe,h(toe)-.13,w));
      stock(path,!drop);
    }
    for(const [i,start] of up.entries()) {
      for(let j=0;j<steps*3;j++) {
        const u=start+going*(j+.5)/3;
        const foot=climb*i+step*(1+Math.floor(j/3));
        upright(u,w,foot,top(u),j%9===0,i===0 && j===0?.13:0);
      }
      clip(w,start,start+length,climb*i,climb);
    }
    for(let j=0;j<19;j++) {
      const u=length+rest*(j+.5)/19;
      upright(u,w,climb,top(u),j%9===0);
    }
    clip(w,length,up[1],climb,0);
    // The curved corner sits on a cast saddle wider than a picket.
    bars.metal.push(d.rod(at(run,top(run)-.029,w),at(run,top(run)-.009,w),.027,iron,'metal',14));
    for(let j=0;j<=13;j++)
      upright(run,s*(offset+j*(head-.014-offset)/13),rise,top(run),j===0||j===13);
    level.box('metalDark',...at(run,rise+.49,s*(offset+head)/2),
      railWidth,.98,head-offset,{render:false,map:false,clip:true});
  }
  for(const [surface,parts] of Object.entries(bars))
    solidParts(level,surface,parts,{rail:true});
}

// At the tasting terrace, two retired barrels serve as the table
// supports. A shallow top spreads the load across their rims.
export function terrace(level,d,{bottle}) {
  for(const s of sides) {
    const x=s*4.81, z=-14.57, top=4.196;
    level.box('wood',x,top-.029,z,2.036,.058,.954,{render:false,nav:false,map:false});
    for(const t of sides) {
      oakBoard(d,x,top-.029,z+t*.137,2.036,.058,.271,0xa87046,.005);
      oakBoard(d,x,top-.029,z+t*.376,2.036,.058,.201,t>0?0xb77f53:0xa3714e,.009);
    }
    for(const w of [-.204,.204]) {
      const v=s*w;
      // Join the pinned boards with battens between the barrel heads.
      d.box(x,top-.102,z+v,.084,.094,.211,0x643d23,'wood');
    }
    const a=x-s*.234;
    oakBoard(d,a,top+.008,z,.406,.016,.231,0x785236);
    // One end is set up with bottles, the other has only the empty tray.
    for(const k of sides) {
      oakBoard(d,a,top+.024,z+.112*k,.38,.031,.009,0x986841);
      d.box(a+.197*k,top+.036,z,.014,.051,.232,0xb1885d,'wood');
      // Wire handles are fixed to the end grain, clear of the bottles.
      const u=a+.197*k;
      d.pipe([[u,top+.056,z-.052],[u,top+.087,z-.048],[u,top+.089,z+.048],
        [u,top+.056,z+.052]],.004,0x9b8865,'metal',5,8);
    }
    if(s<0) {
      bottle(a+.09,z-.025,top+.016,0);
      bottle(a-.08,z+.018,top+.016,1);
    }
    // The single cask opposite is a stand-up table against the parapet.
    d.rod([4.61*s,4.138,-11.1],[4.61*s,4.187,-11.1],.502,oak,'wood',24);
    d.rod([4.61*s,4.15,-11.1],[4.61*s,4.168,-11.1],.511,iron,'metal',24);
    const cap=new THREE.CylinderGeometry(.502,.502,.057,16).translate(4.61*s,4.1585,-11.1);
    level.game.physics.addTrimesh(new THREE.Mesh(cap),{surface:'wood'});
  }
}
