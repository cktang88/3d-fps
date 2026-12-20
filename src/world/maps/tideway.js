import { bulletin, sailings } from './TidewayService.js';
import * as THREE from 'three';
import { ageSign, signMaterial, signPanel } from './Signage.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tidewayDetail } from './TidewayDetail.js';
import { streetcar } from './TidewayTram.js';
import { hallFrontage, litterBins, stopBays, stopFurniture, streetLayers, tramStop, tramStreet } from './TidewayStreet.js';
import { BOARD, booth, doorLeafClips, hallClips, hallDetail, infoDesk, islandAt, quayGlass } from './TidewayHall.js';
import { forecourtCars } from './TidewayCars.js';
import { harbourDetail, parapetMaterial, skyline, windbreakGlass } from './TidewayHarbour.js';
import { STOP, edgeStone, gateOffset, hallFloor, officeWindows, platform, platformPosts, quayAds, stopFloor, ticketIslands, tramAds } from './TidewayFinish.js';
import { platformPrint } from './TidewayPrint.js';
import { drawLineMap, drawNetworkMap, drawPoster, marksFor } from './TidewayArtwork.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const trim = { nav: false, collide: false, map: false, cast: false };
const high = { nav: false, map: false };
const sides = [-1, 1];
const halfPi = Math.PI / 2;
const ink = '#071c30', mint = '#4bf4ed', rose = '#ff609d', sand = '#ffbf56';
// The street atlas's lightbox posters, ad0 to ad13 in order (TidewayArtwork).
// tramAds and quayAds in TidewayFinish name these cells too.
const STREET_ADS = ['fernwave', 'solway', 'ferry06', 'nightRoute', 'lumen', 'harbourHome', 'unattended',
  'wreck', 'jazz', 'meridian', 'dayTicket', 'northwall', 'noSmoking', 'westport'];

// Join matching roof slopes on the vertical ridge plane. Square-cut beams
// would overlap at the bottom of the ridge and open a gap at the top.
function roofMember(level, material, x, peak, eave, run, width, depth) {
  const g = new THREE.BoxGeometry(width, depth * Math.hypot(1, (eave-peak)/run), Math.abs(run));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) + run/2;
    p.setXYZ(i, x+p.getX(i), p.getY(i) + (Math.abs(z) < 0.001 ? peak : eave), z);
  }
  g.computeVertexNormals();
  return level.mesh(material, g, { worldUV: 1 });
}

// Paired vertices at each turn form one continuous painted strip. Every
// segment shares its end with the next, including at the chevron tips.
// A square lattice member: four chords and alternating diagonal bracing on
// each face, in weathered crane paint.
function lattice(d, p, q, w, color = 0xa8551c) {
  const axis = q.clone().sub(p), len = axis.length();
  axis.normalize();
  const side = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0));
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const norm = new THREE.Vector3().crossVectors(side, axis).normalize();
  const corner = (i, t) => p.clone().addScaledVector(axis, t)
    .addScaledVector(side, (i === 1 || i === 2 ? 0.5 : -0.5) * w).addScaledVector(norm, (i > 1 ? 0.5 : -0.5) * w);
  for (let i = 0; i < 4; i++) d.rod(corner(i, 0), corner(i, len), 0.06, color, 'paint', 6);
  const bays = Math.max(2, Math.round(len / (w * 1.2)));
  for (let j = 0; j < bays; j++) {
    const t0 = j * len / bays, t1 = (j + 1) * len / bays;
    for (let f = 0; f < 4; f++) {
      const a = f, b = (f + 1) % 4;
      d.rod(corner(j % 2 ? a : b, t0), corner(j % 2 ? b : a, t1), 0.032, color, 'paint', 4);
    }
  }
}

function marking(level, material, y, width, points, offset = 0) {
  const vertices = [], index = [];
  let prev;
  for (let i = 0; i < points.length; i++) {
    const [x,z] = points[i];
    const next = i+1 < points.length
      ? new THREE.Vector2(points[i+1][1]-z, x-points[i+1][0]).normalize() : prev;
    const join = next.clone().add(prev ?? next).normalize();
    join.multiplyScalar(1 / join.dot(next));
    for (const d of [offset + width/2, offset - width/2]) vertices.push(x+join.x*d,y,z+join.y*d);
    const j = i*2;
    if (i) index.push(j-2,j-1,j, j,j-1,j+1);
    prev = next;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices,3));
  g.setIndex(index);
  g.computeVertexNormals();
  level.mesh(material, g, { ...trim, worldUV: 1 });
}

// All passenger information, from validation screens to the split-flap board,
// shares one texture. The last two rows are north- and south-facing adverts.
function makeSigns(level) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 2048;
  const ctx = canvas.getContext('2d'), cells = {};
  const rect = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const type = (label, x, y, size, col, maxWidth = 480) => {
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.fillStyle = col; ctx.fillText(label, x, y, maxWidth);
  };
  function tile(id, x, y, w, h, graphic) {
    cells[id] = [x, y, w, h];
    ctx.save(); ctx.translate(x, y);
    // Oblique reflections and worn paint must never spill into a neighbour.
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    rect(0, 0, w, h, ink); graphic(); ctx.restore();
  }
  [
    ['A', 'ARRIVALS', mint], ['B', 'TRAM LINK', rose], ['C', 'PIER 06', sand], ['D', 'EAST HALL', mint],
    ['E', 'WEST HALL', rose], ['T', 'TIDEWAY', mint], ['06', 'BOARDING', sand], ['1', 'QUAY', mint],
    ['M', 'MOON CAFE', rose], ['i', 'TICKETS', mint], ['03', 'NIGHT LINE', rose], ['W', 'WESTPORT', sand],
  ].forEach(([id, title, col], i) => tile(id, (i % 4) * 512, Math.floor(i / 4) * 128, 512, 128, () => {
    // Individually secured light boxes. A rebated black gasket surrounds
    // the colored ID; the thin silver reveal remains visible under the lip.
    rect(0,0,512,128,'#394451'); rect(5,5,502,118,'#7e827b');
    rect(7,7,498,114,'#0e1518'); rect(10,10,492,108,'#162937');
    rect(16,15,103,98,col); rect(121,12,3,104,'#060d16');
    ctx.textAlign='center'; type(id,67,96,89,ink,89); ctx.textAlign='left';
    type(title,139,80,64,'#eef0e8',348);
    rect(140,89,346,2.5,col);
    const caption = ['Ferry terminal','Tram interchange','Ferry departures','East concourse',
      'West concourse','Passenger terminal','Ferry departures','Waterfront',
      'Coffee & pastries','Fares & information','Old Port   /   Junction','Passenger terminal'][i];
    ctx.font='14px Arial, sans-serif'; ctx.fillStyle='#c3cfd3'; ctx.fillText(caption,140,108,228);
    if(id!=='T') type('TIDEWAY',419,108,12.5,col,66);
    // The tram destination is behind a dot matrix. All other route legends
    // use uninterrupted vinyl lettering for reading from across the hall.
    if(id==='03') {
      for(let u=137;u<490;u+=3) rect(u,21,0.72,64,'#06101e99');
      for(let v=22;v<86;v+=3) rect(136,v,353,0.72,'#06101e99');
    }
    ageSign(ctx,0,0,512,128,713+i,'lightbox');
  }));
  tile('board', 0, 384, 1024, 512, () => {
    type('DEPARTURES', 28, 62, 49, '#edf3eb'); type('UPDATED', 666, 56, 22, '#b0c7c8'); type(bulletin, 825, 62, 49, mint);
    rect(24,76,976,3,mint);
    for(const [title,x] of [['TIME',39],['DESTINATION',192],['VESSEL',455],['PIER',616],['STATUS',703]])
      type(title,x,101,17,'#b0c7c8');
    // Small drums for times and names, one wide leaf for each complete
    // service message. Keep the blank flaps after the shorter place names.
    const flap = (label, x, y, w, col, count = 1) => {
      const step = w / count;
      rect(x - 1, y - 1, w + 2, 57, '#060b10');
      ctx.textAlign = 'center';
      for (let i = 0; i < count; i++) {
        const u = x + i * step;
        rect(u + 1, y + 1, step - 2, 53, '#1e2932');
        rect(u + 1, y + 2, step - 2, 26, (i + Math.floor(y / 60)) % 3 ? '#2a3741' : '#303c45');
        rect(u + 1, y + 1, step - 2, 1, '#808389');
        const glyph = count === 1 ? label : label[i];
        if (glyph) type(glyph, u + step / 2, y + 41, count === 1 ? 34 : 37, col, step - (count === 1 ? 14 : 3));
        rect(u, y + 27, step, 1.7, '#000007aa');
        for (const dx of [1, step - 2]) rect(u + dx, y + 25, 1, 6, '#90918c');
      }
      ctx.textAlign = 'left';
    };
    // At 20:12: the 19:50 has sailed, the 20:25's gate has shut, and the
    // wind has delayed one sailing and cancelled another; the reason runs
    // along the matrix line under the flaps.
    sailings.slice(0,6).forEach(([time,place,vessel,pier,note],i) => {
      const ship = vessel.replace(/^(MS|MV) /,'').toUpperCase();
      const status = note.toUpperCase();
      const col = /^(DELAYED|CANCELLED)/.test(status) ? rose : status.includes('CLOSED') ? sand
        : status==='DEPARTED' ? '#9fb1b4' : '#e2f3ee';
      const y = 109 + i * 60;
      flap(time,29,y,148,sand,5);
      // Keep a blank drum between even the longest name and the vessel.
      flap(place.toUpperCase(),182,y,262,'#f3f1e5',13);
      flap(ship,449,y,152,'#c9d3cf',7);
      flap(pier,606,y,80,mint);
      flap(status,691,y,306,col);
    });
    // The backlight behind the flaps is uneven: older tubes at one end
    // and a slightly dim row.
    const lamp = ctx.createLinearGradient(0, 0, 1024, 0);
    lamp.addColorStop(0, 'rgba(0,0,0,0.12)'); lamp.addColorStop(0.45, 'rgba(0,0,0,0)'); lamp.addColorStop(1, 'rgba(0,0,0,0.05)');
    ctx.fillStyle = lamp; ctx.fillRect(0, 0, 1024, 512);
    rect(24, 289, 976, 55, 'rgba(0,0,0,0.08)');
    // Amber dot-matrix message line along the foot.
    rect(24, 468, 976, 36, '#060c10');
    type('21:30 BAY CENTRAL CANCELLED DUE TO HIGH WINDS  \u00b7  USE A HELP POINT FOR TRAVEL ADVICE', 38, 494, 20, '#ffb547', 948);
    for (let u = 25; u < 1000; u += 3) rect(u, 469, 0.8, 34, '#060c10aa');
    for (let v = 470; v < 504; v += 3) rect(24, v, 976, 0.8, '#060c10aa');
  });
  tile('menu', 1024, 384, 512, 512, () => {
    rect(12,12,488,488,'#20272b');
    ctx.strokeStyle='#cc9e74'; ctx.lineWidth=2; ctx.strokeRect(22,22,468,468);
    ctx.fillStyle='#ffe0aa'; ctx.font='italic 30px Georgia, serif';
    ctx.fillText('Moon Cafe',45,69);
    type('AFTER HOURS',221,68,30,'#eba184',246);
    rect(44,86,423,2,'#cc9e74');
    ['Flat white','Cold brew','Matcha','Custard','Choux'].forEach((item,i)=>{
      const y=145+i*67;
      ctx.font='bold 47px Georgia, serif'; ctx.fillStyle='#fff0cd'; ctx.fillText(item,45,y,274);
      for(let x=321;x<364;x+=8) rect(x,y-3,3,3,'#ccb597');
      ctx.fillStyle='#e8c499'; ctx.font='42px Georgia, serif';
      ctx.fillText(['3.50','4.00','3.50','2.50','2.50'][i],382,y,84);
    });
    rect(45,434,424,2,'#cc9e74');
    ctx.font='italic 20px Georgia, serif'; ctx.fillStyle='#e8c499';
    ctx.fillText('Counter service until the last sailing',52,468,408);
  });
  // The LINK 03 strip map; the ferry link leaves from the Pier 06 row.
  tile('metro', 1536, 384, 512, 512, () => drawLineMap(ctx, 0, 0, 512));
  // Two rows of 1:2 lightbox posters (TidewayArtwork), with the network
  // map in the last square. Commercial adverts, operator fares and public
  // notices, so no one design repeats along a sightline.
  STREET_ADS.forEach((design, i) => tile('ad' + i, (i % 8) * 256, 896 + Math.floor(i / 8) * 512, 256, 512, () =>
    drawPoster(ctx, level.adPhotos, design, 0, 0, 256, 512)));
  tile('net', 1536, 1408, 512, 512, () => drawNetworkMap(ctx, 0, 0, 512));
  // Edge falloff distinguishes glass panels from enamel. The posters carry
  // their own uneven backlight and are printed film, so no screen lattice.
  for (const id of ['board','menu','metro','net',...STREET_ADS.map((_, i) => 'ad' + i)]) {
    const [x,y,w,h] = cells[id];
    if (!id.startsWith('ad')) {
      const g = ctx.createRadialGradient(x+w*0.45,y+h*0.33,16,x+w/2,y+h/2,h*0.81);
      g.addColorStop(0,'#defff70f'); g.addColorStop(1,'#09142719');
      rect(x,y,w,h,g);
    }
    ageSign(ctx,x,y,w,h,133+x+17*y,id==='menu'?'enamel':'glass');
  }
  platformPrint(ctx,tile,rect,type);
  const mat = signMaterial(canvas, 'tidewayDisplays', 0.64, 0.49);
  const inserts = [];
  const sign = (id, x, y, z, w, h, yaw = 0, floor = false) => {
    const [u, v, width, height] = cells[id];
    const g = v === 1920 ? new THREE.PlaneGeometry(w,h) : signPanel(w,h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (u + 3 + (width - 6) * uv.getX(i)) / canvas.width,
        1 - (v + 3 + (height - 6) * (1 - uv.getY(i))) / canvas.height);
    }
    if (floor) g.rotateX(-halfPi);
    g.rotateY(yaw).translate(x, y, z);
    // These non-occluding inserts share the station atlas. Merge once
    // outside the structural batches so the deck stays independently culled.
    if (v === 1920) inserts.push(g);
    else level.mesh(mat, g, trim);
  };
  sign.map = mat.map;
  sign.cells = cells;
  sign.finish = () => {
    const mesh = new THREE.Mesh(mergeGeometries(inserts), mat);
    mesh.name = 'tideway-prints';
    mesh.matrixAutoUpdate = false;
    level.group.add(mesh);
  };
  return sign;
}

export function build(level) {
  const box = level.box.bind(level), beam = level.beam.bind(level), cyl = level.cyl.bind(level);
  const prop = level.prop.bind(level), light = level.interiorLight.bind(level);
  const edge = (m, x, y, z, w, h, d) => box(m, x, y, z, w, h, d, trim);
  const sign = makeSigns(level);
  const dark = 'metalDark', silver = 'steel', cool = 'lightCool';
  // Soft amber room light keeps the blinds legible against the lit cabin.
  const warm = level.mats.get('light').clone();
  warm.emissiveIntensity = 2.1;
  const enamel = (name, color, metalness = 0.3, roughness = 0.38, mottle = 1.05) => {
    const m = new THREE.MeshStandardMaterial({ name, color, metalness, roughness,
      normalMap: level.mats.get('metalPainted').normalMap, normalScale: new THREE.Vector2(0.24, 0.24) });
    // One linear-RGB lookup carries Super Shot's 2.5 m steel scan.
    // Reuse its green channel for specular breakup. Keep tinted glass smooth.
    if (level.enamelScan && name !== 'reflective') {
      m.map = level.enamelScan;
      m.customProgramCacheKey = () => 'tideway-enamel-v1-' + mottle;
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <map_fragment>', `
            vec3 wear = texture2D(map, vMapUv * 0.8).rgb - 0.502;
            diffuseColor.rgb *= clamp(1.0 + ${mottle.toFixed(2)} * wear.r + 0.25 * wear.b, 0.65, 1.35);`)
          .replace('#include <roughnessmap_fragment>', `
            float roughnessFactor = clamp(roughness + wear.g * 0.86, 0.15, 0.92);`);
      };
    }
    level.mats.surfaceOf.set(m, 'metal');
    return m;
  };
  const navy = enamel('navy', 0x123a51), ivory = enamel('porcelain', 0xe6eef0, 0.2, 0.42, 0.3);
  const gold = enamel('safetyOrange', 0xfba727), coral = enamel('linkRed', 0xed266b);
  const tint = enamel('reflective', 0x204457, 0.82, 0.09);
  function glow(name, emissive, emissiveIntensity = 1.5) {
    const m = new THREE.MeshStandardMaterial({ name, color: 0, emissive, emissiveIntensity });
    m.userData.noUnify = true;
    // Long runs are rows of 1.25 m linear fittings with dark joints, not
    // one continuous bar. Vertical and short pieces are unaffected.
    m.onBeforeCompile = sh => {
      sh.vertexShader = 'varying vec3 vLedPos;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 ledPos = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          ledPos = instanceMatrix * ledPos;
        #endif
        #ifdef USE_BATCHING
          ledPos = batchingMatrix * ledPos;
        #endif
        vLedPos = (modelMatrix * ledPos).xyz;`);
      sh.fragmentShader = 'varying vec3 vLedPos;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float ledRun = fract((vLedPos.x + vLedPos.z) / 1.25 + .5);
        float ledGap = min(ledRun, 1. - ledRun) * 1.25;
        totalEmissiveRadiance *= mix(.04, 1., smoothstep(.018, .03 + fwidth(ledRun) * 1.25, ledGap));`);
    };
    m.customProgramCacheKey = () => 'tideway-led';
    return m;
  }
  // Linear LED lines in aluminium channels: neutral white along the quay
  // side, warm white on the city side. Brand colour stays in the prints.
  const aqua = glow('tidewave', 0xdcebff), pink = glow('link', 0xffdcb8, 1.35);
  const beacon = glow('beacon', 0xff2414, 2.4);
  // Waist-height guide lines are dimmer than the overhead fittings.
  const aquaLow = glow('tidewaveLow', 0xdcebff, 0.65);
  const slab = (x, z, w, d, h, m = 'concreteWall') => box(m, x, h / 2, z, w, h, d);
  const pole = (x, z, bottom, height, r, m = silver) => cyl(m, V(x, bottom, z), V(x, bottom + height, z), r, 10, trim);
  const shade = (x, z, w, d, y) => level.rainShelter(box(navy, x, y, z, w, 0.2, d, high));
  const port = (at, w, y1 = 3.65) => ({ at, w, y0: 0, y1 });
  const face = side => side === 1 ? 0 : Math.PI;
  // On the raised tram platform these stand on its floor at y; the pylon
  // and totem bodies still run down into it from y 0.
  const pylons = (x, z, y, width, depth, base = 0) => {
    slab(x, z, width, depth, base + y, navy);
    edge(silver, x, base + 0.25, z, width + 0.05, 0.5, depth + 0.05);
    // A brushed steel collar where the old neon band was.
    edge(silver, x, base + y * 0.68, z, width + 0.04, 0.095, depth + 0.04);
  };
  function totem(x, z, i, orientX = false, reverse = (i + 1) % 4, y = 0) {
    const w = orientX ? 0.45 : 1.54, d = orientX ? 1.54 : 0.45;
    slab(x, z, w, d, y + 2.95, dark);
    edge(silver, x, y + 2.95, z, w + 0.024, 0.045, d + 0.024);
    edge(silver, x, y + 0.12, z, w + 0.06, 0.24, d + 0.06);
    for (const s of sides) {
      sign('ad' + (s > 0 ? i : reverse), x + (orientX ? s * 0.23 : 0), y + 1.58,
        z + (orientX ? 0 : s * 0.23), 1.34, 2.51, orientX ? s * halfPi : face(s));
      // An aluminium frame round each poster, so the face seen at a slant
      // reads as a lightbox and not as a bare glowing slab.
      for (const k of sides) {
        const [fx, fz] = orientX ? [s * 0.235, k * 0.695] : [k * 0.695, s * 0.235];
        edge(silver, x + fx, y + 1.58, z + fz, orientX ? 0.03 : 0.05, 2.62, orientX ? 0.05 : 0.03);
        edge(silver, x + (orientX ? s * 0.235 : 0), y + 1.58 + k * 1.285, z + (orientX ? 0 : s * 0.235),
          orientX ? 0.03 : 1.44, 0.05, orientX ? 1.44 : 0.03);
      }
    }
    level.blob(x, z, w + 0.72, d + 0.72, 0, y + 0.012);
  }
  const billboard = ([x,z,front,back]) => totem(x,z,front,true,back,stopFloor(x,z));
  const benches = [];
  function bench(x, z, dir, y = 0) {
    benches.push({ x, z, dir, y });
    // Slatted seat on three steel frames, open underneath. The collider
    // keeps the old solid block so cover and navigation are unchanged.
    box(silver, x, y + 0.26, z, 3.2, 0.52, 0.84, { render: false });
    for (const u of [-1.45, 0, 1.45]) {
      edge(silver, x + u, y + 0.23, z - 0.3, 0.07, 0.46, 0.07);
      edge(silver, x + u, y + 0.23, z + 0.3, 0.07, 0.46, 0.07);
      edge(silver, x + u, y + 0.49, z, 0.07, 0.06, 0.78);
    }
    edge(silver, x, y + 0.12, z, 3.0, 0.05, 0.05);
    // Keep the backrest collider embedded in the seat. The upholstery
    // starts on its top edge so the two end faces meet without overlap.
    const back = z - dir * 0.37;
    box(navy, x, y + 0.77, back, 3.2, 0.55, 0.13, { render: false });
    box(navy, x, y + 0.7825, back, 3.2, 0.525, 0.13, { nav: false, collide: false, map: false });
    // Five pressed-steel seats on the beam, as in terminal beam seating.
    for (let i = -2; i <= 2; i++) {
      edge(silver, x + i * 0.63, y + 0.56, z, 0.58, 0.05, 0.66);
      edge(silver, x + i * 0.63, y + 0.83, z - dir * 0.304, 0.58, 0.44, 0.035);
    }
    for (const s of sides) edge(silver, x + 1.56 * s, y + 0.65, z, 0.07, 0.29, 0.86);
    level.blob(x, z, 4.4, 1.65, 0, y + 0.012);
  }

  box(platform(level,'asphalt',sign), 0, -0.37, 0, 82, 0.74, 52, { uv: 4, baseGround: true, map: false });
  // The forecourts are grey broom-finished concrete that holds the rain.
  {
    const src = level.mats.get('concreteFloor'), m = src.clone();
    m.name = 'forecourt'; m.color.setHex(0x8c9092);
    delete m.userData.unify;
    level.mats.mats.forecourt = m; level.mats.surfaceOf.set(m, level.mats.surface(src));
    level.mats.applyUnify(m, { grime: 0.4, wet: 1, puddle: 1, rmin: 0.3, sat: 0.35, contact: 1, streaks: 1 });
  }
  edge(platform(level,'forecourt',sign), 0, 0, 0, 66, 0.016, 26);
  edge(platform(level,'planks',sign), 0, 0, -21.4, 57, 0.015, 8.8);
  const towers = ['facadeA', 'facadeB'].map(key => officeWindows(level, key));

  // Seaward boundary. The quay reads as an open berth: a galvanised
  // railing on the cope (TidewayHarbour), with the edge, fenders, lines
  // and hull beyond it. The old parapet and windbreak stay as invisible
  // colliders, so the playable edge and its height are unchanged.
  box(parapetMaterial(level), 0, 0.505, -25.85, 82, 1.01, 0.3, { render: false, clip: true });
  box(windbreakGlass(level), 0, 4.65, -25.85, 82, 7.3, 0.06, { render: false, clip: true });
  edge(gold, 0, 0.013, -25.1, 82, 0.009, 0.11);
  for (const s of sides) {
    // One open lobby per team. Recessing both exits at the wings of
    // the same wall keeps the assembly floor out of the long views.
    slab(s * 40.8, 0, 0.4, 52, 6, towers[0]);
    // Indoor stainless trim: plain satin metal without the outdoor scan.
    // The great hall below reuses the same material.
    const satin = level.mats.mats.hallSatin ??= new THREE.MeshStandardMaterial({
      name: 'hallSatin', color: 0x8d9397, metalness: 1, roughness: 0.3 });
    level.mats.surfaceOf.set(satin, 'metal');
    // Indoor fill and damped sky reflections, as on the detail stainless.
    level.mats.applyUnify(satin, { grime: 0.03, wet: 0.15, rmin: 0.24, sat: 1, contact: 0.3, streaks: 0 });
    const outer = s * 33;
    level.wall(navy, outer, -26, outer, 26, 0, 5.2, 0.5,
      [port(17, 4), port(35, 4)],
      { name: 'Gate hall', trim: silver, doorFrame: ivory });
    // Concourse maps on the long stretch between exits, with a pair of
    // ticket dispensers on each side. The coloured sill leads to the door.
    const desk = outer - s * 0.335;
    // The bay at z = 15.45 now lies behind the end terrace on the tram street.
    for(const u of [0, -15.45]) {
      const span = u===0 ? 13.74 : 8.83;
      // Bare light strips became stainless trims; lighting is housed in TidewayHall.
      edge(silver,desk,0.31,u,0.18,0.56,span);
      edge(silver,desk,3.35,u,0.18,0.084,span);
      edge(navy,desk,3.7,u,0.24,0.48,span);
      for(const k of sides) {
        const z = u+k*(u===0?3.47:2.6);
        edge(ivory,desk,1.68,z,0.16,2.46,1.28);
        edge(navy,desk-0.076*s,1.66,z,0.11,2.29,1.16);
        // The center pair get physical card readers in TidewayDetail.
        if (u) sign('ad'+(s>0?(k>0?3:12):(k>0?8:13)),desk-0.142*s,1.92,z,0.85,1.67,-s*halfPi);
        edge(gold,desk-0.141*s,0.87,z,0.057,0.185,0.92);
        edge(dark,desk-0.182*s,0.87,z,0.037,0.081,0.72);
        edge(silver,desk-0.097*s,2.91,z,0.19,0.04,1.17);
        for(const j of sides) edge(silver,desk,2.43,z+j*0.83,0.11,4.84,0.074);
        const end=u+k*(span/2-0.66);
        edge(dark,desk,1.75,end,0.146,2.69,0.065);
        edge(silver,desk,1.77,end-k*0.14,0.126,3.09,0.17);
        edge(gold,outer-s*1.32,0.009,end,1.45,0.012,0.097);
      }
      edge(ivory,desk,1.82,u,0.144,2.41,2.42);
      // The quay-side bay shows the wider network instead of the line map.
      sign(u?'net':'metro',desk-s*0.081,1.82,u,2.31,2.31,-s*halfPi);
      edge(dark,desk-s*0.22,3.32,u,0.64,0.17,2.87);
      edge(cool,desk-s*0.23,3.22,u,0.24,0.043,2.58);
      // The west lobby's gate wall is its service wall (TidewayHall
      // westGateWall), so only the east one carries the framed title.
      if (u || s < 0) continue;
      // The lobby face carries the framed title between two stainless
      // pilasters; its own frame replaces the old side bars.
      edge(satin,outer+s*0.253,2.1,u,0.025,1.11,3.98);
      for(const t of sides) edge(satin,outer+s*0.28,2.42,u+t*2.42,0.09,4.71,0.09);
    }
    // One route map per lobby, on the back wall. The other frames carry
    // each lobby's own posters, the fares and the station plan.
    // Route maps are square; the other prints are 1:2.
    const lobbyPrints = s > 0
      ? { plate: 'fares', ends: { [-1]: 'ad11', 1: 'plan' }, back: { [-8]: 'ad12', 0: 'metro' } }
      // The west lobby's back wall is the lift and stair core (TidewayHall),
      // so its route map moves to the end wall.
      : { plate: 'plan', ends: { [-1]: 'fares', 1: 'metro' }, back: { 4: 'ad13' } };
    const aspect = id => id === 'metro' ? 1 : 0.5;
    for (const k of sides) {
      // The approach plates on the pier side display ferry times. At
      // the opposite entrance the same case carries a print. They hang
      // clear of the door leaves parked beside each opening (TidewayHall).
      const front = s*33.366, z = k*5.1;
      const height = 1.16, width = k < 0 ? 1.04 : height * aspect(lobbyPrints.plate);
      edge(satin, s*33.298, 1.816, z, 0.134, height+0.113, width+0.113);
      edge(dark, s*33.354, 1.816, z, 0.046, height+0.048, width+0.048);
      if (k < 0) {
        sign('board', front+s*0.014, 1.998, z, width, 0.718, s*halfPi);
        sign('06', front+s*0.014, 1.427, z, width, 0.293, s*halfPi);
      } else {
        // Indoor prints stay clean; TidewayHall draws them.
        (level.hallPrints ??= []).push([lobbyPrints.plate, front+s*0.014, 1.816, z, width, height, s*halfPi]);
      }
      edge(dark, front, 1.905+height/2, z, 0.274, 0.085, width+0.164);
      edge(cool, front+s*0.088, 1.857+height/2, z, 0.083, 0.017, width-0.083);
      light(34.1*s, 2.7, z, 0xffedd4, 4.8, 4.2);
      // The entrance mats inside both doors are laid in TidewayHall. It is
      // raining: a wet-floor sign stands off each mat's inner corner, clear
      // of the walking line, with no collider or nav change.
      prop('wetSign', s*34.35, k*6.7, s*0.6 + k*0.3, { collide: false, nav: false });
    }
    shade(s * 36.8, 0, 8.3, 52, 5.25);
    // Solid service wings replace the outer waiting bays. The route
    // lines turn out through the two doors, leaving teammates in view.
    for (const k of sides) {
      const z = 9*k;
      slab(s*36.925,19.12*k,7.35,13.24,5.15,navy);
      edge(satin,s*36.94,0.19,12.469*k,7.31,0.36,0.092);
      edge(satin,s*36.94,3.48,12.458*k,7.31,0.078,0.11);
      // Acoustic panels fill the end wall around a framed print, where
      // there is one (TidewayHall).
      const end = lobbyPrints.ends[k];
      if (end) (level.hallPrints ??= []).push([end,s*36.94,1.93,12.44*k,1.45*aspect(end),1.45,face(-k),true]);
      for (const t of sides) {
        edge(satin,s*36.94+t*2.77,2.31,12.455*k,0.107,4.55,0.155);
        // Both faces are indoors: clean lightboxes, framed in TidewayHall.
        // Inside, each door names where it leads; outside, the lobby is
        // named: the west one is the lift and toilet core.
        const id = t > 0 ? (k < 0 ? 'C' : 'B') : s < 0 ? 'L' : 'T';
        (level.hallSigns ??= []).push([id,s*(33+t*0.278),4.3,z,3.7,0.92,s*t*halfPi]);
      }
      // The guidance path from the assembly floor to the entrance mat
      // (36.75, 3.27) - (36.75, 5.86) - (35.7, 7.2) is inlaid in the floor
      // finish: ribbed tiles ending in blister fields (HALL_TACTILE in
      // TidewayFinish), no longer two painted lines.
      edge(satin,s*36.8,5.1,z,7.4,0.08,0.07);
      for (const t of sides) edge(satin,s*36.8,5.08,z+1.15*t,7.65,0.18,0.12);
      light(s*36.5,3.7,z,k<0?0xdcecff:0xffe2c8,15,9);
      // A flush fascia above each approach keeps the waterfront and
      // streetcar numbers visible beyond the open forecourt.
      // The street end is dressed as a terrace by TidewayStreet.
      if (k < 0) {
        edge(navy,32.708*s,2.15,22*k,0.134,3.79,5.25);
        edge(silver,32.63*s,3.91,22*k,0.074,0.078,5.08);
        sign('C',32.635*s,2.25,22*k,4.59,1.15,-s*halfPi);
      }
    }
    if (s > 0) {
      level.hallSigns.push(['T',33.27*s,2.1,0,3.8,0.95,s*halfPi]);
      edge(satin,33.315*s,0.76,0,0.054,0.084,4.72);
    }
    // The ceiling and its grid of recessed light lines are in TidewayHall.
    light(36.85*s,3.75,0,0xffe3b5,18,8);
    for (let z = -12; z <= 12; z += 4) {
      // Oak slats over black felt replace the corrugated dado (TidewayHall).
      // Framed prints in slim lightboxes over the slats (TidewayHall).
      const id = lobbyPrints.back[z];
      if (id) (level.hallPrints ??= []).push([id, s * 40.54, 1.45, z, 1.6 * aspect(id), 1.6, -s * halfPi, true]);
    }
    for (const x of [35.9,37.65]) for (const z of [-2.46,-0.82,0.82,2.46]) {
      const exit = Math.sign(z)*9;
      level.spawns[s === 1 ? 1 : 0].push({
        pos: V(x*s,0,z), yaw: Math.atan2(s*(x-33), z-exit), jitter: 0.15,
      });
    }
    // Each forecourt totem carries two different posters (STREET_ADS).
    totem(s * 24, 11, s > 0 ? 4 : 9, true, s > 0 ? 6 : 11);
    if (s < 0) totem(-24, -11, 7, true, 0);
    else totem(28.92, -14.85, 5, true, 2);
  }
  // Great hall. The sawtooth vault opens towards the sea. Rib pairs carry
  // the suspended boards, leaving the arrivals floor and its exits clear.
  const hall = new THREE.Box3(V(-20, -1, -10), V(20, 7.65, 10));
  // A low bounce fill keeps shadows deep; the light comes from the fittings
  // (down and uplights in TidewayHall).
  hall.userData = { chunk: 'I0', fill: [0.04, 0.047, 0.056] };
  level.indoorVolumes.push(hall);
  // The inlaid guide follows each clock room's diagonal, clears the
  // advertising stands and threads both gates under the departure board.
  // Its bars are part of the floor finish, which also wears along it.
  const east = [[6.2,1.48],[9.3,3.05],[12.21,3.05],[12.94,2.32],[12.94,0.45],
    [18.25,-5.9],[20.19,-5.9]];
  const guide = [...east.map(([x,z]) => [-x,-z]).reverse(), ...east];
  // Polished pale terrazzo slabs, as in modern ferry and rail halls: light,
  // low in chroma and glossy enough to reflect the hall.
  const terrazzo = (() => {
    const src = level.mats.get('concreteFloor'), m = src.clone();
    // Procedural terrazzo (hallFloor): drop the outdoor paving scan and its pits.
    m.name = 'hallGranite'; m.color.setHex(0xb4b7b6); m.roughness = 0.15;
    m.map = m.normalMap = m.roughnessMap = null;
    delete m.userData.unify;
    level.mats.mats.hallGranite = m; level.mats.surfaceOf.set(m, level.mats.surface(level.mats.get('tiles')));
    level.mats.applyUnify(m, { wet: 0, grime: 0.12, rmin: 0.15, sat: 0.15, contact: 0.6, streaks: 0 });
    // TidewayHall fills in the reflection capture and the footprints.
    return (level.hallFloorMat = hallFloor(level, 'hallGranite', guide));
  })();
  edge(terrazzo, 0, 0.002, 0, 39.96, 0.018, 19.96);
  for (const s of sides) edge(terrazzo, s * 36.675, -0.0005, 0, 7.85, 0.017, 25);
  const walls = { trim: dark, doorFrame: silver, name: 'Arrivals' };
  // Clean dark grey powder coat for the hall furniture, without the
  // outdoor steel scan. Navy is kept for sign carriers only.
  const graphite = new THREE.MeshStandardMaterial({ name: 'graphite', color: 0x2b3034, metalness: 0, roughness: 0.5 });
  level.mats.surfaceOf.set(graphite, 'metal');
  // Indoor stainless (from the lobbies) and the structural paint.
  const satin = level.mats.get('hallSatin');
  // Anthracite (RAL 7016): at night the roof steel recedes behind the lights.
  const trussPaint = new THREE.MeshStandardMaterial({ name: 'trussPaint', color: 0x383e42, metalness: 0, roughness: 0.6 });
  level.mats.surfaceOf.set(trussPaint, 'metal');
  // The hall's navy walls are a clean satin powder coat, not the weathered
  // enamel of the street side.
  const hallNavy = new THREE.MeshStandardMaterial({ name: 'hallNavy', color: 0x17344a, metalness: 0, roughness: 0.45 });
  level.mats.surfaceOf.set(hallNavy, 'metal');
  // Indoor fill and damped sky reflections, as on the detail powder coat.
  for (const m of [graphite, trussPaint, hallNavy]) level.mats.applyUnify(m, { grime: 0.03, wet: 0.15, rmin: 0.4, sat: 1, contact: 0.3, streaks: 0 });
  // Indoor lightboxes get a clean face and anodised frame (TidewayHall).
  const lightbox = (...a) => (level.hallSigns ??= []).push(a);
  // Indoor route maps and posters: clean prints from TidewayHall's atlas.
  const print = (...a) => (level.hallPrints ??= []).push(a);
  // The team lobbies are indoor rooms too, floored in the same terrazzo.
  for (const s of sides) {
    const lobby = new THREE.Box3(V(Math.min(33 * s, 40.6 * s), -1, -12.5), V(Math.max(33 * s, 40.6 * s), 5.15, 12.5));
    lobby.userData = { chunk: s > 0 ? 'I1' : 'I2', fill: [0.04, 0.047, 0.056] };
    level.indoorVolumes.push(lobby);
  }
  // Reflection probes (render/SceneProbes.js): the station at night reflects
  // its own lamps, not a dusk sky. Boxes are padded past their walls; later
  // ones win where they overlap, so the rooms come last. The forecourts and
  // lobbies are no longer twins (cars, bays, the west lift core), so each
  // captures its own; only the identical tram saloons share one mirrored.
  // Draw every double-sided pane, lens and screen in one pass (one program
  // each instead of two: render/BootCompile.js mergeFlatTransparent). All
  // are depthWrite-free glass; the judged views showed no difference.
  level.singlePassGlass = true;
  level.probes = [
    { pos: [0, 1.8, 18.4], min: [-34, -0.3, 10], max: [34, 16, 27.6] },
    { pos: [0, 1.7, -14.6], min: [-42, -3, -60], max: [42, 14, -10] },
    { pos: [26.6, 1.7, 0], min: [20.1, -0.3, -10.2], max: [33.1, 14, 10.2] },
    { pos: [-26.6, 1.7, 0], min: [-33.1, -0.3, -10.2], max: [-20.1, 14, 10.2] },
    { pos: [36.8, 1.7, 0], min: [32.75, -0.3, -12.75], max: [40.85, 5.4, 12.75] },
    { pos: [-36.8, 1.7, 0], min: [-40.85, -0.3, -12.75], max: [-32.75, 5.4, 12.75] },
    { pos: [0, 2.4, 0], min: [-20.25, -0.3, -10.25], max: [20.25, 7.9, 10.25] },
    // The tram saloons: at night their windows mirror the lit interior.
    { pos: [-12.6, 1.6, 21.5], min: [-20.2, 0.2, 19.95], max: [-5, 3.45, 23.05], interior: true },
    { pos: [12.6, 1.6, 21.5], min: [5, 0.2, 19.95], max: [20.2, 3.45, 23.05], mirror: 7, interior: true },
  ];
  // Every lamp, lightbox and lit sign is baked into an irradiance volume (LampBake.js).
  // detailGain keeps the judged balance: until December 2026 the emitter pass
  // also counted the far-LOD copies of the detail batches, so the lamp glass
  // built in the detail layers was lit and tuned at twice its flux.
  level.lampBake = { min: [-44, -1.5, -50], max: [44, 10.5, 32], surfaceGain: 4, detailGain: 2 };
  // Still air inside the tram saloons: the night haze thins there (Level meter).
  level.clearAir = [
    ...[-12.6, 12.6].map((x) => new THREE.Box3(V(x - 7.55, 0.2, 20.2), V(x + 7.55, 3.4, 22.8))),
    // The hall's air is still too: its lamps carry no rain haze.
    new THREE.Box3(V(-20, -0.5, -10), V(20, 7.6, 10)),
  ];
  // The night's props in the hall and east lobby (TidewayHall hallClips):
  // invisible clips keep people out of them but stop no shots.
  for (const [x, z, w, d, rot] of hallClips) box(silver, x, 0.55, z, w, 1.1, d, { render: false, clip: true, rot, map: false });
  // Door leaves standing in the pocket exits and lobby entrances on their
  // reduced night opening (TidewayHall doorLeafClips): glass, so they stop
  // people and shots alike. Every doorway still clears over 2 m.
  for (const [x, z, w, d] of doorLeafClips) box(level.mats.get('glass'), x, 1.3, z, w, 2.6, d, { render: false, map: false });
  // Hall-only furniture: the same colliders as the shared helpers, dressed
  // in indoor finishes by TidewayHall.
  const hallTotem = (x, z, i, reverse) => {
    box(dark, x, 1.475, z, 0.45, 2.95, 1.54, { render: false });
    for (const s of sides) print('ad' + (s > 0 ? i : reverse), x + s * 0.23, 1.58, z, 1.34, 2.51, s * halfPi);
    // Under the hall's many diffuse lines a totem only darkens the floor
    // tightly at its plinth: the terrazzo's footprint contact (TidewayHall
    // footprints) does that, so there is no blob decal.
  };
  const hallBench = (x, z, dir) => {
    benches.push({ x, z, dir, hall: true });
    box(silver, x, 0.26, z, 3.2, 0.52, 0.84, { render: false });
    box(navy, x, 0.77, z - dir * 0.37, 3.2, 0.55, 0.13, { render: false });
    level.blob(x, z, 4.4, 1.65);
  };
  // Canted shopfronts frame the diagonal through the interchange. A
  // continuous wall carries the visible face and the collision normal.
  // Fill the space behind it so neither a spawn nor a bot can use it.
  function shopfront(x, z, dx, dz, label) {
    const width = Math.hypot(dx,dz), rot = Math.atan2(dz,dx);
    const u = x+dx/2, v = z+dz/2, side = Math.sign(dx*dz);
    const normal = (offset) => [u+Math.sin(rot)*offset*side, v+Math.cos(rot)*offset*side];
    const [cx,cz] = normal(-0.16);
    // Pier 06 and the newsagent (B) are open: TidewayHall glazes their
    // faces and builds the rooms behind them. The box still closes the unit.
    box(hallNavy, cx, 2.27, cz, width, 4.54, 0.33, { rot, render: label !== 'C' && label !== 'B' });
    const count = Math.ceil(Math.abs(dx)/0.74);
    for (let i=0;i<count;i++) {
      const depth = dz * (1-(i+1)/count);
      if (!depth) break;
      box(navy, x+(i+0.5)*dx/count, 2.15, z+depth/2, Math.abs(dx)/count,
        4.3, Math.abs(depth), { render:false });
    }
    const band = (material, y, h, w, offset) => {
      const [a,b] = normal(offset);
      box(material, a,y,b,w,h,0.054,{...trim,rot});
    };
    // A shop unit: skirting, storefront glazing over a closed grille
    // (TidewayHall), the navy fascia as its sign band, and a stainless cap.
    band(satin,0.05,0.1,width-0.04,0.029);
    band(satin,4.42,0.18,width-0.04,0.026);
    const [a,b] = normal(0.065);
    // Shops carry their own fascias; only the gate and arrivals are named
    // as zones, where they open.
    const fascia = { D: 'fx', E: 'luggage', B: 'news' }[label];
    if (fascia) lightbox(fascia,a,3.95,b,4.34,0.54,rot+(side<0?Math.PI:0));
    else lightbox(label,a,3.55,b,4.34,1.1,rot+(side<0?Math.PI:0));
  }
  for (const s of sides) {
    // The clock rooms turn the player across the end of each hall.
    const transfer = 11.7 * s, entry = -5.9 * s;
    const entries = [port(10 + entry, 3.46)];
    if (s < 0) entries.push(port(3.6, 2.84, 3.15));
    level.wall(navy, s * 20, -10, s * 20, 10, 0, 6, 0.38,
      entries, walls);
    level.wall(ivory, transfer, -9.8, transfer, 9.8, 0, 4.82, 0.36,
      [port(9.8 + 3.05*s, 3, 3.12)], { ...walls, name: 'Ticket control' });
    shopfront(11.88*s,-9.8*s,6.65*s,8.52*s,s>0?'D':'E');
    if (s > 0) shopfront(19.81,9.8,-3.64,-10.26,'A');
    shopfront(11.52*s,9.8*s,-7.2*s,-5.18*s,s>0?'B':'C');
    slab(8.07*s, -8.605*s, 6.9, 2.4, 4.16, hallNavy);
    slab(10.78*s,-6.34*s,1.48,2.13,4.24,hallNavy);
    // Opposite offsets put a full concourse turn between the quay and
    // the tram shelter. The west ticket office only opens to the pier.
    const gate = -s * gateOffset;
    const exits = [port(20 + gate, 2.8, 3.35)];
    if (s < 0) exits.push(port(4.4, 2.8, 3.15));
    if (s > 0) level.wall(ivory, -20, 10, 20, 10, 0, 5, 0.4, exits, { ...walls, name: 'Tram link' });
    else {
      // The bay between the posts at x -5.55 and 0.6 is a curtain wall on
      // to the berth (TidewayHall quayGlazing). The wall stops at the two
      // posts and a 140 mm collider stands in the glass line: solid to
      // people and shots, too thin to hide the quay from the visibility bake.
      const { x0, x1 } = quayGlass;
      level.wall(ivory, -20, -10, x0, -10, 0, 5, 0.4, [exits[1]], { ...walls, name: 'Quay' });
      level.wall(ivory, x1, -10, 20, -10, 0, 5, 0.4, [port(gate - x1, 2.8, 3.35)], { ...walls, name: 'Quay' });
      box(level.mats.get('glass'), (x0 + x1) / 2, 2.5, -10.13, x1 - x0, 5, 0.14, { render: false });
    }
    slab(-1.42*s, 11.58*s, 0.44, 2.76, 3.74, navy);
    shade(gate, 11.61*s, 4.2, 2.82, 3.84);
    // Canopy fascia and downlights are dressed in TidewayHall.
    // The timetable case carries one side of the canopy. The opposite
    // corner is cantilevered from the terminal on a steel stay.
    beam(silver, V(gate-s*1.83, 2.87, 10.2*s), V(gate-s*1.83, 3.75, 12.78*s), 0.12, 0.14);
    // On the tram side the east face carries the tram times (TidewayStreet).
    for (const t of sides) if (s < 0 || t < 0) sign('metro', -1.42*s+t*0.271, 1.924, 11.55*s, 2.06, 2.06, t*halfPi);
    // Forecourt information panels between the terminal doors.
    sign(s < 0 ? 'board' : '03', 20.262*s, 2.12, 0, 4.18, s < 0 ? 2.09 : 1.04, s*halfPi);
    for (const t of sides) {
      const y = s === 1 ? 'D' : 'E';
      // Faces turned into the hall are indoor lightboxes; the outer ones weather.
      const inner = t === -s ? lightbox : sign;
      inner(y, s * 20 + t * 0.204, 4.43, entry, 4.38, 1.1, t * halfPi);
      // Pier 06 is named once in the hall, on its gate; this door is the quay.
      inner(t * s === 1 ? 'T' : s > 0 ? 'B' : 'Q', gate, 4.16, s * 10 + t * 0.212, 4.45, 0.98, face(t));
      lightbox(t === s ? 'A' : y, transfer+t*0.201, 3.86, 3.05*s, 3.59, 0.91, t*halfPi);
    }
    // Navy post casings carry the sign band; stainless angles in TidewayHall.
    for (const x of platformPosts) {
      // Lap the post sleeve over the cut edges of the two quay walls.
      const jamb = s < 0 && (x === -5.55 || x === 0.6);
      edge(hallNavy, x, 2.5, s * 10, jamb ? 0.548 : 0.54, 5.1, 0.55);
    }
    // The fascia's wall-washers are housed fittings (TidewayHall).
    edge(hallNavy, 0, 5.06, s * 10, 40.96, 0.44, 1.04);
    // The east hall has a closed baggage shutter. On the west the
    // corresponding service door opens from the ticket counter to Pier 06.
    if (s > 0) {
      lightbox('D',14.05,4.24,9.788,3.6,0.9,Math.PI);
      // Powder-coated laths in a graphite frame (TidewayHall).
      edge(graphite,14.05,1.72,9.777,3.99,3.44,0.06);
      edge(satin,14.05,0.17,9.715,3.74,0.15,0.049);
    }
    for (const k of sides) {
      for (const u of [7.9,12.98]) {
        if (s < 0 && k < 0 && u > 10) continue;
        edge(navy, u*k, 2.19, 10.23*s, 2.89, 2.49, 0.11);
        // On the quay the east case carries the byelaw and security
        // notices in two leaves instead of a second copy of the line map.
        if (s < 0 && k > 0 && u < 10) {
          for (const [id, du] of [['ad12', -0.55], ['ad6', 0.55]]) sign(id, u + du, 2.17, 10.296*s, 1.06, 2.17, face(s));
          edge(silver, u, 2.17, 10.3*s, 0.04, 2.2, 0.03);
          continue;
        }
        // The tram side's east cases carry the stop's own posters
        // (TidewayStreet), so no print repeats along the platform.
        if (s > 0 && k > 0) continue;
        sign(u < 10 ? 'net' : 'ad'+(s>0 ? 8 : 3),
          u*k, 2.17, 10.296*s, u < 10 ? 2.16 : 1.19, 2.17, face(s));
      }
    }
    const roof = roofMember(level, navy, 0, 7.75, 5.35, s * 10.75, 41, 0.18);
    level.rainShelter(roof);
    // Purlins only; the hall lighting hangs in trunking (TidewayHall). The
    // ridge pair is left out where the rooflight (TidewayHall) runs.
    for (let i = 1; i < 10; i++) edge(trussPaint, 0, 7.45 - i * 0.223, s * (0.4 + i), 40, 0.08, 0.07);
    for (let x = -20; x <= 20; x += 4) {
      roofMember(level, trussPaint, x, 7.34, 5.05, s * 10.32, 0.22, 0.47);
      // One paint finish for every truss member, as on the gussets.
      roofMember(level, trussPaint, x, 6.03, 5.04, s * 10, 0.12, 0.18);
      roofMember(level, trussPaint, x, 6, 6.9, s, 0.065, 0.065);
      for (let i = 1; i < 5; i++) beam(trussPaint, V(x, 6 - i * 0.19, s * (i * 2)), V(x, 6.9 - i * 0.42, s * (i * 2 + 1)), 0.065, 0.065);
    }
    // Two separated check-in islands interrupt the end-to-end view.
    const [u, v] = islandAt(s);
    // The pylon as pylons() builds it, without the kick band: the lining's
    // skirting (TidewayHall) runs to the floor instead.
    slab(u, v, 1.4, 2.56, 6.2, hallNavy);
    edge(satin, u, 6.2 * 0.68, v, 1.44, 0.095, 2.6);
    // The island desks keep their colliders. The east island is the help
    // desk; the west one has standing charging tables with stools tucked
    // under them (TidewayHall).
    for (const dx of [1.6, 2.88]) {
      const x = u + dx * s;
      box(ivory, x, 0.55, v, 1.25, 1.1, 1.3, { render: false });
      if (s > 0) lightbox('I', x, 1.47, v + 0.046 * s, 0.53, 0.15, face(s));
    }
    // The two faces turned to the concourse centre carry different posters.
    // The east hall's first totem spot holds a photo booth (TidewayHall
    // photoBooth), so the halls do not mirror each other.
    if (s < 0) hallTotem(s * 10.2, -0.38 * s, 11, 10);
    else box(dark, booth.x, 1.04, booth.z, booth.depth, 2.08, booth.w, { render: false });
    // The platform entrance runs beside the kiosk. Its counter is dressed in
    // TidewayHall: veneer panels, toe recess and a bullnose top.
    const x = -s * 7.3, z = 6.32 * s;
    box('wood', x, 0.56, z, 5.36, 1.12, 2.1, { render: false });
    for (const t of sides) {
      box(graphite, x + 2.49 * t, 2.16, z, 0.35, 2.1, 2.07);
      // A plinth for the grinder; the espresso machine stands clear.
      if (s > 0 && t > 0) edge(satin, x + 1.87, 1.32, z, 0.32, 0.28, 0.3);
      if (s > 0) {
        const cupX = x + t * 0.91, cupZ = z - s * 0.65;
        for (let i = 0; i < 3; i++) {
          const a = cupX + i * 0.185, b = cupZ + (i % 2) * 0.14, h = 0.148 + 0.03 * i;
          // 24 sides: the cups are seen from arm's length at the counter.
          cyl(ivory, V(a, 1.18, b), V(a, 1.18 + h, b), 0.054, 24, { ...trim, r2: 0.072 });
          // Keep the printed sleeve 3 mm outside the paper at both edges.
          const sleeve = dy => 0.057 + 0.018 * dy / h;
          cyl(i % 2 ? navy : coral, V(a, 1.215, b), V(a, 1.299, b), sleeve(0.035), 24,
            { ...trim, r2: sleeve(0.119), open: true });
          pole(a, b, 1.18 + h, 0.019, 0.077, ivory);
          pole(a, b, 1.199 + h, 0.014, 0.067, silver);
        }
      } else {
        edge(dark, x + t, 1.37, z - s * 0.56, 0.65, 0.38, 0.31);
        lightbox('06', x + t, 1.44, z - s * 0.72, 0.57, 0.15, face(-s));
      }
      // The café's own brand fascia; the ticket office a small amenity sign.
      if (t === -s) lightbox(s > 0 ? 'M' : 'i', x, 3.62, z + t * 1.23, s > 0 ? 3.4 : 1.1, s > 0 ? 0.85 : 0.275, face(t));
    }
    box(graphite, x, 3.62, z, 5.8, 0.92, 2.44, high);
    edge(satin, x, 3.14, z, 5.84, 0.065, 2.48);
    box(hallNavy, x, 2.26, z + s * 0.82, 3.8, 2.14, 0.16);
    (s > 0 ? sign : print)(s > 0 ? 'menu' : 'metro', x - 0.94, 2.16, z + s * 0.73, 1.65, 1.65, face(-s));
    // The café promotes itself; the ticket office shows the penalty fares.
    print(s > 0 ? 'ad4' : 'ad8', x + 0.94, 2.16, z + s * 0.73, 0.85, 1.65, face(-s));
    if (s > 0) for (const t of sides) sign('bean', -5.6+t*0.161, 2.422, 6.772, 0.213, 0.107, Math.PI);
    // The café runs at 2700 K against the 4000 K hall.
    light(x, 2.74, z - 1.24 * s, s > 0 ? 0xffa95a : 0xffd9b0, 23, 6);
    hallTotem(14.2 * s, 2.1 * s, s > 0 ? 5 : 7, s > 0 ? 6 : 12);
    hallBench(14 * s, 4 * s, s);
    prop('wetSign', s * 16.87, s * 2.8);
    // Seat backs on the point are sheltered by tall timetable cases.
    // Their returns force a bend, even across the two offset openings.
    // On the quay half the information desk's customers queue where the
    // second row stood; its seats moved to the lounge behind the desk.
    if (s > 0) hallBench(s * 1.8, s * 4.85, -s);
    const caseX = 0.54*s, caseZ = 5.56*s;
    if (s > 0) {
      // The tram half's timetable case is a service wall: two ticket
      // machines under a TICKETS lightbox and the ferry and tram screens
      // over the bench on its face to the concourse (TidewayHall
      // caseServices); the route map and a two-way sign on its back.
      slab(caseX, caseZ, 5.94, 0.55, 3.12, graphite);
      edge(satin, caseX, 3.12, caseZ, 6.02, 0.102, 0.65);
      lightbox('i', -1.55, 2.5, 5.214, 1.2, 0.3, Math.PI);
      lightbox('dirT', 1.64, 2.82, 5.214, 2.64, 0.33, Math.PI);
      lightbox('dirF', 1.62, 2.36, 5.906, 2.64, 0.33, 0);
      print('metro', -1.03, 1.78, 5.906, 1.68, 1.68, 0);
    } else {
      // The quay half's case is the staffed information desk (TidewayHall
      // infoDesk). Its colliders keep the case's footprint and stop shots:
      // the 1.1 m counter with its 0.76 m accessible end, and a 60 mm
      // pane to 2.2 m in the screen line. The agents sit on its quay side;
      // behind their chairs a row of seats stands with its back to the
      // curtain wall.
      const { x: ix, z: iz, hw, hd, top, low: [lx0, lx1, ly], glass: gy, sign: [sz, sy], canopy } = infoDesk;
      const mx = (lx1 + ix + hw) / 2, mw = ix + hw - lx1;
      box(graphite, mx, top / 2, iz, mw, top, 2 * hd, { render: false });
      box(graphite, (lx0 + lx1) / 2, ly / 2, iz, lx1 - lx0, ly, 2 * hd, { render: false });
      box(level.mats.get('glass'), mx, (top + gy) / 2, iz, mw, gy - top, 0.06, { render: false });
      box(level.mats.get('glass'), (lx0 + lx1) / 2, (ly + gy) / 2, iz, lx1 - lx0, gy - ly, 0.06, { render: false });
      hallBench(-2.5, -9.37, 1);
      // Information on both faces of the hung canopy, and its light.
      for (const t of sides) lightbox('I', ix, canopy.y + canopy.h / 2, iz + t * canopy.depth / 2, 1.12, 0.28, face(t), false, 0.02);
      light(ix, canopy.y - 0.25, iz - 0.5, 0xfff1de, 11, 5.5);
      // A two-way sign hung just short of the canopy, one face each way.
      for (const t of sides) lightbox(t > 0 ? 'dirF' : 'dirT', ix, sy, sz + t * 0.048, 2.64, 0.33, face(t), false, 0);
    }
    // High under the truss, so the end walls get no hot spot.
    light(s * 14.5, 5.3, 0, 0xe2f0ff, 30, 13);
  }
  // The board hangs clear below the x = 0 truss's bottom chord, on a
  // header frame and four drop rods (TidewayHall boardSoffit, BOARD).
  const { y: boardY, h: boardH, len: boardL } = BOARD;
  box(dark, 0, boardY, 0, 0.54, boardH, boardL, high);
  for (const s of sides) {
    sign('board', 0.285 * s, boardY, 0, boardL - 0.26, boardH - 0.2, halfPi * s);
    edge(dark, 0, boardY, boardL / 2 * s, 0.6, boardH - 0.01, 0.06);
    edge(dark, 0, boardY + (boardH / 2 + 0.025) * s, 0, 0.6, 0.06, boardL + 0.06);
  }
  // The board now fills the old light's place: half its output either side,
  // at the same height, so the floor round the board keeps its light.
  for (const s of sides) light(0.75 * s, 3.38, 0, 0xfff1e0, 22, 11);

  // The old west ticket room cuts the corner behind the pier partition.
  // Its back wall separates boarding passengers from the clock room.
  slab(-16.66,-3.31,6.3,0.34,4.54,hallNavy);
  slab(-13.36,-6.47,0.3,6.66,4.54,hallNavy);
  slab(-12.545,-7.1,1.33,5.4,4.33,graphite);
  // The arch identifies Arrivals. A live service board on the blind
  // wall faces people waiting for the ferry (TidewayHall).
  lightbox('E',-19.798,4.15,-6.4,3.32,0.83,halfPi);
  sign('i',-20.202,4.15,-6.4,3.32,0.83,-halfPi);
  lightbox('Q',-15.6,4.24,-9.788,3.6,0.9);
  sign('i',-15.6,4.18,-10.212,3.64,0.91,Math.PI);
  edge(satin,-16.66,0.27,-3.108,6.24,0.51,0.096);
  edge(satin,-16.66,5.48,-3.32,5.62,0.16,0.33);
  for (const t of sides) {
    for (let i=-1;i<=1;i++) {
      edge('wood',-16.66+2.61*t+0.158*i,1.88,-3.097,0.094,2.69,0.096);
    }
    edge(satin,-16.66+2.3*t,4.99,-3.32,0.058,0.91,0.061);
  }
  // Two ticket windows behind a glass screen (TidewayHall), with a shared
  // timetable and card slots.
  box('wood',-16.7,0.55,-4.12,4.1,1.1,1.28,{ render: false });
  edge(graphite,-16.7,2.86,-4.12,4.18,0.35,1.3);
  // Mount the lightbox on the leading edge of the hood. At the back
  // wall its lettering would be hidden from anyone at the counter.
  lightbox('i',-16.7,3.55,-4.765,3.68,0.92,Math.PI);
  for (const t of sides) lightbox(t > 0 ? 'sales' : 'changes',-16.7+0.966*t,2.37,-4.327,1.44,0.36,Math.PI);
  edge(dark,-13.535,2.07,-6.82,0.072,2.02,3.91);
  sign('board',-13.582,2.07,-6.82,3.74,1.87,-halfPi);
  light(-16.73,3.62,-6.47,0xffdbac,21,6);
  const boarding = [[-20.32,-6.4],[-18.04,-6.4],[-15.6,-8.84],[-15.6,-10.52]];
  marking(level,silver,0.021,0.057,boarding,0.076);
  marking(level,ivory,0.021,0.106,boarding,-0.058);

  // The east baggage annex pushes arriving passengers out to the
  // water's edge, then back towards the hall beside the footbridge.
  slab(22.96,-13.93,5.92,7.46,4.51,navy);
  edge(silver,22.96,4.53,-13.93,6.31,0.21,7.89);
  // TidewayPier (baggageAnnex) clads the block: a precast plinth, rivet-
  // fixed rainscreen panels with flashings, glazed bays behind the fins,
  // laths over the shutters and an entrance canopy at each end. The side
  // signs stand off the cladding on pins; the name boards stand on the
  // canopies.
  for (const t of sides) {
    const z = -13.93 + t*3.73;
    edge(dark,22.96,1.87,z+t*0.037,4.55,3.43,0.115);
    edge(dark,22.96,0.23,z+t*0.169,4.37,0.28,0.112);
    edge(gold,22.96,0.46,z+t*0.164,4.32,0.087,0.047);
    // On the canopy's fascia, 5 cm behind its front: on the wall the
    // canopy hid it from the paving.
    sign(t>0?'D':'06',22.96,4.12,z+t*(t>0?1.45:1.05),2.0,0.5,face(t));
    for (const j of sides) {
      const x = 22.96+j*2.212;
      edge(silver,x,1.78,z+t*0.136,0.142,3.13,0.197);
      // Buffer posts stand on the paving on a bolted plate, not on air.
      edge(dark,x,0.7925,z+t*0.222,0.184,1.585,0.154);
      edge(silver,x,0.006,z+t*0.222,0.26,0.012,0.23);
      for (let i=0;i<3;i++) edge(gold,x,0.63+0.294*i,z+t*0.26,0.19,0.161,0.089);
    }
    const x = 22.96+t*2.96;
    sign(t>0?'C':'1',x+t*0.1,2.25,-13.93,3.55,0.89,t*halfPi);
    for (const j of sides) for (let i=0;i<4;i++) {
      edge(silver,x+0.061*t,2.25,-13.93+j*(2.05+i*0.441),0.14,3.74,0.104);
    }
    // The canopy's downlights' fill, baked downward only (LampBake
    // userData.down) and clear of the shutter, so neither the soffit nor
    // the shutter burns out.
    light(22.96,3.1,z+t*0.95,0xffd49b,3.6,5.8).userData.down = true;
  }

  // Service bays project from the building and the opposite pier in
  // alternation. Each gives the next stretch of platform a blind corner.
  // The south bays stop a walkway short of the cars: a platform keeps at
  // least 1.5 m clear beside a tram. The two on the tram platform are clad
  // as a station building's side by TidewayStreet (stopBays); here they
  // keep their collider, cap, lit band and wayfinding signs.
  const cladBays = [];
  for (const s of sides) {
    for (const [x, start, end, height, neon] of [
      s < 0 ? [18.35,-15.68,-10.2,3.76,aqua] : [17.1,-13.84,-10.2,3.76,aqua],
      [8.9, -17.94, s<0?-13.38:-14.55, 2.69, aqua],
      s > 0 ? [15.32, 10.2, 17.86, 3.76, pink] : [19.16, 10.2, 18.65, 3.76, pink],
    ]) {
      const u = x*s, z = (start + end)/2, depth = end - start, clad = z > 0;
      if (clad) cladBays.push({ x: u, z0: start, z1: end });
      slab(u, z, 1.32, depth, height, navy);
      edge(silver, u, height, z, 1.46, 0.115, depth+0.06);
      edge(neon, u, height-0.19, z, 1.37, 0.082, depth+0.028);
      if (!clad) edge(silver, u, 0.19, z, 1.4, 0.36, depth+0.036);
      for (const t of sides) {
        if (!clad) {
          edge(dark, u+t*0.678, 1.405, z, 0.064, 1.89, depth-0.59);
          edge(tint, u+t*0.714, 1.504, z, 0.043, 1.45, depth-0.9);
        }
        sign(z>0?'B':'1',u+t*0.747,1.54,z,2.91,0.74,t*halfPi);
      }
    }
    // Fixed bay doors close the gaps under the deck between the piers.
    // The walk underneath now opens toward the quay at the lift alone.
    slab(s*6.19, -18.2, 4.92, 0.37, 2.72, dark);
    for (const t of sides) {
      edge('corrugated', s*6.19, 1.29, -18.2+t*0.193, 4.7, 2.33, 0.058);
      edge(aqua, s*6.19, 2.36, -18.2+t*0.225, 4.67, 0.056, 0.05);
    }
  }

  // Accessible gantry. Two independently navigable paths below the deck,
  // one against the sea wall and one on the terminal side.
  level.rainShelter(box(platform(level, 'steel', sign), 0, 2.86, -20, 20, 0.28, 5.5, { surface: 'metal' }));
  for (const s of sides) {
    // TidewayPier supplies the complete rail assembly, including both runs.
    level.stairs('metalPainted', 18 * s, -20, -halfPi * s, 4.2, 3, 8, 0, { name: 'Promenade' });
    for (const z of [-21.8, -18.2]) {
      pylons(s * 8.9, z, 2.76, 0.5, 0.5);
      pylons(s * 3.48, z, 2.76, 0.5, 0.5);
      if (s === 1) edge(gold, 0, 2.99, z, 19.7, 0.06, 0.16);
    }
    // The folded fascia sits on the end of the slab, clear of its top
    // and soffit. Only the sea side continues down below the deck.
    const z = -20 + 2.68 * s;
    const bottom = s > 0 ? 2.724 : 2.49, top = s > 0 ? 2.996 : 2.99;
    edge(navy, 0, (top + bottom) / 2, z, 20.04, top - bottom, 0.17);
    edge(aqua, 0, s > 0 ? 2.75 : 2.68, z + 0.097 * s, 20.05, 0.057, 0.035);
    for (const x of [-6, 6]) {
      box(navy, x, 3.52, z, 6.9, 1.06, 0.18);
      edge(gold, x, 4.06, z, 6.91, 0.06, 0.2);
      sign('06', x, 3.52, z + s * 0.107, 3.4, 0.85, face(s));
    }
    const [landing, pierGate] = quayAds(s);
    billboard(landing);
    bench(s * 5, -12.12, -1);
    // The west gate totem is a harbour wayfinding monolith instead
    // (TidewayPier wayfindingMonolith); it keeps the totem's collider.
    if (s > 0) billboard(pierGate);
    else {
      const [x, z] = pierGate, h = stopFloor(x, z) + 2.95;
      box(dark, x, h / 2, z, 0.45, h, 1.54, { render: false });
      level.blob(x, z, 1.17, 2.26, 0, stopFloor(x, z) + 0.012);
      // Its local street map, printed in the hall's clean atlas, sits on
      // the monolith's lit backing (0.84 x 1.4 m, facing the walkway).
      (level.hallPrints ??= []).push(['quaymap', x + 0.2285, stopFloor(x, z) + 1.62, z - 0.27, 0.84, 1.4, halfPi]);
    }
    pylons(s * 2, -20 - s, 2.71, 1.14, 1.4);
    // The lamp under the deck is a down-facing panel (TidewayPier). A point
    // light here baked through the deck and left a dark disc on top of it.
    for (const x of [s * 7, s * 16, s * 23]) {
      // TidewayHarbour sculpts the plinth and cast bollard over this proxy.
      box(gold, x, 0.55, -24.8, 0.43, 1.1, 0.43, { render: false });
    }
    for (const z of [-23.8, -15.5]) {
      if (s > 0 && z > -20) continue;
      const x = s * (z > -20 ? 22.15 : 21);
      slab(x, z, 1.4, 2.8, 1.24, navy);
      edge(gold, x, 1.1, z, 1.42, 0.13, 2.82);
      prop('jerrycan', x+s*0.14, z, 0.1, { y: 1.24, mount: true });
    }
  }
  // Central lift housing on the upper deck deflects the end-to-end view.
  box(navy, 0, 4.25, -20, 2.5, 2.54, 1.32);
  edge(aqua, 0, 5.5, -20, 2.6, 0.12, 1.4);
  for (const s of sides) sign('C', 0, 4.5, -20 + 0.68 * s, 2.42, 0.67, face(s));

  // Exposed utilities, bay numbers and cast-in safety lights make the
  // alternative route underneath the crossing legible in deep shadow.
  // Opal diffusers that only emit: no joint pattern and no shading, so
  // nothing reads as light or shadow falling across them. The lamp bake
  // takes each as a down-facing emitter, which gives its pool on the deck.
  const gantryPanel = new THREE.MeshStandardMaterial({ name: 'gantryPanel', color: 0, roughness: 1, emissive: 0xdff0ff, emissiveIntensity: 8, envMapIntensity: 0 });
  gantryPanel.userData.noUnify = true;
  // Seen from under it the opal must read as a lit diffuser, not a clipped
  // sheet: the face shows about a third of the rating (the bake still takes
  // the full rating for its pool on the deck), brightest down the middle
  // over a faint grid of LED dots, inside a 25 mm brushed aluminium rim.
  // Panels sit on x = 4.5 m centres at z = -20; geometry is in world space.
  gantryPanel.onBeforeCompile = sh => {
    sh.vertexShader = 'varying vec3 vGantry;\n' + sh.vertexShader.replace('#include <worldpos_vertex>',
      '#include <worldpos_vertex>\n  vGantry = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = 'varying vec3 vGantry;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec2 gq = vec2(vGantry.x - 4.5 * floor(vGantry.x / 4.5 + .5), vGantry.z + 20.);
        vec2 ge = vec2(.19, .77) - abs(gq);
        float gRim = smoothstep(.022, .03, min(ge.x, ge.y));
        float gLed = 1. - smoothstep(.006, .012, length((fract(gq / .05) - .5) * .05));
        float gBody = .74 + .26 * smoothstep(0., .12, ge.x) * smoothstep(0., .3, ge.y);
        totalEmissiveRadiance *= .3 * gRim * gBody * (.93 + .1 * gLed);
        diffuseColor.rgb = mix(vec3(.42, .44, .45), diffuseColor.rgb, gRim);
      }`);
  };
  gantryPanel.customProgramCacheKey = () => 'tideway-gantry-opal';
  for (let i = -4; i <= 4; i++) {
    edge(silver, i * 2.25, 2.66, -20, 0.12, 0.17, 5.4);
    if (!(i % 2)) {
      edge(dark, i * 2.25, 2.54, -20, 0.54, 0.11, 1.79);
      edge(gantryPanel, i * 2.25, 2.46, -20, 0.38, 0.055, 1.54);
    }
  }
  for (const s of sides) {
    const z = -20 - s, x = 2 * s;
    for (const t of sides) {
      const px = x + t * 0.584;
      edge(silver, px, 1.09, z, 0.06, 1.1, 0.93);
      edge(dark, px + t * 0.04, 1.09, z, 0.026, 1, 0.83);
      for (let j = 0; j < 6; j++) edge(silver, px + t * 0.061, 0.69 + j * 0.075, z, 0.03, 0.034, 0.69);
      sign('1', px + t * 0.06, 1.4, z, 0.73, 0.18, t * halfPi);
      // The raised orange strip on the open faces is gone: TidewayPier
      // paints a flush hazard band above the kick plate instead.
      edge(silver, s * 1.27, 4.26, -20 + 0.59 * t, 0.084, 2.4, 0.08);
      edge(silver, s * 0.74, 4.29, -20 + t * 0.681, 0.076, 2.4, 0.057);
    }
    sign('metro', s * 1.272, 4.55, -20, 1.03, 1.03, s * halfPi);
    for (let j = 0; j < 5; j++) edge(silver, s * 1.26, 3.36 + j * 0.102, -20, 0.055, 0.058, 1.02);
    for (const height of [2.53, 2.4]) cyl(height > 2.5 ? gold : silver,
      V(-9.85, height, -20 + s * 1.46), V(9.85, height, -20 + s * 1.46), 0.048, 8, trim);
    for (const t of sides) {
      for (let i = 0; i < 15; i++) {
        const bx = (18 - i * 8 / 15) * s, top = 0.2 * (i + 1);
        edge(gold, bx, top - 0.035, -20 + t * 1.52, 0.034, 0.05, 0.95);
        edge(silver, bx - 0.02 * s, top + 0.006, -20 + t * 1.05, 0.09, 0.012, 2.1);
      }
      edge(silver, 6 * s, 3.13, -20 + t * 2.68, 6.88, 0.05, 0.215);
      edge(aqua, 6 * s, 3.96, -20 + t * 2.68, 6.86, 0.046, 0.197);
      for (let j = -3; j <= 3; j++) edge(silver, 6 * s + j, 3.52, -20 + t * 2.68, 0.059, 1.03, 0.194);
      sign('06', 6 * s, 3.52, -20 + t * 2.57, 2.82, 0.67, face(-t));
    }
    light(s * 2.5, 2.12, -20 + s, 0xe6f2ff, 21, 6);
    light(s * 15, 3.93, -20, 0xe6f2ff, 28, 9);
  }

  // The lower passage doubles as a coastal safety station. Float rings,
  // wall hooks and chart cabinets are mounted flush against the piers.
  for (const s of sides) {
    for (const x of [-8.9, -3.48, 3.48, 8.9]) {
      const z = -20 + s * 1.8;
      const dir = Math.sign(x);
      const front = x + dir * 0.32;
      edge(navy, front, 1.25, z, 0.11, 1.14, 0.91);
      if (s < 0) {
        for (let i = 0; i < 8; i++) {
          const hoop = new THREE.TorusGeometry(0.33, 0.081, 6, 6, Math.PI / 4);
          hoop.rotateZ(i * Math.PI / 4).rotateY(halfPi).translate(front + dir * 0.12, 1.24, z);
          level.mesh(i % 2 ? ivory : coral, hoop, trim);
        }
        edge(silver, front + dir * 0.1, 1.7, z, 0.21, 0.06, 0.21);
        edge(cool, front + dir * 0.065, 1.78, z, 0.03, 0.032, 0.52);
      } else {
        sign('metro', front + dir * 0.067, 1.31, z, 0.81, 0.81, dir * halfPi);
        sign('C', front + dir * 0.069, 0.811, z, 0.81, 0.18, dir * halfPi);
      }
      for (const y of [0.39, 0.57]) edge(gold, x, y, z, 0.59, 0.064, 0.6);
      // Seat each brace in its own side of the 50 cm post and carry the
      // upper end just inside the deck soffit at 2.72 m.
      for (const j of sides) {
        beam(silver, V(x + j * 0.21, 2.03, z), V(x + j * 0.94, 2.76, z), 0.092, 0.092, trim);
      }
    }
    // Alternating safety studs and anti-slip strips continue up to the stair nosings.
    for (const t of sides) {
      const z = -20 - 1.14*t;
      // Give the staggered QUAY pillars a 15 cm margin on all three sides.
      // At the pinch the two lines still enclose a 1.29 m walking lane.
      const bends = s === t;
      const turn = -20-0.15*t;
      const path = bends ? [[0.28*s,z],[1.26*s,turn],[2.74*s,turn],[3.72*s,z]] : [];
      marking(level, gold, 0.015, 0.104, [[0.045*s,z], ...path, [9.935*s,z]]);
      for (let i = bends ? 6 : 0; i < 15; i++) {
        edge(i % 3 ? dark : aqua, s * (0.43 + i * 0.64), 0.017, z, 0.126, 0.008, 0.07);
      }
    }
    for (const i of [0, 1, 2]) {
      const x = (4.54 + i * 0.36) * s;
      marking(level, ivory, 0.018, 0.115, [[x,-20.36],[x+0.31*s,-20],[x,-19.64]]);
    }
    for (const x of [s * 6.75, s * 2.25]) {
      edge(silver, x, 2.45, -20, 0.11, 0.32, 2.3);
      edge(navy, x, 2.321, -20, 0.14, 0.29, 1.54);
      for (const t of sides) sign('C', x + 0.078 * t, 2.33, -20, 1.36, 0.25, t * halfPi);
    }
    // On the promenade, scuffed nonslip treads and handrail returns flank the lift.
    for (const t of sides) {
      for (let j = 0; j < 8; j++) edge(dark, (9.7 - j * 0.16) * s, 3.005, -20 + t * 0.58, 0.081, 0.009, 1.08);
      cyl(silver, V(s * 2.6, 3.85, -20 + t * 2.49), V(s * 9.39, 3.85, -20 + t * 2.49), 0.041, 8, trim);
      for (const u of [3, 6, 9]) edge(silver, s * u, 3.85, -20 + t * 2.58, 0.08, 0.08, 0.23);
    }
  }

  // Streetcar stop. A pair of stopped trams split the platform into
  // shorter crossings. Behind them a kerbed footway runs along a row of
  // shops. At the west car passengers pass behind the tram. The east car
  // stands beside a substation fence, so the route must swap sides at the stop.
  const wipers = [];
  // The street frontage is dressed by TidewayStreet. This is its collider.
  box('concreteWall', 0, 6.35 / 2, 25.82, 82, 6.35, 0.36, { render: false });
  // The platform is raised for near-level boarding (STOP in TidewayFinish;
  // its floor, edge units and gold line are built by tramStop). Everything
  // below stands on its floor, and the floor prints sit behind the tactile
  // strip that runs behind the gold line.
  const top = STOP.top;
  const standing = (key, x, z, rot = 0) => {
    const y = stopFloor(x, z), placed = prop(key, x, z, rot, { y });
    // Props only lay their own contact shadow at ground level.
    if (placed) level.blob(placed.center.x, placed.center.z, placed.size.x * 1.25 + 0.3, placed.size.z * 1.25 + 0.3,
      rot, y + 0.012, placed.size.y > 0.5 ? 1 : 0.5);
  };
  const stopBins = [], stopBags = [], screens = [];
  for (const s of sides) {
    const x = s * 12.6;
    for (const k of sides) sign('queue',x+k*3.81,top+0.014,18.45,1.22,0.305,Math.PI,true);
    tramAds(s).forEach(billboard);
    // The old inner totems' colliders, unchanged, now hold the ticket
    // islands that TidewayStreet builds in their footprint.
    for (const [x, z] of ticketIslands(s)) box(dark, x, (stopFloor(x, z) + 2.95) / 2, z, 0.45, stopFloor(x, z) + 2.95, 1.54, { render: false });
    bench(s * 7.58, 14.7, 1, top);
    standing('barrier', s * 17.3, 16.05, halfPi);
    // A UK litter bin (TidewayStreet) replaces the galvanised can; the
    // prop stays for its collider, navigation and map footprint only.
    standing('trashCan', s * 5.2, 14.64);
    level.propInst.trashCan?.pop();
    stopBins.push([s * 5.2, 14.64]);
    // The sack is modelled in TidewayStreet; the prop keeps its collider.
    standing('trashbag', s * 5.8, 14.56);
    level.propInst.trashbag?.pop();
    stopBags.push([s * 5.8, 14.56, s * 0.7]);
    for (const dx of [-3, 3]) pylons(dx, 15.1 + s * 1.46, 3.5, 0.16, 0.18, top);
    // The screen's collider; TidewayStreet draws its glass, wet outside.
    box('glass', 2.1 * s, top + 1.57, 15.1, 0.07, 3.13, 2.55, { cast: false, render: false });
    screens.push([2.1 * s, top + 1.57, 15.1, 0.07, 3.13, 2.55]);
    edge(pink, 0, top + 3.45, 15.1 + 1.76 * s, 6.85, 0.08, 0.05);
    sign('B', 0, top + 3.04, 15.1 + 0.081 * s, 2.67, 0.68, face(s));
    // Linear LED battens under the canopy instead of one hanging lamp box.
    edge(aqua, 0, top + 3.435, 15.1 + 0.95 * s, 5.4, 0.025, 0.07);
  }
  shade(0, 15.1, 6.88, 3.52, top + 3.55);
  // A slim double-sided route sign hung from the canopy on two rods.
  box(navy, 0, top + 3.04, 15.1, 2.78, 0.76, 0.14, high);
  for (const x of [-1.1, 1.1]) edge(silver, x, top + 3.43, 15.1, 0.03, 0.05, 0.03);
  bench(0, 15.24, 1, top);
  light(0, top + 2.36, 15.1, 0xffe4c8, 14, 6);
  for (const s of sides) {
    for (const [x,z,y] of [[24,-1.5],[23,18],s<0?[16.5,-6.7]:[23,-20.4],[0,-14],[7,-20,3],[8,-20],[13,0],[0,18],[0,0]]) {
      level.patrolPoints.push(V(s * x, y ?? stopFloor(s * x, z), z));
    }
  }
  // The ferry, cranes and roof plant are sculpted in TidewayHarbour. Here
  // only the tower masses go in, so the facade shader can light their
  // windows; scenery beyond the glass has no collision or shadows.
  const trusses = [];
  for (const b of skyline) {
    for (const [x, y, z, w, h, depth] of b.tiers) box(towers[b.kind], x, y, z, w, h, depth, { ...trim, uv: 8 });
  }
  // Low blocks flank the quay and stop short of the cargo piers.
  for (let x = -40; x <= 20; x += 10) {
    const i = x / 10, h = 11 + ((30 + i) * 17 % 23);
    for (const s of sides) box(towers[i % 3 ? 0 : 1], s * 52, h * 0.26, x, 14, h * 0.56, 10, { ...trim, uv: 7 });
  }
  sign.finish();
  // The west car opens on both sides to the platform and the footway behind
  // it. The east car backs onto the substation fence and opens to the north.
  // Both cars run westbound on the one track: headlights and destination
  // on the west cab, tail lamps on the east cab, so the east car waits
  // behind the west one.
  tidewayDetail(level, benches, wipers, (d, put) => {
    for (const [p, q, w] of trusses) lattice(d, p, q, w);
    hallDetail(level, d, put);
    harbourDetail(level, d, put);
    const street = streetLayers(level);
    for (const s of sides) wipers.push(...streetcar(level, d, put, street.lit,
      { cx: s * 12.6, open: s < 0 ? [-1, 1] : [-1], number: s > 0 ? 'unit0' : 'unit1', lead: -1 }));
    tramStop(level, d, { paving: platform(level, 'asphalt', sign), forecourt: platform(level, 'forecourt', sign), line: gold, edgeUnits: edgeStone(level) });
    stopBays(level, d, put, street.lit, cladBays);
    hallFrontage(level, d, street, cladBays);
    litterBins(level, d, stopBins);
    stopFurniture(level, d, street, { benches: [[0, 15.24], ...sides.map(s => [s * 7.58, 14.7])], bins: stopBins, bags: stopBags, bays: cladBays, screens });
    // Parked cars on both forecourts, with the old cars' colliders.
    forecourtCars(level, d);
    tramStreet(level, d, { ...street, footway: platform(level, 'paving', sign) });
    street.finish();
  });
  // The frosted manifestation the hall, harbour and street builders put on
  // their glass, in one mesh.
  marksFor(level).finish();
}
