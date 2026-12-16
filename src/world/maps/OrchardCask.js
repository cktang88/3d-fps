import * as THREE from 'three';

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

  const head=new THREE.CircleGeometry(.395,32);
  head.userData.detailUV=true;
  const face=head.attributes.uv;
  for(let i=0;i<face.count;i++)face.setXY(i,face.getX(i)*.76+phase,face.getY(i)*.76+phase*.7);
  d.add(head.rotateX(-Math.PI/2).rotateY(phase).translate(x,y+1.102,z),0xb58a5e,'wood');
  const local=(u,v)=>[x+Math.cos(phase)*u+Math.sin(phase)*v,y+1.104,z-Math.sin(phase)*u+Math.cos(phase)*v];
  for(let i=-3;i<=3;i++) {
    const u=i*.108+.017, end=Math.sqrt(.389**2-u*u);
    const joint=new THREE.PlaneGeometry(.008,2*end).rotateX(-Math.PI/2).rotateY(phase);
    d.add(joint.translate(...local(u,0)),0x543220,'wood');
  }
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
