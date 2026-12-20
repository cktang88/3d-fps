import { stationAngles } from './TidewayService.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DetailLayer, combineDetail, detailMaterial } from '../DetailLayer.js';
import { stationPaperwork } from './TidewayPrint.js';
import { pierFittings, platformFittings } from './TidewayPier.js';
import { gateOffset, raiseDetail, stopFloor } from './TidewayFinish.js';
import { seaMaterial } from './TidewayHarbour.js';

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
  // Two-group espresso machine. The enamel shell is one bevelled extrusion
  // of its side profile: a recess for the cups under a rounded brow that
  // carries the groups. Stainless fascia, twin gauges, button pads, steam
  // wands, a slotted drip tray and a railed cup warmer with stacked cups.
  const a = x-1.86, f = u => z-u, base = 1.22, chrome = 0xc4c9cd;
  const side = new THREE.Shape([[-0.36,0],[0.12,0],[0.12,0.29],[0.24,0.31],[0.27,0.35],[0.27,0.55],
    [0.24,0.6],[-0.33,0.6],[-0.36,0.57]].map(([u,v]) => new THREE.Vector2(u,v)));
  const shell = new THREE.ExtrudeGeometry(side,{ depth:0.72, bevelEnabled:true, bevelThickness:0.014,
    bevelSize:0.014, bevelSegments:3, curveSegments:4 });
  // Brushed stainless body; only the side panels are red enamel, inset.
  d.add(shell.rotateY(halfPi).translate(a-0.36,base,z),0xb4b9bd,'stainless');
  for (const t of sides) {
    const panel = new THREE.ShapeGeometry(new THREE.Shape([[-0.3,0.04],[0.08,0.04],[0.08,0.27],[0.2,0.33],[0.22,0.5],[-0.28,0.54]]
      .map(([u,v]) => new THREE.Vector2(u,v))));
    d.add(panel.rotateY(t > 0 ? halfPi : -halfPi).translate(a+t*0.375,base,z),0xa3312b,'enamel');
  }
  // Stainless splash plate at the back of the cup recess.
  d.box(a,base+0.17,f(0.137),0.7,0.24,0.004,chrome,'glass');
  for (const u of [-0.3,0.06]) for (const t of sides) d.rod([a+t*0.3,1.18,f(u)],[a+t*0.3,base,f(u)],0.02,black,'laminate',10);
  d.box(a,base+0.45,f(0.288),0.7,0.17,0.006,chrome,'glass');
  put('roast',a,base+0.515,f(0.292),0.124,0.03,Math.PI);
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
    // Cup stacks on the warmer.
    for(let j=0;j<3;j++) turn(d,a+t*0.167,base+0.628+j*0.067,f(-0.05),
      [[0.048,0],[0.062,0.034],[0.07,0.09],[0.057,0.09],[0.046,0.045]],cream,'laminate',12);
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
  // A demitasse under the second group.
  const cup = a+0.19;
  turn(d,cup,base+0.05,f(0.19),[[0.03,0],[0.038,0.03],[0.042,0.062],[0.037,0.062],[0.034,0.046]],cream,'laminate',14);
  d.rod([cup,base+0.1,f(0.19)],[cup,base+0.105,f(0.19)],0.035,0x5f2915,'laminate',14);
  d.add(new THREE.TorusGeometry(0.019,0.005,5,10).translate(cup+0.043,base+0.085,f(0.19)), cream, 'laminate');
  const grinder = x+1.86;
  // The grinder stands on its plinth (top 1.46 m).
  turn(d,grinder,1.46,z,[[0.151,0],[0.168,0.04],[0.13,0.13],[0.13,0.237],[0.149,0.25],[0.149,0.289],[0,0.289]],brass);
  turn(d,grinder,1.738,z,[[0.067,0],[0.159,0.156],[0.156,0.32],[0.141,0.352],[0,0.352]],0x542818,'glass');
  d.rod([grinder,2.086,z],[grinder,2.12,z],0.154,black);
  d.rod([grinder,1.624,z-0.095],[grinder,1.555,z-0.334],0.044,steel);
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
  for(const v of [-0.81,0.49]) d.box(x,3.063,z+v,4.425,0.021,0.042,warm,'light');
  // A low tray of pastries keeps the menu readable from either approach.
  put.flat('shadow',x+0.157,1.182,z-0.62,1.363,0.87);
  put.flat('shadow',a,1.182,z-0.173,1.331,1.468);
  d.box(x+0.157,1.217,z-0.62,0.805,0.068,0.461,0xc78a46,'wood',0.03);
  for(const u of [-0.08,0.15,0.38]) for(const v of [-0.72,-0.522]) {
    const dx = x+u+Math.sin(u*31+v*12)*0.012;
    // Enough segments that the rings stay round at the counter.
    const glaze = new THREE.TorusGeometry(0.066,0.032,10,28).rotateX(halfPi);
    const p = glaze.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getX(i), p.getZ(i));
      p.setY(i,p.getY(i)+Math.sin(a*4+u*23)*0.004-Math.cos(a*9+v*21)*0.004);
    }
    glaze.computeVertexNormals();
    put.flat('shadow',dx,1.253,z+v,0.26,0.253);
    d.add(new THREE.TorusGeometry(0.066,0.037,10,28).rotateX(halfPi).translate(dx,1.284,z+v),0xbf6c2d);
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
  // The café poster is a clean print (TidewayHall wallPrints).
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
function pier(d) {
  for (const s of sides) {
    // Cabling is clipped to the deck soffit, clear of both passages: an
    // orange powder-coated conduit and a galvanised one, in 2.8 m lengths
    // joined by couplers. Smooth finishes, as a scanned finish stretches
    // along a rod this long.
    for(const dz of [0.89,1.11]) {
      const z=-20+s*dz, n=7, L=19.82/n;
      for (let k=0;k<n;k++) d.rod([-9.91+k*L,2.51,z],[-9.91+(k+1)*L,2.51,z],0.052,dz<1?orange:silver,dz<1?'enamel':'metal',12);
      for (let k=1;k<n;k++) d.rod([-9.95+k*L,2.51,z],[-9.87+k*L,2.51,z],0.061,dz<1?0xa4521f:0x8d9598,'metal',12);
    }
    for (let j=-4;j<=4;j++) {
      const u = j * 2.23;
      d.box(u,2.409,-20+s*1.176,0.081,0.077,0.85,steel,'metal');
      d.box(u,2.58125,-20+s*1.55,0.081,0.2675,0.079,steel,'metal');
      d.bolt(u,2.356,-20+s*1.55,0.045,brass,0,-1,0);
    }
  }
}

// Plant on the upper wall of each ticket hall, as on a UK terminal at
// night: a louvred exhaust grille set in the wall (aluminium frame, raked
// blades, bird mesh behind them) and a split-system condenser on wall
// brackets, its insulated refrigerant lines boxed in white trunking that
// runs up into the wall. x, y, z is the old cassette's centre; f is the
// direction the wall faces.
function wallPlant(d, x, y, z, f) {
  const wall = x - 0.11 * f, out = dx => wall + f * dx;
  const alu = 0xa9afb2, cabinet = 0xd2d4d0, trunk = 0xe2e3df, grille = 0x2a2d30;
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
  // Condenser cabinet on two brackets with rubber feet.
  const cz = z + 0.75, cy = y + 0.02, front = out(0.38);
  d.box(out(0.22), cy, cz, 0.32, 0.8, 0.95, cabinet, 'powder', 0.015);
  for (const e of sides) {
    const bz = cz + e * 0.33;
    d.box(out(0.006), y - 0.48, bz, 0.012, 0.2, 0.06, 0x5e6366, 'metal');
    d.box(out(0.24), y - 0.405, bz, 0.46, 0.04, 0.04, 0x5e6366, 'metal');
    d.rod([out(0.012), y - 0.56, bz], [out(0.42), y - 0.425, bz], 0.012, 0x5e6366, 'metal', 6);
    d.box(out(0.22), y - 0.38, bz, 0.08, 0.012, 0.05, 0x151617, 'rubber');
  }
  // Fan behind a round guard on the left of the front, coil slats right.
  const fz = cz - 0.14;
  d.add(new THREE.CircleGeometry(0.3, 24).rotateY(f * halfPi).translate(front + f * 0.001, cy, fz), 0x141617, 'paint');
  for (let i = 0; i < 3; i++) d.box(front - f * 0.03, cy, fz, 0.01, 0.5, 0.1, 0x3a3d40, 'metal', 0, 0, i * Math.PI / 1.5 + 0.3);
  d.rod([front - f * 0.04, cy, fz], [front + f * 0.006, cy, fz], 0.05, grille, 'metal', 12);
  for (const r of [0.1, 0.17, 0.24, 0.3]) d.add(new THREE.TorusGeometry(r, 0.004, 3, 28).rotateY(halfPi).translate(front + f * 0.006, cy, fz), grille, 'metal');
  for (let i = 0; i < 4; i++) d.box(front + f * 0.006, cy, fz, 0.006, 0.6, 0.008, grille, 'metal', 0, 0, i * halfPi / 2);
  for (let i = 0; i < 10; i++) d.box(front + f * 0.002, cy - 0.32 + i * 0.07, cz + 0.33, 0.004, 0.012, 0.22, 0x9a9d9b, 'metal');
  d.box(front + f * 0.002, cy + 0.33, cz + 0.33, 0.003, 0.04, 0.12, 0x5a6064, 'metal');
  // Service valve cover, the two insulated lines and the trunking.
  d.box(out(0.2), cy - 0.2, cz + 0.481, 0.12, 0.16, 0.012, cabinet, 'powder');
  for (const [dy, r] of [[-0.24, 0.016], [-0.16, 0.012]]) d.rod([out(0.2), cy + dy, cz + 0.487], [out(0.2), cy + dy, cz + 0.63], r, 0x151617, 'rubber', 8);
  d.box(out(0.12), cy - 0.2, cz + 0.68, 0.16, 0.13, 0.1, trunk, 'powder', 0.008);
  d.box(out(0.04), y + 0.33, cz + 0.68, 0.075, 1.0, 0.1, trunk, 'powder', 0.008);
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
    const r = (p.getX(i)-lamp)**2 + (p.getY(i)-2.48)**2;
    const light = 0.024+0.25*Math.exp(-3*r);
    color.setXYZ(i,light,light*0.63,light*0.31);
  }
  g.setAttribute('color',color);
  d.add(g,0xffffff,'light');
  for (let k=-1;k<=1;k++) d.box(c+k*0.61,1.93,-3.514,0.011,1.47,0.018,0x573927);
  d.box(lamp,2.587,-3.78,0.56,0.18,0.353,steel,'metal');
  d.box(lamp,2.493,-3.78,0.513,0.022,0.306,new THREE.Color(0xffdaaf).multiplyScalar(1.7),'light');
  const shelf = c+s*0.456;
  for (const y of [1.665,2.074,2.48]) d.box(shelf,y,-3.676,0.766,0.035,0.35,0x8f6044,'wood');
  for (const t of sides) d.box(shelf+t*0.397,2.068,-3.676,0.028,0.856,0.35,0x654636,'wood');
  for (let i=0;i<(s<0?6:4);i++) {
    const u = shelf+s*(0.319-i*0.085);
    d.box(u,1.839,-3.67,0.077,0.31,0.284,i%3?0x435462:0x8c5b3f);
    d.box(u,1.89,-3.815,0.054,0.134,0.009,0xd6bf93,'laminate');
    d.box(u,1.745,-3.815,0.021,0.021,0.01,ink);
  }
  // Brackets on the header carry the boarding lightboxes over the glass.
  for (const k of sides) {
    d.box(c+k*0.46,2.526,-4.302,0.035,0.312,0.038,silver,'metal');
    d.box(c+k*0.46,2.658,-4.302,0.096,0.047,0.078,steel,'metal');
  }
  d.box(c,2.86,-4.785,0.195,0.174,0.04,ink,'metal');
  d.box(c,2.86,-4.809,0.123,0.111,0.019,0xff4659,'light');
}

function ticketOffice(d) {
  d = indoors(d);
  // Continue the counter hood up to a flush enamel sign carrier.
  const x = -16.7;
  d.box(x,3.55,-4.075,4.12,1.036,1.348,black);
  d.box(x,4.083,-4.086,4.23,0.067,1.418,0xa7adb0,'glass');
  d.box(x,3.047,-4.758,4.17,0.046,0.07,0xa7adb0,'glass');
  for (const s of sides) {
    d.box(x+s*1.984,3.55,-4.745,0.091,0.97,0.063,steel,'metal');
    // Oak pilasters turn the ticket counter into the side walls.
    const end = x+s*2.594;
    d.box(end,2.24,-3.514,0.951,4.44,0.092,ink);
    flutes(d,end,2.251,-3.57,0.86,4.01,Math.PI);
    d.box(end,0.15,-3.563,0.953,0.264,0.119,steel,'metal');
    d.box(x+s*1.977,1.928,-3.954,0.084,1.492,0.94,0x815835,'wood');
    bookingWindow(d,x+s*0.966,s);
  }
  // A short soffit frames the roof trusses without sealing the room.
  // Its lights sit in an aluminium channel with end caps.
  d.box(-16.66,4.509,-4.172,6.377,0.143,1.959,steel,'metal');
  d.box(-16.66,4.41,-5.02,6.23,0.055,0.09,0xa7adb0,'glass');
  d.box(-16.66,4.38,-5.02,6.17,0.006,0.06,new THREE.Color(0xfff1dc).multiplyScalar(1.5),'light');
  for (const s of sides) d.box(-16.66+s*3.117,4.41,-5.02,0.012,0.06,0.096,0x3a3e42,'laminate');
  // End the return before the Pier 06 lightbox and its jamb.
  d.box(-13.779,4.497,-7.218,0.702,0.151,4.14,steel,'metal');
  d.box(-13.895,4.395,-7.218,0.09,0.055,3.94,0xa7adb0,'glass');
  d.box(-13.895,4.366,-7.218,0.06,0.006,3.9,new THREE.Color(0xfff1dc).multiplyScalar(1.5),'light');
  d.box(-13.566,0.21,-7.161,0.138,0.377,5.214,steel,'metal');
  d.box(-13.574,0.419,-7.151,0.159,0.044,5.235,brass,'metal');
  for (const s of sides) {
    for(let k=-3;k<=3;k++) d.bolt(-13.637,2.073+s*1.05,-6.82+k*0.603,0.013,silver,-1,0,0);
    d.box(-13.627,2.073+s*1.05,-6.82,0.022,0.057,3.919,0xb0afac,'metal');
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
        // A recessed opal strip between aluminium lips, capped at both ends.
        d.box(s*20.227,1.971,post,0.148,2.847,0.283,black);
        d.box(s*20.302,2.012,post,0.004,2.575,0.05,new THREE.Color(post < 0 ? 0xdcebff : 0xffdcb8).multiplyScalar(0.8),'light');
        for (const k of sides) d.box(s*20.316,2.012,post+k*0.034,0.03,2.6,0.016,0xa7adb0,'glass');
        for (const k of sides) d.box(s*20.316,2.012+k*1.3,post,0.03,0.012,0.084,0x3a3e42,'laminate');
      }
    }
    for (const t of sides) {
      const u = t*2.768;
      // Galvanised channel fins framing the route board; the profiled
      // cladding either side is in TidewayHarbour.
      for (let j=-1;j<=1;j++) d.box(s*20.216,2.843,u+j*0.153,0.115,4.593,0.095,0x7b8287,'metal');
    }
  }
}

function departureLobbies(d, put) {
  d = indoors(d);
  // East lobby only: the west gate wall is the core's porcelain service
  // wall (TidewayHall westGateWall).
  for (const s of [1]) {
    // The back wall's upper panels and the gate wall lining are in
    // TidewayHall. A shallow light tray caps the lettering.
    d.box(33.278*s,0.764,0,0.057,0.164,4.783,ink);
    d.box(33.347*s,3.219,0,0.227,0.094,4.733,black);
    d.box(33.41*s,3.165,0,0.082,0.029,4.285,hot,'light');
    for (const t of sides) {
      const z = 3.11*t;
      d.box(33.269*s,2.741,z,0.062,4.096,0.974,ink);
      flutes(d,33.3*s,2.749,z,0.95,4.135,s*halfPi);
      d.box(33.281*s,4.75,4.365*t,0.079,0.226,4.02,0x8d9397,'stainless');
    }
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
  d.box(14.05,1.847,9.658,1.086,0.593,0.071,black);
  put('clear',14.05,1.847,9.616,1.004,0.502,Math.PI);
  for (const s of sides) {
    d.box(14.05+s*1.899,1.746,9.715,0.098,3.364,0.134,silver,'metal');
    // Brass corner posts close the saw cut where each angled storefront
    // meets the plaster. Recess the poster beside the reader.
    d.box(11.919*s,2.55,-1.278*s,0.153,4.36,0.146,steel,'metal');
    d.box(11.942*s,2.226,-1.203*s,0.069,3.22,0.038,brass,'metal');
    d.box(11.914*s,2.368,-0.08*s,0.099,1.579,1.103,steel,'metal');
    // The recess holds a clean poster (TidewayHall wallPrints).
    d.box(11.962*s,2.368,-0.08*s,0.038,1.531,1.055,ink);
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
    const u=6.3*s,v=-s*2.25;
    // The check-in desks and the pylon's head are built in TidewayHall.
    // Split-flap board enclosures, overhead service spine and a line of
    // recessed downlights follow the trusses on either side of the hall.
    // Suspended linear luminaires: white powder-coated bodies on drop rods
    // with an opal diffuser underneath.
    for(let j=-9;j<=9;j++) {
      const x=j*2;
      d.box(x+0.164,5.36,s*4.73,0.11,0.075,1.2,0xe6e8e4,'powder');
      d.box(x+0.164,5.32,s*4.73,0.092,0.01,1.16,new THREE.Color(0xfff1dc).multiplyScalar(1.6),'light');
      for(const k of sides) d.rod([x+0.164,5.4,s*4.73+k*0.45],[x+0.164,5.5,s*4.73+k*0.45],0.005,black,'metal',4);
    }
    for (const z of [4.24,5.08]) d.box(0,5.54,s*z,39.88,0.117,0.085,0xe6e8e4,'powder');
    for(const z of [-2.683,2.683]) {
      d.box(s*0.295,4.91,z,0.062,2.66,0.091,silver,'metal');
      for(let i=-3;i<=3;i++) d.bolt(s*0.329,4.91+i*0.392,z,0.029,brass,s,0,0);
    }
    // Ribbed thresholds sit below the illuminated guide at each doorway.
    // The exterior doors have their own entrance matting (TidewayHall).
    for (const [x,z] of [[11.7,3.05]]) {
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
    // White like the trusses and ducts above it.
    d.box(wall,4.8,0,0.54,0.18,19.58,0xe6e8e4,'powder');
    for (const t of sides) {
      const x = wall + 0.205*t;
      // Wall-mounted linear fitting under the rail: aluminium U-channel,
      // recessed opal diffuser and end caps. The wall lining is in TidewayHall.
      for (const z of [-4.9, 4.9]) {
        d.box(x+t*0.012,4.585,z,0.09,0.05,9.7,0xa7adb0,'glass');
        d.box(x+t*0.012,4.556,z,0.07,0.012,9.66,s<0 ? 0xffdcb8 : 0xdcebff,'light');
        for (const k of sides) d.box(x+t*0.012,4.583,z+k*4.856,0.096,0.056,0.012,0x3a3e42,'laminate');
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
      d.box(s*32.72,1.87,t*1.871,0.06,2.546,1.3,ink);
      flutes(d,s*32.69,1.87,t*1.871,1.29,2.546,-s*halfPi);
      for (const h of [0.571,3.159]) d.box(s*32.565,h,t*1.875,0.222,0.066,1.32,brass,'metal');
      const tx=s*31.16,tz=t*3.47;
      for(const q of sides) {
        inlay(tx,0.013,tz+q*0.69,2.35,0.039,brass,'metal');
        inlay(tx,0.0145,tz+q*0.618,2.35,0.063,0xc49155);
      }
      for(let j=0;j<7;j++) {
        inlay(tx+s*(0.92-j*0.184),0.017,tz,0.084,1.11,steel,'metal');
      }
      // Four marker lights at each sill; on the east forecourt one has
      // failed (a dark lens) and one was lost and plated over.
      for(let j=0;j<4;j++) {
        const dead = s > 0 && ((t > 0 && j === 1) || (t < 0 && j === 3));
        inlay(tx-1.21*s,0.0195,tz+0.27*(j-1.5),0.073,0.139,dead ? (t < 0 ? steel : 0x1c2a2e) : mint,dead ? 'metal' : 'light');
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
  }
}

function waitingAreas(detail, inserts, benches) {
  // On the raised tram platform the same dressing stands on its floor.
  const on = lift => {
    const put = (id, x, y, ...rest) => inserts(id, x, y + lift, ...rest);
    put.flat = (id, x, y, ...rest) => inserts.flat(id, x, y + lift, ...rest);
    return [raiseDetail(detail, lift), put];
  };
  // Hall benches are beam seating, built in TidewayHall.
  for (const { x, z, dir, y: lift = 0 } of benches.filter(b => !b.hall)) {
    const [d, put] = on(lift);
    const yaw = face(dir);
    const exterior = Math.abs(z) > 10;
    const back = z - dir*0.279;
    // Only the street benches carry graffiti and weathered seat pans.
    if (exterior) put('spray', x,0.277,z+dir*0.424,3.067,0.472,yaw,{ mirror: x < 0 });
    put.flat('shadow',x,exterior?0.01:0.015,z+dir*0.225,4.331,1.334,yaw);
    for (const s of sides) {
      const a = x+s*1.559;
      // A continuous arm rail, powder coated graphite like the cheeks, plugs
      // into the steel cheek at both ends. Bright stainless read as plastic.
      d.pipe([[a,0.77,z-dir*0.331],[a,0.884,z-dir*0.29],[a,0.896,z+dir*0.237],
        [a,0.869,z+dir*0.318],[a,0.766,z+dir*0.339]],0.029,0x33383c,'powder',6,8);
      d.box(a,0.793,z+dir*0.33,0.081,0.031,0.089,black);
    }
    for (let i = -2; i <= 2; i++) {
      const u = x+i*0.63;
      // Retain some newly replaced planks among the older split veneers.
      if (exterior && (i+Math.round(x))%3) {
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
  const x = 6.924, z = 14.731, [d, put] = on(stopFloor(x, z));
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
    const put = on(stopFloor(u, v))[1];
    // Flat slips cast no shadow; on the polished hall floor the grime
    // decal read as a dark smudge, so only the outdoor scraps keep it.
    if (Math.abs(u) > 20 || Math.abs(v) > 10) put.flat('shadow',u,y,v,0.438,0.292,angle);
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
  // The east lobby's south machine is out of order, bagged and taped.
  if (s > 0 && z < 0) hoodMachine(d, x, z, s);
  if (z > 0 && s > 0) {
    put('repair',s*32.744,1.659,4.792,0.593,0.593,yaw,{ roll: -0.061, curl: 0.009 });
    put('edge',x-s*0.052,up(512),right(206),0.068,0.031,yaw,{ roll: -0.132 });
    put('flysheets',s*32.526,1.583,2.025,0.736,1.106,yaw,{ roll: 0.052 });
  }
}

// A machine taken out of use: black polythene drawn over its whole face,
// sagging into the screen and keypad recesses and gathered round the
// sides, held by hazard tape across the top, the middle and the foot, with
// a printed OUT OF ORDER notice taped over the screen.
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
  g.fillText('or buy on board with a card.', 256, 252, 460);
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
  const m = new THREE.MeshStandardMaterial({ name: 'tideway-ooo-notice', map: t, roughness: 0.75, metalness: 0,
    emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 });
  oooMats.set(level, m);
  return m;
}
function hoodMachine(d, x, z, s) {
  const W = 1.17, H = 1.86, yc = 1.9;
  // Sag (+ out toward the customer) over the face, local u along the
  // machine (world z), v up.
  const sag = (u, v) => {
    const au = Math.abs(u), edge = Math.max(0, au - 0.5) / 0.085;
    // Clear of the face, and drawn out over the card reader's hood.
    let w = 0.06 + 0.012 * Math.sin(u * 23 + v * 3) * (0.5 + 0.5 * Math.sin(v * 7.3));
    w += 0.075 * Math.exp(-(((s * u - 0.276) / 0.17) ** 2) - ((v + 0.51) / 0.17) ** 2);
    w += 0.018 * Math.exp(-(((v + 0.62) / 0.12) ** 2)) * (au < 0.4 ? 1 : 0.3);
    w -= 0.03 * Math.exp(-(((u + 0.06) / 0.24) ** 2) - ((v - 0.05) / 0.2) ** 2);
    w -= 0.012 * Math.exp(-(((u + 0.33) / 0.1) ** 2) - ((v + 0.35) / 0.1) ** 2);
    w += 0.004 * Math.sin(v * 41 + u * 9) * Math.exp(-(((v + 0.85) / 0.12) ** 2));
    return w - 0.06 * Math.min(edge, 1) ** 2;
  };
  const place = g => g.rotateY(-s * halfPi).translate(x - s * 0.004, yc, z);
  const sheet = new THREE.PlaneGeometry(W, H, 30, 44), p = sheet.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getY(i);
    p.setZ(i, sag(u, v));
    p.setX(i, u * (1 - 0.035 * Math.exp(-(((v + 0.93) / 0.06) ** 2))));
  }
  sheet.computeVertexNormals();
  d.add(place(sheet), 0x0e0f10, 'laminate');
  // Hazard tape: bands of the same sheet lifted a little, yellow with
  // black chevrons in short runs.
  for (const [v0, k] of [[0.84, 0], [-0.1, 1], [-0.86, 2]]) {
    for (let i = 0; i < 12; i++) {
      const u0 = -W / 2 - 0.02 + i * (W + 0.04) / 12, u1 = u0 + (W + 0.04) / 12;
      const g = new THREE.PlaneGeometry(u1 - u0, 0.048, 3, 1), q = g.attributes.position;
      for (let j = 0; j < q.count; j++) {
        const u = (u0 + u1) / 2 + q.getX(j), v = v0 + q.getY(j) + 0.012 * Math.sin(u * 3 + k);
        q.setXYZ(j, u, v, sag(Math.max(-0.58, Math.min(0.58, u)), v) + 0.003);
      }
      g.computeVertexNormals();
      d.add(place(g), (i + k) % 2 ? 0x15130f : 0xd8b21c, 'laminate');
    }
  }
  // The notice over the screen, its corners under clear tape.
  const n = new THREE.PlaneGeometry(0.36, 0.25, 6, 4), q = n.attributes.position;
  for (let j = 0; j < q.count; j++) {
    const u = -0.05 + q.getX(j), v = 0.15 + q.getY(j);
    q.setXYZ(j, u, v, sag(u, v) + 0.005 + 0.004 * Math.sin(q.getX(j) * 12));
  }
  n.computeVertexNormals();
  d.level.mesh(oooNotice(d.level), place(n), { cast: false });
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
    for (const mid of [0, -15.45]) wallPlant(d, s * 32.624, 4.487, mid + (s > 0 && mid === 0 ? 3.1 : 0), -s);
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

export function tidewayDetail(level, benches, wipers, streetcars) {
  const d = new DetailLayer(level);
  const put = stationInserts(level);
  streetcars(d, put);
  cafe(d, put);
  waitingAreas(d, put, benches);
  harbour(level);
  pier(d);
  pierFittings(d,put);
  platformFittings(d,put);
  ticketOffice(d);
  entranceCases(d,put);
  departureLobbies(d,put);
  clockHalls(d,put);
  concourse(d, put);
  terminal(d, put, wipers);
  d.finish();
  put.finish();
}
