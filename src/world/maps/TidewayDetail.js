import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer, combineDetail, detailMaterial } from '../DetailLayer.js';
import { fanBank } from '../FanBank.js';
import { stationPaperwork } from './TidewayPrint.js';
import { pierFittings, platformFittings } from './TidewayPier.js';
import { gateOffset } from './TidewayFinish.js';

const silver = 0xb3c7cd, steel = 0x556a74, black = 0x111e29, ink = 0x08121c;
const cream = 0xf3e8cb, brass = 0xe4ac55, hot = 0xffefd0, blue = 0x176080;
const orange = 0xf97628, mint = 0x88ffff;
const sides = [-1, 1], halfPi = Math.PI / 2;
const face = side => side > 0 ? 0 : Math.PI;
const parkAngle = 0.544, stroke = 0.712, bladeStart = 0.427, bladeEnd = 1.267;

// One atlas draw handles signs, side glass and windshields. For a point
// within a blade's reach, invert its cosine stroke to find the last pass
// in either direction. Rain builds back up during the dwell at the stop.
function tramGlass(material, clock) {
  material.customProgramCacheKey = () => 'tideway-glass';
  material.onBeforeCompile = shader => {
    shader.uniforms.wipeTime = clock;
    shader.vertexShader = 'attribute float glass; varying vec3 pane;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `
        #include <begin_vertex>
        pane = vec3(abs(position.z - 21.5) - .32, position.y - 1.34, glass);
      `);
    shader.fragmentShader = 'uniform float wipeTime; varying vec3 pane;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        if (pane.z != 0.) {
          if (wipeTime < 0.) discard;
          float r = length(pane.xy);
          if (abs(pane.z) > 1.5 && r >= ${bladeStart} && r <= ${bladeEnd}) {
            float reach = (${parkAngle} - atan(pane.x, pane.y)) / ${stroke};
            if (reach >= 0. && reach <= 1.) {
              float outbound = acos(1. - 2. * reach) * (.86 / PI);
              float phase = mod(wipeTime + (pane.z < 0. ? .86 : 0.), 2.9);
              float inbound = 1.72 - outbound;
              float last = phase >= inbound ? inbound : phase >= outbound ? outbound : inbound - 2.9;
              diffuseColor.a *= .68 * smoothstep(.04, 1.6, phase - last);
            }
          }
        }
      `);
  };
}

// Keep paper and stains on a single blended draw. The little sheets have
// actual bends so the fold moves against the surface at grazing angles.
function stationInserts(level) {
  const { sheet, cells } = stationPaperwork();
  const pieces = [];
  const clock = { value: -1 };
  const put = (id, x, y, z, w, h, yaw = 0, { pitch = 0, roll = 0, curl = 0, mirror = false, crop, wipe } = {}) => {
    const [u, v, a, b] = cells[id];
    const [left, top, width, height] = crop || [0, 0, 1, 1];
    const g = new THREE.PlaneGeometry(w, h, curl ? 6 : 1);
    const { position, uv } = g.attributes;
    const glass = wipe ? Math.sign(x)*2 : id === 'drizzle' ? 1 : 0;
    g.setAttribute('glass', new THREE.Int8BufferAttribute(new Int8Array(position.count).fill(glass),1));
    for (let i = 0; i < uv.count; i++) {
      const t = uv.getX(i);
      if (curl) position.setZ(i, curl * (t * 2 - 1) ** 2);
      uv.setXY(i, (u + 3 + (left + (mirror ? 1-t : t)*width) * (a - 6)) / sheet.width,
        1 - (v + 3 + (top + (1 - uv.getY(i))*height) * (b - 6)) / sheet.height);
    }
    if (curl) g.computeVertexNormals();
    pieces.push(g.rotateZ(roll).rotateX(pitch).rotateY(yaw).translate(x, y, z));
  };
  put.clock = clock;
  put.flat = (id, x, y, z, w, h, yaw = 0, curl = 0) => put(id, x, y, z, w, h, yaw, { pitch: -halfPi, curl });
  put.finish = () => {
    const map = new THREE.CanvasTexture(sheet);
    map.anisotropy = 8;
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({
      name: 'tidewayPaper', map, emissiveMap: map, emissive: 0x656565,
      roughness: 0.85, transparent: true, depthWrite: false,
    });
    tramGlass(material,clock);
    const batch = new THREE.Mesh(mergeGeometries(pieces), material);
    batch.name = 'tideway-paper';
    batch.receiveShadow = true;
    batch.renderOrder = 2;
    batch.matrixAutoUpdate = false;
    level.group.add(batch);
  };
  return put;
}

// Cross-sections run from the foot to the rim, in local metres.
function turn(d, x, y, z, profile, color, kind = 'metal', segments = 16, aspect = 1) {
  const geom = new THREE.LatheGeometry(profile.map(([r,h]) => new THREE.Vector2(r,h)), segments);
  d.add(geom.scale(aspect, 1, 1).translate(x, y, z), color, kind);
}

// Project the same curved window profile onto the ferry and tram skins.
// Round the opening in the plane instead of beveling all the hidden edges.
function panel(d, x, y, z, w, h, r, color, kind, side) {
  const a = w / 2, b = h / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-a + r, -b);
  shape.lineTo(a-r,-b).quadraticCurveTo(a,-b,a,-b+r);
  shape.lineTo(a,b-r).quadraticCurveTo(a,b,a-r,b);
  shape.lineTo(-a+r,b).quadraticCurveTo(-a,b,-a,b-r);
  shape.lineTo(-a,-b+r).quadraticCurveTo(-a,-b,-a+r,-b);
  const g = new THREE.ShapeGeometry(shape, 3);
  if (side < 0) g.rotateY(Math.PI);
  d.add(g.translate(x,y,z), color, kind);
}

// A folded strip has a front, two returns and one visible end. Discard
// the buried back and far cap before the batch allocates its UV charts.
// Keep DetailLayer's shared BoxGeometry template untouched.
function channel(d, x, y, z, w, h, depth, yaw, overhead = false) {
  const g = d.box(x, y, z, w, h, depth, steel, 'metal', 0, yaw);
  const ix = g.index.array;
  const cap = overhead ? 18 : 12;
  g.setIndex([...ix.slice(0,12), ...ix.slice(cap,cap+6), ...ix.slice(24,30)]);
}

function tram(d, put, cx) {
  const z = 21.5;
  const number = cx > 0 ? 'unit0' : 'unit1';
  // Crown and side gutters wrap over the existing car body.
  d.box(cx, 3.27, z, 15.52, 0.32, 3.08, cream, 'paint', 0.155);
  for (const s of sides) {
    const end = cx + s * 7.74;
    // A thin laminated reflection behind the existing wiper blades.
    // Grade the upper sky reflection to the dark dashboard line.
    const screen = new THREE.PlaneGeometry(2.363,1.345,2,4);
    const tint = [];
    for(const color of [0x4c7381,0x7196a3,0x425769,0x26374a,0x273445]) {
      for(let i=0;i<3;i++) tint.push(...new THREE.Color(color).toArray());
    }
    screen.setAttribute('color',new THREE.Float32BufferAttribute(tint,3));
    d.add(screen.rotateY(s*halfPi).translate(end+s*0.056,1.955,z),0xffffff,'light');
    for (const k of sides) {
      // Shallow cabin bulkhead and glazed divider seen through the
      // windscreen. Keep back trim clear of the foreground wiper sweep.
      const back=end+s*0.057;
      d.box(back,2.126,z+k*0.361,0.001,0.617,0.463,0x233b50,'light');
      d.box(back+s*0.001,2.139,z+k*0.361,0.001,0.508,0.376,0x446278,'light');
      d.box(back+s*0.002,2.247,z+k*0.361,0.001,0.209,0.317,0x162939,'light');
      d.box(back+s*0.003,2.276,z+k*0.361,0.001,0.029,0.253,0xffcd8d,'light');
      d.box(back+s*0.002,2.159,z+k*0.618,0.001,0.661,0.028,0xf8c98a,'light');
      d.box(back+s*0.007,2.077,z+k*0.889,0.003,0.949,0.062,0x8cabb2,'light',0,0,k*0.374);
      d.box(back+s*0.007,2.107,z+k*0.791,0.003,0.883,0.021,0x6c8e9d,'light',0,0,k*0.374);
      d.box(end+s*0.061,2.472,z+k*0.56,0.005,0.043,0.764,0x6c8d96,'light',0,0,0.152*k);
      d.box(end+s*0.061,2.408,z+k*0.56,0.005,0.015,0.764,0x536975,'light',0,0,0.152*k);
    }
    // Cab instruments and seat silhouettes appear behind the windscreen
    // reflections. Offset these strips just behind the wiper hardware.
    const pane = end+s*0.067;
    for(const k of sides){
      d.box(pane,1.577,z+k*0.58,0.002,0.302,0.442,0x0e1925,'light');
      d.box(pane,1.803,z+k*0.58,0.002,0.147,0.373,0x233544,'light');
      d.box(pane,1.883,z+k*0.58,0.002,0.013,0.336,0x667788,'light');
      d.box(pane,1.49,z+k*0.999,0.002,0.048,0.343,0x667591,'light',0,0,0.137*k);
      for(let j=0;j<4;j++) d.box(pane+s*0.003,1.39,z+k*(0.236+0.074*j),
        0.002,0.026,0.043,j===0?0xd56a54:0x509e9b,'light');
    }
    d.box(pane+s*0.002,1.414,z,0.002,0.034,2.23,0x324b5b,'light');
    for (const k of sides) put('drizzle', end + s*0.075, 1.955, z + k*0.595, 1.136, 1.32,
      s*halfPi, { mirror: k > 0, wipe:true });
    // A numbered panel bridges the gap between the grille and wiper sill.
    d.box(end+s*0.019, 1.076, z, 0.102, 0.191, 0.462, steel, 'metal');
    put(number, end+s*0.074, 1.076, z, 0.38, 0.163, s*halfPi);
    put('inspect', end+s*0.078, 1.355, z+s*0.967, 0.242, 0.091, s*halfPi, { roll: -0.052 });
    put('spray', end+s*0.18, 0.392, z, 2.61, 0.217, s*halfPi, { mirror: s > 0 });
    // Nickel rings and recessed lenses around each pair of corner lamps.
    d.box(end + s * 0.055, 3.265, z, 0.28, 0.118, 2.7, steel, 'metal', 0.05);
    for (const k of sides) {
      const axis = end + s * 0.211;
      const head = z + k * 0.93;
      d.rod([axis-s*0.08,0.83,head], [axis,0.83,head], 0.167, black, 'metal', 16, 0.145);
      d.rod([axis,0.83,head], [axis+s*0.021,0.83,head], 0.138, silver, 'metal', 16);
      d.rod([axis+s*0.021,0.83,head], [axis+s*0.03,0.83,head], 0.103, hot, 'light', 16);
      d.pipe([[end,1.32,z+k*1.28],[end+s*0.118,1.25,z+k*1.3],
        [end+s*0.142,1.11,z+k*1.16],[end+s*0.142,1.08,z+k*0.68]], 0.027, silver);
    }
    const ac = cx + s * 4.85;
    d.box(ac,3.76,z,2.58,0.26,2.36,silver,'metal',0.11);
    for (const k of sides) {
      d.box(ac,3.69,z+k*1.185,2.24,0.21,0.035,black);
      for (let j=-7; j<=7; j++) channel(d,ac+j*0.14,3.69,z+k*1.215,0.061,0.19,0.059,face(k)+0.32,true);
      const insulator = cx + s * 1.3;
      d.rod([insulator,3.69,z+k*0.6],[insulator,4.06,z+k*0.6],0.064,black);
      for (let i=0;i<4;i++) d.rod([insulator,3.8+0.06*i,z+k*0.6],
        [insulator,3.83+0.06*i,z+k*0.6],0.111,cream,'paint',10,0.081);
    }
    d.rod([cx+s*1.38,4.7,z-0.46],[cx+s*1.38,4.7,z+0.46],0.061,brass);

    const near = z + s*1.54;
    for (const h of [1.277, 2.59]) d.box(cx,h,near,15.25,0.043,0.034,silver,'metal');
    for (const k of sides) {
      // The painted lower body stops 95 mm short of the door and wheel
      // reliefs. Keep the salt line behind their silhouettes on both sides.
      for (const offset of [1.535, 6.138]) {
        put('spray', cx+k*offset, 0.771, near-s*0.091, 3.063, 0.897, face(s), { mirror: s === k });
      }
      const hatch = cx + k*2.565;
      d.box(hatch, 0.87, near-s*0.086, 0.685, 0.428, 0.023, 0x461c2a, 'paint');
      d.box(hatch, 0.87, near-s*0.071, 0.657, 0.402, 0.018, 0xbf2950, 'paint');
      put('spray', hatch, 0.87, near-s*0.059, 0.651, 0.391, face(s), { mirror: k < 0 });
      put('inspect', hatch-k*0.128, 0.792, near-s*0.055, 0.248, 0.093, face(s), { roll: 0.025*k });
      d.box(hatch, 1.005, near-s*0.048, 0.182, 0.044, 0.041, ink, 'metal');
      d.box(hatch, 1.014, near-s*0.022, 0.165, 0.015, 0.025, silver, 'metal');
      put(number, cx+k*4.876, 0.904, near-s*0.085, 0.391, 0.225, face(s));
      for (let i=0; i<5; i++) {
        const x = cx + k*(0.77 + i*1.52);
        const door = i === 2;
        // A real mullion, grab rail and suspended hand straps stand proud of
        // the painted seats. The seal covers the edge of the metal shell.
        panel(d,x,1.95,near+s*0.009,1.4,1.28,0.148,ink,'paint',s);
        put('drizzle', x, 1.95, near+s*0.021, 1.243, 1.096, face(s), { mirror: (i % 2 === 1) === (k > 0) });
        d.box(x,2.373,near+s*0.032,1.31,0.036,0.027,silver,'metal');
        d.box(x,2.502,near+s*0.043,1.03,0.041,0.014,i%3===0?0xfad29f:0xffefcb,'light');
        d.box(x-0.73*k,1.944,near-0.04*s,0.058,1.261,0.227,black,'metal');
        d.box(x-.73*k,1.944,near+.078*s,.017,1.225,.012,steel,'metal');
        d.box(x-.73*k,3,near-.073*s,.014,.493,.027,steel,'metal');
        if (!door) {
          d.box(x,1.056,near-0.09*s,1.45,0.025,0.021,steel,'metal');
          // Seat the amber side marker in the lower body below each hatch.
          if (i === 1) {
            d.rod([hatch,0.438,near-0.106*s],[hatch,0.438,near-0.034*s],0.076,ink,'paint',9);
            d.rod([hatch,0.438,near-0.036*s],[hatch,0.438,near-0.023*s],0.058,0xffa549,'light',9);
          }
          for(const offset of [-0.27,0.21]) {
            const h=x+offset;
            d.box(h,2.286,near+s*0.047,0.031,0.183,0.018,0xc9af84,'light');
            // The car body hides the back. A punched strap keeps its
            // projected width and avoids 32 triangles per handle.
            const grip = new THREE.RingGeometry(0.054,0.078,20);
            if (s < 0) grip.rotateY(Math.PI);
            d.add(grip.translate(h,2.141,near+s*0.047),0xeec480,'light');
          }
          // Edge highlights and dark seat reveals in front of the printed cloth.
          for(const dx of [-0.407,0,0.407]) {
            d.box(x+dx,1.696,near+s*0.024,0.36,0.019,0.012,i%3===1?0xb06a68:0x6f97a0,'light');
            d.box(x+dx+0.19,1.552,near+s*0.024,0.015,0.289,0.013,black,'paint');
          }
          d.box(x,1.53,near+s*0.034,1.37,0.038,0.031,steel,'metal');
          continue;
        }
        for (const t of sides) {
          d.box(x+t*0.338,0.82,near+s*0.006,0.638,0.84,0.064,blue,'paint',0.028);
          put('spray', x+t*0.338, 0.82, near+s*0.041, 0.61, 0.806, face(s),
            { mirror: t > 0, crop: t === k ? [0,0.07,0.62,0.93] : undefined });
          d.box(x+t*0.338,0.81,near+s*0.05,0.51,0.33,0.04,black);
          for (let j=0;j<4;j++) d.box(x+t*0.338,0.7+j*0.073,near+s*0.076,0.46,0.037,0.045,steel,'metal',0,0,0.25*s);
          const u = x + t * 0.14;
          // Both handle bosses bite into a plate fixed across the glazing
          // bead. A rubbed patch of nickel shows through on the grip.
          d.box(u, 1.365, near+s*0.039, 0.121, 0.471, 0.037, steel, 'metal');
          put('spray', u, 1.365, near+s*0.061, 0.114, 0.459, face(s));
          for (const y of [1.206, 1.493]) {
            d.rod([u,y,near+s*0.042], [u,y,near+s*0.083], 0.047, brass, 'metal', 10, 0.037);
          }
          d.pipe([[u,1.2,near],[u,1.24,near+s*0.1],[u,1.46,near+s*0.1],[u,1.5,near]],0.024,brass,'metal',6,9);
          d.rod([u,1.299,near+s*0.111],[u,1.407,near+s*0.111],0.025,0xffdda1,'metal',9);
          for (const y of [0.534,1.127]) d.bolt(x+t*0.587,y,near+s*0.039,0.023,silver,0,0,s);
        }
        const button = x + s*0.392;
        for (const [start, depth, radius, tint, kind] of [[0.032,0.066,0.104,ink,'paint'],[0.066,0.073,0.082,0x82d79e,'light'],[0.073,0.084,0.064,steel,'metal']]) {
          d.rod([button,1.109,near+s*start],[button,1.109,near+s*depth],radius,tint,kind,16);
        }
        put('open', button, 1.106, near+s*0.087, 0.108, 0.055, face(s));
        put('clear', x-s*0.399, 1.109, near+s*0.047, 0.32, 0.163, face(s));
        put('inspect', x-s*0.432, 1.485, near+s*0.028, 0.219, 0.082, face(s), { roll: 0.038*k });
        d.box(x,1.46,near+s*0.061,0.061,2.3,0.052,brass,'metal');
        d.box(x,0.276,near+s*0.028,1.41,0.091,0.13,silver,'metal');
        d.box(x,0.323,near+s*0.043,1.36,0.016,0.11,brass);
        put('edge', x, 0.276, near+s*0.096, 1.372, 0.078, face(s));
        put.flat('spray', x, 0.334, near+s*0.045, 1.341, 0.102, face(s));
        for (const t of sides) {
          d.box(x+t*0.692,1.46,near+s*0.023,0.051,2.39,0.055,silver,'metal');
          d.box(x+t*0.693,1.3,near+s*0.059,0.033,0.27,0.028,0xfc9b44,'light');
        }
      }
      // A shallow wheel relief keeps the edge of the existing platform clear.
      for (const off of [1.91,5.39]) {
        const x = cx + k*off;
        for (const [depth,radius,color] of [[0,0.32,ink],[0.032,0.237,steel],[0.054,0.141,black],[0.071,0.088,silver]]) {
          d.rod([x,0.328,near+s*(depth-0.15)],[x,0.328,near+s*depth],radius,color,
            color===ink || color===black ? 'paint' : 'metal',14);
        }
        const arch = new THREE.RingGeometry(0.329, 0.392, 14, 1, 0, Math.PI);
        d.add(arch.rotateY(face(s)).translate(x,0.328,near+s*0.006), 0x4c4242, 'metal');
        for (let j = 0; j < 6; j++) {
          const a = j * Math.PI / 3;
          const lug = new THREE.CircleGeometry(0.032, 6);
          d.add(lug.rotateY(face(s)).translate(x+Math.sin(a)*0.18,0.328+Math.cos(a)*0.18,
            near+s*0.035),0x171b20,'metal');
        }
        put.flat('shadow', x, 0.006, near, 1.12, 0.505);
      }
      const vent = cx+k*6.59;
      d.box(vent,0.804,near,1.58,0.544,0.084,ink,'paint',0.04);
      for(let i=-2;i<=2;i++) d.box(vent,0.805+i*0.094,near+s*0.052,1.42,0.06,0.072,steel,'metal',0,0,0.28*s);
    }
  }
  d.rod([cx,5.66,z-0.72],[cx,5.66,z+0.72],0.05,brass);
}

function cafe(d, put) {
  const x = -7.3, z = 6.32;
  // Oak tambour frontage and a bullnose countertop with brass edge banding.
  for (let i=-25; i<=25; i++) d.box(x+i*0.104,0.53,z-1.08,0.078,0.66,0.055,
    [0xaa6b3f,0x865238,0xc8874d,0x915332][(i+25)%4],'wood');
  d.box(x,0.148,z-1.07,5.38,0.137,0.094,brass,'metal');
  d.box(x,1.157,z-1.13,5.41,0.064,0.108,brass,'metal',0.028);
  for (const s of sides) {
    put('spray', x+s*1.337, 0.147, z-1.121, 2.667, 0.127, Math.PI, { mirror: s < 0 });
    put('spray', x+s*1.337, 1.155, z-1.187, 2.667, 0.045, Math.PI, { mirror: s > 0 });
  }
  for (const k of sides) {
    const u = x+k*1.59, v=z-0.67;
    d.rod([u,2.772,v],[u,3.15,v],0.015,black);
    turn(d,u,2.492,v,[[0.24,0],[0.249,0.023],[0.224,0.056],[0.161,0.132],
      [0.095,0.163],[0.056,0.192],[0.056,0.254],[0.036,0.285],[0,0.285]],brass);
    d.rod([u,2.477,v],[u,2.497,v],0.232,hot,'light',18);
    d.add(new THREE.SphereGeometry(0.08,12,6).translate(u,2.495,v), hot, 'light');
  }
  // Dual espresso machine, drip tray, taps, steam wand, and ceramic stacks.
  const a = x-1.86;
  d.box(a,1.524,z,0.772,0.611,0.744,0xa3312b,'paint',0.068);
  d.box(a,1.664,z-0.368,0.808,0.261,0.197,silver,'metal',0.046);
  d.box(a,1.388,z-0.382,0.67,0.264,0.06,black);
  d.box(a,1.25,z-0.483,0.79,0.121,0.31,steel,'metal',0.047);
  for(let i=-6;i<=6;i++) d.box(a+0.052*i,1.318,z-0.501,0.013,0.008,0.212,silver,'metal');
  for(const t of sides) {
    const u = a+t*0.167;
    d.rod([u,1.48,z-0.459],[u,1.55,z-0.459],0.068,steel);
    d.rod([u,1.507,z-0.465],[u+t*0.073,1.505,z-0.676],0.021,ink);
    d.rod([u,1.474,z-0.459],[u,1.49,z-0.459],0.071,brass);
    for (const side of sides) d.rod([u+side*0.026,1.48,z-0.465],
      [u+side*0.03,1.447,z-0.482],0.011,silver,'metal',8);
    for(let j=-1;j<=1;j++) d.rod([u+j*0.075,1.65,z-0.465],[u+j*0.075,1.65,z-0.48],
      0.022,j===0?mint:black,j===0?'light':'paint',8);
    for(let j=0;j<3;j++) turn(d,u,1.826+j*0.067,z,
      [[0.048,0],[0.062,0.034],[0.07,0.09],[0.057,0.09],[0.046,0.045]],cream,'paint',12);
  }
  d.pipe([[a+0.365,1.63,z-0.431],[a+0.44,1.58,z-0.53],[a+0.45,1.44,z-0.56],
    [a+0.49,1.39,z-0.65]],0.013,silver);
  d.rod([a+0.488,1.4,z-0.64],[a+0.501,1.377,z-0.661],0.018,steel,'metal',8,0.009);
  put('spray', a, 1.664, z-0.471, 0.732, 0.209, Math.PI);
  put('roast', a-0.254, 1.236, z-0.643, 0.124, 0.043, Math.PI);
  // A demitasse under the second group and a little pressure gauge.
  const cup = a+0.167;
  turn(d,cup,1.322,z-0.49,[[0.041,0],[0.052,0.039],[0.06,0.09],[0.052,0.09],[0.047,0.068]],cream,'paint',14);
  d.rod([cup,1.386,z-0.49],[cup,1.396,z-0.49],0.05,0x5f2915,'paint',14);
  d.add(new THREE.TorusGeometry(0.027,0.007,5,10).translate(cup+0.059,1.372,z-0.49), cream);
  d.rod([a,1.675,z-0.45],[a,1.675,z-0.485],0.066,steel,'metal',18);
  d.rod([a,1.675,z-0.483],[a,1.675,z-0.491],0.054,cream,'paint',18);
  d.box(a-0.012,1.687,z-0.499,0.005,0.056,0.004,0xab3723,'paint',0,0,0,0.81);
  for (let j = -4; j <= 4; j++) {
    const r = j * 0.47;
    d.box(a+Math.sin(r)*0.042,1.675+Math.cos(r)*0.042,z-0.495,
      0.003,0.009,0.004,ink,'paint',0,0,0,-r);
  }
  const grinder = x+1.86;
  turn(d,grinder,1.505,z,[[0.151,0],[0.168,0.04],[0.13,0.13],[0.13,0.237],[0.149,0.25],[0.149,0.289],[0,0.289]],brass);
  turn(d,grinder,1.783,z,[[0.067,0],[0.159,0.156],[0.156,0.32],[0.141,0.352],[0,0.352]],0x542818,'glass');
  d.rod([grinder,2.131,z],[grinder,2.165,z],0.154,black);
  d.rod([grinder,1.669,z-0.095],[grinder,1.6,z-0.334],0.044,steel);
  // Coffee tins nest under the worktop light. The printed fronts share
  // the passenger information atlas. Shelf edges return to the back wall.
  for (const y of [2.239,2.681]) {
    d.box(-5.6,y,6.932,0.671,0.048,0.369,0x7f442e,'wood');
    d.box(-5.6,y-0.032,6.819,0.606,0.017,0.062,0xffca84,'light');
    for(const t of sides) {
      const u=-5.6+t*0.161;
      d.box(u,y+0.181,6.91,0.277,0.317,0.267,t>0?0x874831:0x344559,'paint',0.019);
      d.box(u,y+0.33,6.91,0.287,0.043,0.28,brass,'metal',0.015);
    }
  }
  for(const u of [-9.91,-4.907]) {
    for(let i=0;i<5;i++) d.box(u+0.046*i,2.163,5.253,0.035,1.875,0.063,0xa86c44,'wood');
  }
  d.box(x,3.085,z,4.677,0.032,1.814,0x482a22,'wood');
  for(const v of [-0.81,0.49]) d.box(x,3.063,z+v,4.425,0.021,0.042,0xffbd8c,'light');
  // A low tray of pastries keeps the menu readable from either approach.
  put.flat('shadow',x+0.157,1.182,z-0.62,1.363,0.87);
  put.flat('shadow',a,1.182,z-0.173,1.331,1.468);
  d.box(x+0.157,1.217,z-0.62,0.805,0.068,0.461,0xc78a46,'wood',0.03);
  for(const u of [-0.08,0.15,0.38]) for(const v of [-0.72,-0.522]) {
    const dx = x+u+Math.sin(u*31+v*12)*0.012;
    const glaze = new THREE.TorusGeometry(0.066,0.032,6,16).rotateX(halfPi);
    const p = glaze.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      p.setY(i,p.getY(i)+Math.sin(a*4+u*23)*0.004-Math.cos(a*9+v*21)*0.004);
    }
    glaze.computeVertexNormals();
    put.flat('shadow',dx,1.253,z+v,0.26,0.253);
    d.add(new THREE.TorusGeometry(0.066,0.037,7,16).rotateX(halfPi).translate(dx,1.284,z+v),0xbf6c2d);
    d.add(glaze.translate(dx,1.305,z+v),u<0?cream:u>0.3?0xdc758c:0x562b21);
  }
  for (let j = 0; j < 15; j++) {
    const a = j*2.431, r = 0.0024 + 0.003*Math.sin(j*42)**2;
    const dx = Math.cos(a)*0.108*Math.sin(j*8.433), dz = Math.sin(a*0.61)*0.084;
    const crumb = new THREE.IcosahedronGeometry(r,0).scale(1.46,0.78,1).rotateY(a);
    d.add(crumb.translate(x-0.381+dx,1.18+r*0.5,z-0.844+dz),j%3?0xbe874f:0xd9b882);
  }
  // The sleeve artwork wraps around the cup taper. The six positions
  // match the two trays of to-go drinks in the map builder.
  for (const t of sides) for (let i = 0; i < 3; i++) {
    const u = x + t*0.91 + i*0.185, v = z-0.65 + i%2*0.14;
    const yaw = Math.PI + Math.sin(i*3.82+t)*0.49, r = 0.061 + 0.018*0.077/(0.148+0.03*i);
    put.flat('shadow', u,1.182,v,0.247,0.237);
    put('roast',u+r*Math.sin(yaw),1.258,v+r*Math.cos(yaw),0.096,0.042,yaw,{ pitch: 0.1, curl: -0.02 });
  }
  put.flat('spill',-8.146,1.183,5.481,0.432,0.272,0.134);
  put.flat('spill',-6.343,1.183,5.661,0.401,0.299,0.914);
  put.flat('slip',-7.835,1.185,5.414,0.101,0.205,Math.PI+0.307,0.009);
  // Customer display, angled foot, strain relief and cord passing through
  // a grommet behind the terminal.
  const tx = -8.538, tz = 5.491, yaw = Math.PI - 0.285, pitch = -0.27;
  put.flat('shadow',tx,1.182,tz,0.481,0.384);
  d.box(tx,1.197,tz,0.258,0.034,0.205,black,'paint',0.016,yaw);
  d.box(tx,1.32,tz+0.024,0.069,0.233,0.076,steel,'metal',0,yaw,0.209);
  d.box(tx,1.477,tz,0.344,0.268,0.064,ink,'paint',0.026,yaw,pitch);
  put('order',tx+0.035*Math.sin(yaw),1.477-0.036*Math.sin(pitch),tz+0.035*Math.cos(yaw),
    0.303,0.227,yaw,{ pitch });
  d.pipe([[tx,1.414,tz+0.044],[tx+0.065,1.282,tz+0.107],[tx+0.055,1.19,tz+0.149],
    [tx-0.129,1.189,tz+0.281],[tx-0.159,1.179,tz+0.427]],0.007,ink,'paint',5,10);
  d.rod([tx-0.159,1.18,tz+0.427],[tx-0.159,1.19,tz+0.427],0.029,steel);
  for (const [i, a] of [0.46,0.359].entries()) d.box(-8.889+i*0.071,1.184,5.371,
    0.185,0.006,0.013,0xe3b678,'wood',0,a);
  put('flysheets',-4.628,2.126,6.255,0.632,0.948,halfPi);
}

// Keep one surface draw. Only the strip between quay and hull needs metre
// spacing, so the outermost row and columns stretch to the old sea bounds.
function harbour(level) {
  const water = new THREE.PlaneGeometry(96,14,96,14).rotateX(-halfPi).translate(0,0,-33);
  const { position, normal, uv } = water.attributes;
  const waves = new Float32Array(position.count*4);
  const anchors = [];
  for (let i=0; i<position.count; i++) {
    let x = position.getX(i), z = position.getZ(i);
    if (Math.abs(x)===48) x = Math.sign(x)*145;
    if (z===-40) z = -172;
    if (z===-30 && (Math.abs(x)===7 || Math.abs(x)===19)) anchors.push(i);
    position.setXYZ(i,x,-1,z);
    uv.setXY(i,x/6,-z/6);
    // Precompute the two crossing wave trains, including their slopes.
    const a = 0.8*x + 0.6*z, b = 0.44*x - 1.28*z;
    waves[4*i] = Math.sin(a); waves[4*i+1] = Math.cos(a);
    waves[4*i+2] = Math.sin(b); waves[4*i+3] = Math.cos(b);
  }
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  water.computeBoundingBox();
  water.boundingBox.expandByScalar(0.25);
  water.computeBoundingSphere();
  water.boundingSphere.radius += 0.25;
  const sea = new THREE.Mesh(water, new THREE.MeshStandardMaterial({
    name:'harbour', color:0x17445e, metalness:0.6, roughness:0.22,
    normalMap:level.mats.get('ground').normalMap, normalScale:new THREE.Vector2(0.3,0.12),
  }));
  sea.name = 'tideway-water';
  sea.receiveShadow = true;
  // The sea's enclosing sphere spans the entire terminal. Test the thin
  // surface envelope instead, including the highest crest, for every view.
  const bounds = new THREE.Box3();
  sea.intersectsFrustum = view => view.intersectsBox(bounds.copy(water.boundingBox).applyMatrix4(sea.matrixWorld));
  // The ferry's portholes aren't in the sky probe. Reflect the nearest
  // lamp at its actual height and hull offset, without another camera.
  // Keep the prop dirt shader off the open water.
  sea.material.userData.noUnify = true;
  sea.material.customProgramCacheKey = () => 'tideway-portholes';
  sea.material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      vec3 surface = cameraPosition - (vec4(vViewPosition, 0.0) * viewMatrix).xyz;
      vec3 bounce = transformDirectionByInverseViewMatrix(reflect(-vViewPosition, normal), viewMatrix);
      vec2 hit = surface.xz + bounce.xz * ((2.09 - surface.y) / max(0.08, bounce.y));
      float lampX = 2.2 * clamp(floor(hit.x / 2.2 + 0.5), -9.0, 9.0);
      float lampZ = -39.0 + 6.37 * sqrt(1.0 - lampX * lampX / (25.5 * 25.5));
      vec2 delta = (hit - vec2(lampX, lampZ)) * vec2(3.2, 1.6);
      float glint = exp2(-dot(delta, delta)) * smoothstep(0.08, 0.23, bounce.y);
      totalEmissiveRadiance += vec3(1.15, 0.66, 0.31) * glint;
    `);
  };

  // Yellow special marks sit off the pier. A rubber rubbing strake runs
  // around the float below the spar and its crossed daymark.
  const d = new DetailLayer(level);
  const yellow = 0xffbc18;
  turn(d,0,0,0,[[0.19,-0.56],[0.56,-0.17],[0.585,0.27],[0.518,0.39],
    [0.246,0.49],[0.123,0.77],[0.099,1.59],[0,1.59]],yellow,'paint');
  turn(d,0,0,0,[[0.58,0.15],[0.609,0.17],[0.609,0.24],[0.58,0.26]],black,'paint');
  turn(d,0,0,0,[[0.13,1.16],[0.126,1.31]],0xffe891,'paint');
  for (const k of sides) d.box(0,1.79,0,0.092,0.696,0.085,yellow,'paint',0,0,0,k*Math.PI/4);
  const marks = new THREE.InstancedMesh(combineDetail(d.batches.get('paint'),'paint'),
    detailMaterial(level,'paint'),anchors.length);
  marks.name = 'tideway-buoys';
  marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  marks.receiveShadow = true;
  const up = new THREE.Vector3(0,1,0), slope = new THREE.Vector3(), buoy = new THREE.Object3D();
  const update = (time, wind) => {
    // Deep-water dispersion, omega² = g |k|. Gusts raise the shorter chop.
    const chop = 0.038 + 0.009*(wind?.x ?? 0);
    const s = 0.112*Math.sin(3.132*time), c = 0.112*Math.cos(3.132*time);
    const u = chop*Math.sin(3.644*time), v = chop*Math.cos(3.644*time);
    for (let i=0, j=0; i<position.count; i++, j+=4) {
      const a = waves[j], b = waves[j+1], e = waves[j+2], f = waves[j+3];
      position.setY(i,-1 + a*c - b*s + e*v - f*u);
      const dx = b*c + a*s, dz = f*v + e*u;
      normal.setXYZ(i,-0.8*dx-0.44*dz,1,-0.6*dx+1.28*dz);
    }
    position.needsUpdate = normal.needsUpdate = true;
    for (let i=0;i<anchors.length;i++) {
      buoy.position.fromBufferAttribute(position,anchors[i]);
      slope.fromBufferAttribute(normal,anchors[i]).normalize();
      buoy.quaternion.setFromUnitVectors(up,slope);
      buoy.updateMatrix();
      marks.setMatrixAt(i,buoy.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
  };
  update(0);
  marks.computeBoundingSphere();
  marks.boundingSphere.radius += 0.8;
  const group = new THREE.Group();
  group.name = 'tideway-harbour';
  group.add(sea,marks);
  level.addMotion(group,update);
}

// Davits, rescue boats and boarding fenders sit outside the windbreak.
// The flattened hull and canopy share a keel axis but taper independently.
function pier(d) {
  for (const s of sides) {
    const x = s*10.3, z = -33.85;
    turn(d,x,3.085,z,[[0,0],[0.21,0.034],[0.54,0.164],[0.77,0.405],[0.84,0.59],[0.817,0.656],
      [0.7,0.665],[0,0.679]],orange,'paint',32,4.45);
    turn(d,x,3.64,z,[[0.844,0],[0.868,0.044],[0.863,0.124],[0.78,0.15]],black,'paint',32,4.45);
    turn(d,x,3.766,z,[[0.79,0],[0.691,0.143],[0.623,0.429],[0.519,0.64],[0.3,0.729],[0,0.754]],orange,'paint',32,4.39);
    for (let i=-2; i<=2; i++) {
      const u = x + i*0.723;
      const v = z+0.688*Math.sqrt(1-(i*0.26)**2);
      panel(d,u,4.116,v,0.59,0.381,0.108,cream,'paint',1);
      panel(d,u,4.116,v+0.01,0.51,0.322,0.089,black,'glass',1);
    }
    for(const k of sides) {
      const u = x + k*2.28;
      d.pipe([[u,5.83,-35.92],[u,6.49,-35.49],[u,6.56,-34.27],[u,6.16,z]],0.106,cream);
      d.rod([u,4.02,z],[u,6.17,z],0.028,steel,'metal',7);
      d.box(u,6.157,z,0.33,0.27,0.2,brass,'metal',0.064);
      d.pipe([[u,3.99,z-0.31],[u,3.57,z-0.726],[u,3.17,z],[u,3.57,z+0.71],[u,3.99,z+0.31]],
        0.065,cream,'paint',8,16);
    }
    // Winch head and mooring loops on the existing waterside posts.
    for (const u of [s*7,s*16,s*23]) {
      d.rod([u,0.026,-24.8],[u,0.143,-24.8],0.402,steel,'metal',16,0.354);
      for(const y of [0.316,0.368,0.42,0.472]) {
        d.add(new THREE.TorusGeometry(0.313,0.029,5,15).rotateX(halfPi).translate(u,y,-24.8),0xd49a62,'wood');
      }
      d.rod([u-0.392,0.963,-24.8],[u+0.392,0.963,-24.8],0.076,brass);
      d.rod([u,1.181,-24.8],[u,1.224,-24.8],0.25,steel);
      for(const k of sides) d.bolt(u+k*0.16,1.223,-24.8,0.037,silver,0,1,0);
    }
    // Cabling is clipped to the deck soffit, clear of both passages.
    for(const dz of [0.89,1.11]) d.rod([-9.91,2.51,-20+s*dz],[9.91,2.51,-20+s*dz],
      0.052,dz<1?orange:silver,'paint',8);
    for (let j=-4;j<=4;j++) {
      const u = j * 2.23;
      d.box(u,2.409,-20+s*1.176,0.081,0.077,0.85,steel,'metal');
      d.box(u,2.58125,-20+s*1.55,0.081,0.2675,0.079,steel,'metal');
      d.bolt(u,2.356,-20+s*1.55,0.045,brass,0,-1,0);
    }
  }
  for(const x of [-9,-5.2]) {
    for(let i=0;i<5;i++) turn(d,x,12+i*0.19,-39,[[1.87,0],[1.982,0.06],[1.98,0.086],[1.87,0.094]],steel,'metal',24,0.934);
  }
  // Radome and aerials above the pilothouse.
  turn(d,10.4,11.53,-39,[[0.56,0],[0.34,0.18],[0.34,0.68],[0.65,0.74],[0.65,0.85],[0,0.85]],silver);
  d.add(new THREE.SphereGeometry(0.716,16,12).translate(10.4,12.677,-39),cream);
  for(const x of [4.6,11.8]) d.rod([x,11.52,-38],[x,14.34,-38],0.052,steel,'metal',8,0.021);
}

// Rounded extractor cassette, curved grille and pitched impeller vanes.
// A single repeated assembly spans the upper panels of each ticket hall.
function extractor(d,mounts,x,y,z,s) {
  d.box(x,y,z,0.22,1.21,2.88,steel,'metal',0.109);
  d.box(x+0.1*s,y,z,0.069,1.063,2.714,ink,'paint',0.03);
  const u = x+0.141*s;
  for(const k of sides) {
    const v = z+0.66*k;
    mounts.push(new THREE.Matrix4().makeRotationY(s*halfPi).setPosition(u+0.037*s,y,v));
    d.rod([u,y,v],[u+s*0.092,y,v],0.111,steel,'metal',12,0.086);
    // The grille is fixed to the hub cap and the four mounting lugs.
    // Its back edge clears the rotating vanes by more than a centimetre.
    for (let i=0;i<4;i++) {
      const a = (i+0.5)*halfPi, dy = Math.cos(a), dz = Math.sin(a);
      // Start on the hub rim so the four spokes leave its centre clear.
      d.box(u+0.096*s,y+dy*0.252,v+dz*0.252,0.019,0.364,0.022,steel,'metal',0,0,a);
      d.rod([u-0.018*s,y+dy*0.433,v+dz*0.433],[u+0.096*s,y+dy*0.433,v+dz*0.433],
        0.027,silver,'metal',6);
    }
    for (const r of [0.21,0.332,0.433]) {
      // The inner bands are stamped steel. Only the thick outside lip
      // stands clear of the housing and needs a full turned profile.
      const g = r>0.4 ? new THREE.TorusGeometry(r,0.032,5,18)
        : new THREE.RingGeometry(r-0.014,r+0.014,18);
      d.add(g.rotateY(s*halfPi).translate(u+0.096*s,y,v),r>0.4?silver:steel,'metal');
    }
    for(const dy of [-0.41,0.41]) d.bolt(u,y+dy,v+Math.sign(dy)*0.422,0.038,brass,s,0,0);
  }
}

function ticketOffice(d, put) {
  // Continue the counter hood up to a flush enamel sign carrier.
  const x = -16.7;
  d.box(x,3.55,-4.075,4.12,1.036,1.348,black);
  d.box(x,4.083,-4.086,4.23,0.067,1.418,brass,'metal');
  d.box(x,3.047,-4.758,4.17,0.046,0.07,brass,'metal');
  for (const s of sides) {
    d.box(x+s*1.984,3.55,-4.745,0.091,0.97,0.063,steel,'metal');
    // Oak pilasters turn the ticket counter into the side walls.
    const end = x+s*2.594;
    d.box(end,2.24,-3.514,0.951,4.44,0.092,ink);
    for(let i=-2;i<=2;i++) d.box(end+i*0.171,2.251,-3.573,0.129,4.01,0.063,
      i%2 ? 0xa65c34 : 0xc78653,'wood');
    d.box(end,0.15,-3.563,0.953,0.264,0.119,steel,'metal');
    // Pass-through trays and card readers below the two windows.
    const c = x+s*0.966;
    d.box(c,1.193,-4.522,1.029,0.044,0.392,silver,'metal');
    d.box(c,1.212,-4.518,0.897,0.023,0.325,black);
    d.box(c+0.674*s,1.203,-4.61,0.206,0.065,0.215,ink);
    put.flat('tap',c+0.674*s,1.239,-4.61,0.189,0.189,Math.PI);
  }
  // A short soffit frames the roof trusses without sealing the room.
  d.box(-16.66,4.509,-4.172,6.377,0.143,1.959,steel,'metal');
  d.box(-16.66,4.427,-5.02,6.23,0.065,0.077,hot,'light');
  // End the return before the Pier 06 lightbox and its jamb.
  d.box(-13.779,4.497,-7.218,0.702,0.151,4.14,steel,'metal');
  d.box(-13.895,4.407,-7.218,0.103,0.057,3.94,hot,'light');
  d.box(-13.566,0.21,-7.161,0.138,0.377,5.214,steel,'metal');
  d.box(-13.574,0.419,-7.151,0.159,0.044,5.235,brass,'metal');
  for (const s of sides) {
    d.box(-13.563,2.073,-6.82+s*2.011,0.129,2.127,0.089,steel,'metal');
    d.box(-13.56,2.073+s*1.05,-6.82,0.135,0.061,3.919,steel,'metal');
  }
}

function entranceCases(d, put) {
  for (const s of sides) {
    // The platform windbreak is a two-sided route map. A lit bullnose
    // is visible even when approaching edge-on from the quay stairs.
    const x = -1.42*s, z = 11.55*s, accent = s < 0 ? mint : 0xff5486;
    d.box(x,0.284,z,0.531,0.537,2.739,steel,'metal');
    d.box(x,0.565,z,0.544,0.038,2.747,brass,'metal');
    d.box(x,3.467,z,0.545,0.555,2.743,black);
    d.box(x,1.862,12.919*s,0.503,3.713,0.131,steel,'metal');
    d.box(x,2.032,12.981*s,0.269,2.791,0.051,ink);
    d.box(x,2.032,13.013*s,0.097,2.596,0.029,accent,'light');
    for (const t of sides) {
      const u = x+t*0.229;
      d.box(u,1.924,z,0.065,2.227,2.227,black);
      d.box(u,3.186,z,0.15,0.055,2.411,accent,'light');
      d.box(x,1.927,z+1.195*t,0.575,2.669,0.095,silver,'metal');
      put('spray',x+t*0.27,0.283,z,2.612,0.499,t*halfPi,{mirror:s===t});
    }

    // A common sill and lintel connect the doors and departures display
    // on the long face of each forecourt.
    d.box(s*20.212,2.12,0,0.077,s < 0 ? 2.289 : 1.249,4.364,steel,'metal');
    d.box(s*20.214,5.291,0,0.152,0.236,19.931,steel,'metal');
    d.box(s*20.214,5.154,0,0.121,0.047,19.891,black);
    for (const [start, end] of (s < 0
      ? [[-9.98,-7.92],[-4.88,4.07],[7.73,9.98]]
      : [[-9.98,-7.73],[-4.07,9.98]])) {
      const mid = (start+end)/2, w = end-start;
      d.box(s*20.205,0.259,mid,0.096,0.492,w,steel,'metal');
      d.box(s*20.212,0.533,mid,0.106,0.046,w,brass,'metal');
      for (const t of sides) {
        const post = mid+t*(w/2-0.209);
        d.box(s*20.227,1.971,post,0.148,2.847,0.283,black);
        d.box(s*20.303,2.012,post,0.031,2.575,0.074,post < 0 ? mint : 0xff5486,'light');
      }
    }
    for (const t of sides) {
      const u = t*2.768;
      for (let j=-1;j<=1;j++) d.box(s*20.216,2.843,u+j*0.153,0.115,4.593,0.095,0xb47847,'wood');
    }
  }
}

function departureLobbies(d, put) {
  for (const s of sides) {
    // Finish the backdrop behind the lobby route diagrams. A clerestory
    // and paired rails separate the corrugated dado from the roof.
    d.box(40.557*s,4.009,0,0.098,2.286,24.99,0x234359,'glass');
    for (const h of [2.923,4.943]) d.box(40.508*s,h,0,0.103,0.136,24.97,steel,'metal');
    for (let z=-12;z<=12;z+=2) d.box(40.506*s,3.942,z,0.098,1.91,0.074,black);
    // The brass-edged kick plates wrap the central sign and finish at
    // the door guards. A shallow light tray caps the lettering.
    d.box(33.272*s,0.328,0,0.069,0.614,12.621,steel,'metal');
    d.box(33.288*s,0.646,0,0.082,0.044,12.63,brass,'metal');
    d.box(33.278*s,0.764,0,0.057,0.164,4.783,ink);
    d.box(33.347*s,3.219,0,0.227,0.094,4.733,black);
    d.box(33.41*s,3.165,0,0.082,0.029,4.285,hot,'light');
    for (const t of sides) {
      const z = 3.11*t;
      d.box(33.269*s,2.741,z,0.062,4.096,0.974,ink);
      for (let i=-2;i<=2;i++) d.box(33.306*s,2.749,z+i*0.184,0.077,4.135,0.131,
        i%2 ? 0xb06d44 : 0xc48956,'wood');
      d.box(33.281*s,4.75,4.365*t,0.079,0.226,4.02,steel,'metal');
      put('spray',33.311*s,0.326,4.354*t,3.712,0.567,s*halfPi,{mirror:s===t});
    }
  }
}

function clockHalls(d, put) {
  // A divided transom beneath the west hall lamp caps the back wall
  // of the ticket office. Keep the station roof visible above it.
  d.box(-16.66,4.982,-3.31,4.55,0.859,0.093,0x315169,'glass');
  d.box(-16.66,4.535,-3.28,6.26,0.093,0.398,steel,'metal');
  for (let i=-1;i<=1;i++) d.box(-16.66+i*1.157,4.986,-3.284,0.065,0.878,0.095,brass,'metal');
  // East baggage shutter. The rail, caution plate and split seals mark
  // this as a service bay, distinct from the illuminated arrivals arch.
  d.box(14.05,1.817,9.705,0.096,3.12,0.084,steel,'metal');
  d.box(14.05,1.208,9.693,3.721,0.158,0.075,brass,'metal');
  d.box(14.05,1.847,9.658,1.086,0.593,0.071,black);
  put('clear',14.05,1.847,9.616,1.004,0.502,Math.PI);
  for (const s of sides) {
    d.box(14.05+s*1.899,1.746,9.715,0.098,3.364,0.134,silver,'metal');
    // Brass corner posts close the saw cut where each angled storefront
    // meets the plaster. Recess the poster beside the reader.
    d.box(11.919*s,2.55,-1.278*s,0.153,4.36,0.146,steel,'metal');
    d.box(11.942*s,2.226,-1.203*s,0.069,3.22,0.038,brass,'metal');
    d.box(11.914*s,2.368,-0.08*s,0.099,1.579,1.103,steel,'metal');
    d.box(11.962*s,2.368,-0.08*s,0.038,1.531,1.055,ink);
    put('flysheets',11.986*s,2.368,-0.08*s,0.978,1.463,s*halfPi);
  }
}

// A brass relief of the harbour current wraps the check-in counters.
// The ceiling baffles and slatted kick panels use flat-sided extrusions.
function concourse(d, put) {
  // At player height only the top face of an inlaid strip is visible.
  // Discard the other five faces before the shared UV and material pass.
  const inlay = (x,y,z,w,depth,color,kind='paint') =>
    d.add(new THREE.PlaneGeometry(w,depth).rotateX(-halfPi).translate(x,y,z),color,kind);
  for(const s of sides) {
    const u=6.3*s,v=-s*2.25;
    for(const t of sides) {
      const near=v+t*0.675;
      d.box(u+s*2.24,0.21,near,2.57,0.36,0.075,black,'paint');
      for(let j=0;j<12;j++){
        const x=u+s*(1.08+0.211*j);
        const h=0.14+0.087*Math.sin(j*0.8)+0.135;
        d.box(x,0.416+h*0.5,near,0.106,h,0.034,j%2?0x218795:0x3399a8,'paint');
        d.box(x,0.43+h,near,0.106,0.028,0.039,brass,'metal');
      }
      // The lower rail sits on the steel plinth, clear of the printed panel.
      const side=u+t*0.733;
      for(const k of sides) {
        d.box(side,2.02,v+k*0.877,0.076,2.908,0.055,silver,'metal');
        d.box(side,2.02+k*1.487,v,0.076,0.066,1.809,silver,'metal');
      }
      for(let j=-3;j<=3;j++) d.box(side,5.087,v+j*0.292,0.116,1.512,0.064,0xb67648,'wood');
    }
    // Split-flap board enclosures, overhead service spine and a line of
    // recessed downlights follow the trusses on either side of the hall.
    for(let j=-9;j<=9;j++) {
      const x=j*2;
      for(let i=0;i<4;i++) d.box(x+0.115*i,5.36,s*4.73,0.063,0.226,1.14,
        i%2?0xb07849:0x895437,'wood');
      d.box(x+0.164,5.494,s*4.73,0.49,0.042,1.14,black);
      if(!(j%2)) d.box(x+0.166,5.247,s*4.73,0.44,0.041,0.075,0xffd3a6,'light');
    }
    for (const z of [4.24,5.08]) d.box(0,5.54,s*z,39.88,0.117,0.085,steel,'metal');
    for(const z of [-2.683,2.683]) {
      d.box(s*0.295,4.91,z,0.062,2.66,0.091,silver,'metal');
      for(let i=-3;i<=3;i++) d.bolt(s*0.329,4.91+i*0.392,z,0.029,brass,s,0,0);
    }
    // Ribbed thresholds sit below the illuminated guide at each doorway.
    for (const [x,z] of [[11.7,3.05],[19.54,-5.9]]) {
      for (const k of sides) inlay(s*x+k*0.18,0.0145,s*z,0.031,2.82,brass,'metal');
      for (let i=-4;i<=4;i++) {
        inlay(s*x,0.016,s*z+i*0.31,0.31,0.027,steel,'metal');
        inlay(s*x,0.016,s*z+i*0.31+0.078,0.31,0.027,steel,'metal');
      }
    }
    // Add return edges and stand-off brackets to platform sign boxes.
    for (const [x,y,w,t] of [[s>0?14.05:-15.6,4.24,3.83,-s],
      [-gateOffset*s,4.16,4.67,1], [-gateOffset*s,4.16,4.67,-1]]) {
      const z=s*10+t*0.235;
      d.box(x,y-0.53,z,w-0.066,0.061,0.14,steel,'metal');
      for (const k of sides) d.box(x+k*w/2,y,z,0.066,1.06,0.14,steel,'metal');
    }
    // A clerestory rail, timber jambs and card readers give both sides
    // of ticket control a finished edge.
    const wall = 11.7*s;
    d.box(wall,4.8,0,0.54,0.18,19.58,steel,'metal');
    for (const t of sides) {
      const x = wall + 0.205*t;
      d.box(x,4.549,0,0.072,0.066,19.5,s<0 ? 0xff3c77 : mint,'light');
      for (const [center, span] of [[-7.04,5.24], [-1.48,5.67], [7.19,4.92]]) {
        const z = center*s;
        d.box(x,0.44,z,0.081,0.84,span,ink);
        d.box(x,0.124,z,0.107,0.21,span+0.01,steel,'metal');
        d.box(x,0.882,z,0.086,0.045,span+0.012,brass,'metal');
        for (const k of sides) {
          const jamb = z + k*(span/2-0.18);
          for (let j=-1;j<=1;j++) d.box(x,2.665,jamb+j*0.109,0.087,3.49,0.074,0x995a37,'wood');
        }
      }
      d.box(x,3.289,3.05*s,0.123,0.064,3.2,steel,'metal');
      d.box(x+t*0.046,3.236,3.05*s,0.036,0.048,2.91,hot,'light');
      const reader = s*0.77;
      d.box(x,1.38,reader,0.131,0.62,0.44,steel,'metal');
      d.box(x+t*0.077,1.38,reader,0.04,0.543,0.374,black);
      put('tap', x+t*0.1,1.428,reader,0.314,0.314,t*halfPi);
      d.box(x+t*0.103,1.188,reader,0.024,0.032,0.228,mint,'light');
    }
    // The entry doors are framed with fluted timber panels, leaving the
    // centre of the ticket map and the self-service kiosks unobstructed.
    for(const t of sides) {
      for(let i=0;i<10;i++) {
        d.box(s*32.606,1.87,t*(1.291+i*0.129),0.148,2.546,0.088,i%2?0xa76138:0xbf8959,'wood');
      }
      for (const h of [0.571,3.159]) d.box(s*32.565,h,t*1.875,0.222,0.066,1.32,brass,'metal');
      const tx=s*31.16,tz=t*3.47;
      for(const q of sides) {
        inlay(tx,0.013,tz+q*0.69,2.35,0.039,brass,'metal');
        inlay(tx,0.0145,tz+q*0.618,2.35,0.063,0xc49155);
      }
      for(let j=0;j<7;j++) {
        inlay(tx+s*(0.92-j*0.184),0.017,tz,0.084,1.11,steel,'metal');
      }
      for(let j=0;j<4;j++) {
        inlay(tx-1.21*s,0.0195,tz+0.27*(j-1.5),0.073,0.139,mint,'light');
      }
      // Upper deck access panels and recessed rail brackets.
      for (const delta of [0,1]) {
        const px=s*(4.26+3.618*delta),pz=-20+2.226*t;
        for(const offset of [-0.217,0.217]) inlay(px,3.0155,pz+t*offset,3.434,0.032,steel,'metal');
        for(let i=-7;i<=7;i++) inlay(px+i*0.23,3.024,pz,0.168,0.371,black);
        for(let i=-2;i<=2;i++) inlay(px+i*0.61,3.031,pz,0.091,0.089,
          i===0?mint:brass,i===0?'light':'metal');
      }
    }
    // Directional service pipes and ribbing above the tram street.
    for (const y of [4.65,4.94]) d.rod([0,y,25.399],[40.7*s,y,25.399],0.1,steel,'metal',9);
    for (let j=0;j<7;j++) {
      const x=s*(j*6+3);
      d.box(x,3.235,25.502,0.297,6.32,0.283,silver,'metal');
      d.box(x,1.31,25.368,0.348,2.56,0.184,black,'paint');
      d.box(x,2.035,25.252,0.368,0.102,0.066,0xff5683,'light');
      for (const y of [4.65,4.94]) d.rod([x-0.061,y,25.399],[x+0.061,y,25.399],0.14,brass,'metal',9);
    }
  }
}

function waitingAreas(d, put, benches) {
  for (const { x, z, dir } of benches) {
    const yaw = face(dir);
    const exterior = Math.abs(z) > 10;
    const back = z - dir*0.279;
    put('spray', x,0.277,z+dir*0.424,3.067,0.472,yaw,{ mirror: x < 0 });
    put.flat('shadow',x,exterior?0.01:0.015,z+dir*0.225,4.331,1.334,yaw);
    for (const s of sides) {
      const a = x+s*1.559;
      // Continuous arm rail plugs into the steel cheek at both ends.
      d.pipe([[a,0.77,z-dir*0.331],[a,0.884,z-dir*0.29],[a,0.896,z+dir*0.237],
        [a,0.869,z+dir*0.318],[a,0.766,z+dir*0.339]],0.029,silver,'metal',6,8);
      d.box(a,0.793,z+dir*0.33,0.081,0.031,0.089,black);
    }
    for (let i = -2; i <= 2; i++) {
      const u = x+i*0.63;
      // Retain some newly replaced planks among the older split veneers.
      if ((i+Math.round(x))%3) {
        const crop = [[0.45,0.04,0.49,0.68],[0.17,0.08,0.75,0.92],[0.08,0,0.92,1],
          [0.29,0.01,0.69,0.69],[0,0.52,0.69,0.48]][i+2];
        put('spray',u,0.83,back,0.594,0.452,yaw,{ mirror: i < 0, crop });
        put('spray',u,0.602,z+dir*0.241,0.593,0.212,yaw,{ pitch:-halfPi, crop });
      }
      for (const side of sides) {
        const screw = new THREE.CircleGeometry(0.018,8);
        const y = 0.984 + side*0.006;
        d.add(screw.rotateY(yaw).translate(u+side*0.229,y,back+dir*0.004),silver,'metal');
      }
      channel(d,u,0.574,z+dir*0.35,0.593,0.027,0.018,yaw);
    }
  }
  // One passenger has left a worn weekender and a folded evening paper.
  const x = 6.924, z = 14.731;
  put.flat('shadow',x,0.603,z,0.88,0.61);
  d.box(x,0.774,z,0.562,0.348,0.347,0x85664b,'paint',0.086);
  d.box(x,0.941,z,0.403,0.022,0.027,black);
  d.box(x+0.167,0.959,z,0.051,0.021,0.034,brass,'metal');
  d.box(x+0.024,0.756,z+0.166,0.249,0.188,0.058,0x6f4b38,'paint',0.027);
  d.box(x+0.024,0.792,z+0.19,0.225,0.019,0.019,black);
  d.box(x-0.063,0.782,z+0.202,0.016,0.039,0.01,brass,'metal',0,0,0,-0.305);
  put('claim',x+0.049,0.736,z+0.198,0.132,0.038,0,{roll:-0.048});
  for (const k of sides) {
    const u = x+k*0.164;
    d.box(u,0.773,z,0.047,0.357,0.357,0x392822,'paint',0.021);
    d.box(u,0.859,z+0.18,0.058,0.048,0.018,brass,'metal');
    d.box(u,0.861,z+0.19,0.045,0.018,0.011,0x42362a);
    const v = z+k*0.126;
    d.pipe([[x-0.16,0.921,v],[x-0.124,1.039,v],[x-0.027,1.085,v-k*0.039],
      [x+0.115,1.058,v],[x+0.16,0.919,v]],0.014,0x34201a,'paint',6,11);
  }
  put.flat('shadow',7.592,0.604,z,0.778,0.577);
  d.box(7.591,0.607,z,0.486,0.014,0.389,0xb0a48e,'paint',0,-0.156);
  put.flat('paper',7.59,0.635,z,0.487,0.399,-0.162,-0.019);
  put.flat('slip',8.244,0.606,14.813,0.089,0.181,0.531,0.006);
  put.flat('shadow',8.476,0.603,14.647,0.289,0.271);
  turn(d,8.476,0.6,14.647,[[0.052,0],[0.075,0.176],[0.079,0.185],[0.069,0.185],[0.063,0.131]],cream,'paint',14);
  d.rod([8.476,0.727,14.647],[8.476,0.739,14.647],0.065,0x452218,'paint',12);
  turn(d,8.476,0.6,14.647,[[0.06,0.041],[0.071,0.122]],0xa82d3c,'paint',14);
  put('roast',8.476,0.683,14.717,0.086,0.035,0,{curl:-0.014,pitch:0.125});
  put.flat('spill',8.398,0.601,14.625,0.397,0.238,-0.277);
  // Scraps gather against shelter bases and at the ends of the queues.
  // Place each cluster on the local walking surface, including the tile lip.
  for (const [u,v,y,angle] of [[5.524,15.143,0.006,0.693],[-11.927,18.428,0.006,-0.373],
    [-1.223,15.955,0.006,1.782],[12.79,4.582,0.016,0.4],[-7.785,4.828,0.016,2.612],
    [-3.19,-4.304,0.016,-0.643],[31.91,2.472,0.006,1.511],[-30.836,-4.527,0.006,-1.279],
    [4.762,-12.91,0.013,-0.399],[-1.344,-20.568,0.013,1.122]]) {
    put.flat('shadow',u,y,v,0.438,0.292,angle);
    put.flat('slip',u,y+0.003,v,0.102,0.222,angle,0.014);
    put.flat('slip',u+0.217,y+0.004,v-0.107,0.082,0.146,angle-0.812,0.008);
    if (angle > 0) put.flat('paper',u-0.255,y+0.003,v+0.156,0.34,0.25,angle+0.114,0.009);
  }
}

function ticketMachine(d, put, s, z) {
  // The display and reader share the printed face's 384 x 640 grid.
  // Looking out from the machine, local +Z always points at the customer.
  const yaw = -s*halfPi, x = s*32.427;
  const right = u => z+s*(u-192)*1.02/384;
  const up = v => 1.9-(v-320)*1.7/640;
  const part = (u, v, depth, w, h, length, color, kind = 'metal') =>
    d.box(x-s*depth,up(v),right(u),length,h,w,color,kind);
  part(192,320,-0.063,1.081,1.774,0.126,steel);
  put('fare',x-s*0.003,1.9,z,1.02,1.7,yaw);
  part(192,177,0.039,1.05,0.034,0.113,silver);
  part(192,184,0.051,0.948,0.011,0.036,0xffe5bb,'light');
  for (const side of sides) {
    part(144+side*122,333,0.011,0.024,0.47,0.029,ink);
    part(144,333+side*89,0.01,0.671,0.022,0.028,black);
    part(192+side*195,325,0.006,0.029,1.759,0.059,silver);
    d.bolt(x-s*0.037,1.082,z+s*side*0.517,0.014,brass,-s,0,0);
  }
  part(322,300,0.016,0.219,0.029,0.04,black);
  part(322,301,0.043,0.173,0.007,0.023,0x7dd598,'light');
  part(296,512,0.024,0.287,0.278,0.053,steel);
  part(296,512,0.054,0.259,0.25,0.048,black,'paint');
  part(296,468,0.08,0.149,0.012,0.008,0x6bffd1,'light');
  put('tap',x-s*0.081,up(512),right(296),0.185,0.185,yaw);
  part(207,512,0.019,0.071,0.145,0.05,silver);
  part(207,512,0.041,0.011,0.111,0.015,ink);
  // Recessed ticket return and worn stainless lip beneath the panel.
  d.box(x+s*0.014,0.88,z,0.201,0.211,0.917,0x795334,'metal');
  d.box(x-s*0.086,0.878,z,0.037,0.144,0.807,black);
  d.box(x-s*0.113,0.834,z,0.099,0.057,0.824,silver,'metal');
  put('spray',x-s*0.166,0.834,z,0.809,0.052,yaw,{ mirror: z > 0 });
  put('spray',s*32.531,0.641,z,1.118,0.24,yaw,{ mirror: s < 0 });
  put.flat('shadow',s*32.391,0.005,z,1.452,0.756,yaw);
  if (z > 0 && s > 0) {
    put('repair',s*32.744,1.659,4.792,0.593,0.593,yaw,{ roll: -0.061, curl: 0.009 });
    put('edge',x-s*0.052,up(512),right(206),0.068,0.031,yaw,{ roll: -0.132 });
    put('flysheets',s*32.526,1.583,2.025,0.736,1.106,yaw,{ roll: 0.052 });
  }
}

// Both clock pointers and intermittent wiper arms rotate in a vertical plane.
// The same stepped strip works at both scales, one instance per pivot.
function rotatingArms(level,wipers,hands,clock) {
  const d = new DetailLayer(level);
  d.box(0,0.315,0,0.038,0.68,0.042,0xffffff);
  d.box(0,(bladeStart+bladeEnd)/2,0,0.055,bladeEnd-bladeStart,0.063,0xabb5bf);
  const g = combineDetail(d.batches.get('paint'),'paint');
  const arms = new THREE.InstancedMesh(g,detailMaterial(level,'paint'),wipers.length+hands.length);
  arms.name = 'tideway-wipers-and-clocks';
  arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  for (let i=0;i<arms.count;i++) arms.setColorAt(i,color.setHex(i<wipers.length?0x516270:0xff341a));
  const pivot = new THREE.Object3D();
  const update = time => {
    const wet = (level.conditions?.weather ?? 'rain') === 'rain';
    clock.value = wet ? time : -1;
    pivot.scale.setScalar(1);
    for (let i=0;i<wipers.length;i++) {
      const w = wipers[i];
      // Opposed arms sweep together. Stop short of the centre mullion and
      // park at the outer corners for the dwell and during dry weather.
      const phase = (time + (w.x<0 ? 0.86 : 0)) % 2.9;
      const sweep = wet && phase<1.72 ? 0.5-0.5*Math.cos(phase*Math.PI/0.86) : 0;
      pivot.position.copy(w);
      pivot.rotation.x = w.side*(parkAngle-stroke*sweep);
      pivot.updateMatrix();
      arms.setMatrixAt(i,pivot.matrix);
    }
    const second = Math.floor(time)+THREE.MathUtils.smoothstep(time%1,0.92,1);
    pivot.scale.setScalar(0.406);
    for (let i=0;i<hands.length;i++) {
      const hand = hands[i];
      pivot.position.copy(hand);
      pivot.rotation.x = -hand.side*second*Math.PI/30;
      pivot.updateMatrix();
      arms.setMatrixAt(wipers.length+i,pivot.matrix);
    }
    arms.instanceMatrix.needsUpdate = true;
  };
  update(0);
  arms.computeBoundingSphere();
  arms.boundingSphere.radius += 1;
  level.addMotion(arms,update);
}

function terminal(d, put, wipers) {
  const mounts = [], hands = [];
  for (const s of sides) {
    for (const k of sides) ticketMachine(d, put, s, k*3.47);
    // The lateral entrances have distinct overhead plant rooms.
    for(const mid of [0,-15.45,15.45]) {
      const x = s*32.624;
      extractor(d,mounts,x,4.487,mid,-s);
      for(const k of sides) {
        d.pipe([[x,4.521,mid+1.4*k],[x,4.53,mid+2.04*k],[x,4.48,mid+2.44*k],
          [x,3.78,mid+2.44*k]],0.148,silver,'metal',9,10);
        for(let i=0;i<3;i++) {
          const z = mid+k*(1.53+i*0.172);
          d.rod([x,4.527,z],[x,4.527,z+k*0.064],0.18,brass,'metal',10);
        }
      }
    }
    // Large brushed-steel conduits on the outside of the main roof stringers.
    for(const z of [5.56,6.03]) d.rod([-19.8,5.317,z*s],[19.8,5.317,z*s],0.191,silver,'metal',14);
    for(let j=-4;j<=4;j++) {
      const x = 4*j;
      d.box(x,5.074,s*5.79,0.122,0.063,1.28,steel,'metal');
      for(const z of [5.26,6.33]) d.box(x,5.36,z*s,0.073,0.55,0.082,brass,'metal');
    }
    // A two-sided station clock suspended just inside each arrival arch.
    const x = 15*s, y = 3.94;
    for (const z of [-0.225,0.225]) d.rod([x,y+0.59,z],[x,7.41,z],0.032,steel);
    d.rod([x-0.168,y,0],[x+0.168,y,0],0.71,black,'metal',32);
    for (const k of sides) {
      const ux = x+k*0.184;
      d.rod([x,y,0],[ux,y,0],0.611,cream,'light',32);
      const bezel = new THREE.TorusGeometry(0.659,0.062,7,32);
      d.add(bezel.rotateY(halfPi).translate(ux,y,0),brass,'metal');
      for (let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        d.box(ux+k*0.01,y+Math.cos(a)*0.518,Math.sin(a)*0.518,0.015,0.118,0.052,ink,'paint',0,0,a);
      }
      for(const [a,r,depth] of [[42*Math.PI/30,0.434,0.05],[7.7*Math.PI/6,0.3,0.017]]) {
        d.rod([ux+k*depth,y,0],[ux+k*depth,y+Math.cos(a)*r,-k*Math.sin(a)*r],0.016,black,'paint',6);
      }
      d.rod([ux,y,0],[ux+0.084*k,y,0],0.054,orange,'paint',10);
      hands.push({ x:ux+0.078*k, y, z:0, side:k });
    }
  }
  fanBank(d.level,'tideway-extractors',mounts,7,0.393,63);
  rotatingArms(d.level,wipers,hands,put.clock);
}

export function tidewayDetail(level, benches, wipers) {
  const d = new DetailLayer(level);
  const put = stationInserts(level);
  for(const s of sides) tram(d, put, 12.6*s);
  cafe(d, put);
  waitingAreas(d, put, benches);
  harbour(level);
  pier(d);
  pierFittings(d,put);
  platformFittings(d,put);
  ticketOffice(d,put);
  entranceCases(d,put);
  departureLobbies(d,put);
  clockHalls(d,put);
  concourse(d, put);
  terminal(d, put, wipers);
  d.finish();
  put.finish();
}
