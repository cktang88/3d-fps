import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { oakBoard } from './OrchardCask.js';

const sides = [-1,1];
const iron=0x493c35, brass=0xb28a53, oak=0x996135;
export const flight={bottom:18,z:-13,width:4,rise:3,run:7};
const {bottom,z,width,rise,run}=flight;
const top=bottom-run, count=Math.round(rise/.2);
const tread=run/count, step=rise/count;
const railWidth=.067, offset=width/2-.112;

// Turn the rail back under the parapet on the short landing. Each
// upright foot shares the centre line of a stone tread. Model both the
// tread and nosing, independent of the player's smooth ramp.
export function orchardStairs(level,d,side) {
  level.stairs('chalk',bottom*side,z,-side*Math.PI/2,width,rise,run);
  const at=(i,h,w)=>[side*(bottom-i*tread),h,z+w];
  const bars={metal:[],wood:[]};
  for(let i=0;i<count;i++) {
    const y=(i+1)*step, x=side*(bottom-i*tread);
    d.box(x,y-.025,z,.057,.052,width-.01,0xd9b77e,'stone');
    d.box(x,y-.083,z,.017,.047,width-.06,0x745443,'stone');
    for(const s of sides)d.box(...at(i+.5,y+.004,s*offset),tread-.021,.012,.139,0x82765b,'stone');
  }
  for(const s of sides) {
    const w=s*offset;
    const x=side*top;
    const heights=[.434,1.061];
    for(let i=0;i<count;i++) {
      const y=(i+1)*step, h=i*step+1.161;
      const post=i%7===0;
      const start=at(i+.5,y+.01,w), end=at(i+.5,h,w);
      bars.metal.push(d.rod(start,end,post?.036:.017,iron,'metal',post?8:6));
      if(post) {
        d.box(...at(i+.5,y+.035,w),.147,.063,.128,iron,'metal');
        for(const j of [.081,.793])d.rod(at(i+.5,y+j,w),at(i+.5,y+j+.045,w),.046,brass,'metal',8);
      }
    }
    for(const h of heights) {
      const grip=h===heights[1], r=grip?.034:.019;
      const low=at(.5,h+.1,w), high=at(count,h+rise,w), end=[x,h+rise,z+s*3.288];
      const kind=grip?'wood':'metal';
      bars[kind].push(d.rod(low,high,r,grip?oak:iron,kind,8));
      bars[kind].push(d.rod(high,end,r,grip?oak:iron,kind,8));
      if(grip) {
        // End returns are kept inside the flight so sleeves cannot catch.
        d.pipe([low,at(.34,h+.022,w),at(.34,h-.054,w),at(.5,h-.103,w)],r,oak,'wood',7,7);
        d.rod([x,h+rise,z+s*3.158],end,.052,iron,'metal',8);
      }
    }
    for(const u of [offset,2.227,2.564,2.901,3.238])
      bars.metal.push(d.rod([x,rise,z+s*u],[x,rise+1.062,z+s*u],u===offset?.034:.017,iron,'metal',7));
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
    level.game.physics.addTrimesh(new THREE.Mesh(mergeGeometries(parts)),{surface});
}

// At the tasting terrace, two retired barrels serve as the table
// supports. A shallow top spreads the load across their rims.
export function terrace(level,d,{print,bottle}) {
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
    oakBoard(d,a,top+.039,z,.417,.076,.242,0x6b3a25);
    print('table',a,top+.039,z+.122,.194);
    // One end is set up with bottles, the other has only the empty tray.
    for(const k of sides)d.box(a+.197*k,top+.052,z,.024,.098,.24,0xb98857,'wood');
    if(s<0) {
      bottle(a+.09,z-.025,top+.077,0);
      bottle(a-.08,z+.018,top+.077,1);
    }
    // The single cask opposite is a stand-up table against the parapet.
    d.rod([4.61*s,4.138,-11.1],[4.61*s,4.187,-11.1],.502,oak,'wood',24);
    d.rod([4.61*s,4.15,-11.1],[4.61*s,4.168,-11.1],.511,iron,'metal',24);
    const cap=new THREE.CylinderGeometry(.502,.502,.057,16).translate(4.61*s,4.1585,-11.1);
    level.game.physics.addTrimesh(new THREE.Mesh(cap),{surface:'wood'});
  }
}
