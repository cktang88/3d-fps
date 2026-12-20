import { stationAngles } from './TidewayService.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer, combineDetail, detailMaterial } from '../DetailLayer.js';
import { fareKeys, stationPaperwork } from './TidewayPrint.js';
import { pierFittings, platformFittings } from './TidewayPier.js';
import { raiseDetail, stopFloor } from './TidewayFinish.js';
import { seaMaterial } from './TidewayHarbour.js';
import { exteriorSeats } from './TidewayStreet.js';

const silver = 0xb3c7cd, steel = 0x556a74, black = 0x111e29, ink = 0x08121c;
const cream = 0xf3e8cb, brass = 0xe4ac55, hot = 0xffefd0, blue = 0x176080;
const orange = 0xf97628, mint = 0x88ffff;
const sides = [-1, 1], halfPi = Math.PI / 2;
const face = side => side > 0 ? 0 : Math.PI;
// Wipers park upright beside the A-pillars and sweep in towards the centre.
const parkAngle = 0.02, stroke = 0.95, bladeStart = 0.34, bladeEnd = 1.13, pivotZ = 1.0, pivotY = 1.34;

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
        pane = vec3(abs(position.z - 21.5) - ${pivotZ.toFixed(2)}, position.y - ${pivotY.toFixed(2)}, glass);
      `);
    shader.fragmentShader = 'uniform float wipeTime; varying vec3 pane;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        #include <map_fragment>
        // Only the LCD is powered. Its ticket menu occupies 232 by
        // 169 pixels from the top left of the station sheet. The
        // unlit machine has a solid blanking plate over this area.
        #ifdef USE_MAP
          vec2 printPx = vec2(vMapUv.x, 1.0-vMapUv.y) * 1024.0;
          bool screen = all(lessThan(abs(printPx - vec2(144.,333.5)), vec2(116.,84.5)));
          if (screen) totalEmissiveRadiance = diffuseColor.rgb * .16;
        #endif
        if (pane.z != 0.) {
          // Retain the weak glint at the edge of the wet glass.
          totalEmissiveRadiance = diffuseColor.rgb * .10;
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
  const put = (id, x, y, z, w, h, yaw = 0, { pitch = 0, roll = 0, shearY = 0, curl = 0, mirror = false, crop, wipe } = {}) => {
    const [u, v, a, b] = cells[id];
    const [left, top, width, height] = crop || [0, 0, 1, 1];
    const g = new THREE.PlaneGeometry(w, h, curl ? 6 : 1);
    const { position, uv } = g.attributes;
    const glass = wipe ? Math.sign(x)*2 : id === 'drizzle' ? 1 : 0;
    g.setAttribute('glass', new THREE.Int8BufferAttribute(new Int8Array(position.count).fill(glass),1));
    for (let i = 0; i < uv.count; i++) {
      const t = uv.getX(i);
      // A ramp window needs plumb end cuts even as its sill slopes.
      if (shearY) position.setY(i, position.getY(i) + shearY * position.getX(i));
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
      name: 'tidewayPaper', map,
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

// Oak flutes: D-section staves 30 x 18 mm on 36 mm centres, facing local +z
// turned by yaw. A mipmapped stave texture on one panel (DetailLayer
// 'flute'): as geometry the staves alias into arcs a few metres away.
function flutes(d, x, y, z, width, h, yaw) {
  const g = new THREE.PlaneGeometry(Math.floor(width / 0.036) * 0.036, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * g.parameters.width / 0.288, uv.getY(i) * h / 0.6 + (x + z) % 1);
  g.userData.detailUV = true;
  d.add(g.translate(0, 0, 0.012).rotateY(yaw).translate(x, y, z), 0xb08458, 'flute');
}

// Indoors the hall and team lobbies are maintained: outdoor scans give way
// to brushed stainless, satin powder coat and clean oak. Only parts whose
// centre lies inside the hall or a lobby change; DetailLayer is untouched.
const indoorMetal = new Map([[steel, 0xb9bec2], [silver, 0xc4c9cd], [brass, 0xc4c9cd]]);
const indoorPaint = new Map([[black, 0x1d2023], [ink, 0x16191c]]);
const middle = new THREE.Vector3();
function indoors(d) {
  const w = Object.create(d);
  w.add = (g, color, kind = 'paint') => {
    g.computeBoundingBox();
    g.boundingBox.getCenter(middle);
    const x = Math.abs(middle.x), z = Math.abs(middle.z);
    if ((x < 19.95 && z < 9.95) || (x > 33.25 && x < 40.6 && z < 12.5)) {
      if (kind === 'metal') { kind = 'stainless'; color = indoorMetal.get(color) ?? color; }
      else if (kind === 'paint' || kind === 'enamel') { kind = 'powder'; color = indoorPaint.get(color) ?? color; }
      else if (kind === 'wood') kind = 'oak';
    }
    return d.add(g, color, kind);
  };
  return w;
}

// Work at the return on the left of the kiosk. The controls and
// portafilters face the operator (+X), out of reach of the public.
function coffeeStation(room, put) {
  const top = 0.92, mx = -9.16, mz = 6.47;
  room.box(mx,0.06,6.69,0.78,0.12,1.11,black,'laminate');
  room.box(mx,0.5,6.69,0.86,0.76,1.235,steel,'metal');
  room.box(mx,0.9,6.69,0.92,0.04,1.24,0xb7b9ba,'metal',0.006);
  for (const v of [6.39,6.99]) {
    room.box(-8.72,0.5,v,0.018,0.735,0.59,0x797e81,'metal');
    room.box(-8.696,0.808,v,0.032,0.02,0.32,black,'laminate',0.005);
  }
  // Local origin is the middle of the machine at worktop height.
  const d = Object.create(room);
  d.add = (g, ...finish) => room.add(g.rotateY(-halfPi).translate(mx,top,mz), ...finish);
  // Two-group espresso machine. The enamel shell is one bevelled extrusion
  // of its side profile: a recess for the cups under a rounded brow that
  // carries the groups. Stainless fascia, twin gauges, button pads, steam
  // wands, a slotted drip tray and a railed cup warmer with stacked cups.
  const a = 0, z = 0, f = u => -u, base = 0.04, chrome = 0xc4c9cd;
  const side = new THREE.Shape([[-0.36,0],[0.12,0],[0.12,0.29],[0.24,0.31],[0.27,0.35],[0.27,0.55],
    [0.24,0.6],[-0.33,0.6],[-0.36,0.57]].map(([u,v]) => new THREE.Vector2(u,v)));
  const shell = new THREE.ExtrudeGeometry(side,{ depth:0.72, bevelEnabled:true, bevelThickness:0.014,
    bevelSize:0.014, bevelSegments:3, curveSegments:4 });
  // Brushed stainless body; only the side panels are red enamel, inset.
  d.add(shell.rotateY(halfPi).translate(a-0.36,base,z),0xb4b9bd,'stainless');
  for (const t of sides) {
    const panel = new THREE.ShapeGeometry(new THREE.Shape([[-0.3,0.04],[0.08,0.04],[0.08,0.27],[0.2,0.33],[0.22,0.5],[-0.28,0.54]]
      .map(([u,v]) => new THREE.Vector2(t*u,v))));
    d.add(panel.rotateY(t > 0 ? halfPi : -halfPi).translate(a+t*0.375,base,z),0xa3312b,'enamel');
  }
  // Stainless splash plate at the back of the cup recess.
  d.box(a,base+0.17,f(0.137),0.7,0.24,0.004,chrome,'glass');
  for (const u of [-0.3,0.06]) for (const t of sides) d.rod([a+t*0.3,0,f(u)],[a+t*0.3,base,f(u)],0.02,black,'laminate',10);
  d.box(a,base+0.45,f(0.288),0.7,0.17,0.006,chrome,'glass');
  put('roast',mx+0.292,top+base+0.515,mz,0.124,0.03,halfPi);
  for (const t of sides) {
    // Gauge: turned bezel, cream dial, needle and ticks.
    const gx = a+t*0.065, gy = base+0.452;
    d.rod([gx,gy,f(0.29)],[gx,gy,f(0.31)],0.045,chrome,'glass',20);
    d.rod([gx,gy,f(0.309)],[gx,gy,f(0.312)],0.038,cream,'laminate',20);
    d.box(gx-0.008,gy+0.008,f(0.3135),0.003,0.03,0.002,0xab3723,'laminate',0,0,0,0.8);
    for (let j=-3;j<=3;j++) {
      const r = j*0.6;
      d.box(gx+Math.sin(r)*0.03,gy+Math.cos(r)*0.03,f(0.313),0.002,0.007,0.002,ink,'laminate',0,0,0,-r);
    }
    // Group head, portafilter with spouts and handle, and its button pad.
    const gxg = a+t*0.19, gz = f(0.19);
    turn(d,gxg,base+0.215,gz,[[0.036,0],[0.05,0.008],[0.056,0.03],[0.062,0.06],[0.05,0.075],[0.044,0.09],[0,0.09]],chrome,'glass',18);
    turn(d,gxg,base+0.17,gz,[[0,0],[0.03,0.002],[0.045,0.015],[0.048,0.04],[0.056,0.045],[0,0.045]],chrome,'glass',18);
    d.rod([gxg,base+0.19,gz-0.05],[gxg,base+0.172,gz-0.2],0.011,chrome,'glass',10);
    d.rod([gxg,base+0.172,gz-0.2],[gxg,base+0.15,gz-0.33],0.017,black,'laminate',12,0.013);
    for (const k of sides) d.rod([gxg+k*0.015,base+0.172,gz],[gxg+k*0.02,base+0.145,gz-0.004],0.006,chrome,'glass',6);
    d.box(gxg,base+0.395,f(0.292),0.12,0.04,0.006,black,'laminate');
    for (let j=0;j<4;j++) d.box(gxg+(j-1.5)*0.026,base+0.395,f(0.296),0.016,0.016,0.003,j===3?mint:0xdfe3e4,j===3?'light':'laminate');
    // Steam wand on a ball joint, with its knob above.
    d.pipe([[a+t*0.3,base+0.42,f(0.29)],[a+t*0.33,base+0.38,f(0.33)],[a+t*0.34,base+0.2,f(0.34)],
      [a+t*0.335,base+0.1,f(0.36)]],0.007,chrome,'glass',8);
    d.add(new THREE.SphereGeometry(0.014,10,6).translate(a+t*0.3,base+0.42,f(0.29)),chrome,'glass');
    d.rod([a+t*0.3,base+0.5,f(0.288)],[a+t*0.3,base+0.5,f(0.33)],0.022,black,'laminate',12,0.018);
    // Demitasses left rim down on the warmer. The foot ring sits proud of
    // the base and the handles point into the clear space between rows.
    for (let j=0;j<3;j++) {
      const x = a+t*0.166, y = base+0.628, zc = 0.05+0.136*(j-1);
      turn(d,x,y,zc,[[0.036,0],[0.039,0.001],[0.04,0.004],[0.038,0.029],
        [0.034,0.042],[0.029,0.05],[0.021,0.054],[0.02,0.058],
        [0.016,0.058],[0.015,0.055],[0,0.055]],0xf2ede2,'laminate',16);
      const angle=0.24*(j-1) + (t>0 ? 0.07 : -0.11);
      d.add(new THREE.TorusGeometry(0.015,0.004,5,12).scale(1.14,1,1)
        .translate(t*0.044,0.024,0).rotateY(angle).translate(x,y,zc),0xf2ede2,'laminate');
    }
  }
  d.rod([a,base+0.33,f(0.2)],[a,base+0.26,f(0.21)],0.008,chrome,'glass',8);
  // Drip tray with its slotted grate.
  d.box(a,base+0.022,f(0.195),0.7,0.045,0.27,chrome,'glass',0.01);
  d.box(a,base+0.0455,f(0.195),0.66,0.002,0.24,black,'laminate');
  for(let i=-11;i<=11;i++) d.box(a+i*0.029,base+0.048,f(0.195),0.012,0.004,0.24,chrome,'glass');
  // Cup warmer tray and rail.
  d.box(a,base+0.622,f(-0.04),0.68,0.012,0.54,chrome,'glass');
  const rail = [[-0.33,0.22],[0.33,0.22],[0.33,-0.3],[-0.33,-0.3]];
  for (let i=0;i<4;i++) {
    const [p,q] = rail[i], [r,s] = rail[(i+1)%4];
    d.rod([a+p,base+0.68,f(q)],[a+r,base+0.68,f(s)],0.006,chrome,'glass',8);
    d.rod([a+p,base+0.628,f(q)],[a+p,base+0.68,f(q)],0.006,chrome,'glass',8);
  }
  // Keep the hopper just clear of the rear menu panel. The outlet
  // faces the aisle and the supply enters under the counter.
  const grinder = 0.565, gz = 0.255;
  turn(d,grinder,0,gz,[[0.151,0],[0.168,0.04],[0.13,0.13],[0.13,0.237],[0.149,0.25],[0.149,0.289],[0,0.289]],brass);
  turn(d,grinder,0.278,gz,[[0.067,0],[0.159,0.156],[0.156,0.32],[0.141,0.352],[0,0.352]],0x542818,'glass');
  d.rod([grinder,0.626,gz],[grinder,0.66,gz],0.154,black);
  d.rod([grinder,0.164,gz-0.095],[grinder,0.095,gz-0.334],0.044,steel);
  d.pipe([[grinder,0.045,gz-0.13],[0.564,0.032,0.026],[0.56,0.009,-0.053],
    [0.474,0.009,-0.07],[0.443,-0.003,-0.075]],0.005,ink,'paint',5,8);
}

function cafe(d, put) {
  d = indoors(d);
  // The café's lamps run at 2700 K, warmer than the 4000 K hall.
  const x = -7.3, z = 6.32, warm = 0xffb066;
  // Oak tambour frontage: D-section staves 30 x 18 mm with 6 mm gaps.
  // Counter body and top: TidewayHall.
  flutes(d, x, 0.635, z - 1.05, 5.37, 0.97, Math.PI);
  for (const k of sides) {
    const u = x+k*1.59, v=z-0.67;
    d.rod([u,2.772,v],[u,3.15,v],0.015,black);
    turn(d,u,2.492,v,[[0.24,0],[0.249,0.023],[0.224,0.056],[0.161,0.132],
      [0.095,0.163],[0.056,0.192],[0.056,0.254],[0.036,0.285],[0,0.285]],brass,'metal',40);
    d.rod([u,2.477,v],[u,2.497,v],0.232,warm,'light',18);
    d.add(new THREE.SphereGeometry(0.08,12,6).translate(u,2.495,v), warm, 'light');
  }
  coffeeStation(d, put);
  // Coffee tins nest under the worktop light. The printed fronts share
  // the passenger information atlas. Shelf edges return to the back wall.
  for (const y of [1.74,2.182]) {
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
  for(const v of [-0.81,0.49]) d.box(x,3.063,z+v,4.425,0.021,0.042,warm,'light');
  // The open pastry tray has been cleared away. A few crumbs remain
  // inside the case. Spare take-away cups nest in the service caddy.
  d.box(-7.33,1.214,5.794,0.46,0.068,0.256,ink,'laminate',0.012);
  for (let i = 0; i < 2; i++) {
    const u = -7.435+i*0.21, v = 5.79;
    const h = 0.11+i*0.025, r = 0.044+i*0.005;
    turn(d,u,1.248,v,[[0.03,0],[r,h],[r-0.002,h],[0.029,0.003]],cream,'laminate',16);
    for (let k = 0; k < 5-i; k++) {
      const y = 1.248+h+k*0.011;
      d.add(new THREE.TorusGeometry(r,0.0024,5,18).rotateX(halfPi).translate(u,y,v),cream,'laminate');
      if (k) d.rod([u,y-0.011,v],[u,y,v],r-0.001,cream,'laminate',16);
    }
    put('roast',u,1.248+h*0.6,v-r*0.91,0.059,0.025,Math.PI,{pitch:0.1,curl:-0.013});
  }
  put.flat('spill',-8.146,1.183,5.481,0.432,0.272,0.134);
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
}

// Keep one surface draw. Only the strip between quay and hull needs metre
// spacing, so the outermost row and columns stretch to the old sea bounds.
function harbour(level) {
  const water = new THREE.PlaneGeometry(96,14,96,14).rotateX(-halfPi).translate(0,0,-33);
  const { position, normal, uv } = water.attributes;
  const waves = new Float32Array(position.count*4);
  for (let i=0; i<position.count; i++) {
    let x = position.getX(i), z = position.getZ(i);
    if (Math.abs(x)===48) x = Math.sign(x)*145;
    if (z===-40) z = -172;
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
  const sea = new THREE.Mesh(water, seaMaterial(level));
  sea.name = 'tideway-water';
  sea.receiveShadow = true;
  // The sea's enclosing sphere spans the entire terminal. Test the thin
  // surface envelope instead, including the highest crest, for every view.
  const bounds = new THREE.Box3();
  sea.intersectsFrustum = view => view.intersectsBox(bounds.copy(water.boundingBox).applyMatrix4(sea.matrixWorld));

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
  };
  update(0);
  // A ferry berth carries no marks: the yellow specials are gone.
  const group = new THREE.Group();
  group.name = 'tideway-harbour';
  group.add(sea);
  level.addMotion(group,update);
}

// The ferry, its boats and the quay bollards live in TidewayHarbour.
// Same datum as the transfer beams in tideway.js. Two independent banks
// of RMC enter a riser and the closed stair abutments. All heights use
// the underside of the conduit as datum. Trade sizes are not diameters.
const seat = 2.445, soffit = 2.575;
const conduit = [
  // Offset, outside diameter in mm, coating and material.
  [1.015, 48.26, 0xab4f29, 'powder'],
  [1.127, 60.33, 0x979d9e, 'metal'],
  [1.272, 26.67, 0x9b7745, 'paint'],
  [1.366, 21.34, 0x4c5356, 'paint'],
];

// 41 mm strut. Both folded lips face up to take strap feet and channel
// nuts. Keep the web thin enough that the cut ends read as open steel.
function strutChannel() {
  const path = new THREE.Shape();
  path.moveTo(-20.5,-41).lineTo(20.5,-41).lineTo(20.5,0).lineTo(11,0)
    .lineTo(11,-7).lineTo(13.5,-7).lineTo(13.5,-2.5).lineTo(18,-2.5)
    .lineTo(18,-38.5).lineTo(-18,-38.5).lineTo(-18,-2.5).lineTo(-13.5,-2.5)
    .lineTo(-13.5,-7).lineTo(-11,-7).lineTo(-11,0).lineTo(-20.5,0).closePath();
  return new THREE.ExtrudeGeometry(path,{depth:535,bevelEnabled:false}).scale(.001,.001,.001);
}

// Straps run up both sides of the conduit and return just inside the
// top of the slot. The steel band is 18 mm along the pipe and 1.6 mm thick.
function strap(r) {
  const path=new THREE.Shape(), outer=r+.0016;
  path.moveTo(-outer,-.005).lineTo(-outer,r)
    .absarc(0,r,outer,Math.PI,0,true).lineTo(outer,-.005)
    .lineTo(r,-.005).lineTo(r,r)
    .absarc(0,r,r,0,Math.PI,false).lineTo(-r,-.005).closePath();
  return new THREE.ExtrudeGeometry(path,{depth:.018,bevelEnabled:false,curveSegments:6})
    .translate(0,0,-.009).rotateY(halfPi);
}

export function pierConduit(d) {
  const beam=strutChannel(), bands=conduit.map(([,mm])=>strap(mm/2000));
  const zinc=0x969d9f;
  for (const s of sides) {
    const Z=t=>-20+s*t, left=-s*2-.57, right=-s*2+.57;
    const hang=[];
    for (let i=-4;i<=4;i++) {
      const x=i*2.25;
      if (x>left && x<right) continue;
      hang.push(x);
      d.add(beam.clone().translate(x,seat,Math.min(Z(.918),Z(1.453))),zinc,'metal');
      for (const t of [.946,1.425]) {
        const z=Z(t);
        // M10 hanger rod, nut, washer and the socket beneath the beam.
        const rod=(a,b,r,n)=>d.rod([x,a,z],[x,b,z],r,zinc,'metal',n);
        rod(seat-.058,soffit,.005,8);
        rod(seat-.043,seat-.041,.012,10);
        rod(seat-.051,seat-.043,.0098,6);
        rod(soffit-.018,soffit,.010,6);
      }
    }
    for (const [i,[offset,mm,tint,kind]] of conduit.entries()) {
      const z=Z(offset), r=mm/2000, y=seat+r, large=mm>40;
      const line=(a,b,r,c,m)=>d.rod([a,y,z],[b,y,z],r,c,m,large?16:12);
      for (const x of hang) d.add(bands[i].clone().translate(x,seat,z),zinc,'metal');
      // A ten foot length from each stair. Keep joins off the supports.
      // Shorten the piece beside the riser, with a continuation beyond it.
      for (const [a,b] of [[-10,left],[right,10]]) {
        const sign=a===-10 ? 1 : -1;
        line(a,b,r,tint,kind);
        for (let j=1; j*3.048 < b-a-.1; j++) {
          const x=sign*(-10+j*3.048), half=large ? .036 : .024;
          line(x-half,x+half,r+(large ? .004 : .003),zinc,'metal');
        }
        // Steel sleeve and a dark annulus of sealant at each penetration.
        for (const [wall,dir] of [[a,1],[b,-1]]) {
          line(wall,wall+dir*.003,r+.013,0x332e29,'rubber');
          line(wall+dir*.003,wall+dir*.018,r+.006,0x757e81,'metal');
        }
      }
    }
  }
}

// A split unit serves each hall and service wing. The drawing datum is
// the finished wall face. Both bracket plates and the louvre sit on it.
export function wallPlant(d, wall, y, z, f) {
  const out = dx => wall + f * dx;
  const alu = 0xa9afb2, cabinet = 0xd2d4d0, trunk = 0xe2e3df;
  // Louvre: mesh panel, a 50 mm frame and ten blades raked down outward.
  const gz = z - 0.8, gw = 1.5, gh = 0.9;
  d.box(out(0.01), y, gz, 0.02, gh - 0.1, gw - 0.1, 0x0e1011, 'paint');
  for (const e of sides) {
    d.box(out(0.03), y, gz + e * (gw / 2 - 0.025), 0.06, gh, 0.05, alu, 'metal', 0.006);
    d.box(out(0.03), y + e * (gh / 2 - 0.025), gz, 0.06, 0.05, gw - 0.1, alu, 'metal', 0.006);
  }
  for (let i = 0; i < 10; i++) {
    d.box(out(0.035), y - gh / 2 + 0.08 + i * 0.081, gz, 0.07, 0.006, gw - 0.1, alu, 'metal', 0, 0, 0, -f * 0.75);
  }
  // The removable face is 42 mm in front of the coil, giving the three
  // swept blades space behind the punched outlet and welded wire guard.
  const cz = z + 0.75, cy = y + 0.02, fz = cz - 0.13;
  const pt = (r,h,t) => [out(r),cy+h,fz+t];
  const skin = (g,r) => g.rotateY(f * halfPi).translate(...pt(r,0,0));
  d.box(out(0.201), cy, cz, 0.282, 0.8, 0.95, cabinet, 'powder', 0.012);
  d.box(out(0.218), cy+0.399, cz, 0.328, 0.016, 0.959, cabinet, 'powder', 0.004);
  for (const e of sides) {
    const bz = cz + e * 0.33;
    d.box(out(0.006), y - 0.48, bz, 0.012, 0.2, 0.06, 0x5e6366, 'metal');
    d.box(out(0.224), y - 0.411, bz, 0.428, 0.038, 0.04, 0x5e6366, 'metal');
    d.rod([out(0.012), y - 0.56, bz], [out(0.40), y - 0.428, bz], 0.012, 0x5e6366, 'metal', 6);
    d.box(out(0.223), y - 0.386, bz, 0.38, 0.012, 0.057, 0x212224, 'rubber');
    d.rod([out(0.4), y - 0.391, bz], [out(0.4), y - 0.373, bz], 0.009, alu, 'metal', 6);
  }
  // Intake slots are on the coil side. The opposite end houses the valves.
  for (let j = -7; j <= 7; j++)
    d.box(out(0.181), cy + j * 0.045, cz-0.475, 0.205, 0.032, 0.002, 0x22282a, 'paint');
  const apron = new THREE.Shape();
  apron.moveTo(-0.343,-0.395).lineTo(-0.343,0.395).lineTo(0.343,0.395).lineTo(0.343,-0.395).closePath();
  const hole = new THREE.Path();
  hole.absarc(0,0,0.276,0,2*Math.PI,false);
  apron.holes.push(hole);
  d.add(skin(new THREE.ExtrudeGeometry(apron, {depth:0.039,curveSegments:20,bevelEnabled:false}),0.341), cabinet, 'powder');
  d.box(out(0.36), cy, cz+0.345, 0.04, 0.789, 0.258, cabinet, 'powder', 0.005);
  for (const a of [-0.308,0.306,0.563]) for (const b of [-0.362,0.365])
    d.rod(pt(0.379,b,a), pt(0.383,b,a), 0.005, alu, 'metal', 6);
  d.add(skin(new THREE.CircleGeometry(0.279, 40),0.343), 0x101415, 'paint');
  const blade = new THREE.Shape();
  blade.moveTo(0.02,-0.023).quadraticCurveTo(0.106,-0.08,0.212,-0.12)
    .bezierCurveTo(0.27,-0.088,0.27,0.01,0.239,0.1)
    .quadraticCurveTo(0.185,0.005,0.02,0.028).closePath();
  for (let i=0;i<3;i++) {
    const g = new THREE.ExtrudeGeometry(blade, {depth:0.003,curveSegments:6,bevelEnabled:false});
    g.rotateX(0.085).rotateZ(i*2*Math.PI/3 + z);
    d.add(skin(g,0.36), 0x343838, 'powder');
  }
  d.rod(pt(0.342,0,0),pt(0.377,0,0),0.058,0x282c2c,'powder',20);
  d.rod(pt(0.376,0,0),pt(0.38,0,0),0.011,alu,'metal',6);
  // 12 mm pitch. Coverage in the distance comes from the wire pass, so
  // the crossbars can stay at their physical 2.4 mm diameter up close.
  for (const e of sides) {
    d.box(out(0.386),cy,fz+e*0.303,0.019,0.626,0.018,cabinet,'powder',0.005);
    d.box(out(0.386),cy+e*0.305,fz,0.019,0.016,0.591,cabinet,'powder',0.004);
  }
  for (let j=-24;j<=24;j++)
    d.rod(pt(0.392,0.012*j,-0.299), pt(0.392,0.012*j,0.299),0.0012,cabinet,'wire',6);
  for (let j=-3;j<=3;j++)
    d.rod(pt(0.389,-0.301,0.088*j), pt(0.389,0.301,0.088*j),0.002,cabinet,'wire',6);
  // Insulated pipes turn into the return duct. Its top lands under
  // the coping, with no open end poking above the roof.
  d.box(out(0.2), cy - 0.2, cz + 0.483, 0.12, 0.16, 0.02, cabinet, 'powder');
  for (const [dy, r] of [[-0.24, 0.016], [-0.16, 0.012]])
    d.rod([out(0.2), cy + dy, cz + 0.49], [out(0.2), cy + dy, cz + 0.643], r, 0x151617, 'rubber', 8);
  d.box(out(0.142), cy - 0.2, cz + 0.68, 0.156, 0.13, 0.1, trunk, 'powder', 0.008);
  d.box(out(0.038), y + 0.196, cz + 0.68, 0.08, 0.842, 0.102, trunk, 'powder', 0.008);
}

// The wall behind the booth is only 94 cm back from the glazing. Fit
// shallow cupboards and the backs of two booking terminals in the reveal.
function bookingWindow(d, c, s) {
  const lamp = c-0.34*s;
  // A pool of warm light on the inner liner falls off at the corners
  // of the recess. Paint this into the liner vertices, behind the files.
  const g = new THREE.PlaneGeometry(1.932,1.48,10,6).rotateY(Math.PI).translate(c,1.93,-3.504);
  const p = g.attributes.position, color = new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);
  for (let i=0;i<p.count;i++) {
    const r = (p.getX(i)-lamp)**2 + (p.getY(i)-2.575)**2;
    const light = 0.024+0.25*Math.exp(-3*r);
    color.setXYZ(i,light,light*0.63,light*0.31);
  }
  g.setAttribute('color',color);
  d.add(g,0xffffff,'light');
  for (let k=-1;k<=1;k++) d.box(c+k*0.61,1.93,-3.514,0.011,1.47,0.018,0x573927);
  // A low-profile work light over the operator's shelf, fixed flush
  // under the liner. The diffuser sits 6 mm below the folded surround.
  d.box(lamp,2.661,-4.18,0.56,0.032,0.272,steel,'metal');
  d.box(lamp,2.642,-4.18,0.524,0.006,0.242,new THREE.Color(0xffdaaf).multiplyScalar(1.7),'light');
  const shelf = c+s*0.456;
  for (const y of [2.074,2.48]) d.box(shelf,y,-3.676,0.766,0.035,0.35,0x8f6044,'wood');
  for (const t of sides) d.box(shelf+t*0.397,2.277,-3.676,0.028,0.438,0.35,0x654636,'wood');
  for (let i=0;i<(s<0?6:4);i++) {
    const u = shelf+s*(0.319-i*0.085);
    d.box(u,2.248,-3.67,0.077,0.31,0.284,i%3?0x435462:0x8c5b3f);
    d.box(u,2.299,-3.815,0.054,0.134,0.009,0xd6bf93,'laminate');
    d.box(u,2.154,-3.815,0.021,0.021,0.01,ink);
  }
  // Two hangers meet the cleats on the top of the 720 mm counter case
  // (TidewayHall lightboxes), between the glass and the fascia.
  for (const k of sides) {
    const post = c + k * 0.2304;
    d.box(post,2.5625,-4.573,0.016,0.205,0.016,silver,'metal');
    d.box(post,2.671,-4.573,0.04,0.012,0.04,steel,'metal');
  }
  // The two windows are closed. Recessed red indicators on the front lip.
  d.box(c,2.745,-4.777,0.11,0.066,0.014,ink,'metal');
  d.box(c,2.745,-4.786,0.08,0.04,0.004,0xe02d32,'light');
}

function ticketOffice(d) {
  d = indoors(d);
  // The oak cheeks carry the counter hood, with a folded edge above
  // the lamps and a tie at each end back to the wall. The shallow
  // soffit leaves the actual room wall visible above the two windows.
  const x = -16.7;
  d.box(x,2.814,-4.144,4.196,0.018,1.288,silver,'metal');
  d.box(x,2.681,-4.128,3.918,0.008,1.216,0x939693,'metal');
  for (let i=-1;i<=1;i++) d.box(x+i*1.407,3.62125,-3.49,1.4,1.6325,0.02,0xb0b2af,'laminate');
  for (const s of sides) {
    const tie = x + s*1.918;
    d.box(tie,3.548,-3.51,0.065,0.096,0.02,steel,'metal');
    d.box(tie,2.832,-4.517,0.065,0.018,0.104,steel,'metal');
    d.rod([tie,2.837,-4.517],[tie,3.548,-3.516],0.009,silver,'metal',8);
    // Oak pilasters turn the ticket counter into the side walls.
    const end = x+s*2.594;
    d.box(end,2.24,-3.514,0.951,4.44,0.092,ink);
    flutes(d,end,2.251,-3.57,0.86,4.01,Math.PI);
    d.box(end,0.15,-3.563,0.953,0.264,0.119,steel,'metal');
    bookingWindow(d,x+s*0.966,s);
  }
  // A short soffit frames the roof trusses without sealing the room.
  // Its lights sit in an aluminium channel with end caps.
  d.box(-16.66,4.509,-4.172,6.377,0.143,1.959,steel,'metal');
  d.box(-16.66,4.41,-5.02,6.23,0.055,0.09,0xa7adb0,'glass');
  d.box(-16.66,4.38,-5.02,6.17,0.006,0.06,new THREE.Color(0xfff1dc).multiplyScalar(1.5),'light');
  for (const s of sides) d.box(-16.66+s*3.117,4.41,-5.02,0.012,0.06,0.096,0x3a3e42,'laminate');
  // End the return before the Pier 06 jamb.
  d.box(-13.779,4.497,-7.218,0.702,0.151,4.14,steel,'metal');
  d.box(-13.895,4.395,-7.218,0.09,0.055,3.94,0xa7adb0,'glass');
  d.box(-13.895,4.366,-7.218,0.06,0.006,3.9,new THREE.Color(0xfff1dc).multiplyScalar(1.5),'light');
  d.box(-13.566,0.21,-7.161,0.138,0.377,5.214,steel,'metal');
  d.box(-13.574,0.419,-7.151,0.159,0.044,5.235,brass,'metal');
  // 16 mm reveal on the wall timetable. The 1.12 × 0.56 m face
  // sits in the 1.152 × 0.592 m case built by tideway.js.
  for (const s of sides) {
    const y = 1.734 + s * 0.288;
    d.box(-13.584,y,-6.82,0.006,0.016,1.12,steel,'metal');
    d.box(-13.584,1.734,-6.82+s*0.568,0.006,0.592,0.016,steel,'metal');
    for (let k=-1;k<=1;k++) d.bolt(-13.587,y,-6.82+k*0.53,0.0035,silver,-1,0,0);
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

    // A common sill and lintel tie the doorways into the gable cladding.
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
        // A recessed opal strip between aluminium lips, capped at both ends.
        d.box(s*20.227,1.971,post,0.148,2.847,0.283,black);
        d.box(s*20.302,2.012,post,0.004,2.575,0.05,new THREE.Color(post < 0 ? 0xdcebff : 0xffdcb8).multiplyScalar(0.8),'light');
        for (const k of sides) d.box(s*20.316,2.012,post+k*0.034,0.03,2.588,0.016,0xa7adb0,'glass');
        for (const k of sides) d.box(s*20.316,2.012+k*1.3,post,0.03,0.012,0.084,0x3a3e42,'laminate');
      }
    }
    for (const t of sides) {
      const u = t*2.768;
      // Galvanised channel fins at the joints between the three runs
      // of profiled sheet in TidewayHarbour.
      for (let j=-1;j<=1;j++) d.box(s*20.216,2.843,u+j*0.153,0.115,4.593,0.095,0x7b8287,'metal');
    }
  }
}

// The east approach uses the oak returns to finish the tiled wall.
// No high title board or dedicated floodlight above the passengers.
function departureLobbies(d) {
  d = indoors(d);
  for (const t of sides) {
    const z = 3.11*t;
    d.box(33.269,2.741,z,0.062,4.096,0.974,ink);
    flutes(d,33.3,2.749,z,0.95,4.135,halfPi);
    d.box(33.281,4.75,4.365*t,0.079,0.226,4.02,0x8d9397,'stainless');
  }
}

function clockHalls(d, put) {
  d = indoors(d);
  // A divided transom beneath the west hall lamp caps the back wall
  // of the ticket office. Keep the station roof visible above it.
  d.box(-16.66,4.982,-3.31,4.55,0.859,0.093,0x315169,'glass');
  d.box(-16.66,4.535,-3.28,6.26,0.093,0.398,steel,'metal');
  for (let i=-1;i<=1;i++) d.box(-16.66+i*1.157,4.986,-3.284,0.065,0.878,0.095,brass,'metal');
  // East baggage shutter. The rail, caution plate and split seals mark
  // this as a service bay, distinct from the illuminated arrivals arch.
  d.box(14.05,1.817,9.705,0.096,3.12,0.084,steel,'metal');
  d.box(14.05,1.208,9.693,3.721,0.158,0.075,brass,'metal');
  d.box(14.05,1.526,9.681,.263,.144,.028,black);
  put('clear',14.05,1.526,9.665,.246,.123,Math.PI);
  for (const s of sides) {
    d.box(14.05+s*1.899,1.746,9.715,0.098,3.364,0.134,silver,'metal');
    // Brass corner posts close the saw cut where each angled storefront
    // meets the plaster. Recess the poster beside the reader.
    d.box(11.919*s,2.55,-1.278*s,0.153,4.36,0.146,steel,'metal');
    d.box(11.942*s,2.226,-1.203*s,0.069,3.22,0.038,brass,'metal');
    d.box(11.905*s,1.576,-0.08*s,0.059,.650,.348,steel,'metal');
    // The recess holds a clean poster (TidewayHall wallPrints).
    d.box(11.935*s,1.576,-0.08*s,0.015,.627,.325,ink);
  }
}

// A brass relief of the harbour current wraps the check-in counters.
// The ceiling baffles and slatted kick panels use flat-sided extrusions.
function concourse(d, put) {
  d = indoors(d);
  // At player height only the top face of an inlaid strip is visible.
  // Discard the other five faces before the shared UV and material pass.
  const inlay = (x,y,z,w,depth,color,kind='paint') =>
    d.add(new THREE.PlaneGeometry(w,depth).rotateX(-halfPi).translate(x,y,z),color,kind);
  for(const s of sides) {
    // Ribbed thresholds sit beneath the luminaires in each doorway.
    // The exterior doors have their own entrance matting (TidewayHall).
    for (const [x,z] of [[11.7,3.05]]) {
      for (const k of sides) inlay(s*x+k*0.18,0.0145,s*z,0.031,2.82,brass,'metal');
      for (let i=-4;i<=4;i++) {
        inlay(s*x,0.016,s*z+i*0.31,0.31,0.027,steel,'metal');
        inlay(s*x,0.016,s*z+i*0.31+0.078,0.31,0.027,steel,'metal');
      }
    }
    // A clerestory rail, timber jambs and card readers give both sides
    // of ticket control a finished edge.
    const wall = 11.7*s;
    // White like the trusses and ducts above it.
    d.box(wall,4.8,0,0.54,0.18,19.58,0xe6e8e4,'powder');
    for (const t of sides) {
      const x = wall + 0.205*t;
      // The validation light belongs over the actual opening.
      d.box(x,3.289,3.05*s,0.123,0.064,3.2,steel,'metal');
      d.box(x+t*0.046,3.236,3.05*s,0.036,0.048,2.91,hot,'light');
      const reader = s*.87;
      d.box(x+t*.014,1.17,reader,.046,.246,.151,steel,'metal');
      d.box(x+t*.044,1.17,reader,.024,.229,.138,black);
      put('tap', x+t*.057,1.185,reader,.114,.114,t*halfPi);
      d.box(x+t*.057,1.090,reader,.003,.006,.057,mint,'light');
    }
    // The entry doors are framed with fluted timber panels, leaving the
    // centre of the ticket map and the self-service kiosks unobstructed.
    for(const t of sides) {
      d.box(s*32.72,1.87,t*1.871,0.06,2.546,1.3,ink);
      flutes(d,s*32.69,1.87,t*1.871,1.29,2.546,-s*halfPi);
      for (const h of [0.571,3.159]) d.box(s*32.565,h,t*1.875,0.222,0.066,1.32,brass,'metal');
      // Upper deck access panels and recessed rail brackets.
      for (const delta of [0,1]) {
        const px=s*(4.26+3.618*delta),pz=-20+2.226*t;
        for(const offset of [-0.217,0.217]) inlay(px,3.0155,pz+t*offset,3.434,0.032,steel,'metal');
        for(let i=-7;i<=7;i++) inlay(px+i*0.23,3.024,pz,0.168,0.371,black);
        for(let i=-2;i<=2;i++) inlay(px+i*0.61,3.031,pz,0.091,0.089,
          i===0?mint:brass,i===0?'light':'metal');
      }
    }
  }
}

function waitingAreas(detail, inserts, benches) {
  // On the raised tram platform the same dressing stands on its floor.
  const on = lift => {
    const put = (id, x, y, ...rest) => inserts(id, x, y + lift, ...rest);
    put.flat = (id, x, y, ...rest) => inserts.flat(id, x, y + lift, ...rest);
    return [raiseDetail(detail, lift), put];
  };
  // The hall's own seating is separate. Both outdoor rows use the
  // same perforated shells, including the pair facing the water.
  exteriorSeats(detail, benches.filter(b => !b.hall));

  // Luggage and newspaper rest inside the arm rails on neighbouring
  // seats of the eastern bench. The ticket and cup share the next one.
  const x = 7.58 - 0.54, z = 14.716, [d, put] = on(stopFloor(x, z));
  put.flat('shadow',x,0.473,z,0.486,0.334);
  d.box(x,0.614,z,0.456,0.278,0.27,0x85664b,'paint',0.062);
  d.box(x,0.752,z,0.34,0.011,0.014,black);
  d.box(x+0.14,0.762,z,0.026,0.011,0.018,brass,'metal');
  d.box(x+0.016,0.604,z+0.142,0.19,0.137,0.036,0x6f4b38,'paint',0.017);
  d.box(x+0.016,0.64,z+0.16,0.17,0.008,0.008,black);
  d.box(x-0.048,0.634,z+0.166,0.008,0.025,0.005,brass,'metal',0,0,0,-0.305);
  put('claim',x+0.039,0.597,z+0.161,0.103,0.03,0,{roll:-0.048});
  for (const k of sides) {
    const u = x+k*0.136;
    d.box(u,0.614,z,0.03,0.283,0.278,0x392822,'paint',0.014);
    d.box(u,0.672,z+0.141,0.036,0.03,0.012,brass,'metal');
    d.box(u,0.673,z+0.148,0.025,0.013,0.006,0x42362a);
    const v = z+k*0.097;
    d.pipe([[x-0.129,0.741,v],[x-0.097,0.819,v],[x-0.02,0.857,v-k*0.032],
      [x+0.092,0.832,v],[x+0.13,0.74,v]],0.009,0x34201a,'paint',6,11);
  }
  put.flat('shadow',7.58,0.474,z,0.425,0.32);
  d.box(7.58,0.478,z,0.326,0.008,0.255,0xb0a48e,'paint',0,-0.156);
  put.flat('paper',7.58,0.483,z,0.326,0.255,-0.156,0.002);
  put.flat('slip',8.015,0.474,14.755,0.069,0.118,0.37,0.003);
  put.flat('shadow',8.197,0.4715,14.674,0.125,0.113);
  turn(d,8.197,0.471,14.674,[[0.029,0],[0.043,0.106],[0.045,0.109],[0.045,0.112],[0.042,0.112],[0.039,0.086]],cream,'paint',16);
  d.rod([8.197,0.554,14.674],[8.197,0.56,14.674],0.039,0x452218,'paint',16);
  turn(d,8.197,0.471,14.674,[[0.033,0.024],[0.039,0.07]],0xa82d3c,'paint',16);
  put('roast',8.197,0.519,14.711,0.043,0.02,0,{curl:-0.007,pitch:0.125});
  put.flat('spill',8.143,0.472,14.661,0.158,0.104,-0.277);
  // Scraps gather against shelter bases and at the ends of the queues.
  // Place each cluster on the local walking surface, including the tile lip.
  for (const [u,v,y,angle] of [[5.524,15.143,0.006,0.693],[-11.927,18.428,0.006,-0.373],
    [-1.223,15.955,0.006,1.782],[12.79,4.582,0.016,0.4],[-7.785,4.828,0.016,2.612],
    [-3.19,-4.304,0.016,-0.643],[31.91,2.472,0.006,1.511],[-30.836,-4.527,0.006,-1.279],
    [4.762,-12.91,0.013,-0.399],[-1.344,-20.568,0.013,1.122]]) {
    const put = on(stopFloor(u, v))[1];
    // Flat slips cast no shadow; on the polished hall floor the grime
    // decal read as a dark smudge, so only the outdoor scraps keep it.
    if (Math.abs(u) > 20 || Math.abs(v) > 10) put.flat('shadow',u,y,v,0.438,0.292,angle);
    put.flat('slip',u,y+0.003,v,0.102,0.222,angle,0.014);
    put.flat('slip',u+0.217,y+0.004,v-0.107,0.082,0.146,angle-0.812,0.008);
    if (angle > 0) put.flat('paper',u-0.255,y+0.003,v+0.156,0.34,0.25,angle+0.114,0.009);
  }
}

export function ticketMachine(d, put, s, z) {
  // The operating face is 510 × 850 mm. Use its artwork coordinates
  // throughout so the bezel, ticket slot and bank card align at any FOV.
  const yaw = -s*halfPi, x = s*32.427, yc = 1.10;
  const right = u => z+s*(u-192)*.51/384;
  const up = v => yc-(v-320)*.85/640;
  const part = (u,v,depth,w,h,length,color,kind='metal') =>
    d.box(x-s*depth,up(v),right(u),length,h,w,color,kind);
  const offline = s>0 && z<0;
  // Cabinet, recessed plinth and a folded rear edge against the wall.
  d.box(x+s*.153,.85,z,.298,1.56,.589,steel,'metal');
  d.box(x+s*.155,.039,z,.242,.078,.521,black,'laminate');
  d.box(x+s*.302,.862,z,.049,1.40,.561,ink,'laminate');
  part(192,320,-.0315,.541,.887,.063,steel);
  put('fare',x-s*.0018,yc,z,.51,.85,yaw);
  part(192,177,.018,.52,.016,.056,silver);
  part(192,184,.025,.474,.005,.018,offline?ink:0xffe5bb,offline?'laminate':'light');
  for (const side of sides) {
    part(144+side*122,333,.0055,.012,.235,.0145,ink);
    part(144,333+side*89,.005,.3355,.011,.014,black);
    part(192+side*195,325,.003,.0145,.88,.0295,silver);
    d.bolt(x-s*.0185,.691,z+s*side*.2585,.006,brass,-s,0,0);
  }
  part(322,300,.008,.11,.0145,.02,black);
  part(322,301,.0215,.0865,.0035,.0115,offline?ink:0x7dd598,offline?'laminate':'light');
  // Twelve physical keys on a single recessed plate. The printed keys
  // underneath occupy the larger UV region, completely behind this plate.
  part(322,370,.0037,.122,.154,.007,0x575e60,'metal');
  for (const {x:u,y:v,index:i} of fareKeys) {
    const cz=right(322)+(i%3-1)*.023*s, cy=up(370)+(1.5-Math.floor(i/3))*.023;
    const tint=i===9?0xa03f2e:i===11?0x437561:0xb0b4b3;
    d.box(x-s*.009,cy,cz,.006,.018,.019,tint,'powder',.0016);
    put('fare',x-s*.0123,cy,cz,.0158,.0148,yaw, {crop:[(u-2)/378,(v-2)/634,21/378,21/634]});
  }
  part(296,512,.012,.1435,.139,.0265,steel);
  part(296,512,.027,.1295,.125,.024,black,'laminate');
  part(296,468,.04,.0745,.006,.004,offline?ink:0x6bffd1,offline?'laminate':'light');
  put('tap',x-s*.0405,up(512),right(296),.0925,.0925,yaw);
  part(207,512,.0095,.0355,.0725,.025,silver);
  part(207,512,.0205,.0055,.0555,.0075,ink);
  // Returned ticket tray below the fascia with a stainless folded lip.
  d.box(x-s*.002,.592,z,.039,.119,.356,0x263036,'laminate');
  d.box(x-s*.028,.55,z,.065,.012,.368,silver,'metal');
  for(const i of sides) d.box(x-s*.028,.575,z+i*.181,.063,.038,.006,steel,'metal');
  put.flat('shadow',x+s*.13,.005,z,.775,.431,yaw);
  if (offline) {
    // A dark display and one A5 landscape sheet held by clear tape.
    part(144,333,.003,.31,.222,.004,0x080907,'laminate');
    const notice = new THREE.PlaneGeometry(.21,.148).rotateY(yaw)
      .translate(x-s*.006,up(333),right(144));
    d.level.mesh(oooNotice(d.level),notice,{cast:false});
    for (const t of sides) d.box(x-s*.007,up(333)+.069,right(144)+t*.084,
      .0015,.022,.032,0xb6ad93,'laminate');
  }
}

const oooMats = new WeakMap();
function oooNotice(level) {
  if (oooMats.has(level)) return oooMats.get(level);
  const c = document.createElement('canvas');
  c.width = 512; c.height = 360;
  const g = c.getContext('2d');
  g.fillStyle = '#ecebe4'; g.fillRect(0, 0, 512, 360);
  g.fillStyle = '#c2271d'; g.fillRect(22, 22, 468, 92);
  g.fillStyle = '#fff'; g.font = '800 64px "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('OUT OF ORDER', 256, 70, 440);
  g.fillStyle = '#1c2228'; g.font = '600 34px "DejaVu Sans", sans-serif';
  g.fillText('This machine is not in use', 256, 165, 450);
  g.font = '28px "DejaVu Sans", sans-serif';
  g.fillText('Please use the machine to the right', 256, 215, 460);
  g.fillText('or visit the ticket desk.', 256, 252, 460);
  g.font = 'italic 22px "DejaVu Sans", sans-serif'; g.fillStyle = '#4a4f55';
  g.fillText('Tideway Station Services  ·  ref TW-2231', 256, 318, 460);
  // Rain has got under the tape at one corner.
  const w = g.createRadialGradient(470, 330, 4, 470, 330, 120);
  w.addColorStop(0, 'rgba(120,110,85,0.35)'); w.addColorStop(1, 'rgba(120,110,85,0)');
  g.fillStyle = w; g.fillRect(0, 0, 512, 360);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  // The white sheet catches what light there is on the dark wall.
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-ooo-notice', map: t, roughness: 0.75, metalness: 0 });
  oooMats.set(level, m);
  return m;
}
// Both clock pointers and intermittent wiper arms rotate in a vertical plane.
// The same stepped strip works at both scales, one instance per pivot.
function rotatingArms(level,wipers,hands,clock) {
  const d = new DetailLayer(level);
  // Slim pantograph arm and rubber blade, black like the windscreen frame.
  d.box(0,0.3,0,0.024,0.6,0.03,0xffffff,'metal');
  d.box(0,(bladeStart+bladeEnd)/2,0.012,0.032,bladeEnd-bladeStart,0.026,0x9aa0a6,'metal');
  const g = combineDetail(d.batches.get('metal'),'metal');
  const arms = new THREE.InstancedMesh(g,detailMaterial(level,'metal'),wipers.length+3*hands.length);
  arms.name = 'tideway-wipers-and-clocks';
  arms.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const color = new THREE.Color();
  for (let i=0;i<arms.count;i++) arms.setColorAt(i,color.setHex(i<wipers.length ? 0x2a2e33 : i<wipers.length+hands.length ? 0xff341a : ink));
  const pivot = new THREE.Object3D();
  const angles = [], length = [.406,.384,.264], depth = [.078,.052,.029], width = [.42,1.08,1.48];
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
      pivot.position.set(w.x,w.y,w.z);
      // Sweep within the windscreen, then lean with its rake.
      pivot.rotation.set(w.side*(parkAngle-stroke*sweep),0,w.tilt||0,'ZYX');
      pivot.updateMatrix();
      arms.setMatrixAt(i,pivot.matrix);
    }
    // Second, minute and hour hands share a draw. Each clock has
    // two faces and their clockwise axes point in opposite directions.
    stationAngles(time,angles);
    for (let j=0;j<3;j++) {
      pivot.scale.set(j === 0 ? .406 : .37, length[j], width[j]);
      for (let i=0;i<hands.length;i++) {
        const hand = hands[i];
        pivot.position.set(hand.x+depth[j]*hand.side,hand.y,0);
        pivot.rotation.set(-hand.side*angles[j],0,0,'XYZ');
        pivot.updateMatrix();
        arms.setMatrixAt(wipers.length+j*hands.length+i,pivot.matrix);
      }
    }
    arms.instanceMatrix.needsUpdate = true;
  };
  update(0);
  arms.computeBoundingSphere();
  arms.boundingSphere.radius += 1;
  level.addMotion(arms,update);
}

function terminal(d, put, wipers) {
  d = indoors(d);
  const hands = [];
  for (const s of sides) {
    for (const k of sides) ticketMachine(d, put, s, k*3.47);
    // The lateral entrances carry their plant on the wall above the boards.
    // On the east lobby the condenser went in later, off to the north
    // over the second machine, so the plant does not sit over the map.
    for (const mid of [0, -15.45]) wallPlant(d, s * 32.75, 4.487, mid + (s > 0 && mid === 0 ? 3.1 : 0), -s);
    // The supply ducts along the roof stringers are in TidewayHall.
    // A two-sided station clock suspended just inside each arrival arch.
    const x = 15*s, y = 3.94;
    for (const z of [-0.225,0.225]) d.rod([x,y+0.59,z],[x,7.41,z],0.032,steel);
    d.rod([x-0.168,y,0],[x+0.168,y,0],0.71,black,'metal',32);
    for (const k of sides) {
      const ux = x+k*0.184;
      d.rod([x,y,0],[ux,y,0],0.611,0xbaaf98,'light',48);
      const bezel = new THREE.TorusGeometry(0.659,0.062,7,32);
      d.add(bezel.rotateY(halfPi).translate(ux,y,0),brass,'metal');
      for (let i=0;i<12;i++) {
        const a=i*Math.PI/6;
        d.box(ux+k*0.01,y+Math.cos(a)*0.518,Math.sin(a)*0.518,0.015,0.118,0.052,ink,'paint',0,0,a);
      }
      d.rod([ux,y,0],[ux+0.084*k,y,0],0.054,orange,'paint',10);
      hands.push({ x:ux, y, side:k });
    }
  }
  rotatingArms(d.level,wipers,hands,put.clock);
}

export const WIPER = { z: pivotZ, y: pivotY };

export function* tidewayDetail(level, benches, wipers, streetcars) {
  const d = new DetailLayer(level);
  const put = stationInserts(level);
  yield* streetcars(d, put);
  yield;
  cafe(d, put);
  yield;
  waitingAreas(d, put, benches);
  yield;
  harbour(level);
  yield;
  pierConduit(d);
  yield;
  pierFittings(d,put);
  yield;
  platformFittings(d,put);
  yield;
  ticketOffice(d);
  yield;
  entranceCases(d,put);
  yield;
  departureLobbies(d);
  yield;
  clockHalls(d,put);
  yield;
  concourse(d, put);
  yield;
  terminal(d, put, wipers);
  yield;
  d.finish();
  yield;
  put.finish();
}
