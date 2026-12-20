import { furnish } from './detail.mjs';
import { Vector3 } from 'three';
import { receiverKey } from '../../src/render/ContactAtlas.js';

// Project only disconnected, planar components. A hard-edged box already
// has six independent vertex sets. Preserve every vertex and index so the
// main, shadow and simplified draws continue to address the same pieces.
function components(mesh) {
  const g=mesh.geometry, p=g.attributes.position, ix=g.index.array;
  const indices=mesh.userData.mainCount ?? ix.length;
  const parents=new Int32Array(p.count).fill(-1);
  function root(i) {
    while (parents[i]>=0) i=parents[i];
    return i;
  }
  function connect(a,b) {
    a=root(a); b=root(b);
    if (a===b) return;
    if (parents[a]>parents[b]) [a,b]=[b,a];
    parents[a]+=parents[b]; parents[b]=a;
  }
  for (let i=0;i<indices;i+=3) {
    connect(ix[i],ix[i+1]);
    connect(ix[i],ix[i+2]);
  }
  // Include simplified triangles in connectivity. A distant collapse
  // joining two charts would otherwise interpolate across the whole atlas.
  for (let i=indices;i<ix.length;i+=3) {
    connect(ix[i],ix[i+1]);
    connect(ix[i],ix[i+2]);
  }
  const groups=new Map();
  for (let i=0;i<p.count;i++) {
    if (parents[i]===-1) continue;
    const r=root(i);
    let q=groups.get(r);
    if (!q) { q={ ids:[],points:[] }; groups.set(r,q); }
    q.ids.push(i);
    q.points.push(new Vector3().fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld));
  }
  const a=new Vector3(), b=new Vector3(), c=new Vector3();
  for (let i=0;i<indices;i+=3) {
    const r=root(ix[i]), q=groups.get(r);
    if (!q) continue;
    a.fromBufferAttribute(p,ix[i]).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(p,ix[i+1]).applyMatrix4(mesh.matrixWorld).sub(a);
    c.fromBufferAttribute(p,ix[i+2]).applyMatrix4(mesh.matrixWorld).sub(a);
    const n=b.clone().cross(c), area=n.length();
    if (area<1e-6) continue;
    if (!q.normal) {
      q.normal=n.normalize();
      q.edges=[b.clone(),c.clone(),c.clone().sub(b)];
    } else if (q.normal.dot(n)<area*.99998) groups.delete(r);
  }
  return groups.values();
}

function project(group,bounds) {
  const { points,normal:n }=group;
  if (!n || points.length>256) return;
  let best;
  for (const edge of group.edges) {
    const u=edge.normalize(), v=new Vector3().crossVectors(n,u);
    let left=Infinity, bottom=Infinity, right=-Infinity, top=-Infinity;
    for (const p of points) {
      const x=p.dot(u), y=p.dot(v);
      left=Math.min(left,x); right=Math.max(right,x);
      bottom=Math.min(bottom,y); top=Math.max(top,y);
    }
    const w=right-left, h=top-bottom;
    if (!best || w*h<best.area) best={u,v,w,h,left,bottom,area:w*h};
  }
  const {u,v,w,h,left,bottom,area}=best;
  if ((area<.05 && !(n.y>.99 && area>.019)) || Math.min(w,h)<.055) return;
  const origin=n.clone().multiplyScalar(points[0].dot(n)).addScaledVector(u,left).addScaledVector(v,bottom);
  const centre=origin.clone().addScaledVector(u,w/2).addScaledVector(v,h/2);
  // No receiver below the foundation, on the underside of the street,
  // or entirely behind the playable perimeter.
  if (centre.y<-.095 || centre.y>11.5 || (centre.y<.15 && n.y<-.75)) return;
  for (const [axis,edge] of [['x',bounds[0]],['z',bounds[1]]]) {
    if (Math.abs(centre[axis])>edge+.5*(w*Math.abs(u[axis])+h*Math.abs(v[axis]))) return;
  }
  const up=n.y>.86;
  // Reserve fine samples for hands' reach, particularly on work surfaces.
  let density=up ? (centre.y>.55 && centre.y<5 && area<3 ? 27:13) : 8;
  if (centre.y>6 || n.y<-.9) density=5;
  if (area>6000) density=area>20000 ? 5 : 9;
  return { origin, u, v, w, h, n, density, points, ids:group.ids };
}

const limits={ depot:[60,60],keel:[46,35],orchard:[35,33],saffron:[44,32],caldera:[43,37],tideway:[43,27] };

// Long edge first, shelves of similar heights. Texel centres are inset
// at the perimeter. Hardware bilinear filtering never sees a neighbour.
export function layOut(level,faces) {
  const candidates=[],receivers=new Map(),bounds=limits[level.mapId];
  level.group.traverseVisible(mesh=>{
    const g=mesh.geometry, m=mesh.material;
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isBatchedMesh || !m.userData.unify || m.transparent || !g.index ||
        m.alphaMap || m.alphaTest || m.polygonOffset || !m.depthWrite || m.userData.windMargin) return;
    for (const group of components(mesh)) {
      // Triplanar splits on a curved surface can isolate individual
      // triangles. Masking one without its neighbours prints a dark seam
      // across the curve. Leave genuine planar triangles eligible elsewhere.
      if (group.ids.length < (mesh.userData.minContactVertices ?? 3)) continue;
      const patch=project(group,bounds);
      if (!patch) continue;
      // Width along the long axis reduces the number of shelves.
      if (patch.w<patch.h) {
        [patch.u,patch.v]=[patch.v,patch.u];
        [patch.w,patch.h]=[patch.h,patch.w];
      }
      patch.mesh=mesh;
      candidates.push(patch);
    }
  });
  const furnished=furnish(faces,candidates,bounds);
  // A mat or instrument face can be under 0.05 m². Only include these
  // small extra charts if something actually rests on the surface.
  const charts=candidates.filter(q=>q.furnished || q.w*q.h>=.05);
  let last,target;
  for(const q of charts) {
    if(last!==q.mesh) {
      last=q.mesh;
      const key=receiverKey(last);
      if(receivers.has(key)) throw Error('Duplicate geometry in contact bake '+last.name);
      target=new Uint16Array(last.geometry.attributes.position.count*2);
      receivers.set(key,target);
    }
    q.target=target;
  }
  const width=4096;
  let height;
  for(let scale=1;scale>.25;scale-=.05) {
    for(const q of charts) {
      q.nx=Math.max(2,1+Math.ceil(q.w*q.density*scale));
      q.ny=Math.max(2,1+Math.ceil(q.h*q.density*scale));
    }
    charts.sort((a,b)=>b.ny-a.ny||b.nx-a.nx);
    let x=0,y=1, row=0;
    for (const q of charts) {
      if(q.nx>width) throw Error('Contact map width exceeded');
      if (x+q.nx>width) { y+=row; row=x=0; }
      q.x=x; q.y=y;
      x+=q.nx;
      row=Math.max(row,q.ny);
    }
    height=y+row;
    if (height<=3500) break;
  }
  if (height>4096 || height<=1) throw Error('Contact atlas height '+height);
  const records=Buffer.alloc(charts.length*64);
  for (const [i,q] of charts.entries()) {
    const p=new Vector3();
    const projectUV=(at,size,v,length,extent)=>Math.round((at+.56+(size-1.12)*v/length)*65535/extent);
    for (let k=0;k<q.ids.length;k++) {
      const j=q.ids[k]*2;
      p.copy(q.points[k]).sub(q.origin);
      q.target[j]=projectUV(q.x,q.nx,p.dot(q.u),q.w,width);
      q.target[j+1]=projectUV(q.y,q.ny,p.dot(q.v),q.h,height);
    }
    const du=q.u.clone().multiplyScalar(q.w/(q.nx-1)), dv=q.v.clone().multiplyScalar(q.h/(q.ny-1));
    [q.x,q.y,q.nx,q.ny].forEach((a,j)=>records.writeUInt32LE(a,i*64+j*4));
    [q.origin,du,dv,q.n].flatMap(a=>a.toArray()).forEach((a,j)=>records.writeFloatLE(a,i*64+16+j*4));
  }
  return {width,height,bounds,receivers,records,furnished};
}
