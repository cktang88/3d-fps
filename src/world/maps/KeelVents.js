import * as THREE from 'three';

// Local +Z faces the weather. The high edge meets the back of the
// opening, the low edge returns over the slot below. Each web carries
// the ends of the blades so the folded sheet needs no visible end caps.
function blades(x,y,z,nx,nz,width,count,pitch) {
  const p=[], ix=[];
  const t=.002, slope=Math.tan(37.5*Math.PI/180);
  const rise=.9*pitch, lip=.18*pitch, depth=rise/slope;
  const top=(rise+lip)/2, bottom=top-rise;
  const gauge=t*Math.hypot(1,slope);
  const profile=[
    [top,0],[bottom,depth],[-top,depth],[-top,depth-t],
    [bottom+t*slope-gauge,depth-t],[top-gauge,0]
  ];
  function quad(a,b,c,d) {
    const first=p.length/3;
    p.push(...a,...b,...c,...d);
    ix.push(first,first+1,first+2,first,first+2,first+3);
  }
  const w=width/2, h=(count+.18)*pitch/2;
  for(let i=0;i<count;i++) {
    const v=(i-(count-1)/2)*pitch;
    for(let j=1;j<profile.length;j++) {
      const [a,b]=profile[j-1], [c,d]=profile[j];
      quad([-w,v+a,b],[-w,v+c,d],[w,v+c,d],[w,v+a,b]);
    }
  }
  for(const u of width>1.6?[-w,0,w]:[-w,w]) {
    const a=u-t/2, b=u+t/2, f=depth+t;
    quad([a,-h,0],[a,-h,f],[a,h,f],[a,h,0]);
    quad([b,-h,0],[b,h,0],[b,h,f],[b,-h,f]);
    quad([a,-h,f],[b,-h,f],[b,h,f],[a,h,f]);
    quad([a,h,0],[a,h,f],[b,h,f],[b,h,0]);
    quad([a,-h,0],[b,-h,0],[b,-h,f],[a,-h,f]);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g.rotateY(Math.atan2(nx,nz)).translate(x,y,z);
}

// The full-size air plant has a recessed steel plenum behind its grille.
export function airGrille(level,x,y,z,nx,nz,width,count,pitch) {
  level.mesh('steel',blades(x,y,z,nx,nz,width,count,pitch),{worldUV:1.5,cast:false});
}

// Powder-coated inserts carry a separate dark filter on the panel.
export function panelGrille(d,x,y,z,nx,nz,width,count,pitch,color) {
  d.box(x+nx*.001,y,z+nz*.001,nx ? .004 : width+.012,
    (count+.3)*pitch,nz ? .004 : width+.012,0x131a20,'powder');
  d.add(blades(x+nx*.003,y,z+nz*.003,nx,nz,width,count,pitch),color,'powder');
}
