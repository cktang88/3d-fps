import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';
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

// A round bend is tangent to both adjacent straights. Keep rings near
// the turn instead of distributing them across a few metres of pipe.
function bend(d,tubes,plan,z,points,radius,color,finish) {
  const a=new THREE.Vector2(), b=new THREE.Vector2();
  const path=points.map(([u,y])=>new THREE.Vector2(u,y));
  const heading=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
  const stations=[[path[0].x,path[0].y,heading(path[0],path[1])]];
  for(let i=1;i<path.length-1;i++) {
    const p=path[i];
    a.subVectors(p,path[i-1]).normalize();
    b.subVectors(path[i+1],p).normalize();
    const angle=Math.atan2(a.cross(b),a.dot(b));
    if(Math.abs(angle)<1e-6) continue;
    const r=.092, offset=r*Math.tan(Math.abs(angle)/2);
    const enter=p.clone().addScaledVector(a,-offset);
    const centre=enter.clone().addScaledVector(new THREE.Vector2(-a.y,a.x),Math.sign(angle)*r);
    const start=Math.atan2(enter.y-centre.y,enter.x-centre.x);
    const pitch=Math.atan2(a.y,a.x), count=Math.ceil(Math.abs(angle)*5);
    for(let j=0;j<=count;j++) {
      const turn=angle*j/count;
      stations.push([centre.x+r*Math.cos(start+turn),centre.y+r*Math.sin(start+turn),pitch+turn]);
    }
  }
  stations.push([path.at(-1).x,path.at(-1).y,heading(path.at(-2),path.at(-1))]);

  // One continuous sweep from foot to foot. The inside of a turn is
  // shorter than the outside, so measure the length on each strip.
  // The only cut in the finish is on the underside of the grip.
  const p=[],normal=[],uv=[],index=[],n=10,tile=sheetWidth[finish];
  const chord=2*radius*Math.sin(Math.PI/n);
  const lengths=new Float64Array(n+1);
  for(const [u,y,slope] of stations) {
    for(let j=0;j<=n;j++) {
      const phi=Math.PI+2*Math.PI*j/n, c=Math.cos(phi);
      const nx=-Math.sin(slope)*c, ny=Math.cos(slope)*c, nz=Math.sin(phi);
      const k=p.length/3, h=k-(n+1);
      const x=u+radius*nx, v=y+radius*ny, w=radius*nz;
      if(h<0) lengths[j]=radius*c*(slope-.25);
      else {
        lengths[j]+=Math.hypot(x-p[h*3],v-p[h*3+1]);
        if(j>0) index.push(h-1,h,k-1, k-1,h,k);
      }
      p.push(x,v,w);
      normal.push(nx,ny,nz);
      uv.push((z+lengths[j])/tile,(points[0][0]-j*chord)/tile);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.userData.detailUV=true;
  g.setIndex(index).rotateY(plan.yaw).translate(...plan.point(0,0,z));
  tubes.push(d.add(g,color,finish));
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
  d.level.game.physics.addTrimesh(new THREE.Mesh(mergeGeometries(tubes)),{surface:'metal'});
}
