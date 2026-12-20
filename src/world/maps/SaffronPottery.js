import * as THREE from 'three';

const {sin,cos,PI}=Math;
const iron=0x403a32, brass=0xc09855, sides=[-1,1];
const tile=192, turn=2*PI;
export const ceramicRows=6;

// Four rows of wall tiles, then three round dishes and the two
// repeat patterns for the jugs. Keep the tableware off the tile grout.
export function paintPottery(ctx) {
  const cream='#eee1c6', blue='#204b75', sage='#497054', ochre='#b67936';
  function line(color,w,x,y,u,v) {
    ctx.strokeStyle=color; ctx.lineWidth=w;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v); ctx.stroke();
  }
  function dab(x,y,w,h,a,color) {
    ctx.fillStyle=color; ctx.beginPath();
    ctx.ellipse(x,y,w,h,a,0,turn); ctx.fill();
  }
  function sprig(x,y,size,fruit) {
    ctx.save(); ctx.translate(x,y); ctx.scale(size,size);
    line('#74562d',1.15,-16,-12,4,-7);
    for(const [u,v,a] of [[-9,-10,-1.03],[1,-8,-.39],[5,-7,.78]]) {
      ctx.save(); ctx.translate(u,v); ctx.rotate(a);
      if (u<0) ctx.rotate(PI);
      for (const [height,c] of [[5,'#244e3b'],[3.6,'#819244']]) {
        ctx.fillStyle=c; ctx.beginPath(); ctx.moveTo(0,0);
        ctx.bezierCurveTo(5,-height*1.54,9,-height,16,.9);
        ctx.bezierCurveTo(10,height,4,height*1.5,0,0); ctx.fill();
      }
      line('#425930',.95,0,0,11,.53);
      ctx.restore();
    }
    if (fruit) {
      ctx.strokeStyle='#84542a'; ctx.lineWidth=1;
      ctx.fillStyle='#e99a12'; ctx.beginPath(); ctx.moveTo(2,-8);
      ctx.bezierCurveTo(13,-5,10,8,-3,13);
      ctx.bezierCurveTo(-5,16,-6,13,-7,12);
      ctx.bezierCurveTo(-14,8,-10,-6,2,-8); ctx.fill(); ctx.stroke();
      dab(-2,2,8.6,6.8,-1,'#efbb26');
      dab(-4,1,5.4,4,-1.09,'#f3cf44');
      dab(-6,1,2.8,1,-1.02,cream);
      for (let i=0;i<7;i++) dab(3+3*sin(i),i-1,.6,.84,0,ochre);
    } else for(const u of [-5,1,8]) {
      line(sage,.83,Math.min(2,u),-8,u-2,u*.53);
      dab(u-2,u*.53+3,4.9,2.92,-1.21,'#242c46');
      dab(u-2.5,u*.53+2,3.8,2.3,-1.17,'#4f556a');
      dab(u-3.4,u*.53+2,1.87,.79,-1.12,'#95a5b6');
    }
    ctx.restore();
  }
  for(let i=0;i<4;i++) {
    ctx.save(); ctx.translate((i%2+.5)*tile,(4.5+(i>>1))*tile);
    ctx.fillStyle=cream; ctx.fillRect(-96,-96,192,192);
    if (i<3) {
      const edge=[blue,sage,'#296985'][i];
      const ring=(r,w,color)=>{
        ctx.strokeStyle=color; ctx.lineWidth=w;
        ctx.beginPath(); ctx.arc(0,0,r,0,turn); ctx.stroke();
      };
      ring(80,6,edge); ring(74,1.85,ochre);
      if (i===1) {
        ring(70,1.4,sage); ctx.rotate(-.29); sprig(2,3,2.75,false);
      } else {
        ring(47,2.7,edge); ring(50,1.2,ochre);
        if (!i) sprig(0,0,1.98,true);
        for(let j=0;j<12;j++) {
          ctx.rotate(turn/12);
          if (i===2) sprig(0,-60,.63+.05*sin(j*5),j%3!==0);
          else {
            dab(-5,-63,7.5,3,-.82,j%2?sage:blue);
            dab(6,-61,8,3.3,.76,j%2?blue:sage);
            dab(-1,-54,1.8,2.4,0,ochre);
          }
        }
      }
    } else {
      for (const side of sides) {
        const x=side*42, color=side<0 ? blue : '#297e76';
        if (side<0) {
          ctx.fillStyle=blue; ctx.fillRect(x-40,-81,80,34);
          line('#577b98',1.6,x-40,-52,x+40,-52);
        }
        for (const [v,h] of [[-80,6],[-69,2.4],[68,1.5],[73,7]]) {
          ctx.fillStyle=color; ctx.fillRect(x-40,v,80,h);
        }
        ctx.save(); ctx.translate(x,-11); ctx.scale(1.45,1);
        sprig(0,0,1.13,side<0); ctx.restore();
        line(color,1.8,x-40,-43,x+40,-43);
        for (const dir of sides) dab(x+dir*30,-35,2,3,.55*dir,ochre);
      }
    }
    ctx.restore();
  }
}

function shell(p,uv,index) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  if (uv) g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Dessert and dinner plates. The front and back meet at the rolled
// edge. Only the thin earthenware back needs to cast onto the plaster.
function plate(level,d,ceramic,at,side,r,style) {
  const n=r>.12 ? 32 : 26, rim=.017+r*.19;
  // Plain cream pieces sample the unpainted well of the third dish.
  const cell=Math.min(style,2), scale=style===3 ? .20 : .42;
  const place=g=>g.rotateY(-side*PI/2).translate(...at(0,0,0));
  function dish(profile,front) {
    const p=[],index=[],uv=[];
    const add=(u,v,t)=>{
      p.push(r*u,r*v,t);
      if (front) uv.push((cell%2+.5+u*scale)/2,1-(4.5+(cell>>1)-v*scale)/ceramicRows);
    };
    if (front) add(0,0,.016);
    for (const [j,[radius,t]] of profile.entries()) {
      const start=p.length/3;
      for (let i=0;i<n;i++) {
        const a=turn*i/n, k=start+i, next=start+(i+1)%n;
        add(radius*cos(a),radius*sin(a),t);
        if (j) index.push(k-n,k,next,k-n,next,next-n);
        else if (front) index.push(0,k,next);
      }
    }
    return place(shell(p,front?uv:null,index));
  }
  level.mesh(ceramic,dish([[.55,.016],[.76,.025],[.98,rim],[1,rim-.0016]],true),{cast:false});
  d.add(dish([[1,rim-.0016],[.995,rim-.005],[.47,.01],[.45,0]],false),0xe6d4b3,'stone');
}

// The cord meets the unglazed foot at two points behind the rim.
// Drop it behind the plate from a pin in the underside of the batten.
export function potteryRack(level,d,ceramic,side,z,pattern) {
  const p=(u,h,v)=>[side*(29.85-v),h,z+side*u];
  const rail=pattern===2 ? 2.114 : 1.961;
  d.box(...p(0,rail,.011),.028,.035,.878,0x76472c,'wood');
  for (const s of sides) d.bolt(...p(.413*s,rail,.025),.0055,brass,-side,0,0);
  for (const [i,u] of [-.297,0,.297].entries()) {
    const r=(i===1 ? .13 : .1)+.0014*sin(z+i*1.62), y=rail-.054-r;
    const at=(a,b,c)=>p(u+a,y+b,c);
    const hook=p(u,rail-.026,.008);
    d.rod(p(u,rail-.012,.008),hook,.003,brass,'metal',5);
    for (const s of sides) d.rod(hook,at(s*.235*r,.39*r,.004),.0012,iron,'metal',5);
    const plain=pattern%2===0 && i===side+1;
    const style=plain ? 3 : (i+pattern+Math.round(Math.abs(z)*4))%3;
    plate(level,d,ceramic,at,side,r,style);
  }
}

// A plain earthenware quartara between two glazed pouring jugs.
// Each strip spans one third of a turn. The last coordinate follows
// the pinch of the pouring lip on the outside and inside of the wall.
function pitcher(d,ceramic,x,y,z,style,yaw) {
  const storage=style===1;
  const r=[.075,.091,.09][style], h=[.20,.257,.22][style];
  const outside=storage
    ? [[.56,0],[.58,.035],[.54,.064],[.76,.135],[.876,.199],[.94,.256],[1,.381],
       [.97,.472],[.875,.567],[.673,.661],[.438,.729],[.4,.812],[.438,.939],
       [.518,.968],[.534,.989],[.513,1],[.467,.998],[.453,.979]]
    : [[.61,0],[.64,.018],[.626,.046],[.783,.11],[.877,.16],[.947,.226],[.99,.301],[1,.353],
       [.972,.473],[.887,.58],[.67,.713],[.574,.789],[.58,.849],
       [.699,.92,.41],[.821,.948,.74],[.877,.981,1],[.867,.996,1],
       [.84,1,1],[.812,.995,1],[.8,.978,1]];
  const inside=[outside.at(-1),...(storage
    ? [[.373,.937],[.335,.818],[.391,.746],[.825,.557],[.933,.394],[.89,.268],[.708,.155],[.512,.078]]
    : [[.644,.929,.47],[.505,.848],[.499,.787],[.803,.575],[.919,.403],[.89,.263],[.694,.132],[.515,.071]])];
  function finish(g) {
    g.rotateY(yaw).translate(x,y,z);
    if (storage) d.level.mesh('terracotta',g);
    else d.level.mesh(ceramic,g,{cast:false});
  }
  function map(u,v) {
    return [(1.5+((style-1)*42+(u-.5)*74)/tile)/2,1-(5.5+(.5-v)*160/tile)/ceramicRows];
  }
  function body(profile,inner) {
    const p=[],uv=[],index=[];
    const stride=11, columns=stride*profile.length;
    for (let j=0;j<3;j++) for(const [row,[radius,t,lip=0]] of profile.entries()) {
      for (let i=0;i<stride;i++) {
        const u=i/(stride-1), a=(j+u-.5)*turn/3, k=p.length/3;
        const pinch=lip*Math.max(0,cos(a))**10;
        p.push(radius*r*cos(a)+.023*pinch,h*t-.009*pinch,radius*r*sin(a)*(1-.23*pinch));
        if (storage) uv.push((j+u)/3,t*.475);
        else uv.push(...map(u,inner ? .17+.12*t : t));
        if (i && row) index.push(k-stride-1,k-1,k-stride,k-1,k,k-stride);
      }
    }
    if (inner) {
      const center=p.length/3;
      p.push(0,.066*h,0);
      if (storage) uv.push(.5,.018);
      else uv.push(...map(.5,.19));
      for (let j=1;j<=3;j++) for (let i=1;i<stride;i++) {
        const k=j*columns-i;
        index.push(k-1,center,k);
      }
    }
    const g=shell(p,uv,index), n=g.attributes.normal;
    // Across a repeat boundary the clay is still continuous.
    const a=new THREE.Vector3(), b=new THREE.Vector3();
    for (let j=0;j<3;j++) for(let k=0;k<columns;k+=stride) {
      const lo=j*columns+k, hi=(j+2)%3*columns+k+stride-1;
      a.fromBufferAttribute(n,lo).add(b.fromBufferAttribute(n,hi)).normalize();
      n.setXYZ(lo,a.x,a.y,a.z); n.setXYZ(hi,a.x,a.y,a.z);
    }
    finish(g);
  }
  body(outside,false);
  body(inside,true);
  const handle=storage
    ? [[.403,.865],[.742,.923],[1.012,.884],[1.171,.802],[1.20,.696],[1.129,.614],[.885,.543]]
    : [[.654,.903],[.955,.923],[1.224,.897],[1.414,.816],[1.423,.712],[1.296,.581],[.961,.479]];
  for(const s of storage ? sides : [-1]) {
    const path=new THREE.CatmullRomCurve3(handle.map(([u,v])=>new THREE.Vector3(s*u*r,v*h,0)));
    const g=new THREE.TubeGeometry(path,12,.0064,8).scale(1,1,1.58);
    // Seat each open end of the strap in the clay. The neck is
    // sloped and the inside wall is only about 6 mm from the outside.
    const {position:p,uv}=g.attributes, end=g.parameters.radialSegments+1;
    for (const start of [0,p.count-end]) for (let i=start;i<start+end;i++) {
      const t=p.getY(i)/h, j=outside.findIndex(([,v])=>v>=t);
      const [a,b]=outside[j-1],[c,e]=outside[j];
      const radius=r*(a+(c-a)*(t-b)/(e-b))-.0025;
      p.setX(i,s*Math.sqrt(radius*radius-p.getZ(i)**2));
    }
    for (let i=0;i<uv.count;i++) {
      if (storage) uv.setXY(i,.46*uv.getX(i),.089*uv.getY(i));
      else uv.setXY(i,...map(.16+.7*uv.getX(i),.974+.022*uv.getY(i)));
    }
    finish(g);
  }
}

export function waterShelf(d,ceramic,x,y,z) {
  d.box(x,y-.014,z+.132,1.022,.028,.274,0x754027,'wood');
  for (const s of sides) {
    const u=x+s*.347;
    d.box(u,y-.129,z+.004,.022,.193,.014,iron,'metal');
    d.box(u,y-.034,z+.127,.022,.012,.232,iron,'metal');
    d.rod([u,y-.18,z+.009],[u,y-.037,z+.209],.0058,iron,'metal',7);
    for (const h of [.075,.209]) d.bolt(u,y-h,z+.011,.0048,brass,0,0,1);
  }
  pitcher(d,ceramic,x-.341,y,z+.132,0,PI-.323);
  pitcher(d,ceramic,x+.016,y,z+.161,1,-.24);
  pitcher(d,ceramic,x+.355,y,z+.129,2,-.54);
}
