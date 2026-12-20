import { plank, soukZ } from './SaffronMarket.js';
import * as THREE from 'three';

const pi = Math.PI, half = pi/2, sides = [-1, 1];
const brass = 0xcc9542, ivory = 0xffdfaf, umber = 0xa36641, lapis = 0x225b71, iron = 0x504137;
const foliage = [0x74972c, 0x5d8531, 0xa7b63f, 0x415a2a, 0x568144];
const { sin, cos } = Math;

// A folded blade with a central vein and a slight curl at its tip.
// All vertices are authored in world metres. One mesh per cluster.
function spray(d, x, y, z, count, spread, rise, phase) {
  const points = [], indices = [];
  for (let i=0;i<count;i++) {
    const angle = phase + i*2.4, r = spread*(0.75+0.25*cos(i*11.1));
    const u = r*sin(angle), w = r*cos(angle), h = rise*(0.86+0.35*sin(i*1.7));
    const base = points.length/3;
    points.push(x, y, z, x+u*0.51, y+h*0.81, z+w*0.51,
      x+u*0.55-w*0.18, y+h*0.64, z+w*0.55+u*0.18,
      x+u*0.55+w*0.18, y+h*0.64, z+w*0.55-u*0.18,
      x+u, y+h*(0.87+0.24*cos(phase+i*4)), z+w);
    for (const j of [0,1,2, 2,1,4, 0,3,1, 1,3,4]) indices.push(base+j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  d.add(g, foliage[Math.abs(Math.floor(phase*17))%foliage.length], 'leaf');
}

// Paired citrus leaves cup the stem and bend back down over the peel.
// Shade the rib a little lighter than the rolled edge of each leaf.
function citrusLeaves(d,x,y,z,phase) {
  const points=[], colors=[], indices=[];
  for(const side of sides) {
    const a=phase+side*1.24;
    const length=.067+.013*sin(a*2.43);
    const base=points.length/3;
    points.push(x,y,z);
    colors.push(.49,.55,.42);
    for(let i=1;i<=4;i++) {
      const t=i/5, arch=sin(t*pi);
      const along=t*length;
      const height=t*(.007+.012*cos(a))+.024*arch;
      for(const s of [-1,0,1]) {
        const u=.014*s*arch+.009*sin(a)*t*t;
        const roll=.005*arch*s*(sin(a+t*2)-s*.56);
        points.push(x+sin(a)*along+cos(a)*u,y+height+roll,z+cos(a)*along-sin(a)*u);
        if(s) colors.push(.56+.22*t,.66+.11*s,.67);
        else colors.push(1.39,1.21,.83);
      }
      const k=base+(i-1)*3+1;
      if(i===1) indices.push(base,k,k+1,base,k+1,k+2);
      else for(let j=k;j<=k+1;j++) indices.push(j-3,j,j+1,j-3,j+1,j-2);
    }
    const tip=points.length/3;
    points.push(x+sin(a)*length+.009*sin(a)*cos(a),y+.007+.012*cos(a),z+cos(a)*length-.009*sin(a)**2);
    colors.push(1.21,1.07,.86);
    indices.push(tip-3,tip,tip-2,tip-2,tip,tip-1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  d.add(g,sin(phase)>.2 ? 0x679132 : 0x48742f,'leaf');
}

// Lemons taper toward both poles. Flatten the orange stem cavity a little.
export function produce(level,d,rind,x,y,z,fruit,index,shape={}) {
  const lemon=fruit<0, a=shape.phase??(index*2.399+x+z);
  const {r:radius=lemon ? .036 : .042, tall=radius*(lemon?1.18:.99),
    tilt=.51*cos(a*2.7), yaw=0, pitch=0, raised=index>=24, leaf=false}=shape;
  // Subdivide the exposed shoulders and the fruit near the open ends.
  const rim=index<6 || index%6===0 || index%6===5;
  const sections=raised?12:rim?10:8, rows=raised?7:rim?6:5;
  const g=new THREE.SphereGeometry(1,sections,rows);
  const {position:p,normal,uv}=g.attributes;
  const n=new THREE.Vector3();
  const fold=Math.floor(sections/2)/sections;
  for (let j=0;j<p.count;j++) {
    const u=p.getX(j),v=p.getY(j),w=p.getZ(j);
    const bulge=lemon ? 1-.139*v*v : 1;
    const r=radius*bulge;
    const pole=lemon ? .027 : -.078;
    const h=(v+pole*v**11)*tall;
    p.setXYZ(j,u*r,h,w*r);
    // Differentiate the turned profile. Shared longitudes and poles
    // receive identical normals even where the texture chart splits.
    const dr=lemon ? -.278*v*radius : 0;
    const dh=(1+11*pole*v**10)*tall;
    n.set(u*dh,v*r-(1-v*v)*dr,w*dh).normalize();
    normal.setXYZ(j,n.x,n.y,n.z);
    // Fold the two hemispheres onto the same patch of rind. The ends
    // of the longitude seam now sample exactly the same texels.
    const s=uv.getX(j);
    const longitude=Math.abs(v)===1 ? .5 : s<fold ? 1-s/fold : (s-fold)/(1-fold);
    uv.setXY(j,(index%3+.1+.8*longitude)/3,(fruit+1+.064+.87*uv.getY(j))/3);
  }
  level.mesh(rind,g.rotateZ(tilt).rotateX(pitch).rotateY(yaw).translate(x,y,z));
  if (leaf) {
    const stem = new THREE.Vector3(0,tall*(lemon?1:.9),0)
      .applyEuler(new THREE.Euler(pitch,yaw,tilt,'YXZ'));
    citrusLeaves(d,x+stem.x,y+stem.y,z+stem.z,a);
  }
}

function plantMesh(points,colors,indices) {
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Gazania. A domed disk hides the junction of the stem and the dark
// bases of the rays. The inner petals stand up above the outer skirt.
function daisy(d,x,y,z,phase) {
  const points=[0,.008,0], colors=[1,.64,.022], indices=[];
  const radius=.044+.005*sin(phase*7.2), gold=.43+.23*cos(phase);
  for (let i=0;i<10;i++) {
    const a=i*pi/5;
    points.push(.011*sin(a),.002,.011*cos(a));
    colors.push(.49,.172,.007);
    indices.push(0,i+1,(i+1)%10+1);
  }
  for (let i=0;i<21;i++) {
    const inner=i>=14, a=inner ? (i-14+.21)*pi/3.5 : i*pi/7;
    const r=radius*(inner ? .84 : 1)*(1+.035*cos(4*i+phase));
    const b=points.length/3, rise=(inner ? .017 : .007)+.006*sin(phase+i*2.4);
    const ray=(u,h,v)=>points.push(u*cos(a)+v*sin(a),h,v*cos(a)-u*sin(a));
    for (const s of sides) {
      ray(s*.003,.001,.009);
      colors.push(.038,.012,.002);
      ray(s*.007,.69*rise,r*.68);
      colors.push(1,gold*(1+.09*s),.009);
    }
    ray(0,rise,r);
    colors.push(1.1,gold+.16,.032);
    indices.push(b,b+1,b+2,b+2,b+1,b+3,b+1,b+4,b+3);
  }
  const g = plantMesh(points,colors,indices);
  d.add(g.rotateX(.38+.26*sin(phase)).rotateY(phase).translate(x,y,z),0xffffff,'leaf');
}

// Outer leaves arch close to the soil. The new growth at the heart
// of each plant turns upwards beside the flower stalks.
export function flowers(d,x,z,side,soil) {
  const phase=x*7.2+z*3.7, y=soil-.003, height=.212+.04*cos(phase*3);
  const points=[], colors=[], indices=[];
  for (let i=0;i<13;i++) {
    const a=phase+i*2.4, r=.214-.01*i+.024*cos(a*3), h=height*(.38+.043*i+.088*sin(a));
    const width=.014+.004*sin(a*5), twist=.024*cos(a*7);
    const b=points.length/3;
    const blade=(u,v,up,tint)=>{
      points.push(x+u*cos(a)+r*v*sin(a),y+h*up,z-u*sin(a)+r*v*cos(a));
      colors.push(tint*(i<2 ? 1.06 : .68),tint,tint*(.77+.21*cos(a)));
    };
    blade(0,.065,0,.24);
    for (const t of [-1,0,1]) blade(width*t,.36,.78-.06*t*t,t ? .63 : .91);
    for (const t of [-1,0,1]) blade(.81*width*t+.44*twist,.73,.99-.032*t*t+.052*t*sin(a),t ? .85 : 1.14);
    blade(twist,1,.72+.2*sin(a),1.16);
    for (const j of [0,1,2, 0,2,3, 1,4,2, 2,4,5, 2,5,3, 3,5,6, 4,7,5, 5,7,6]) indices.push(b+j);
  }
  d.add(plantMesh(points,colors,indices),0x82985d,'leaf');
  for (const s of sides) {
    if (s===-1 && cos(phase)<-.34) continue;
    const tip=[x+.103*s,y+height+.013*s,z+side*.084];
    d.rod([x+s*.028,y,z],[tip[0],tip[1]+.006,tip[2]],.0037,0x556d32,'leaf',4);
    daisy(d,...tip,phase+s*1.92);
  }
}

export function fronds(d,x,z,h) {
  // Follow the spiral left by pruning. Keep the deeper, fresher bases
  // under the live fronds. Each scar has a slanted cut and four corners
  // buried at least as deep as the flats of the nine-sided trunk.
  const points=[], colors=[], indices=[], rows=Math.round((h-.9)/.105);
  for (let j=0;j<rows;j++) for (let i=0;i<6;i++) {
    const phase = x*.68+z*1.7+j*4.32+i*2.4;
    const y=.92+j*(h-1.045)/(rows-1)+.009*sin(phase);
    const a=(i+.576*j)*pi/3+x+z+.047*cos(phase);
    const b=points.length/3, shade=.77+.21*cos(a*7.62+j);
    const cut=.027+.011*sin(phase*1.54)+.072*Math.max(0,1-(h-y)*1.8);
    function scar(angle,dy,depth,tint) {
      const r=.18-.06*(y+dy-.8)/(h-.8)+depth;
      points.push(x+r*sin(angle),y+dy,z+r*cos(angle));
      colors.push(tint*shade,tint*shade,tint*shade);
    }
    scar(a-.063,-.012,cut*.72,.71);
    scar(a,-.11,-.013,.39);
    scar(a+.59,-.013,-.013,.53);
    scar(a,.108,-.013,.79);
    scar(a-.59,.009,-.013,.62);
    scar(a+.051,.033+.009*cos(phase),cut,1.39);
    for (const k of [0,1,2, 0,2,5, 5,2,3, 5,3,4, 0,5,4, 0,4,1]) indices.push(b+k);
  }
  d.add(plantMesh(points,colors,indices),0x8a674f,'wood');
}

export function carvedArch(d,x,z,r,angle) {
  for(const sign of sides) {
    for (const [offset,rad,c] of [[0.032,0.046,ivory],[0.253,0.028,umber]]) {
      const g = new THREE.TorusGeometry(r+offset,rad,4,24,pi);
      d.add(g.translate(0,2.57,0.358*sign).rotateY(angle).translate(x,0,z),c,'stone');
    }
    // A stepped capital wraps each pier. Insets sit behind the face of
    // the springing stones and keep the actual arch opening unobstructed.
    const u=x+cos(angle)*(r+0.33)*sign, w=z-sin(angle)*(r+0.33)*sign;
    for(const [height,width,thick,c] of [[0.36,0.76,0.11,umber],[0.463,0.69,0.1,ivory],
      [2.30,0.72,0.11,ivory],[2.397,0.795,0.067,umber],[2.45,0.81,0.043,ivory]]) {
      d.box(u,height,w,width,thick,width,c,'stone');
    }
    const key = new THREE.CylinderGeometry(0.056,0.054,0.032,8);
    key.rotateX(pi/2).translate(0,2.77+r,sign*0.366).rotateY(angle).translate(x,0,z);
    d.add(key,brass,'metal');
  }
}

// Lathe profiles produce stepped lips, rolled handles and hollow necks.
function turn(d,x,y,z,profile,color,kind='stone',n=12) {
  const g = new THREE.LatheGeometry(profile.map(([r,h])=>new THREE.Vector2(r,h)),n);
  // A lathe winding down to its axis generates one collapsed triangle
  // per sector at the pole. Keep only the non-degenerate fan faces.
  if(profile.at(-1)[0]===0) {
    const stride=(profile.length-1)*6;
    g.setIndex(new THREE.BufferAttribute(g.index.array.filter((_,i)=>i%stride<stride-3),1));
  }
  d.add(g.translate(x,y,z),color,kind);
}

function jug(d,x,y,z,size,color) {
  const profile = [[0.094,0],[0.135,0.023],[0.188,0.17],[0.173,0.263],[0.083,0.359],
    [0.078,0.405],[0.104,0.417],[0.101,0.443],[0.059,0.449],[0.05,0.315],[0,0.309]];
  turn(d,x,y,z,profile.map(([r,h])=>[r*size,h*size]),color,'paint');
  for(const k of sides) d.pipe([[x+k*0.071*size,y+0.399*size,z],
    [x+k*0.2*size,y+0.35*size,z],[x+k*0.179*size,y+0.21*size,z]],0.021*size,color,'paint',5,5);
  turn(d,x,y,z,[[0.191*size,0.183*size],[0.185*size,0.218*size]],ivory);
}

// The brackets, board and pitchers all follow the cistern wall.
export function waterShelf(d,x,y,z) {
  d.box(x,y-.055,z+.19,1.99,.11,.42,0x754027,'wood');
  for (const side of sides) {
    const u=x+side*.69;
    d.rod([u,y-.42,z],[u,y-.115,z+.32],.051,iron,'metal',6);
    d.box(u,y-.14,z+.18,.078,.076,.39,iron,'metal');
  }
  for (let i=0;i<3;i++)
    jug(d,x+(i-1)*.627,y,z+.204,.65+.17*i,[lapis,0xa2482d,0xc08855][i]);
}

export function counter(d,x,z,fruit) {
  for(const k of sides) {
    const face=z+k*0.786;
    if(!fruit) d.box(x,2.624,z+k*.751,3.49,.094,.276,0x714329,'wood');
    for(const j of sides) {
      const u = x+j*(fruit ? 1.64 : 1.77);
      d.rod([u,2.35,z+k*.717],[u-j*.53,2.855,z+k*.69],.052,0x8c5830,'wood',6);
      if(fruit) d.box(u,1.12,z+k*.68,.153,.13,.151,iron,'metal');
    }
    for(let i=-6;i<=6;i++) plank(d.level,x+i*.25,.522,face,.243,.836,.043+.012*sin(i*8+x));
    for(const y of [.134,.922]) plank(d.level,x,y,z+k*.815,3.39,.079,.045);
    d.box(x,0.975,face,3.42,0.057,0.095,brass,'metal');
  }
  if (!fruit) textileEnds(d,x,z);
  if(fruit) {
    // The citrus counter presents its short side to the fountain.
    // Fit the slats between the existing two rails, below the open crates.
    for (const s of sides) {
      const end = x + s*1.741;
      for (const [y,h,color] of [[.144,.202,0x95603c],[.474,.168,0xb98653],[.675,.213,0xaf7847]]) {
        d.box(end,y,z,.046,h,1.476,color,'wood');
      }
      for (const f of sides) {
        const edge = z+f*.722;
        d.box(end+.048*s,.512,edge,.064,.916,.079,0x805332,'wood');
        for (const y of [.32,.86]) d.bolt(end+.077*s,y,edge,.019,iron,s,0,0);
      }
    }
  }
}

// Carts chip the returns of the arcade piers. Continue the same bedding
// joints across both faces while varying how much render has come away.
function chippedReturn(d,x,z,side,facing,seed) {
  const center = 1.17 + .27*sin(seed);
  const brick = [0xc78d65,0xd59970,0xb87854,0xce9471];
  const course = .091;
  const extent = [.19,.44,.36,.98,.64,.18];
  for (const cross of [true,false]) {
    const normal = cross ? side : facing;
    const yaw = cross ? normal*half : normal===1 ? 0 : pi;
    const dir = side*facing*(cross ? 1 : -1);
    const reach = cross ? .207 : .132;
    for (let j=0; j<extent.length; j++) {
      const y = center + course*(j-2.7);
      const phase = seed*3.1+j*1.3+normal;
      // Lime survives along the joints. The fracture wanders round
      // separate fragments of brick, with some beds still entirely covered.
      const width = reach*extent[j]*(.84+.23*cos(phase));
      for (const [depth,margin,tint] of [
        [.0015,.037,0xdcc4a3], [.0028,.023,0xb89a7c], [.004,0,brick[j%4]],
      ]) {
        if (!margin && (width < .045 || sin(phase) < -.92)) continue;
        const start = !margin && sin(phase) > .65 ? width*.35 : 0;
        const shape = new THREE.Shape();
        shape.moveTo(dir*start,margin ? 0 : .004);
        for (let i=0; i<=8; i++) {
          const q = phase+i*2.52, t = i/8;
          const fracture = .018*sin(q)+.009*sin(q*2.88)+.023*sin(phase+t*5);
          const u = Math.max(start+.005,width+fracture+margin*(1+.24*cos(q)));
          shape.lineTo(dir*u,margin ? course*t : .006+.077*t);
        }
        shape.lineTo(dir*start,margin ? course : .086);
        const g = new THREE.ShapeGeometry(shape);
        // Mitre the adjoining faces at the same outer corner.
        d.add(g.rotateY(yaw).translate(x+side*(.275+depth),y,z+facing*(.33+depth)),tint,'stone');
      }
    }
  }
}

export function piazzaPiers(d,x,z,r) {
  for (const f of sides) {
    const u = z + f*(r+.33);
    // Stagger the wear between the street side and the sheltered side.
    const approach = Math.sign(x);
    chippedReturn(d,x,u,approach,-f,x+u*2.8);
    for (const [y,span,h] of [[.127,.811,.16],[.32,.806,.082],[2.334,.756,.093],[2.478,.837,.072]]) {
      d.box(x,y,u,span,h,span,0xe9caa0,'stone',.018);
    }
  }
}

// The short sides of the cloth booths face the approaching customer.
// Return the rail into a post on a stone shoe. The planking laps from
// the cap down to the foot, leaving a narrow shadow under each board.
function textileEnds(d,x,z) {
  const oak = [0xa7714a,0x8c5633,0xb77b4d,0x936246,0x966342];
  for (const side of sides) {
    const end = x + side*1.735;
    const seed = x + z*3.15 + side;
    let bottom = .065;
    for (let j=0; j<12; j++) {
      const next = j===11 ? 2.42 : .065 + (j+1)*.196 + .017*sin(j*3.9+seed);
      // Three visible facets in section. The rear is seated against
      // the solid rack, and the ends are rebated into the uprights.
      const p = new THREE.PlaneGeometry(1.456,1,1,3);
      const {position,uv} = p.attributes;
      const nose = .019 + .006*sin(j*1.61+seed);
      for (let i=0; i<8; i++) {
        const row = i>>1;
        const y = [next-.003,next-.013,bottom+.013,bottom+.003][row];
        position.setY(i,y);
        position.setZ(i,[-.011,.006,nose,-.01][row]);
        uv.setXY(i,uv.getX(i)+.27*sin(seed+j),y*1.29+.61*cos(seed+2*j));
      }
      p.userData.detailUV = true;
      p.computeVertexNormals();
      const tint = oak[Math.abs(Math.round(seed)+3*j)%oak.length];
      d.add(p.rotateY(side*half).translate(end,0,z),tint,'wood');
      bottom = next;
    }
    // A back board closes the reveal above counter height.
    d.box(end-.055*side,1.712,z,.088,1.423,1.42,0x39261c,'wood');
    d.box(end+.034*side,.859,z,.08,.125,1.47,0xba7f4f,'wood');
    for (const f of sides) {
      const edge = z+f*.751;
      const post = end+.035*side;
      d.box(post,.078,edge,.213,.155,.185,0xbfa584,'stone',.018);
      plank(d.level,post,1.515,edge,.109,2.736,.118);
      d.box(post,.859,edge,.143,.146,.147,0x805e3e,'metal');
      d.bolt(post+.069*side,.86,edge,.027,brass,side,0,0);
      d.bolt(post+.05*side,2.38,edge,.022,iron,side,0,0);
    }
  }
}

export function fountain(d, mosaic) {
  const x=-2.6,z=-1;
  // Return the limestone coping down inside the octagon, past the water
  // line at 1.017 m. The four impacts stay inside its narrowest section.
  turn(d,x,.965,z,[[1.562,0],[1.562,.058],[1.541,.078],[1.443,.078],
    [1.419,.068],[1.419,0]],ivory,'stone',8);
  turn(d,x,.965,z,[[1.564,.025],[1.564,.037]],brass,'metal',8);
  // A paved sunburst around the basin. Each ray is a single inset with a
  // darker, smaller lozenge. Radial courses mark the edge of the wet apron.
  for(const [inner,outer,color] of [[1.42,1.66,0x92744e],[1.66,1.74,lapis],[1.74,2.78,0xd6bc91],
    [2.78,2.88,lapis],[2.88,3.01,0xb08058]]) {
    const ring=new THREE.RingGeometry(inner,outer,64);
    d.add(ring.rotateX(-pi/2).translate(x,0.018,z),color,'stone');
  }
  for(let i=0;i<32;i++) {
    const a=pi*i/16;
    for(const [scale,tint] of [[1,i%2?0x8f4429:lapis],[0.58,i%2?0xeeb452:0x7ec0a5]]) {
      const g=new THREE.BufferGeometry();
      const length=(i%2?0.315:0.49)*scale,w=0.194*scale;
      g.setAttribute('position',new THREE.Float32BufferAttribute([0,0,-length,-w,0,0,0,0,length,w,0,0],3));
      g.setIndex([0,1,2,2,3,0]);
      g.computeVertexNormals();
      d.add(g.translate(0,0.031-0.008*scale,2.26).rotateY(a).translate(x,0,z),tint,'stone');
    }
  }
  for (let j=0;j<8;j++) {
    const a=pi/8+j*pi/4;
    for (const [height,r] of [[0.352,1.368],[0.647,1.41]]) {
      mosaic(x+sin(a)*r,height,z+cos(a)*r,1.109,0.288,a,0.286);
    }
    d.box(x+sin(a)*1.47,0.891,z+cos(a)*1.47,1.19,0.051,0.026,brass,'metal',0,a);
    // Raised jets and graduated ripples centred on their point of impact.
    if (j%2===0) {
      const u=x+cos(a)*1.184,w=z+sin(a)*1.184;
      for (const r of [0.052,0.089,0.116]) {
        d.add(new THREE.TorusGeometry(r,0.007,3,11).rotateX(pi/2).translate(u,1.023,w),0x92e6cd,'glass');
      }
      d.rod([x+cos(a)*0.76,2.151,z+sin(a)*0.76],[x+cos(a)*0.936,2.183,z+sin(a)*0.936],
        0.064,brass,'metal',8,0.047);
    }
  }
  turn(d,x,1,z,[[0.506,0],[0.566,0.05],[0.502,0.148],[0.457,0.163],[0.463,0.237],[0.404,0.273],
    [0.338,0.45],[0.325,0.544],[0.399,0.572],[0.329,0.647],[0.383,0.767],[0.931,1.024],[0.939,1.062]],ivory,'stone',20);
  turn(d,x,1,z,[[0.353,0.491],[0.358,0.543],[0.409,0.57],[0.412,0.59]],brass,'metal',16);
  turn(d,x,1,z,[[0.849,0.959],[0.948,1.029],[0.944,1.078],[0.921,1.115]],lapis,'paint',20);
  turn(d,x,2.12,z,[[0.298,0],[0.276,0.124],[0.158,0.171],[0.13,0.342],[0.18,0.381]],brass,'metal');
  turn(d,x,2.79,z,[[0.152,0],[0.074,0.104],[0.105,0.143],[0.005,0.28]],brass,'metal');
}

function dome(d) {
  for(let j=0;j<14;j++) {
    const a=2*pi*j/14;
    const g = new THREE.TorusGeometry(2.258,0.031,4,13,pi/2);
    d.add(g.scale(1,1.32,1).rotateY(a).translate(0,14.86,-9.7),brass,'metal');
  }
  for(const k of sides) for(const y of [10.41,10.89,14.18]) {
    const r = y>12?2.23:2.543;
    d.box(0,y,-9.7+k*r,2*(r+0.074)+0.197,0.102,0.197,ivory,'stone');
    d.box(k*(r+0.074),y,-9.7,0.197,0.102,2*r-0.197,ivory,'stone');
  }
}

// A hood moulding protects the recessed fanlight above each shutter.
export function fanlight(d,x,y,z,yaw) {
  const face = (g,c,kind='stone') => d.add(g.rotateY(yaw).translate(x,y+1.115,z),c,kind);
  const r=0.658;
  face(new THREE.CircleGeometry(r,13,0,pi).translate(0,0,0.036),lapis,'glass');
  face(new THREE.TorusGeometry(r+0.038,0.082,5,14,pi).translate(0,0,0.085),ivory);
  for(let i=1;i<6;i++) {
    const a=i*pi/6;
    face(new THREE.BoxGeometry(r-0.09,0.034,0.046).translate((r+0.09)*0.5,0,0.079).rotateZ(a),brass,'metal');
  }
  face(new THREE.BoxGeometry(0.171,0.216,0.201).translate(0,r+0.036,0.073),umber);
  face(new THREE.CircleGeometry(0.155,8,0,pi).translate(0,0,0.112),brass,'metal');
}

export function bellTower(d) {
  dome(d);
  // Turned limestone rosette over the entrance. Radial bronze tracery
  // catches the light independently of the recessed blue glass.
  const front = (g,c,kind='stone') => d.add(g.translate(0,4.87,-7.2),c,kind);
  front(new THREE.CircleGeometry(1.16,28).translate(0,0,0.029),lapis,'glass');
  for(const [r,rim,color] of [[1.18,0.087,ivory],[1.05,0.027,brass],[0.31,0.039,ivory]]) {
    front(new THREE.TorusGeometry(r,rim,5,28).translate(0,0,0.114),color);
  }
  for(let i=0;i<12;i++) {
    const a = pi*i/6;
    const rose = new THREE.TorusGeometry(0.339,0.032,4,10);
    front(rose.scale(1,0.435,1).translate(0.68,0,0.126).rotateZ(a),brass,'metal');
    front(new THREE.BoxGeometry(0.23,0.139,0.211).translate(1.21,0,0.04).rotateZ(a),ivory);
  }
  front(new THREE.SphereGeometry(0.218,12,7).translate(0,0,0.074),brass,'metal');
  for (const s of sides) {
    // Hooded corner corbels and staggered teeth below the bell chamber.
    for (let j=-6;j<=6;j++) {
      for (const y of [10.23,13.99]) {
        d.box(j*0.37,y,-9.7+s*(y>12?2.2:2.51),0.149,0.257,0.273,ivory,'stone');
        if(y<12 || Math.abs(j)<6) d.box((y>12?2.2:2.55)*s,y,-9.7+j*0.37,0.273,0.257,0.149,ivory,'stone');
      }
    }
    for(const t of sides) {
      const x = s*1.93, z=-9.7+t*1.93;
      d.box(x,11.17,z,0.85,0.23,0.85,ivory,'stone');
      d.box(x,11.36,z,0.72,0.15,0.72,umber,'stone');
      d.box(x,13.51,z,0.72,0.15,0.72,umber,'stone');
    }
    // A thin mortar bed under both projecting ends of the barrel tiles
    // closes the bright slit visible above the market board from below.
    d.box(s*30.5,3.641,0,1.54,.048,13.99,0x905336,'stone');
    for (let j=-27;j<=27;j++) {
      const g = new THREE.CylinderGeometry(0.126,0.126,1.53,10,1,false,0,pi);
      const tone = cos(j*4.332+s*7);
      d.add(g.rotateZ(pi/2).translate(s*30.5,3.651,j*0.253),tone<-.43 ? 0x9e492d : tone>.52 ? 0xb96c43 : 0xb55833,'stone');
    }
  }
}

// Each shoot bends out over its planter lip, then hangs down. Stems
// fork from the rail into the dark centre of each flowering spray.
export function vine(d,x,y,z,yaw,width,drop,seed) {
  const atlas=d.level.saffronFlowers;
  if(!atlas) {
    spray(d,x,y,z,11,width*.42,drop*.29,seed);
    return;
  }
  const mat=d.floweringVine ??= new THREE.MeshStandardMaterial({
    name:'bougainvillea',map:atlas,side:THREE.DoubleSide,roughness:.85,alphaTest:.42,
  });
  const count=Math.ceil(width*3.45);
  for(let j=0;j<count;j++) {
    const phase=seed+j*2.4;
    const start=width*((j+.5)/count-.5);
    const cell=Math.abs(Math.floor(seed*17+j*7))%4;
    const g=new THREE.PlaneGeometry(1,1,4,4);
    const {position:p,uv}=g.attributes;
    const reach=.31+drop*(.44+.48*cos(phase)**2);
    const size=Math.min(.88,.49+.24*reach+.095*sin(1.72*phase));
    for(let i=0;i<p.count;i++) {
      const u=uv.getX(i),v=1-uv.getY(i),w=u-.5;
      const lift=.16*sin(4.26*v)+v*.07;
      const curl=.091*cos(phase)*cos(w*6+v*4);
      p.setXYZ(i,start+size*w+.129*v*sin(phase),-.084+lift-reach*v, .025+.113*sin(v*2.4)+curl);
      uv.setXY(i,(cell%2+.018+u*.964)/2,1-(Math.floor(cell/2)+.014+v*.972)/2);
    }
    g.computeVertexNormals();
    g.rotateY(yaw).translate(x,y,z);
    const root=[x+cos(yaw)*start-sin(yaw)*.153,y-.116,z-sin(yaw)*start-cos(yaw)*.153];
    const branch=[p.getX(2),p.getY(2),p.getZ(2)];
    d.rod(root,branch,.018,0x65492f,'wood',4,.012);
    d.level.mesh(mat,g);
  }
}

// Courses of hand-cut stone on the arch piers. Vary the block lengths
// around the corner and leave the old ochre mortar visible between them.
function courses(d,x,z,yaw,width,height) {
  const ca=cos(yaw),sa=sin(yaw);
  const count=Math.round(height/0.295);
  const blocks=Math.ceil(width/0.67);
  const tones=[0xc38e5d,0xe5bb86,0xb88961,0xe7c294,0xd3a670];
  for(let i=0;i<count;i++) {
    const joint=i%2===0 && blocks>1 ? 0.5 : 0;
    for(let j=0;j<blocks+joint;j++) {
      const lo=Math.max(0,j-joint),hi=Math.min(blocks,j+1-joint);
      const u=((lo+hi)*0.5/blocks-0.5)*width;
      const depth=0.058+0.013*sin(x+i*3.21+j);
      d.box(x+ca*u,0.025+(i+0.5)*height/count,z-sa*u,width*(hi-lo)/blocks-0.015,
        height/count-0.016,depth,tones[(i*2+j*3)%5],'stone',0,yaw);
    }
  }
}

export function lanternCage(d,x,y,z) {
  for(const v of [-0.133,-0.481]) {
    d.add(new THREE.TorusGeometry(v<-0.4?0.149:0.204,0.021,3,8)
      .rotateX(pi/2).translate(x,y+v,z),brass,'metal');
  }
  for(let i=0;i<6;i++) {
    const a=i*pi/3;
    d.box(x+sin(a)*0.178,y-0.307,z+cos(a)*0.178,0.031,0.384,0.044,iron,'metal',0,a,0.165);
  }
}

// The citrus merchant's faience seal marks one return from the silk souk.
// Keep the opposite wall quiet so the two exits are easy to tell apart.
function citrusSeal(d) {
  // The arch pier and the projecting shop corner leave just 1.28 m
  // in view down the lane. Bed the tile against the exposed plaster.
  const x=3.37,y=2.07,z=26.53;
  d.rod([x,y,z+.01],[x,y,z-.006],.488,0x9a553b,'stone',28);
  const relief=(g,depth,color)=>d.add(g.scale(.55,.55,1).rotateY(pi).translate(x,y,z-depth),color,'stone');
  const disk=(r,hue,depth)=>relief(new THREE.CircleGeometry(r,28),depth,hue);
  disk(0.896,0x9a553b,0.008);
  disk(0.862,ivory,0.013);
  disk(0.804,lapis,0.018);
  for(let i=0;i<20;i++) {
    relief(new THREE.CircleGeometry(0.049,4).translate(0,0.732,0).rotateZ(pi*i/10),0.024,i%2?ivory:brass);
  }
  relief(new THREE.CircleGeometry(0.416,24).translate(0,-0.153,0),0.032,0xe57922);
  relief(new THREE.CircleGeometry(0.336,24).translate(-0.049,-0.103,0),0.038,0xf5a32d);
  relief(new THREE.CircleGeometry(0.096,11).scale(1,0.43,1).rotateZ(0.54).translate(-0.216,0.068,0),0.044,ivory);
  for(const t of sides) {
    const leaf=new THREE.Shape().moveTo(0,0);
    leaf.quadraticCurveTo(0.19,0.27,0.496,0.091);
    leaf.quadraticCurveTo(0.27,-0.139,0,0);
    relief(new THREE.ShapeGeometry(leaf,6).rotateZ(t===1?0.26:2.46).translate(0,0.258,0),
      0.048,t===1?0x95ad56:0xc3c969);
  }
}

export function town(d, lineZ) {
  citrusSeal(d);
  // The two hanging fabric lines meet over the south awning. A braced
  // upright carries their tension down to the existing header beam.
  d.box(0,6.37,7.69,0.133,1.52,0.133,0x6d4425,'wood');
  for(const s of sides) d.rod([0.59*s,5.69,7.69],[0,6.32,7.69],0.047,0x654028,'wood',4);
  d.rod([0,7.05,7.69],[0,7.05,lineZ],.067,0x6d4425,'wood',6);
  d.rod([0,6.48,7.69],[0,7.05,lineZ],.041,0x654028,'wood',4);
  // The tall spine of each arcade used to be one large face. Wrap the
  // masonry around both returns and pin timber shade brackets to the top.
  for(const s of sides) {
    for(const x of [s*4.3,s*11.3]) for(const f of sides) {
      const z=soukZ(s)+f*3.78;
      courses(d,x+s*0.286,z,s*half,2.405,1.04);
      courses(d,x,soukZ(s)+4.99*f,0,0.50,1.04);
      if(Math.abs(x)>10) {
        courses(d,x-s*0.286,z,-s*half,2.405,1.04);
        const tone=s*f<0 ? 0x29667a : 0x914535;
        d.box(x+s*0.311,2.89,z,0.09,1.77,1.59,0x4d3023,'wood');
        d.box(x+s*0.371,2.89,z,0.066,1.65,1.45,tone,'paint');
        for(let i=-5;i<=5;i++) d.box(x+s*0.416,2.89+i*0.129,z,0.095,0.061,1.32,
          i%2 ? tone : 0xa77441,'wood',0,0,0,s*0.43);
        d.box(x+s*0.47,1.952,z,0.472,0.09,1.8,ivory,'stone');
        d.box(x+s*0.48,2.11,z,0.318,0.24,1.41,0xab5332,'stone');
        vine(d,x+s*0.65,2.32,z,s*half,1.32,0.72,x+z);
      }
    }
    // End caps of the weavers' hall and the corner beside the bell stair.
    for(const z of [soukZ(s)-4.99,soukZ(s)+4.99]) {
      d.box(s*7.8,4.58,z,7.88,0.32,0.23,0x754027,'wood');
      d.box(s*7.8,4.375,z,7.92,0.093,0.27,brass,'metal');
      for(let i=-6;i<=6;i++) d.box(s*7.8+0.57*i,4.61,z,0.17,0.297,0.61,0x603426,'wood');
    }
    for(const f of sides) {
      const x=2.606*s,z=-9.7+f*2.28;
      for(let i=0;i<17;i++) {
        const a=i%2===0?0.415:0.62;
        d.box(x+s*(0.04-a/2),0.37+0.601*i,z+f*(0.27-a/2),a,0.578,a,
          i%3===0?0xd69e67:0xeec58e,'stone');
      }
    }
    // A street drain follows the corners of the shops, the brass collars
    // share the same centreline as the vertical pipe and its bent outlet.
    for(const [x,z,h] of [[s*13.5,-7.18,8.49],[s*13.5,7.42,9.42],[s*34.2,6.25,7.23],
      [s*34.2,-6.25,7.23],[s*29.85,-27.12,3.68],[s*29.85,27.12,3.68]]) {
      const u=x-s*0.103;
      d.pipe([[x,h,z],[u,h-0.16,z],[u,h-0.41,z],[u,0.48,z],[u,0.28,z],[u-0.068*s,0.18,z]],
        0.069,0x6f6257,'metal',8,10);
      for(const y of [0.49,1.87,h-0.4]) d.rod([u,y,z],[u,y+0.067,z],0.091,brass,'metal',8);
    }
  }
  // Cross the side streets with separate service and festival lines.
  const pennants=[], flags=[], colors=[], faces=[];
  const palette=[0xdb7232,0xc63c42,0x167b83,0xefc778,0xefab3b].map(c=>new THREE.Color(c));
  for(const sign of sides) {
    // The two cistern approaches turn at different houses. Span only
    // the open street, from the actual corner to the facing facade.
    for(const [start,end] of [
      [[sign < 0 ? -16.7 : 20.7,7.08,-6.5],[sign*21,6.71,7]],
      [[sign*24.5,6.46,11.98],[sign*34.2,6.4,15.81]],
      [[sign*24.5,7.07,-16],[sign*34.2,6.91,-13.4]],
      sign < 0 ? [[-14.9,6.12,-17.5],[-19.95,5.91,-31]] : [[23.8,6.12,-17.5],[28.4,5.91,-31]],
      [[sign*19,6.58,17],[sign*28.9,6.32,31]],
    ]) {
      const span=Math.hypot(end[0]-start[0],end[2]-start[2]);
      const tx=(end[2]-start[2])/span, tz=(start[0]-end[0])/span;
      const line=(t,b)=>[start[0]+(end[0]-start[0])*t,
        start[1]+(end[1]-start[1])*t-4*b*t*(1-t),start[2]+(end[2]-start[2])*t];
      d.pipe(Array.from({length:7},(_,i)=>line(i/6,0.85)),0.023,0x432b24,'wood',4,12);
      d.pipe(Array.from({length:7},(_,i)=>line(i/6,1.18)),0.017,0x362725,'wood',4,12);
      for(let j=1;j<16;j++) {
        const k=flags.length/3, [x,y,z]=line(j/16,1.18);
        const length=.55+.12*cos(j);
        pennants.push({x,y,z,tx,tz,length,phase:1.37*x+.63*z+.46*cos(j*4.1)});
        flags.push(...line((j-.34)/16,1.18),...line((j+.34)/16,1.18),
          x,y-length,z, x+.03,y-.39*length,z+.02);
        faces.push(k,k+1,k+3, k+1,k+2,k+3, k+2,k,k+3);
        const color=palette[j%5];
        for(let i=0;i<4;i++) colors.push(color.r,color.g,color.b);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  const p=new THREE.Float32BufferAttribute(flags,3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position',p);
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setIndex(faces);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.boundingSphere.radius+=.6;
  const mesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({
    vertexColors:true,side:THREE.DoubleSide,flatShading:true,roughness:.89,
  }));
  mesh.name='market-pennants';
  mesh.receiveShadow=true;
  mesh.matrixAutoUpdate=false;
  d.level.addMotion(mesh,(time,wind)=>{
    // Each cable pins two corners. The free tip swings through an arc of
    // fixed length, lagging the upper fold as a gust passes down the line.
    const speed=Math.max(.01,Math.hypot(wind.x,wind.z));
    const dx=wind.x/speed,dz=wind.z/speed,strength=Math.min(1,speed/3.7);
    for(let i=0;i<pennants.length;i++) {
      const {x,y,z,tx,tz,length,phase}=pennants[i];
      const wave=time*5.3-phase;
      const angle=strength*(.49+.29*sin(wave)+.118*sin(wave*1.82));
      const drag=length*sin(angle), curl=.062*strength*sin(wave+1.47);
      p.setXYZ(4*i+2,x+dx*drag,y-length*cos(angle),z+dz*drag);
      // Keep the fold inside the triangle along the cable. A sideways
      // curl can billow without flipping the face in a crosswind.
      p.setXYZ(4*i+3,x+dx*drag*.39+tx*curl,y-length*.39*cos(angle),z+dz*drag*.39+tz*curl);
    }
    p.needsUpdate=true;
  });
}

// One transparent surface for the lower pool, four jets and their spray.
// The flow coordinate travels with the falling water. The stream accelerates
// on the way down so its cross section narrows towards the pool.
export function water(level,clock) {
  const positions=[], uvs=[], indices=[];
  const vertex=(r,h,a,u,t)=>{
    positions.push(-2.6+r*cos(a),h,-1+r*sin(a));
    uvs.push(u,t);
  };
  const bottom=1.017;
  for(let j=0;j<8;j++) {
    const a=pi*j/4;
    vertex(1.425,bottom,a,0,-1);
    if(j>1) indices.push(0,j,j-1);
  }
  for(let j=0;j<4;j++) {
    const a=pi/8+pi*j/2;
    let first=positions.length/3;
    const sides=8;
    for(let i=0;i<=16;i++) {
      const t=i/16;
      const r=0.928+0.256*t;
      const y=2.183+t*(0.82-2.014*t);
      const radius=0.035/(1+t*0.96);
      // Smooth section rotation at the crest. The physical bend radius
      // there is only 16 mm, tighter than the jet on its inside edge.
      const slope=Math.atan2(0.82-4.028*t,0.59);
      for(let k=0;k<sides;k++) {
        const c=2*pi*k/sides;
        const radial=r-radius*cos(c)*sin(slope), tangent=radius*sin(c);
        positions.push(-2.6+radial*cos(a)-tangent*sin(a),y+radius*cos(c)*cos(slope),-1+radial*sin(a)+tangent*cos(a));
        uvs.push(j,t);
        if(i>0) {
          const p=first+(i-1)*sides+k,q=first+(i-1)*sides+(k+1)%sides;
          indices.push(p,q,p+sides, q,q+sides,p+sides);
        }
      }
    }
    // Each tiny splash has one phase offset and shares the stream material.
    for(let k=0;k<18;k++) {
      const f=k*2.4+j, phase=(k*0.618+j*0.2)%1;
      const r=1.184+0.117*cos(f), b=a+0.11*sin(f);
      const h=bottom+.075+.086*sin(f*2);
      first=positions.length/3;
      vertex(r,h+0.023,b,phase,2);
      vertex(r,h-0.021,b,phase,2);
      for(let n=0;n<4;n++) {
        vertex(r+0.013*cos(n*half),h,b+0.012*sin(n*half),phase,2);
        const p=first+2+n,q=first+2+(n+1)%4;
        indices.push(first,q,p, first+1,p,q);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(indices);
  g.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({
    name:'fountainWater',transparent:true,depthWrite:false,roughness:0.12,metalness:0.07,
    color:0xbee4ec,emissive:0x24414b
  });
  material.onBeforeCompile=shader=>{
    shader.uniforms.waterTime=clock;
    const flow='uniform float waterTime; varying vec2 vFlow; varying vec2 vPool;\n';
    shader.vertexShader=flow+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vFlow=uv;
      // Rotate so the four impacts sit at the positive and negative axes.
      vPool=mat2(0.92388,-0.38268,0.38268,0.92388)*(position.xz+vec2(2.6,1.));
      if (uv.y>1.) {
        float t=fract(waterTime*2.6+uv.x);
        transformed.y+=0.14*(4.*t*(1.-t)-0.53);
      }`);
    shader.fragmentShader=flow+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      if(vFlow.y<0.) {
        vec2 p=abs(vPool);
        float r=length(vec2(max(p.x,p.y)-1.184,min(p.x,p.y)));
        float wave=sin(63.*r-waterTime*11.);
        float foam=(0.62+0.38*wave)*exp(-r*6.);
        diffuseColor.rgb=mix(vec3(0.04,0.28,0.29),vec3(1.44),foam);
        diffuseColor.a=0.78;
      } else {
        float phase=vFlow.y*76.-waterTime*19.+vFlow.x*7.;
        float wave=sin(phase)+0.45*sin(phase*1.61);
        float glint=smoothstep(.44,1.35,wave);
        diffuseColor.a=vFlow.y>1.?.92:clamp(.72+.3*wave,.28,.97);
        diffuseColor.rgb*=1.4+.57*wave+glint;
        totalEmissiveRadiance+=vec3(.30,.39,.44)*glint;
      }`);
  };
  const mesh=new THREE.Mesh(g,material);
  mesh.name='fountain-water';
  mesh.matrixAutoUpdate=false;
  mesh.renderOrder=3;
  level.group.add(mesh);
}
