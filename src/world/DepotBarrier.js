import * as THREE from 'three';

// Formed edge profiles in metres. Adjacent units still touch over their
// common depth behind the 10 mm eased edges, even on the offset casts.
function cast(x,z,sections,close) {
  const points=[],normals=[],indices=[];
  const ab=new THREE.Vector3(),ac=new THREE.Vector3(),origin=new THREE.Vector3();
  function face(a,b,c,d) {
    const i=points.length/3;
    // One projection axis per face, including 45° edges. Independent
    // rounded vertex normals can switch worldUV axes within a triangle.
    origin.fromArray(a);
    const n=ab.fromArray(b).sub(origin).cross(ac.fromArray(c).sub(origin)).normalize();
    for(let k=0;k<(d?4:3);k++) normals.push(n.x,n.y,n.z);
    points.push(...a,...b,...c);
    indices.push(i,i+1,i+2);
    if (d) { points.push(...d); indices.push(i,i+2,i+3); }
  }
  let last;
  for (const [y,w,top] of sections) {
    // The final section of the crown is a rectangle. Its four corner
    // triangles close the eased edges of the eight-sided stem below.
    const r=top ? .74 : .75, e=top ? 0 : .010;
    const ring=[[w,r-e],[w-e,r],[e-w,r],[-w,r-e],[-w,e-r],[e-w,-r],[w-e,-r],[w,e-r]]
      .map(([u,v])=>[x+u,y,z+v]);
    if (last) for (let i=0;i<8;i++) {
      const j=(i+1)%8;
      if (top&&i%2===0) face(last[i],ring[i],last[j]);
      else face(last[i],ring[i],ring[j],last[j]);
    }
    last=ring;
  }
  if (close) face(last[0],last[6],last[4],last[2]);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  return g;
}

// Pitch the shoulder to shed water to its clipped toe. The stem supports
// the seal, decals and electrical fittings up to the 3.4 m upper edge.
export function depotBarrier(level,x,z) {
  // Concrete034 spans 1.10 × .55 m. Each casting starts in a different part of the scan.
  // Leave the coarser aggregate for the foot where wheels abrade it.
  const stem=level.mesh('concrete',cast(x,z,[[.5,.15],[3.4,.15],[3.409,.14,true]],true),{worldUV:1.1});
  const uv=stem.attributes.uv, panel=Math.floor(z/1.5);
  for (let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)+panel*.124,uv.getY(i)+panel*.293);
  level.mesh('concreteDirty',cast(x,z,[[0,.5],[.471,.5],[.487,.484],[.5,.15]]),{worldUV:2});
}

// The road and yard overlays sit above bare ground. Walk the actual runs
// at half-metre pavement boundaries, stopping at gaps in the wall.
export function depotFootprints(level,x) {
  let last;
  for (const [wall,zc] of level.spawnPanels) {
    if (Math.abs(wall-x)>.2) continue;
    for (let a=zc-.75; a<zc+.75; a+=.5) {
      const y=level.groundTop(x,a+.25);
      if (last && last.end===a && last.y===y) last.end+=.5;
      else {
        const change=last?.end===a;
        place(change);
        last={a:a-(change?0:.31),end:a+.5,y};
      }
    }
  }
  place();
  function place(change=false) {
    if (!last) return;
    const end=last.end+(change?0:.31);
    level.blob(x,(last.a+end)/2,1.62,end-last.a,0,last.y+.0035,.6);
  }
}
