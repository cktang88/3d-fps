import * as THREE from 'three';
import { solidParts } from './OrchardCollision.js';
import { oakBoard } from './OrchardCask.js';

const sides = [-1,1];
const iron=0x493c35, brass=0xb28a53, oak=0x996135;
export const flight={bottom:18,z:-13,width:4,rise:3,run:7};
const {bottom,z,width,rise,run}=flight;
const top=bottom-run, count=Math.round(rise/.2);
const tread=run/count, step=rise/count;
const gripRadius=.021, railWidth=.044, offset=width/2-.112;

// Turn the rail back under the parapet on the short landing. Each
// upright foot shares the centre line of a stone tread. Model both the
// tread and nosing, independent of the player's smooth ramp.
export function orchardStairs(level,d,side) {
  level.stairs('chalk',bottom*side,z,-side*Math.PI/2,width,rise,run);
  const at=(i,h,w)=>[side*(bottom-i*tread),h,z+w];
  const bars={metal:[],wood:[]};
  for(let i=0;i<count;i++) {
    const y=(i+1)*step, x=side*(bottom-i*tread);
    // The 21.5 mm lip keys into the riser by 1 mm. Its bevel ends on
    // the outside of the arris, keeping the two walking faces separate.
    d.box(x+side*.01025,y-.017,z,.0225,.034,width-.01,0xc0a982,'stone',.003);
    d.box(x,y-.042,z,.009,.014,width-.06,0x745443,'stone');
  }
  for(const s of sides) {
    const w=s*offset;
    const x=side*top;
    const heights=[.434,1.061];
    // The iron bar stock is narrow. Add intermediate pickets to
    // keep the open gap around 103 mm. Each newel is socketed to stone
    // every three treads. The midrail and wood cap bind the five bays.
    function upright(u,y,v,h,post) {
      const a=post?.032:.014;
      const foot = y+(post?.012:0);
      bars.metal.push(d.box(u,(foot+h)/2,v,a,h-foot,a,iron,'metal'));
      if(!post)return;
      bars.metal.push(d.box(u,y+.006,v,.082,.012,.07,0x574b41,'metal'));
      for(const k of sides)d.bolt(u+k*.029,y+.012,v,.006,brass,0,1,0);
      for(const a of [y+.05,h-.104])d.box(u,a,v,.041,.017,.041,0x866548,'metal');
    }
    for(let k=0;k<count*4;k++) {
      const i=(k+.5)/4, y=(Math.floor(i)+1)*step;
      upright(...at(i,y,w),i*step+heights[1],k%12===0);
    }
    for(const h of heights) {
      const grip=h===heights[1], r=grip?gripRadius:.009;
      const low=at(.125,h+.125*step,w), high=at(count,h+rise,w), end=[x,h+rise,z+s*3.288];
      const kind=grip?'wood':'metal';
      bars[kind].push(d.rod(low,high,r,grip?oak:iron,kind,12));
      bars[kind].push(d.rod(high,end,r,grip?oak:iron,kind,12));
      if(grip) {
        // Return the end to the first newel to leave no projecting tip.
        bars.wood.push(d.pipe([low,at(.016,h-.014,w),at(.018,h-.082,w),at(.125,h-.109,w)],
          r,oak,'wood',10,10));
        bars.metal.push(d.rod([x,h+rise,z+s*3.239],end,.024,iron,'metal',10));
        bars.metal.push(d.rod([x,h+rise-.032,z+w],[x,h+rise+.017,z+w],.024,iron,'metal',10));
      }
    }
    for(let k=0;k<=13;k++)
      upright(x,rise,z+s*(offset+k*(3.272-offset)/13),rise+heights[1],k===0||k===13);
    // A clip surface keeps bodies between the rails. It follows the stair
    // pitch and lets bullets pass through the open gaps in the ironwork.
    const guard=new THREE.BoxGeometry(run,1.074,railWidth);
    const p=guard.attributes.position;
    for(let i=0;i<p.count;i++) {
      const a=p.getX(i)/run+.5;
      p.setY(i,p.getY(i)+.537+rise*a);
      p.setX(i,side*(bottom-run*a));
      p.setZ(i,z+w-side*p.getZ(i));
    }
    level.game.physics.addTrimesh(new THREE.Mesh(guard),{surface:'metal',clip:true});
    level.navGeos.push(guard);
    const reach=3.288-offset;
    level.box('metalDark',x,rise+.53,z+w+s*reach/2,railWidth,1.06,reach,{render:false,map:false,clip:true});
  }
  // A round through a gap clears the clip above. A direct hit on a
  // banister uses the visible rod profile and the struck material.
  for(const [surface,parts] of Object.entries(bars))
    solidParts(level,surface,parts);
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
