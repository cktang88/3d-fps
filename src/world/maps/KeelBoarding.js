import { railContacts } from '../RailContacts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
import { bentStock } from '../BentStock.js';
import { sheetWidth } from '../RoundStock.js';

// The narrow rib stair climbs north. The two broad boarding stairs
// climb in opposite directions from the quays. Each has a level crossing.
export function flightPlan(s) {
  return {
    steps:10, rise:1.7, run:s?2.8:2.55, landing:s?2.9:1.4, width:s?5.8:3,
    yaw:s>0?Math.PI:s<0?0:Math.PI/2,
    point:(u,y,w=0)=>s?[s*(19.5-u),y,-21+w]:[-9.12+w,y,-10.6-u],
    dividers:s?[-.944,.944]:[0],
  };
}
const amber=0xe5a541, zinc=0x82929d, iron=0x28333b;

// One sweep carries the same mill scale along the grip and its returns.
function bend(d,tubes,plan,z,points,radius,color,finish) {
  const stock=bentStock(points.map(([u,y])=>plan.point(u,y,z)),radius,{
    bend:.092, sides:10, quarter:8, tile:sheetWidth[finish],
  });
  tubes.push(d.add(stock,color,finish));
}

// Exclude a body from the tube but keep the gaps open to sight and fire.
function clip(level,plan,z,u,v,y,h) {
  const g=new THREE.BoxGeometry(v-u,1.081,.0424);
  const p=g.attributes.position;
  for(let j=0;j<p.count;j++) {
    const t=p.getX(j)/(v-u)+.5;
    p.setY(j,p.getY(j)+.54+y+h*t);
  }
  g.rotateY(plan.yaw).translate(...plan.point((u+v)*.5,0,z));
  level.game.physics.addTrimesh(new THREE.Mesh(g),{surface:'metal',clip:true});
  level.navGeos.push(g);
}

export function boardingRails(d,s,drift,variation) {
  const plan=flightPlan(s);
  const {point,yaw,steps,rise,run,landing,dividers}=plan;
  const going=run/steps, step=rise/steps, pitch=rise/run, top=2*run+landing;
  const tubes=[];
  // The rail follows the nosings. The foot of each post sits on a
  // horizontal plate, including the level crossing between flights.
  function floorAt(u) {
    if(u<run) return step*(1+Math.floor(u/going));
    if(u<run+landing) return rise;
    return rise+step*(1+Math.floor((u-run-landing)/going));
  }
  function grip(u) {
    const y=u<run ? Math.min(rise,step+pitch*u)
      : rise+Math.min(rise,Math.max(0,step+(u-run-landing)*pitch));
    return y+.952;
  }
  // The outside rail at the cooler is fixed on top of the tread,
  // 135 mm inboard. Other outside rails are bolted to the cheeks.
  const side=s?2.95:1.365;
  for(const z of [-side,...dividers,side]) {
    const edge=Math.abs(z)===side, t=Math.sign(z);
    const paint=s && edge, finish=paint?'paint':'metal', tone=paint?amber:zinc;
    const posts=[];
    for(let i=0;i<2;i++) {
      if(edge && i===1) posts.push(top/2);
      for(const j of [.5,4.5,steps-.5]) posts.push(i*(run+landing)+j*going);
    }
    for(const u of posts) {
      const y=floorAt(u);
      if(edge && s) {
        d.box(...point(u,y-.014,z-t*.044),.126,.022,.158,iron);
        d.box(...point(u,y-.067,z-t*.05),.114,.099,.021,iron);
      } else {
        d.box(...point(u,y+.006,z),.112,.018,.096,iron,'paint',0,yaw);
        for(const e of [-1,1]) d.bolt(...point(u+e*.022,y+.014,z+e*.034),.006,zinc,0,1,0);
      }
      d.rod(point(u,y-.01,z),point(u,y+.055,z),.0265,zinc,'metal',8);
    }
    // Divide each wide stair into three usable lanes, the service stair
    // into two. Stop the centre runs before the crossing at mid-height.
    for(const path of edge ? [posts] : [posts.slice(0,3),posts.slice(3)]) {
      const a=path[0], b=path.at(-1);
      const levels=[a,...[run-going,run+landing-going,top-going].filter(u=>u>a && u<b),b];
      const rail=levels.map(u=>[u,grip(u)]);
      bend(d,tubes,plan,z,[[a,floorAt(a)],...rail,[b,floorAt(b)]],.0212,tone,finish);
      for(const u of path.slice(1,-1))
        tubes.push(d.rod(point(u,floorAt(u),z),point(u,grip(u),z),.0212,tone,finish,12));
      if(edge) bend(d,tubes,plan,z,rail.map(([u,y])=>[u,y-.497]),.01685,tone,finish);
    }
    const cheek=s?z-.046*t:1.503*t;
    for(let f=0;f<2;f++) {
      const u=f*(run+landing), h=f*rise;
      clip(d.level,plan,z,u+.12,u+run-.12,h+.12*pitch,rise-.24*pitch);
      if(!edge) continue;
      // Snow gathers where wind passes through the exposed outside posts.
      if(s) for(let i=0;i<steps;i++) {
        const [x,y,w]=point(u+(i+.5)*going,h+(i+1)*step,z);
        const pack=variation(x*.69,w)+.43*variation(x*2.16,w-.7)-.16*t;
        if(pack<.057) continue;
        const width=.127+.256*pack;
        drift(d,x,y,w-t*(.081+width*.491),going*.78,width,.031+.047*pack);
      }
      const mid=u+run/2, y=h+rise/2;
      const len=Math.hypot(run,rise), roll=Math.atan(pitch);
      d.box(...point(mid,y-.066,cheek),len,.157,.014,iron,'paint',0,yaw,0,roll);
      d.box(...point(mid,y-.135,cheek+.012*t),len,.012,.043,zinc,'metal',0,yaw,0,roll);
    }
    if(edge) {
      clip(d.level,plan,z,run-.12,run+landing+.12,rise,0);
      d.box(...point(top/2,rise-.085,cheek+.006*t),landing+.119,.169,.014,iron,'paint',0,yaw);
      d.box(...point(top/2,rise+.046,cheek-.019*t),landing,.11,.013,iron,'paint',0,yaw);
      d.box(...point(top/2,rise-.167,cheek+.018*t),landing+.08,.012,.043,zinc,'metal',0,yaw);
    }
  }
  // A shot that hits a bar strikes its actual curved surface.
  d.level.game.physics.addTrimesh(new THREE.Mesh(mergeGeometries(tubes)),{surface:'metal',fallRails:railContacts(tubes)});
}
