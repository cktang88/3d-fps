import * as THREE from 'three';

// Tenkeyless office keyboard. Coordinates on the switch plate are in
// 19.05 mm units. Align the bevels, gaps and glyphs from this one layout.
export const pitch = .01905;
function layout() {
  const keys=[];
  function row(y,x,...legends) {
    for (const token of legends) {
      if (typeof token==='number') { x+=token; continue; }
      const [legend,width]=Array.isArray(token) ? token : [token,1];
      keys.push({legend,width,x:x+width/2,y:y+.5});
      x+=width;
    }
  }
  const f=i=>Array.from({length:4},(_,j)=>'F'+(i+j));
  row(0,0,'Esc',1,...f(1),.5,...f(5),.5,...f(9),.5,'Prt','Scr','Pau');
  row(1.4,0,...'`1234567890-=', ['Backspace',2],.5,'Ins','Home','PgUp');
  row(2.4,0,['Tab',1.5],...'QWERTYUIOP[]',['\\',1.5],.5,'Del','End','PgDn');
  row(3.4,0,['Caps',1.75],..."ASDFGHJKL;'",['Enter',2.25]);
  row(4.4,0,['Shift',2.25],...'ZXCVBNM,./',['Shift',2.75],1.5,'↑');
  row(5.4,0,...['Ctrl','Win','Alt'].map(t=>[t,1.25]),['',6.25],
    ...['Alt','Fn','Menu','Ctrl'].map(t=>[t,1.25]),.5,'←','↓','→');
  return keys.map(k=>{
    const w=(k.width-.18)*21, h=.82*21;
    return {...k,uv:[4+21*k.x-w/2,813+21*k.y-h/2,w,h]};
  });
}
export const keys=layout();

export function legends(c) {
  c.save();
  c.fillStyle='#25292a'; c.fillRect(0,808,396,146);
  c.textAlign='center'; c.textBaseline='middle';
  for (const {uv:[u,v,w,h],legend,y} of keys) {
    c.fillStyle=y<1 ? '#35393a':'#2e3232';
    c.fillRect(u-1,v-1,w+2,h+2);
    c.fillStyle='#4a4c4b'; c.fillRect(u,v,w,1);
    c.fillStyle='#e2e4d8';
    c.font=(legend.length>1 ? '8':'10')+'px sans-serif';
    c.fillText(legend,u+w*.5,v+h*.476,w-4.8);
  }
  c.restore();
}

// The split starts behind the wheel and ends at the heel. A dark shell
// under both buttons is visible through the clearance around the wheel.
function mouse(solid, frame) {
  // Longitudinal section, half breadth, crown, split half width (mm).
  const stations=[
    [-52, 1,13, .52],[-50,15,18,.52],[-45,24,22,.52],[-38,28,24,.52],
    [-36,28,25,4.3],[-18,28,29,4.3],[-16,28,30,.5],[ 0,30,34,.5],
    [ 6,31,35,.2],[12,32,36,0],[22,31,35,0],[32,29,31,0],
    [42,24,24,0],[49,16,18,0],[52,8,13,0],[53,.6,10,0]
  ];
  const piece=(g,col)=>solid.add(g.applyMatrix4(frame),col,'laminate');
  for (const side of [-1,1]) {
    const pos=[], faces=[], n=8;
    for (const [z,w,h,gap] of stations) {
      for (let j=0;j<=n;j++) {
        const angle=(j===n ? Math.PI/2:(j/(n-1))*Math.PI/2);
        const x=gap+(w-gap)*Math.sin(angle);
        const y=j===n ? 1:9+(h-9)*Math.cos(angle);
        const t=pos.length/3;
        pos.push(side*x*.001,y*.001,z*.001);
        if (t>n && j>0) {
          const a=t-n-2,b=a+1,c=t-1;
          if (side>0) faces.push(a,c,b,b,c,t);
          else faces.push(a,b,c,b,t,c);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setIndex(faces);
    g.computeVertexNormals();
    piece(g,0x343737);
  }
  piece(new THREE.BoxGeometry(.010,.020,.044).translate(0,.012,-.023),0x101314);
  piece(new THREE.CylinderGeometry(.010,.010,.0068,16)
    .rotateZ(Math.PI/2).translate(0,.0225,-.026),0x53585a);
  piece(new THREE.CylinderGeometry(.020,.021,.002,16)
    .scale(1,1,2.1).translate(0,.001,0),0x1e2021);
}

export function inputDevices(solid,desk,slab,inset) {
  const {x,z,axis,side:s,top}=desk, yaw=s>0 ? 0 : Math.PI;
  const plastic=0x1e2223;
  const point=(a,b,d)=>[x+s*a,top+b,z+s*d];
  slab(.235,.007,.18,.367,.014,.134,plastic,'laminate',.005);
  for (const key of keys) {
    const X=axis+s*(key.x-9.25)*pitch, Z=z+s*(.18+(key.y-3.2)*pitch);
    const width=key.width*pitch, a=width-.0034, b=pitch-.0034;
    const height=.006+.00048*(5.9-key.y);
    const g=new THREE.BoxGeometry(width-.0014,height,pitch-.0014);
    const p=g.attributes.position;
    for (let i=0;i<p.count;i++) {
      if (p.getY(i)>0) p.setXYZ(i,Math.sign(p.getX(i))*a*.5,height*.5,Math.sign(p.getZ(i))*b*.5);
    }
    g.computeVertexNormals();
    solid.add(g.translate(X,top+.014+height/2,Z),0x242727,'laminate');
    inset(X,top+.01428+height,Z,a,b,...key.uv,yaw,-Math.PI/2,true);
  }
  const cable=(pts,r)=>solid.pipe(pts.map(p=>point(...p)),r,0x191c1c,'laminate',6,pts.length*3);
  cable([[.13,.007,.116],[.11,.0025,.074],[.027,.0023,-.029],
    [.014,.0024,-.173],[.032,.006,-.296]],.00215);
  slab(.54,.0018,.17,.174,.0036,.216,0x374144,'laminate',.0017);
  const frame=new THREE.Matrix4().makeRotationY(yaw-.087).setPosition(...point(.542,.0036,.18));
  mouse(solid,frame);
  cable([[.546,.014,.132],[.55,.008,.109],[.545,.0055,.071],
    [.537,.0023,.051],[.469,.0021,-.018],[.268,.002,-.044],
    [.077,.0024,-.098],[.032,.006,-.296]],.0019);
}
