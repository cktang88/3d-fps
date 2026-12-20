import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';

const noise = new ImprovedNoise();
const { smoothstep, clamp } = THREE.MathUtils;
const tent = (d, radius) => Math.max(0, 1 - Math.abs(d) / radius);

// Broken ice at the two ends of the machinery deck. Work up from a
// surveyed toe. Above the passage each mass leans on a different axis.
// A sheared joint narrows towards the foot and cuts into the snow cap.
// Use a single closed skin for movement, impacts, light and navigation.
export function brokenIce(level, ice, x, z, w, h, d, yaw = 0) {
  const nx = Math.ceil(w*3.8), nz = Math.ceil(d*3.8), ny = Math.ceil(h*3.1);
  const g = new THREE.BoxGeometry(2, 2, 2, nx, ny, nz);
  const p = g.attributes.position;
  const skew = Math.sin(x*2.14 + z), rake = Math.cos(z*1.39 - x);
  const half = Math.min(w,d)*.5;
  for (let i=0; i<p.count; i++) {
    const u = p.getX(i), v = p.getZ(i), f = (p.getY(i)+1)*.5;
    const a = u*w*.5, b = v*d*.5;
    // Bedding sets the elevation. Then lean the entire profile
    // with height so the cut passes continuously through the crest.
    const shear = 1.03*skew-.66*rake;
    const along = (w>d ? a+.21*b : b-.36*a)+shear;
    const grain = noise.noise(.52*(x+a)+.41,.34*(z+b),.99);
    const flakes = noise.noise(1.55*a+x,1.67*b+z,4.86);
    // A diagonal fan intersects an older family of fractures. Its
    // spacing and elevation change from one flank to the next.
    const fan = .33*along+.19*grain+.071*flakes+x;
    const joint = tent(fan-Math.round(fan),.177);
    const rift = noise.noise(.38*along+x, .33, z*.42);
    const split = Math.max(joint,tent(rift,.13));
    const crown = .91+1.19*u*skew-1.08*v*rake+1.48*grain+.26*flakes
      +.62*rift-.97*split-.52*(u*u+v*v);
    const y = -.04+f*(h+.04)+f*f*clamp(crown,-.293*h,.37*h);
    const high = smoothstep(y,.64,h*.96);
    const roll = noise.noise(.6*a+.62*y,.41*b+z,.39*y+x);
    // Each outward offset varies along its own wall. Leave the cable
    // run and the two clips at the bend clear at working height.
    const pin = x < -29 ? 1-smoothstep(Math.abs(y-1.04),.24,.89)
      : z < -31 ? (1-smoothstep(Math.abs(x+a+28.84),1.19,1.83))*(1-smoothstep(y,2.41,3.74)) : 0;
    const lip = .06+.075*(1-smoothstep(y,0,.62));
    const relief = (1.1-.49*high)*(.38*grain+.052*flakes+.082*rift-(.19+.082*high)*split+.184*roll);
    const flute = lip+THREE.MathUtils.lerp(relief,.021+.031*grain,pin);
    // Deep flutes climb at an angle across the broad passage faces.
    // Their lee edge is short and steep, the windward side is abraded.
    const run = w>d ? a : b;
    const tilt = (.33*skew+.12*rake)*h*(f-.49);
    const weather = noise.noise(run*.89, f*h*.68, x);
    const chip = noise.noise(run*1.46,.71*h*f,z);
    const phase = .36*run + tilt*.39 + .063*weather + .021*chip + .26*x;
    const t = phase-Math.floor(phase);
    const rib = Math.min(t/.31,(1-t)/.69);
    const groove = 1 - smoothstep(rib,0,.27);
    const bank = smoothstep(y,2.24,Math.min(h*.86,4.83))*(1-pin)*(1-.48*smoothstep(f,.82,1));
    const cleft = .28*weather +.89*(rib-.43)-.54*groove;
    const cut = bank*cleft*Math.min(.84,half*.39);
    const contraction = half*(.015+.2*high);
    const corner = half*(.19+.021*Math.sin(x+y*.77));
    const fx = Math.min(1,w*.32)*(1-v*v);
    const fz = Math.min(1,d*.32)*(1-u*u);
    const move = Math.min(1.14,half*.66)*high;
    const px = u*(w*.5-contraction-corner*v*v+fx*flute+cut*(1-v*v)*(w>d ? 0 : 1))+move*skew*.74;
    // Compact shelf behind the lamp bracket. Its guard stands proud
    // of the wall while both steel stays penetrate the ice.
    const mount = z < -31 ? .148*pin*smoothstep(v,.1,.83) : 0;
    const pz = v*(d*.5-contraction-corner*u*u+fz*flute+cut*(1-u*u)*(w>d ? 1 : 0))+move*rake*.67+mount;
    p.setXYZ(i,x+px,y,z+pz);
  }
  if (yaw) g.translate(-x,0,-z).rotateY(yaw).translate(x,0,z);
  installBank(level, ice, g, x, z, w, h, d, yaw);
}

export function installBank(level, ice, g, x, z, w, h, d, yaw) {
  // The footprint is for the route diagram only. Use identical geometry
  // for the visible cut, the navigation raster and the shot collider.
  level.box(ice,x,h/2,z,w,h,d,{rot:yaw,render:false,collide:false,nav:false});
  const data = {surface:level.mats.surface(ice)};
  level.game.physics.addTrimesh(new THREE.Mesh(g),data);
  // A standing capsule placed entirely inside a hollow mesh misses
  // all its faces. Join one ring at waist height to its centre, just
  // inside the true footprint, including the rotated and tapered ends.
  const {widthSegments, heightSegments, depthSegments} = g.parameters;
  const row = heightSegments - Math.round(.84 * heightSegments / h);
  const p = g.attributes.position, verts = [x,.84,z], indices = [];
  for (const face of [0,1,4,5]) {
    const n = face < 2 ? depthSegments : widthSegments;
    const first = g.index.getX(g.groups[face].start) + row * (n + 1);
    for (let i=first; i<=first+n; i++) {
      const j = verts.length/3;
      verts.push(x+.98*(p.getX(i)-x),p.getY(i),z+.98*(p.getZ(i)-z));
      if (i>first) indices.push(0,j,j-1);
    }
  }
  const core = new THREE.BufferGeometry();
  core.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  core.setIndex(indices);
  level.game.physics.addTrimesh(new THREE.Mesh(core),data);
  level.navGeos.push(g);
  g.computeVertexNormals();
  // The cut wraps continuously around the spur and its crown. Blend
  // the normals of coincident rim vertices before projecting the UVs.
  const {normal,uv} = g.attributes, rim = new Map();
  for (let i=0; i<p.count; i++) {
    if (uv.getX(i)%1 && uv.getY(i)%1) continue;
    const key = p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    let join = rim.get(key);
    if (!join) rim.set(key,join={n:new THREE.Vector3(),vertices:[]});
    join.vertices.push(i);
    join.n.x+=normal.getX(i);
    join.n.y+=normal.getY(i);
    join.n.z+=normal.getZ(i);
  }
  for (const {n,vertices} of rim.values()) {
    n.normalize();
    for (const i of vertices) normal.setXYZ(i,n.x,n.y,n.z);
  }
  level.mesh(ice,g,{worldUV:3.75});
}

// A joint crossing the front of the central spur. Each fin is wider
// at the foot, rolls over in the wind and ends at a different elevation.
// The working faces above the two condenser decks stay plumb.
export function pressureCut(p) {
  for(let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const front=smoothstep(z,-30.16,-28.23);
    const rise=smoothstep(y,2.1,7.9);
    const shoulder=smoothstep(y,5.77,7.9);
    const toe=smoothstep(Math.abs(x),1.76,3.24);
    const a=x+.24*Math.max(0,6.42-y)+.26*(z+28.2);
    const layer=Math.min(7.9,y);
    const grain=noise.noise(x*.89,layer*.39,z*.81);
    const chip=noise.noise(x*2.22,layer*.88,z*2.52);
    const blade=tent(a+1.49,1.42), saddle=tent(a-.24,.65);
    const ear=tent(a-1.31,.94);
    const shoulderHeight=1.51*blade+1.02*ear-.82*saddle+.12-.068*(z+28.2)
      +.53*grain+.24*chip-.15*front;
    const cap=Math.max(.095,shoulderHeight);
    const ridge=THREE.MathUtils.lerp(shoulderHeight,cap,toe);
    const melt=.19*chip+.32*grain+.19*Math.cos(a*3.4+.19*z);
    const face=.29+.74*blade+.56*ear-.46*saddle+melt;
    const lane=1-smoothstep(Math.abs(x),2.48,3.16);
    const cant=shoulder*lane*(.26*blade-.21*ear);
    p.setXYZ(i,x+cant,y+shoulder*ridge,z+front*rise*(face*lane+.09));
  }
}

// The level bed ends just beyond the maintenance aisle. The exposed
// lip breaks into tilted layers above the retaining rail. Use the same
// broad folds on the supporting mesh and the thin layer of snow.
export function pressureShelf(p, side) {
  for (let i=0; i<p.count; i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const edge=smoothstep(z,-26.91,-26.51);
    const rise=smoothstep(y,2.21,5.75);
    const reach=1-smoothstep(Math.abs(x-side*7.1),2.89,3.96);
    if (!edge || !rise || !reach) continue;
    const u=x-.47*Math.max(0,5.06-y)+.13*side;
    const k=noise.noise(.66*u,2.14*side,.33*y);
    const r=noise.noise(u*1.63,y*.55,z*.31);
    const peak=side>0 ? tent(u-8.37,1.53)+.44*tent(u-5.58,.63)
      : .92*tent(u+5.51,.96)+.72*tent(u+8.82,2.25);
    const t=edge*reach*rise;
    const face=.29+.53*peak+.48*k+.15*r;
    const crown=.14+.59*peak+.32*k+.22*r;
    p.setXYZ(i,x-.32*side*peak*t,y+crown*t,z+Math.max(.025,face)*t);
  }
}
