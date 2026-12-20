// Paint and shape the signs once, before the level batches are merged. Keep all
// the artwork (including the folded edges and projecting controls) on its atlas.
import * as THREE from 'three';

function generator(seed) {
  let state = seed ^ 0x349f49d1;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// Use one small, periodic field for both pits and the broad patches of lost
// pigment around them. A different offset per plate breaks up adjacent pieces.
let patina;
function makeField() {
  const rand = generator(787);
  const field = new Float32Array(256 * 256);
  for (const step of [1, 4, 16, 32]) {
    const count = 256 / step, grid = Float32Array.from({length: count * count}, () => rand() - 0.5);
    for (let y = 0; y < 256; y++) {
      const i = (y / step | 0) * count, j = (i + count) % grid.length;
      const b = y % step / step;
      for (let x = 0; x < 256; x++) {
        const l = x / step | 0, r = (l + 1) % count, a = x % step / step;
        field[y * 256 + x] += (1-b) * (grid[i+l]*(1-a) + grid[i+r]*a) + b * (grid[j+l]*(1-a) + grid[j+r]*a);
      }
    }
  }
  return field;
}

function washer(ctx, x, y, r, brass, rand) {
  ctx.save();
  ctx.translate(x, y);
  // A dark gasket catches the water, with a raised lip and a recessed slot.
  const glow = ctx.createRadialGradient(0, r*0.4, 0, 0, r*0.4, r*2.8);
  glow.addColorStop(0, '#160f09fa'); glow.addColorStop(0.55, '#351c0c91'); glow.addColorStop(1, '#59240c00');
  ctx.fillStyle = glow; ctx.fillRect(-r*3, -r*3, r*6, r*7);
  const metal = ctx.createLinearGradient(-r, -r, r*0.5, r);
  [brass?'#ffe3a0':'#eeeece', brass?'#aa783d':'#9ea598','#292c2a','#777362']
    .forEach((col, i) => metal.addColorStop(i/3, col));
  ctx.fillStyle = metal;
  ctx.strokeStyle = '#161914'; ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.arc(0,0,r,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.rotate(rand()*Math.PI);
  ctx.fillStyle='#171910'; ctx.fillRect(-r*0.73,-r*0.15,1.46*r,r*0.33);
  ctx.fillStyle='#fffad174'; ctx.fillRect(-r*0.68,r*0.17,1.36*r,r*0.18);
  ctx.restore();
}

// Work in the caller's logical texels so that a double-density instrument face
// can use the same hardware, edge chips and screw runs as a route sign.
export function ageSign(ctx, x, y, w, h, seed, finish = 'enamel') {
  if (finish === 'clean') return cleanLightbox(ctx, x, y, w, h);
  const rand = generator(seed);
  const salt = finish === 'salt', wood = finish === 'wood', box = finish === 'lightbox';
  const glass = finish === 'glass' || box;
  const tape = finish === 'tape', fabric = finish === 'fabric', paper = finish === 'paper';
  const metal = !tape && !glass && !fabric && !paper && !wood;
  const scale = Math.min(1.4, Math.min(w,h)/128);
  ctx.save();
  ctx.translate(x,y); ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip();

  // No readback from the atlas. This temporary mask lays bare primer and
  // dark oxidised patches on the most exposed edges, leaving the legend clear.
  const mask = document.createElement('canvas');
  mask.width = w; mask.height = h;
  const c = mask.getContext('2d'), pixels = c.createImageData(w,h), data = pixels.data;
  const field = patina ??= makeField();
  const offset = rand()*65536 | 0, contrast = salt ? 1.32 : glass || paper ? 0.49 : 1;
  for (let j = 0, k = 0; j < h; j++) {
    const v = Math.min(j,h-1-j);
    for (let i = 0; i < w; i++, k+=4) {
      const n = field[(offset + j*256 + (i & 255)) & 65535];
      const broad = field[(offset + (j >> 1)*256 + (i >> 1) + 27238) & 65535];
      const grain = field[(offset + j*3519 + i*147) & 65535];
      const edge = Math.max(0,1 - Math.min(v,i,w-1-i)/(scale*12));
      const mottling = n*0.7 + broad*0.46 + grain*0.48;
      const abrasion = mottling + edge*(salt ? 1.08 : 0.79) + (tape ? 0.35 : 0);
      if ((metal || wood || tape) && abrasion > 1.34) {
        const bare = abrasion > 1.58;
        data[k] = bare ? (wood ? 168 : 188) : 86;
        data[k+1] = bare ? (wood ? 118 : 177) : 47;
        data[k+2] = bare ? (wood ? 68 : 155) : 28;
        data[k+3] = 175 + grain*72;
      } else {
        const pale = mottling > 0;
        data[k] = pale ? 228 : 23; data[k+1] = pale ? 211 : 21; data[k+2] = pale ? 177 : 20;
        data[k+3] = contrast * (Math.abs(mottling)*(fabric ? 58 : 43) + edge*26);
      }
    }
  }
  c.putImageData(pixels,0,0);
  ctx.drawImage(mask,0,0);
  if (fabric || paper) { ctx.restore(); return; }

  // Dirt under the top seam, a narrow polished return and the shadow cast
  // by the sill. Light boxes also have a weak oblique reflection in the glass.
  const wash = ctx.createLinearGradient(0,0,0,h);
  for (const [at, col] of [[0,'#0b100ee0'],[0.07,'#1013114d'],[0.29,'#ffffe715'],[0.82,'#25201b12'],[1,'#100c09a0']])
    wash.addColorStop(at,col);
  ctx.fillStyle = wash; ctx.fillRect(0,0,w,h);
  if (glass) {
    const glare = ctx.createLinearGradient(0,0,w,h*0.41);
    for (const [at, col] of [[0,'#abc6db00'],[0.26,'#b6d8f914'],[0.28,'#cdf1ff29'],[0.37,'#a4cdef0c'],[1,'#a7cfff00']])
      glare.addColorStop(at,col);
    ctx.fillStyle=glare; ctx.fillRect(0,0,w,h);
  }
  for (let j=0; j < (wood ? h*1.8 : glass ? 14 : 44); j++) {
    const u=rand()*w, v=rand()*h, span=wood ? rand()*190 : 2+rand()**3*50;
    ctx.beginPath(); ctx.moveTo(u,v); ctx.lineTo(u+span, v + (rand()-0.5)*(wood ? 1.7 : span*0.6));
    ctx.lineWidth=0.3+rand()*0.98;
    ctx.strokeStyle=rand()<0.57 ? '#1f160e4d' : '#e5d2a744'; ctx.stroke();
  }
  if (!tape) {
    ctx.strokeStyle='#f3f4db73'; ctx.lineWidth=1.1; ctx.strokeRect(4,4,w-8,h-8);
    ctx.strokeStyle='#0e0c09a1'; ctx.strokeRect(5.3,5.3,w-10.6,h-10.6);
  }
  if (box || salt) {
    // The lower lip gets struck when the facing is lifted for service.
    // A few adjacent clusters read as flaking paint even at walking distance.
    for (let i=0; i<(box?5:11); i++) {
      const u=rand()*w, v=(i%3 ? h-6 : 5) + (rand()-0.5)*3;
      for(let j=0;j<17;j++) {
        const x=u+rand()**2*24, y=v+rand()**2*(i%3?-6:6);
        ctx.fillStyle = salt?'#6e351fbd':'#13202b9a'; ctx.fillRect(x,y,1+rand()*3,1.7);
        ctx.fillStyle = '#ddd7b695'; ctx.fillRect(x,y+1.3,1+rand()*2,0.7);
      }
    }
  }
  if (metal || wood || box) {
    const margin = 5 + Math.min(1,scale)*7;
    for (const u of [margin,w-margin]) for (const v of [margin,h-margin]) {
      // Irregular downward staining concentrated around the fixings.
      const bottom=v+rand()*Math.min(h*0.78,salt ? 130 : 82);
      const streak=ctx.createLinearGradient(u,v,u,bottom);
      streak.addColorStop(0, box ? '#171e2659' : salt ? '#77300cda':'#57300b93'); streak.addColorStop(1,'#7c360800');
      ctx.fillStyle=streak;
      for(let i=0;i<12;i++) ctx.fillRect(u+(rand()-0.5)*9,v,0.4+rand()*1.2,(bottom-v)*(0.15+rand()));
      washer(ctx,u,v,Math.min(4,3.45*scale),wood,rand);
    }
  }
  ctx.restore();
}

// Opt-in finish for maintained indoor lightboxes: no wear, scratches or
// fixings. The diffuser is a little brighter at the centre, and the glazing
// carries one faint oblique sheen. The frame is geometry, not paint.
function cleanLightbox(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x,y); ctx.beginPath(); ctx.rect(0,0,w,h); ctx.clip();
  const lamp = ctx.createRadialGradient(w*0.5,h*0.5,0,w*0.5,h*0.5,Math.max(w,h)*0.6);
  lamp?.addColorStop?.(0,'#ffffff0c'); lamp?.addColorStop?.(1,'#00000014');
  if (lamp) { ctx.fillStyle = lamp; ctx.fillRect(0,0,w,h); }
  const sheen = ctx.createLinearGradient(0,0,w,h*0.5);
  for (const [at, col] of [[0,'#ffffff00'],[0.3,'#ffffff00'],[0.33,'#e8f4ff0d'],[0.4,'#ffffff00']])
    sheen?.addColorStop?.(at,col);
  if (sheen) { ctx.fillStyle = sheen; ctx.fillRect(0,0,w,h); }
  ctx.restore();
}

export function signMaterial(canvas, name, emission, roughness = 0.62) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // Let lamp and sky reflections cross the artwork. The dim backlight keeps
  // the primary routes legible in the shadow of a doorway.
  return new THREE.MeshStandardMaterial({ name, map, roughness, emissiveMap:map,
    emissive:0xffffff, emissiveIntensity:emission });
}

// The front is 9 mm proud of the mount. Return the sides into the existing
// back box, preserving the placement, clearances and UVs of the old inserts.
// Optional reliefs are rectangles [u,v,width,height,depth] in face UV space
// measured down from the top. Their textures stay aligned at any yaw.
export function signPanel(w, h, reliefs = []) {
  const pos=[], uv=[], index=[];
  const quad = (a,b,c,d) => {
    const n = pos.length/3;
    for (const [u,v,z] of [a,b,c,d]) {
      pos.push((u-0.5)*w,(0.5-v)*h,z);
      uv.push(u,1-v);
    }
    index.push(n,n+1,n+2,n,n+2,n+3);
  };
  const ring = (u,v,du,dv,z,inset=0) => {
    const left=u+inset/w, right=u+du-inset/w, top=v+inset/h, bottom=v+dv-inset/h;
    return [[left,top,z],[left,bottom,z],[right,bottom,z],[right,top,z]];
  };
  function join(a,b) {
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      quad(a[i],b[i],b[j],a[j]);
    }
  }
  const bevel = Math.min(0.009,h*0.037);
  const front = ring(0,0,1,1,0.009,bevel), lip = ring(0,0,1,1,0);
  quad(...front);
  join(front,lip);
  join(lip,ring(0,0,1,1,-Math.min(0.048,h*0.09)));
  for(const [u,v,du,dv,depth] of reliefs) {
    const top=ring(u,v,du,dv,0.009+depth,Math.min(0.006,depth*0.3));
    quad(...top);
    join(top,ring(u,v,du,dv,0.009));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}
