import * as THREE from 'three';
import { worldBox } from './Geo.js';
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

// Steel plate with five horizontal pressings. Between them the knockout
// depth is zero, so all four locking bars can clear the folded ribs.
const leafProfile = [[-opening/2,0]];
for (let i=0;i<5;i++) {
  const y=(i-2)*.44;
  for (const [dy,z] of [[-.203,0],[-.194,.002],[-.155,.029],[-.147,.031],
    [.147,.031],[.155,.029],[.194,.002],[.203,0]]) leafProfile.push([y+dy,z]);
}
leafProfile.push([opening/2,0]);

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
      beam(e*2.987,1.295,k*1.144,.066,2.354,.050);
      beam(e*2.933,.139,k*1.111,.176,.044,.119);
      beam(e*2.933,2.462,k*1.111,.176,.022,.119);
    }
    // Transverse thresholds and header at the two ends.
    beam(k*2.941,.086,0,.151,.148,2.116);
    beam(k*2.941,2.518,0,.150,.132,2.116);
  }
  const roof=level.box(skin,...at(0,2.56,0),6.06,.06,2.44,{...collider,nav:false});
  if (open) level.rainShelter(roof,Math.abs(c*s)>1e-6 ? new THREE.Vector4(c,-s,3.03,1.22) : null);
  level.box(skin,...at(0,2.57,0),5.703,.030,2.324,nc);
  for (const e of sides) beam(e*2.86,2.568,0,.020,.028,2.118);
  // Leave the fork pockets open in the render mesh, and the original
  // walkable collider at floor height. The boards have a steel edge.
  level.box('woodDark',...at(0,.08,0),5.96,.16,2.34,{rot,map:false,render:false});
  level.box('woodDark',...at(0,.146,0),5.76,.028,2.35,{...nc,uv:2});
  level.box(skin,...at(-3,1.295,0),.06,dryHeight,2.44,collider);
  panel(backPanel(seed).rotateY(-right).translate(-2.975,sill+opening/2,0));
  if (open) {
    const liner=backPanel(seed);
    const {index,attributes:{normal}}=liner;
    for (let i=0;i<index.count;i+=3) {
      const a=index.getX(i);
      index.setX(i,index.getX(i+2)); index.setX(i+2,a);
    }
    for (let i=0;i<normal.count;i++) normal.setXYZ(i,-normal.getX(i),0,-normal.getZ(i));
    panel(liner.rotateY(-right).translate(-2.973,sill+opening/2,0),'containerWhite');
  }
  else level.box(skin,...at(3,1.295,0),.06,2.39,2.24,collider);
  for (const k of sides) {
    if (open) level.box(skin,...at(3.608,sill+opening/2,k*1.155),1.17,opening,.05,collider);
    const transform=world.clone().multiply(leafFrame(k,open));
    const blank=pressFinish(imprint(opening,1.108,leafProfile),.44,stock%8,stock*.57%1);
    const leaf=blank.rotateZ(right).translate(0,opening/2,0);
    level.mesh(skin,leaf.applyMatrix4(transform));
    // Pressings terminate behind two boxed stiles and the EPDM weather lip.
    for (const e of sides) {
      const rail=smoothRail(.058,opening-.018,.038,stock++);
      level.mesh(skin,rail.translate(e*.543,opening/2,.013).applyMatrix4(transform));
    }
    if (open) level.mesh('containerWhite',worldBox(1.138,opening-.018,.009,2.44)
      .translate(0,opening/2,-.005).applyMatrix4(transform));
  }
  if (y<.1) level.blob(x,z,7.26,3.64,rot);
  level.minimapShapes.push({x,z,w:6.06,d:2.44,rot,fill:y>0?'rgba(170,120,100,0.0)':'rgba(190,150,120,0.55)'});
}

// Four rods, independent keeper straps and a pivoting handle on each cam.
// The front of the pressed steel is at 31 mm. Bearings touch that surface
// and wrap around the lock rod instead of sinking through its axis.
export function locks(layer, {world,open}) {
  const zinc = 0xb4b0a5, worn=0x837564, gasket=0x252625, keeper=0x73736d;
  for (const k of sides) {
    const frame=world.clone().multiply(leafFrame(k,open));
    const part=(g,col,kind='metal')=>layer.add(g.applyMatrix4(frame),col,kind);
    const box=(x,y,z,w,h,d,col,kind)=>part(new THREE.BoxGeometry(w,h,d).translate(x,y,z),col,kind);
    const tube=(x,y,z,h,r,col,n=8)=>part(new THREE.CylinderGeometry(r,r,h,n).translate(x,y,z),col);
    for (const i of sides) {
      box(.575*i,opening/2,.010,.015,opening,.035,gasket,'paint');
      box(0,opening/2+i*(opening/2-.006),.019,1.145,.012,.025,gasket,'paint');
      const u=.321*i, y=.767-.079*i;
      tube(u,opening/2,.052,open?2.254:2.348,.016,zinc);
      for (const h of [.258,1.143,2.026]) {
        // Formed strip and the two narrow feet welded to the pressing.
        box(u,h,.044,.091,.057,.028,keeper);
        tube(u,h,.052,.06,.0215,zinc);
      }
      for (const e of sides) {
        box(u,opening/2+e*(open?1.106:1.177),.047,.090,.058,.058,worn);
      }
      // Bent straps turn in opposite directions toward the middle.
      tube(u,y,.052,.068,.025,worn);
      box(u-.177*i,y,.079,.378,.034,.011,zinc);
      box(u-.274*i,y,.08,.144,.042,.018,keeper);
      box(u-.205*i,y,.056,.031,.082,.067,worn);
    }
    for (const y of [.20,.89,1.42,2.09]) {
      const hinge= -.596*k;
      box(hinge+.082*k,y,.035,.158,.055,.016,keeper);
      tube(hinge,y,.042,.092,.021,worn);
    }
  }
}
