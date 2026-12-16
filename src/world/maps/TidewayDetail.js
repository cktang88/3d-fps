import * as THREE from 'three';
import { DetailLayer } from '../DetailLayer.js';

const silver = 0xb3c7cd, steel = 0x556a74, black = 0x111e29, ink = 0x08121c;
const cream = 0xf3e8cb, brass = 0xe4ac55, hot = 0xffefd0, blue = 0x176080;
const orange = 0xf97628, mint = 0x88ffff;
const sides = [-1, 1], halfPi = Math.PI / 2;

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

function tram(d, cx) {
  const z = 21.5;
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
      d.box(pane,1.584,z+k*0.58,0.002,0.316,0.442,0x0e1925,'light');
      d.box(pane,1.803,z+k*0.58,0.002,0.147,0.373,0x233544,'light');
      d.box(pane,1.883,z+k*0.58,0.002,0.013,0.336,0x667788,'light');
      d.box(pane,1.49,z+k*0.999,0.002,0.048,0.343,0x667591,'light',0,0,0.137*k);
      for(let j=0;j<4;j++) d.box(pane+s*0.003,1.39,z+k*(0.236+0.074*j),
        0.002,0.026,0.043,j===0?0xd56a54:0x509e9b,'light');
    }
    d.box(pane+s*0.002,1.414,z,0.002,0.034,2.23,0x324b5b,'light');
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
      for (let j=-7; j<=7; j++) d.box(ac+j*0.14,3.69,z+k*1.215,0.061,0.19,0.059,steel,'metal',0,0.32);
      const insulator = cx + s * 1.3;
      d.rod([insulator,3.69,z+k*0.6],[insulator,4.06,z+k*0.6],0.064,black);
      for (let i=0;i<4;i++) d.rod([insulator,3.8+0.06*i,z+k*0.6],
        [insulator,3.83+0.06*i,z+k*0.6],0.111,cream,'paint',10,0.081);
    }
    d.rod([cx+s*1.38,4.7,z-0.46],[cx+s*1.38,4.7,z+0.46],0.061,brass);

    const near = z + s*1.54;
    for (const h of [1.277, 2.59]) d.box(cx,h,near,15.25,0.043,0.034,silver,'metal');
    for (const k of sides) {
      for (let i=0; i<5; i++) {
        const x = cx + k*(0.77 + i*1.52);
        const door = i === 2;
        // A real mullion, grab rail and suspended hand straps stand proud of
        // the painted seats. The seal covers the edge of the metal shell.
        panel(d,x,1.95,near+s*0.009,1.4,1.28,0.148,ink,'paint',s);
        d.box(x,2.373,near+s*0.032,1.31,0.036,0.027,silver,'metal');
        d.box(x,2.502,near+s*0.043,1.03,0.026,0.014,i%3===0?0xf1c691:0xc5e2f3,'light');
        if (!door) {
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
            d.box(x+dx+0.19,1.552,near+s*0.024,0.015,0.289,0.013,black,'metal');
          }
          d.box(x,1.53,near+s*0.034,1.37,0.038,0.031,steel,'metal');
          continue;
        }
        for (const t of sides) {
          d.box(x+t*0.338,0.82,near+s*0.006,0.638,0.84,0.064,blue,'paint',0.028);
          d.box(x+t*0.338,0.81,near+s*0.05,0.51,0.33,0.04,black);
          for (let j=0;j<4;j++) d.box(x+t*0.338,0.7+j*0.073,near+s*0.076,0.46,0.037,0.045,steel,'metal',0,0,0.25*s);
          const u = x + t * 0.14;
          d.pipe([[u,1.2,near],[u,1.24,near+s*0.1],[u,1.46,near+s*0.1],[u,1.5,near]],0.024,brass,'metal',6,9);
        }
        d.box(x,1.46,near+s*0.061,0.061,2.3,0.052,brass,'metal');
        d.box(x,0.276,near+s*0.028,1.41,0.091,0.13,silver,'metal');
        d.box(x,0.323,near+s*0.043,1.36,0.016,0.11,brass);
        for (const t of sides) {
          d.box(x+t*0.692,1.46,near+s*0.023,0.051,2.39,0.055,silver,'metal');
          d.box(x+t*0.693,1.3,near+s*0.059,0.033,0.27,0.028,0xfc9b44,'light');
        }
      }
      // A shallow wheel relief keeps the edge of the existing platform clear.
      for (const off of [1.91,5.39]) {
        const x = cx + k*off;
        for (const [depth,radius,color] of [[0,0.32,ink],[0.032,0.237,steel],[0.054,0.141,black],[0.071,0.088,silver]]) {
          d.rod([x,0.328,near+s*(depth-0.15)],[x,0.328,near+s*depth],radius,color,'metal',14);
        }
      }
      const vent = cx+k*6.59;
      d.box(vent,0.804,near,1.58,0.544,0.084,ink,'paint',0.04);
      for(let i=-2;i<=2;i++) d.box(vent,0.805+i*0.094,near+s*0.052,1.42,0.06,0.072,steel,'metal',0,0,0.28*s);
    }
  }
  d.rod([cx,5.66,z-0.72],[cx,5.66,z+0.72],0.05,brass);
}

function cafe(d) {
  const x = -7.3, z = 6.32;
  // Oak tambour frontage and a bullnose countertop with brass edge banding.
  for (let i=-25; i<=25; i++) d.box(x+i*0.104,0.53,z-1.08,0.078,0.66,0.055,
    [0xaa6b3f,0x865238,0xc8874d,0x915332][(i+25)%4],'wood');
  d.box(x,0.148,z-1.07,5.38,0.137,0.094,brass,'metal');
  d.box(x,1.157,z-1.13,5.41,0.064,0.108,brass,'metal',0.028);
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
    for(let j=-1;j<=1;j++) d.rod([u+j*0.075,1.65,z-0.465],[u+j*0.075,1.65,z-0.48],
      0.022,j===0?mint:black,j===0?'light':'paint',8);
    for(let j=0;j<3;j++) turn(d,u,1.826+j*0.067,z,
      [[0.048,0],[0.062,0.034],[0.07,0.09],[0.057,0.09],[0.046,0.045]],cream,'paint',12);
  }
  d.pipe([[a+0.365,1.63,z-0.431],[a+0.44,1.58,z-0.53],[a+0.45,1.44,z-0.56],
    [a+0.49,1.39,z-0.65]],0.013,silver);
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
  d.box(x+0.157,1.217,z-0.62,0.805,0.068,0.461,0xc78a46,'wood',0.03);
  for(const u of [-0.08,0.15,0.38]) for(const v of [-0.72,-0.522]) {
    d.add(new THREE.TorusGeometry(0.066,0.037,7,16).rotateX(halfPi).translate(x+u,1.284,z+v),0xbf6c2d);
    d.add(new THREE.TorusGeometry(0.066,0.032,6,16).rotateX(halfPi).translate(x+u,1.305,z+v),u<0?cream:u>0.3?0xdc758c:0x562b21);
  }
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
      d.box(u,2.55,-20+s*1.55,0.081,0.33,0.079,steel,'metal');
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
function extractor(d,x,y,z,s) {
  d.box(x,y,z,0.22,1.21,2.88,steel,'metal',0.109);
  d.box(x+0.1*s,y,z,0.069,1.063,2.714,ink,'paint',0.03);
  const u = x+0.141*s;
  for(const k of sides) {
    const v = z+0.66*k;
    for(let i=0; i<7; i++) {
      const a = i * 2*Math.PI/7;
      const geom = new THREE.BoxGeometry(0.058,0.344,0.138);
      geom.rotateY(-0.42).translate(0,0.228,0).rotateX(a);
      d.add(geom.translate(u,y,v),silver,'metal');
    }
    d.rod([u,y,v],[u+s*0.092,y,v],0.111,steel,'metal',12,0.086);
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

// A brass relief of the harbour current wraps the check-in counters.
// The ceiling baffles and slatted kick panels use flat-sided extrusions.
function concourse(d) {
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
        d.box(x,0.416+h,near,0.106,0.028,0.039,brass,'metal');
      }
      // Capped grooves frame the illuminated pylon posters.
      const side=u+t*0.733;
      for(const k of sides) {
        d.box(side,1.93,v+k*0.877,0.076,3.15,0.055,silver,'metal');
        d.box(side,1.93+k*1.572,v,0.076,0.066,1.796,silver,'metal');
      }
      for(let j=-3;j<=3;j++) d.box(side,5.087,v+j*0.292,0.116,1.512,0.064,0xb67648,'wood');
    }
    // Split-flap board enclosures, overhead service spine and a line of
    // recessed downlights follow the trusses on either side of the hall.
    for(let j=-9;j<=9;j++) {
      const x=j*2;
      for(let i=0;i<4;i++) d.box(x+0.115*i,5.36,s*4.73,0.063,0.226,1.14,
        i%2?0xb07849:0x895437,'wood');
      d.box(x+0.164,5.478,s*4.73,0.49,0.042,1.14,black);
      if(!(j%2)) d.box(x+0.166,5.247,s*4.73,0.44,0.041,0.075,0xffd3a6,'light');
    }
    for (const z of [4.24,5.08]) d.box(0,5.54,s*z,39.88,0.117,0.085,steel,'metal');
    for(const z of [-2.683,2.683]) {
      d.box(s*0.295,4.91,z,0.062,2.66,0.091,silver,'metal');
      for(let i=-3;i<=3;i++) d.bolt(s*0.329,4.91+i*0.392,z,0.029,brass,s,0,0);
    }
    // Floor expansion joints and a continuous metal sill outline the central route.
    for (const z of [3.245,3.52]) inlay(0,0.0165,s*z,39.45,0.029,brass,'metal');
    for(let i=-9;i<=9;i++) {
      inlay(i*2,0.0195,s*3.39,0.027,0.28,steel,'metal');
      inlay(i*2+0.103,0.0195,s*3.39,0.027,0.28,steel,'metal');
    }
    // Add return edges and stand-off brackets to platform sign boxes.
    for(const x of [-14,0,14]) {
      const w=x?3.83:4.67, y=x?4.24:4.36, h=x?1.06:1.22;
      for(const t of sides) {
        const z=s*10+t*0.235;
        d.box(x,y-h*0.5,z,w,0.061,0.14,steel,'metal');
        d.box(x-w*0.5,y,z,0.066,h,0.14,steel,'metal');
        d.box(x+w*0.5,y,z,0.066,h,0.14,steel,'metal');
      }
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

function terminal(d) {
  for (const s of sides) {
    // Fluted kick panels and return strips around the staggered gates.
    for(const z of [-21.25,-8.75,8.75,21.25]) {
      for(let i=-9;i<=9;i++) {
        d.box(s*29.003,0.408,z+0.455*i,0.087,0.697,0.071,steel,'metal');
      }
      for(const k of sides) {
        const u = z+k*2.356;
        d.rod([s*28.964,1.325,u],[s*28.964,3.88,u],0.038,silver,'metal',7);
        d.rod([s*28.964,3.26,u],[s*28.964,3.49,u],0.057,brass,'metal',8);
      }
      d.box(s*28.99,0.123,z,0.11,0.135,8.36,silver,'metal');
      d.box(s*28.99,3.702,z,0.14,0.083,8.36,silver,'metal');
    }
    // The lateral entrances have distinct overhead plant rooms.
    for(const mid of [0,-15.45,15.45]) {
      const x = s*32.624;
      extractor(d,x,4.487,mid,-s);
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
      for(const [a,r] of [[42*Math.PI/30,0.434],[7.7*Math.PI/6,0.3]]) {
        d.rod([ux+k*0.034,y,0],[ux+k*0.034,y+Math.cos(a)*r,-k*Math.sin(a)*r],0.031,black,'paint',6);
      }
      d.rod([ux,y,0],[ux+0.084*k,y,0],0.054,orange,'paint',10);
    }
  }
}

export function tidewayDetail(level) {
  const d = new DetailLayer(level);
  for(const s of sides) tram(d, 12.6*s);
  cafe(d);
  pier(d);
  concourse(d);
  terminal(d);
  d.finish();
}
