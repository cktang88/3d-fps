import * as THREE from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { DetailLayer } from '../DetailLayer.js';

const half = Math.PI / 2, sides = [-1,1];
const cold = 0xa4b7c1, rust = 0xad4130, ink = 0x22313a, gold = 0xffb336;
const noise = new ImprovedNoise();

// Subdivide the mountain triangles in world space. Keep the original extrema:
// each shelf remains inside its baked visibility bounds. Shared vertices give
// each band a smooth normal field, with creases at changes of material.
export function sculpt(g, steps, amount, band=-1) {
  g.computeBoundingBox();
  const {min,max}=g.boundingBox, src=g.attributes.position;
  const v=[], ix=[], ids=new Map();
  function point(a,b,c,wa,wb,wc) {
    const x=(wa*src.getX(a)+wb*src.getX(b)+wc*src.getX(c))/steps;
    let y=(wa*src.getY(a)+wb*src.getY(b)+wc*src.getY(c))/steps;
    const z=(wa*src.getZ(a)+wb*src.getZ(b)+wc*src.getZ(c))/steps;
    const key=Math.round(x*1000)+','+Math.round(y*1000)+','+Math.round(z*1000);
    if(ids.has(key)) return ids.get(key);
    if (Math.max(wa,wb,wc)<steps) {
      const fold=noise.noise(x*0.15,y*0.13,z*0.16);
      const vein=noise.noise(x*0.39,y*0.36,z*0.34);
      // Join the three material bands at their original shared edge.
      // The middle band alternates triangles from the lower and upper ring.
      const summit=band===2;
      const t=(summit || a%6===0 ? wb : wb+wc)/steps;
      const taper=band<0 ? 1 : 4*t*(1-t);
      if (summit && t>0) {
        // Lift an asymmetric shoulder toward the crown. Snow caps vary from
        // long sloping ridges to broad rounded summits, with no point at the top.
        const exponent=3.45+1.42*Math.sin(x*0.46+z*0.27);
        y=max.y-(max.y-y)*Math.pow(1-t,exponent-1);
      }
      y=THREE.MathUtils.clamp(y+amount*taper*(fold+0.39*vein)*(summit?0.36:0.72),min.y,max.y);
    }
    const id=v.length/3;
    ids.set(key,id); v.push(x,y,z);
    return id;
  }
  for(let i=0;i<src.count;i+=3) {
    const vertex=(r,c)=>point(i,i+1,i+2,steps-r-c,r,c);
    for(let a=0;a<steps;a++) for(let b=0;b<steps-a;b++) {
      const u=vertex(a+1,b), w=vertex(a,b+1);
      ix.push(vertex(a,b),u,w);
      if(a+b+1<steps) ix.push(u,vertex(a+1,b+1),w);
    }
  }
  const geom=new THREE.BufferGeometry();
  geom.setAttribute('position',new THREE.Float32BufferAttribute(v,3));
  geom.setIndex(ix);
  geom.computeVertexNormals();
  return geom;
}

function glacier(d) {
  // Folded strata run across vertical runoff near the foot of the ice cliff.
  // Keep the base within the plinth. Let the ice overhang only above the walk
  // and fade the overhang beside the two higher, accessible shelves.
  const low = new THREE.Color(0x386889), high = new THREE.Color(0xf2f9fc);
  const col = new THREE.Color();
  for(const s of sides) {
    const nx=s<0 ? 336 : 136, ny=s<0 ? 35 : 17;
    const g=new THREE.PlaneGeometry(90,1,nx,ny);
    const pos=g.attributes.position, colors=[];
    for(let i=0;i<pos.count;i++) {
      const x=pos.getX(i), f=pos.getY(i)+0.5;
      const ridge=noise.noise(x*0.15,21.5,s*3.14);
      const y=2.64+f*(7.56+1.32*ridge+0.59*noise.noise(x*0.74,3.1,s*1.27));
      // Inclined seams follow folds in the ice. Sample the seam at two
      // scales so a narrow blue cleft interrupts the broader fluted face.
      const u=x+0.25*y+0.83*ridge+0.37*noise.noise(x*0.41,y*0.53,s);
      const melt=noise.noise(u*1.31,y*0.19,s*1.24);
      const strat=noise.noise(x*0.19,y*2.1+ridge*2,s*1.78);
      const cut=Math.abs(noise.noise(u*0.38,y*0.125,s*3.23));
      const cleft=1-THREE.MathUtils.smoothstep(cut,0.02,0.23);
      const cap=THREE.MathUtils.smoothstep(f+0.1*melt,0.8,0.985);
      const shelf=s<0 ? 1-THREE.MathUtils.smoothstep(Math.abs(Math.abs(x)-16),5,7) : 0;
      const room=THREE.MathUtils.smoothstep(y,2.74+4.5*shelf,4.7+4.5*shelf);
      const depth=0.51+0.39*melt+0.41*cut-0.34*cleft+0.12*strat;
      const z=33.42-room*THREE.MathUtils.clamp(depth,0.045,1.14);
      pos.setXYZ(i,-x*s,y,s*z);
      const tone=0.4+melt*0.27+strat*0.36+0.65*cap+0.4*cut-0.32*cleft;
      col.copy(low).lerp(high,THREE.MathUtils.clamp(tone,0,1));
      colors.push(col.r,col.g,col.b);
    }
    g.computeVertexNormals();
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    d.add(g,0xffffff,'stone');
    for(let i=-8;i<=8;i++) {
      const x=i*5, n=noise.noise(i*1.46,0.21,s*7.13);
      const drift=new THREE.SphereGeometry(1,9,5,0,Math.PI*2,0,half);
      drift.scale(3.7+0.94*n,0.29+n*0.21,0.32).translate(x,-0.008,33.31*s);
      d.add(drift,0xd5e2e4,'stone');
    }
  }
}

class Winding extends THREE.Curve {
  getPoint(t,out=new THREE.Vector3()) {
    const a=t*Math.PI*40;
    return out.set(t*2.78-1.39,Math.cos(a)*0.735,Math.sin(a)*0.735);
  }
}

function footpaths(d) {
  // Boot marks curve between access points, with interrupted heel and sole
  // prints. Keep the relief below the height of a tread.
  for(const [x,z,angle,count] of [[-11,-15,0.13,31],[-16,-25.68,-1.54,47],[0,-9,0.12,27],[5,-26,-1.16,26]]) {
    for(let i=0;i<count;i++) {
      const side=i%2 ? 1 : -1;
      const k=noise.noise(i*1.43,x*1.72,z*0.83);
      if(k>0.41) continue;
      const u=0.123*side+0.38*Math.sin(i*0.37);
      const px=x+u*Math.cos(angle)-i*0.65*Math.sin(angle);
      const pz=z-u*Math.sin(angle)-i*0.65*Math.cos(angle);
      const yaw=angle+0.13*side+0.33*k;
      const pressure=k>0.14 ? 0xb1c0c4 : k<0 ? 0x778d96 : 0x90a8b6;
      for(const offset of [-0.091,0.069]) {
        const g=new THREE.CircleGeometry(1,9);
        g.scale(0.074+k*0.013,offset<0 ? 0.061 : 0.092,1);
        const colors=new Float32Array(3*g.attributes.position.count);
        new THREE.Color(pressure).toArray(colors,0);
        const edge=new THREE.Color(0xd3e0e5);
        for(let j=1;j<g.attributes.position.count;j++) edge.toArray(colors,3*j);
        g.setAttribute('color',new THREE.BufferAttribute(colors,3));
        d.add(g.rotateX(-half).rotateY(yaw).translate(px-offset*Math.sin(yaw),0.005,pz-offset*Math.cos(yaw)),0xffffff,'stone');
      }
    }
  }
  // Shallow drifts around the pads and stair feet.
  for(const [x,z] of [[4.2,-17.32],[-4.2,-17.32],[9.9,-24.68],[-9.9,-24.68],
    [15.2,-26.85],[-15.2,-26.85],[18.2,-18.13],[-18.2,-18.13]]) {
    for(const s of sides) {
      const g=new THREE.SphereGeometry(1,9,4,0,Math.PI*2,0,half);
      g.scale(1.09+0.2*s,0.113+0.04*s,0.46).translate(x+s*0.53,-0.009,z+0.22*s);
      d.add(g,0xb5cbd7,'stone');
    }
  }
}

function drums(d) {
  const wire = new THREE.TubeGeometry(new Winding(),320,0.061,6);
  const yardWire = new THREE.TubeGeometry(new Winding(),220,0.061,4);
  for (const [x,z] of [[-6,18],[5.2,25.82],[-27.5,-9.8],[27.5,9.8],[-24,-15.44],[24,-15.44]]) {
    d.add((z>17 ? wire : yardWire).clone().translate(x,2.18,z),0x87939d,'metal');
    for (const s of sides) {
      const u=x+1.62*s, v=x+2.12*s;
      const ring=(cx,y,cz,r,rr,tint)=>{
        const g=new THREE.TorusGeometry(r,rr,4,r>0.6?24:14);
        d.add(g.rotateY(half).translate(cx,y,cz),tint,'metal');
      };
      ring(u,2.18,z,0.925,0.087,gold);
      ring(v+0.026*s,2.18,z,0.474,0.033,cold);
      ring(v+0.153*s,2.18,z,0.139,0.018,gold);
      for (let k=0;k<10;k++) {
        const a=k*0.2*Math.PI;
        d.box(u+s*0.143,2.18+Math.cos(a)*0.687,z+Math.sin(a)*0.687,0.078,0.45,0.084,cold,'metal',0,0,a);
      }
      for (const t of sides) {
        const q=z+0.836*t;
        d.box(v,1,q,0.26,1.35,0.21,ink,'metal',0.037);
        d.bolt(v+s*0.13,1.39,q,0.058,cold,s,0,0);
        d.bolt(v+s*0.13,0.56,q,0.058,cold,s,0,0);
      }
      d.box(x+s*1.99,1.89,z,0.32,0.56,1.33,rust,'paint',0.056);
      d.box(x+s*1.99,1.6,z,0.436,0.12,1.48,cold,'metal',0.027);
      const face=z+1.064*s;
      d.pipe([[x-1.85,1.4,face],[x-1.83,0.94,face+0.04*s],[x-1.65,0.62,face+0.08*s],
        [x-1.33,0.69,face+0.06*s],[x-1.29,1.4,face]],0.047,ink,'metal',6,11);
      d.rod([x-1.85,1.28,face],[x-1.85,1.49,face],0.083,gold,'metal',8);
      d.rod([x-1.29,1.28,face],[x-1.29,1.49,face],0.083,cold,'metal',8);
      d.box(x,0.29,face,4.25,0.082,0.063,cold,'metal');
    }
  }
}

function ribs(d) {
  for(const t of sides) for(const s of sides) {
    const z=t*8.5;
    for(const i of [3.6,8.4,13.2,18]) {
      const x=i*s;
      for(const j of sides) {
        const u=x+0.405*j;
        d.box(u,1.99,z,0.143,3.62,1.22,0xd45c40,'paint');
        d.box(u,0.26,z,0.247,0.39,1.35,ink,'metal');
        for(const y of [1,2.34,3.56]) {
          d.box(x+0.51*j,y,z,0.068,0.24,0.47,0x69828d,'metal');
          for(const k of sides)d.bolt(x+0.548*j,y,z+k*0.158,0.057,cold,j,0,0);
        }
      }
      d.box(x,0.18,z,1.34,0.33,1.46,0x414d52,'metal');
      d.box(x,3.82,z,1.02,0.12,1.31,gold);
      d.rod([x+0.42*s,3.83,z],[x+0.42*s,7.52,t*10.38],0.078,ink,'metal',6);
      d.rod([x+0.42*s,7.52,t*10.38],[x+0.42*s,10.76,t*10.88],0.078,ink,'metal',6);
    }
  }
  for(const s of sides) {
    const x=11.9*s, z=-7*s-1.6;
    d.box(x,7.88,z,0.61,0.74,0.79,gold,'paint',0.077);
    d.rod([x-0.34,7.88,z],[x+0.34,7.88,z],0.255,ink,'metal',12);
    for(const t of sides) {
      d.bolt(x+t*0.35,7.88,z,0.13,cold,t,0,0);
      d.box(x,8.14,z+t*0.4,0.49,0.085,0.06,ink);
    }
    d.rod([x,7.72,z],[x,7.27,z],0.102,cold,'metal');
    d.pipe([[x,7.36,z],[x,7.14,z],[x-0.24,6.9,z],[x-0.2,6.61,z],[x+0.16,6.6,z],[x+0.3,6.89,z]],0.086,gold,'paint',8,17);
  }
}

function serviceDoors(d) {
  for(const s of sides) {
    const x=-3+17*s;
    for (const side of sides) {
      const f=x+0.24*side;
      d.box(f,4.32,22,0.38,0.26,5.56,0x959faa,'metal');
      d.box(f,4.67,22,0.61,0.115,5.91,0x135372,'paint');
      for(const t of sides) {
        const q=22+2.67*t;
        d.box(f,2.12,q,0.36,4.23,0.27,ink,'metal');
        d.box(f,0.81,q,0.42,1.61,0.37,gold,'paint',0.028);
        for(const y of [0.55,1.01,1.47]) d.box(f,y,q,0.435,0.084,0.379,ink);
        d.rod([f,4.27,q],[f+0.52*side,4.6,q],0.065,cold,'metal',8);
        d.box(f,4.13,22+t*1.82,0.12,0.09,0.57,0xffc79d,'light');
      }
      d.pipe([[f,0.1,18.6],[f,4.88,18.6],[f,5.97,18.6],[f,6.23,19.6],[f,6.23,29.7]],0.08,cold,'metal',8,14);
      d.box(f,1.54,18.58,0.28,0.68,0.53,0x5e757f,'metal',0.043);
    }
    for(const z of [-27,-13.5,0,13.5,27]) {
      const f=36.2*s;
      d.box(f,4.4,z,0.5,0.32,4.48,ink,'metal');
      d.box(f,4.64,z,1.18,0.116,4.88,0xc3d1d4);
      d.box(f-s*0.23,4.33,z,0.12,0.118,1.31,0xffcd91,'light');
      for(const t of sides) {
        const q=z+t*2.09;
        d.rod([f,3.89,q],[f-0.49*s,4.61,q],0.061,cold,'metal',8);
        d.box(f,1.41,q,0.36,2.8,0.199,ink,'metal');
        d.box(f,1.79,q,0.398,0.17,0.23,gold);
      }
    }
  }
}

export function dressKeel(level) {
  const d=new DetailLayer(level);
  glacier(d);
  footpaths(d);
  drums(d);
  ribs(d);
  serviceDoors(d);
  d.finish();
}
