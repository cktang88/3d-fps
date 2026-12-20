// A cut face on a radial stone. Both the shallow cellar arch and the upper
// arcade use the actual outline of their supporting block. Offsetting its
// four lines by a fixed distance keeps a 6 mm bedding joint even at the
// narrower, nearly vertical ends of the ellipse.
import * as THREE from 'three';

const shades = [0xcdb798, 0xc7b398, 0xcab69a, 0xc3ae93];

export function archBlock(d, { x, spring, z, i, facing, cellar=false }) {
  const depth = cellar ? .38 : .78;
  const key = i===7;
  const point = (outer, end) => {
    const a = (i+end)*Math.PI/15;
    const t = outer ? (key ? .44 : .32) : -.06;
    const offset = (outer ? 1 : -1)*(key ? .39 : .29);
    const r = (2.13+offset)/Math.cos(Math.PI/30);
    return new THREE.Vector2(x+(cellar ? 2+t : r)*Math.cos(a),
      spring+(cellar ? .88+t : r)*Math.sin(a));
  };
  const corners = [point(false,0),point(true,0),point(true,1),point(false,1)];
  const block = new THREE.BoxGeometry(1,1,depth);
  const p = block.attributes.position;
  for(let j=0;j<p.count;j++) {
    const outer = p.getX(j)>0;
    const v = corners[p.getY(j)>0 ? (outer?2:3) : (outer?1:0)];
    p.setXYZ(j,v.x,v.y,z+p.getZ(j));
  }
  block.computeVertexNormals();
  // Leave the buried face plain where a ring is set into a spandrel.
  for(const face of facing ? [facing] : [-1,1])
    dressedStone(d,corners,z+face*depth/2,i,face);
  return block;
}

function dressedStone(d, corners, z, i, face) {
  const inward = corners.map((a,j) => {
    const b = corners[(j+1)%4];
    return new THREE.Vector2(a.y-b.y, b.x-a.x).normalize();
  });
  const phase = 5*i + Math.round(corners[0].x + z);
  const height = .009 + .0014*Math.sin(phase) + (i===7 ? .004 : 0);
  const loop = (inset, depth) => corners.map((v,j) => {
    const a = inward[(j+3)%4], b = inward[j];
    const t = inset/(1+a.dot(b));
    return [v.x+t*(a.x+b.x), v.y+t*(a.y+b.y), z+face*depth];
  });
  const foot = loop(.003, -.002), rim = loop(.003, height-.0025), top = loop(.0055, height);
  const verts = [];
  function quad(a,b,c,e) {
    if(face>0) verts.push(...a,...b,...c, ...a,...c,...e);
    else verts.push(...a,...c,...b, ...a,...e,...c);
  }
  quad(...top);
  for(let j=0;j<4;j++) {
    const k = (j+1)%4;
    quad(foot[j],foot[k],rim[k],rim[j]);
    quad(rim[j],rim[k],top[k],top[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts,3));
  g.computeVertexNormals();
  d.add(g, shades[Math.abs(phase)%shades.length], 'stone');
}
