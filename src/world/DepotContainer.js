import * as THREE from 'three';
import { drySide, imprint, pressFinish, smoothRail } from './ContainerSkin.js';

const sides = [-1,1], right = Math.PI/2;
const opening = 2.292, sill = .160;
export const dryHeight = 2.590;

// Coordinates on a door leaf run right, up, out when facing its paint.
// Use the same hinge datum to swing the leaf, cam gear, gasket and print.
export function leafFrame(side, open) {
  return open ? new THREE.Matrix4().makeRotationY(side > 0 ? 0 : Math.PI)
    .setPosition(3.608, sill, side*1.138) :
    new THREE.Matrix4().makeRotationY(right).setPosition(2.970, sill, side*.584);
}

// The 31 mm pressings sit behind the gear. Return to the end rails at
// zero and carry the same folds through to the back of an open leaf.
export const doorFace=.012;
const leafProfile = [[-opening/2,0]];
for (let i=0;i<5;i++) {
  const y=(i-2)*.44;
  const a=i===0 ? 0 : doorFace-.031, b=i===4 ? 0 : doorFace-.031;
  for (const [dy,z] of [[-.203,a],[-.194,a+.002],[-.155,doorFace-.002],[-.147,doorFace],
    [.147,doorFace],[.155,doorFace-.002],[.194,b+.002],[.203,b]]) leafProfile.push([y+dy,z]);
}
leafProfile.push([opening/2,0]);

function inside(g) {
  const {index,attributes:{normal}}=g;
  for (let i=0;i<index.count;i+=3) {
    const a=index.getX(i);
    index.setX(i,index.getX(i+2)); index.setX(i+2,a);
  }
  for (let i=0;i<normal.count;i++) normal.setXYZ(i,-normal.getX(i),-normal.getY(i),-normal.getZ(i));
  return g;
}

function backPanel(seed) {
  const profile = [[-1.12,0]];
  for (let i=0;i<8;i++) {
    const x=(i-3.5)*.28;
    for (const [dx,z] of [[-.103,0],[-.038,.042],[.038,.042],[.103,0]]) profile.push([x+dx,z]);
  }
  profile.push([1.12,0]);
  return pressFinish(imprint(2.24,opening,profile),.28,(seed%8)+.5,seed*.379%1);
}

// Keep a handful of broad collision surfaces. The relief, lugs, pipes and
// paint sit in the static render batches, with no extra physics objects.
export function depotContainer(level, x, z, rot, color, y, open) {
  const world = new THREE.Matrix4().makeRotationY(rot).setPosition(x,y,z);
  const c=Math.cos(rot), s=Math.sin(rot);
  const at=(u,v,w)=>[x+u*c+w*s,y+v,z-u*s+w*c];
  const skin=level.mats.get(color);
  const units=level.freightUnits ??= [];
  units.push({world,color,open,enamel:skin?.userData?.unify?.paint});
  const nc={rot,collide:false,nav:false,map:false,uv:2.44};
  const collider={rot,map:false,render:false,surface:'metal'};
  const seed=(Math.round(17*x+71*z+91*y)>>>0)%10007;
  let stock=seed;
  const beam=(u,v,w,l,h,d)=> {
    const m=new THREE.Matrix4().makeRotationY(rot).setPosition(...at(u,v,w));
    level.mesh(skin,smoothRail(l,h,d,stock++).applyMatrix4(m));
  };
  const panel=(g,material=skin)=>level.mesh(material,g.applyMatrix4(world));
  for (const k of sides) {
    const [cx,cy,cz]=at(0,dryHeight/2,k*1.19);
    level.box(skin,cx,cy,cz,5.86,2.39,.06,collider);
    const phase=Math.round(cx*7+cz*3+y)&7;
    const offset=(seed*.617 + k*.156)%1;
    panel(drySide(k,false,phase,.152,2.523,offset));
    if (open) panel(drySide(k,true,phase,.152,2.523,offset+.37),'containerWhite');
    // Top tube and bottom channel with two actual 330 × 104 mm fork
    // openings. The inner web in the shadow of each opening is recessed.
    // The furthest rib is 1.220 m from centre. Let the lips of both
    // channels catch its edge, including at shallow viewing angles.
    beam(0,2.552,k*1.188,5.71,.062,.068);
    beam(0,.021,k*1.174,5.71,.018,.084);
    beam(0,.144,k*1.176,5.71,.020,.092);
    beam(0,.082,k*1.174,1.72,.104,.084);
    for (const e of sides) {
      beam(e*2.0225,.082,k*1.174,1.665,.104,.084);
      level.box('metalDark',...at(e*1.025,.082,k*1.129),.330,.104,.008,nc);
      // Corner fittings are part of the cast steel batch. The ends of
      // the narrow stiles are closed by returns at the sill and head.
      beam(e*2.936,1.295,k*1.191,.172,2.354,.047);
      // An L-shaped jamb backs the door without crossing the hinge swing.
      if (e>0) {
        beam(2.912,1.295,k*1.144,.066,2.354,.050);
        beam(2.981,1.295,k*1.1635,.078,2.354,.011);
      } else beam(-2.987,1.295,k*1.144,.066,2.354,.050);
      // Both welded returns stand 1 mm above the tread. A flush face
      // here raced the threshold when looking back through an open box.
      beam(e*2.933,.139,k*1.111,.176,.044,.119);
      beam(e*2.933,2.462,k*1.111,.176,.022,.119);
    }
    // Leave room for the turning cams on the locking end. The inboard
    // edge remains under the floorboards and the cap at the roof.
    beam(k<0 ? -2.941 : 2.9225,.086,0,k<0 ? .151 : .114,.148,2.116);
    beam(k<0 ? -2.941 : 2.923,2.518,0,k<0 ? .150 : .114,.132,2.116);
  }
  const roof=level.box(skin,...at(0,2.56,0),6.06,.06,2.44,{...collider,nav:false});
  if (open) level.rainShelter(roof,Math.abs(c*s)>1e-6 ? new THREE.Vector4(c,-s,3.03,1.22) : null);
  level.box(skin,...at(0,2.57,0),5.703,.030,2.324,nc);
  for (const e of sides) beam(e*2.86,2.568,0,.020,.028,2.118);
  // Leave the fork pockets open in the render mesh, and the original
  // walkable collider at floor height. The boards have a steel edge.
  level.box('woodDark',...at(0,.08,0),5.96,.16,2.34,{rot,map:false,render:false});
  // Recess the boards 1 mm under the loading lip. The physical
  // walking surface keeps its established height for step detection.
  level.box('woodDark',...at(0,.145,0),5.76,.028,2.35,{...nc,uv:2});
  level.box(skin,...at(-3,1.295,0),.06,dryHeight,2.44,collider);
  panel(backPanel(seed).rotateY(-right).translate(-2.975,sill+opening/2,0));
  if (open) panel(inside(backPanel(seed)).rotateY(-right).translate(-2.973,sill+opening/2,0),'containerWhite');
  else level.box(skin,...at(3,1.295,0),.06,2.39,2.24,collider);
  for (const k of sides) {
    if (open) level.box(skin,...at(3.608,sill+opening/2,k*1.155),1.17,opening,.05,collider);
    const transform=world.clone().multiply(leafFrame(k,open));
    const blank=pressFinish(imprint(opening,1.108,leafProfile),.44,stock%8,stock*.57%1);
    const leaf=blank.rotateZ(right).translate(0,opening/2,0);
    if (open) level.mesh('containerWhite',inside(leaf.clone()).translate(0,0,-.002).applyMatrix4(transform));
    level.mesh(skin,leaf.applyMatrix4(transform));
    // Pressings terminate behind two boxed stiles and the EPDM weather lip.
    for (const e of sides) {
      const rail=smoothRail(.058,opening-.018,.055,stock++);
      level.mesh(skin,rail.translate(e*.543,opening/2,.0045).applyMatrix4(transform));
    }
  }
  if (y<.1) level.blob(x,z,7.26,3.64,rot);
  level.minimapShapes.push({x,z,w:6.06,d:2.44,rot,fill:y>0?'rgba(170,120,100,0.0)':'rgba(190,150,120,0.55)'});
}

// Dimensions in mm on the leaf. The cam travels with the bar. Its
// keeper and the two ends of each hinge stay welded to the end frame.
export function locks(layer, {world,open,enamel=0x797d76}) {
  const hingePaint=new THREE.Color(enamel).multiplyScalar(.78);
  const zinc=0xb5b5ab, nickel=0x939993, forged=0x777568;
  function mesh(xyz,index) {
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }
  // A section extruded normal to the page. All outlines run CCW.
  // Omit the buried wall when it sits against the panel or post.
  function cast(points,depth,buried=false) {
    const xyz=[],index=[],n=points.length;
    const tris=THREE.ShapeUtils.triangulateShape(points.map(([x,y])=>new THREE.Vector2(x,y)),[]);
    for (const s of sides) {
      for (const p of points) xyz.push(...p,s*depth/2);
      for (const [a,b,c] of tris) {
        if (s<0) index.push(a,c,b);
        else index.push(a+n,b+n,c+n);
      }
    }
    for (let j=buried?1:0;j<n;j++) {
      const p=points[j],q=points[(j+1)%n],v=xyz.length/3;
      xyz.push(...p,-depth/2,...q,-depth/2,...q,depth/2,...p,depth/2);
      index.push(v,v+1,v+2,v,v+2,v+3);
    }
    return mesh(xyz,index);
  }
  const saddle=cast([[-48,11.5],[48,11.5],[48,16],[22,16],[21.5,35],[15.2,50.2],
    [0,56.5],[-15.2,50.2],[-21.5,35],[-22,16],[-48,16]],1,true).rotateX(right);
  const cam=cast([[-17,-22],[48,-17],[48,-12],[17,-10],[17,10],[48,12],[48,17],[-17,22]],33);
  const finger=cast([[-10,8.5],[10,8.5],[8,45],[-8,45]],18,true).rotateX(right);
  const ear=cast([[-20,49],[20,49],[11,59.5],[-11,59.5]],20,true).rotateX(right);
  // Broad peened heads. Eight points on the bearing seat taper to
  // four across the shallow crown. Each pair of rim facets shares an
  // upper bevel face. The open edge beds into the strap by 0.32–0.36 mm.
  const head=(()=>{
    const xyz=[],normals=[],tint=[],index=[];
    // Seat radius is one unit. Vary the vertex normals across the
    // return and darken only its contact with the backing plate.
    for (const [n,r,z,s] of [[8,1,-.04,.98],[4,.68,.46,.12]]) {
      for (let i=0;i<n;i++) {
        const a=(i*2/n+.125)*Math.PI, x=Math.cos(a), y=Math.sin(a);
        xyz.push(r*x,r*y,z);
        const shade = n === 8 ? .59 : 1;
        tint.push(shade,shade,shade);
        normals.push(s*x,s*y,Math.sqrt(1-s*s));
      }
    }
    for (let i=0;i<4;i++) {
      const a=2*i, b=(a+2)%8, c=i+8, d=(i+1)%4+8;
      index.push(a,a+1,c, a+1,b,d, a+1,d,c);
    }
    index.push(8,9,10,8,10,11);
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
    g.setIndex(index);
    return g;
  })();
  for (const k of sides) {
    const frame=world.clone().multiply(leafFrame(k,open));
    const fixed=open ? world.clone().multiply(leafFrame(k,false)) : frame;
    const add=(g,col,m=frame,finish='metal')=>layer.add(g.scale(.001,.001,.001).applyMatrix4(m),col,finish);
    const gasket=(x,y,z,w,h,d)=>add(new THREE.BoxGeometry(w,h,d).translate(x,y,z),0x252625,frame,'paint');
    const rivet=(x,y,z,r,col=forged)=>add(head.clone().scale(r,r,r).translate(x,y,z),col);

    // Each station gives distance along the fitting, width and depth
    // of both faces. Shift the back of a tight bend along its tangent.
    function fold(x,y,angle,stations,col,back=true) {
      const xyz=[],index=[];
      function quad(a,b,c,d) {
        const i=xyz.length/3;
        xyz.push(...a,...b,...c,...d);
        index.push(i,i+1,i+2,i,i+2,i+3);
      }
      let prev;
      for (const [u,w,lo,hi,v=u] of stations) {
        const next=[[v,-w/2,lo],[v,w/2,lo],[u,w/2,hi],[u,-w/2,hi]];
        if (prev) {
          for (let j=back?0:1;j<4;j++) quad(prev[j],prev[(j+1)%4],next[(j+1)%4],next[j]);
        } else quad(...next.slice().reverse());
        prev=next;
      }
      quad(...prev);
      add(mesh(xyz,index).rotateZ(angle).translate(x,y,0),col);
    }

    for (const i of sides) {
      // The hinge-side lip returns over the edge of the box section.
      // At 12 mm the rubber and the steel shared their outside face.
      if (i===-k) gasket(566*i,1146,28,15,2292,15);
      else gasket(575*i,1146,10,15,2292,35);
      gasket(0,1146+i*1140,5,1145,12,18);
      // From the centre seam the two shafts are 159 and 609 mm away.
      // Both forks turn outwards with the handles on their leaf.
      const u=200*k+225*i, y=344, turn=k<0 ? 0 : Math.PI;
      add(new THREE.CylinderGeometry(16,16,2376,8,1,true).translate(u,1146,35),zinc);
      // The flanges bed 0.5 mm into the flats. Four fasteners hold
      // each long bearing, two hold the shorter middle guide.
      for (const h of [195,1105,2097]) {
        const w=h===1105?38:118;
        add(saddle.clone().scale(1,w,1).translate(u,h,0),nickel);
        for (const s of sides) for (const t of (w>40?[-44,44]:[0]))
          rivet(u+34*s,h+t,16,8.5);
      }

      for (const e of sides) {
        const h=1146+1200*e;
        // Fork around a cast finger on the sill or header.
        add(finger.clone().translate(u-36*k,h,0),forged,fixed);
        add(cam.clone().rotateZ(turn).translate(u,h,35),zinc);
      }

      // A pinned clevis carries a forged lever with a short offset.
      // A rotating catch closes over the lower cradle.
      fold(u,y,turn,[[-14,44,20,52],[24,44,20,53],[37,31,25,53]],forged);
      fold(u,y,turn,[
        [18,29,41,49],[59,29,41,49],[97,23,47,53.5],[345,26,47,53.5],[354,18,47,53.5],
      ],zinc);
      rivet(u-25*k,y,53,8,zinc);
      const catchX=u-190*k;
      fold(catchX,y,right,[
        [-58,33,11.5,16],[-37,33,11.5,16,-33],[-18,29,55,59.5],
      ],forged);
      fold(catchX,y,right,[
        [-16,23,55,59.5],[21,23,55,59.5,19],[37,33,11.5,16,33],[58,33,11.5,16],
      ],nickel);
      rivet(catchX,y+47,16,9);
      rivet(catchX,y-47,16,8.5,nickel);
    }

    // Reach over the fixed post first, then land on a pressed panel.
    // Only the outer half of the barrel clears the post. The back of
    // the strap is exposed when the leaf is open.
    const hinge=-596*k;
    for (const y of [152,815,1477,2140]) {
      for (const e of sides) add(ear.clone().translate(hinge,y+46*e,0),forged,fixed);
      add(new THREE.CylinderGeometry(16.5,16.5,74,4,1,true,-right,Math.PI)
        .translate(hinge,y,42),nickel,fixed);
      fold(hinge,y,k<0?Math.PI:0,[
        [10.5,68,52.5,59.5],[67,68,52.5,59.5],[101,64,11.5,20.5],[157,41,11.5,20.5],
      ],hingePaint,open);
    }
  }
}
