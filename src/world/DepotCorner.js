import * as THREE from 'three';

// Outboard faces of a 178 × 162 × 118 mm dry-container casting.
// The openings are different on all three faces. End fittings also
// have a different throat on the roof and at the base. Build a pair
// once, then mirror it at each corner before the freight batch merges.
function fitting(top) {
  const x = .089, y = .059, z = .081;
  const position = [], color = [], index = [];
  function vertex(p,c) {
    const k = position.length/3;
    position.push(...p);
    color.push(...c.toArray());
    return k;
  }
  const shell = new THREE.Color(0xf6f2e7);
  const inner = new THREE.Color(0x211c1a);
  const iron = new THREE.Color(0xa57954);
  function back(...points) {
    const start = position.length/3;
    for (const p of points) vertex(p,shell);
    index.push(start,start+1,start+2,start,start+2,start+3);
  }
  back([-x,-y,-z],[-x,-y,z],[-x,y,z],[-x,y,-z]);
  back([-x,-y,z],[-x,-y,-z],[x,-y,-z],[x,-y,z]);
  back([x,-y,-z],[-x,-y,-z],[-x,y,-z],[x,y,-z]);

  // Set the rim a couple of millimetres back into the steel. The dark
  // stops model the unlit cavity without exposing the painted side rails.
  function mouth(w,h,project,cx,cy,width,height,radius,depth) {
    const rings = Array.from({length:4},()=>[]);
    for (let i=0;i<12;i++) {
      const quadrant = Math.floor(i/3);
      const angle = (quadrant+(i%3)/2)*Math.PI/2;
      const sx = quadrant===1 || quadrant===2 ? -1 : 1;
      const sy = quadrant<2 ? 1 : -1;
      const u = Math.cos(angle), v = Math.sin(angle);
      const a = cx + sx*(width/2-radius) + radius*u;
      const b = cy + sy*(height/2-radius) + radius*v;
      rings[0].push(vertex(project(w*sx*(Math.abs(u)<.1?.34:1),
        h*sy*(Math.abs(v)<.1?.27:1),0),shell));
      const lip = shell.clone().lerp(iron, .24+.23*Math.sin(i*13.5));
      rings[1].push(vertex(project(a+.0025*u,b+.0025*v,0),lip));
      rings[2].push(vertex(project(a,b,.0025),iron));
      rings[3].push(vertex(project(a,b,depth),inner));
    }
    for (let i=0;i<12;i++) {
      const j = (i+1)%12;
      for (let k=0;k<3;k++) {
        const a = rings[k], b = rings[k+1];
        index.push(a[i],a[j],b[j],a[i],b[j],b[i]);
      }
    }
    const end = rings[3];
    for(let i=1;i<end.length-1;i++) index.push(end[0],end[i],end[i+1]);
  }
  mouth(x,y, (u,v,d)=>[u,v,z-d], -.0125,-.0045,.051,.079,.0245,.016);
  mouth(z,y, (u,v,d)=>[x-d,v,-u], .008,-.0045,top?.073:.079,top?.0635:.051,.0245,.020);
  mouth(x,z, (u,v,d)=>[u,y-d,-v], -.0125,.008,.124,.0635,.022,.026);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(position,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const ends = [fitting(false),fitting(true)];
export function freightCorner(end,up,side) {
  const g=ends[up>0?1:0].clone().scale(end,up,side);
  if (end*up*side<0) {
    const a = g.index.array;
    for (let k=0;k<a.length;k+=3) {
      const temp=a[k];
      a[k]=a[k+2];
      a[k+2]=temp;
    }
  }
  return g.translate(end*2.941,up>0?2.531:.059,side*1.139);
}
