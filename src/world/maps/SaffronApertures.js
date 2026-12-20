import * as THREE from 'three';
import { doorBoard } from './SaffronMarket.js';
import { applyGlassSpecular } from '../Materials.js';
import { markGlass } from '../GlassBreak.js';

// One thin, front-facing sheet per exposed light. Each one shatters within
// the surrounding rails and stiles. Nothing is drawn over a shut leaf.
export function streetGlass() {
  const glass = new THREE.MeshStandardMaterial({
    name:'saffronGlazing', color:0x849d94, roughness:.121, envMapIntensity:.82,
    transparent:true, opacity:.089, depthWrite:false,
  });
  applyGlassSpecular(glass);
  return markGlass(glass,'plate');
}

const sides = [-1,1];

// Keep the unbroken collision and navigation hull. Only the visible faces of
// houses with glazing need to be retriangulated once we know the openings.
export function cutWall(level, wall) {
  const { material, geometry, options, x, y, z, rx, ry, rz, openings } = wall;
  const g = openings.length ? geometry.clone() : geometry;
  if (openings.length) {
    const { normal } = g.attributes;
    let index = Array.from(g.index.array);
    for (const yaw of new Set(openings.map(o=>o.yaw))) {
      const nx = Math.round(Math.sin(yaw)), nz = Math.round(Math.cos(yaw));
      const u = nx ? rz : rx, depth = nx ? rx : rz;
      const shape = new THREE.Shape();
      shape.moveTo(-u,-ry).lineTo(-u,ry).lineTo(u,ry).lineTo(u,-ry).closePath();
      for (const opening of openings) {
        if (opening.yaw!==yaw) continue;
        const { x:px, y:py, z:pz, w, h, round } = opening;
        const a = (px-x)*nz - (pz-z)*nx, b = py-y;
        const hole = new THREE.Path();
        if (round) hole.absarc(a,b,w/2,0,2*Math.PI,false);
        else hole.moveTo(a-w/2,b-h/2).lineTo(a+w/2,b-h/2)
          .lineTo(a+w/2,b+h/2).lineTo(a-w/2,b+h/2).closePath();
        shape.holes.push(hole);
      }
      const face = new THREE.ShapeGeometry(shape,20).rotateY(yaw).translate(x+nx*depth,y,z+nz*depth);
      level.mesh(material,face,{cast:options.cast,worldUV:options.uv??2});
      index = index.filter(i=>nx*normal.getX(i)+nz*normal.getZ(i)<.5);
    }
    g.setIndex(index);
    g.clearGroups();
  }
  level.mesh(material,g,options);
}

// Five inward-facing sides of a room, or four for a reveal. The gap between
// reveal and sash is closed on all four edges, even seen across a narrow lane.
function lining(w,h,depth,back) {
  const g = new THREE.BoxGeometry(w,h,depth);
  const {normal} = g.attributes;
  g.setIndex(Array.from(g.index.array).filter(i=>back?normal.getZ(i)<.5:!normal.getZ(i)).reverse());
  g.clearGroups();
  for (let i=0;i<normal.count;i++) normal.setXYZ(i,-normal.getX(i),-normal.getY(i),-normal.getZ(i));
  return g;
}

// The belfry has a return stair in its 4.4 m shaft. Five flights of eleven
// risers, with the landings carried between the outer and central walls.
export function towerStair(d,glass) {
  // Four individually replaceable lights sit inside the circular return.
  // The curved corners of the wrought surround remain solid after a hit.
  const ring=new THREE.Shape();
  ring.absarc(0,0,.535,0,2*Math.PI,false);
  const square=new THREE.Path();
  square.moveTo(-.341,-.341).lineTo(-.341,.341).lineTo(.341,.341).lineTo(.341,-.341).closePath();
  ring.holes.push(square);
  d.add(new THREE.ShapeGeometry(ring,20).translate(0,4.87,-7.506),0x3c4038,'metal');
  const bar=(u,t,w,h)=>d.box(u,4.87+t,-7.512,w,h,.041,0x4b4236,'metal');
  for (const s of sides) {
    bar(s*.35,0,.023,.726);
    bar(0,s*.35,.678,.023);
    for (const [t,h] of [[-.1245,.437],[.2315,.223]]) {
      const pane=new THREE.PlaneGeometry(.329,h).translate(s*.177,4.87+t,-7.522);
      d.level.mesh(glass,pane,{cast:false});
    }
  }
  // The centre bar runs continuously. Butt the two transom ends into
  // it so a glancing highlight belongs to just one piece of iron.
  const clear=.35-.023/2;
  bar(0,0,.028,2*clear);
  for(const s of sides) bar(s*(clear+.014)/2,.107,clear-.014,.029);
  const centre=-8.886, rise=.182, going=.265;
  d.add(lining(4.4,10.3,2.74,true).translate(0,5.225,centre),0x776554,'stone');
  const stone=(x,y,z,w,h,depth,color)=>d.box(x,y,z,w,h,depth,color,'stone');
  stone(0,5.1,centre,2.65,10.2,.158,0x786754);
  for (let k=0;k<5;k++) {
    // Enter under the second run. The first starts behind the spine.
    const sign=k%2 ? -1 : 1;
    const start=.076+11*k*rise, z=centre-sign*.724;
    for (let j=0;j<10;j++) {
      stone(sign*(j-4.5)*going,start+(j+.5)*rise,z,going,rise,1.302,0x967e62);
    }
    d.box(0,start+5*rise-.122,z,10*Math.hypot(going,rise)+.086,.154,1.302,
      0x827158,'stone',0,0,0,sign*Math.atan2(rise,going));
    stone(sign*1.754,start+11*rise-.094,centre,.903,.188,2.748,0x897358);
  }
}

function interior(d, glass, opening, shop, variant, open) {
  const { x, y, z, yaw, w, h } = opening;
  const nx=Math.sin(yaw), nz=Math.cos(yaw);
  const p=(u,t,v)=>[x+u*nz+v*nx,y+t,z-u*nx+v*nz];
  const place=(g,u,t,v)=>g.rotateY(yaw).translate(...p(u,t,v));
  const block=(u,t,v,a,b,c,tint,kind='wood')=>d.box(...p(u,t,v),a,b,c,tint,kind,0,yaw);
  function pane(u,bottom,top,width,v) {
    const g=new THREE.PlaneGeometry(width,top-bottom);
    d.level.mesh(glass,place(g,u,(top+bottom)/2,v),{cast:false});
  }
  for (const s of sides) {
    // The rebate covers each pane by 1–4 mm. Leave at least 24 mm
    // between lights so adjacent breaks retain their solid muntin.
    if (shop) {
      pane(s*.36,-.58,.241,.49,-.008);
      pane(s*.36,.267,.573,.49,-.008);
    } else if (open===2 || open===s) {
      const u=s*(w/4-.011), width=w/2-.078;
      pane(u,-h/2+.058,-h/6-.012,width,-.161);
      pane(u,-h/6+.012,h/6-.012,width,-.161);
      pane(u,h/6+.012,h/2-.058,width,-.161);
    } else {
      // A closed inner shutter shades the other half of the reveal.
      d.add(place(new THREE.PlaneGeometry(w/2,h),s*w/4,0,-.175),0x49382c,'wood');
    }
  }
  const lip=shop ? .058 : .006, reach=.273;
  d.add(place(lining(w,h,reach+lip,false),0,0,(lip-reach)/2),shop?0x614333:0xbc9c75,shop?'wood':'stone');
  const depth=shop?2.86:1.93;
  const sill=h>1.8 ? .088 : .8;
  const walk=z===-24.5 && y<6;
  const bottom=shop ? .06-y : walk ? 2.92-y : -h/2-sill;
  const top=bottom+(shop ? 2.78 : walk ? 2.96 : 2.7);
  d.add(place(lining(2.32,top-bottom,depth-reach,true),0,(top+bottom)/2,-(depth+reach)/2),
    shop?0x957458:0x796656,'stone');
  if (shop) {
    // The front of the counter is set back from both inward swinging leaves.
    // Closed stores keep their tins or wrapped goods on the rear shelving.
    const side=z===-6.5 ? Math.sign(x) : z>20 || x<0 ? 1 : -1, rack=.16-depth;
    const fabric=z>20, pottery=Math.abs(z)<1;
    // Leave a metre beside the counter and 0.90 m of clear working aisle.
    // The staff door opens into storage or the stair beside the shop.
    block(-side*1.151,1.115-y,-1.603,.027,2.11,.858,0x423227,'paint');
    block(-side*1.128,1.105-y,-1.603,.022,2.069,.789,0x71523a,'paint');
    block(-side*1.104,1.084-y,-1.298,.037,.027,.118,0x352d24,'metal');
    block(side*.477,1.012-y,-1.38,1.233,.054,.522,0x835338);
    block(side*.477,.496-y,-1.38,1.181,.992,.459,0x5e3927);
    for (const s of sides) {
      block(s*.881,1.238-y,rack,.044,2.356,.306,0x604330);
      block(s*.427,.509-y,rack,.85,.898,.301,0x724932);
      block(s*.062,.814-y,rack+.163,.068,.022,.025,0x927951,'metal');
    }
    for (const [k,high] of [.98,1.38,1.81,2.15].entries()) {
      block(0,high-y,rack,1.72,.035,.314,0x845638);
      if (k===3) continue;
      for (let j=0;j<4;j++) {
        const u=side*(-.643+.31*j+.145*((k+variant)%3)), a=.163+.048*((variant+j)%3);
        const height=.123+.066*((variant+k+j)%3);
        const tint=[0x966335,0x77663e,0xb59164,0x966146][(k+variant+j)%4];
        if (fabric) {
          for (let i=0;i<2+(j+k)%2;i++)
            block(u,high+.047+.058*i-y,rack+.012*Math.sin(i+variant),.248,.058,.227,
              [0x52645f,0x965542,0xbd996b,0x8c7c64][(k+i+j)%4],'leaf');
        } else if (pottery || k===1) {
          const foot=p(u,high+.018-y,rack), head=p(u,high+.018+height-y,rack);
          if (pottery) {
            d.rod(foot,head,.052,tint,'stone',9,.109);
            d.rod(head,p(u,high+.036+height-y,rack),.113,0xba8152,'stone',9);
          } else {
            d.rod(foot,head,.071,tint,'paint',9);
            d.rod(head,p(u,high+.032+height-y,rack),.073,0x8e7441,'metal',9);
            block(u,high+.03+height/2-y,rack+.068,.066,.053,.006,0xb69c79,'stone');
          }
        } else block(u,high+.018+height/2-y,rack,a,height,.189,tint,'stone');
      }
    }
  } else {
    // In the two narrow homes at the bend the stair reaches the back
    // of this upper room. The leaf swings into the room, off the landing.
    if (Math.abs(x)===14.995 && Math.abs(z)===.12) {
      const u=.035;
      const board=(a,b,v,w,h,tint)=>doorBoard(d,p(u+a,bottom+b,v),yaw,w,h,.032,tint);
      board(0,1.039,-1.922,.808,2.058,0x855e43);
      for (const s of sides) board(s*.4375,1.038,-1.914,.055,2.076,0x604937);
      board(0,2.105,-1.914,.93,.058,0x604937);
      block(u+.34,bottom+1.012,-1.884,.02,.021,.053,0x47382a,'metal');
      block(u+.292,bottom+1.012,-1.855,.118,.018,.016,0x584433,'metal');
    }
    // An internal rail carries one or two light linen panels. Leave the dark
    // depth of the room visible through the gap beside the meeting stile.
    // A slim track spans the room. Both ends seat 3 mm into sockets
    // fixed to the plaster returns at 1.16 m either side of centre.
    block(0,h/2+.087,-.41,2.27,.023,.024,0x514133,'metal');
    for (const sign of sides) {
      block(sign*1.147,h/2+.087,-.41,.03,.042,.044,0x514133,'metal');
      const width=sign>0 ? .38*w : (.28+.055*(variant%4))*w;
      const folds=y>4?9:14;
      const curtain=new THREE.PlaneGeometry(width,h+.119,folds,y>4?1:3);
      const pos=curtain.attributes.position;
      for (let i=0;i<pos.count;i++) {
        const u=pos.getX(i), t=pos.getY(i), v=Math.cos((i%(folds+1))*1.82+.24*t+variant);
        pos.setXYZ(i,u*(1-.076*t)+sign*.025*Math.cos(t*3),t+.004*v,.038*v*(.5-t/(h+.119)));
      }
      curtain.computeVertexNormals();
      d.add(place(curtain,sign*(w/2+.071-width/2),.023,-.41),variant%2?0xd7cbb4:0xb9b2a7,'leaf');
    }
  }
}

export function shopInterior(d, glass, cut, x, z, yaw, number) {
  const pane={x,y:1.526,z,yaw,w:1.228,h:1.194};
  cut(pane);
  interior(d,glass,pane,true,number);
}

// One joined strip per bank of blades. The lower edge overlaps the next
// blade by a few millimetres. Only nearby shutters model the turned lip.
function louvres(w,h,fine,turned) {
  const count=Math.round(h/.052), pitch=h/count, rows=fine?3:2;
  const g=new THREE.PlaneGeometry(w,h,1,rows*count-1);
  const {position:p}=g.attributes, colors=new Float32Array(p.count*3), index=[];
  for (let j=0;j<count;j++) {
    const start=j*rows*2, top=h/2-j*pitch;
    for (let k=0;k<rows;k++) for (let i=0;i<2;i++) {
      const a=start+k*2+i, down=k===0?0:k===1?pitch:pitch+.005;
      p.setY(a,top-down);
      p.setZ(a,turned ? (k===0 ? .014 : -.009) : k===0 ? -.01 : k===1 ? .015 : .013);
      const light=(k===0 ? .52 : k===1 ? 1.06 : .77)*(1+.045*Math.sin(13*j));
      colors.fill(light,3*a,3*a+3);
      if (k && i===0) index.push(a-2,a,a-1,a,a+1,a-1);
    }
  }
  g.setIndex(index);
  g.setAttribute('color',new THREE.BufferAttribute(colors,3));
  g.computeVertexNormals();
  return g;
}

// The long, narrow store lofts admit air through fixed timber grilles.
export function storeVent(d,x,y,z,yaw) {
  const face=(g,tint)=>d.add(g.rotateY(yaw).translate(x,y,z),tint,'wood');
  face(new THREE.BoxGeometry(.889,.444,.033).translate(0,0,.004),0x382c22);
  face(louvres(.834,.394,false,false).translate(0,0,.033),0x795438);
  for (const s of sides) {
    face(new THREE.BoxGeometry(.048,.496,.051).translate(s*.439,0,.022),0x795438);
    face(new THREE.BoxGeometry(.83,.053,.051).translate(0,s*.221,.022),0x795438);
  }
}

// Beyond the walkable storeys, two closed leaves have the same profile at
// distance. A mipmapped strip keeps their 52 mm blades from shimmering.
const paints=[0x58806d,0x764538,0x3f605b,0x795439];
export function upperShutters() {
  const w=64, h=256, width=w*paints.length, height=h*2;
  const texels=new Uint8Array(width*height*4);
  for (let i=0;i<paints.length;i++) for (let size=0;size<2;size++) {
    const tint=new THREE.Color(paints[i]), sample=new THREE.Color();
    const bars=size ? 36 : 24, span=size ? .54 : .4, tall=size ? 1.941 : 1.353;
    for (let j=0;j<h;j++) for (let k=0;k<w;k++) {
      const a=(k+.5-3)/(w-6), b=(j+.5-3)/(h-6);
      const side=Math.min(a,1-a)*span, edge=Math.min(b,1-b)*tall;
      const frame=side<.045 || edge<.065 || Math.abs(b-.5)*tall<.035;
      const u=(b*tall-.065)/(tall-.13)*bars;
      const fade=.86+.11*b+.028*Math.sin(k*21.24+j*.07);
      const wood=frame ? (side<.01 || edge<.009 ? .64 : .96) :
        (.44+.68*(1-(u-Math.floor(u))))*Math.min(1,.48+(side-.045)*20);
      const rgb=sample.copy(tint).multiplyScalar(wood*fade).convertLinearToSRGB();
      const at=((size*h+j)*width+i*w+k)*4;
      texels[at]=rgb.r*255; texels[at+1]=rgb.g*255; texels[at+2]=rgb.b*255; texels[at+3]=255;
    }
  }
  const map=new THREE.DataTexture(texels,width,height);
  map.colorSpace=THREE.SRGBColorSpace;
  map.generateMipmaps=true;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.anisotropy=4;
  map.needsUpdate=true;
  return new THREE.MeshStandardMaterial({name:'saffronShutters',map,roughness:.78});
}

function distantLeaf(level,material,p,yaw,w,h,paint,balcony) {
  const g=new THREE.BoxGeometry(w-.005,h,.044);
  const {uv,normal}=g.attributes;
  for (let i=0;i<uv.count;i++) {
    const front=normal.getZ(i)>.5;
    const u=front?uv.getX(i):.04, v=front?uv.getY(i):.24;
    uv.setXY(i,(paint+(3+58*u)/64)/paints.length,((balcony?1:0)+(3+250*v)/256)/2);
  }
  level.mesh(material,g.rotateY(yaw).translate(...p),{cast:false});
}

// The fruit stalls trade under canvas. Leave one side clear for the
// shopkeeper. In the flats one shutter often remains closed for shade.
export function shutterPair(d,glass,distant,cut,x,y,z,yaw,scale,balcony,n,canFold,wall) {
  const nx=Math.sin(yaw), nz=Math.cos(yaw);
  const drop=balcony ? .113 : 0, mid=y-drop*scale/2;
  const w=1.08*scale, h=(1.828+drop)*scale;
  const p=(u,t,a)=>[x+u*nz+a*nx,mid+t,z-u*nx+a*nz];
  const face=(g,u,t,a,tint)=>d.add(g.rotateY(yaw).translate(...p(u,t,a)),tint,'wood');
  const box=(u,t,a,b,c,e,tint,kind='wood')=>{
    const g=d.box(...p(u,t,a),b,c,e,tint,kind,0,yaw);
    // The blind side sits against masonry or inside the closed room.
    g.setIndex(new THREE.BufferAttribute(g.index.array.subarray(0,-6),1));
    return g;
  };
  const low=y<3.5, fruit=low && z===-6.5, boarded=low && Math.abs(x)>30 && Math.abs(z)<9;
  const aboveMarket=Math.abs(x)<13 && (z===8||z===-8.08);
  const cistern=z===-24.5;
  const block=Math.floor((x+48)/9)+3*Math.floor((z+43)/10);
  // A household repaints its whole frontage in the same finish.
  const finish=({ochre:2,rose:0,plaster:1,plasterGreen:3,plasterWhite:1})[wall] ?? 2;
  const paint=paints[finish];
  const near=low || (y<5.4 && z<-15);
  const variant=Math.abs(n+block);
  const chosen=low ? fruit && ((x<0)===(n===0)) :
    (balcony && variant%3!==1) || (aboveMarket&&n%4===3) || (cistern&&n===0) ||
    (Math.abs(x)<25 && Math.abs(z)>19 && n%5===4) ||
    (y>5 && Math.abs(x)>13.5 && Math.abs(x)<27 && n%4===0 && Math.abs(z)<9);
  const open=canFold && chosen ? (fruit || variant%3===0 ? 2 : variant%2 ? 1 : -1) : 0;
  if (open) {
    const pane={x,y:mid,z,yaw,w,h};
    cut(pane);
    interior(d,glass,pane,false,variant,open);
    const timber=variant%2?0xb59b76:0x6e5238;
    // Two independently hung sashes, meeting stile and slender glazing bars.
    for (const s of sides) {
      box(s*(w/2-.028),0,-.157,.059,h,.069,timber);
      box(0,s*(h/2-.032),-.157,w-.112,.068,.069,timber);
    }
    box(0,0,-.149,.068,h-.121,.066,timber);
    for (const s of sides) box(0,s*h/6,-.148,w-.102,.027,.043,timber);
  } else {
    face(new THREE.PlaneGeometry(w+.018,h+.014),0,0,.032,0x231c19);
  }

  function leaves(u,width,folded) {
    const at=folded ? .078 : .051;
    if (open) face(new THREE.PlaneGeometry(width-.015,h-.012),u,0,at-.011,0x31251d);
    if (boarded) {
      for (let j=0;j<8;j++) {
        const dw=(width-.082)/8;
        box(u+(j-3.5)*dw,0,at,dw-.003,h-.098,.033,
          new THREE.Color(paint).multiplyScalar(.88+.084*Math.sin(j*5+x)));
      }
    } else face(louvres(width-.078,h-.09,true,folded),u,0,at,paint);
    for (const s of sides) {
      box(u+s*(width/2-.021),0,at,.05,h,.046,paint);
      box(u,s*(h/2-.027),at,width-.092,.057,.046,paint);
    }
    box(u,0,at,width-.092,.071,.046,paint);
    if (!open) box(0,0,at+.003,.066,h-.006,.051,paint);
    if (folded) box(u+(u<0?-1:1)*(width/2-.055),-.31,at+.03,.061,.026,.031,0x42362b,'metal');
  }
  if (!near) {
    for (const s of sides) {
      const back=open===2 || open===s;
      const hinge=p(s*(back ? .75 : .25)*w,0,back ? .078 : .051);
      distantLeaf(d.level,distant,hinge,yaw,w/2,h,finish,balcony);
    }
  } else if (open) {
    for (const s of sides) {
      const back=open===2 || open===s;
      leaves(s*(back ? .75 : .25)*w,w/2,back);
    }
  } else leaves(0,w,false);
  if (near) {
    // Paired pintles land on the outside jambs. The inner corners of the
    // folded leaves stay inside the iron returns of the balcony.
    for (const s of sides) for (const f of sides) {
      const u=s*w/2,t=f*(h/2-.141);
      d.rod(p(u,t-.036,.068),p(u,t+.036,.068),.009,0x42362b,'metal',6);
      box(u,t,.047,.041,.029,.057,0x42362b,'metal');
    }
    if (!open) box(0,0,.088,.088,.023,.019,0x91734c,'metal');
  }
  return open;
}
