// Masonry shared by the cellar portico and the two carriage entrances.
import * as THREE from 'three';
import { gateDetails } from './OrchardGate.js';
import { wallVine } from './OrchardJoinery.js';

const sides=[-1,1], pi=Math.PI;

// Extrude the spandrel, leaving the full arch open from front to back.
// The curved soffit also forms the ceiling collider.
function vault(l, x, front, back, r, spring, rise, top, material) {
  const profile=new THREE.Shape();
  profile.moveTo(-r,top);
  profile.lineTo(-r,spring);
  for(let j=1;j<=20;j++) {
    const a=j*pi/20;
    profile.lineTo(-r*Math.cos(a),spring+rise*Math.sin(a));
  }
  profile.lineTo(r,top);
  profile.closePath();
  const arch=new THREE.ExtrudeGeometry(profile,{depth:back-front,bevelEnabled:false}).translate(x,0,front);
  l.mesh(material,arch,{worldUV:2.1});
  l.game.physics.addTrimesh(new THREE.Mesh(arch),{surface:'concrete'});
}

function hipRoof(l,x,y,z,w,d,h) {
  const span=Math.max(w,d), depth=Math.min(w,d);
  const roof=new THREE.BoxGeometry(span,h,depth);
  const p=roof.attributes.position;
  for(let i=0;i<p.count;i++) if(p.getY(i)>0) {
    p.setXYZ(i,p.getX(i)*(span-depth+.13)/span,h/2,p.getZ(i)*.13/depth);
  }
  roof.computeVertexNormals();
  if(d>w)roof.rotateY(pi/2);
  roof.translate(x,y+h/2,z);
  l.mesh('slate',roof,{worldUV:1.88});
  l.game.physics.addTrimesh(new THREE.Mesh(roof),{surface:'concrete'});
}

// At the edge of play the gate offices and upper store extend beyond
// the court walls. Carry their masonry back to the far eave. These are
// closed buildings, seen in profile over the screen from the gallery.
function outerRooms(l,s,edge) {
  const fixed={nav:false,map:false,uv:2.2};
  const office=35.95*s, loft=15.72*s;
  l.box('plasterWhite',36.15*s,2.9,0,5.04,5.8,17.62,fixed);
  edge('woodDark',office,5.822,0,6.262,.146,17.716);
  hipRoof(l,office,5.884,0,6.55,18.09,1.665);
  for(const t of sides) {
    // Lower side ranges run to the edge of the cut corners.
    edge('woodDark',s*29.968,5.412,t*13.44,6.337,.143,9.493);
    hipRoof(l,s*29.968,5.471,t*13.44,6.59,9.774,1.522);
  }
  l.box('plaster',loft,3.9,-26,10.29,7.8,4.67,fixed);
  edge('woodDark',loft,7.828,-25.65,10.43,.146,5.618);
  hipRoof(l,loft,7.887,-25.65,10.725,5.924,1.576);
}

// The press yard backs onto a locked pair of oak doors. The two faces
// have their own hinges and ring handles under the projecting archivolt.
function pressGate(l,d,{edge,arch,sign,lantern}) {
  l.box('plasterWhite',0,2.66,9.47,4.94,5.32,1.2);
  edge('chalk',0,5.28,9.47,5.22,.19,1.61);
  hipRoof(l,0,5.37,9.47,5.48,2.14,.76);
  for(const face of sides) {
    const z=9.47+face*.602;
    arch(0,z,0,false,face);
    l.box('wood',0,1.56,z+face*.051,3.68,3.12,.104,{render:false,nav:false,map:false});
    for(let i=-10;i<10;i++) {
      const x=(i+.5)*.184;
      const h=2.68+Math.sqrt(1.89**2-x*x);
      edge('woodDark',x,h/2,z+face*.051,.184,h,.104);
    }
    for(const side of sides) {
      edge('woodDark',side*.063,1.608,z+face*.154,.119,3.214,.074);
      const x=side*.308;
      edge('metalDark',x,1.31,z+face*.17,.193,.275,.101);
      d.add(new THREE.TorusGeometry(.139,.022,6,16).translate(x,1.23,z+face*.259),0xbe9153,'metal');
      d.rod([x,1.365,z+face*.19],[x,1.365,z+face*.293],.044,0xc48d4c,'metal',8);
    }
    gateDetails(d,z,face,lantern);
    edge('woodDark',0,3.68,z+face*.159,2.4,.68,.128);
    sign(4,0,3.68,z+face*.231,face>0?0:pi,2.29,.573);
  }
}

// The barrel store opens into a single, lower passage under the gallery.
// A shallow segmental vault keeps the view down from the upper arcade.
function cellarPortico(l,{edge,lantern,sign,leaf}) {
  const front=-9.42, back=-5.53;
  vault(l,0,front,back,2,2.11,.88,3.78,'plasterWhite');
  l.doors.push({name:'Cellar portico',x:0,z:back,nx:0,nz:1,w:3.86,y0:0,top:2.11});
  edge('chalk',0,3.78,-7.475,21.15,.17,4.12);
  edge('concreteWall',0,3.48,back,21.05,.134,.24);
  // Two orders of voussoirs follow the same ellipse as the soffit.
  for(const z of [front+.15,back+.023]) {
    for(let j=0;j<15;j++) {
      const block=new THREE.BoxGeometry(1,1,.38);
      const p=block.attributes.position;
      for(let i=0;i<p.count;i++) {
        const a=(j+(p.getY(i)>0?1:0))*pi/15;
        const t=p.getX(i)>0?(j===7?.44:.32):-.06;
        p.setXYZ(i,(2+t)*Math.cos(a),2.11+(.88+t)*Math.sin(a),z+p.getZ(i));
      }
      block.computeVertexNormals();
      l.mesh(j%2?'chalk':'concreteWall',block,{worldUV:1.1});
    }
  }
  for(const s of sides) {
    l.box('plaster',6.32*s,1.89,-7.475,8.64,3.78,3.89);
    for(const z of [front+.15,back+.023]) {
      edge('chalk',2.106*s,1.06,z,.35,2.12,.394);
      for(const h of [.196,2.08])edge('concreteWall',2.106*s,h,z,.491,.222,.495);
    }
    edge('concreteWall',6.404*s,.214,back,8.16,.428,.179);
    edge('concreteWall',6.404*s,.18,front,8.16,.36,.153);
    // Climbing vines spill over the edge of the gallery apron.
    for(let i=0;i<4;i++) {
      const x=s*(2.82+i*1.26);
      leaf(x,3.84+.1*Math.sin(4*x),back+.09,1.81,1.05+.46*Math.cos(x*5),i%2,.29*x);
    }
    edge('metalDark',s*2.106,2.01,back+.37,.068,.075,.428);
    lantern(s*2.106,1.765,back+.52);
  }
  // Visitors need the name before choosing a passage. A single plate
  // on the arch leaves the two side walls clear for people rolling casks.
  edge('woodDark',0,3.518,back+.226,1.455,.375,.084);
  sign(5,0,3.518,back+.271,0,1.39,.312);
  for(const s of sides)edge('metalDark',s*.619,3.53,back+.098,.057,.295,.221);
}

function vinePassage(l,s,{edge,arch,window,lantern,leaf}) {
  const x=10.75*s, front=s<0?4.77:3.54, back=9.68;
  const mid=(front+back)*.5, depth=back-front;
  vault(l,x,front,back,1.95,2.67,1.95,5.45,'concreteDirty');
  for(const t of sides) {
    l.box('plasterWhite',x+3*t,2.725,mid,2.1,5.45,depth);
    edge('concreteWall',x+3*t,.204,mid,2.19,.408,depth+.075);
    edge('chalk',x+1.95*t,2.68,mid,.224,.195,depth-.36);
    for(const z of [front+.56,back-.56]) {
      edge('chalk',x+3.909*t,2.735,z,.446,5.26,.57);
      edge('concreteWall',x+3.909*t,.33,z,.544,.326,.686);
    }
    const z=mid+t*(depth/2-.036);
    arch(x,z,0,true,t);
    // Only the longer eastern wall clears the return by the garden.
    if(t===1 && s===1) window(x+4.051,3.665,6.108,pi/2);
    edge('metalDark',x+t*1.81,2.535,mid,.366,.072,.08);
    lantern(x+t*1.69,2.31,mid);
    for(let i=0;i<4;i++) {
      const offset=1.12+.41*Math.sin(3*i+4*x);
      leaf(x+(i<2?-1:1)*(2.54+1.05*(i%2)),5.41-offset*.15,z+.122*t,1.73,offset,i%2,.3*t);
    }
  }
  edge('chalk',x,5.427,mid,8.42,.21,depth+.43);
  edge('woodDark',x,5.566,mid,8.67,.124,depth+.66);
  hipRoof(l,x,5.618,mid,8.87,depth+.925,1.36);
  l.blob(x,mid,5.6,depth+1.38);
}

// Splayed bays shape the inner court. Each one cuts the corner of the
// neighbouring wings, so the shutters face the middle of the octagon.
function courtBay(l,s,t,{window,edge,leaf}) {
  const cut=t<0?2.956:s<0?3.22:2.21;
  const faceX=s*(6.71-cut/2), faceZ=(t<0?-5.53:8.5)-t*cut/2;
  const yaw=Math.atan2(-s,-t), h=t<0?4.329:4.715;
  const w=cut*Math.SQRT2+.058, depth=cut/Math.SQRT2;
  const x=faceX+s*cut/4, z=faceZ+t*cut/4;
  l.box('plasterWhite',x,h/2,z,w,h,depth,{rot:yaw});
  edge('chalk',x,h,z,w+.19,.218,depth+.27,yaw);
  edge('concreteWall',x,.192,z,w+.046,.384,depth+.123,yaw);
  window(faceX,2.125,faceZ,yaw);
  leaf(faceX,h+.114,faceZ,2.55,1.52,1,yaw);
}

// At opposite corners the perimeter walk rounds two angled shoulders.
// Each leaves the gate to the court on the other side of the turn.
function shoulder(l,detail,s,{edge,leaf}) {
  const x=s*18.664,z=s*8.005;
  const yaw=Math.atan2(s,s), w=3.936,d=1.023;
  l.box('plaster',x,2.048,z,w,4.096,d,{rot:yaw});
  edge('chalk',x,4.096,z,w+.17,.171,d+.162,yaw);
  edge('concreteWall',x,.19,z,w+.08,.38,d+.117,yaw);
  wallVine(detail,leaf,x+.362*s,z+.362*s,yaw,w-.38,11*s);
  leaf(x,4.23,z,3.26,1.513,0,yaw);
}

// Projecting wings frame the stair approaches and push foot traffic
// into alternating bends at the two ends of the wine court.
export function estate(l,d,parts) {
  const {edge,window,low,leaf,cypress}=parts;
  // A projecting pier breaks up the long view along the arbour.
  low(3.678,11.494,1.304,3.394,3.62,'brick',.325);
  edge('chalk',3.678,1.867,13.028,1.53,3.31,.459);
  edge('concreteWall',3.678,3.55,13.028,1.63,.27,.529);
  leaf(3.678,3.783,12.621,2.47,2.08,0,.44);
  pressGate(l,d,parts);
  cellarPortico(l,parts);
  for(const s of sides) {
    outerRooms(l,s,edge);
    vinePassage(l,s,parts);
    for(const t of sides) courtBay(l,s,t,parts);
    shoulder(l,d,s,parts);
    if(s<0) {
      // The end wall shelters the open side of the tasting canopy.
      low(-8.43,20.275,1.18,5.61,3.82,'brick',.397);
      for(let i=0;i<3;i++) leaf(-8.43,3.896,18.16+1.876*i,2.51,1.81,i%2,pi/2);
    }
    // The ends of the barrel store turn in behind the stone staircases.
    low(15.704*s,-20.98,3.46,4.296,3.376,'brick',.378);
    window(15.704*s,1.739,-18.823);
    for(const t of sides) leaf(s*15.704+1.164*t,3.466,-18.92,2.32,1.64,t>0?0:1);
    low(4.575*s,9.26,4.37,1.52,3.57,'brick',.366);
    for(const t of sides) cypress((4.575+1.01*t)*s,9.26,3.054+.183*t*s,3.65);
    const side=s<0?5.35:3.019;
    low((14.675+side/2)*s,9.024,side,2.18,4.14,'plaster',.362);
    if(s<0) {
      window(17.35*s,1.98,10.12);
      window(17.35*s,1.98,7.93,pi);
    }
    const z=s<0?-.81:-2.05;
    const depth=z+5.81;
    low(8.64*s,z-depth/2,3.83,depth,5.39,'plaster',.34);
    window(8.64*s,2.3,z);
    for(const t of sides) {
      const x=(8.64+t*1.714)*s;
      edge('chalk',x,2.83,z,.401,4.88,.28);
      for(const h of [.516,4.98])edge('concreteWall',x,h,z,.474,.194,.414);
      leaf(x,5.39,z+.08,2.12,1.42,t>0?0:1);
    }
    const reach=s<0?3.145:3.36;
    low((14.89+reach/2)*s,-8.22,reach,1.63,4.19,'concreteDirty',.383);
    if(s>0) window((15.24+reach/2)*s,2.14,-9.049,pi);
    low(19.53*s,3.715*s,1.22,6.28,3.93,'brick',.352);
    low(14.143*s,1.223*s,1.297,4.32,3.95,'plaster',.379);
    for(let i=0;i<4;i++) {
      const u=1.25+1.64*i;
      leaf(19.53*s,4.01,u*s,2.32,1.41,i%2,pi/2);
      leaf(14.143*s,4.01,(-.41+1.07*i)*s,1.9,1.35,i%2,pi/2);
    }
  }
}
