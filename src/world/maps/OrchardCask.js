import * as THREE from 'three';

// Butt-jointed oak boards cut to the croze. Each has its own grain
// direction in the log and one slight bevel along either edge. The cut
// faces touch, with no thin floating lines to break up at grazing angles.
export function oakHead(radius,phase,count) {
  const pos=[], rgb=[], uv=[], idx=[];
  const gap=.0028/radius;
  const cut=i=>i===0?-1:i===count?1:(2*i+.24*Math.sin(i*7.63+phase))/count-1;
  for(let i=0;i<count;i++) {
    const lo=cut(i), hi=cut(i+1), a=phase+9.18*i;
    const tone=.968+.125*Math.sin(a*5), drift=.055*Math.sin(a*13);
    const steps=(i===0 || i===count-1)?7:4;
    // Subdivide in angle at the two curved edges, keeping the seam
    // positions identical on both boards even if the widths differ.
    const left=Math.asin(i?lo+gap:lo), right=Math.asin(i<count-1?hi-gap:hi);
    for(let j=0;j<=steps;j++) {
      const joint=j===0 || j===steps;
      const t=(j-(i?1:0))/(steps-(i?1:0)-(i<count-1?1:0));
      const u=j===0?lo:j===steps?hi:Math.sin(left+(right-left)*t);
      const edge=Math.sqrt(1-u*u);
      const k=pos.length/3;
      for(let row=0;row<(joint && edge===0?1:3);row++) {
        const v=(row-1)*edge;
        pos.push(u*radius,v*radius,0);
        const brightness=tone*(joint?.57:1)*(row===1?1.06:.81);
        rgb.push(brightness,brightness,brightness*.963);
        uv.push(a*.327+radius*(u+drift*v)*.89, a*.916+radius*v*.89);
      }
      if(!j)continue;
      if(i===0&&j===1)idx.push(k-1,k,k+1,k-1,k+1,k+2);
      else if(u===1)idx.push(k-3,k,k-2,k-2,k,k-1);
      else for(let h=k;h<=k+1;h++)idx.push(h-3,h,h+1,h-3,h+1,h-2);
    }
  }
  const head=new THREE.BufferGeometry();
  for(const [attr,data,size] of [['position',pos,3],['uv',uv,2],['color',rgb,3]])
    head.setAttribute(attr,new THREE.Float32BufferAttribute(data,size));
  head.setIndex(idx);
  head.computeVertexNormals();
  head.userData.detailUV=true;
  return head;
}

// The scan runs along V. Map a plank in its own frame, so the grain
// stays along its length even on an inclined batten. Carry the pattern
// around the bevel and give the ends a shorter cut.
export function oakBoard(d,x,y,z,w,h,depth,color,radius=0,angle=0) {
  const bar=d.box(0,0,0,w,h,depth,color,'wood',radius);
  const p=bar.attributes.position, uv=[];
  for(let j=0;j<p.count;j++) {
    const a=p.getX(j), b=p.getY(j), c=p.getZ(j);
    uv.push(x+.6*y+.36*z+.81*b+.69*c,z+.87*a+.32*c);
  }
  bar.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  bar.userData.detailUV=true;
  if(angle)bar.rotateZ(angle);
  return bar.translate(x,y,z);
}

// Bilge, head and hoops each have their own profile. Place the iron on
// the staves rather than running three capped disks through the barrel.
export function cask(d,x,y,z) {
  const phase=x*17.7+z*9.39, count=21, step=2*Math.PI/count;
  const profile=[[.417,0],[.478,.233],[.503,.57],[.478,.907],[.417,1.14],[.39,1.14],[.39,1.1]];
  const g=new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(...p)),count*2);
  const {position,uv}=g.attributes, tones=[];
  for(let i=0;i<position.count;i++) {
    const j=Math.floor(i/profile.length)%(count*2), k=i%profile.length;
    const middle=j%2, height=profile[k][1];
    const bulge=middle ? 1 : .985;
    position.setXYZ(i,position.getX(i)*bulge,height,position.getZ(i)*bulge);
    const tone=(middle ? 1.17+.31*Math.sin(phase+j*5) : .48)*(k===5 ? .6:1);
    tones.push(tone,tone,tone*.91);
    uv.setXY(i,phase*.31+uv.getX(i)*3,phase*.62+(k>4 ? 1.167+1.14-height : height)*.82);
  }
  g.setAttribute('color',new THREE.Float32BufferAttribute(tones,3));
  g.userData.detailUV=true;
  d.add(g.translate(x,y,z),0x976e46,'wood');

  const head=oakHead(.395,phase,8);
  d.add(head.rotateX(-Math.PI/2).rotateY(phase).translate(x,y+1.102,z),0xb58a5e,'wood');
  const local=(u,v)=>[x+Math.cos(phase)*u+Math.sin(phase)*v,y+1.104,z-Math.sin(phase)*u+Math.cos(phase)*v];
  const plug=local(.178,.085);
  d.rod(plug,[plug[0],plug[1]+.009,plug[2]],.029,0x745331,'wood',9);

  for(const [h,r,dr] of [[.088,.452,.009],[.57,.51,0],[1.052,.452,-.009]]) {
    const hoop=new THREE.LatheGeometry([[r-.022-dr,-.032],[r-dr,-.032],[r+dr,.032],[r-.022+dr,.032]]
      .map(p=>new THREE.Vector2(...p)),count);
    const tone=Math.cos(phase+h*7);
    d.add(hoop.translate(x,y+h,z),tone<-.4?0x795e50:0x837a68,'metal');
    for(let i=0;i<3;i++) {
      const a=(i*7+Math.round(phase)) * step;
      const u=Math.sin(a),w=Math.cos(a);
      // A shallow peened cap. Its shank and base are inside the hoop.
      const cap=new THREE.ConeGeometry(.015,.013,6,1,true).rotateX(Math.PI/2).rotateY(a);
      d.add(cap.translate(x+u*(r+.002),y+h,z+w*(r+.002)),0xaf9672,'metal');
    }
  }
}
