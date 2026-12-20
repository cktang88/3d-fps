import * as THREE from 'three';

// A 20 ft dry box has 2.35 m of usable width inside a 2.44 m envelope.
// The existing scan has eight waves across U. Its normal rises over
// phase 0–0.25 and falls over 0.5–0.75. Keep the rust and the folds aligned.
const pitch = .286;
function sideProfile() {
  const result = [[-2.86, 1.178]];
  // Two vertices straddle each bend. A 4 mm landing catches the highlight
  // without making the whole panel look inflated.
  for (let i = 0; i < 20; i++) {
    const c = (i - 9.5) * pitch;
    for (const [dx, z] of [
      [-.111, 1.178], [-.103, 1.1804], [-.040, 1.2176], [-.032, 1.220],
      [ .032, 1.220], [ .040, 1.2176], [ .103, 1.1804], [ .111, 1.178],
    ]) result.push([c + dx, z]);
  }
  result.push([2.86, 1.178]);
  return Object.freeze(result.map(Object.freeze));
}
export const drySideProfile = sideProfile();

// An independent strip on the inside lets an open box show its lining.
// Keep the broad collision planes and use the same UV phase at the seam.
export function drySide(side, inside, phase, low = .151, high = 2.481, offset = 0) {
  const points = drySideProfile;
  const positions = [], normals = [], uv = [], index = [];
  const sign = inside ? -1 : 1;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i];
    const [a, b] = points[Math.max(0, i-1)];
    const [c, d] = points[Math.min(i+1, points.length-1)];
    const scale = sign / Math.hypot(c - a, d - b);
    for (const y of [low, high]) {
      positions.push(x, y, side * (z - (inside ? .002 : 0)));
      normals.push((b-d)*scale, 0, side*(c-a)*scale);
      uv.push(((x+2.86)/pitch - .125 + phase)/8, y/2.44 + offset);
    }
    if (i > 0) {
      const k = i*2;
      if (side*sign > 0) index.push(k-2,k,k-1, k,k+1,k-1);
      else index.push(k-2,k-1,k, k,k-1,k+1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(index);
}

// Sample a flat part of the enamel for the sill, frame and box section.
// The scan is 1,024 texels wide. Each of these narrow strips avoids the
// steep shoulders of the ribs and the largest continuous rust runs.
// Rotate the long axis into V so no frequency of corrugation can appear
// along the rails. Keep the existing draw, winding and contact vertices.
const flats = [51,114,370,435,498,626,754,882,947,1010];
export function smoothRail(w,h,d,seed) {
  const g=new THREE.BoxGeometry(w,h,d);
  const {normal,uv}=g.attributes;
  for(let i=0;i<uv.count;i+=4) {
    const across=normal.getX(i) ? d : w;
    const along=normal.getY(i) ? d : h;
    const span=Math.min(.016,Math.min(across,along)/2.44);
    const shift=seed+i/4;
    const u=flats[shift%flats.length]/1024;
    const v=(shift*.618033989)%1;
    for(let j=i;j<i+4;j++) {
      const s=uv.getX(j)-.5,t=uv.getY(j)-.5;
      if(across>along) uv.setXY(j,u-t*span,v+s*across/2.44);
      else uv.setXY(j,u+s*span,v+t*along/2.44);
    }
  }
  return g;
}

// Folded ends have a different pitch and orientation from the sides.
// Place the crown of the rolled section over the crown in the scan.
export function pressFinish(g,pitch,phase,offset) {
  const {position:p,uv}=g.attributes;
  for(let i=0;i<p.count;i++) uv.setXY(i,(p.getX(i)/pitch+.375+phase)/8,p.getY(i)/2.44+offset);
  return g;
}

// A stencil touches the steel through the valleys and up each fold. Clip
// the metal profile to the letters' width so the ink stops at either end.
export function imprint(w,h,profile) {
  if (!profile) return new THREE.PlaneGeometry(w,h);
  const g = new THREE.BufferGeometry(), pos = [], uv = [], index = [], normals=[];
  function normal(i) {
    const [a,b]=profile[Math.max(0,i-1)], [c,d]=profile[Math.min(profile.length-1,i+1)];
    return new THREE.Vector3(b-d,0,c-a).normalize();
  }
  for(let i=1;i<profile.length;i++) {
    const [u,z]=profile[i-1], [v,t]=profile[i];
    const l=Math.max(u,-w/2), r=Math.min(v,w/2);
    if (r-l < 1e-6) continue;
    const start=pos.length/3;
    for(const [x,y] of [[l,1],[l,-1],[r,-1],[r,1]]) {
      const f=(x-u)/(v-u);
      pos.push(x,h*y*.5,z+f*(t-z));
      normals.push(...normal(i-1).lerp(normal(i),f).normalize().toArray());
      uv.push(.5+x/w,.5+y*.5);
    }
    index.push(start,start+1,start+2,start,start+2,start+3);
  }
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  return g;
}
