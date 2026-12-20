import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Profiles in millimetres, base to shoulder. A slightly raised belt on the
// casting and rolled tin seams on the can survive a close view in the hand.
const cast = [[0,-33],[10,-32],[18,-29],[24,-24],[28.5,-18],[31.5,-11],[33,-4],
  [33,-1],[33.4,-.7],[33.4,.6],[33,1],[32.9,5],[31.3,12],[28.5,18],[24,24],
  [18,28.5],[12,30],[0,30]];
const tin = [[0,-53],[28,-53],[29,-55],[31,-55],[31.7,-54.5],[31.7,-52.9],[30.6,-52.1],
  [30.6,-50],[30.6,50],[30.6,52.1],[31.7,52.9],[31.7,54.5],[31,55],[29,55],
  [28.5,53.5],[14,53.5],[12,55],[0,55]];
function turn(profile,sides=32) {
  const g=new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r*.001,y*.001)),sides);
  // A lathe grid emits two faces per quad even at a pole. Omit the collapsed
  // triangle there and keep the UV split on the wrap seam.
  const triangles=[], index=g.index.array;
  for(let i=0;i<index.length;i+=3) {
    const a=index[i],b=index[i+1],c=index[i+2];
    if ([a,b,c].filter(v=>profile[v%profile.length][0]===0).length<2)
      triangles.push(a,b,c);
  }
  return g.setIndex(triangles).rotateY(Math.PI);
}

const shapes=new Map();
const coatings=new Map();
let paint;
function finish() {
  if (paint || typeof document==='undefined') return paint;
  const page=document.createElement('canvas');
  page.width=512;
  page.height=576;
  const ctx=page.getContext('2d');
  if (!ctx) return;
  // One sheet covers both surfaces. The top strip and final mip-safe centres
  // in the material sheet give the exposed hardware its own response.
  for (const [y,h,colour] of [[0,64,'white'],[64,256,'#555333'],[320,256,'#53605a']]) {
    ctx.fillStyle=colour;
    ctx.fillRect(0,y,512,h);
  }
  ctx.textAlign='center';
  for (const [label,size,y,ink] of [['SMOKE',32,418,'#acb6ae'],['WHITE',27,455,'#acb6ae'],
       ['LOT   04  2C',14,523,'#acb6ae'],['LOT   38  B',11,228,'#a99c62']]) {
    ctx.fillStyle=ink;
    ctx.font='bold '+size+'px sans-serif';
    ctx.fillText(label,256,y);
  }
  ctx.fillStyle='#acb6ae';
  ctx.fillRect(0,479,512,19);
  // A private sequence does not advance any of the simulation's rolls.
  let seed=7147;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  for(let i=0;i<22500;i++) {
    ctx.fillStyle=random()<.42?'#e4e4d91b':'#302f273c';
    ctx.fillRect(random()*512,64+random()*512,.55+random()*.64,.54+random()*.7);
  }
  for(const [y,colour] of [[193,'#92844e4a'],[327,'#dbd9bd60'],[569,'#dbd9bd80']]) {
    for(let i=0;i<550;i++) {
      ctx.fillStyle=random()<.77?colour:'#302f2754';
      ctx.fillRect(random()*512,y+(random()+random()-1)*4,random()*3,.25+random()*.68);
    }
  }
  const map=new THREE.CanvasTexture(page);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  const sheen=document.createElement('canvas');
  sheen.width=128;
  sheen.height=144;
  const s=sheen.getContext('2d');
  for (const [y,h,colour] of [[0,16,'#0062ab'],[16,64,'#007021'],[80,64,'#006c25']]) {
    s.fillStyle=colour;
    s.fillRect(0,y,128,h);
  }
  for (let i=0;i<2600;i++) {
    s.fillStyle=random()<.5?'#00b01c39':'#003b3028';
    s.fillRect(random()*128,16+random()*128,1+random()*3,1+random());
  }
  const finishMap=new THREE.CanvasTexture(sheen);
  paint={map,roughnessMap:finishMap,metalnessMap:finishMap};
  return paint;
}

// Bevels catch the narrow reflection along the pressed plate. Follow its
// bends in a single outline so the silhouette has no light leaks.
function press(points,depth,height) {
  const shape=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)));
  const raw=new THREE.ExtrudeGeometry(shape,{depth:depth-.48,bevelThickness:.24,
    bevelSize:.24,bevelSegments:1});
  const g=raw.translate(0,0,.24-depth/2).scale(.001,.001,.001).translate(0,height,0);
  return g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
}

function tooling(smoke,held) {
  const parts=[], maps=finish();
  const add = (g,hex,body=false)=>{
    const {position:p,uv}=g.attributes;
    const colour=new THREE.Color(hex), values=[];
    for (let i=0;i<p.count;i++) {
      const y=p.getY(i);
      if (body) uv.setY(i,((smoke?128:384)+y*256/(smoke?.112:.069))/576);
      else uv.setXY(i,.5,544/576);
      const edge=body && (smoke?Math.abs(y)>.052:Math.abs(y)<.0009);
      const tint=edge ? 1.19 : .98+.02*Math.sin(p.getX(i)*882+y*441+p.getZ(i)*726);
      values.push(tint*colour.r,tint*colour.g,tint*colour.b);
    }
    g.setAttribute('color',new THREE.Float32BufferAttribute(values,3));
    parts.push(g);
  };
  add(turn(smoke?tin:cast),maps?0xffffff:smoke?0x53605a:0x555333,true);
  const y=smoke?.055:.030;
  add(turn([[11,0],[11,2.1],[8,2.5],[8,6],[0,6]],16).translate(0,y-.001,0),0x656557);
  add(press([[-11.26,4.74],[11.26,4.74],[11.26,17],[10,18.26],[-11.26,18.26]],14,y),0x858577);
  add(new THREE.BoxGeometry(.011,.008,.016).translate(-.009,y+.012,0),0x58594f);
  add(new THREE.CylinderGeometry(.0026,.0026,.017,12).rotateX(Math.PI/2)
    .translate(-.009,y+.012,0),0xb5ad96);
  if (held) {
    add(press([[-14,18.76],[14.5,18.76],[32,-5],[34,-16],[35,-50],[36.4,-50],
      [35.4,-16],[33.4,-4.5],[15.6,20.18],[-14,20.18]],16,y),0x929489);
  }
  const geometry=mergeGeometries(parts);
  // Both released shapes see identical scene lighting. The hand view
  // has separate program variants for a sunlit and a shaded glove.
  if (!coatings.has(held)) coatings.set(held,new THREE.MeshStandardMaterial({
    vertexColors:true,...maps,roughness:maps?1:.48,metalness:maps?1:.13,
  }));
  return {geometry,material:coatings.get(held)};
}

// The hand and released prop share a scale. Only the visible lever changes.
// All rounds reuse these three small batches, one draw per visible prop.
export function thrownModel(smoke=false,held=false) {
  const key = smoke?'tin':held?'held':'cast';
  if (!shapes.has(key)) shapes.set(key,tooling(smoke,held));
  const {geometry,material}=shapes.get(key);
  const body=new THREE.Mesh(geometry,material);
  body.castShadow=body.receiveShadow=!held;
  body.frustumCulled=!held;
  return body;
}

// Keep first-use canvas work, texture uploads and shader compilation
// outside the input path. Compile detached, with the actual scene lights.
export function warmThrown(renderer,camera,scene,held) {
  const model=thrownModel(false,held);
  if (!held) {
    thrownModel(true);
    const m=model.material;
    if (m.map) {
      renderer.initTexture(m.map);
      renderer.initTexture(m.roughnessMap);
    }
  }
  renderer.compile(model,camera,scene);
}

const local = new THREE.Vector3(), up = new THREE.Vector3(), tangent = new THREE.Vector3();
const q = new THREE.Quaternion(), turnBy = new THREE.Quaternion();

// Distance from the model origin to its support plane along the contact
// normal. This also works on tilted steps and for a can lying on its rim.
function support(body,smoke,n) {
  local.copy(n).applyQuaternion(q.copy(body.quaternion).invert());
  const radial = Math.hypot(local.x,local.z);
  let mm = -local.y*((smoke?55:30)+11.5)+7*Math.abs(local.y)
    +11.5*Math.abs(local.x)+7*Math.abs(local.z);
  for (const [r,y] of smoke?tin:cast) mm=Math.max(mm,r*radial-y*local.y);
  return mm*.001;
}

// Keep the original trajectory at the root. The visible shell can settle
// independently of the small clearance used for gameplay and window tests.
export class FlightProp extends THREE.Group {
  constructor(smoke,velocity) {
    super();
    this.smoke=smoke;
    this.body=thrownModel(smoke);
    this.add(this.body);
    this.axis=new THREE.Vector3(velocity.z,.19,-velocity.x);
    if (this.axis.lengthSq()<.05) this.axis.set(1,.19,.21);
    this.axis.normalize();
    this.body.rotateOnWorldAxis(this.axis,.29);
    this.spin=9.4;
    this.surface=new THREE.Plane();
    this.contactAge=Infinity;
    this.settled=false;
  }

  tumble(dt,velocity,hit) {
    const body=this.body;
    if (hit) {
      this.surface.setFromNormalAndCoplanarPoint(hit.normal,hit.point);
      this.contactAge=0;
    } else this.contactAge+=dt;
    const n=this.surface.normal;
    const d=this.surface.distanceToPoint(this.position);
    const resting=this.contactAge<.12 && n.y>.62 && Math.abs(d-.06)<.02 &&
      Math.abs(velocity.dot(n))<.83;
    this.settled=resting && velocity.lengthSq()<.24**2;
    if (resting) {
      // Approach rolling speed on the floor, then lose spin as the throw
      // stops. Lay a tilted can on its side. A square landing can stay upright.
      this.spin*=Math.exp(-16*dt);
      tangent.crossVectors(n,velocity);
      const speed=tangent.length();
      if (speed>.002)
        body.rotateOnWorldAxis(tangent.normalize(),Math.min(13,speed/.033)*dt);
      up.set(0,1,0).applyQuaternion(body.quaternion);
      const dot=up.dot(n);
      if (this.smoke || dot<-.48) {
        if (this.smoke && dot>.96) tangent.copy(n);
        else {
          tangent.copy(up).addScaledVector(n,-dot);
          if (tangent.lengthSq()<1e-8) tangent.copy(this.axis).projectOnPlane(n);
          tangent.normalize();
        }
        q.setFromUnitVectors(up,tangent);
        body.quaternion.premultiply(turnBy.slerpQuaternions(identity,q,1-Math.exp(-19*dt)));
      }
    }
    if (this.spin>1e-4) body.rotateOnWorldAxis(this.axis,this.spin*dt);
    const reach=support(body,this.smoke,n);
    if (resting || (hit && d<reach)) body.position.copy(n).multiplyScalar(reach-d);
    else {
      body.position.multiplyScalar(Math.exp(-35*dt));
      // The centre can leave the wall before the trailing end of a spinning
      // can. Keep that end clear until it has passed the last contact.
      if (this.contactAge<.09) {
        const gap=d+body.position.dot(n)-reach;
        if (gap<0) body.position.addScaledVector(n,-gap);
      }
    }
  }
}
const identity = new THREE.Quaternion();
