// Stone shoulders carry a shallow hipped slate roof. Its two long slopes
// have staggered courses cut back at the hips. Keep the structural roof
// underneath as flashing at the joints.
import * as THREE from 'three';

const sides = [-1, 1];
const iron = 0x655447;

function slates(d,face) {
  const eave=5.37, depth=1.005, rise=.76, pitch=rise/depth;
  const at=(u,v,h)=>[u,eave+pitch*v+h,9.47+face*(1.07-v)];
  const pos=[], tint=[], index=[];
  const rows=5, step=depth/rows;
  for(let row=0;row<rows;row++) {
    const low=row*step-.024, high=low+step+.036;
    const width=2.74-low, tile=.317;
    for(let j=-9;j<=9;j++) {
      const a=(j+.5*(row%2))*tile;
      const x1=Math.max(-width,a+.003), x2=Math.min(width,a+tile-.003);
      if(x2-x1<.035)continue;
      const back=2.74-high;
      const l=Math.max(-back,x1), r=Math.min(back,x2);
      const value=.78+.24*Math.sin(j*8.93+row*4.87+face);
      const lip=.016+.002*Math.sin(j*7.106+row*6.9);
      const corner=(x,y,h,c)=>{
        pos.push(...at(x,y,h));
        tint.push(c*value,c*value,c*value);
      };
      const k=pos.length/3;
      corner(x1,low,lip,1.15); corner(x2,low,lip,1.15);
      // A tile ending in a hip is triangular. Clip its tip to the
      // diagonal instead of extending a narrow sliver into its neighbour.
      const point=r<=l;
      if(point) {
        const tip=Math.abs(x1)<Math.abs(x2) ? x1 : x2;
        corner(tip,2.74-Math.abs(tip),.006,.79);
      } else {
        corner(l,high,.006,.79); corner(r,high,.006,.79);
      }
      const lipStart=point?3:4;
      corner(x1,low,lip-.008,.26); corner(x2,low,lip-.008,.26);
      const tri=(a,b,c)=>index.push(k+a,k+(face>0?b:c),k+(face>0?c:b));
      tri(0,1,2);
      if(!point)tri(2,1,3);
      tri(lipStart,lipStart+1,0); tri(0,lipStart+1,1);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
  g.setIndex(index);
  d.add(g,0x82858a,'stone');
  d.box(0,eave,9.47+face*1.068,5.5,.056,.036,iron,'metal');
  for(const s of sides)d.rod(at(s*2.748,-.02,.025),at(s*1.716,depth+.018,.015),.022,0x948674,'metal',6);
}

// Each plank is sawn to the arch. Dry oak silvers most just above the wet
// end grain. Rain runs further up some boards and undercuts others.
// The scan follows each board individually, including its bevels.
function oakLeaf(d,z,face) {
  const pos=[], color=[], uv=[], index=[];
  for(let j=-10;j<10;j++) {
    const salt=Math.sin(14.93*j+.73);
    const honey=new THREE.Color(0xa57855).multiplyScalar(.92+.27*salt);
    const silver=new THREE.Color(0xcdbfae);
    const heights=[.022,.106,.33,.488,.535,.615,.728,.936,1.18,1.51,1.898,2.032,2.148,2.68,2.984,3.127,3.26,Infinity];
    const levels=[.19,.73,1.02,.91,.45,.61,.98,1,1.01,1,.74,.7,1.1,1,.77,.65,1,.41];
    for(let i=0;i<heights.length;i++) {
      for(let c=0;c<4;c++) {
        const u=[.002,.011,.173,.182][c];
        const x=j*.184+u, end=2.68+Math.sqrt(1.89**2-x*x);
        const y=Math.min(heights[i],end-.035*(heights.length-1-i));
        const bevel=c===0||c===3;
        const depth=.139+.005*salt-(bevel?.016:0);
        const k=pos.length/3;
        pos.push(x,y,z+face*depth);
        uv.push(u/1.27+j*.371,y/2.26+salt);
        const streak=Math.sin(8.15*j+3.8*c);
        const highWater=1.07+.48*streak+.29*salt+.085*Math.sin(y*18+j);
        const pale=THREE.MathUtils.smoothstep(highWater-y,.01,.96);
        // Water from the hinge eyes and ring anchors carries iron into
        // the adjacent grain and leaves a rusty trail below each fitting.
        const pivot=THREE.MathUtils.smoothstep(Math.abs(x),1.63,1.82);
        const latch=1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(x)-.308),.021,.13);
        const oxide=pivot*([.56,1.97,3.07].some(h=>y<h && y>h-.73)?.72:0)
          +latch*THREE.MathUtils.smoothstep(y,.63,1.07)*(y<1.16?.49:0);
        const tint=honey.clone().lerp(silver,pale).lerp(new THREE.Color(0x643219),oxide);
        tint.multiplyScalar(levels[i]*(bevel?.38:1)*(.93+.14*streak));
        color.push(tint.r,tint.g,tint.b);
        if(i&&c) {
          if(face>0) index.push(k-5,k-4,k,k-5,k,k-1);
          else index.push(k-5,k,k-4,k-5,k-1,k);
        }
      }
    }
  }
  const mesh=new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  mesh.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  mesh.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  mesh.userData.detailUV=true;
  mesh.setIndex(index);
  d.add(mesh,0xffffff,'wood');
}

export function gateDetails(d,z,face,lantern) {
  slates(d,face);
  oakLeaf(d,z,face);
  // Both leaves swing under a fixed arched transom.
  d.box(0,3.226,z+face*.162,3.59,.025,.056,0x37261a,'wood');
  d.box(0,3.303,z+face*.163,3.56,.128,.099,0x775137,'wood');
  d.box(0,3.345,z+face*.211,3.527,.033,.036,0xaa8358,'wood');
  for(const s of sides) {
    const onWall=(x,y,offset)=>[s*x,y,z+face*offset];
    d.bolt(...onWall(1.668,3.278,.212),.014,0x907453,0,0,face);
    // The strap folds round a pintle embedded in the arch jamb. Its
    // knuckle and the collar below it share one vertical pivot.
    for(const y of [.56,1.97,3.07]) {
      const pivot=y>3?1.774:1.81;
      // The strap narrows towards the latch. Its inner face follows
      // the plane of the individual oak boards.
      const reach=pivot-.97;
      const strap=new THREE.BoxGeometry(2*reach,.065,.012);
      const p=strap.attributes.position;
      for(let i=0;i<p.count;i++)p.setY(i,p.getY(i)*(.8+.2*s*p.getX(i)/reach));
      strap.computeVertexNormals();
      d.add(strap.translate(...onWall(.97,y,.145)),0x625749,'metal');
      d.box(...onWall(pivot+.038,y-.047,.268),.078,.032,.243,iron,'metal');
      for(const [bottom,top,r] of [[-.066,-.031,.026],[-.031,.04,.023],[.04,.053,.018]])
        d.rod(onWall(pivot,y+bottom,.166),onWall(pivot,y+top,.166),r,iron,'metal',10);
      for(let j=0;j<7;j++)d.bolt(...onWall(.243+j*.237,y,.151),.011,0x977d5b,0,0,face);
    }
    for(const y of [1.061,1.191])d.bolt(...onWall(.308,y,.167),.009,0x947957,0,0,face);
    lantern(...onWall(2.13,2.08,.719));
    d.box(...onWall(2.13,2.032,.423),.059,.494,.033,iron,'metal');
    d.box(...onWall(2.13,1.833,.577),.023,.024,.331,iron,'metal');
    d.pipe([onWall(2.13,1.801,.432),onWall(2.13,1.706,.545),
      onWall(2.13,1.777,.659),onWall(2.13,1.824,.719)],.009,iron,'metal',5,6);
  }
}
