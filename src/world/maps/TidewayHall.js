import { cardTerminal, counterEnds, counters, parkedStools, ticketDesk, worktop } from './TidewayKiosks.js';
import { keycaps, terminalPrint } from './TidewayStationery.js';
import { arrivals, bulletin, cafeHours, luggage, nightLine, pierService, sailings, salesHours } from './TidewayService.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HALL_LAMP, lobbyLines, HALL_TACTILE, gateOffset, platformPosts, trunkingPieces } from './TidewayFinish.js';
import { ageSign, signMaterial, signPanel } from './Signage.js';
import { drinkCooler, drinkPrint, foldedPaper, newsPrint, stockShelves, tillStock } from './TidewayNews.js';
import { drawKeypad, drawLineMap, drawPoster, drawReader, drawTicketScreen, marksFor } from './TidewayArtwork.js';
import { rainGlass } from '../../render/RainGlass.js';
import { wireUniforms } from '../../render/WireAA.js';
import { probeGlass } from '../../render/SceneProbes.js';
import { markGlass } from '../GlassBreak.js';
import { worldUV } from '../Geo.js';

// Sculpted visual detail for the great hall, its ticket office, café,
// benches, ceiling and exits. Everything here is visual only: it goes into
// the shared detail layer `d` (one draw per finish), never into colliders.
//
// References: Helsinki West Terminal 2 (stainless and laminate linings,
// pale soffits), Tallinn D-terminal (grey trapezoidal deck, white trusses,
// red sprinkler branches, black dome pendants, hanging wayfinding with
// pictograms, slot drains), Stockholm Värtaterminalen (light finishes).

const sides = [-1, 1], halfPi = Math.PI / 2;
// Finishes. Navy is kept for sign bands only.
// At night the roof should read darker than the floor and walls: anthracite
// trusses (RAL 7016, as tideway.js paints the members) under a mid-grey deck.
const deckGrey = 0x6f7478, trussGrey = 0x383e42, paintGrey = 0xb0b2af, hpl = 0x8b8f91, gap = 0x16181a;
const stainless = 0x8d9397, anodised = 0x3a3e42, alu = 0xa7adb0, fireRed = 0xa8262a;
const white = 0xe9ecec, black = 0x121416, rubber = 0x1c1d1f;

// Roof geometry from the hall builder: rafter slab centre falls from 7.75 m
// at the ridge to 5.35 m at 10.75 m. The underside sits 92 mm lower.
const roofUnder = z => 7.75 - 2.4 * Math.abs(z) / 10.75 - 0.094;
const trussX = Array.from({ length: 11 }, (_, i) => -20 + 4 * i);

const glow = (c, k) => new THREE.Color(c).multiplyScalar(k);

// Strip everything but positions and normals so unrelated primitives merge.
function clean(g) {
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  if (!g.attributes.normal) g.computeVertexNormals();
  return g.index ? g.toNonIndexed() : g;
}
const merge = list => mergeGeometries(list.map(clean));

function lathe(profile, segments = 16) {
  return new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments);
}

// Bolt head along +y: six flats (or n) and a flat crown. High bolts can
// use four: at 6 m a head is three or four pixels and the shape is lost.
function hexHead(r, h, n = 6) {
  const p = [], ring = k => [Math.cos(k * 2 * Math.PI / n) * r, Math.sin(k * 2 * Math.PI / n) * r];
  for (let k = 0; k < n; k++) {
    const [a, b] = ring(k), [c, e] = ring(k + 1);
    p.push(a, 0, b, c, h, e, c, 0, e, a, 0, b, a, h, b, c, h, e);
  }
  for (let k = 1; k < n - 1; k++) {
    const [a, b] = ring(0), [c, e] = ring(k), [f, g] = ring(k + 1);
    p.push(a, h, b, f, h, g, c, h, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

// A thin quad facing the given horizontal normal, optionally shaded top to
// bottom by per-vertex colour (a cheap occlusion gradient).
function facing(w, h, nx, nz, rows = 1, shade = null) {
  const g = new THREE.PlaneGeometry(w, h, 1, rows);
  if (shade) {
    const p = g.attributes.position, c = [];
    for (let i = 0; i < p.count; i++) {
      const k = shade(p.getY(i) / h + 0.5);
      c.push(k, k, k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  }
  return g.rotateY(Math.atan2(nx, nz));
}

// ------------------------------------------------------------------ ceiling

// Trapezoidal steel deck: 250 mm pitch, 55 mm ribs running down the slope.
// One part per truss bay keeps the batch's spatial culling useful.
function deck(d) {
  const pitch = 0.25, depth = 0.055;
  const profile = [[0, depth], [0.112, depth], [0.137, 0], [0.225, 0], [0.25, depth]];
  for (const s of sides) {
    for (let bay = 0; bay < 10; bay++) {
      const pos = [], index = [], color = [];
      const x0 = -20 + bay * 4 - (bay === 0 ? 0.5 : 0), x1 = -16 + bay * 4 + (bay === 9 ? 0.5 : 0);
      // The deck stops at the rooflight trimmer either side of the ridge.
      const z0 = s * rooflight.half, z1 = s * 10.75;
      for (let x = x0; x < x1 - 1e-6; x += pitch) {
        for (let k = 0; k < 4; k++) {
          const [ua, da] = profile[k], [ub, db] = profile[k + 1];
          const n = pos.length / 3;
          // The webs and crowns sit in shadow; the pans catch the hall light.
          const tone = k === 0 ? 1 : k === 2 ? 0.86 : 0.78;
          for (const [u, dd, z] of [[ua, da, z0], [ub, db, z0], [ub, db, z1], [ua, da, z1]]) {
            pos.push(Math.min(x + u, x1), roofUnder(z) - dd, z);
            // Darken towards the eaves and the ridge where the light falls off.
            const t = Math.abs(z) / 10.75;
            const k2 = tone * (0.82 + 0.18 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
            color.push(k2, k2, k2);
          }
          index.push(...(s > 0 ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      d.add(g, deckGrey, 'laminate');
    }
  }
}

// Ridge rooflight: dark night glass between two trimmer channels, with
// 50 x 100 mm glazing bars at 1.5 m centres and a capped ridge bar. Rain
// runs off the ridge in threads and beads; seen from below they catch the
// hall light against the dark sky.
const rooflight = { half: 0.95, x: 20.25, bar: 1.5, drop: 0.012 };
const rooflightCode = /* glsl */`
  float skyHash(vec2 p) {
    uvec2 q = uvec2(ivec2(floor(p)) + 32768);
    uint h = q.x * 1597334677u ^ q.y * 3812015801u;
    h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u; h ^= h >> 16;
    return float(h >> 8) / 16777216.;
  }
  float skyNoise(float x, float seed) {
    float i = floor(x), f = fract(x);
    f = f * f * (3. - 2. * f);
    return mix(skyHash(vec2(i, seed)), skyHash(vec2(i + 1., seed)), f);
  }
  // Pixel coverage of a band of half width w at distance d, footprint fw.
  float skyBand(float d, float w, float fw) {
    return clamp(w + .5 * fw - d, 0., min(2. * w, fw)) / fw;
  }
  // p: x across the slope, y down it from the ridge (metres).
  float skyThreads(vec2 p, float fw) {
    const float P = .055;
    float cell = floor(p.x / P), sum = 0.;
    for (int k = -1; k <= 1; k++) {
      float i = cell + float(k);
      if (skyHash(vec2(i, 1.)) < .3) continue;
      float start = .05 + .6 * skyHash(vec2(i, 2.));
      float c = (i + .5) * P + (skyNoise(p.y * 2.6 + i * 3.7, i) - .5) * P * 1.1
        + (skyNoise(p.y * 13., i + 9.) - .5) * P * .25;
      // Threads swell into beads where water gathers.
      float w = (.0012 + .0022 * skyHash(vec2(i, 3.))) * (.6 + .9 * smoothstep(.55, .9, skyNoise(p.y * 16., i + 5.)));
      sum += skyBand(abs(p.x - c), w, fw) * smoothstep(start, start + .02, p.y);
    }
    return min(sum, 1.);
  }
  float skyDrops(vec2 p, float fw) {
    const float C = .022;
    vec2 cell = floor(p / C);
    float h = skyHash(cell + 40.);
    if (h < .45) return 0.;
    vec2 c = (cell + .2 + .6 * vec2(skyHash(cell + 7.), skyHash(cell + 19.))) * C;
    float r = .0009 + .0022 * skyHash(cell + 3.);
    vec2 q = (p - c) * vec2(1., .8);
    return skyBand(length(q), r, fw);
  }
`;
function rooflightMaterial(level) {
  const m = new THREE.MeshStandardMaterial({ name: 'hallRooflight', color: 0x0d1115, roughness: 0.05, metalness: 0, envMapIntensity: 1.2 });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkyW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSkyW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkyW;\n' + rooflightCode)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      vec3 skyGlow = vec3(0.);
      {
        vec2 p = vec2(vSkyW.x, abs(vSkyW.z));
        float fw = max(max(fwidth(p.x), fwidth(p.y)), 1e-4);
        // Past a few centimetres per pixel the threads blur into a sheen.
        float far = smoothstep(.012, .04, fw);
        float water = mix(max(skyThreads(p, fw), skyDrops(p, fw)), .1, far);
        // Silt dries along the lower edge of each pane and beside the bars.
        float bar = abs(fract(p.x / ${rooflight.bar.toFixed(2)} + .5) - .5) * ${rooflight.bar.toFixed(2)};
        float silt = smoothstep(${(rooflight.half - 0.2).toFixed(2)}, ${(rooflight.half - 0.02).toFixed(2)}, p.y) * (.5 + .5 * skyNoise(p.x * 7., 11.))
          + (1. - smoothstep(.03, .12, bar)) * .35;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.05, .046, .04), clamp(silt, 0., 1.) * .5);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .078, .085), water * .8);
        roughnessFactor = mix(roughnessFactor, .32, clamp(silt * .6 + water * .5, 0., 1.));
        // The overcast night sky over the town, faintly lit from below.
        float cloud = skyNoise(vSkyW.x * .35 + 4., 2.) * .6 + skyNoise(vSkyW.x * 1.3, 6.) * .4;
        skyGlow = vec3(.0028, .0031, .0036) * (.6 + .8 * cloud) * (1. - water);
      }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += skyGlow;');
  };
  m.customProgramCacheKey = () => 'hallRooflight';
  level.mats.applyUnify(m, { grime: 0, wet: 0, rmin: 0.04, sat: 1, contact: 0, streaks: 0 });
  // Rain beads on the panes, lit from inside by the hall.
  return rainGlass(m);
}

function rooflightGlazing(d, level) {
  const { half, x, bar, drop } = rooflight;
  const slope = Math.atan(2.4 / 10.75), barGrey = 0x7d8388;
  const pos = [], nor = [];
  for (const s of sides) {
    // Underside faces down and towards the ridge.
    const n = new THREE.Vector3(0, -1, -s * 2.4 / 10.75).normalize();
    const at = (u, z) => [u, roofUnder(z) - drop, z];
    const quadPts = [at(-x, 0), at(x, 0), at(x, s * half), at(-x, s * half)];
    const tri = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of tri) { pos.push(...quadPts[i]); nor.push(n.x, n.y, n.z); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  level.mesh(rooflightMaterial(level), g, { cast: false });
  const length = half / Math.cos(slope), count = Math.round(2 * x / bar);
  for (const s of sides) {
    const mid = s * half / 2, y = roofUnder(half / 2) - drop - 0.05;
    for (let k = 1; k < count; k++) d.box(-x + k * bar, y, mid, 0.05, 0.1, length, barGrey, 'powder', 0, 0, s * slope);
    // Trimmer channel carrying the deck edge, with its upstand behind.
    d.box(0, roofUnder(half) - 0.08, s * (half + 0.03), 2 * x, 0.16, 0.06, barGrey, 'powder');
    d.box(0, roofUnder(half) - 0.166, s * (half + 0.03), 2 * x, 0.012, 0.09, barGrey, 'powder');
  }
  // Ridge bar with its cap and the end kerbs at the gables.
  d.box(0, roofUnder(0) - drop - 0.055, 0, 2 * x, 0.11, 0.08, barGrey, 'powder');
  d.box(0, roofUnder(0) - drop - 0.116, 0, 2 * x, 0.012, 0.11, barGrey, 'powder');
}

// The split-flap faces sit back to back. The two 1200 mm halves have
// one set of overhead channels. Both hangers land on the truss, clear
// of its plates. 64 mm capitals can be read while approaching the desks.
export const BOARD = { y: 3.72, h: 1.30, len: 2.5, depth: .38 };
function boardSoffit(d) {
  const { len, h, y, depth } = BOARD, bottom = y - h/2, top = y + h/2;
  const steel = 0x6d7276;
  d.box(0, bottom - .003, 0, depth, .006, len, 0x1b1d1f, 'powder');
  for (const s of sides) {
    d.box(s * .121, top + .021, 0, .041, .042, len - .16, steel, 'metal');
    const z = s * .845, chord = 6.03 - .099 * Math.abs(z) - .09;
    d.box(0, top + .062, z, .31, .041, .041, steel, 'metal');
    d.rod([0, top + .08, z], [0, chord - .019, z], .006, steel, 'wire', 8);
    d.rod([0, top + .16, z], [0, top + .26, z], .011, steel, 'metal', 8);
    d.add(new THREE.CylinderGeometry(.014, .014, .012, 6).translate(0, top + .088, z), steel, 'metal');
    d.box(0, chord - .012, z, .15, .024, .05, steel, 'metal');
    // Vent slots along each removable side panel, six socket heads.
    d.box(0, y, s * (len/2 + .002), depth - .04, h - .03, .006, 0x292d2f, 'powder');
    for (const t of sides) {
      for (let i = 0; i < 7; i++) d.box(0, y + t * (.416 + i * .016), s * (len/2 + .006), .178, .006, .003, black, 'laminate');
      for (const v of [-.57, 0, .57]) d.bolt(t * .148, y + v, s * (len/2 + .005), .005, steel, 0, 0, s);
    }
  }
  d.rod([.063, top, .845], [.063, 5.84, .845], .005, black, 'rubber', 6);
}

// Each truss carries bolted gusset plates at every panel point: paired
// plates on the bottom chord and a fin under the deep top chord.
function trussNodes(d) {
  const plate = (points, thick) => {
    const shape = new THREE.Shape(points.map(([u, v]) => new THREE.Vector2(u, v)));
    return new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false, curveSegments: 1 });
  };
  const bottomY = z => 6.03 - 0.099 * Math.abs(z);
  const topY = z => 7.34 - 2.29 * Math.abs(z) / 10.32;
  for (const x of trussX) {
    for (const s of sides) {
      const steel = [], bolts = [];
      for (let i = s < 0 ? 0 : 1; i <= 4; i++) {
        // Bottom chord node at z = 2i; the diagonal leaves towards z = 2i + 1.
        const z = s * 2 * i, y = bottomY(z);
        const diag = new THREE.Vector2(s * 1, (6.9 - 0.42 * i) - y).normalize();
        const along = new THREE.Vector2(s * 1, -0.099).normalize();
        // Mirror both axes together so the shoulder under a diagonal
        // stays above the chord on both slopes of the roof.
        const perp = new THREE.Vector2(-along.y * s, along.x * s);
        const pt = (a, b) => [z + along.x * a + perp.x * b, y + along.y * a + perp.y * b];
        const tip = (a, b) => [z + diag.x * a - diag.y * b * s, y + diag.y * a + diag.x * b * s];
        const outline = i === 0
          ? [pt(-0.2, -0.11), pt(0.2, -0.11), pt(0.2, 0.08), [z + 0.1, y + 0.3], [z - 0.1, y + 0.3], pt(-0.2, 0.08)]
          : [pt(-0.19, -0.11), pt(0.19, -0.11), tip(0.3, -0.06), tip(0.3, 0.06), pt(-0.19, 0.08)];
        // Plate outlines are in (z, y); extrude along x for the thickness.
        for (const k of sides) {
          // Shape space is (-z, y); a quarter turn extrudes it along +x.
          const g = plate(outline.map(([a, b]) => [-a, b]), 0.01).rotateY(halfPi);
          g.translate(x + k * 0.061 - (k < 0 ? 0.01 : 0), 0, 0);
          steel.push(g);
          const holes = [[-0.12, -0.05], [-0.12, 0.03], [0.12, -0.05], [0.12, 0.03]];
          for (const [a, b] of holes) {
            const [bz, by] = pt(a, b);
            bolts.push(hexHead(0.013, 0.009, 4).rotateZ(-k * halfPi).translate(x + k * 0.071, by, bz));
          }
          // The diagonal's own bolts are hidden by its flanges from the floor.
        }
        if (i === 4) continue;
        // Top chord node at z = 2i + 1: a fin plate hangs under the rafter.
        const zt = s * (2 * i + 1), yt = topY(zt) - 0.235;
        const fall = 0.2219 * 0.16 * s;
        const fin = plate([[zt - 0.16, yt + 0.02 + fall], [zt + 0.16, yt + 0.02 - fall], [zt + 0.06, yt - 0.2],
          [zt - 0.06, yt - 0.2]].map(([a, b]) => [-a, b]), 0.012).rotateY(halfPi);
        steel.push(fin.translate(x - 0.006, 0, 0));
        for (const k of sides) for (const dy of [-0.1]) {
          bolts.push(hexHead(0.012, 0.008, 4).rotateZ(-k * halfPi).translate(x + k * 0.006, yt + dy, zt));
        }
        // Weld seam where the fin meets the rafter flange.
        steel.push(new THREE.BoxGeometry(0.03, 0.012, 0.3).rotateX(s * 0.215).translate(x, yt + 0.004, zt));
      }
      // The same paint as the members, bolts included.
      d.add(merge(steel), trussGrey, 'powder');
      d.add(merge(bolts), trussGrey, 'powder');
    }
  }
}

// Wet-pipe sprinklers. A red main runs along the ridge between the top
// chords; branches fall with the deck midway between trusses, each with
// pendent heads at 2.5 m centres.
function sprinklers(d) {
  const main = 6.95, r = 0.03;
  d.rod([-19.6, main, 0], [19.6, main, 0], r, fireRed, 'enamel', 10);
  for (let x = -18; x <= 18; x += 4) {
    // Grooved coupling with its two bolt lugs at every tee.
    d.rod([x - 0.04, main, 0], [x + 0.04, main, 0], r + 0.008, 0x8a1d21, 'enamel', 10);
    for (const k of sides) d.box(x, main + k * 0.042, 0, 0.03, 0.022, 0.02, 0x8a1d21, 'enamel');
    // Trapeze hanger: threaded rod to the deck and a clevis around the main.
    const hx = x + 1.6;
    d.rod([hx, main + r + 0.012, 0], [hx, roofUnder(0) - 0.03, 0], 0.005, alu, 'metal', 5);
    d.add(new THREE.TorusGeometry(r + 0.006, 0.004, 4, 10).rotateY(halfPi).translate(hx, main, 0), alu, 'metal');
    for (const s of sides) {
      const branch = z => roofUnder(z) - 0.32;
      const pts = [];
      // Riser out of the tee, a long-radius bend, then down the slope.
      if (s > 0) d.rod([x, main + r, 0], [x, branch(0.18) - 0.03, 0], 0.021, fireRed, 'enamel', 8);
      d.pipe([[x, branch(0.18) - 0.04, 0], [x, branch(0.18) - 0.005, s * 0.06], [x, branch(0.3), s * 0.3]], 0.021, fireRed, 'enamel', 8, 6);
      d.rod([x, branch(0.3), s * 0.3], [x, branch(9.0), s * 9.0], 0.021, fireRed, 'enamel', 8);
      d.rod([x, branch(9.0), s * 9.0], [x, branch(9.03), s * 9.03], 0.026, fireRed, 'enamel', 8);
      for (const z of [1.6, 4.1, 6.6, 8.6]) {
        const y = branch(z) - 0.021, zz = s * z;
        pts.push(...head(x, y, zz));
        // Hanger rod and ring halfway to the next head.
        const hz = s * (z - 1.25);
        if (z > 2) {
          d.rod([x, branch(z - 1.25) + 0.026, hz], [x, roofUnder(z - 1.25) - 0.02, hz], 0.004, alu, 'metal', 4);
        }
      }
      d.add(merge(pts.filter(p => p.kind === 'frame').map(p => p.g)), 0xc8b27a, 'metal');
      d.add(merge(pts.filter(p => p.kind === 'red').map(p => p.g)), fireRed, 'enamel');
      d.add(merge(pts.filter(p => p.kind === 'bulb').map(p => p.g)), glow(0xff3b2a, 0.9), 'light');
    }
  }
}

// Pendent sprinkler head: reducing tee, threaded body, a glass bulb and a
// slotted deflector (the 4 mm frame arms are lost at 6 m). Six sides read as round at 6 m, and
// each profile keeps only the steps that show from the floor.
function head(x, y, z) {
  const out = [];
  out.push({ kind: 'red', g: lathe([[0, -0.05], [0.013, -0.05], [0.024, -0.008], [0.024, 0]], 6).translate(x, y + 0.01, z) });
  out.push({ kind: 'frame', g: lathe([[0, -0.026], [0.0135, -0.024], [0.011, -0.014], [0.011, 0]], 6).translate(x, y - 0.04, z) });
  out.push({ kind: 'frame', g: lathe([[0, -0.004], [0.019, -0.003], [0, 0]], 6).translate(x, y - 0.088, z) });
  out.push({ kind: 'bulb', g: new THREE.CylinderGeometry(0.0028, 0.0028, 0.018, 4).translate(x, y - 0.076, z) });
  return out;
}

// The extruded channel hangs from a pair of steel suspension wires.
// A dark insulated lead runs beside one wire to a junction on the deck.
// Direct and indirect strips share the housing and power supply.
function trunking(d) {
  const y = 5.5;
  for (const { x, z, step } of trunkingPieces()) {
    const ceiling = roofUnder(z);
    d.box(x, y + .025, z, step, .05, .066, alu, 'glass');
    for (const side of sides) {
      const wx = x + side * (step / 2 - .22);
      d.box(x + side * step/4, y - .004, z, step / 2 - .014, .01, .058, glow(0xe8f1ff, HALL_LAMP), 'light');
      d.box(x + side * step/2, y + .022, z, .005, .062, .069, anodised, 'laminate');
      // Take the anchors into the corrugated deck even over a high flute.
      d.box(wx, ceiling-.026, z, .042, .066, .045, anodised, 'metal');
      d.rod([wx, y + .049, z], [wx, ceiling - .035, z], .0016, alu, 'metal', 4);
      if (side < 0) d.rod([wx+.013, y+.049, z], [wx+.013, ceiling-.035, z], .003, black, 'rubber', 5);
    }
    d.add(new THREE.PlaneGeometry(step - .1, .04).rotateX(-halfPi).translate(x, y + .0505, z),
      glow(0xeef2fa, 10), 'light');
  }
}

// ------------------------------------------------------------------ walls

// A wall face is a run along x or z at a fixed coordinate `c`, with the
// room on the side `room` (+1 or -1). Holes are [centre, width, top].
function wallFace(run) {
  const { axis, c, room } = run;
  const nx = axis === 'x' ? room : 0, nz = axis === 'z' ? room : 0;
  const at = (u, off) => axis === 'z' ? [u, c + room * off] : [c + room * off, u];
  const box = (d, u, y, off, w, h, depth, color, kind, radius = 0) => {
    const [x, z] = at(u, off);
    return axis === 'z' ? d.box(x, y, z, w, h, depth, color, kind, radius) : d.box(x, y, z, depth, h, w, color, kind, radius);
  };
  const plane = (d, u, y, off, w, h, color, kind, rows, shade) => {
    const [x, z] = at(u, off);
    return d.add(facing(w, h, nx, nz, rows, shade).translate(x, y, z), color, kind);
  };
  return { ...run, nx, nz, at, box, plane, yaw: Math.atan2(nx, nz) };
}

// Intervals of [from, to] left after cutting holes open below `y`.
function freeSpans(run, y) {
  const cuts = run.holes.filter(([, , top]) => top > y).map(([u, w]) => [u - w / 2, u + w / 2]).sort((a, b) => a[0] - b[0]);
  const spans = [];
  let cursor = run.from;
  for (const [a, b] of cuts) {
    if (a > cursor + 0.02) spans.push([cursor, Math.min(a, run.to)]);
    cursor = Math.max(cursor, b);
  }
  if (run.to > cursor + 0.02) spans.push([cursor, run.to]);
  return spans;
}

// Split long spans so the batch can cull them by spatial tile.
function chunks(spans, size = 6) {
  const out = [];
  for (const [a, b] of spans) {
    const n = Math.max(1, Math.ceil((b - a) / size));
    for (let i = 0; i < n; i++) out.push([a + (b - a) * i / n, a + (b - a) * (i + 1) / n]);
  }
  return out;
}

// Lining from the floor up: brushed stainless skirting, grey high-pressure
// laminate panels with 6 mm shadow gaps to 2.4 m, a stainless cap, pale
// paint above and, on the outside walls, a dark clerestory band with rain.
// Panel joints as anti-aliased lines. A 10-12 mm reveal is under a pixel
// from a few metres away, so the gap between two panels caught a sample
// only now and then and broke into dashes. Each joint also gets a dark
// ribbon on the face: drawn at its true width up close, where it simply
// fills the reveal, and widened to a pixel in the vertex shader further
// off, with its coverage faded by the same ratio (the thin-wire AA of
// WireAA.js, measured along the wall so foreshortening counts), so a
// distant joint reads as one faint continuous line.
// [centre a, centre b, unit vector across the joint in the wall's plane,
// half width]; seamMesh builds them once the walls are done.
const seamList = [];
const seam = (a, b, across, half) => seamList.push([a, b, across, half]);
function seamMesh(level) {
  const material = new THREE.MeshBasicMaterial({ name: 'hallSeam', color: gap, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  // The vertex normal carries the direction across the joint (signed per
  // edge of the ribbon) and uv.x the joint's half width.
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wireUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWireH; varying float vSeamCover;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // Pixels per metre across the joint here, foreshortening included.
          float seamHalf = uv.x;
          vec4 c0 = projectionMatrix * modelViewMatrix * vec4(transformed, 1.);
          vec4 c1 = projectionMatrix * modelViewMatrix * vec4(transformed + normal * .01, 1.);
          float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
          vec2 dp = (c1.xy / max(c1.w, 1e-3) - c0.xy / max(c0.w, 1e-3)) * vec2(aspect, 1.);
          float pxPerM = max(length(dp) * uWireH * .5 / .01, 1e-3);
          float seamW = min(max(seamHalf, .5 * .9 / pxPerM), seamHalf * 10.);
          transformed += normal * seamW;
          vSeamCover = c0.w > .05 ? seamHalf / seamW : 1.;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSeamCover;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= vSeamCover;');
  };
  material.customProgramCacheKey = () => 'hallSeamAA';
  // One small ribbon per joint; the level batches them by zone for culling.
  for (const [a, b, e, h] of seamList) {
    const pos = [], across = [], uv = [];
    for (const p of [a, b]) for (const k of [-1, 1]) { pos.push(...p); across.push(...e.map(v => v * k)); uv.push(h, 0); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(across, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    level.mesh(material, g, { cast: false });
  }
  seamList.length = 0;
}

function lineWall(d, put, run, P = null) {
  const w = wallFace(run);
  // Lobby walls (run.perf) carry perforated panels instead of paint.
  const upper = (a, b, y0, y1, rows, shade) => P && run.perf
    ? perforated(d, P, run, a, b, y0, y1, Math.max(1, Math.round((b - a) / 1.2)), 1)
    : w.plane(d, (a + b) / 2, (y0 + y1) / 2, 0.002, b - a, y1 - y0, paintGrey, 'laminate', rows, shade);
  const paintTop = run.glass ? 4.5 : run.top;
  for (const [a, b] of chunks(freeSpans(run, 0.05))) {
    const len = b - a, mid = (a + b) / 2;
    w.box(d, mid, 0.05, 0.009, len - 0.004, 0.1, 0.018, stainless, 'glass');
    w.box(d, mid, 0.0975, 0.019, len, 0.005, 0.002, 0x3d4246, 'glass');
    w.plane(d, mid, 1.25, 0.0015, len, 2.3, gap, 'laminate');
    const n = Math.max(1, Math.round(len / 1.2)), step = len / n;
    for (let i = 0; i < n; i++) {
      const u = a + (i + 0.5) * step;
      // Laminate sheets vary a little from batch to batch.
      const tint = new THREE.Color(hpl).multiplyScalar(0.97 + 0.06 * Math.abs(Math.sin(u * 12.9898 + run.c * 3.1)));
      // 10 mm open reveals between the sheets, 12 mm deep to the dark backing.
      w.box(d, u, 1.2525, 0.0075, step - 0.01, 2.285, 0.012, tint, 'laminate');
      if (i) wallSeam(w, a + i * step, 0.11, 2.395, 0.0145, 0.005);
    }
    w.box(d, mid, 2.415, 0.012, len - 0.004, 0.03, 0.024, stainless, 'glass');
  }
  // Paint, including the strips above each opening.
  for (const [a, b] of chunks(freeSpans(run, 2.43))) {
    upper(a, b, 2.43, paintTop, 3, t => 0.94 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 1.4)));
  }
  for (const [u, width, top] of run.holes) {
    if (top + 0.13 >= paintTop) continue;
    const a = Math.max(run.from, u - width / 2), b = Math.min(run.to, u + width / 2);
    upper(a, b, top + 0.13, paintTop);
  }
  if (!run.glass) return;
  // Dark clerestory glazing: anodised mullions at 1.5 m, sill and head. It
  // stops either side of a full-height glazed bay (quayGlazing).
  const top = run.top, h = top - 4.5, ym = 4.5 + h / 2;
  // The 60 mm sill returns farther round the corner than the skirting.
  const band = run.axis === 'x' ? { ...run, from: run.from + 0.04, to: run.to - 0.04 } : run;
  for (const [a, b] of freeSpans(band, 4.5)) {
    const len = b - a, n = Math.max(1, Math.round(len / 1.5)), step = len / n;
    for (let i = 0; i <= n; i++) {
      const u = a + i * step;
      w.box(d, u, ym, 0.03, 0.05, h, 0.05, anodised, 'laminate');
      if (i < n) {
        const c = u + step / 2;
        w.box(d, c, ym, 0.006, step, h, 0.008, 0x161e25, 'glass');
        w.box(d, c, 4.5, 0.03, step, 0.06, 0.06, anodised, 'laminate');
        w.box(d, c, top - 0.025, 0.025, step, 0.05, 0.05, anodised, 'laminate');
        const [x, z] = w.at(u + step / 2, 0.012);
        put('drizzle', x, ym, z, step - 0.06, h - 0.07, w.yaw, { mirror: i % 2 === 1 });
      }
    }
  }
}

// The concourse bay between the posts at x -5.55 and 0.6 is a curtain wall
// on to the berth, as the harbour walls of Helsinki West Terminal 2 and
// Tallinn D-terminal are (refs_judge/wt2). It carries on the facade's own
// grid (TidewayHarbour facadeRuns): four lights 1.4 m wide over a 420 mm
// upstand, transoms at 2.62 and 3.59 m, the head under the fascia. Inside
// the mullions show as 50 x 120 mm anodised boxes; rain beads and runs on
// the glass, and the quay lamps and the ferry show through it. The five
// seats stand clear of the pane so breaking it cannot cut the seat backs.
export const quayGlass = { x0: -5.28, x1: 0.33, z: -10.19, sill: 0.42, head: 4.78, rails: [2.62, 3.59], lights: 4, benchZ: -9.24 };

function quayGlassMaterial(level) {
  if (level.hallQuayGlass) return level.hallQuayGlass;
  const m = level.hallQuayGlass = level.mats.get('glass').clone();
  m.name = 'hallQuayGlass';
  // Clear float glass: a faint grey-green body and a crisp reflection, so
  // the lit ferry reads through it and the hall's lamps mirror in it.
  m.color.setHex(0x8e9b9c);
  m.opacity = 0.16;
  m.roughness = 0.03;
  m.envMapIntensity = 1.1;
  // From inside it mirrors the lit hall (the hall probe), from the quay the
  // quay, each faintly, so the ferry still reads through it.
  return rainGlass(probeGlass(m, { f0: 0.04, strength: 0.8 }), { drops: 1, runs: 1.3 });
}

// The shop windows, cabinet doors and screens share one
// copy of the map's glazing that mirrors the lit hall (the probe on the
// viewer's side) instead of the generic environment.
function hallGlass(level) {
  if (level.hallGlass) return level.hallGlass;
  return level.hallGlass = probeGlass(level.mats.get('glass').clone(), { f0: 0.04, strength: 1 });
}

// Interior safety screens. Both exposed faces of the sheet contribute to
// the return at normal incidence (about 4% each). A wiped panel is clear
// at head height, with traces of handling down at the transaction slot.
function serviceGlass(level) {
  if (level.serviceGlass) return level.serviceGlass;
  const m = level.serviceGlass = markGlass(level.mats.get('glass').clone(), 'laminated');
  m.name = 'hallServiceGlass';
  m.color.setHex(0x768c8b);
  m.roughness = 0.058;
  m.opacity = 0.16;
  m.envMapIntensity = 1;
  m.userData.glassSpec = false;
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vExitW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvExitW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + exitGlassWear)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      {
        vec2 p = vExitW.xy + vec2(vExitW.z, 0.);
        float reach = 1. - smoothstep(1.22, 1.55, vExitW.y);
        float wipe = exitNoise(p * vec2(2.2, 31.) + exitNoise(p * 3.) * 1.8);
        float touch = exitNoise(p * 24.) * exitNoise(p * 8.);
        float film = .12 * wipe + reach * .65 * smoothstep(.31, .74, touch);
        roughnessFactor += .36 * film;
        diffuseColor.a += .13 * film;
      }`);
  };
  m.customProgramCacheKey = () => 'hallServiceGlass';
  return probeGlass(m, { f0: 0.076 });
}

function quayGlazing(d, level) {
  const { x0, x1, z, sill, head, rails, lights } = quayGlass;
  const W = x1 - x0, cx = (x0 + x1) / 2, H = head - sill, ym = (sill + head) / 2, step = W / lights;
  // Upstand: the lining's stainless skirting, a grey laminate face and a
  // brushed stainless sill the glass stands in.
  d.box(cx, sill / 2, z + 0.11, W, sill, 0.22, hpl, 'laminate');
  d.box(cx, 0.05, z + 0.226, W, 0.1, 0.012, stainless, 'glass');
  d.box(cx, sill + 0.012, z + 0.115, W, 0.024, 0.25, stainless, 'glass');
  // The sill, jambs and rails remain solid when the glass is gone.
  const solid = (mat, x, y, w, h, depth = 0.14, dz = 0.06) =>
    level.box(mat, x, y, z + dz, w, h, depth, { render: false, map: false, nav: false });
  const metal = level.mats.get('metalDark');
  solid(metal, cx, (sill + 0.024) / 2, W, sill + 0.024, 0.25, 0.115);
  solid(metal, cx, (head + 5) / 2, W, 5 - head);
  for (const y of rails) solid(metal, cx, y, W, 0.05, 0.1, 0.055);
  const bands = [sill + 0.024, ...rails, head];
  for (let k = 0; k <= lights; k++) {
    const u = x0 + k * step, edge = k === 0 || k === lights;
    const mx = edge ? u + (k ? -0.03 : 0.03) : u;
    d.box(mx, ym, z + 0.065, edge ? 0.06 : 0.05, H, 0.12, anodised, 'laminate');
    solid(metal, mx, ym, edge ? 0.06 : 0.05, H, 0.12, 0.065);
    // Glazing bead lines either side of each mullion.
    if (!edge) for (const e of sides) d.box(u + e * 0.031, ym, z + 0.012, 0.012, H, 0.02, 0x2a2e31, 'laminate');
    if (k === lights) continue;
    // Each end jamb sits entirely inside the opening. Interior mullions
    // and their 12 mm beads straddle the dividing line between panes.
    const left = u + (k === 0 ? .06 : .025);
    const right = u + step - (k + 1 === lights ? .06 : .025);
    const beadLeft = left + (k === 0 ? 0 : .012);
    const beadRight = right - (k + 1 === lights ? 0 : .012);
    // Each panel breaks on the actual frame lines, including the two
    // shallow upper bands. Preserve the original continuous UVs.
    for (let i = 1; i < bands.length; i++) {
      const low = bands[i - 1] + (i === 1 ? 0 : 0.025);
      const high = bands[i] - (i === bands.length - 1 ? 0 : 0.025);
      const x = (left + right) / 2, y = (low + high) / 2;
      const pane = new THREE.PlaneGeometry(right - left, high - low).translate(x, y, z);
      const { position, uv } = pane.attributes;
      for (let j = 0; j < uv.count; j++)
        uv.setXY(j, (position.getX(j) - x0) / W, (position.getY(j) - sill) / H);
      level.mesh(quayGlassMaterial(level), pane, { cast: false });
      solid(level.mats.get('glass'), x, y, right - left, high - low, 0.012, 0);
    }
    for (const y of rails) {
      d.box((left + right) / 2, y, z + .055, right - left, .05, .1, anodised, 'laminate');
      d.box((beadLeft + beadRight) / 2, y - .031, z + .012, beadRight - beadLeft, .012, .02, 0x2a2e31, 'laminate');
    }
  }
  // Head channel under the fascia.
  d.box(cx, head + 0.03, z + 0.07, W, 0.06, 0.14, anodised, 'laminate');
}

// Hall wall faces at floor level: run axis, line, the room side and openings.
const hallWalls = [
  // Long walls under the navy fascia beam; the band stops at its soffit.
  { axis: 'z', c: -9.8, room: 1, from: -19.81, to: 19.81, top: 4.84, glass: true,
    holes: [[gateOffset, 2.8, 3.35], [-15.6, 2.8, 3.15], [(quayGlass.x0 + quayGlass.x1) / 2, quayGlass.x1 - quayGlass.x0, 4.84]] },
  { axis: 'z', c: 9.8, room: -1, from: -19.81, to: 19.81, top: 4.84, glass: true,
    holes: [[-gateOffset, 2.8, 3.35], [14.05, 4.2, 3.6]] },
  // Ticket control partitions, both faces.
  { axis: 'x', c: 11.52, room: -1, from: -9.8, to: 9.8, top: 4.71, holes: [[3.05, 3, 3.12]] },
  { axis: 'x', c: 11.88, room: 1, from: -9.8, to: 9.8, top: 4.71, holes: [[3.05, 3, 3.12]] },
  { axis: 'x', c: -11.52, room: 1, from: -9.8, to: 9.8, top: 4.71, holes: [[-3.05, 3, 3.12]] },
  { axis: 'x', c: -11.88, room: -1, from: -9.8, to: 9.8, top: 4.71, holes: [[-3.05, 3, 3.12]] },
  // Gable walls with the tall clerestory.
  { axis: 'x', c: 19.81, room: -1, from: -9.8, to: 9.8, top: 6, glass: true, holes: [[-5.9, 3.46, 3.65]] },
  { axis: 'x', c: -19.81, room: 1, from: -9.8, to: 9.8, top: 6, glass: true,
    holes: [[5.9, 3.46, 3.65], [-6.4, 2.84, 3.15]] },
  // West ticket room: counter wall and the pier-side partition.
  { axis: 'x', c: -13.51, room: -1, from: -9.8, to: -3.48, top: 4.54, holes: [] },
];

function walls(d, put) {
  // At the quay and tram corners the long walls carry the continuous
  // skirting. The end walls and partitions meet its 20 mm face.
  for (const run of hallWalls) {
    lineWall(d, put, run.axis === 'x' ? {
      ...run, from: Math.max(-9.78, run.from), to: Math.min(9.78, run.to),
    } : run);
  }
}

// Platform posts along the long walls: stainless corner angles on the
// navy casing, which keeps its role as the hall's sign band.
function posts(d) {
  for (const s of sides) for (const x of platformPosts) {
    const z = s * 9.725;
    for (const k of sides) {
      d.box(x + k * 0.262, 1.2, z - s * 0.004, 0.03, 2.4, 0.03, stainless, 'glass');
      // The post guard returns over the cut wall trim with a 5 mm lip.
      d.box(x + k * 0.27, 0.0525, s * 10, 0.012, 0.105, 0.54, stainless, 'glass');
    }
    d.box(x, 0.05, z - s * 0.006, 0.56, 0.1, 0.014, stainless, 'glass');
  }
}

// ------------------------------------------------------------------ screens

// One small atlas for the hall's displays, pictogram signs and labels.
// Screens and lightboxes are emissive behind a glossy face.
function hallAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const c = canvas.getContext('2d', {willReadFrequently:true}), cells = {};
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (s, x, y, size, col, align = 'left', weight = 'bold', max) => {
    c.font = weight + ' ' + size + 'px sans-serif'; c.textAlign = align; c.fillStyle = col;
    c.fillText(s, x, y, max); c.textAlign = 'left';
  };
  const path = (pts, col, close = true) => {
    c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p);
    if (close) { c.closePath(); c.fillStyle = col; c.fill(); } else { c.strokeStyle = col; c.stroke(); }
  };
  const disc = (x, y, r, col) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = col; c.fill(); };
  const cell = (id, x, y, w, h, draw) => {
    cells[id] = [x, y, w, h];
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(w, h); c.restore();
  };
  // Pictograms on a unit square, drawn at (x, y) with size s.
  const arrow = (x, y, s, angle, col) => {
    c.save(); c.translate(x + s / 2, y + s / 2); c.rotate(angle);
    path([[-0.42 * s, -0.09 * s], [0.08 * s, -0.09 * s], [0.08 * s, -0.3 * s], [0.44 * s, 0], [0.08 * s, 0.3 * s], [0.08 * s, 0.09 * s], [-0.42 * s, 0.09 * s]], col);
    c.restore();
  };
  const ship = (x, y, s, col) => {
    path([[x + 0.04 * s, y + 0.56 * s], [x + 0.96 * s, y + 0.56 * s], [x + 0.82 * s, y + 0.78 * s], [x + 0.14 * s, y + 0.78 * s]], col);
    path([[x + 0.2 * s, y + 0.52 * s], [x + 0.26 * s, y + 0.36 * s], [x + 0.74 * s, y + 0.36 * s], [x + 0.8 * s, y + 0.52 * s]], col);
    rect(x + 0.42 * s, y + 0.2 * s, 0.14 * s, 0.14 * s, col);
    c.lineWidth = 0.035 * s;
    for (let k = 0; k < 3; k++) path([[x + (0.06 + k * 0.3) * s, y + 0.9 * s], [x + (0.2 + k * 0.3) * s, y + 0.86 * s], [x + (0.34 + k * 0.3) * s, y + 0.9 * s]], col, false);
  };
  const tram = (x, y, s, col, bg) => {
    c.lineWidth = 0.04 * s;
    path([[x + 0.3 * s, y + 0.2 * s], [x + 0.5 * s, y + 0.06 * s], [x + 0.7 * s, y + 0.2 * s]], col, false);
    rect(x + 0.18 * s, y + 0.22 * s, 0.64 * s, 0.6 * s, col);
    for (const u of [0.25, 0.53]) rect(x + u * s, y + 0.3 * s, 0.22 * s, 0.2 * s, bg);
    for (const u of [0.3, 0.7]) disc(x + u * s, y + 0.88 * s, 0.07 * s, col);
  };
  // The ISO 7010 running man (E001/E002), heading right: a bold torso,
  // round-ended limbs in full stride. He is drawn over a fattened copy in
  // the field colour, so he still reads where he crosses the doorway.
  const runner = (x, y, s, col, bg = '#0e9a48') => {
    const at = ([u, v]) => [x + u * s, y + v * s];
    const limbs = [
      [0.17, [[0.555, 0.29], [0.425, 0.56]]],
      [0.085, [[0.54, 0.31], [0.69, 0.43], [0.85, 0.37]]],
      [0.085, [[0.52, 0.31], [0.36, 0.33], [0.25, 0.47]]],
      [0.11, [[0.43, 0.55], [0.63, 0.68], [0.61, 0.9], [0.71, 0.93]]],
      [0.11, [[0.43, 0.55], [0.3, 0.76], [0.09, 0.8]]],
    ];
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const ink of [bg, col]) {
      const grow = ink === bg ? 0.06 * s : 0;
      disc(...at([0.63, 0.13]), 0.1 * s + grow / 2, ink);
      for (const [wd, pts] of limbs) { c.lineWidth = wd * s + grow; path(pts.map(at), ink, false); }
    }
    c.lineCap = 'butt'; c.lineJoin = 'miter';
  };
  const info = (x, y, s, col, bg) => {
    disc(x + s / 2, y + s / 2, 0.46 * s, col);
    disc(x + s / 2, y + 0.27 * s, 0.07 * s, bg);
    rect(x + 0.44 * s, y + 0.4 * s, 0.12 * s, 0.36 * s, bg);
  };
  // Departures, tram, boarding and arrivals: portrait 9:16 screens.
  const navyScreen = '#0b1d31', bar = '#163a5c', amber = '#ffc046', mint = '#55e6d2', grey = '#9fb1c2';
  // Each board is stamped with the time of the service bulletin.
  const screen = (id, x, title, rows, foot, dest = 62) => cell(id, x, 0, 256, 448, (w) => {
    rect(0, 0, w, 448, navyScreen);
    rect(0, 0, w, 54, bar);
    text(title, 12, 34, 23, '#ffffff', 'left', 'bold', 170);
    text('Updated', w - 11, 15, 10, grey, 'right');
    text(bulletin, w - 10, 39, 20, amber, 'right');
    rect(0, 54, w, 2, mint);
    text('TIME', 12, 74, 10, grey); text(id==='arrive' ? 'FROM' : 'DESTINATION', dest, 74, 10, grey); text(id==='tram' ? 'STOP' : 'PIER', w - 12, 74, 10, grey, 'right');
    rows.forEach(([time, place, note, gate, status], i) => {
      const y = 84 + i * 50;
      if (i % 2 === 0) rect(0, y, w, 50, '#0f2740');
      text(time, 12, y + 22, 17, amber);
      text(place, dest, y + 22, 16, '#f2f6f8', 'left', 'bold', 202 - dest);
      text(note, dest, y + 40, 11, grey, 'left', 'normal', 182 - dest);
      text(gate, w - 12, y + 22, 17, mint, 'right');
      const col = status === 'Boarding' ? '#4cd964' : /^(Delayed|Cancelled)/.test(status) ? '#ff6b5e' : /closed/.test(status) ? '#ffc046' : '#d5e2ea';
      text(status, w - 12, y + 40, 11, col, 'right', 'bold');
    });
    rect(0, 448 - 40, w, 40, '#081523');
    text(foot, 12, 448 - 15, 12, '#d5e2ea', 'left', 'normal', w - 24);
  });
  screen('depart', 0, 'Departures', sailings.slice(1), 'Check-in closes 20 min before sailing');
  screen('tram', 256, 'Tram  03', nightLine, 'Tram stop through the south doors');
  screen('arrive', 768, 'Arrivals', arrivals, 'Baggage reclaim in the east hall');
  cell('board', 512, 0, 256, 448, (w) => {
    rect(0, 0, w, 448, navyScreen);
    rect(0, 0, w, 54, bar);
    text('Gate', 12, 36, 24, '#ffffff'); text('As of '+bulletin, w - 10, 36, 20, amber, 'right');
    text(pierService[3], 18, 170, 120, mint);
    ship(150, 86, 90, '#ffffff');
    rect(18, 192, w - 36, 2, '#2d5679');
    // The gate is shut: its next sailing is late.
    text(pierService[1], 18, 232, 28, '#ffffff', 'left', 'bold', w - 36);
    text(pierService[2] + '  ·  dep ' + pierService[0], 18, 258, 15, grey);
    rect(18, 282, w - 36, 46, '#7a2a24');
    text(pierService[4].toUpperCase(), w / 2, 314, 24, '#ffe9e4', 'center');
    text('High winds at Dune Pier', 18, 364, 15, '#f6f8ff');
    text('Please wait for the boarding call', 18, 391, 13, '#d5e2ea');
  });
  // Pier 06 gate banner over the sliding doors.
  cell('gate', 768, 832, 256, 48, (w) => {
    rect(0, 0, w, 48, navyScreen);
    text(pierService[3], 8, 38, 34, mint);
    text(pierService[1], 60, 21, 15, '#ffffff', 'left', 'bold', 112);
    text('Shuttle · ' + pierService[0], 60, 39, 11, grey, 'left', 'normal', 112);
    rect(178, 10, 70, 28, '#4a3a3a');
    text('CLOSED', 213, 29, 12, '#ffd2c8', 'center', 'bold', 64);
  });
  // ISO style safe-condition and fire signs.
  cell('fire', 512, 736, 96, 96, (w) => {
    rect(0, 0, w, w, '#c8202a');
    path([[38, 30], [58, 30], [62, 40], [62, 84], [34, 84], [34, 40]], '#ffffff');
    rect(42, 20, 12, 10, '#ffffff'); path([[54, 22], [74, 16], [76, 22], [56, 28]], '#ffffff');
    c.lineWidth = 4; path([[40, 26], [24, 36], [22, 60]], '#ffffff', false);
  });
  for (let k = 0; k < 4; k++) cell('win' + (k + 1), 608 + k * 64, 736, 64, 64, (w) => {
    rect(0, 0, w, w, '#163a5c'); disc(32, 32, 27, '#ffffff'); text(String(k + 1), 32, 46, 38, '#163a5c', 'center');
  });
  cell('loop', 864, 736, 64, 64, (w) => {
    rect(0, 0, w, w, '#1a5aa8');
    c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.beginPath(); c.arc(30, 30, 16, Math.PI * 0.8, Math.PI * 2.2); c.stroke();
    path([[18, 50], [46, 14]], '#ffffff', false); text('T', 50, 58, 14, '#ffffff');
  });
  cell('charge', 928, 736, 96, 96, (w) => {
    rect(0, 0, w, w, '#1d2227'); rect(6, 6, w - 12, w - 12, '#2c333a');
    path([[54, 12], [30, 52], [46, 52], [40, 84], [66, 40], [50, 40]], '#ffd23a');
  });
  cell('tickets', 0, 832, 512, 96, (w) => {
    rect(0, 0, w, 96, '#163a5c'); rect(0, 88, w, 8, '#ffb21f');
    info(18, 14, 64, '#ffffff', '#163a5c');
    text('Tickets', 100, 52, 40, '#ffffff'); text('Ferry · Tram · Information', 100, 80, 20, '#c9d8e6', 'left', 'normal');
  });
  cell('door', 512, 832, 256, 48, (w) => {
    rect(0, 0, w, 48, '#f3f5f6'); text('Automatic door', 12, 22, 17, '#1d2227'); text('Keep clear', 12, 41, 14, '#56606a', 'left', 'normal');
    rect(w - 44, 8, 32, 32, '#ffcf2a'); text('!', w - 28, 34, 26, '#1d2227', 'center');
  });
  cell('speak', 512, 880, 128, 48, (w) => {
    rect(0, 0, w, 48, '#e8edf0'); text('Speak here', 64, 30, 18, '#163a5c', 'center');
  });
  // Recycling stream labels: paper, plastic and mixed waste.
  for (const [i, id, col] of [[0, 'binPaper', '#2c8a4b'], [1, 'binPlastic', '#2a5fa8'], [2, 'binWaste', '#5b6166']]) cell(id, 768 + i * 48, 880, 48, 48, () => {
    rect(0, 0, 48, 48, col);
    if (i === 0) { rect(13, 9, 22, 30, '#ffffff'); for (const y of [16, 22, 28]) rect(17, y, 14, 2, col); }
    if (i === 1) { rect(19, 8, 10, 6, '#ffffff'); path([[16, 14], [32, 14], [34, 40], [14, 40]], '#ffffff'); }
    if (i === 2) { rect(12, 12, 24, 4, '#ffffff'); path([[14, 18], [34, 18], [31, 40], [17, 40]], '#ffffff'); }
  });
  // Exit sign over a door: the running man into an open doorway.
  cell('exitDoor', 912, 880, 112, 48, (w, h) => {
    rect(0, 0, w, h, '#0e9a48');
    rect(70, 4, 36, 40, '#ffffff'); rect(75, 9, 26, 35, '#0e9a48');
    runner(34, 2, 44, '#ffffff');
    arrow(4, 10, 28, -halfPi, '#ffffff');
  });
  cell('cctv', 640, 880, 128, 48, (w) => {
    rect(0, 0, w, 48, '#ffd21f'); rect(8, 14, 34, 20, '#111315'); rect(42, 20, 10, 8, '#111315');
    text('CCTV in operation', 58, 30, 11, '#111315', 'left', 'bold', 66);
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const glossy = new THREE.MeshStandardMaterial({ name: 'hallScreens', map, emissiveMap: map, emissive: 0xffffff,
    emissiveIntensity: 1.05, roughness: 0.38, metalness: 0 });
  const printed = new THREE.MeshStandardMaterial({ name: 'hallLabels', map, emissiveMap: map, emissive: 0xffffff,
    emissiveIntensity: 0.32, roughness: 0.5, metalness: 0 });
  for (const m of [glossy, printed]) m.userData.noUnify = true;
  // Only labels within the pane's footprint and 30 mm of its plane
  // attach when GlassBreak scans this batch.
  glossy.userData.sampleEmission = printed.userData.sampleEmission = true;
  printed.userData.glassAttach = true;
  const lists = { glossy: [], printed: [] };
  // Place a cell on a quad facing +z, then orient and move it.
  const quad = (id, w, h, matrix, { lit = true, mirror = false } = {}) => {
    const [u, v, cw, ch] = cells[id];
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const t = mirror ? 1 - uv.getX(i) : uv.getX(i);
      uv.setXY(i, (u + 1 + t * (cw - 2)) / 1024, 1 - (v + 1 + (1 - uv.getY(i)) * (ch - 2)) / 1024);
    }
    lists[lit ? 'glossy' : 'printed'].push(g.applyMatrix4(matrix));
  };
  quad.finish = level => {
    for (const [key, m] of [['glossy', glossy], ['printed', printed]]) {
      if (!lists[key].length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(lists[key]), m);
      mesh.name = 'tideway-hall-' + key;
      mesh.matrixAutoUpdate = false;
      level.group.add(mesh);
    }
  };
  return quad;
}

// Building-service signs: the west lobby's lift, stair and toilet signs,
// the help desk's queue markings and number display, the charging lockers
// and the fire action notices. ISO 7001 style pictograms, drawn simply.
function serviceAtlas() {
  const canvas = document.createElement('canvas');
  // Staff door plates, desk equipment and leaflets occupy the last strips.
  canvas.width = 1024; canvas.height = 1024;
  const c = canvas.getContext('2d', {willReadFrequently:true}), cells = {};
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (s, x, y, size, col, align = 'left', weight = 'bold', max) => {
    c.font = weight + ' ' + size + 'px sans-serif'; c.textAlign = align; c.fillStyle = col;
    c.fillText(s, x, y, max); c.textAlign = 'left';
  };
  const poly = (pts, col) => { c.beginPath(); c.moveTo(...pts[0]); for (const p of pts.slice(1)) c.lineTo(...p); c.closePath(); c.fillStyle = col; c.fill(); };
  const disc = (x, y, r, col) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = col; c.fill(); };
  const cell = (id, x, y, w, h, draw) => {
    cells[id] = [x, y, w, h];
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); draw(w, h); c.restore();
  };
  // Figures on an s x s square at (x, y).
  const man = (x, y, s, col) => {
    disc(x + 0.5 * s, y + 0.14 * s, 0.1 * s, col);
    rect(x + 0.34 * s, y + 0.27 * s, 0.32 * s, 0.36 * s, col);
    rect(x + 0.36 * s, y + 0.6 * s, 0.12 * s, 0.36 * s, col); rect(x + 0.52 * s, y + 0.6 * s, 0.12 * s, 0.36 * s, col);
  };
  const woman = (x, y, s, col) => {
    disc(x + 0.5 * s, y + 0.14 * s, 0.1 * s, col);
    poly([[x + 0.5 * s, y + 0.26 * s], [x + 0.74 * s, y + 0.7 * s], [x + 0.26 * s, y + 0.7 * s]], col);
    rect(x + 0.38 * s, y + 0.68 * s, 0.1 * s, 0.28 * s, col); rect(x + 0.52 * s, y + 0.68 * s, 0.1 * s, 0.28 * s, col);
  };
  const wheelchair = (x, y, s, col, bg) => {
    disc(x + 0.42 * s, y + 0.66 * s, 0.27 * s, col); disc(x + 0.42 * s, y + 0.66 * s, 0.2 * s, bg);
    disc(x + 0.36 * s, y + 0.13 * s, 0.09 * s, col);
    poly([[x + 0.3 * s, y + 0.26 * s], [x + 0.42 * s, y + 0.26 * s], [x + 0.44 * s, y + 0.52 * s], [x + 0.72 * s, y + 0.52 * s],
      [x + 0.86 * s, y + 0.86 * s], [x + 0.76 * s, y + 0.9 * s], [x + 0.65 * s, y + 0.62 * s], [x + 0.32 * s, y + 0.62 * s]], col);
  };
  const lift = (x, y, s, col, bg) => {
    rect(x + 0.08 * s, y + 0.06 * s, 0.6 * s, 0.88 * s, col); rect(x + 0.14 * s, y + 0.12 * s, 0.48 * s, 0.76 * s, bg);
    man(x + 0.12 * s, y + 0.3 * s, 0.3 * s, col); woman(x + 0.34 * s, y + 0.3 * s, 0.3 * s, col);
    poly([[x + 0.84 * s, y + 0.14 * s], [x + 0.96 * s, y + 0.36 * s], [x + 0.72 * s, y + 0.36 * s]], col);
    poly([[x + 0.72 * s, y + 0.62 * s], [x + 0.96 * s, y + 0.62 * s], [x + 0.84 * s, y + 0.84 * s]], col);
  };
  const stairs = (x, y, s, col) => {
    const pts = [[x + 0.06 * s, y + 0.94 * s]];
    for (let i = 0; i < 4; i++) pts.push([x + (0.06 + i * 0.22) * s, y + (0.78 - i * 0.18) * s], [x + (0.28 + i * 0.22) * s, y + (0.78 - i * 0.18) * s]);
    pts.push([x + 0.94 * s, y + 0.94 * s]);
    poly(pts, col);
    disc(x + 0.5 * s, y + 0.1 * s, 0.07 * s, col);
    c.lineCap = 'round'; c.lineWidth = 0.07 * s; c.strokeStyle = col; c.beginPath();
    c.moveTo(x + 0.48 * s, y + 0.2 * s); c.lineTo(x + 0.42 * s, y + 0.4 * s); c.lineTo(x + 0.54 * s, y + 0.48 * s);
    c.moveTo(x + 0.42 * s, y + 0.4 * s); c.lineTo(x + 0.3 * s, y + 0.5 * s); c.stroke(); c.lineCap = 'butt';
  };
  // The three lobby services share a plain plate above each opening.
  const panel = (id, y, x0, w, title, sub, icons) => cell(id, x0, y, w, 128, (cw) => {
    rect(0, 0, cw, 128, '#111315');
    icons.forEach((draw, i) => { rect(16 + i * 100, 18, 88, 88, '#ffffff'); draw(22 + i * 100, 22, 76, '#111315', '#ffffff'); });
    const x = 30 + icons.length * 100;
    text(title, x, 66, 44, '#ffffff'); text(sub, x, 100, 22, '#b7bfc6', 'left', 'normal', cw - x - 10);
  });
  panel('lifts', 0, 0, 512, 'Lifts', 'Level 1 · Car park · Offices', [lift]);
  panel('stairs', 0, 512, 512, 'Stairs', 'Level 1 · Escape route', [stairs]);
  panel('toilets', 128, 0, 768, 'Toilets', 'Baby change · Accessible WC', [man, woman, wheelchair]);
  // The fire door disc is read at arm's length.
  cell('fireShut', 768, 192, 128, 64, () => {
    rect(0, 0, 128, 64, '#ffffff'); disc(32, 32, 28, '#1a5aa8');
    text('FIRE', 32, 28, 13, '#ffffff', 'center'); text('DOOR', 32, 42, 13, '#ffffff', 'center');
    text('Keep shut', 64, 30, 14, '#1a5aa8', 'left', 'bold', 60); text('Keep clear', 64, 48, 12, '#1a5aa8', 'left', 'normal', 60);
  });
  // Lift position indicator: amber segments on black glass.
  cell('liftDigit', 896, 192, 128, 64, () => {
    rect(0, 0, 128, 64, '#050607'); text('0', 46, 52, 50, '#ffad2a', 'center');
    poly([[94, 14], [110, 32], [78, 32]], '#ffad2a'); poly([[78, 38], [110, 38], [94, 56]], '#3a2a10');
  });
  cell('lockers', 0, 320, 512, 64, () => {
    rect(0, 0, 512, 64, '#1d2227'); rect(10, 10, 44, 44, '#ffd23a');
    poly([[36, 14], [22, 34], [32, 34], [28, 50], [44, 28], [34, 28]], '#1d2227');
    text('Phone charging lockers', 68, 32, 22, '#ffffff'); text('Free · 30 minutes · set your own code', 68, 54, 15, '#b7bfc6', 'left', 'normal');
  });
  cell('serving', 512, 320, 256, 64, () => {
    rect(0, 0, 256, 64, '#050607'); text('Pier 06  ·  Dune Pier', 12, 24, 16, '#acb6b8');
    text('Check-in closed', 12, 52, 22, '#ffbf60');
  });
  // Fire action notice on the stair approach.
  cell('fireAction', 768, 320, 128, 192, () => {
    rect(0, 0, 128, 192, '#f6f6f2'); rect(0, 0, 128, 34, '#c8202a'); text('FIRE ACTION', 64, 23, 15, '#ffffff', 'center');
    ['Raise the alarm', 'Leave by the nearest', 'safe exit', 'Do not use the lifts', 'Follow staff directions'].forEach((line, i) =>
      text(line, 64, 59 + i * 26, 11, '#303434', 'center', 'bold', 112));
  });
  cell('notice', 896, 320, 128, 192, () => {
    rect(0, 0, 128, 192, '#f6f6f2'); rect(0, 0, 128, 34, '#1d6b3d'); text('SAFETY', 64, 23, 15, '#ffffff', 'center');
    disc(64, 74, 26, '#1d6b3d'); rect(60, 58, 8, 24, '#ffffff'); rect(60, 86, 8, 8, '#ffffff');
    for (let i = 0; i < 5; i++) rect(12, 112 + i * 14, 104 - (i % 2) * 22, 4, '#5b6166');
  });
  // Help point: a green head, the information and emergency call buttons
  // and the speaker grille.
  cell('helpPoint', 0, 384, 96, 128, () => {
    rect(0, 0, 96, 128, '#c9ced1'); rect(0, 0, 96, 24, '#1d6b3d'); text('Help point', 48, 17, 13, '#ffffff', 'center');
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6; i++) disc(28 + i * 8, 34 + j * 7, 2, '#3a3f44');
    disc(30, 84, 13, '#1a5aa8'); text('i', 30, 90, 17, '#ffffff', 'center');
    disc(66, 84, 13, '#c8202a'); text('SOS', 66, 88, 10, '#ffffff', 'center');
    text('Information', 30, 112, 9, '#1d2227', 'center', 'normal'); text('Emergency', 66, 112, 9, '#1d2227', 'center', 'normal');
  });
  // Safety notices: no smoking, and keep your luggage with you.
  cell('noSmoke', 96, 384, 96, 128, () => {
    rect(0, 0, 96, 128, '#ffffff');
    rect(22, 44, 52, 9, '#3a3f44'); rect(66, 44, 8, 9, '#e07a2a');
    c.lineWidth = 8; c.strokeStyle = '#c8202a'; c.beginPath(); c.arc(48, 48, 34, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(24, 24); c.lineTo(72, 72); c.stroke();
    text('No smoking', 48, 104, 13, '#111315', 'center'); text('or vaping', 48, 119, 11, '#5b6166', 'center', 'normal');
  });
  cell('luggage', 192, 384, 160, 128, () => {
    rect(0, 0, 160, 128, '#ffffff'); rect(0, 0, 160, 30, '#f2c21b'); text('SECURITY', 80, 21, 15, '#111315', 'center');
    rect(14, 52, 34, 44, '#111315'); rect(24, 44, 14, 10, '#111315'); rect(18, 56, 26, 36, '#ffffff'); rect(22, 60, 18, 28, '#111315');
    text('Keep your', 58, 56, 14, '#111315'); text('luggage with', 58, 72, 14, '#111315'); text('you', 58, 88, 14, '#111315');
    text('Unattended items may be removed', 80, 116, 10, '#5b6166', 'center', 'normal', 150);
  });
  // Closure directions belong on the glass at eye level.
  const a4 = (id, x, col, rows) => cell(id, x, 384, 96, 128, () => {
    rect(0, 0, 96, 128, '#f7f6f1');
    text('CLOSED', 48, 29, 17, col, 'center', 'bold', 88);
    rect(9, 37, 78, 1, col);
    rows.forEach((s, i) => text(s, 48, 55 + i*15, 10, '#29313a', 'center', i ? 'normal' : 'bold', 84));
  });
  a4('a4cafe', 448, '#a8292e', ['Moon Café', cafeHours, 'We open daily', 'before the', 'first sailing']);
  a4('a4ticket', 544, '#1d4f7a', [salesHours, 'For tickets use', 'the machines', 'in the hall', 'or a help point']);
  cell('newsHours', 192, 848, 192, 48, () => {
    rect(0, 0, 192, 48, '#8f262b');
    text('CLOSED', 96, 23, 22, '#fff8ea', 'center');
    text('Daily   ' + salesHours, 96, 41, 14, '#fff8ea', 'center');
  });
  cell('staff', 0, 768, 256, 64, () => {
    rect(0, 0, 256, 64, '#173348');
    text('Staff only', 128, 46, 39, '#f2f6f8', 'center', 'bold', 222);
  });
  // Keep trim and the little pieces of tape in the same printed batch
  // as the grilles and notices so they leave with the same pane.
  cell('tape', 0, 832, 96, 48, () => {
    rect(0, 0, 96, 48, '#ddd4b2');
    for (let i = 0; i < 6; i++) rect(i*15, (i*11)%46, 16, 1, '#b5a98e');
  });
  cell('bezel', 96, 832, 96, 48, () => {
    rect(0, 0, 96, 48, '#8d9297');
    rect(0, 7, 96, 4, '#d6d7d7');
    rect(0, 27, 96, 6, '#393e43');
  });
  cell('terminal', 256, 768, 128, 80, () => {
    rect(0, 0, 128, 80, '#13252c');
    text('OFFLINE', 64, 48, 22, '#92a39b', 'center');
  });
  cell('serviceTag', 384, 768, 160, 64, () => {
    rect(0, 0, 160, 64, '#adb1ae');
    text('PORT SERVICES', 9, 24, 18, '#1f272c', 'left', 'bold', 140);
    for (let i = 0; i < 46; i++) rect(10 + i*3, 32, 1 + (i*31 % 17)%2, 21, '#323739');
  });
  cell('access', 896, 768, 128, 128, () => {
    rect(0, 0, 128, 128, '#1a5aa8');
    wheelchair(4, 4, 120, '#ffffff', '#1a5aa8');
  });
  cell('duty', 672, 768, 224, 128, () => {
    rect(0, 0, 224, 128, '#15212c');
    rect(0, 0, 224, 22, '#255069');
    text('Passenger assistance', 8, 15, 12, '#ddf0ed');
    text(bulletin, 215, 15, 10, '#ddf0ed', 'right');
    text('Pier ' + pierService[3] + '   /   ' + pierService[1], 8, 42, 14, '#ffffff');
    text(pierService[4] + '  ·  High winds', 8, 59, 11, '#ffbf56');
    text('Keep passengers in main hall', 8, 76, 10, '#ddf0ed', 'left', 'normal');
    rect(8, 86, 208, 1, '#426073');
    text('Call port operations on 213', 8, 103, 11, '#9fcadc');
    text('Await clearance to open gate', 8, 118, 10, '#ddf0ed', 'left', 'normal');
  });
  cell('speaker', 544, 768, 128, 128, () => {
    rect(0, 0, 128, 128, '#949693');
    for (let row = -9; row <= 9; row++) for (let col = -9; col <= 9; col++) {
      const u = col * 6 + (row & 1)*3, v = row * 5.2;
      if (u*u + v*v < 49*49) disc(64+u, 64+v, 1.9, '#1b1e20');
    }
  });
  // The customer display on each Pier 06 check-in desk, closed for the night.
  cell('deskShut', 640, 384, 128, 80, (w, h) => {
    rect(0, 0, w, h, '#0b1a2a');
    text('PIER 06  ·  DUNE PIER', 8, 17, 11, '#ffbf56', 'left', 'bold', 112);
    text('Check-in', 8, 42, 19, '#f1f3ee', 'left', 'bold', 112);
    rect(8, 52, 74, 20, '#c8202a');
    text('CLOSED', 45, 67, 14, '#ffffff', 'center', 'bold', 70);
  });
  cell('pinboard', 352, 384, 96, 128, () => {
    rect(0, 0, 96, 128, '#a5774b');
    for (let i = 0; i < 160; i++) rect((i * 37) % 96, (i * 53) % 128, 2, 2, i % 2 ? '#8e6440' : '#b98a5c');
    const note = (x, y, col, rows) => {
      const h = 12 + rows.length * 9;
      rect(x+1, y+1, 74, h, 'rgba(0,0,0,0.25)'); rect(x, y, 74, h, col);
      rows.forEach((s, i) => text(s, x+4, y+13+i*9, 7, '#20292c', 'left', i ? 'normal' : 'bold', 66));
      disc(x+37, y+3, 2, '#b7202a');
    };
    note(7, 5, '#f6f6f2', ['TICKET OFFICE', 'Early   05:45–13:15', 'Late    13:00–20:30']);
    note(13, 47, '#fff3a6', ['WIND WARNING', 'Call ops on 213', 'before boarding']);
    note(8, 90, '#dff1f6', ['DUTY MANAGER', 'After hours   104']);
  });
  // Ticket machine: the touch screen's ticket menu, the PIN pad's key
  // legends and the card reader's face (TidewayArtwork).
  cell('tvmUI', 0, 512, 352, 256, (w, h) => drawTicketScreen(c, 0, 0, w, h));
  cell('tvmPad', 352, 512, 240, 200, (w, h) => drawKeypad(c, 0, 0, w, h));
  // Each key top on its own, for the 3D keys (drawKeypad's 4 x 4 grid).
  for (let i = 0; i < 16; i++) cells['tvmKey' + i] = [356 + (i % 4) * 60, 516 + Math.floor(i / 4) * 50, 52, 42];
  cell('tvmReader', 592, 512, 100, 130, (w, h) => drawReader(c, 0, 0, w, h));
  // The fascia identifies the bank. The terminal shows payment methods.
  cell('lockerUI', 692, 576, 192, 144, () => {
    rect(0, 0, 192, 144, '#0f2a44'); rect(0, 0, 192, 24, '#173a5c');
    text('Left luggage', 8, 17, 13, '#ffffff'); text('Card or phone', 184, 17, 11, '#d6e0ea', 'right', 'normal', 81);
    [['Store a bag', '#3adf8a'], ['Collect a bag', '#ffd23a']].forEach(([t, col], i) => {
      rect(10, 34 + i * 38, 172, 30, '#ffffff'); rect(10, 34 + i * 38, 8, 30, col); text(t, 26, 54 + i * 38, 14, '#0f2a44');
    });
    text('S £5 · M £7 · L £9 per 24 h', 96, 126, 11, '#c9d6e0', 'center', 'normal');
    text(luggage.summary, 96, 139, 10, '#7fd0a8', 'center', 'normal');
  });
  // The photo booth (photoBooth): a printed header and the sample portraits.
  cell('photoHead', 640, 464, 128, 48, () => {
    rect(0, 0, 128, 48, '#1b2733'); text('Photos', 64, 24, 22, '#fff1cc', 'center');
    text('Passport · ID', 64, 40, 11, '#e6e6dc', 'center', 'normal');
  });
  cell('photoSide', 692, 720, 192, 48, () => {
    rect(0, 0, 192, 48, '#111315');
    [['#dfe6ee', '#5b3a2a'], ['#f3f1ec', '#22201f'], ['#c9dbe9', '#8a5a3c'], ['#f2d7df', '#3b2a24']].forEach(([bg, hair], i) => {
      const x = 6 + i * 46;
      rect(x, 4, 40, 40, bg); rect(x + 9, 30, 22, 14, '#2c3440');
      disc(x + 20, 22, 9, '#d7a98a'); rect(x + 11, 12, 18, 6, hair);
    });
  });
  // The west lobby's service wall (westGateWall): the ILCOR defibrillator
  // sign and the free drinking-water refill sign.
  cell('aed', 884, 576, 140, 96, () => {
    rect(0, 0, 140, 96, '#00a651');
    disc(26, 30, 14, '#ffffff'); disc(48, 30, 14, '#ffffff'); poly([[13, 36], [61, 36], [37, 66]], '#ffffff');
    poly([[40, 20], [30, 40], [38, 40], [32, 58], [46, 34], [38, 34], [44, 20]], '#00a651');
    rect(66, 14, 8, 24, '#ffffff'); rect(58, 22, 24, 8, '#ffffff');
    text('AED', 88, 44, 26, '#ffffff'); text('Defibrillator', 70, 82, 15, '#ffffff', 'center');
  });
  cell('refill', 884, 672, 140, 96, () => {
    rect(0, 0, 140, 96, '#1d6fb8');
    disc(34, 52, 18, '#ffffff'); poly([[34, 12], [17, 46], [51, 46]], '#ffffff');
    text('Refill', 62, 46, 24, '#ffffff'); text('Free drinking water', 70, 82, 13, '#d6e8f7', 'center', 'normal');
  });
  terminalPrint(cell, rect, text, disc, poly);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const lit = new THREE.MeshStandardMaterial({ name: 'hallServiceLit', map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1, roughness: 0.36 });
  const printed = new THREE.MeshStandardMaterial({ name: 'hallServiceSigns', map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.3, roughness: 0.5 });
  for (const m of [lit, printed]) m.userData.noUnify = true;
  lit.userData.sampleEmission = printed.userData.sampleEmission = true;
  printed.userData.glassAttach = true;
  const lists = { lit: [], printed: [] };
  const quad = (id, w, h, matrix, { glow = false } = {}) => {
    const [u, v, cw, ch] = cells[id];
    const g = id === 'keys' ? keycaps(w,h)
      : id === 'speaker' ? new THREE.CircleGeometry(w/2, 32)
      : id === 'bezel' ? new THREE.TorusGeometry(w/2, h, 6, 24) : new THREE.PlaneGeometry(w,h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + 1 + uv.getX(i) * (cw - 2)) / 1024, 1 - (v + 1 + (1 - uv.getY(i)) * (ch - 2)) / canvas.height);
    lists[glow ? 'lit' : 'printed'].push(g.applyMatrix4(matrix));
  };
  quad.finish = level => {
    for (const [key, m] of [['lit', lit], ['printed', printed]]) {
      if (!lists[key].length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(lists[key]), m);
      mesh.name = 'tideway-hall-service-' + key;
      mesh.matrixAutoUpdate = false;
      level.group.add(mesh);
    }
  };
  return quad;
}

// Basis with local X along a face, Y up and Z out of the face.
function faceMatrix(x, y, z, yaw) {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
}

// Portrait 55-inch display: 15 mm black glass bezel around the active
// area and a slim steel back box; cables run inside the pylon.
function display(d, quad, id, x, y, z, yaw) {
  const m = faceMatrix(x, y, z, yaw);
  const part = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
  part(new THREE.BoxGeometry(0.72, 1.255, 0.045).translate(0, 0, 0.0225), 0x2a2e33, 'laminate');
  part(new THREE.BoxGeometry(0.716, 1.251, 0.008).translate(0, 0, 0.049), 0x050607, 'glass');
  quad(id, 0.686, 1.221, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0535)));
}

// ------------------------------------------------------------------ pylons

// The bulkheads enclose services to the sockets, lockers and help point.
// Leave their upper panels clear for access.
function pylons(d, put, P) {
  for (const s of sides) {
    const [u, v] = islandAt(s), hx = 0.7, hz = 1.28;
    for (const [axis, c, room, from, to] of [['x', u + hx, 1, v - hz, v + hz], ['x', u - hx, -1, v - hz, v + hz],
      ['z', v + hz, 1, u - hx, u + hx], ['z', v - hz, -1, u - hx, u + hx]]) {
      const run = { axis, c, room, from, to, top: 4.199, holes: [] };
      lineWall(d, put, run);
      if (axis !== 'x') continue;
      // Two 1.28 m sheets per long side. Continue the joints through
      // the upper cladding, either side of the 18 mm collar.
      const w = wallFace(run);
      wallSeam(w, v, 2.435, run.top, 0.0026, 0.003);
      wallSeam(w, v, 4.233, 6.2, 0.0156, 0.003);
      if (room !== -1) continue;
      if (s > 0) {
        // Locked inspection panel above the recessed passenger intercom.
        const z = v + 0.42;
        w.box(d, z, 2.86, 0.006, 0.468, 0.468, 0.008, anodised, 'powder');
        w.box(d, z, 2.86, 0.012, 0.456, 0.456, 0.004, paintGrey, 'powder');
        for (const k of sides) d.bolt(c - 0.014, 2.86 + k * 0.188, z + 0.188, 0.009, stainless, -1, 0, 0);
      } else {
        // Vent the shared power supply over the charging table. Each blade
        // tips down over the opening and returns into its end cheeks.
        const z = v - 0.64;
        w.box(d, z, 2.8, 0.005, 0.616, 0.165, 0.006, anodised, 'powder');
        for (const k of sides) w.box(d, z + k * 0.304, 2.8, 0.017, 0.008, 0.165, 0.018, paintGrey, 'powder');
        for (let j = -3; j <= 3; j++) d.add(new THREE.BoxGeometry(0.021, 0.003, 0.6)
          .rotateZ(0.62).translate(c - 0.016, 2.8 + j * 0.021, z), paintGrey, 'powder');
      }
    }
    // The charging pylon (west) is clad in the lobby's oak slats on its
    // long faces; the help desk pylon keeps the grey laminate.
    if (s < 0) for (const side of sides) {
      P.add(P.slats, new THREE.PlaneGeometry(2 * hz, 2.3).rotateY(side * halfPi).translate(u + side * (hx + 0.022), 1.25, v));
      // Anodised capping over the slat ends, between the corner guards.
      d.box(u + side * (hx + 0.018), 2.405, v, 0.036, 0.04, 2 * hz, 0x3a3e42, 'stainless');
    }
    // The help desk pylon (east) is clad in brushed stainless to the
    // collar instead, one sheet to a long face (a hairline joint between
    // two sheets broke up into dashes at reading distance).
    if (s > 0) for (const side of sides) {
      // A 3 mm shadow joint at both horizontal rails. Fit the sheet
      // between the corner guards and keep the returns off the rails.
      P.add(P.steel, new THREE.BoxGeometry(0.004, 2.294, 2 * hz - 0.016).translate(u + side * (hx + 0.017), 1.25, v));
    }
    for (const a of sides) for (const b of sides) {
      d.box(u + a * (hx + 0.012), 1.25, v + b * (hz + 0.012), 0.036, 2.5, 0.036, stainless, 'glass');
    }
    // Above the stainless collar a grey bulkhead closes the head up to the
    // truss, in place of the navy enamel, a step darker than the walls.
    d.box(u, 5.219, v, 2 * hx + 0.03, 1.972, 2 * hz + 0.03, 0x8e9294, 'powder');
  }
}

// ------------------------------------------------------------------ shopfronts

// The canted shop units: aluminium storefront glazing over a closed roller
// grille, a pair of glass doors with push bars, and paint above the fascia.
// Same placement maths as the builder's shopfront(). The Pier 06 unit is
// the open departure gate instead (pierGate); unit E is the self-service
// left-luggage locker wall (luggageLockers).
const shopUnits = [[11.88, -9.8, 6.65, 8.52], [-11.88, 9.8, -6.65, -8.52, 'luggage'], [19.81, 9.8, -3.64, -10.26],
  [11.52, 9.8, -7.2, -5.18, 'news'], [-11.52, -9.8, 7.2, 5.18, 'gate']];

// Local X runs along the unit's face, Z out of the visible face.
function shopMatrix([x, z, dx, dz]) {
  const rot = Math.atan2(dz, dx), side = Math.sign(dx * dz);
  const m = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(Math.cos(rot), 0, -Math.sin(rot)), new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(Math.sin(rot) * side, 0, Math.cos(rot) * side)).setPosition(x + dx / 2, 0, z + dz / 2);
  if (m.determinant() < 0) m.multiply(new THREE.Matrix4().makeScale(-1, 1, 1));
  return m;
}

function shopfronts(d, level, P, svc) {
  const glass = hallGlass(level);
  for (const unit of shopUnits) {
    const [, , dx, dz, use] = unit;
    const width = Math.hypot(dx, dz), m = shopMatrix(unit);
    const part = (w, h, depth, px, py, pz, color, kind) =>
      d.add(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz).applyMatrix4(m), color, kind);
    const run = width - 0.7, bays = Math.max(2, Math.round(run / 1.45)), step = run / bays;
    if (use === 'gate' || use === 'news') continue;
    if (use === 'luggage') {
      luggageLockers(d, P, svc, m, run);
      part(width - 0.06, 0.4, 0.004, 0, 4.13, 0.008, paintGrey, 'laminate');
      continue;
    }
    // Closed roller grille: 77 mm S-profile laths with punched slots in
    // 75 x 35 mm guide channels, a bottom bar with two locks, and the dim
    // shop behind it.
    P.add(P.grille, uvPlane(run, 2.62, 0.077, 0.077).translate(0, 1.55, 0.018).applyMatrix4(m));
    d.add(new THREE.PlaneGeometry(run, 2.62).translate(0, 1.55, 0.008).applyMatrix4(m), glow(0x0d0b09, 1), 'light');
    for (const y of [0.95, 1.6, 2.25]) d.add(new THREE.PlaneGeometry(run * 0.8, 0.035).translate(0, y, 0.012).applyMatrix4(m), glow(0x6a5038, 0.45), 'light');
    for (const k of sides) part(0.075, 2.76, 0.035, k * (run / 2 + 0.02), 1.5, 0.018, alu, 'stainless');
    part(run, 0.1, 0.035, 0, 0.2, 0.02, 0x8c9296, 'stainless');
    for (const k of sides) part(0.03, 0.05, 0.012, k * run * 0.3, 0.2, 0.042, 0x2a2d30, 'powder');
    // Storefront: sill, head, mullions and the shop's fascia return.
    part(run + 0.1, 0.07, 0.09, 0, 0.12, 0.06, alu, 'glass');
    part(run + 0.1, 0.09, 0.09, 0, 2.93, 0.06, alu, 'glass');
    for (let i = 0; i <= bays; i++) part(0.05, 2.73, 0.09, -run / 2 + i * step, 1.52, 0.06, alu, 'glass');
    // Door pair in the middle bay with push bars and a floor lock.
    const door = bays % 2 ? 0 : step / 2;
    for (const k of sides) {
      part(0.012, 1.2, 0.022, door + k * 0.1, 1.15, 0.13, stainless, 'glass');
      for (const y of [0.55, 1.75]) part(0.012, 0.012, 0.04, door + k * 0.1, y, 0.115, stainless, 'glass');
    }
    part(0.006, 2.7, 0.1, door, 1.5, 0.06, rubber, 'laminate');
    // Fascia paint above the navy sign band.
    part(width - 0.06, 0.4, 0.004, 0, 4.13, 0.008, paintGrey, 'laminate');
    const g = new THREE.PlaneGeometry(run, 2.74).translate(0, 1.53, 0.065).applyMatrix4(m);
    level.mesh(glass, g, { cast: false });
    // Frosted logos and dashes at both manifestation heights (TidewayArtwork).
    const mullions = Array.from({ length: bays + 1 }, (_, i) => [-run / 2 + i * step - 0.06, -run / 2 + i * step + 0.06]);
    marksFor(level).pane(m, 0, run, { z: 0.065, skip: [...mullions, [door - 0.06, door + 0.06]] });
  }
}

// Unit E is the left luggage: a wall of self-service lockers in three
// sizes, open all night, either side of a pay station. Powder-coated doors
// each with a lock module, a status LED (red where a bag is in) and a
// number plate. The Left luggage sign sits above this bank. A linear
// light along the plain bulkhead washes the doors below it.
function luggageLockers(d, P, svc, m, run) {
  const part = (w, h, depth, px, py, pz, color, kind) =>
    d.add(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz).applyMatrix4(m), color, kind);
  const at = (x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const y0 = 0.14, y1 = 2.3, kiosk = 0.84, bank = (run - kiosk) / 2 - 0.03;
  sides.forEach((k, b) => {
    const columns = luggage.banks[b], cw = bank / columns.length;
    const bx = k * (kiosk / 2 + 0.03 + bank / 2);
    part(bank + 0.04, y1 - y0 + 0.04, 0.04, bx, (y0 + y1) / 2, 0.02, 0x16191c, 'powder');
    part(bank + 0.04, y0 - 0.02, 0.05, bx, (y0 - 0.02) / 2, 0.025, 0x2a2d30, 'powder');
    for (const [c, doors] of columns.entries()) {
      const x = bx - bank / 2 + (c + 0.5) * cw, rh = (y1 - y0) / doors.length;
      for (const [i, door] of doors.entries()) {
        const y = y1 - (i + 0.5) * rh, h = rh - 0.012;
        const tone = new THREE.Color(0x8f999f).multiplyScalar(0.95 + 0.07 * (door.finish % 5) / 4);
        part(cw - 0.012, h, 0.018, x, y, 0.049, tone, 'powder');
        const lx = x + cw / 2 - 0.055, ly = y + h / 2 - Math.min(0.1, h * 0.32);
        part(0.046, 0.07, 0.006, lx, ly, 0.061, 0x1a1c1e, 'powder');
        part(0.009, 0.009, 0.002, lx, ly + 0.02, 0.065, glow(door.available ? 0x3adf6a : 0xff3a2a, 1.5), 'light');
        part(0.026, 0.014, 0.003, lx, ly - 0.012, 0.0645, 0x6a7074, 'stainless');
        const px=x-cw/2+0.078, py=y+h/2-0.043;
        part(0.106, 0.041, 0.002, px, py, 0.059, 0x3d4248, 'powder');
        Array.from(door.size+door.number).forEach((ch,j) =>
          svc('locker'+ch,0.032,0.035,at(px+(j-1)*0.032,py,0.0605)));
        // A finger pull below the status module gives the released door a grip.
        part(0.044, 0.079, 0.002, lx, ly-0.095, 0.059, 0x131820, 'laminate');
        part(0.012, 0.079, 0.013, lx+0.016, ly-0.095, 0.0665, 0x71787c, 'stainless');
        if (rh > 0.5) for (let v = 0; v < 4; v++) part(cw * 0.5, 0.006, 0.002, x, y - h / 2 + 0.05 + v * 0.018, 0.059, 0x2a2d30, 'powder');
      }
    }
  });
  // Bulkhead and light lip over the whole run.
  part(run, 0.37, 0.06, 0, y1 + 0.235, 0.03, 0x1b2733, 'laminate');
  part(run, 0.03, 0.12, 0, y1 + 0.035, 0.06, alu, 'glass');
  part(run - 0.04, 0.004, 0.08, 0, y1 + 0.018, 0.07, glow(0xfff1dc, 1.4), 'light');
  // Pay station: brushed panel, screen in a black bezel, card reader with
  // its LED, receipt slot and a help-call button.
  P.add(P.steel, new THREE.BoxGeometry(kiosk - 0.02, y1 - y0, 0.06).translate(0, (y0 + y1) / 2, 0.03).applyMatrix4(m));
  part(kiosk - 0.02, y0, 0.05, 0, y0 / 2, 0.025, 0x2a2d30, 'powder');
  part(0.5, 0.39, 0.01, 0, 1.5, 0.065, 0x0c0d0e, 'laminate');
  svc('lockerUI', 0.46, 0.345, at(0, 1.5, 0.0705), { glow: true });
  part(0.14, 0.17, 0.012, 0.16, 1.1, 0.066, 0x1b1d1f, 'laminate');
  svc('tvmReader', 0.12, 0.156, at(0.16, 1.1, 0.0725));
  part(0.012, 0.006, 0.002, 0.131, 1.156, 0.0725, glow(0x3cff6a, 2), 'light');
  part(0.18, 0.012, 0.006, -0.14, 1.14, 0.063, 0x050506, 'laminate');
  d.add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 20).rotateX(halfPi).translate(-0.14, 1.0, 0.066).applyMatrix4(m), 0x2f6fd6, 'powder');
  d.add(new THREE.RingGeometry(0.03, 0.037, 20).translate(-0.14, 1.0, 0.0605).applyMatrix4(m), 0xb9bec2, 'stainless');
}

// ------------------------------------------------------------------ closing time

// The café shuts before the night sailings. The grille is part way
// down for cleaning. One item remains in the case on each shelf.
function cafeClosing(d, level, P, svc) {
  const x = -7.3, zf = 5.27, top = 1.18, hood = 3.16, w = 4.63;
  const bottom = hood - 0.6 * (hood - top);
  P.add(P.grille, uvPlane(w, hood - bottom, 0.077, 0.077).rotateY(Math.PI).translate(x, (hood + bottom) / 2, zf - 0.13));
  d.box(x, bottom - 0.03, zf - 0.13, w, 0.06, 0.045, 0x8c9296, 'stainless');
  for (const k of sides) {
    d.box(x + k * (w / 2 + 0.02), (top + hood) / 2, zf - 0.13, 0.05, hood - top, 0.07, 0x9ea3a6, 'stainless');
    d.box(x + k * w * 0.3, bottom - 0.065, zf - 0.155, 0.03, 0.02, 0.012, 0x2a2d30, 'powder');
  }
  // Pastry case on the counter: stainless base, glass box, two shelves of
  // pastries under a 4000 K LED line.
  const px = -6.05, pz = 5.62, glass = hallGlass(level);
  d.box(px, top + 0.04, pz, 0.92, 0.08, 0.44, 0xb4b9bd, 'stainless');
  d.box(px, top + 0.425, pz, 0.92, 0.02, 0.44, 0xb4b9bd, 'stainless');
  for (const k of sides) d.box(px + k * 0.45, top + 0.2475, pz, 0.02, 0.335, 0.44, 0xb4b9bd, 'stainless');
  d.box(px, top + 0.405, pz + 0.05, 0.84, 0.006, 0.02, glow(0xfff2e2, 6), 'light');
  d.box(px, top + 0.24, pz, 0.86, 0.008, 0.4, 0xd6dadb, 'glass');
  level.mesh(glass, new THREE.PlaneGeometry(0.88, 0.34).rotateY(Math.PI).translate(px, top + 0.25, pz - 0.22), { cast: false });
  // The stainless lid stands clear of the last two buns. Paper liners
  // sit on the shelves and collect the crumbs.
  for (const [i, y] of [top + 0.081, top + 0.245].entries()) {
    d.box(px, y, pz, 0.8, 0.0015, 0.35, 0xe1d8c7, 'laminate');
    const u = px + (i ? -0.22 : 0.119);
    d.add(new THREE.TorusGeometry(0.039,0.021,10,24).rotateX(halfPi).translate(u,y+0.022,pz-0.017), i ? 0xb56c32 : 0xc58c55, 'laminate');
    for (let j = 0; j < 16; j++) {
      const r = 0.0016 + 0.0014*Math.sin(j*44)**2;
      d.add(new THREE.IcosahedronGeometry(r,0).scale(1.4,0.72,1).rotateY(j).translate(
        px+Math.cos(j*1.34)*0.307, y+r, pz+Math.sin(j*5.41+i)*0.106), j%3 ? 0xbe874f : 0xd9b882, 'laminate');
    }
  }
  cardTerminal(d, svc, -8, 5.5, -1);
  // Notices taped to the counter fronts, a strip of tape at each corner.
  const sheet = (id, x0, y0, z0, yaw) => {
    const m = faceMatrix(x0, y0, z0, yaw);
    svc(id, 0.21, 0.297, m);
    for (const [u, v] of [[-0.095, 0.14], [0.095, 0.14], [-0.095, -0.14], [0.095, -0.14]]) {
      const strip = new THREE.Matrix4().makeRotationZ(u * v > 0 ? 0.6 : -0.6).setPosition(u,v,0.0015);
      svc('tape', 0.05, 0.018, m.clone().multiply(strip));
    }
  };
  sheet('a4cafe', -6.03, 1.435, pz - 0.224, Math.PI);
  sheet('a4ticket', 7.54, 1.56, -5.464, 0);
  sheet('a4ticket', -18.268, 1.705, -4.566, Math.PI);
}

// ------------------------------------------------------------------ newsagent

// The tram-side newsagent has closed for the evening. A glazed leaf
// secures the entrance while the stock and fridge remain lit. The
// till and magazine rack fit in the triangle between the
// ticket-control wall (x 11.52) and the tram-side wall (z 9.8).
function newsagent(d, level, P, svc) {
  const unit = shopUnits.find(u => u[4] === 'news');
  const m = shopMatrix(unit), width = Math.hypot(unit[2], unit[3]);
  const run = width - 0.7, bays = Math.max(2, Math.round(run / 1.45)), step = run / bays;
  const local = g => g.applyMatrix4(m);
  const part = (w, h, depth, px, py, pz, color, kind) => d.add(local(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz)), color, kind);
  const box = (w, h, depth, x, y, z, color, kind) => d.add(new THREE.BoxGeometry(w, h, depth).translate(x, y, z), color, kind);
  // Keep plate breakage on these shop windows. Use the same two-surface
  // Fresnel response and handling marks as the ticket screens facing them.
  const screen = serviceGlass(level);
  const glass = markGlass(screen.clone(), 'plate');
  glass.name = 'newsagentGlass';
  glass.onBeforeCompile = screen.onBeforeCompile;
  glass.customProgramCacheKey = screen.customProgramCacheKey;
  const navy = [...(level.batches?.keys() ?? [])].find(k => k.name === 'hallNavy');
  const face = (w, h, px, py) => {
    const g = local(new THREE.BoxGeometry(w, h, 0.33).translate(px, py, -0.16));
    if (navy) level.mesh(navy, g); else d.add(g, 0x17344a, 'powder');
  };
  const head = 2.975, jamb = (width - run) / 2 - 0.025;
  face(width, 4.54 - head, 0, (4.54 + head) / 2);
  for (const k of sides) face(jamb, head, k * (width / 2 - jamb / 2), head / 2);
  // Storefront: head and mullions, glass and sill in every bay but the door.
  const doorBay = Math.floor(bays / 2), bay = i => -run / 2 + (i + 0.5) * step;
  part(run + 0.1, 0.09, 0.09, 0, 2.93, 0.06, alu, 'glass');
  for (let i = 0; i <= bays; i++) part(0.05, 2.73, 0.09, -run / 2 + i * step, 1.52, 0.06, alu, 'glass');
  for (let i = 0; i < bays; i++) {
    if (i === doorBay) continue;
    // Plain interrupted safety film. The door already has a midrail
    // and a closing-hours sticker, and needs neither logos nor a stripe.
    for (const floor of [0, 0.575])
      marksFor(level).pane(m, bay(i), step - 0.05, { z: 0.065, floor, logos: false });
    part(step - 0.05, 0.155, 0.09, bay(i), 0.0775, 0.06, alu, 'glass');
    level.mesh(glass, local(new THREE.PlaneGeometry(step - 0.05, 2.73).translate(bay(i), 1.52, 0.065)), { cast: false });
  }
  // Fixed lights have internal night bars bolted to the backs of
  // their mullions. Two follow the safety film. The third meets the
  // height of the door head. Leave the locked leaf and hinges clear.
  const railZ = -0.063, radius = 0.014;
  const railRotation = new THREE.Quaternion().setFromRotationMatrix(m);
  for (const [first, last] of [[0, doorBay], [doorBay + 1, bays]]) {
    const length = (last - first) * step, x = -run / 2 + first * step + length / 2;
    for (const y of [0.925, 1.5, 2.1375]) {
      const tube = new THREE.CylinderGeometry(radius, radius, length, 12).rotateZ(halfPi);
      d.add(local(tube.translate(x, y, railZ)), anodised, 'powder');
      const p = new THREE.Vector3(x, y, railZ).applyMatrix4(m);
      level.game?.physics?.addStaticBox(p, new THREE.Vector3(length / 2, radius, radius),
        railRotation, { surface: 'metal' });
      for (let i = first; i <= last; i++)
        part(0.028, 0.043, 0.074, -run / 2 + i * step, y, -0.022, anodised, 'powder');
    }
  }
  // The door opens out into the hall, away from the rack. Only a 10 mm
  // threshold crosses it. The leaf stops below the fixed overlight.
  const centre = bay(doorBay), opening = step-0.05, leaf = opening-0.012;
  const at = (x,y,z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(centre+x,y,z));
  part(opening, 0.01, 0.2, centre, 0.005, 0.02, stainless, 'stainless');
  part(opening, 0.063, 0.09, centre, 2.21, 0.06, alu, 'glass');
  level.mesh(glass, local(new THREE.PlaneGeometry(opening, 0.644).translate(centre, 2.563, 0.065)), { cast: false });
  for (const k of sides) part(0.065, 2.16, 0.058, centre+k*(leaf-0.065)/2, 1.095, 0.063, alu, 'glass');
  for (const [h,y] of [[0.24,0.135],[0.075,2.1375],[0.103,0.94]]) {
    part(leaf-0.13, h, 0.058, centre, y, 0.063, alu, 'glass');
  }
  for (const [lo,hi] of [[0.255,0.8885],[0.9915,2.1]]) {
    level.mesh(glass, local(new THREE.PlaneGeometry(leaf-0.13, hi-lo).translate(centre, (hi+lo)/2, 0.065)), { cast: false });
  }
  for (const y of [0.24,1.06,1.94]) part(0.036,0.089,0.024,centre-leaf/2,y,0.11,stainless,'stainless');
  const lock = centre+leaf/2-0.033;
  part(0.042, 0.091, 0.021, lock, 1.39, 0.102, stainless, 'stainless');
  part(0.005, 0.012, 0.003, lock, 1.39, 0.114, black, 'laminate');
  // A bent 28 mm tube returns to each face of the stile. The latch and
  // screw collars are on metal, clear of the hours sticker and the glass.
  for (const side of sides) {
    const z = v => 0.063 + side*(0.029 + v);
    const points = [[0.88,0.005],[0.88,0.045],[0.89,0.067],[0.914,0.077],
      [1.226,0.077],[1.25,0.067],[1.26,0.045],[1.26,0.005]];
    const curve = new THREE.CatmullRomCurve3(points.map(([y,v]) => new THREE.Vector3(lock,y,z(v))));
    d.add(local(new THREE.TubeGeometry(curve,24,0.014,10)),stainless,'stainless');
    for (const y of [0.88,1.26]) {
      const collar = new THREE.CylinderGeometry(0.023,0.023,0.009,12).rotateX(halfPi);
      d.add(local(collar.translate(lock,y,z(0.0045))),stainless,'stainless');
    }
  }
  svc('newsHours', 0.348, 0.087, at(0,1.56,0.069));
  // Ceiling over the triangle, with two cool-white (4000 K) light lines.
  const A = new THREE.Vector3(11.52, 2.9, 9.8);
  const B = new THREE.Vector3(-width / 2, 2.9, 0).applyMatrix4(m), C = new THREE.Vector3(width / 2, 2.9, 0).applyMatrix4(m);
  const ceiling = new THREE.BufferGeometry().setFromPoints([B, A, C]);
  ceiling.computeVertexNormals();
  if (ceiling.attributes.normal.getY(0) > 0) ceiling.setFromPoints([C, A, B]).computeVertexNormals();
  d.add(ceiling, 0xe2e0da, 'laminate');
  for (const [x0, x1, z] of [[6.4, 10.9, 9.0], [9.2, 11.0, 7.0]]) {
    box(x1-x0, 0.009, 0.094, (x0+x1)/2, 2.8955, z, anodised, 'powder');
    box(x1 - x0, 0.012, 0.08, (x0 + x1) / 2, 2.885, z, glow(0xf6f8ff, 3.2), 'light');
  }
  stockShelves(d,P,glow);
  drinkCooler(d,P,glow,level,glass);
  newsCounter(d,P,svc);
  // Late editions face the concourse. A single sloping steel tray sits
  // on two sled feet, its turned-up front edge under the paper folds.
  const rack = m.clone().multiply(faceMatrix(1.88,0,-0.17,0));
  // Put the whole paper above the low security bar in a standing
  // approach. The upper copies can be lifted out from the staff side.
  const tilt = 0.86, height = 1.085, foot = 0.78, post = height - .185;
  const pad = rack.clone().multiply(new THREE.Matrix4().makeRotationX(-tilt).setPosition(0,height,0));
  const steel = (frame,x,y,z,w,h,depth,col=anodised) =>
    d.add(new THREE.BoxGeometry(w,h,depth).translate(x,y,z).applyMatrix4(frame),col,'powder');
  steel(pad,0,0,0,0.848,0.376,0.006);
  steel(pad,0,-0.178,0.021,0.836,0.006,0.036);
  steel(pad,0,-0.166,0.0375,0.836,0.018,0.003);
  for (const k of sides) {
    const x = k*foot/2;
    for (const sign of sides) steel(rack,x,0.004,sign*0.118,0.032,0.008,0.04,black);
    steel(rack,x,0.019,0,0.032,0.022,0.302);
    steel(rack,x,(post+.030)/2,0,0.025,post-.030,0.025);
    // A mitred top edge meets the underside at both ends of each web.
    const bracket = new THREE.BoxGeometry(0.006,1,0.244);
    const p = bracket.attributes.position;
    for (let i=0; i<p.count; i++) {
      const top = height - 0.003/Math.cos(tilt) - p.getZ(i)/Math.tan(tilt);
      p.setY(i,p.getY(i)>0 ? top : post);
    }
    bracket.computeVertexNormals();
    d.add(bracket.translate(x,0,0).applyMatrix4(rack),anodised,'powder');
  }
  steel(rack,0,post-.026,0,foot-0.025,0.022,0.021);
  for (let i=0; i<3; i++) {
    const stack = pad.clone().multiply(new THREE.Matrix4().makeTranslation(0.28*(i-1),0,0.003));
    foldedPaper(d,P,stack,i);
  }
}

function newsCounter(d,P,svc) {
  // The clerk faces the entrance from the ticket-control side. Turn the
  // counter across the floor. There is just over a metre of staff aisle
  // between the back of the counter and the short wall shelving.
  const till = faceMatrix(9.74,0,7.1,-halfPi);
  const register = Object.create(d);
  register.add = (g,...finish) => d.add(g.applyMatrix4(till),...finish);
  const cabinet = (x,y,z,w,h,dep,col,kind='laminate',r=0) => register.box(x,y,z,w,h,dep,col,kind,r);
  const top = 0.985;
  cabinet(0,0.06,0,1.24,0.12,0.54,anodised);
  cabinet(0,.535,0,1.30,.83,.60,0x756357);
  cabinet(0,top-.0175,0,1.34,.035,.64,0xae865c,'laminate',.004);
  cabinet(0,.183,.302,1.292,.118,.004,stainless,'stainless');
  cabinet(0,.905,.302,1.286,.036,.004,0x574537);
  // The till drawer opens to the operator. Leave the other half of
  // the worktop clear for folding a bag and handing purchases across.
  cabinet(.258,.866,-.303,.365,.099,.006,anodised,'powder');
  cabinet(.258,.875,-.308,.36,.075,.004,0x24282c);
  register.rod([.258,.881,-.31],[.258,.881,-.314],.008,stainless,'stainless',8);
  cabinet(0,.475,-.303,1.264,.674,.006,0x67564a);
  cabinet(0,.475,-.307,.007,.672,.002,0x362c22);
  // Sleeping screen. The rear ventilation, clamp and cable show
  // through the front of the shop.
  const x=.26;
  cabinet(x,top+.008,-.024,.24,.016,.18,anodised,'powder',.005);
  cabinet(x,top+.111,-.024,.054,.19,.046,anodised,'powder');
  const panel=(u,v,z,w,h,t,col,kind='laminate',r=0)=>{
    const angle=.24, s=Math.sin(angle), c=Math.cos(angle);
    register.box(x+u,top+.215+c*v-s*z,-.061+s*v+c*z,w,h,t,col,kind,r,0,angle);
  };
  panel(0,0,0,.332,.222,.026,0x33383b,'laminate',.006);
  panel(0,0,-.0145,.31,.194,.003,0x0b141a,'glass');
  panel(0,-.006,.022,.097,.069,.018,0x292e31,'powder');
  panel(.072,-.063,.018,.015,.012,.01,anodised);
  for(let i=-5;i<=5;i++) panel(i*.019,.068,.014,.0035,.037,.002,0x0d1011);
  // Compact receipt printer with a covered paper roll. Both leads
  // leave the worktop through ferrules, clear of the scanning surface.
  const printer=-.45;
  cabinet(printer,top+.064,-.178,.145,.128,.164,0x323738,'laminate',.009);
  cabinet(printer,top+.135,-.151,.14,.014,.1,0x25282b,'laminate',.005);
  cabinet(printer,top+.129,-.211,.101,.002,.011,0x060709);
  for (const [u,v,port] of [[printer+.068,-.042,[printer+.034,.066,-.097]],[x+.166,.013,[x+.072,.148,-.067]]]) {
    register.rod([u,top,v],[u,top+.004,v],.018,black,'laminate',10);
    const [px,py,pz]=port;
    register.pipe([[u,top+.003,v],[u,top+.029,v],[px,top+py-.022,pz+.027],
      [px,top+py,pz]],.003,0x151719,'laminate',5,8);
  }
  // Flush barcode reader. Its narrow stainless surround takes the
  // wear from books and bottles sliding across the glass.
  cabinet(-.099,top+.001,-.066,.188,.002,.185,stainless,'stainless');
  cabinet(-.099,top+.0025,-.066,.163,.001,.16,0x1d252b);
  cabinet(-.099,top+.0035,-.066,.146,.001,.142,0x152326,'glass');
  // Same reader as the rest of the station on the lower shop worktop.
  const mount = Object.create(register);
  mount.add = (g,...finish) => register.add(g.translate(0,top-1.18,0),...finish);
  const card = (id,w,h,xf) => svc(id,w,h,till.clone().multiply(new THREE.Matrix4().makeTranslation(0,top-1.18,0)).multiply(xf));
  cardTerminal(mount,card,0.06,0.205,1);
  tillStock(d,P,till);
}

// ------------------------------------------------------------------ Pier 06

// Pier 06 is boarding, so its unit is the open departure gate: the
// storefront with a pair of glazed sliding doors, the gate room behind with
// the staff podium and belt lanes, and the lit gangway through a portal in
// the quay wall. The doors stay shut (the builder's box still closes the
// unit); the navy face is redrawn here around the glazing.
const gangway = { x: -8.6, z: -9.77, w: 1.9, h: 2.3, length: 14, section: 3.5 };
const gateRoom = { ceiling: 2.9, corner: [-11.52, -9.8], doorTop: 2.1 };

// Belt-barrier posts with a weighted base, joined by retractable belts.
function beltLine(d, points) {
  const post = lathe([[0, 0], [0.165, 0], [0.17, 0.008], [0.165, 0.02], [0.14, 0.03], [0.05, 0.036], [0.034, 0.05],
    [0.031, 0.07], [0.031, 0.86], [0.036, 0.874], [0.043, 0.884], [0.043, 0.958], [0.037, 0.972], [0.02, 0.98], [0, 0.982]], 12);
  const foot = lathe([[0.166, 0], [0.171, 0.003], [0.171, 0.005]], 12);
  for (const [x, z] of points) {
    d.add(post.clone().translate(x, 0, z), 0xc4c9cd, 'glass');
    d.add(foot.clone().translate(x, 0, z), rubber, 'laminate');
  }
  for (let i = 0; i < points.length - 1; i++) beltSpan(d, points[i], points[i + 1]);
}

// One belt pulled from the post at p0 to its clip at p1: on the next post,
// or (end = 0.01) on a counter face.
function beltSpan(d, [x0, z0], [x1, z1], end = 0.043) {
  const len = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / len, uz = (z1 - z0) / len, ry = Math.atan2(-uz, ux);
  const at = (t, y, w, h, depth, color) => d.box(x0 + ux * t, y, z0 + uz * t, w, h, depth, color, 'laminate', 0, ry);
  const a = 0.043, b = len - end;
  at((a + b) / 2, 0.93, b - a, 0.05, 0.003, 0x1f3c63);
  at(b - 0.008, 0.93, 0.018, 0.056, 0.012, black);
  at(0.044, 0.93, 0.004, 0.06, 0.02, black);
}

// The gangway is drawn on one plane in the portal: each pixel follows the
// view ray into a box behind the wall (interior mapping), so the tube has
// true perspective without leaving the building. Telescopic sections with
// collars, a light line in the ceiling, ribbed rubber floor with yellow
// edges, dark windows at night and the ship's lit shell door at the end.
function gangwayMaterial() {
  const g = gangway, f = v => v.toFixed(3);
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.name = 'hallGangway';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGangW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGangW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vGangW;
      float gangCover(float x, float fw, float a, float b) {
        return clamp((min(x + fw * .5, b) - max(x - fw * .5, a)) / fw, 0., 1.);
      }
      float gangRamp(float x, float s, float w, float P) { return floor(x / P) * w + clamp(mod(x, P) - s, 0., w); }
      float gangPulse(float x, float fw, float s, float w, float P) {
        return (gangRamp(x + fw * .5, s, w, P) - gangRamp(x - fw * .5, s, w, P)) / fw;
      }
      vec3 gangwayColor(vec3 p) {
        const float X0 = ${f(g.x)}, Z0 = ${f(g.z)}, HW = ${f(g.w / 2)}, H = ${f(g.h)}, L = ${f(g.length)}, S = ${f(g.section)};
        vec3 r = normalize(p - cameraPosition);
        float tx = abs(r.x) < 1e-5 ? 1e5 : ((r.x > 0. ? X0 + HW : X0 - HW) - p.x) / r.x;
        float ty = abs(r.y) < 1e-5 ? 1e5 : ((r.y > 0. ? H : 0.) - p.y) / r.y;
        float tz = (Z0 - L - p.z) / min(r.z, -1e-5);
        float t = min(min(tx, ty), tz);
        vec3 q = p + r * t;
        float depth = clamp(Z0 - q.z, 0., L), lat = q.x - X0, y = clamp(q.y, 0., H);
        float fd = max(fwidth(depth), 1e-4), fl = max(fwidth(lat), 1e-4), fy = max(fwidth(y), 1e-4);
        float collar = gangPulse(depth, fd, 0., .09, S);
        vec3 col;
        if (t == tz) {
          float door = gangCover(lat, fl, -.42, .42) * gangCover(y, fy, .18, 2.02);
          float rim = gangCover(lat, fl, -.5, .5) * gangCover(y, fy, .1, 2.1) - door;
          col = vec3(.03, .033, .036) * (1. - rim) + vec3(.3) * rim + vec3(1.5, 1.12, .74) * door;
        } else if (t == ty && r.y > 0.) {
          float strip = gangCover(lat, fl, -.06, .06) * (1. - gangPulse(depth, fd, S - .25, .4, S));
          col = mix(vec3(.5, .51, .5) * (.55 + .3 * (1. - abs(lat) / HW)), vec3(5.5, 5.4, 5.1), strip);
        } else if (t == ty) {
          float rib = gangPulse(depth, fd, 0., .04, .25);
          float edge = gangCover(abs(lat), fl, HW - .15, HW - .1);
          col = mix(mix(vec3(.035, .037, .04), vec3(.075, .077, .08), rib), vec3(.6, .42, .05), edge);
          col *= 1.2 - .5 * (lat / HW) * (lat / HW);
        } else {
          float win = gangCover(y, fy, 1.02, 1.95) * (1. - gangPulse(depth, fd, 0., .07, S / 3.));
          col = mix(vec3(.34, .35, .36), vec3(.03, .06, .11), gangCover(y, fy, 0., .22));
          col = mix(col, vec3(.85), gangCover(y, fy, .9, .96));
          col = mix(col, vec3(.012, .015, .02) + .3 * gangCover(y, fy, 1.7, 1.73), win);
          col *= .65 + .45 * y / H;
        }
        // Rubber bellows where the tube meets the building.
        float bellows = (1. - smoothstep(.32, .38, depth)) * step(t, tz - 1e-4);
        col = mix(col, vec3(.02, .021, .023) * (.6 + .8 * gangPulse(depth, fd, 0., .03, .06)), bellows);
        col *= (1. - .5 * collar) * mix(1., .72, depth / L);
        return col;
      }`).replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = gangwayColor(vGangW);');
  };
  m.customProgramCacheKey = () => 'hallGangway';
  return m;
}

function pierGate(d, level, P, quad) {
  const unit = shopUnits.find(u => u[4] === 'gate');
  const m = shopMatrix(unit);
  const width = Math.hypot(unit[2], unit[3]);
  const run = width - 0.7, bays = Math.max(2, Math.round(run / 1.45)), step = run / bays;
  const local = (g) => g.applyMatrix4(m);
  const part = (w, h, depth, px, py, pz, color, kind) =>
    d.add(local(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz)), color, kind);
  const frame = (w, h, depth, px, py, pz) => P.add(P.alu, local(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz)));
  const glass = hallGlass(level);
  const pane = (w, h, px, py, pz) => level.mesh(glass, local(new THREE.PlaneGeometry(w, h).translate(px, py, pz)), { cast: false });
  // The navy face around the glazing, in the builder's own material.
  const navy = [...(level.batches?.keys() ?? [])].find(k => k.name === 'hallNavy');
  const face = (w, h, px, py) => {
    const g = local(new THREE.BoxGeometry(w, h, 0.33).translate(px, py, -0.16));
    if (navy) level.mesh(navy, g); else d.add(g, 0x17344a, 'powder');
  };
  const head = 2.975, jamb = (width - run) / 2 - 0.025;
  face(width, 4.54 - head, 0, (4.54 + head) / 2);
  for (const k of sides) face(jamb, head, k * (width / 2 - jamb / 2), head / 2);

  // Storefront: fixed bays either side of a two-bay door opening, a sill
  // that stops at the opening, the head and a transom bar at door height.
  const door = step, top = gateRoom.doorTop, sillW = run / 2 + 0.05 - door;
  for (const k of sides) frame(sillW, 0.07, 0.09, k * (door + sillW / 2), 0.12, 0.06);
  frame(run + 0.1, 0.09, 0.09, 0, 2.93, 0.06);
  frame(2 * door - 0.05, 0.07, 0.09, 0, top + 0.035, 0.06);
  for (let i = 0; i <= bays; i++) {
    const x = -run / 2 + i * step;
    if (Math.abs(x) > 0.01) frame(0.05, 2.73, 0.09, x, 1.52, 0.06);
  }
  for (const k of sides) pane(run / 2 - door, 2.73, k * (door + (run / 2 - door) / 2), 1.52, 0.065);
  pane(2 * door, 2.885 - top - 0.07, 0, (2.885 + top + 0.07) / 2, 0.065);
  // Frosted manifestation at both Approved Document K heights
  // (TidewayArtwork glassMarks), clear of the mullions.
  const marks = marksFor(level), mullions = [];
  for (let i = 0; i <= bays; i++) mullions.push([-run / 2 + i * step - 0.06, -run / 2 + i * step + 0.06]);
  for (const k of sides) marks.pane(m, k * (door + (run / 2 - door) / 2), run / 2 - door, { z: 0.065, skip: mullions });
  // Sliding leaves run just inside the glass line on a header track:
  // 50 mm stiles, deep bottom rail, the same frosted logos and dashes.
  for (const k of sides) {
    const cx = k * door / 2, w = door - 0.01;
    for (const e of sides) frame(0.05, top - 0.005, 0.045, cx + e * (w / 2 - 0.025), top / 2, -0.04);
    frame(w - 0.1, 0.06, 0.045, cx, top - 0.035, -0.04);
    frame(w - 0.1, 0.11, 0.045, cx, 0.06, -0.04);
    pane(w - 0.1, top - 0.18, cx, (top + 0.05) / 2 + 0.02, -0.04);
    marks.pane(m, cx, w - 0.1, { z: -0.04 });
    part(0.012, 1.1, 0.03, cx - k * (w / 2 - 0.08), 1.05, -0.075, 0xb9bec2, 'stainless');
  }
  frame(4 * door, 0.2, 0.16, 0, top + 0.1, -0.12);
  // Motion sensor under the transom bar, its LED facing the hall.
  part(0.22, 0.035, 0.06, 0, top - 0.0175, 0.06, black, 'laminate');
  part(0.02, 0.008, 0.004, 0.06, top - 0.0175, 0.092, glow(0xff3a2a, 2), 'light');
  // Flush stainless threshold, under 5 mm proud of the terrazzo.
  part(2 * door, 0.005, 0.2, 0, 0.0025, 0, 0xb9bec2, 'stainless');
  // Gate banner over the doors, hung from the head on two rods.
  const banner = 2.6;
  part(1.01, 0.205, 0.025, 0, banner, 0.114, 0x2a2e33, 'laminate');
  for (const k of sides) part(0.008, 2.889 - banner - 0.1025, 0.008, k * 0.4, (2.889 + banner + 0.1025) / 2, 0.105, stainless, 'glass');
  quad('gate', 0.978, 0.184, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, banner, 0.127)));

  // Gate room: a white metal-pan ceiling over the triangle behind the face,
  // three light lines along the face, a boarding screen by the portal.
  const [ax, az] = gateRoom.corner, y = gateRoom.ceiling;
  const B = new THREE.Vector3(-width / 2, y, 0).applyMatrix4(m), C = new THREE.Vector3(width / 2, y, 0).applyMatrix4(m);
  const ceiling = new THREE.BufferGeometry().setFromPoints([B, new THREE.Vector3(ax, y, az), C]);
  ceiling.computeVertexNormals();
  d.add(ceiling, 0xcfd3d2, 'laminate');
  const A = new THREE.Vector3(ax, y, az).applyMatrix4(m.clone().invert());
  for (const z of [-0.9, -2.0, -3.1]) {
    const k = z / A.z, from = -width / 2 + k * (A.x + width / 2) + 0.3, to = width / 2 + k * (A.x - width / 2) - 0.3;
    if (to - from < 0.6) continue;
    part(to - from + 0.04, 0.02, 0.12, (from + to) / 2, y - 0.01, z, anodised, 'laminate');
    part(to - from, 0.012, 0.08, (from + to) / 2, y - 0.02, z, glow(0xeef4ff, 2.6), 'light');
  }
  display(d, quad, 'board', gangway.x - 1.75, 1.55, -9.8 + 0.02, 0);

  // Portal: a steel frame round the opening, the gangway plane inside it,
  // a stainless ramp plate below.
  const { x: gx, z: gz, w: gw, h: gh } = gangway;
  for (const k of sides) d.box(gx + k * (gw / 2 + 0.05), gh / 2, gz + 0.03, 0.1, gh, 0.12, 0x6c7378, 'stainless');
  d.box(gx, gh + 0.06, gz + 0.03, gw + 0.2, 0.12, 0.12, 0x6c7378, 'stainless');
  d.box(gx, 0.004, gz + 0.2, gw, 0.008, 0.3, 0xb9bec2, 'stainless');
  for (let i = 0; i < 5; i++) d.box(gx, 0.0085, gz + 0.08 + i * 0.06, gw - 0.1, 0.002, 0.012, 0x2a2d30, 'laminate');
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(gw + 0.04, gh + 0.04).translate(gx, gh / 2, gz), gangwayMaterial());
  plane.name = 'tideway-hall-gangway';
  plane.updateMatrixWorld();
  plane.matrixAutoUpdate = false;
  level.group.add(plane);

  // Staff podium beside the portal and two belt lanes from the doors.
  const D = new THREE.Vector3(0, 0, 0).applyMatrix4(m);
  const ux = gx - D.x, uz = gz - D.z, len = Math.hypot(ux, uz), a = [ux / len, uz / len], b = [-a[1], a[0]];
  const at = (t, o) => [D.x + a[0] * t + b[0] * o, D.z + a[1] * t + b[1] * o];
  const lane = b[0] > 0 ? 1 : -1;
  beltLine(d, [0.7, 1.5, 2.3].map(t => at(t, -0.6 * lane)));
  beltLine(d, [0.7, 1.5].map(t => at(t, 0.6 * lane)));
  const [px, pz] = at(2.0, 0.85 * lane), yaw = Math.atan2(-b[0] * lane, -b[1] * lane);
  const pm = faceMatrix(px, 0, pz, yaw);
  const pod = (w, h, depth, x, y, z, color, kind) => d.add(new THREE.BoxGeometry(w, h, depth).translate(x, y, z).applyMatrix4(pm), color, kind);
  pod(0.52, 0.05, 0.4, 0, 0.025, 0, black, 'laminate');
  pod(0.5, 0.95, 0.38, 0, 0.525, 0, 0x1d3550, 'laminate');
  pod(0.012, 0.95, 0.39, 0.25, 0.525, 0, stainless, 'glass');
  pod(0.012, 0.95, 0.39, -0.25, 0.525, 0, stainless, 'glass');
  pod(0.58, 0.03, 0.46, 0, 1.015, -0.02, 0xe4e6e3, 'laminate');
  pod(0.3, 0.2, 0.02, 0, 1.13, -0.12, 0x202326, 'laminate');
  pod(0.27, 0.16, 0.002, 0, 1.13, -0.131, glow(0x5f8fc2, 0.9), 'light');
  pod(0.12, 0.08, 0.14, 0.17, 1.07, 0.1, 0x26292c, 'laminate');
  pod(0.08, 0.006, 0.1, 0.17, 1.112, 0.1, glow(0x58e08a, 1.6), 'light');
  pod(0.36, 0.06, 0.002, 0, 0.8, 0.191, glow(0xf2c14e, 0.5), 'light');
}

// Pier 06 check-in, inside the gate room against its west wall: two navy
// desks either side of a bag scale, each with a customer display showing
// it closed, and a belt lane in front with its mouth belted shut. All of
// it stands behind the glazing, inside the room's collider.
const checkIn = { x: -10.5, desks: [-8.55, -6.85], scale: -7.7, lane: -9.35 };
function checkInDesks(d, level, svc) {
  const navy = 0x1d3550, top = 0xe4e6e3;
  const at = (z, fn) => {
    // Local Z faces the hall (+x), local X runs along the wall towards -z.
    const m = faceMatrix(checkIn.x, 0, z, halfPi);
    fn((w, h, dp, px, py, pz, color, kind = 'laminate', r = 0) =>
      d.add((r ? roundBox(w, h, dp, r) : new THREE.BoxGeometry(w, h, dp)).translate(px, py, pz).applyMatrix4(m), color, kind), m);
  };
  for (const z of checkIn.desks) at(z, (part, m) => {
    part(1.06, 0.08, 0.6, 0, 0.04, -0.02, 0x16181a);
    part(1.04, 0.96, 0.04, 0, 0.56, 0.31, navy, 'laminate', 0.004);
    for (const k of sides) part(0.03, 1.02, 0.66, k * 0.535, 0.55, 0, 0xd9dcdc, 'laminate');
    part(1.1, 0.1, 0.006, 0, 0.13, 0.333, 0xb9bec2, 'stainless');
    part(1.16, 0.03, 0.3, 0, 1.075, 0.2, top, 'laminate', 0.008);
    part(1.04, 0.025, 0.42, 0, 0.76, -0.1, 0xd9d4c8, 'laminate');
    // Staff monitor and boarding-pass printer on the worktop.
    part(0.42, 0.27, 0.03, 0.12, 1.0, -0.05, 0x1b1d20, 'laminate');
    part(0.04, 0.14, 0.03, 0.12, 0.84, -0.09, 0x2a2d30, 'powder');
    part(0.2, 0.11, 0.22, -0.32, 0.83, -0.16, 0x9aa0a4, 'powder');
    // Customer display on a short post, facing the queue, on the end away
    // from the boarding screen.
    part(0.03, 0.16, 0.03, -0.36, 1.17, 0.22, 0x2a2d30, 'powder');
    part(0.35, 0.23, 0.035, -0.36, 1.36, 0.22, 0x1b1d20, 'laminate');
    svc('deskShut', 0.32, 0.2, m.clone().multiply(new THREE.Matrix4().makeTranslation(-0.36, 1.36, 0.2385)), { glow: true });
  });
  at(checkIn.scale, (part) => {
    // Bag scale: a low platform with a stainless plate and a guard behind.
    part(0.58, 0.29, 0.66, 0, 0.145, 0, 0x2a2d30, 'powder');
    part(0.56, 0.01, 0.64, 0, 0.295, 0, 0xb9bec2, 'stainless');
    part(0.58, 0.42, 0.02, 0, 0.5, -0.32, 0x2a2d30, 'powder');
    part(0.16, 0.07, 0.03, 0, 0.95, -0.3, 0x1b1d20, 'laminate');
    part(0.1, 0.025, 0.002, 0, 0.95, -0.284, glow(0xff3a20, 1.2), 'light');
  });
  const { x, lane } = checkIn;
  beltLine(d, [[lane, -6.55], [lane, -7.7], [lane, -8.85]]);
  beltSpan(d, [lane, -6.55], [x + 0.36, -6.55], 0.01);
  (level.hallSigns ??= []).push(['checkin', -11.5, 2.24, -7.7, 1.08, .135, halfPi]);
}

// ------------------------------------------------------------------ vending

// Where the west concourse has the café, the east has a vending bank: three
// machines set flush into the ticket-control wall (under 50 mm proud), cans
// and snacks on lit shelves behind glass, and a hot-drinks unit. Their glow
// is baked onto the floor in front of them.
const vending = { x: 11.52, from: -5.2, width: 0.85, top: 1.86, kinds: ['drinks', 'snacks', 'coffee'] };
// Shelves from the bottom of the window up: what stands on each and its
// height. Columns hold one product each, as the spirals are loaded.
const vendStock = {
  drinks: { brand: 0xd8262f, rows: [['bottle', 0.25], ['bottle', 0.25], ['can', 0.145], ['can', 0.145], ['can', 0.145], ['can', 0.145]] },
  snacks: { brand: 0x2a5fa8, rows: [['bottle', 0.25], ['bar', 0.2], ['bag', 0.23], ['bag', 0.23], ['bag', 0.23]] },
};
const vendColours = {
  can: [0xd8262f, 0x1f5fb0, 0xf2c230, 0x111315, 0x2e9a4a, 0xe9ecec, 0xf07a1a],
  bottle: [0x9cc8e0, 0xf08a1a, 0x2a1208, 0xe8e070, 0x9bbf5a, 0x9cc8e0],
  cap: [0x1f5fb0, 0xe9ecec, 0xd8262f, 0x2e9a4a, 0xf2c230, 0x1f5fb0],
  bag: [0xe8b923, 0xc0392b, 0x3a7bd5, 0x8e44ad, 0x27ae60],
  bar: [0x5a2d1a, 0xc33b52, 0x1d2227, 0xe8b923, 0x2a5fa8],
};
// Products are front halves pressed to 40 mm deep, so the machine stays
// under 50 mm proud of the wall; from the front they keep their round
// silhouettes and highlights.
const vendShapes = (() => {
  const halfLathe = (profile, seg) => new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg, -halfPi, Math.PI).scale(1, 1, 0.55);
  return {
    can: halfLathe([[0, 0], [0.03, 0.004], [0.0325, 0.014], [0.0325, 0.1], [0.027, 0.115], [0, 0.115]], 6),
    bottle: halfLathe([[0, 0], [0.03, 0.002], [0.032, 0.02], [0.031, 0.12], [0.026, 0.15], [0.012, 0.18], [0.012, 0.19]], 6),
    label: new THREE.CylinderGeometry(0.0322, 0.0322, 0.06, 6, 1, true, -halfPi, Math.PI).scale(1, 1, 0.55),
    cap: new THREE.CylinderGeometry(0.0135, 0.0135, 0.022, 6, 1, false, -halfPi, Math.PI).scale(1, 1, 0.55),
    // A crisp bag: a pillow of film, fullest in the middle, flat at the
    // crimped ends.
    bag: (() => {
      const g = new THREE.PlaneGeometry(0.09, 0.15, 4, 4), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) / 0.045, v = p.getY(i) / 0.075;
        p.setZ(i, 0.019 * (1 - u * u * 0.7) * (1 - v * v * v * v));
        p.setX(i, p.getX(i) * (1 - 0.08 * (1 - v * v)));
      }
      g.computeVertexNormals();
      return g;
    })(),
    seal: new THREE.BoxGeometry(0.088, 0.014, 0.006),
    bar: new THREE.BoxGeometry(0.036, 0.13, 0.012),
    // A loaded spiral: one and a quarter turns of 3 mm wire.
    coil: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 11 }, (_, i) => {
      const t = i / 10 * 2.5 * Math.PI;
      return new THREE.Vector3(0.047 * Math.sin(t), 0.047 * Math.cos(t), 0.006 + 0.03 * i / 10);
    })), 14, 0.0016, 3, false),
  };
})();
function vendGlass(level) {
  if (level.hallVendGlass) return level.hallVendGlass;
  // Clearer and glossier than the shared glazing, so the products show and
  // the hall's lights catch the front.
  const m = level.hallVendGlass = level.mats.get('glass').clone();
  m.name = 'hallVendGlass';
  m.color.setHex(0x9aa8ae);
  m.opacity = 0.16;
  m.roughness = 0.03;
  m.envMapIntensity = 2.2;
  // The hall's light lines glance off the front as two soft diagonal
  // bands that slide across the glass as the viewer moves.
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vVendW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvVendW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vVendW;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float u = fract((vVendW.z + .55 * vVendW.y - .45 * cameraPosition.z) / .95);
        float glare = smoothstep(.0, .05, u) * (1. - smoothstep(.09, .2, u)) + .5 * smoothstep(.42, .45, u) * (1. - smoothstep(.47, .52, u));
        totalEmissiveRadiance += vec3(.05, .055, .06) * glare;
      }`);
  };
  m.customProgramCacheKey = () => 'hallVendGlass';
  return m;
}

function vendingBank(d, level) {
  const glass = vendGlass(level);
  const { x, from, width, top } = vending;
  vending.kinds.forEach((kind, i) => {
    const m = faceMatrix(x - 0.008, 0, from + (i + 0.5) * width, -halfPi);
    const part = (w, h, dp, px, py, pz, color, kd) => d.add(new THREE.BoxGeometry(w, h, dp).translate(px, py, pz).applyMatrix4(m), color, kd);
    const put = (g, px, py, pz, color, kd) => d.add(g.clone().translate(px, py, pz).applyMatrix4(m), color, kd);
    const stock = vendStock[kind], W = width - 0.02;
    const wx = -0.08, ww = 0.56, y0 = 0.55, y1 = 1.7;
    if (stock) {
      // Cabinet around a recessed window: the products stand in the recess.
      part(W, y0, 0.03, 0, y0 / 2, 0.015, 0x1c2024, 'powder');
      part(W, top - y1, 0.03, 0, (top + y1) / 2, 0.015, 0x1c2024, 'powder');
      part(wx - ww / 2 + W / 2, y1 - y0, 0.03, (-W / 2 + wx - ww / 2) / 2, (y0 + y1) / 2, 0.015, 0x1c2024, 'powder');
      part(W / 2 - wx - ww / 2, y1 - y0, 0.03, (W / 2 + wx + ww / 2) / 2, (y0 + y1) / 2, 0.015, 0x1c2024, 'powder');
    } else part(W, top, 0.03, 0, top / 2, 0.015, 0x1c2024, 'powder');
    part(W - 0.04, 0.09, 0.003, 0, top - 0.07, 0.031, glow(stock?.brand ?? 0x7a4a2a, 1.3), 'light');
    // Keypad column: screen, twelve keys, card reader with its LED, coin slot.
    const kx = 0.29;
    part(0.15, 0.09, 0.003, kx, 1.3, 0.031, glow(0x6fc3ff, 0.8), 'light');
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) part(0.03, 0.022, 0.006, kx + (c - 1) * 0.042, 1.16 - r * 0.032, 0.032, 0xb9bec2, 'stainless');
    part(0.09, 0.11, 0.012, kx, 0.9, 0.036, 0x111315, 'laminate');
    part(0.03, 0.006, 0.002, kx, 0.94, 0.0425, glow(0x58e08a, 1.5), 'light');
    part(0.035, 0.006, 0.003, kx, 0.76, 0.031, black, 'laminate');
    // Delivery flap under a stainless lip.
    part(0.5, 0.2, 0.003, -0.08, 0.3, 0.031, 0x0b0c0d, 'powder');
    part(0.52, 0.018, 0.01, -0.08, 0.41, 0.035, 0xb9bec2, 'stainless');
    if (stock) {
      // Lit back panel, white recess sides, shelf trays with an LED line
      // under each front edge, and the stock.
      part(ww, y1 - y0, 0.002, wx, (y0 + y1) / 2, 0.001, glow(0xe8f0ff, 0.4), 'light');
      for (const e of sides) part(0.004, y1 - y0, 0.04, wx + e * (ww / 2 - 0.002), (y0 + y1) / 2, 0.02, 0xd9dcde, 'laminate');
      let y = y0;
      stock.rows.forEach(([item, h], r) => {
        part(ww, 0.008, 0.04, wx, y + 0.004, 0.02, 0x9aa0a6, 'stainless');
        part(ww, 0.022, 0.003, wx, y - 0.003, 0.0425, 0xe9ecec, 'laminate');
        part(ww - 0.01, 0.004, 0.004, wx, y + h - 0.006, 0.036, glow(0xf4f8ff, 1.6), 'light');
        const per = item === 'can' ? 7 : item === 'bottle' ? (kind === 'drinks' ? 6 : 5) : 5, pitch = ww / per;
        for (let j = 0; j < per; j++) {
          const px = wx - ww / 2 + (j + 0.5) * pitch, base = y + 0.008, z = 0.02;
          const colours = vendColours[item], c = colours[(j + r * 2 + i) % colours.length];
          if (item === 'can') put(vendShapes.can, px, base, z, c, 'glass');
          if (item === 'bottle') {
            put(vendShapes.bottle, px, base, z, vendColours.bottle[(j + r + i) % 6], 'glass');
            put(vendShapes.label, px, base + 0.085, z, vendColours.cap[(j + 2 * r) % 6], 'laminate');
            put(vendShapes.cap, px, base + 0.199, z, vendColours.cap[(j + r) % 6], 'laminate');
          }
          if (item === 'bag' || item === 'bar') {
            // Products hang in their spiral, which shows in front of them.
            put(vendShapes.coil, px, base + 0.055, 0, 0x9aa0a6, 'stainless');
            if (item === 'bag') {
              put(vendShapes.bag, px, base + 0.09, 0.012, c, 'glass');
              for (const k of sides) put(vendShapes.seal, px, base + 0.09 + k * 0.083, 0.016, c, 'glass');
            } else for (const k of sides) put(vendShapes.bar, px + k * 0.02, base + 0.068, 0.016 + k * 0.004, c, 'glass');
          }
        }
        y += h;
      });
      for (const e of sides) part(0.02, y1 - y0, 0.012, wx + e * (ww / 2 + 0.01), (y0 + y1) / 2, 0.036, 0x9aa0a6, 'stainless');
      for (const yy of [y0 - 0.01, y1 + 0.01]) part(ww + 0.04, 0.02, 0.012, wx, yy, 0.036, 0x9aa0a6, 'stainless');
      level.mesh(glass, new THREE.PlaneGeometry(ww, y1 - y0).translate(wx, (y0 + y1) / 2, 0.043).applyMatrix4(m), { cast: false });
    } else {
      // Hot drinks: a backlit coffee panel over the cup bay.
      part(0.56, 0.6, 0.003, -0.08, 1.36, 0.031, glow(0x5e341b, 0.9), 'light');
      part(0.2, 0.22, 0.004, -0.08, 1.34, 0.033, glow(0xf3e3c8, 0.8), 'light');
      part(0.08, 0.1, 0.004, 0.06, 1.36, 0.033, glow(0xf3e3c8, 0.8), 'light');
      part(0.3, 0.28, 0.003, -0.08, 0.86, 0.031, 0x0b0c0d, 'powder');
      part(0.26, 0.006, 0.002, -0.08, 0.99, 0.033, glow(0xffe1b0, 1.4), 'light');
      part(0.28, 0.012, 0.012, -0.08, 0.73, 0.036, 0xb9bec2, 'stainless');
    }
  });
  // A stainless surround ties the bank into the lining.
  const m = faceMatrix(x - 0.008, 0, from + vending.kinds.length * width / 2, -halfPi);
  const run = vending.kinds.length * width;
  for (const e of sides) d.add(new THREE.BoxGeometry(0.03, top, 0.04).translate(e * (run / 2 + 0.015), top / 2, 0.02).applyMatrix4(m), 0xb9bec2, 'stainless');
  d.add(new THREE.BoxGeometry(run + 0.06, 0.03, 0.04).translate(0, top + 0.015, 0.02).applyMatrix4(m), 0xb9bec2, 'stainless');
}

// ------------------------------------------------------------------ lobby services

// The lobbies are used rooms: exit signs over both doors, smoke detectors
// and camera domes in the ceiling, a bin and an umbrella stand by the doors
// (on opposite sides in the two lobbies), and a little litter.
const lobbyDomes = [[39.9, -11.7], [39.9, 11.7]], lobbySmoke = [[36.9, -10.5], [36.9, -4.5], [36.9, 1.5], [36.9, 7.5]];
// Leave room beside the bench end at −5.475 and the trolley at +5.11.
// The two gate openings begin at ±7 m.
const lobbyAccessories = sides.map(s => ({
  s, wx: s * 33.45, binZ: -5.86 * s, standZ: 5.86 * s,
}));
// A three-stream recycling unit opposite each lobby bench.
const lobbyBins = sides.map(s => [33.5 * s, 3.6, s * halfPi]);

function lobbyServices(d) {
  const smoke = lathe([[0, -0.04], [0.03, -0.04], [0.052, -0.034], [0.06, -0.022], [0.06, 0]], 18);
  const dome = new THREE.SphereGeometry(0.065, 18, 6, 0, Math.PI * 2, halfPi, halfPi);
  for (const { s, wx, binZ, standZ } of lobbyAccessories) {
    const y = lobby.ceiling;
    for (const [x, z] of lobbySmoke) {
      d.add(smoke.clone().translate(s * x, y, z), white, 'laminate');
      d.add(new THREE.CircleGeometry(0.004, 6).rotateX(halfPi).translate(s * x + 0.03, y - 0.041, z), glow(0xff2a1a, 1.5), 'light');
    }
    for (const [x, z] of lobbyDomes) {
      d.add(new THREE.CylinderGeometry(0.08, 0.08, 0.025, 18).translate(s * x, y - 0.0125, z), white, 'laminate');
      d.add(dome.clone().translate(s * x, y - 0.025, z), 0x111417, 'glass');
    }
    // Round stainless bin with a black liner rim; umbrella stand with two
    // closed umbrellas. The west lobby has them the other way round.
    d.add(lathe([[0, 0], [0.16, 0], [0.165, 0.01], [0.165, 0.7], [0.17, 0.72], [0.17, 0.74], [0, 0.74]], 20).translate(wx, 0, binZ), 0xb9bec2, 'stainless');
    d.add(new THREE.CylinderGeometry(0.12, 0.12, 0.004, 20).translate(wx, 0.742, binZ), 0x111315, 'laminate');
    d.add(lathe([[0, 0], [0.12, 0], [0.12, 0.5], [0.115, 0.51], [0.11, 0.02], [0, 0.02]], 18).translate(wx, 0, standZ), 0x2a2d30, 'powder');
    for (const [dx, dz, c] of [[0.03, 0.02, 0x163a5c], [-0.035, -0.02, 0xc33b52]]) {
      // Closed, tip down, leaning on the rim; a crook handle on top.
      const base = new THREE.Vector3(wx + dx, 0.03, standZ + dz), top = new THREE.Vector3(wx + dx * 3, 0.88, standZ + dz * 3);
      const dir = top.clone().sub(base).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      d.rod(base, top, 0.006, 0x8d9397, 'metal', 6);
      const mid = base.clone().addScaledVector(dir, 0.38);
      d.add(new THREE.ConeGeometry(0.035, 0.6, 8).rotateX(Math.PI).applyQuaternion(q).translate(mid.x, mid.y, mid.z), c, 'laminate');
      d.rod(top, [top.x, top.y + 0.09, top.z], 0.012, black, 'laminate', 8);
    }
  }
}

// Litter: a paper cup crushed flat and a folded newspaper, on the floor
// and left on a seat, and lidded takeaway cups left standing on the seats.
// [x, y, z, yaw, kind]
const litter = [[35.1, 0, -6.05, 0.7, 'cup'], [-33.68, 0.483, -5.13, 1.75, 'paper'], [13.1, 0, 4.85, 0.3, 'paper'],
  [-2.35, 0, -3.95, 2.6, 'cup'], [-15.4, 0, -5.5, 1.1, 'paper'], [1.17, 0.489, 4.87, 2.9, 'paper'],
  [-3.12, 0.489, -9.35, 0.4, 'standing'], [-2.5, 0.489, -9.39, 1.9, 'standing'], [14.0, 0.489, 4.03, 0, 'standing']];

// A trodden paper cup on its side: a 0.3 mm wall crumpled along creases and
// flattened to about half its height, with a rolled lip at the mouth, a
// printed sleeve and the inside visible through the mouth. Axis along +x.
function crushedCup(seed) {
  const seg = 12, rows = 4, len = 0.095, rb = 0.027, rt = 0.04;
  const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453; return v - Math.floor(v); };
  const crease = Array.from({ length: seg }, (_, j) => 0.8 + 0.32 * hash(j, 1));
  const ring = (i, extra) => Array.from({ length: seg }, (_, j) => {
    const t = i / rows, a = j / seg * Math.PI * 2;
    const r = (rb + (rt - rb) * t) * crease[j] * (0.86 + 0.18 * hash(j, i + 3)) + extra;
    // The tread pushed the upper side down and splayed it sideways, more
    // towards the mouth where the wall is unsupported.
    const squash = 0.62 - 0.14 * t;
    return new THREE.Vector3(t * len - len / 2 + 0.004 * (hash(j, i + 9) - 0.5), Math.sin(a) * r * squash, Math.cos(a) * r * (1.12 + 0.1 * t));
  });
  const shell = (from, to, extra, flip) => {
    const pos = [];
    for (let i = from; i < to; i++) {
      const a = ring(i, extra), b = ring(i + 1, extra);
      for (let j = 0; j < seg; j++) {
        const k = (j + 1) % seg, quad = [a[j], b[j], b[k], a[j], b[k], a[k]];
        for (const v of flip ? [quad[0], quad[2], quad[1], quad[3], quad[5], quad[4]] : quad) pos.push(v.x, v.y, v.z);
      }
    }
    return pos;
  };
  const geo = pos => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  };
  // Base: a recessed disc, seen from outside and from within.
  const base = [], b0 = ring(0, 0), c = new THREE.Vector3(-len / 2 + 0.004, 0, 0);
  for (let j = 0; j < seg; j++) {
    const k = (j + 1) % seg;
    base.push(c.x, c.y, c.z, b0[k].x, b0[k].y, b0[k].z, b0[j].x, b0[j].y, b0[j].z);
    base.push(c.x + 0.001, c.y, c.z, b0[j].x + 0.001, b0[j].y, b0[j].z, b0[k].x + 0.001, b0[k].y, b0[k].z);
  }
  const lip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring(rows, 0.0012), true), seg, 0.0022, 4, true);
  const parts = { paper: mergeGeometries([geo(shell(0, rows, 0, false)), geo(shell(0, rows, -0.0004, true)), geo(base), lip].map(clean)),
    sleeve: geo(shell(1, rows - 1, 0.0012, false)) };
  // Rest the lowest point on the floor.
  let low = Infinity;
  const p = parts.paper.attributes.position;
  for (let i = 0; i < p.count; i++) low = Math.min(low, p.getY(i));
  parts.paper.translate(0, -low, 0);
  parts.sleeve.translate(0, -low, 0);
  return parts;
}

// Newsprint: a front page and an inside page side by side, 2 mm a pixel.
function newsprint() {
  return pattern(256, (c) => {
    const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    rect(0, 0, 256, 256, '#e4dfd3');
    const columns = (x0, y0, y1, n, w, seed) => {
      for (let k = 0; k < n; k++) for (let y = y0; y < y1; y += 3) {
        const end = (Math.sin((y + k * 31 + seed) * 12.9898) * 43758.5453) % 1;
        const short = Math.abs(end) > 0.86 ? 0.4 + 0.4 * Math.abs(end) : 1;
        rect(x0 + k * (w + 3), y, w * short, 1, '#8b8a86');
      }
    };
    // Front page: masthead, rule, headline, photograph, four columns.
    rect(6, 6, 116, 16, '#1a1b1c');
    c.fillStyle = '#e4dfd3'; c.font = 'bold 12px serif'; c.fillText('TIDEWAY EVENING', 10, 18);
    rect(6, 25, 116, 1, '#1a1b1c');
    c.fillStyle = '#1a1b1c'; c.font = 'bold 15px sans-serif'; c.fillText('Night ferry', 6, 43); c.fillText('back on time', 6, 59);
    rect(6, 66, 70, 52, '#77756f'); rect(10, 92, 28, 26, '#4d4c48'); rect(44, 78, 26, 40, '#5f5d58');
    columns(80, 66, 120, 2, 19, 3);
    columns(6, 124, 250, 4, 26, 7);
    // Inside page: a half-page advert and five columns.
    rect(134, 6, 116, 1, '#1a1b1c');
    columns(134, 12, 140, 5, 20, 11);
    rect(134, 146, 116, 104, '#2c5f8a'); rect(140, 152, 104, 30, '#e4dfd3');
    c.fillStyle = '#2c5f8a'; c.font = 'bold 14px sans-serif'; c.fillText('HARBOUR SALE', 146, 172);
  });
}

function litterBits(d, P) {
  const news = P.news ??= P.make(new THREE.MeshStandardMaterial({ map: newsprint(), roughness: 0.85 }), 0.6);
  news.map.wrapS = news.map.wrapT = THREE.ClampToEdgeWrapping;
  litter.forEach(([x, y, z, yaw, kind], n) => {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    if (kind === 'standing') {
      // 12 oz cup in the café's brown sleeve, sip lid on.
      d.add(lathe([[0, 0], [0.028, 0], [0.03, 0.004], [0.041, 0.114], [0.043, 0.117], [0, 0.117]], 14).applyMatrix4(m), 0xf1efe8, 'laminate');
      d.add(lathe([[0.0341, 0.032], [0.0395, 0.088]], 14).applyMatrix4(m), 0x3a2618, 'laminate');
      d.add(lathe([[0.044, 0.113], [0.045, 0.121], [0.039, 0.127], [0.032, 0.129], [0.03, 0.134], [0, 0.135]], 14).applyMatrix4(m), 0xf3f3f1, 'laminate');
      return;
    }
    if (kind === 'cup') {
      const cup = crushedCup(n + 1);
      d.add(cup.paper.applyMatrix4(m), 0xf1efe8, 'laminate');
      d.add(cup.sleeve.applyMatrix4(m), n % 2 ? 0x163a5c : 0xc33b52, 'laminate');
      // Its sip lid came off and lies a hand's width away, tipped up.
      const lid = lathe([[0.046, 0], [0.046, 0.005], [0.041, 0.011], [0.033, 0.011], [0.03, 0.016], [0, 0.017]], 12);
      d.add(lid.rotateX(0.12).translate(0.11, 0.005, 0.07).applyMatrix4(m), 0xf3f3f1, 'laminate');
      d.add(new THREE.BoxGeometry(0.012, 0.002, 0.004).rotateX(0.12).translate(0.11, 0.023, 0.05).applyMatrix4(m), 0x1c1d1f, 'laminate');
    } else {
      // A folded broadsheet dropped flat: the open edge lifts and the inner
      // page fans out a little from under the front page.
      const sheet = (w, h, u0, lift, dx, dz, turn, y0) => {
        const g = new THREE.PlaneGeometry(w, h, 6, 4).rotateX(-halfPi), p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) {
          const u = p.getX(i) / w + 0.5, v = p.getZ(i) / h + 0.5;
          p.setY(i, y0 + lift * u * u + 0.002 * Math.sin(v * 9 + u * 4));
          uv.setXY(i, u0 + uv.getX(i) * 0.5, uv.getY(i));
        }
        g.computeVertexNormals();
        P.add(news, g.rotateY(turn).translate(dx, 0, dz).applyMatrix4(m));
      };
      sheet(0.29, 0.41, 0.5, 0.008, 0.012, 0.01, 0.06, 0.0015);
      sheet(0.3, 0.42, 0, 0.016, 0, 0, 0, 0.003);
    }
  });
}

// Luggage trolleys nested along the walls by two entrances, and two left
// where their last users let go: against a timetable case and in the east
// lobby by the bins. [x, z, yaw, count]
const trolleyBays = [[6.1, -9.42, 0, 3], [-19.43, 7.95, -halfPi, 2], [-5.65, -6.75, 0.35, 1], [33.95, 4.15, -halfPi, 1]];

function trolleys(d) {
  for (const [x0, z0, yaw, n] of trolleyBays) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x0, 0, z0).multiply(new THREE.Matrix4().makeTranslation(i * 0.3, 0, 0));
      const P = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m);
      const rod = (a, b, r = 0.011, c = 0xa7adb0) => d.rod(P(...a), P(...b), r, c, 'metal', 6);
      // A shallow slope lifts each trolley's nose and tray over the
      // next one when they are returned to the bay 300 mm apart.
      const slope = 0.08, railY = u => 0.14 + slope * (0.82 - u);
      for (const e of sides) {
        rod([0, railY(0), e * 0.24], [0.82, railY(0.82), e * 0.24]);
        rod([0.8, 0.14, e * 0.24], [0.86, 0.95, e * 0.27]);
        rod([0.86, 0.95, e * 0.27], [0.95, 1.02, e * 0.27]);
        for (const u of [0.06, 0.74]) {
          d.add(new THREE.BoxGeometry(0.027, railY(u) - 0.06, 0.012).translate(u, (railY(u) + 0.06) / 2, e * 0.24).applyMatrix4(m), 0x8d9397, 'stainless');
          d.add(new THREE.CylinderGeometry(0.06, 0.06, 0.035, 14).rotateX(halfPi).translate(0, 0.06, 0).applyMatrix4(m.clone().multiply(new THREE.Matrix4().makeTranslation(u, 0, e * 0.22))), 0x1c1d1f, 'laminate');
        }
      }
      rod([0.95, 1.02, -0.29], [0.95, 1.02, 0.29], 0.016, 0xc33b52);
      rod([0.84, 0.6, -0.26], [0.84, 0.6, 0.26]);
      rod([0, railY(0), -0.24], [0, railY(0), 0.24]);
      d.add(new THREE.BoxGeometry(0.62, 0.012, 0.47).rotateZ(-Math.atan(slope)).translate(0.38, railY(0.38) + 0.012, 0).applyMatrix4(m), 0x8d9397, 'stainless');
      d.add(new THREE.BoxGeometry(0.03, 0.3, 0.46).translate(0.03, 0.29, 0).rotateZ(-0.1).applyMatrix4(m), 0x8d9397, 'stainless');
    }
  }
}

// ------------------------------------------------------------------ after hours

// The night clean in the east lobby: a ride-on scrubber-dryer parked by
// the end wall at the end of its last pass (its damp trail is in the floor,
// HALL_SCRUB), two wet-floor cones on the trail, and a roll cage of
// flattened cartons in the far corner. In the hall, a cleaner's hi-vis
// vest hangs over a seat back. All of it keeps to the edges, out of the
// routes from the spawns to the doors.
const afterHoursAt = {
  scrubber: [39.55, -10.85, halfPi], cones: [[38.98, -2.7], [39.0, -7.6]],
  cage: [40.05, 11.9, Math.PI], vest: [14, 4, 0],
};
// Footprints of the props people would otherwise walk through, in each
// prop's own frame [x0, x1, z0, z1]: the scrubber's body and its wider
// squeegee, the roll cage, and the two loose trolleys. tideway.js stands
// an invisible clip box 25 mm proud of each, 1.1 m high; cones stay open.
const clipPlace = ([x, z, yaw], [x0, x1, z0, z1]) => {
  const u = (x0 + x1) / 2, v = (z0 + z1) / 2, c = Math.cos(yaw), s = Math.sin(yaw);
  return [x + u * c + v * s, z - u * s + v * c, x1 - x0 + 0.05, z1 - z0 + 0.05, yaw];
};
const trolleyFoot = [-0.02, 0.96, -0.306, 0.306];
export const hallClips = [
  clipPlace(afterHoursAt.scrubber, [-0.63, 0.58, -0.39, 0.39]),
  clipPlace(afterHoursAt.scrubber, [-0.83, -0.61, -0.54, 0.54]),
  clipPlace(afterHoursAt.cage, [-0.36, 0.36, -0.4, 0.4]),
  ...trolleyBays.filter(([, , , n]) => n === 1).map(([x, z, yaw]) => clipPlace([x, z, yaw], trolleyFoot)),
  // The information desk's chairs (infoDesk, declared below).
  ...[[-1.55, -6.17], [1.05, -6.19]].map(([x, z]) => clipPlace([x, z, 0], [-0.31, 0.31, -0.31, 0.31])),
  // Match each receptacle's body height. Leave the umbrella handles free.
  ...lobbyBins.map(([x, z, yaw]) => [x, z, 0.62, 0.36, yaw, 0.94]),
  ...lobbyAccessories.flatMap(({ wx, binZ, standZ }) => [
    [wx, binZ, 0.33, 0.33, 0, 0.74], [wx, standZ, 0.24, 0.24, 0, 0.51],
  ]),
];
function afterHours(d) {
  const local = ([x, z, yaw], y = 0) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
  const kit = m => {
    const add = (g, color, kind = 'laminate') => d.add(g.applyMatrix4(m), color, kind);
    const box = (w, h, dp, x, y, z, color, kind = 'laminate', r = 0) => add((r ? roundBox(w, h, dp, r) : new THREE.BoxGeometry(w, h, dp)).translate(x, y, z), color, kind);
    const wheel = (r, w, x, y, z) => add(new THREE.CylinderGeometry(r, r, w, 14).rotateX(halfPi).translate(x, y, z), rubber);
    const rod = (a, b, r, color, kind = 'stainless') => d.rod(new THREE.Vector3(...a).applyMatrix4(m), new THREE.Vector3(...b).applyMatrix4(m), r, color, kind, 6);
    return { add, box, wheel, rod };
  };

  // Scrubber-dryer, forward along local +x: anthracite chassis and
  // solution tank, yellow recovery tank and steering cowl, a moulded seat,
  // the brush deck underneath and the curved rear squeegee with its hose.
  {
    const { add, box, wheel, rod } = kit(local(afterHoursAt.scrubber));
    const yellow = 0xe0a81c, dark = 0x34383c;
    box(1.12, 0.5, 0.7, -0.06, 0.39, 0, dark, 'powder', 0.06);
    box(0.62, 0.22, 0.68, -0.32, 0.74, 0, yellow, 'laminate', 0.05);
    box(0.3, 0.58, 0.62, 0.43, 0.8, 0, yellow, 'laminate', 0.05);
    box(0.26, 0.03, 0.5, 0.4, 1.1, 0, 0x1b1d20, 'laminate');
    box(0.08, 0.05, 0.002, 0.33, 1.11, 0.12, glow(0x3c8cff, 0.5), 'light');
    box(0.4, 0.09, 0.44, -0.3, 0.895, 0, rubber, 'laminate', 0.04);
    add(roundBox(0.08, 0.3, 0.42, 0.035).rotateZ(-0.2).translate(-0.53, 1.05, 0), rubber);
    rod([0.36, 1.08, 0], [0.26, 1.24, 0], 0.02, 0x1b1d20, 'laminate');
    add(new THREE.TorusGeometry(0.15, 0.014, 6, 18).rotateX(halfPi).rotateZ(0.5).translate(0.25, 1.25, 0), 0x1b1d20);
    // Amber beacon on the cowl, switched off.
    add(new THREE.CylinderGeometry(0.04, 0.045, 0.08, 12).translate(0.5, 1.13, -0.22), 0xb86a12, 'glass');
    wheel(0.12, 0.08, 0.45, 0.12, 0);
    for (const e of sides) wheel(0.15, 0.07, -0.45, 0.15, e * 0.33);
    box(0.52, 0.1, 0.74, 0.08, 0.1, 0, 0x26292c, 'powder');
    for (const e of sides) box(0.5, 0.06, 0.012, 0.08, 0.04, e * 0.375, rubber);
    // Squeegee: a shallow arc of three blades behind the chassis.
    for (const [z, turn] of [[0, 0], [-0.36, 0.35], [0.36, -0.35]]) {
      const x = -0.76 + Math.abs(z) * 0.18;
      add(new THREE.BoxGeometry(0.05, 0.05, 0.36).rotateY(turn).translate(x, 0.06, z), 0x6b7175, 'powder');
      add(new THREE.BoxGeometry(0.012, 0.035, 0.37).rotateY(turn).translate(x - 0.03, 0.018, z), rubber);
    }
    for (const e of sides) rod([-0.62, 0.22, e * 0.2], [-0.74, 0.09, e * 0.24], 0.012, 0x6b7175, 'powder');
    d.pipe([[-0.76, 0.1, 0.05], [-0.8, 0.3, 0.1], [-0.68, 0.52, 0.2], [-0.58, 0.62, 0.24]].map(p => new THREE.Vector3(...p).applyMatrix4(local(afterHoursAt.scrubber))), 0.025, 0x2a2d30, 'laminate', 8, 12);
  }

  // Wet-floor cones: yellow, 0.6 m, on a square foot, two printed bands.
  for (const [x, z] of afterHoursAt.cones) {
    const { add, box } = kit(local([x, z, 0.4]));
    box(0.3, 0.03, 0.3, 0, 0.015, 0, 0xe8c21c, 'laminate', 0.012);
    add(lathe([[0.105, 0.03], [0.1, 0.06], [0.032, 0.56], [0.024, 0.6], [0.03, 0.61], [0, 0.615]], 14), 0xe8c21c);
    for (const y of [0.24, 0.4]) {
      const r0 = 0.1 - (y - 0.06) * 0.136, r1 = 0.1 - (y + 0.06 - 0.06) * 0.136;
      add(lathe([[r0 + 0.0015, y], [r1 + 0.0015, y + 0.06]], 14), 0x1a1b1c);
    }
  }

  // Roll cage: galvanised base on castors, mesh on three sides, stacked
  // with flattened cartons and a few half-folded boxes on top.
  {
    const { add, box, wheel } = kit(local(afterHoursAt.cage));
    const galv = 0x9aa0a3, W = 0.72, D = 0.8, H = 1.7;
    box(W, 0.06, D, 0, 0.17, 0, galv, 'stainless');
    for (const a of sides) for (const b of sides) {
      wheel(0.05, 0.035, a * (W / 2 - 0.06), 0.05, b * (D / 2 - 0.08));
      box(0.04, 0.06, 0.04, a * (W / 2 - 0.06), 0.11, b * (D / 2 - 0.08), galv, 'stainless');
    }
    const mesh = [];
    const wire = (w, h, dp, x, y, z) => mesh.push(new THREE.BoxGeometry(w, h, dp).translate(x, y, z));
    for (const a of sides) {
      // Side panels across local z, the back panel across x.
      for (let i = 0; i <= 5; i++) wire(0.008, H - 0.2, 0.008, a * W / 2, 0.2 + (H - 0.2) / 2, -D / 2 + i * D / 5);
      for (let j = 0; j <= 6; j++) wire(0.008, 0.008, D, a * (W / 2 + 0.008), 0.2 + j * (H - 0.2) / 6, 0);
    }
    for (let i = 1; i < 4; i++) wire(0.008, H - 0.2, 0.008, -W / 2 + i * W / 4, 0.2 + (H - 0.2) / 2, -D / 2);
    for (let j = 0; j <= 6; j++) wire(W, 0.008, 0.008, 0, 0.2 + j * (H - 0.2) / 6, -D / 2 - 0.008);
    add(merge(mesh), galv, 'stainless');
    const kraft = [0xa57c4f, 0x9a7247, 0xb08a5a];
    for (let i = 0; i < 9; i++) {
      // Flattened cartons standing on edge across the cage.
      const h = 0.95 + ((i * 0.37) % 1) * 0.35, dz = -0.3 + i * 0.07;
      box(W - 0.08, h, 0.012, 0.01 * ((i * 5) % 3 - 1), 0.2 + h / 2, dz, kraft[i % 3], 'laminate', 0, );
    }
    add(new THREE.BoxGeometry(0.4, 0.28, 0.32).rotateY(0.3).rotateZ(0.12).translate(0.06, 1.5, 0.22), kraft[2]);
    add(new THREE.BoxGeometry(0.34, 0.06, 0.46).rotateY(-0.2).translate(-0.08, 1.67, -0.05), kraft[0]);
  }

  // Hi-vis vest hung over a seat back: fluorescent yellow cloth folded
  // over the top rail, two reflective bands on each side.
  {
    const m = local(afterHoursAt.vest);
    // Profile over the back (local z, y): front face down to the seat,
    // over the rail, down the back.
    const prof = [[-0.242, 0.64], [-0.252, 0.72], [-0.264, 0.8], [-0.279, 0.875], [-0.29, 0.91], [-0.302, 0.918],
      [-0.316, 0.9], [-0.322, 0.82], [-0.326, 0.72], [-0.33, 0.6]];
    const cols = 6, x0 = -1.26, hw = 0.22, pos = [], idx = [];
    prof.forEach(([z, y], i) => {
      for (let j = 0; j <= cols; j++) {
        const u = j / cols, sag = 0.012 * Math.sin(u * Math.PI) * (i === 0 || i === prof.length - 1 ? 1 : 0.3);
        pos.push(x0 - hw + 2 * hw * u, y - sag, z);
      }
    });
    for (let i = 0; i < prof.length - 1; i++) for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j, b = a + cols + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1);
    }
    const cloth = new THREE.BufferGeometry();
    cloth.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    cloth.setIndex(idx);
    cloth.computeVertexNormals();
    d.add(cloth.applyMatrix4(m), 0xd4ea1e, 'laminate');
    const tape = [];
    for (const [za, ya, zb, yb, out] of [[-0.247, 0.68, -0.256, 0.73, 1], [-0.26, 0.77, -0.27, 0.82, 1], [-0.324, 0.68, -0.326, 0.73, -1], [-0.322, 0.77, -0.322, 0.82, -1]]) {
      const len = Math.hypot(zb - za, yb - ya);
      tape.push(new THREE.PlaneGeometry(2 * hw - 0.02, len).rotateX((out > 0 ? 0 : Math.PI) + Math.atan2(zb - za, yb - ya))
        .translate(x0, (ya + yb) / 2, (za + zb) / 2 + out * 0.004));
    }
    d.add(merge(tape).applyMatrix4(m), 0xc3c8cb, 'laminate');
  }
}

// ------------------------------------------------------------------ exits

// Exterior doorways: axis of the wall, wall centre, opening centre, inward
// direction, width, head height, half wall thickness and door type.
// Parked: surface sliding leaves parked open on the inside face.
// Pocket: leaves run into the wall. At night the operator is on its
// reduced-opening setting, so each framed leaf stands pocketLeaf out of its
// pocket and the 2.8 m doorway clears 2.09 m (doorLeafClips).
const pocketLeaf = 0.36;
const exitDoors = [
  { axis: 'x', c: -20, at: 5.9, inward: 1, w: 3.46, top: 3.65, half: 0.19, type: 'parked' },
  { axis: 'x', c: -20, at: -6.4, inward: 1, w: 2.84, top: 3.15, half: 0.19, type: 'parked' },
  { axis: 'x', c: 20, at: -5.9, inward: -1, w: 3.46, top: 3.65, half: 0.19, type: 'parked' },
  { axis: 'z', c: -10, at: gateOffset, inward: 1, w: 2.8, top: 3.35, half: 0.2, type: 'pocket', canopy: false },
  { axis: 'z', c: -10, at: -15.6, inward: 1, w: 2.8, top: 3.15, half: 0.2, type: 'pocket' },
  { axis: 'z', c: 10, at: -gateOffset, inward: -1, w: 2.8, top: 3.35, half: 0.2, type: 'pocket', canopy: false },
];

// Right-handed basis: X along the wall, Y up, Z into the hall.
function exitMatrix({ axis, c, at, inward }) {
  const n = axis === 'x' ? new THREE.Vector3(inward, 0, 0) : new THREE.Vector3(0, 0, inward);
  const t = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n);
  return new THREE.Matrix4().makeBasis(t, new THREE.Vector3(0, 1, 0), n)
    .setPosition(axis === 'x' ? c : at, 0, axis === 'x' ? at : c);
}

// Exit glazing at night: a darker copy of the shared glass, so the street
// reads as night through it and the lit hall reflects (from the scene
// probe) more strongly. A light dirt film, spray along the bottom rail
// and fingerprints at push height. The shared glass is left untouched.
const exitGlassWear = /* glsl */`
  varying vec3 vExitW;
  float exitHash(vec2 p) {
    uvec2 q = uvec2(ivec2(floor(p)) + 65536);
    uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
    h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u; h ^= h >> 16;
    return float(h >> 8) / 16777216.;
  }
  float exitNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), s = f * f * (3. - 2. * f);
    return mix(mix(exitHash(i), exitHash(i + vec2(1, 0)), s.x), mix(exitHash(i + vec2(0, 1)), exitHash(i + 1.), s.x), s.y);
  }
`;
function exitGlass(level, wet = false) {
  // One material for every door in the hall and the lobbies, and a wet
  // copy for the leaves that close against the weather.
  const key = wet ? 'hallLeafGlass' : 'hallExitGlass';
  if (level[key]) return level[key];
  const m = level[key] = level.mats.get('glass').clone();
  m.name = key;
  m.color.setHex(0x161d21);
  m.opacity = 0.62;
  m.roughness = 0.05;
  m.envMapIntensity = 1;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vExitW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvExitW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + exitGlassWear)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      {
        vec2 sp = vec2(vExitW.x + vExitW.z, vExitW.y);
        float film = exitNoise(sp * vec2(1.3, 2.2));
        float spray = 1. - smoothstep(.1, .8, vExitW.y);
        float hand = smoothstep(.85, 1.05, vExitW.y) * (1. - smoothstep(1.45, 1.7, vExitW.y));
        float prints = smoothstep(.55, .8, exitNoise(sp * 28.) * exitNoise(sp * 9. + 3.) * 2.2) * hand;
        float dirt = clamp(.2 * film + .45 * spray + .8 * prints, 0., 1.);
        roughnessFactor = mix(roughnessFactor, .45, dirt);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.12, .115, .1), .5 * dirt);
        diffuseColor.a = min(1., diffuseColor.a + .16 * dirt);
      }`);
  };
  m.customProgramCacheKey = () => key;
  // The doors mirror the room they are seen from (the hall or lobby probe
  // on the viewer's side). The glass's own specular patch was replaced
  // above, so probeGlass makes the alpha compensation.
  m.userData.glassSpec = false;
  probeGlass(m, { f0: 0.05, strength: 1.1 });
  return wet ? rainGlass(m, { drops: 0.6, runs: 0.5 }) : m;
}

function exits(d, level, quad, P) {
  const glass = exitGlass(level);
  for (const e of exitDoors) {
    const m = exitMatrix(e), { w, top, half } = e;
    const part = (bw, bh, bd, x, y, z, color, kind) =>
      d.add(new THREE.BoxGeometry(bw, bh, bd).translate(x, y, z).applyMatrix4(m), color, kind);
    const pane = (pw, ph, x, y, z, yaw = 0) =>
      level.mesh(glass, new THREE.PlaneGeometry(pw, ph).rotateY(yaw).translate(x, y, z).applyMatrix4(m), { cast: false });
    // Reveal linings, threshold and the inner frame: 60 mm jambs, a
    // transom at 2.65 m and fixed glass in the light above it.
    // The jamb linings have rounded arrises, and the frame stiles are dark
    // anodised: bright square stiles caught the light edge-on as a hard
    // white line down the reveal.
    const round = (bw, bh, bd, x, y, z, r, color, kind) => d.box(0, 0, 0, bw, bh, bd, color, kind, r).translate(x, y, z).applyMatrix4(m);
    for (const k of sides) {
      round(0.02, top, half * 2 + 0.03, k * (w / 2 - 0.01), top / 2, 0, 0.009, alu, 'glass');
      round(0.06, top, 0.1, k * (w / 2 - 0.015), top / 2, half - 0.06, 0.012, 0x3a3f44, 'metal');
    }
    part(w, 0.008, half * 2 + 0.01, 0, top - 0.004, 0, alu, 'glass');
    part(w - 0.09, 0.1, 0.1, 0, 2.7, half - 0.06, alu, 'glass');
    part(0.05, top - 2.75, 0.08, 0, (top + 2.75) / 2, half - 0.06, alu, 'glass');
    pane(w - 0.12, top - 2.76, 0, (top + 2.75) / 2, half - 0.06);
    part(w, 0.005, half * 2, 0, 0.0135, 0, stainless, 'glass');
    for (let i = -10; i <= 10; i++) part(0.004, 0.002, half * 2 - 0.02, i * w / 22, 0.0165, 0, 0x5a6064, 'glass');
    if (e.type === 'parked') {
      // Operator header spanning the opening and both parked leaves.
      const leaf = w / 2 + 0.04, z = half + 0.024;
      part(w * 2 + 0.16, 0.2, 0.15, 0, 2.75, half + 0.075, alu, 'glass');
      part(w * 2 + 0.16, 0.012, 0.004, 0, 2.66, half + 0.152, 0x50565a, 'glass');
      for (const k of sides) part(0.012, 0.204, 0.154, k * (w + 0.086), 2.75, half + 0.075, anodised, 'laminate');
      part(0.14, 0.05, 0.07, 0, 2.625, half + 0.12, black, 'laminate');
      part(0.012, 0.012, 0.004, 0.03, 2.62, half + 0.157, glow(0x3cff6a, 2), 'light');
      for (const k of sides) {
        const cx = k * (w / 2 - 0.04 + leaf / 2);
        part(leaf - 0.1, 0.08, 0.04, cx, 2.59, z, alu, 'glass');
        part(leaf - 0.1, 0.12, 0.04, cx, 0.075, z, alu, 'glass');
        for (const j of sides) part(0.05, 2.62, 0.04, cx + j * (leaf / 2 - 0.025), 1.325, z, alu, 'glass');
        part(0.012, 2.6, 0.042, cx - k * (leaf / 2 + 0.006), 1.325, z, rubber, 'laminate');
        pane(leaf - 0.1, 2.43, cx, 1.39, z);
        // Manifestation at both heights (TidewayArtwork glassMarks).
        marksFor(level).pane(m, cx, leaf - 0.1, { z });
        part(0.012, 0.004, 0.06, cx, 0.012, z, 0x2a2d30, 'laminate');
        quad('door', 0.24, 0.045, m.clone().multiply(new THREE.Matrix4().makeTranslation(cx, 1.62, z + 0.007)), { lit: false });
      }
    } else {
      // Pocket leaves on the reduced-opening setting: a framed glass leaf
      // out of each pocket (leading stile with its brush seal, top and
      // bottom rails, the label at push height), sliding behind the dark
      // frame stile. The operator box is tucked into the reveal under the
      // transom.
      const zl = half - 0.06;
      for (const k of sides) {
        const x0 = k * (w / 2 - 0.045 - pocketLeaf), cx = k * (w / 2 - 0.045 - pocketLeaf / 2);
        part(0.05, 2.47, 0.05, x0 + k * 0.025, 1.255, zl, alu, 'glass');
        part(0.008, 2.45, 0.03, x0 - k * 0.004, 1.255, zl, rubber, 'laminate');
        part(pocketLeaf - 0.05, 0.08, 0.04, cx + k * 0.025, 2.45, zl, alu, 'glass');
        part(pocketLeaf - 0.05, 0.12, 0.04, cx + k * 0.025, 0.08, zl, alu, 'glass');
        pane(pocketLeaf - 0.05, 2.27, cx + k * 0.025, 1.275, zl);
        marksFor(level).pane(m, cx + k * 0.025, pocketLeaf - 0.05, { z: zl, logos: false });
        quad('door', 0.2, 0.0375, m.clone().multiply(new THREE.Matrix4().makeTranslation(cx + k * 0.025, 1.3, zl + 0.004)), { lit: false });
      }
      part(w - 0.02, 0.16, 0.18, 0, 2.57, half - 0.06, alu, 'glass');
      part(0.14, 0.04, 0.06, 0, 2.47, half - 0.02, black, 'laminate');
    }
    // Exit sign above the head on the inside face.
    const sy = top + (e.w > 3 ? 0.12 : 0.15);
    // The clear way is straight through the opening. Keep the figure
    // and upward arrow on the approach side of the header.
    part(0.4, 0.19, 0.05, 0, sy, half + 0.025, 0xe9eded, 'laminate');
    quad('exitDoor', 0.37, 0.159, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, sy, half + 0.0505)));
    // Entrance matting: 2.5 m of aluminium profiles on a dark textile base.
    const mw = w + 0.1, md = 2.5;
    P.add(P.mat, uvPlane(mw - 0.06, md - 0.06, 0.4, 0.032).rotateX(-halfPi).translate(0, 0.0138, half + md / 2 + 0.02).applyMatrix4(m));
    const frame = [];
    for (const k of sides) {
      frame.push(new THREE.PlaneGeometry(0.03, md).rotateX(-halfPi).translate(k * (mw / 2 - 0.015), 0.0142, half + md / 2 + 0.02));
      frame.push(new THREE.PlaneGeometry(mw - 0.06, 0.03).rotateX(-halfPi).translate(0, 0.0142, half + md / 2 + 0.02 + k * (md / 2 - 0.015)));
    }
    d.add(merge(frame).applyMatrix4(m), 0x9ca2a6, 'stainless');
    // Slot drain outside the threshold, in the rain.
    const drain = [];
    for (let i = 0; i < 40; i++) drain.push(new THREE.PlaneGeometry(0.004, 0.09).rotateX(-halfPi).translate(-(w + 0.6) / 2 + (i + 0.5) * (w + 0.6) / 40, 0.0175, -half - 0.35));
    d.add(merge(drain).applyMatrix4(m), 0x9ca2a6, 'glass');
    d.add(new THREE.PlaneGeometry(w + 0.62, 0.12).rotateX(-halfPi).translate(0, 0.0168, -half - 0.35).applyMatrix4(m), 0x0e0f10, 'laminate');
    if (e.canopy !== false) canopy(d, level, m, e);
  }
}

// Running-man exit box, 400 x 200 mm: white housing, lit green face.
// `m` places it with its back on the local z = 0 plane, facing +z.
function exitBox(d, quad, m, depth = 0.06) {
  d.add(new THREE.BoxGeometry(0.4, 0.2, depth).translate(0, 0, depth / 2).applyMatrix4(m), 0xe9ecec, 'laminate');
  d.add(new THREE.PlaneGeometry(0.384, 0.184).translate(0, 0, depth + 0.001).applyMatrix4(m), glow(0x0e9a48, 0.9), 'light');
  quad('exitDoor', 0.37, 0.159, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, depth + 0.002)));
}

// Lobby entrances. A draught-lobby frame stands in each 4 m opening (50 mm
// jambs, a transom at 2.7 m and fixed glass above it), and four glass leaves
// on the lobby face, two telescoping either side under one operator header.
// Fully open they would park beside the opening (from); at night the doors
// run on their reduced (winter) opening, so the fast leaf stops 1.27 m from
// the centre and the slow one 1.68 m: 2.54 m clear (doorLeafClips). The
// leaves clear the door casings and stand under 50 mm proud of the wall.
const lobbyEntrances = sides.flatMap(s => sides.map(k => ({ axis: 'x', c: 33 * s, at: 9 * k, inward: s, w: 4, top: 3.65, half: 0.25 })));
const lobbyLeaf = { from: 2.11, width: 1.1, tracks: [0.02, 0.039], thick: 0.014, top: 2.63, at: [1.68, 1.27] };

// Collision for the leaves that stand in a doorway: [x, z, w, d] world
// boxes, one per side of each pocket exit and lobby entrance. Built in
// tideway.js as glass (they stop shots, as the curtain wall does).
export const doorLeafClips = [
  ...exitDoors.filter(e => e.type === 'pocket').map(e => [e, e.w / 2 - 0.045 - pocketLeaf, e.w / 2 - 0.02, e.half - 0.06, 0.06]),
  ...lobbyEntrances.map(e => [e, lobbyLeaf.at[1], e.w / 2, e.half + 0.03, 0.06]),
].flatMap(([e, a, b, z, t]) => sides.map(k => {
  const m = exitMatrix(e), p = new THREE.Vector3(k * (a + b) / 2, 0, z).applyMatrix4(m);
  return e.axis === 'x' ? [p.x, p.z, t, b - a] : [p.x, p.z, b - a, t];
}));
function lobbyDoors(d, level, quad) {
  const glass = exitGlass(level), wet = exitGlass(level, true);
  for (const e of lobbyEntrances) {
    const m = exitMatrix(e), { w, top, half } = e;
    const part = (bw, bh, bd, x, y, z, color, kind) =>
      d.add(new THREE.BoxGeometry(bw, bh, bd).translate(x, y, z).applyMatrix4(m), color, kind);
    const pane = (pw, ph, x, y, z, mat = glass) =>
      level.mesh(mat, new THREE.PlaneGeometry(pw, ph).translate(x, y, z).applyMatrix4(m), { cast: false });
    // Frame in the reveal, 60 mm back from the lobby face.
    const fz = half - 0.06;
    for (const j of sides) part(0.05, top, 0.1, j * (w / 2 - 0.015), top / 2, fz, alu, 'glass');
    part(w - 0.08, 0.1, 0.1, 0, 2.7, fz, alu, 'glass');
    for (const x of [-w / 4, 0, w / 4]) part(0.05, top - 2.75, 0.08, x, (top + 2.75) / 2, fz, alu, 'glass');
    for (const x of [-3 * w / 8, -w / 8, w / 8, 3 * w / 8]) pane(w / 4 - 0.05, top - 2.76, x, (top + 2.75) / 2, fz);
    // Operator header over the opening and both parked stacks: a 150 mm
    // brushed stainless box with its access-cover joint along the foot,
    // and the radar sensor with its green status LED under the middle.
    const span = 2 * (lobbyLeaf.from + lobbyLeaf.width + 0.05), hy = lobbyLeaf.top + 0.085;
    part(span, 0.15, 0.15, 0, hy, half + 0.075, 0xb9bec2, 'stainless');
    part(span, 0.006, 0.002, 0, lobbyLeaf.top + 0.03, half + 0.151, 0x2a2d30, 'laminate');
    for (const j of sides) part(0.008, 0.152, 0.152, j * (span / 2 + 0.004), hy, half + 0.075, anodised, 'laminate');
    part(0.14, 0.05, 0.07, 0, lobbyLeaf.top - 0.016, half + 0.115, black, 'laminate');
    part(0.012, 0.012, 0.004, 0.03, lobbyLeaf.top - 0.03, half + 0.1515, glow(0x3cff6a, 2), 'light');
    // The exit sign stands on the header, centred over the opening.
    exitBox(d, quad, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, lobbyLeaf.top + 0.275, half + 0.05)));
    for (const j of sides) part(0.02, 0.016, 0.05, j * 0.14, lobbyLeaf.top + 0.168, half + 0.075, alu, 'glass');
    for (const j of sides) {
      lobbyLeaf.tracks.forEach((off, t) => {
        // The outer (fast) leaf leads; the slow one shows its edge 410 mm
        // behind it, so each side reads as a telescoping pair.
        const a = lobbyLeaf.at[t], cx = j * (a + lobbyLeaf.width / 2), z = half + off, lead = j * (a + 0.016);
        const h = lobbyLeaf.top, L = lobbyLeaf.width;
        part(L - 0.064, 0.1, lobbyLeaf.thick + 0.004, cx, 0.062, z, alu, 'glass');
        part(L - 0.064, 0.05, lobbyLeaf.thick + 0.004, cx, h - 0.025, z, alu, 'glass');
        part(0.032, h - 0.012, lobbyLeaf.thick + 0.004, lead, h / 2 + 0.006, z, alu, 'glass');
        part(0.032, h - 0.012, lobbyLeaf.thick + 0.004, j * (a + L - 0.016), h / 2 + 0.006, z, alu, 'glass');
        part(0.006, h - 0.04, lobbyLeaf.thick + 0.002, lead - j * 0.014, h / 2, z, rubber, 'laminate');
        // The outer leaf of each stack closes against the weather and
        // carries the rain in with it.
        pane(L - 0.044, h - 0.13, cx, (h + 0.112) / 2, z, t === 1 ? wet : glass);
        // The manifestation bands (0.85 to 1 m and 1.4 to 1.6 m) carry the
        // frosted logos and dashes (TidewayArtwork); the label sits between.
        marksFor(level).pane(m, cx, L - 0.044, { z });
        if (t === 1) quad('door', 0.24, 0.045, m.clone().multiply(new THREE.Matrix4().makeTranslation(cx, 1.2, z + lobbyLeaf.thick / 2 + 0.002)), { lit: false });
      });
      // Floor guide at the end of the stack.
      part(0.06, 0.02, 0.045, j * (lobbyLeaf.from + lobbyLeaf.width + 0.06), 0.01, half + 0.026, stainless, 'glass');
    }
  }
}

// Cantilevered entrance canopy: tapered steel outriggers on base plates,
// tie rods back to the wall, laminated glass on aluminium bars, a gutter
// fascia and two downlights.
function canopy(d, level, m, { w, top, half }) {
  const y0 = top + 0.15, reach = 1.8, span = w + 1.3;
  const part = (bw, bh, bd, x, y, z, color, kind, rx = 0) =>
    d.add(new THREE.BoxGeometry(bw, bh, bd).rotateX(rx).translate(x, y, z).applyMatrix4(m), color, kind);
  const taper = Math.atan2(0.16, reach);
  for (const k of sides) {
    const x = k * (span / 2 - 0.05);
    const web = new THREE.Shape([[0, -0.26], [reach, -0.1], [reach, -0.012], [0, -0.012]].map(([a, b]) => new THREE.Vector2(a, b)));
    const g = new THREE.ExtrudeGeometry(web, { depth: 0.012, bevelEnabled: false }).rotateY(halfPi)
      .translate(x - 0.006, y0, -half);
    d.add(g.applyMatrix4(m), 0x4a4f53, 'enamel');
    part(0.1, 0.012, reach, x, y0 - 0.006, -half - reach / 2, 0x4a4f53, 'enamel');
    part(0.1, 0.012, reach + 0.01, x, y0 - 0.18 - 0.006, -half - reach / 2, 0x4a4f53, 'enamel', taper);
    part(0.22, 0.42, 0.016, x, y0 - 0.14, -half - 0.008, 0x4a4f53, 'enamel');
    for (const a of sides) for (const b of [-0.3, 0.02]) {
      d.add(hexHead(0.012, 0.01).rotateX(-halfPi).translate(x + a * 0.075, y0 + b, -half - 0.016).applyMatrix4(m), 0x9a9c98, 'metal');
    }
    // Tie rod with forked ends.
    const a = new THREE.Vector3(x, y0 + 1.1, -half - 0.05).applyMatrix4(m);
    const b = new THREE.Vector3(x, y0 + 0.02, -half - reach + 0.12).applyMatrix4(m);
    d.rod(a, b, 0.011, 0x9aa0a4, 'glass', 8);
    part(0.05, 0.12, 0.06, x, y0 + 1.1, -half - 0.03, 0x4a4f53, 'enamel');
  }
  // Glass and its bars: the glass is real transparent glazing.
  const glazing = new THREE.PlaneGeometry(span, reach + 0.05).rotateX(-halfPi).translate(0, y0 + 0.03, -half - reach / 2)
    .applyMatrix4(m);
  level.mesh(hallGlass(level), glazing, { cast: false });
  for (let i = 0; i <= 4; i++) part(0.04, 0.03, reach - 0.02, -span / 2 + i * span / 4, y0 + 0.012, -half - (reach - 0.02) / 2, alu, 'glass');
  part(span + 0.04, 0.14, 0.08, 0, y0 - 0.02, -half - reach - 0.02, alu, 'glass');
  part(span + 0.04, 0.04, 0.04, 0, y0 + 0.07, -half - 0.02, alu, 'glass');
  for (const k of sides) {
    const x = k * w * 0.22;
    part(0.18, 0.03, 0.18, x, y0 - 0.06, -half - 0.9, alu, 'glass');
    d.add(new THREE.CircleGeometry(0.06, 16).rotateX(halfPi).translate(x, y0 - 0.076, -half - 0.9).applyMatrix4(m), glow(0xfff1dc, 2.2), 'light');
  }
  // Rain leaves the gutter fascia's lip and the glass along both ends.
  const front = -half - reach - 0.06, end = span / 2 + 0.02;
  const at = (x, z) => new THREE.Vector3(x, 0, z).applyMatrix4(m);
  const mid = at(0, -half - reach / 2);
  dripEdge(level, at(-end, front), at(end, front), y0 - 0.09, mid);
  for (const k of sides) dripEdge(level, at(k * end, -half - 0.05), at(k * end, front), y0 + 0.005, mid);
}

// One drip line per outer canopy edge ([x0, z0, x1, z1, y], world metres).
// Weather lets drops fall on the side at (-dz, dx) of the line first, so
// each line is ordered with that side away from the canopy's middle.
function dripEdge(level, a, b, y, mid) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const out = -dz * ((a.x + b.x) / 2 - mid.x) + dx * ((a.z + b.z) / 2 - mid.z);
  const [p, q] = out >= 0 ? [a, b] : [b, a];
  (level.dripLines ??= []).push([p.x, p.z, q.x, q.z, y]);
}

// ------------------------------------------------------------------ counters

// Ticket counters, as at the Helsinki and Tallinn terminals: a laminated
// glass screen from the worktop to 2.2 m in a stainless frame, numbered
// windows, speak-through grilles and deal trays under the glass.
function counterScreen(d, level, quad, svc, { x, glass, face, desks, bay }) {
  const n = desks.length, w = n*bay, y0 = 1.18, top = 2.2;
  const m = faceMatrix(x, 0, glass, face > 0 ? 0 : Math.PI);
  const at = (x, y, zz) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, zz));
  const add = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
  const part = (bw, bh, bd, x, y, zz, color, kind) => add(new THREE.BoxGeometry(bw, bh, bd).translate(x, y, zz), color, kind);
  const sill = y0 + 0.147, mid = (top+sill)/2, height = top-sill;
  part(w, 0.04, 0.05, 0, top + 0.02, 0, stainless, 'glass');
  for (let i = 0; i <= n; i++) part(0.06, top-y0, 0.05, -w/2 + i*bay, (top+y0)/2, 0, stainless, 'glass');
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + (i + 0.5) * bay;
    const span = bay - 0.06, cheek = (span-0.488)/2;
    level.mesh(serviceGlass(level), new THREE.PlaneGeometry(span, height)
      .translate(cx, mid, 0).applyMatrix4(m), { cast: false });
    for (const k of sides) {
      // Full-height shoe each side of the opening. Recess the black
      // compression seals inside the steel channel on all four edges.
      part(cheek, 0.147, 0.041, cx+k*(span-cheek)/2, y0+0.0735, 0, alu, 'stainless');
      part(0.011, height, 0.016, cx+k*(span-0.011)/2, mid, 0, black, 'laminate');
      part(span-0.022, 0.011, 0.016, cx, mid+k*(height-0.011)/2, 0, black, 'laminate');
    }
    // Deal tray through the shoe: a dished trough and its dark slot.
    // The front edge rises into a stainless surround below the grille.
    for (const side of sides) part(0.038, 0.138, 0.073, cx + side * 0.225, y0 + 0.078, 0, alu, 'stainless');
    part(0.412, 0.028, 0.073, cx, y0 + 0.133, 0, alu, 'stainless');
    part(0.412, 0.023, 0.073, cx, y0 + 0.02, 0, alu, 'stainless');
    part(0.442, 0.009, 0.108, cx, y0 + 0.115, 0, stainless, 'glass');
    part(0.422, 0.006, 0.114, cx, y0 + 0.034, 0, alu, 'glass');
    part(0.4, 0.008, 0.408, cx, y0 + 0.004, 0, stainless, 'glass');
    for (const k of sides) part(0.4, 0.022, 0.006, cx, y0 + 0.011, k * 0.207, stainless, 'glass');
    // Speak-through grille: a perforated disc in a turned stainless ring,
    // on both faces of the glass.
    for (const k of sides) {
      const r = new THREE.Matrix4().makeRotationY(k > 0 ? 0 : Math.PI).setPosition(cx, 1.69, k * 0.004);
      svc('bezel', 0.136, 0.007, m.clone().multiply(r));
      svc('speaker', 0.128, 0.128, m.clone().multiply(r));
    }
    quad('speak', 0.15, 0.056, at(cx, 1.58, 0.004), { lit: false });
    quad('win' + (i + 1), 0.13, 0.13, at(cx - bay / 2 + 0.15, 2.05, 0.004), { lit: false });
    if (i === 0) quad('loop', 0.075, 0.075, at(cx + 0.21, 1.62, 0.004), { lit: false });
  }
}

// Retractable belt posts in front of the ticket kiosk: weighted turned
// bases, polished poles and navy belts. Visual only, like the real thing
// they are moved around, so they carry no collider.
function queueLane(d) {
  beltLine(d, [5.1, 6.2, 7.3, 8.4, 9.5].map(x => [x, -4.32]));
  // Closed for the night: the end post's belt is pulled across the lane
  // mouth and clipped to the counter.
  beltSpan(d, [9.5, -4.32], [9.5, -5.26], 0.01);
}

// Linear wall-washers under the long fascias replace the bare light bands:
// an aluminium channel and opal diffuser in runs between the posts.
function wallWashers(d) {
  const stops = [...platformPosts.map(x => [x - 0.27, x + 0.27]), [-11.88, -11.52], [11.52, 11.88]].sort((a, b) => a[0] - b[0]);
  const runs = [];
  let from = -19.81;
  for (const [a, b] of stops) { if (a - from > 1) runs.push([from + 0.08, a - 0.08]); from = Math.max(from, b); }
  runs.push([from + 0.08, 19.73]);
  for (const s of sides) {
    const z = s * 9.62, tint = s > 0 ? 0xffdcb8 : 0xdcebff;
    for (const [a, b] of runs) {
      const len = b - a, pieces = Math.max(1, Math.round(len / 3)), step = len / pieces;
      for (let p = 0; p < pieces; p++) {
        const cx = a + (p + 0.5) * step;
        d.box(cx, 4.79, z, step - 0.01, 0.06, 0.09, alu, 'glass');
        d.box(cx, 4.758, z - s * 0.008, step - 0.05, 0.006, 0.05, glow(tint, 1.5), 'light');
        // A cove uplight on top washes the low edge of the deck, about a
        // fifth of the fitting's light.
        d.add(new THREE.PlaneGeometry(step - 0.06, 0.035).rotateX(-halfPi).translate(cx, 4.8205, z + s * 0.01), glow(0xffe2c4, 14), 'light');
      }
      for (const k of [a, b]) d.box(k, 4.79, z, 0.012, 0.066, 0.096, anodised, 'laminate');
    }
  }
}

// Ticket kiosk hood: recessed downlights in the soffit. The café has its
// own timber ceiling below the hood.
function kioskLights(d) {
  {
    const x = 7.3, z = -6.32;
    for (let i = -2; i <= 2; i++) for (const v of [-0.55, 0.55]) {
      d.add(new THREE.RingGeometry(0.055, 0.075, 16).rotateX(halfPi).translate(x + i * 1.1, 3.157, z + v), alu, 'glass');
      d.add(new THREE.CircleGeometry(0.055, 16).rotateX(halfPi).translate(x + i * 1.1, 3.156, z + v), glow(0xfff1dc, 2), 'light');
    }
  }
}

// ------------------------------------------------------------------ fittings

// Semi-recessed extinguisher cabinets: 40 mm proud of the lining, so they do
// not narrow the walkway. The extinguisher is squashed into the depth.
// The quay wall's cabinet and camera sit on the post casing beside the
// glazed bay (quayGlazing).
const extinguishers = [[0.6, -9.723, 0], [2.2, 9.788, Math.PI], [11.508, -1.75, -halfPi], [-11.508, 2.6, halfPi]];

function fireCabinets(d, level, quad) {
  // The cabinet reads as a 180 mm recess: a dark interior and a full-round
  // extinguisher. The body is pressed into the 42 mm box but keeps the
  // normals of the round cylinder, so it still shades as one.
  const round = lathe([[0, 0], [0.068, 0], [0.074, 0.012], [0.074, 0.4], [0.068, 0.43], [0.052, 0.46], [0.03, 0.475],
    [0.02, 0.49], [0.02, 0.52], [0, 0.52]], 18);
  const normals = round.attributes.normal.clone();
  const body = round.scale(1, 1, 0.26);
  body.setAttribute('normal', normals);
  for (const [x, z, yaw] of extinguishers) {
    const m = faceMatrix(x, 0, z, yaw);
    const add = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
    const part = (bw, bh, bd, px, py, pz, color, kind) => add(new THREE.BoxGeometry(bw, bh, bd).translate(px, py, pz), color, kind);
    const cy = 1.15, cw = 0.44, ch = 0.8;
    part(cw - 0.05, ch - 0.05, 0.004, 0, cy, 0.002, 0x1f2224, 'laminate');
    for (const k of sides) {
      part(0.025, ch, 0.042, k * (cw / 2 - 0.0125), cy, 0.021, stainless, 'glass');
      part(cw - 0.05, 0.025, 0.042, 0, cy + k * (ch / 2 - 0.0125), 0.021, stainless, 'glass');
      // Inner reveals fade from the frame into the shadow.
      part(0.004, ch - 0.05, 0.03, k * (cw / 2 - 0.027), cy, 0.02, 0x55595c, 'laminate');
      part(cw - 0.058, 0.004, 0.03, 0, cy + k * (ch / 2 - 0.027), 0.02, 0x55595c, 'laminate');
    }
    add(body.clone().translate(0, cy - 0.35, 0.021), 0xb3221f, 'enamel');
    part(0.07, 0.04, 0.026, 0, cy + 0.2, 0.021, 0xc4c9cd, 'glass');
    part(0.12, 0.012, 0.012, 0.03, cy + 0.235, 0.024, black, 'laminate');
    part(0.08, 0.13, 0.002, 0, cy - 0.1, 0.0405, 0xf1f2ee, 'laminate');
    d.pipe([[0.035, cy + 0.19, 0.03], [0.09, cy + 0.12, 0.032], [0.095, cy - 0.2, 0.032], [0.08, cy - 0.27, 0.03]]
      .map(p => new THREE.Vector3(...p).applyMatrix4(m)), 0.009, black, 'laminate', 6, 8);
    level.mesh(hallGlass(level), new THREE.PlaneGeometry(cw - 0.06, ch - 0.06).translate(0, cy, 0.04).applyMatrix4(m), { cast: false });
    part(0.22, 0.22, 0.004, 0, cy + ch / 2 + 0.2, 0.002, white, 'laminate');
    quad('fire', 0.2, 0.2, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, cy + ch / 2 + 0.2, 0.0045)), { lit: false });
  }
}

// Wall-arm CCTV domes above head height, each with a notice below it.
const cameras = [[0.6, -9.723, 0], [3.6, 9.788, Math.PI], [11.508, -4.6, -halfPi], [-11.508, 4.6, halfPi],
  [19.798, -2, -halfPi], [-19.798, 2, halfPi]];

function cctv(d, quad) {
  const cap = lathe([[0.07, -0.05], [0.075, -0.03], [0.066, 0], [0.03, 0.018], [0.022, 0.05], [0, 0.05]], 18);
  const dome = new THREE.SphereGeometry(0.064, 18, 6, 0, Math.PI * 2, halfPi, halfPi);
  for (const [x, z, yaw] of cameras) {
    const m = faceMatrix(x, 3.9, z, yaw);
    const add = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
    add(new THREE.BoxGeometry(0.11, 0.15, 0.012).translate(0, 0, 0.006), white, 'laminate');
    add(new THREE.CylinderGeometry(0.02, 0.024, 0.26, 10).rotateX(halfPi).translate(0, 0, 0.14), white, 'laminate');
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.06, 10).translate(0, 0.02, 0.27), white, 'laminate');
    add(cap.clone().translate(0, -0.01, 0.27), white, 'laminate');
    add(dome.clone().translate(0, -0.06, 0.27), 0x111417, 'glass');
    quad('cctv', 0.24, 0.09, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.55, 0.003)), { lit: false });
    add(new THREE.BoxGeometry(0.25, 0.1, 0.003).translate(0, -0.55, 0.0014), white, 'laminate');
  }
}

// Ceiling CCTV indoors: pendant domes on drop rods from the truss chords
// over the counters, the gate and the café, and a dome inside each lobby
// door.
const hallDomes = [[8, -3.9], [-8, 3.9], [-4, -6.2], [4, 6.2]];
function domes(d) {
  const dome = new THREE.SphereGeometry(0.075, 12, 4, 0, Math.PI * 2, halfPi, halfPi);
  const housing = lathe([[0, 0], [0.06, 0], [0.084, -0.02], [0.082, -0.045], [0, -0.045]], 12);
  for (const [x, z] of hallDomes) {
    const chord = 6.03 - 0.099 * Math.abs(z), y = 4.4;
    d.rod([x, chord - 0.06, z], [x, y, z], 0.014, white, 'laminate', 8);
    d.add(housing.clone().translate(x, y, z), white, 'laminate');
    d.add(dome.clone().translate(x, y - 0.045, z), 0x111417, 'glass');
  }
  for (const s of sides) for (const k of sides) {
    const x = 34.0 * s, z = 7.6 * k, y = lobby.ceiling;
    d.add(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 12, 1, true).translate(x, y - 0.01, z), white, 'laminate');
    d.add(dome.clone().translate(x, y - 0.02, z), 0x111417, 'glass');
  }
}

// Each concrete portal has a separate notice on either side. The lobby
// end walls carry only the service information for that entrance.
function notices(d, svc) {
  const plate = (id, w, h, m) => {
    d.add(new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.003).translate(0, 0, 0.0015).applyMatrix4(m), 0xe3e6e6, 'laminate');
    svc(id, w, h, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0032)));
  };
  for (const s of sides) {
    const z = 1.4 * s;
    plate('noSmoke', 0.15, 0.2, faceMatrix(s * 11.49, 1.55, z, -s * halfPi));
    plate('luggage', 0.3, 0.24, faceMatrix(s * 11.91, 1.55, z, s * halfPi));
  }
}

// A cleaner's trolley left in the closed gate room, behind the glazing:
// a yellow chassis on castors, mop bucket and wringer at one end, shelves
// of supplies over a bin bag at the other.
function cleanerCart(d) {
  const m = shopMatrix(shopUnits.find(u => u[4] === 'gate')).multiply(new THREE.Matrix4().makeRotationY(0.12).setPosition(2.4, 0, -0.75));
  const add = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
  const box = (w, h, dp, x, y, z, color, kind = 'laminate', r = 0) => add((r ? roundBox(w, h, dp, r) : new THREE.BoxGeometry(w, h, dp)).translate(x, y, z), color, kind);
  const yellow = 0xe8c21c, grey = 0x6b7175;
  box(0.92, 0.05, 0.46, 0, 0.12, 0, yellow);
  for (const a of sides) for (const b of sides) {
    add(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 8).rotateX(halfPi).translate(a * 0.38, 0.035, b * 0.17), rubber, 'laminate');
    box(0.03, 0.06, 0.03, a * 0.38, 0.08, b * 0.17, grey, 'stainless');
  }
  for (const b of sides) for (const x of [0.11, 0.45]) d.rod(new THREE.Vector3(x, 0.14, b * 0.2).applyMatrix4(m), new THREE.Vector3(x, 1.02, b * 0.2).applyMatrix4(m), 0.011, grey, 'stainless', 6);
  box(0.38, 0.04, 0.46, 0.28, 1.0, 0, yellow);
  box(0.38, 0.035, 0.46, 0.28, 0.64, 0, yellow);
  add(lathe([[0, 0], [0.15, 0], [0.17, 0.2], [0.16, 0.42], [0.12, 0.45], [0, 0.45]], 10).translate(0.28, 0.15, 0), 0x101112, 'laminate');
  [0x3ea4d8, 0xf2c21b, 0x7cc35a].forEach((col, i) => {
    add(new THREE.CylinderGeometry(0.03, 0.033, 0.17, 10).translate(0.18 + i * 0.1, 1.105, -0.1), col, 'enamel');
    box(0.025, 0.045, 0.055, 0.18 + i * 0.1, 1.21, -0.11, white, 'laminate');
  });
  for (let i = 0; i < 3; i++) add(new THREE.CylinderGeometry(0.052, 0.052, 0.1, 10).translate(0.18 + i * 0.1, 0.71, 0.1), 0xf4f4ef, 'laminate');
  box(0.42, 0.28, 0.36, -0.22, 0.29, 0, 0x1a5aa8, 'laminate', 0.03);
  box(0.36, 0.004, 0.3, -0.22, 0.4, 0, 0x2a3a40, 'glass');
  box(0.2, 0.18, 0.14, -0.24, 0.5, -0.06, grey, 'powder');
  d.rod(new THREE.Vector3(-0.3, 0.58, -0.06).applyMatrix4(m), new THREE.Vector3(-0.42, 0.98, -0.08).applyMatrix4(m), 0.012, grey, 'stainless', 6);
  box(0.17, 0.07, 0.12, -0.16, 0.42, 0.08, 0xb8b2a2, 'laminate');
  d.rod(new THREE.Vector3(-0.16, 0.44, 0.08).applyMatrix4(m), new THREE.Vector3(-0.06, 1.48, 0.15).applyMatrix4(m), 0.012, 0xa7adb0, 'stainless', 6);
}

// Projector loudspeakers on the truss bottom chords, aimed into the hall.
function speakers(d) {
  const up = new THREE.Vector3(0, 1, 0);
  for (const x of [-16, -8, 8, 16]) for (const s of sides) {
    const z = s * 2.3, chord = 6.03 - 0.099 * 2.3 - 0.09, y = chord - 0.2;
    const aim = new THREE.Vector3(0, -0.6, -0.8 * s).normalize();
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromUnitVectors(up, aim), new THREE.Vector3(1, 1, 1));
    d.add(lathe([[0, -0.11], [0.072, -0.11], [0.078, -0.09], [0.078, 0.08], [0.06, 0.11], [0, 0.11]], 16).applyMatrix4(m), white, 'laminate');
    d.add(new THREE.CircleGeometry(0.066, 16).rotateX(-halfPi).translate(0, 0.111, 0).applyMatrix4(m), 0x2b2e31, 'laminate');
    d.rod([x - 0.09, chord, z], [x - 0.09, y, z], 0.008, white, 'laminate', 6);
    d.rod([x + 0.09, chord, z], [x + 0.09, y, z], 0.008, white, 'laminate', 6);
    d.rod([x - 0.09, y, z], [x + 0.09, y, z], 0.008, white, 'laminate', 6);
    d.box(x, chord + 0.004, z, 0.24, 0.008, 0.08, white, 'laminate');
  }
}

// Each check-in pylon end carries a built-in recycling unit (three doors
// with finger pulls, pictogram labels and brush-flap apertures) and a
// charging panel with USB-A, USB-C and a recessed mains socket.
function pylonServices(d, quad) {
  for (const s of sides) for (const k of sides) {
    const x = islandAt(s)[0], z = islandAt(s)[1] + k * 1.292;
    const m = faceMatrix(x, 0, z, k > 0 ? 0 : Math.PI);
    const at = (px, py, pz) => m.clone().multiply(new THREE.Matrix4().makeTranslation(px, py, pz));
    const part = (bw, bh, bd, px, py, pz, color, kind, r = 0) => d.add((r ? roundBox(bw, bh, bd, r) : new THREE.BoxGeometry(bw, bh, bd)).translate(px, py, pz).applyMatrix4(m), color, kind);
    const bx = -0.28;
    part(0.6, 0.92, 0.02, bx, 0.56, 0.01, 0x2a2d30, 'powder');
    for (let i = 0; i < 3; i++) {
      const u = bx + (i - 1) * 0.192;
      part(0.188, 0.68, 0.012, u, 0.47, 0.026, 0xc4c9cd, 'stainless', 0.003);
      part(0.07, 0.014, 0.006, u, 0.77, 0.031, 0x0b0c0d, 'powder');
      part(0.15, 0.075, 0.006, u, 0.94, 0.022, 0x0b0c0d, 'powder');
      part(0.15, 0.012, 0.01, u, 0.94, 0.024, 0x3a3b3c, 'powder');
      part(0.17, 0.012, 0.016, u, 0.985, 0.026, [0x2c8a4b, 0x2a5fa8, 0x6b7176][i], 'powder');
      quad(['binPaper', 'binPlastic', 'binWaste'][i], 0.07, 0.07, at(u, 0.66, 0.0325), { lit: false });
    }
    part(0.26, 0.4, 0.016, 0.34, 1.05, 0.008, 0x2a2d30, 'powder', 0.004);
    for (const j of sides) {
      part(0.026, 0.014, 0.004, 0.34 + j * 0.05, 1.17, 0.018, 0xb9bec2, 'stainless');
      part(0.018, 0.006, 0.002, 0.34 + j * 0.05, 1.17, 0.021, 0x050506, 'powder');
      part(0.016, 0.008, 0.004, 0.34 + j * 0.05, 1.1, 0.018, 0xb9bec2, 'stainless', 0.003);
      part(0.01, 0.003, 0.002, 0.34 + j * 0.05, 1.1, 0.021, 0x050506, 'powder');
    }
    d.add(new THREE.RingGeometry(0.035, 0.042, 20).translate(0.34, 0.95, 0.0165).applyMatrix4(m), 0xb9bec2, 'stainless');
    d.add(new THREE.CircleGeometry(0.035, 20).translate(0.34, 0.95, 0.009).applyMatrix4(m), 0x16181a, 'powder');
    for (const j of sides) d.add(new THREE.CircleGeometry(0.0045, 8).translate(0.34 + j * 0.0095, 0.95, 0.0095).applyMatrix4(m), 0x020203, 'powder');
    quad('charge', 0.1, 0.1, at(0.34, 1.34, 0.004), { lit: false });
  }
}

function roundBox(w, h, depth, r) {
  return new RoundedBoxGeometry(w, h, depth, 1, Math.min(r, w / 2, h / 2, depth / 2));
}

// ------------------------------------------------------------------ patterns

// Fine repeats that alias as geometry go into small tiling textures with
// mipmaps: entrance matting, perforated sheet and punched grille laths.
function pattern(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// A plane whose UVs repeat once per tile of tw x th metres.
function uvPlane(w, h, tw, th) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / tw, uv.getY(i) * h / th);
  return g;
}
// A canvas texture of any size, drawn once: sRGB colour or linear data.
function canvasSheet(w, h, srgb, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (srgb) map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
// Small seeded generator (mulberry32) and a smooth 2D value noise on it.
function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function valueNoise(r) {
  const table = Float32Array.from({ length: 1024 }, r);
  const at = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return table[(h ^ (h >>> 16)) & 1023];
  };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
// Deal a 2 x 4 atlas of slab faces out one per UV cell (vMapUv counts
// slabs), each turned half round and mirrored at random, with a joint of
// `joint` metres in `grout` (linear) round each slab of size metres.
function slabFaces(m, size, joint, grout) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  const v2 = ([a, b]) => `vec2(${a.toFixed(4)}, ${b.toFixed(4)})`;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
    #ifdef USE_MAP
    {
      vec2 sc = floor(vMapUv), sf = fract(vMapUv);
      float h1 = fract(sin(dot(sc, vec2(12.9898, 78.233))) * 43758.5453);
      float h2 = fract(sin(dot(sc, vec2(39.3468, 11.1351))) * 24634.6345);
      if (h2 < .5) sf.x = 1. - sf.x;
      if (fract(h2 * 13.7) < .5) sf = 1. - sf;
      float sv = floor(h1 * 7.999);
      vec2 sa = (vec2(mod(sv, 2.), floor(sv * .5)) + .004 + sf * .992) / vec2(2., 4.);
      vec4 sampledDiffuseColor = textureGrad(map, sa, dFdx(vMapUv) / vec2(2., 4.), dFdy(vMapUv) / vec2(2., 4.));
      sampledDiffuseColor.rgb *= .975 + .05 * fract(h1 * 31.7);
      vec2 se = min(sf, 1. - sf) * ${v2(size)}, sw = max(fwidth(vMapUv) * ${v2(size)}, vec2(1e-5));
      vec2 sj = clamp((${(joint / 2).toFixed(4)} + sw * .5 - se) / sw, 0., 1.) * min(vec2(1.), ${joint.toFixed(4)} / sw);
      sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, ${`vec3(${grout.join(', ')})`}, max(sj.x, sj.y));
      diffuseColor *= sampledDiffuseColor;
    }
    #endif`);
  };
  m.customProgramCacheKey = () => prevKey.call(m) + '|slabFaces';
  return m;
}
// Board-marked concrete: one form panel per 1 x 2 UV cells (the texture
// holds a 1.2 x 2.4 m panel; UVs count 1.2 m). Each panel is mirrored or
// not and shifted by whole tie rows (a quarter of the texture) at random;
// the normal map follows, its x turned with the mirror.
function formPanels(m) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (shader, renderer) => {
    prev.call(m, shader, renderer);
    const fetch = 'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;';
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', /* glsl */`
      vec2 fpP = vMapUv * vec2(1., .5), fpC = floor(fpP);
      float fpH = fract(sin(dot(fpC, vec2(12.9898, 78.233))) * 43758.5453);
      bool fpFlip = fpH < .5;
      vec2 fpUv = vec2(fract(fpP.x), fract(fpP.y + floor(fract(fpH * 7.31) * 4.) * .25));
      if (fpFlip) fpUv.x = 1. - fpUv.x;
      vec2 fpDx = dFdx(fpP), fpDy = dFdy(fpP);
      #ifdef USE_MAP
        diffuseColor *= textureGrad(map, fpUv, fpDx, fpDy);
      #endif`).replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(fetch,
      'vec3 mapN = textureGrad( normalMap, fpUv, fpDx, fpDy ).xyz * 2.0 - 1.0; if (fpFlip) mapN.x = -mapN.x;'));
  };
  m.customProgramCacheKey = () => prevKey.call(m) + '|formPanels';
  return m;
}

// World-space wear for the hall's sheet metal, added after the unify pass.
// Panel coordinates: metres along the face and up from the floor.
const metalWear = /* glsl */`
  float hmHash(vec2 p) {
    uvec2 q = uvec2(ivec2(floor(p)) + 65536);
    uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u);
    h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u; h ^= h >> 16;
    return float(h >> 8) / 16777216.;
  }
  float hmNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p), s = f * f * (3. - 2. * f);
    return mix(mix(hmHash(i), hmHash(i + vec2(1, 0)), s.x), mix(hmHash(i + vec2(0, 1)), hmHash(i + 1.), s.x), s.y);
  }
  // Share of [x - fw/2, x + fw/2] covered by pulses [start, start + w) of period P.
  float hmRamp(float x, float start, float w, float P) {
    return floor(x / P) * w + clamp(mod(x, P) - start, 0., w);
  }
  float hmPulse(float x, float fw, float start, float w, float P) {
    return (hmRamp(x + fw * .5, start, w, P) - hmRamp(x - fw * .5, start, w, P)) / fw;
  }
  vec2 hmPanel(vec3 p, vec3 n) {
    vec2 t = vec2(-n.z, n.x);
    t = dot(t, t) > .01 ? normalize(t) : vec2(1, 0);
    return vec2(dot(p.xz, t), p.y);
  }
`;
// Threshold centre and inward direction for every entrance mat.
const matDoors = [...exitDoors, ...lobbyEntrances].map(({ axis, c, at, inward, half }) =>
  axis === 'x' ? [c + inward * half, at, inward, 0] : [at, c + inward * half, 0, inward]);
const metalCode = {
  // Entrance mats, wet to dry: shoes soak the first steps in from the rain,
  // which dry out over about two metres, wetter along the walking line.
  // Wet ribs turn dark and glossy; dry textile greys with dust; grit
  // gathers at the threshold.
  mat: /* glsl */`{
    const vec4 matDoors[${matDoors.length}] = vec4[${matDoors.length}](${matDoors.map(v => `vec4(${v.map(n => n.toFixed(2)).join(', ')})`).join(', ')});
    float wet = 0., grit = 0.;
    for (int i = 0; i < ${matDoors.length}; i++) {
      vec2 rel = vUWP.xz - matDoors[i].xy;
      float a = dot(rel, matDoors[i].zw), b = dot(rel, vec2(-matDoors[i].w, matDoors[i].z));
      if (a < -.3 || a > 4. || abs(b) > 2.6) continue;
      float n = hmNoise(vUWP.xz * 2.3 + float(i) * 5.1);
      float w = 1. - smoothstep(.2 + .5 * n, 1.5 + 1.1 * n, a);
      w *= mix(.5, 1., 1. - smoothstep(.5, 1.7, abs(b)));
      wet = max(wet, w);
      grit = max(grit, (1. - smoothstep(.1, .7, a)) * smoothstep(.35, .7, hmNoise(vUWP.xz * 11.)));
    }
    // Damp patches where people stopped on the drier part.
    wet = clamp(wet + .45 * smoothstep(.6, .85, hmNoise(vUWP.xz * 6.5 + 3.)) * smoothstep(.05, .4, wet) * (1. - wet), 0., 1.);
    // Wet shoe prints pressed into the drier part: four walkers a door,
    // 0.72 m strides, fading as the soles dry out across the mat.
    float print = 0.;
    for (int i = 0; i < ${matDoors.length}; i++) {
      vec2 rel = vUWP.xz - matDoors[i].xy;
      float a = dot(rel, matDoors[i].zw), b = dot(rel, vec2(-matDoors[i].w, matDoors[i].z));
      if (a < .3 || a > 3.8 || abs(b) > 2.2) continue;
      for (int k = 0; k < 4; k++) {
        float id = float(i * 4 + k);
        float track = (hmHash(vec2(id, 31.)) - .5) * 2.6 + (hmHash(vec2(id, 32.)) - .5) * .3 * a;
        float phase = hmHash(vec2(id, 33.)) * .72, n = floor((a - phase) / .36);
        vec2 q = vec2(a - phase - n * .36, b - track - (mod(n, 2.) < .5 ? .09 : -.09));
        float sole = 1. - smoothstep(.7, 1., length(vec2((q.x - .19) / .095, q.y / .043)));
        float heel = 1. - smoothstep(.7, 1., length(vec2((q.x - .045) / .04, q.y / .038)));
        print = max(print, max(sole, heel) * (1. - smoothstep(2.6, 3.8, a)) * (.55 + .45 * hmHash(vec2(id, n))));
      }
    }
    // On the soaked first steps a print shows as the grit it pressed into
    // the ribs; further in, as a damp sole that darkens the dry ribs. Damp
    // is not a film, so the print keeps the ribs' sheen.
    float mud = print * wet, damp = print * (1. - wet);
    float rib = smoothstep(.05, .2, dot(diffuseColor.rgb, vec3(.3, .6, .1)));
    diffuseColor.rgb = mix(max(diffuseColor.rgb, vec3(.034, .033, .031) * (1. - wet)), diffuseColor.rgb, rib);
    diffuseColor.rgb *= 1. - wet * mix(.45, .35, rib);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .036, .027), .6 * grit * (1. - rib * .5));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.028, .025, .021), .8 * damp);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .066, .054), .6 * mud);
    roughnessFactor = mix(mix(roughnessFactor, mix(.4, .12, rib), wet), .55, .7 * damp);
  }`,
  // Brushed stainless: every 0.8 mm grain line has its own roughness (0.35
  // to 0.5), so highlights stretch along the brushing. Smudges gather at
  // hand height; the kick zone is scuffed, duller and darker.
  steel: /* glsl */`{
    vec2 sp = hmPanel(vUWP, vUWN);
    float line = hmHash(vec2(floor(sp.y / .0008), floor(sp.x / .6) + 91.));
    float grain = mix(.5, line, 1. - smoothstep(.0005, .003, fwidth(sp.y)));
    float hand = smoothstep(.55, .95, sp.y) * (1. - smoothstep(1.2, 1.55, sp.y));
    float prints = hmNoise(sp * vec2(26., 34.)) * hmNoise(sp * 61. + 7.);
    float smudge = smoothstep(.35, .6, prints * 2.) * (.25 + .75 * hand) * (.6 + .4 * hmNoise(sp * 4.));
    float kick = 1. - smoothstep(.05, .32, sp.y);
    roughnessFactor = clamp(.35 + .15 * grain + .1 * smudge + .2 * kick, .3, .7);
    diffuseColor.rgb *= (.86 + .14 * grain) * (1. - .07 * smudge) * (1. - .45 * kick);
  }`,
  // Oak slats 45 mm wide on 60 mm centres, 20 mm proud of black felt, drawn
  // on the plane of their faces along z. Seen along the wall the slat sides
  // hide the felt. Each band is box filtered over the pixel footprint.
  slats: /* glsl */`{
    const float P = .06, A = .045, H = .02;
    float u = vUWP.z + 12.4925;
    vec3 V = normalize(cameraPosition - vUWP);
    float hk = min(P - A, H * abs(V.z) / max(abs(V.x), .02));
    float fw = max(fwidth(u), 1e-5);
    float sideStart = V.z > 0. ? A : P - hk, feltStart = V.z > 0. ? A + hk : A;
    float side = hmPulse(u, fw, sideStart, hk, P), felt = hmPulse(u, fw, feltStart, P - A - hk, P);
    float front = max(0., 1. - side - felt);
    // Each slat has its own grain offset and a tint within 6%; the grain
    // (about 4 mm across, long along the slat) fades out before it can alias.
    float i = floor(u / P), far = smoothstep(P * .5, P * 2., fw);
    float tone = mix(.94 + .12 * hmHash(vec2(i, 7.)), 1., far);
    vec2 g = vec2((u - i * P) * 260. + i * 17., vUWP.y * 1.7 + hmHash(vec2(i, 3.)) * 40.);
    float grain = mix(hmNoise(g) * .7 + hmNoise(g * vec2(2.3, 1.)) * .3, .5, smoothstep(.002, .008, fw));
    vec3 oak = vec3(.434, .231, .098) * tone;
    diffuseColor.rgb = oak * (.86 + .28 * grain) * front + oak * .42 * side + vec3(.007, .006, .0052) * felt;
    roughnessFactor = mix(.55, .95, felt);
  }`,
  // Roller grille: each lath has its own sheen; dust settles low down and
  // the head sits in shadow under the coil box.
  grille: /* glsl */`{
    vec2 sp = hmPanel(vUWP, vUWN);
    // The per-lath tone fades out as the laths shrink towards a pixel, so
    // the hashed rows cannot beat against the screen raster.
    float lathNear = 1. - smoothstep(.25, .6, fwidth(sp.y) / .077);
    float lath = mix(.5, hmHash(vec2(floor(sp.y / .077), 3.)), lathNear);
    float streak = hmNoise(vec2(sp.x * 4., sp.y * .6));
    float kick = 1. - smoothstep(.25, .7, sp.y);
    float head = smoothstep(2.25, 2.86, sp.y);
    roughnessFactor = .42 + .12 * lath + .1 * kick;
    diffuseColor.rgb *= (.86 + .16 * lath) * (.82 + .18 * streak) * (1. - .4 * kick) * (1. - .55 * head);
  }`,
};
// Alpha-tested holes closed before they shrink below a pixel: a slot that
// is only partly covered flickers in and out and reads as moire. The
// grille's 4 mm slot is a sixteenth of its lath (one texture repeat).
const alphaCode = {
  grille: /* glsl */`diffuseColor.a = mix(diffuseColor.a, 1., smoothstep(.035, .08, fwidth(vMapUv.y)));`,
};

function* hallPatterns(level) {
  const indoor = (m, rmin = 0.25, wear = null) => {
    m.side = THREE.DoubleSide;
    level.mats.applyUnify(m, { grime: 0.03, wet: 0.15, rmin, sat: 0.97, contact: 0.3, streaks: 0 });
    if (!wear) return m;
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    m.onBeforeCompile = (shader, renderer) => {
      prev.call(m, shader, renderer);
      shader.fragmentShader = metalWear + shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n' + metalCode[wear]);
      if (alphaCode[wear]) shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>',
        alphaCode[wear] + '\n#include <alphatest_fragment>');
    };
    m.customProgramCacheKey = () => prevKey.call(m) + '|hallWear-' + wear;
    return m;
  };
  const bands = (c, rows) => { for (const [y, h, col] of rows) { c.fillStyle = col; c.fillRect(0, y, 64, h); } };
  // One aluminium rib and its textile insert per 32 mm.
  const ribs = pattern(32, (c) => {
    c.fillStyle = '#1e1f20'; c.fillRect(0, 0, 32, 32);
    for (const [y, h, col] of [[0, 3, '#4e5357'], [3, 6, '#aab0b4'], [9, 3, '#5a5f62']]) { c.fillStyle = col; c.fillRect(0, y, 32, h); }
    c.fillStyle = '#2a2b2c';
    for (let i = 0; i < 24; i++) c.fillRect((i * 13) % 32, 13 + (i * 7) % 18, 2, 1);
  });
  // 3 mm holes at 6 mm pitch.
  const perf = pattern(32, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 32, 32);
    c.globalCompositeOperation = 'destination-out';
    c.beginPath(); c.arc(16, 16, 8, 0, Math.PI * 2); c.fill();
  });
  // One 77 mm S-profile lath with a 30 x 5 mm punched slot.
  const lath = pattern(64, (c) => {
    bands(c, [[0, 5, '#3c4043'], [5, 18, '#b3b9bc'], [23, 20, '#91979a'], [43, 15, '#6f7578'], [58, 6, '#34383b']]);
    c.globalCompositeOperation = 'destination-out';
    c.fillRect(19, 30, 26, 4);
  });
  const holes = pattern(32, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 32, 32);
    c.fillStyle = '#0b0c0d'; c.beginPath(); c.arc(16, 16, 7, 0, Math.PI * 2); c.fill();
  });
  yield;
  // Large-format porcelain, 1200 x 600 stack bond with 3 mm joints, for
  // the west lobby's lift and stair core: a pale limestone look. Eight
  // faces, two to an atlas row. The body is even: a fine grain of fossil
  // fleck and calcite well under a millimetre to 2 mm, a drift of a
  // percent or two and, on three faces, one faint grey bed line. No broad
  // clouds: at a metre they read as smudges on the wall. Each face differs
  // from the next by up to 3% in tone; slabFaces deals them out one per
  // slab, turned and mirrored at random, adds its own +-2.5% and draws the
  // joints, so no two neighbours match.
  const porcelain = canvasSheet(1024, 1024, true, (c) => {
    const r = seeded(4021);
    for (let v = 0; v < 8; v++) {
      c.save();
      c.translate((v % 2) * 512, Math.floor(v / 2) * 256);
      c.beginPath(); c.rect(0, 0, 512, 256); c.clip();
      const t = Math.round((r() - 0.5) * 6);
      c.fillStyle = `rgb(${214 + t},${210 + t},${201 + t})`; c.fillRect(0, 0, 512, 256);
      // Drift: a few very soft, neutral patches, at most 1.5%.
      for (let i = 0; i < 10; i++) {
        const x = r() * 512, y = r() * 256, rad = 60 + r() * 120, a = 0.008 + r() * 0.012;
        const col = r() < 0.5 ? '250,249,245' : '170,168,163';
        const g = c.createRadialGradient(0, 0, 0, 0, 0, rad);
        g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
        c.save(); c.translate(x, y); c.scale(1.6 + r(), 1);
        c.fillStyle = g; c.fillRect(-rad, -rad, 2 * rad, 2 * rad); c.restore();
      }
      // Fine grain: many small flecks, darker and lighter, evenly spread.
      for (let i = 0; i < 2600; i++) {
        const x = r() * 512, y = r() * 256, sz = 0.5 + r() * 0.9;
        c.fillStyle = r() < 0.55 ? `rgba(128,122,112,${0.08 + r() * 0.14})` : `rgba(255,255,250,${0.14 + r() * 0.18})`;
        c.fillRect(x, y, sz, sz * (0.6 + r() * 0.6));
      }
      for (let i = 0; i < 60; i++) {
        const x = r() * 512, y = r() * 256, sz = 1.2 + r() * 1.4;
        c.fillStyle = `rgba(150,145,136,${0.12 + r() * 0.12})`;
        c.fillRect(x, y, sz, sz * (0.5 + r() * 0.5));
      }
      // A faint grey bed line on three faces, along the slab.
      if ([1, 4, 6].includes(v)) {
        let x = -20, y = 40 + r() * 176, ang = (r() - 0.5) * 0.2;
        const pts = [[x, y]];
        while (x < 540) { ang = ang * 0.9 + (r() - 0.5) * 0.08; x += Math.cos(ang) * 6; y += Math.sin(ang) * 6; pts.push([x, y]); }
        c.lineJoin = 'round';
        for (const [w, a] of [[4, 0.025], [1.2, 0.06]]) {
          c.lineWidth = w; c.strokeStyle = `rgba(165,162,155,${a})`;
          c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py))); c.stroke();
        }
      }
      c.restore();
    }
  });
  yield;
  // Glazed finger tiles, 75 x 300 mm in stack bond with 2 mm pale joints,
  // for the north half of the east lobby's back wall: a deep bottle-green
  // glaze, each tile its own shade within 8%, the glaze pooled darker at
  // its long edges and thinner over the crown, with a few runs in it.
  const glazed = canvasSheet(1024, 512, true, (c) => {
    const r = seeded(6151), tw = 1024 / 16, th = 512 / 2, j = 2;
    c.fillStyle = '#aeada6'; c.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 16; i++) for (let k = 0; k < 2; k++) {
      const t = 1 + (r() - 0.5) * 0.16, x = i * tw + j / 2, y = k * th + j / 2, w = tw - j, h = th - j;
      c.fillStyle = `rgb(${[30, 84, 70].map(v => Math.round(v * t)).join(',')})`; c.fillRect(x, y, w, h);
      const g = c.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, 'rgba(2,14,10,0.4)'); g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.06)');
      g.addColorStop(0.8, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(2,14,10,0.4)');
      c.fillStyle = g; c.fillRect(x, y, w, h);
      for (const [y0, y1] of [[y, y + 6], [y + h - 6, y + h]]) { c.fillStyle = 'rgba(2,14,10,0.25)'; c.fillRect(x, y0, w, y1 - y0); }
      for (let n = 0; n < 5; n++) {
        c.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.04})`;
        c.fillRect(x + 4 + r() * (w - 8), y + r() * h * 0.5, 1 + r() * 2, h * (0.2 + r() * 0.4));
      }
    }
  });
  yield;
  // Board-marked concrete, one 1.2 x 2.4 m form panel to the texture:
  // twenty straight 120 mm sawn boards, each with its own growth-ring
  // figure (arches round a pith off the face), a tone within 3%, a butt
  // joint on about half of them and a fine fin where grout ran into each
  // joint. Form ties on a 600 mm grid in the middle of a board, left
  // with their grey plastic cones. The grain is only a faint imprint in
  // the paste, which has its own mottle, pin pores and 2-7 mm bug holes,
  // and dark paste lines where grout bled at a few joints. A height field gives
  // the normal map, so the grain and fins catch the grazing wall-washers.
  // formPanels deals the panels out mirrored and shifted by whole tie
  // rows, so neither the grain nor the ties repeat panel to panel.
  const formWork = (() => {
    const W = 512, H = 1024, px = 1200 / W, board = 120 / px, r = seeded(8117);
    const boards = Array.from({ length: Math.round(H / board) }, () => ({
      tone: (r() - 0.5) * 0.1, cx: r() * W, cy: board * (0.5 + (r() - 0.5) * 5), stretch: 14 + r() * 30,
      ring: 2.4 + r() * 1.8, phase: r(), wave: r() * 6.28, butt: r() < 0.55 ? 20 + r() * (W - 40) : -99, step: (r() - 0.5) * 0.5,
      knot: r() < 0.3 ? [r() * W, board * (0.25 + r() * 0.5), 2 + r() * 3] : null,
    }));
    const noise = valueNoise(seeded(9021));
    const ties = [];
    for (const u of [300, 900]) for (const v of [60, 660, 1260, 1860]) ties.push([u / px, H - v / px]);
    // Pin pores (1-2.5 mm) everywhere, and bug holes (2-7 mm) gathered in
    // bands, as air rises under the form's upper boards.
    const pits = [
      ...Array.from({ length: 1600 }, () => [r() * W, r() * H, 0.6 + r() * 0.6, 0.74]),
      ...Array.from({ length: 220 }, () => { const y = r() * H; return [r() * W, y, 0.9 + r() * r() * 2.2, 0.42]; }),
    ];
    const bleed = boards.map(() => r() < 0.2 ? 0.05 + r() * 0.05 : 0);
    const height = new Float32Array(W * H), albedo = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      const b = Math.min(boards.length - 1, Math.floor(y / board)), B = boards[b], yb = y - b * board;
      const toJoint = Math.min(yb, board - yb);
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        // Rings round a pith off the face: long arches along the board.
        const dx = (x - B.cx) / B.stretch, dy = yb - B.cy;
        const d = Math.sqrt(dx * dx + dy * dy) + 1.6 * Math.sin(x * 0.021 + B.wave) + 2.2 * noise(x * 0.03, y * 0.25 + b * 7);
        const f = d / B.ring + B.phase, ring = f - Math.floor(f);
        const late = Math.max(0, 1 - Math.abs(ring - 0.7) / 0.16);
        let h = -0.12 * late + 0.16 * noise(x * 0.5, y * 0.5) + B.step;
        // Paste mottle at three scales, then the faint grain.
        let a = 1 + 0.6 * B.tone - 0.008 * late + 0.08 * (noise(x * 0.006 + 80, y * 0.006) - 0.5) + 0.06 * (noise(x * 0.03 + 40, y * 0.03) - 0.5)
          + 0.06 * (noise(x * 0.4, y * 0.4 + 9) - 0.5) - 0.04 * Math.max(0, 1 - toJoint / 6);
        // Grout bleed: a darker line of paste just under some joints.
        const bl = bleed[Math.min(boards.length - 1, b + (yb > board / 2 ? 1 : 0))];
        if (bl && toJoint < 8 && yb > board / 2) a -= bl * (1 - toJoint / 8) * (0.6 + 0.8 * noise(x * 0.08, b * 3.1));
        if (B.knot) {
          const kx = x - B.knot[0], ky = yb - B.knot[1], kr = Math.hypot(kx / 1.6, ky);
          if (kr < B.knot[2] * 2.2) { h -= 0.3 * Math.max(0, 1 - kr / (B.knot[2] * 2.2)); a -= kr < B.knot[2] ? 0.07 : 0.03 * Math.sin(kr * 2.4) ** 2; }
        }
        // The joint between boards: a fine fin of grout standing proud,
        // a little darker where the paste ran thin along it.
        if (toJoint < 3) { const fin = Math.max(0, 1 - toJoint / 1.4); h = Math.max(h, B.step) + 0.9 * fin; a -= 0.09 * (1 - toJoint / 3) - 0.03 * fin; }
        if (Math.abs(x - B.butt) < 2.2) { const e = Math.abs(x - B.butt); h += 0.6 * Math.max(0, 1 - e / 1.2); a -= 0.06 * (1 - e / 2.2); }
        // The form panels' own joints round the edge of the texture.
        const edge = Math.min(x, W - 1 - x, y, H - 1 - y);
        if (edge < 2) { h += 0.5 * (1 - edge / 2); a -= 0.08 * (1 - edge / 2); }
        height[i] = h; albedo[i] = a;
      }
    }
    for (const [x0, y0, rad, dark] of pits) {
      for (let y = Math.floor(y0 - rad - 1); y <= y0 + rad + 1; y++) for (let x = Math.floor(x0 - rad - 1); x <= x0 + rad + 1; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const e = Math.hypot(x + 0.5 - x0, y + 0.5 - y0) / rad;
        if (e < 1) { height[y * W + x] -= 1.4 * (1 - e * e); albedo[y * W + x] *= dark + (1 - dark) * e; }
      }
    }
    // Ties: a 26 mm recess round a grey plastic cone, its tie rod's end
    // dark in the middle.
    const coneR = 11 / px, recessR = 13 / px;
    const tieAt = (x, y) => {
      for (const [tx, ty] of ties) { const e = Math.hypot(x - tx, y - ty); if (e < recessR + 1) return e; }
      return -1;
    };
    const map = canvasSheet(W, H, true, (c) => {
      const img = c.createImageData(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x, e = tieAt(x, y);
        let col = [143, 142, 138].map(v => v * albedo[i]);
        if (e >= 0 && e < coneR) {
          height[i] = -1.4 - 0.8 * (1 - e / coneR);
          const g = 118 + 16 * (y - ties.find(([tx, ty]) => Math.hypot(x - tx, y - ty) < recessR + 1)[1]) / coneR;
          col = e < 1.3 ? [52, 52, 54] : [g, g + 2, g + 4];
        } else if (e >= 0 && e < recessR) { height[i] = -1.6; col = col.map(v => v * 0.55); }
        img.data.set([...col.map(v => Math.max(0, Math.min(255, v))), 255], i * 4);
      }
      c.putImageData(img, 0, 0);
    });
    const normalMap = canvasSheet(W, H, false, (c) => {
      const img = c.createImageData(W, H);
      const h = (xx, yy) => height[Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const gx = (h(x + 1, y) - h(x - 1, y)) / (2 * px), gy = (h(x, y + 1) - h(x, y - 1)) / (2 * px);
        const n = 1 / Math.hypot(gx, gy, 1);
        img.data.set([128 - 127 * gx * n, 128 + 127 * gy * n, 128 + 127 * n, 255], (y * W + x) * 4);
      }
      c.putImageData(img, 0, 0);
    });
    return { map, normalMap };
  })();
  const tiles = pattern(128, (c) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 128);
    c.fillStyle = '#c9c9c9';
    for (let y = 3; y < 125; y += 4) for (let x = 3 + (y % 8 ? 2 : 0); x < 125; x += 4) c.fillRect(x, y, 1, 1);
    c.fillStyle = '#151515'; c.fillRect(0, 0, 128, 2); c.fillRect(0, 0, 2, 128);
  });
  const goods = canvasSheet(1024, 2048, true, c => newsPrint(c,level.adPhotos));
  yield;
  // Oak-grain laminate, one metre to a tile: long, slightly wavy grain
  // lines over a warm mid oak, with a few darker rays.
  const oak = pattern(512, (c) => {
    c.fillStyle = '#9a6a3f'; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 260; i++) {
      const y = (i * 1.97) % 512, a = 0.04 + 0.05 * ((i * 7) % 5) / 4;
      c.strokeStyle = i % 3 ? `rgba(70,40,18,${a})` : `rgba(255,226,180,${a * 0.8})`;
      c.lineWidth = 0.6 + (i % 4) * 0.5;
      c.beginPath();
      for (let x = 0; x <= 512; x += 32) c.lineTo(x, y + 3 * Math.sin(x / 70 + i * 0.7) + 1.5 * Math.sin(x / 23 + i));
      c.stroke();
    }
    for (let i = 0; i < 14; i++) { c.fillStyle = 'rgba(60,34,14,0.12)'; c.fillRect((i * 151) % 512, (i * 89) % 512, 40 + (i * 13) % 50, 2); }
  });
  const drinks = canvasSheet(512, 512, true, drinkPrint);
  yield;
  const P = {
    mat: indoor(new THREE.MeshStandardMaterial({ map: ribs, roughness: 0.7 }), 0.5, 'mat'),
    perf: indoor(new THREE.MeshStandardMaterial({ map: perf, color: 0xc4c9cd, metalness: 0.9, roughness: 0.42, alphaTest: 0.5 }), 0.25, 'steel'),
    seat: indoor(new THREE.MeshStandardMaterial({ map: perf, color: 0x3c4b57, metalness: 0.25, roughness: 0.42, alphaTest: 0.5 })),
    grille: indoor(new THREE.MeshStandardMaterial({ map: lath, metalness: 0.75, roughness: 0.46, alphaTest: 0.5 }), 0.25, 'grille'),
    steel: indoor(new THREE.MeshStandardMaterial({ color: 0xaab0b3, metalness: 1, roughness: 0.42 }), 0.25, 'steel'),
    // Anodised aluminium of the Pier 06 sliding doors.
    alu: indoor(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 1, roughness: 0.35 }), 0.3),
    slats: indoor(new THREE.MeshStandardMaterial({ roughness: 0.55 }), 0.4, 'slats'),
    glazed: indoor(new THREE.MeshStandardMaterial({ map: glazed, roughness: 0.16 }), 0.12),
    // Satin, not polished: a polished face held the downlight's hot spot,
    // and the lobby probe baked it into a bright slab on the floor.
    porcelain: slabFaces(indoor(new THREE.MeshStandardMaterial({ map: porcelain, roughness: 0.36 }), 0.3), [1.2, 0.6], 0.003, [0.3, 0.285, 0.26]),
    concrete: formPanels(indoor(new THREE.MeshStandardMaterial({ map: formWork.map, normalMap: formWork.normalMap, roughness: 0.88 }), 0.6)),
    // Lobby linings: 7 mm holes at 16 mm in grey powder-coated sheet, and 600 mm
    // ceiling tiles with fine perforation and dark joints.
    acoustic: indoor(new THREE.MeshStandardMaterial({ map: holes, color: 0x7d8488, metalness: 0.2, roughness: 0.45 }), 0.4),
    ceiling: indoor(new THREE.MeshStandardMaterial({ map: tiles, color: 0x3b4043, metalness: 0.3, roughness: 0.6 }), 0.4),
    goods: indoor(new THREE.MeshStandardMaterial({ map: goods, roughness: 0.55 }), 0.3),
    oak: indoor(new THREE.MeshStandardMaterial({ map: oak, roughness: 0.42 }), 0.3),
    drinks: indoor(new THREE.MeshStandardMaterial({ map: drinks, roughness: 0.38 }), 0.3),
    lists: new Map(),
  };
  P.make = indoor;
  P.add = (material, g) => {
    if (!P.lists.has(material)) P.lists.set(material, []);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    P.lists.get(material).push(g.index ? g.toNonIndexed() : g);
  };
  P.finish = () => {
    for (const [material, list] of P.lists) level.mesh(material, mergeGeometries(list), { cast: false });
  };
  return P;
}

// ------------------------------------------------------------------ furniture

// [x, z, yaw, seats]; yaw turns the seat fronts from +z.
// The last field lists seats replaced by a table with a charging pad: the
// west lobby and the quay lounge share this equipment.
const hallBenches = [
  // Only the east concourse has room for this row. The west booking
  // office and pier partition occupy the corresponding space.
  [14, 4, 0, 5, []],
  // Against the tram half's case; the quay half's is the information desk,
  // with its queue in front.
  [1.8, 4.85, Math.PI, 5, []],
  // The quay lounge: a row with its back to the curtain wall, facing the
  // information desk, clear of the Pier 06 gate and of the quay door.
  [-2.5, quayGlass.benchZ, 0, 5, [4]],
  // Each team lobby: three seats against the gate wall, facing the room.
  ...sides.map(s => [33.7 * s, -4.5, s * halfPi, 3, s > 0 ? [] : [0]]),
];
const powderDark = 0x2a2d30, castAlu = 0xa9adb0;

// Pressed 3 mm seat pan: waterfall front, 5 degree seat, lumbar crown.
function panGeometry() {
  const line = new THREE.SplineCurve([[0.262, 0.462], [0.27, 0.49], [0.245, 0.507], [0.1, 0.497], [-0.15, 0.476],
    [-0.235, 0.49], [-0.262, 0.56], [-0.25, 0.66], [-0.27, 0.78], [-0.29, 0.9]].map(([a, b]) => new THREE.Vector2(a, b))).getSpacedPoints(30);
  const outer = [], inner = [];
  line.forEach((p, i) => {
    const q = line[Math.min(30, i + 1)], o = line[Math.max(0, i - 1)], l = Math.hypot(q.x - o.x, q.y - o.y);
    const nx = -(q.y - o.y) / l * 0.0015, ny = (q.x - o.x) / l * 0.0015;
    outer.push(new THREE.Vector2(p.x + nx, p.y + ny));
    inner.push(new THREE.Vector2(p.x - nx, p.y - ny));
  });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([...outer, ...inner.reverse()]), { depth: 0.56, bevelEnabled: false });
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 0.006, uv.getY(i) / 0.006);
  return g;
}

// Beam seating: perforated pans at 630 mm on a 100 x 50 beam, cast arms,
// T-legs on rubber glides. Built with the seats facing +z, then turned
// into place.
function benches(d, P, quad) {
  const pan = panGeometry();
  for (const [x, z, yaw, n, tables] of hallBenches) {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const part = (w, h, dp, px, py, pz, color, kind, r = 0) =>
      d.add((r ? roundBox(w, h, dp, r) : new THREE.BoxGeometry(w, h, dp)).translate(px, py, pz).applyMatrix4(m), color, kind);
    const half = n * 0.315, leg = half - 0.275;
    part(n * 0.63 - 0.03, 0.05, 0.1, 0, 0.4, -0.02, powderDark, 'powder');
    for (const k of [-leg, leg]) {
      part(0.08, 0.35, 0.04, k, 0.2, -0.02, powderDark, 'powder');
      part(0.07, 0.035, 0.62, k, 0.035, -0.02, powderDark, 'powder');
      for (const e of sides) d.add(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 12).translate(k, 0.008, -0.02 + e * 0.29).applyMatrix4(m), rubber, 'laminate');
    }
    for (let i = 0; i < n; i++) {
      const sx = (i - (n - 1) / 2) * 0.63;
      if (tables.includes(i)) {
        // Shared table on the beam with a flush wireless charging pad.
        part(0.58, 0.025, 0.46, sx, 0.47, -0.02, 0xd9d4c8, 'laminate', 0.008);
        part(0.05, 0.04, 0.36, sx, 0.44, 0, powderDark, 'powder');
        part(0.16, 0.004, 0.1, sx, 0.484, 0.08, 0x1a1c1e, 'laminate');
        quad('charge', 0.07, 0.07, m.clone().multiply(new THREE.Matrix4().makeRotationX(-halfPi).setPosition(sx, 0.487, 0.08)), { lit: false });
        continue;
      }
      const seat = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0))
        .setPosition(sx + 0.28, 0, 0);
      P.add(P.seat, pan.clone().applyMatrix4(m.clone().multiply(seat)));
      part(0.05, 0.04, 0.36, sx, 0.445, 0, powderDark, 'powder');
      part(0.05, 0.42, 0.012, sx, 0.64, -0.3, powderDark, 'powder');
    }
    for (let i = 0; i <= n; i++) {
      // Plain arm posts under rounded pads: the post edges are hidden by
      // the pad and the pans, so they spend no bevel triangles.
      const ax = (i - n / 2) * 0.63;
      part(0.03, 0.2, 0.06, ax, 0.52, -0.12, castAlu, 'powder');
      part(0.06, 0.03, 0.44, ax, 0.635, -0.04, castAlu, 'powder', 0.01);
    }
  }
}

// Lobby bin unit: a satin stainless body on a recessed plinth, three
// coloured throats with pictograms, and a flat lid.
function lobbyBinUnits(d, quad) {
  for (const [x, z, yaw] of lobbyBins) {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
    const part = (w, h, dp, px, py, pz, color, kind, r = 0) =>
      d.add((r ? roundBox(w, h, dp, r) : new THREE.BoxGeometry(w, h, dp)).translate(px, py, pz).applyMatrix4(m), color, kind);
    part(0.58, 0.06, 0.3, 0, 0.03, -0.01, 0x0e0f10, 'powder');
    part(0.62, 0.86, 0.36, 0, 0.49, 0, 0xc4c9cd, 'stainless', 0.012);
    part(0.63, 0.02, 0.37, 0, 0.93, 0, 0x2a2d30, 'powder');
    for (let i = 0; i < 3; i++) {
      const u = (i - 1) * 0.195;
      part(0.15, 0.05, 0.004, u, 0.84, 0.181, 0x0b0c0d, 'powder');
      part(0.17, 0.012, 0.006, u, 0.875, 0.182, [0x2c8a4b, 0x2a5fa8, 0x6b7176][i], 'powder');
      part(0.002, 0.7, 0.004, u + 0.0975, 0.48, 0.181, 0x6f7477, 'powder');
      quad(['binPaper', 'binPlastic', 'binWaste'][i], 0.08, 0.08, m.clone().multiply(new THREE.Matrix4().makeTranslation(u, 0.7, 0.1815)), { lit: false });
    }
  }
}

// The east hall's first totem spot holds the photo booth instead
// (photoBooth), so the two halls do not mirror each other.
export const booth = { x: 10.3, z: -0.38, w: 1.5, depth: 0.85, h: 1.95 };

// Photo booth (east hall): white enamel cabin on a dark plinth, its
// curtain drawn across the seat opening on the face to the concourse, the
// pay panel and sample portraits beside it, the photo delivery slot, a
// slim colour band and a sign above the curtain. Local x runs along the
// booth (world +z), z out of its concourse face (world -x).
function photoBooth(d, svc) {
  const { x, z, w, depth, h } = booth, m = faceMatrix(x - depth / 2, 0, z, -halfPi);
  const part = (bw, bh, bd, px, py, pz, color, kind) => d.add(new THREE.BoxGeometry(bw, bh, bd).translate(px, py, pz).applyMatrix4(m), color, kind);
  const at = (px, py, pz, yaw = 0) => m.clone().multiply(new THREE.Matrix4().makeTranslation(px, py, pz)).multiply(new THREE.Matrix4().makeRotationY(yaw));
  part(w - 0.04, 0.08, depth - 0.04, 0, 0.04, -depth / 2, 0x1a1c1e, 'powder');
  d.add(roundBox(w, h - 0.08, depth, 0.02).translate(0, 0.08 + (h - 0.08) / 2, -depth / 2).applyMatrix4(m), 0xdfe1de, 'powder');
  part(w + 0.004, 0.024, depth + 0.004, 0, 1.78, -depth / 2, 0xb99537, 'powder');
  // Seat opening and its curtain, drawn across: a dark reveal, the rail
  // and 11 folds of a heavy red cloth that stops 280 mm off the floor.
  const c0 = -0.68, c1 = 0.02;
  part(c1 - c0 + 0.04, 1.5, 0.01, (c0 + c1) / 2, 1.04, 0.001, 0x0b0c0d, 'powder');
  part(c1 - c0 + 0.06, 0.03, 0.03, (c0 + c1) / 2, 1.73, 0.02, 0x8d9397, 'stainless');
  for (let i = 0; i < 11; i++) {
    const u = c0 + (i + 0.5) * (c1 - c0) / 11;
    part((c1 - c0) / 11 + 0.01, 1.43, 0.012, u, 1.0, 0.024 + (i % 2) * 0.016, i % 2 ? 0x6e1420 : 0x84192a, 'laminate');
  }
  // Pay panel: sample portraits, card reader with LED, note slot, and the
  // delivery slot with its label.
  const px = 0.4;
  part(0.56, 0.2, 0.01, px, 1.5, 0.005, 0x15181b, 'laminate');
  svc('photoSide', 0.54, 0.135, at(px, 1.5, 0.0105));
  part(0.14, 0.17, 0.012, px - 0.12, 1.12, 0.006, 0x1b1d1f, 'laminate');
  svc('tvmReader', 0.12, 0.156, at(px - 0.12, 1.12, 0.0125));
  part(0.012, 0.006, 0.002, px - 0.149, 1.176, 0.0125, glow(0x3cff6a, 2), 'light');
  part(0.14, 0.012, 0.008, px + 0.12, 1.16, 0.004, 0x050506, 'laminate');
  part(0.22, 0.05, 0.02, px, 0.74, 0.01, 0x8d9397, 'stainless');
  part(0.18, 0.014, 0.004, px, 0.74, 0.021, 0x050506, 'laminate');
  // A single printed face identifies the seat from the concourse.
  part(w, 0.26, depth, 0, h + 0.13, -depth / 2, 0x16181a, 'powder');
  svc('photoHead', .504, .184, at(0, h + .13, .001));
}

// The two islands differ. East: the help desk, two staffed positions with
// leaflet racks, a service display, an overhead sign and a single
// wait line on the floor. West: two standing charging tables over the same
// colliders, oak on a steel pedestal with a power spine of UK sockets and
// USB ports, and four stools tucked under each top.
const island = { x: 6.3, z: -2.25, desks: [1.6, 2.88], half: [0.625, 0.65] };
// The two islands' pylons [x, z]. The west one stands 0.4 m further west
// than the east one does east, out of the cafe aisle's line, so the halls
// do not mirror each other; its tables keep 1.3 m to the ticket wall.
export const islandAt = s => s > 0 ? [island.x, island.z] : [-6.7, -island.z];

function islands(d, P, level, svc) {
  helpDesks(d, P, level, svc);
  for (const dx of island.desks) chargeTable(d, P, islandAt(-1)[0] - dx, islandAt(-1)[1], dx > 2);
  chargeLockers(d, svc);
  // Intercom reachable from the concourse side.
  const m = faceMatrix(island.x - 0.7, 0, island.z + 0.42, -halfPi);
  d.add(new THREE.BoxGeometry(0.34, 0.5, 0.02).translate(0, 1.42, 0.02).applyMatrix4(m), 0xb9bec2, 'stainless');
  svc('helpPoint', 0.3, 0.4, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.44, 0.0305)));
  for (const [u, c] of [[-0.059, 0x1a5aa8], [0.059, 0xc8202a]]) {
    d.add(new THREE.CylinderGeometry(0.02, 0.02, 0.008, 16).rotateX(halfPi).translate(u, 1.389, 0.034).applyMatrix4(m), c, 'laminate');
  }
}

function chargeTable(d, P, x, z, second) {
  const oak = 0x9a6a3f, steel = 0x2a2d30;
  d.box(x, 0.006, z, 0.5, 0.012, 0.5, steel, 'powder');
  d.box(x, 0.55, z, 0.3, 1.04, 0.3, steel, 'powder', 0.01);
  for (const a of [0, halfPi]) d.box(x, 1.04, z, 1.0, 0.03, 0.06, steel, 'powder', 0, a);
  // A dark core shows as a 4 mm band under the oak face.
  d.box(x, 1.072, z, 1.25, 0.03, 1.3, 0x2b2724, 'laminate', 0.006);
  d.box(x, 1.09, z, 1.242, 0.006, 1.292, oak, 'laminate');
  // Oak-grain laminate on top, a 2 mm darker edge band, and the long
  // edges worn pale where elbows rest.
  P.add(P.oak, worldUV(new THREE.PlaneGeometry(1.238, 1.288).rotateX(-halfPi).translate(x, 1.0935, z), 1));
  for (const k of sides) {
    d.box(x, 1.09, z + k * 0.646, 1.246, 0.007, 0.002, 0x3a2a1c, 'laminate');
    d.box(x + k * 0.621, 1.09, z, 0.002, 0.007, 1.296, 0x3a2a1c, 'laminate');
    d.box(x, 1.0938, z + k * 0.63, 0.9, 0.0004, 0.028, 0xb89068, 'laminate');
  }
  // Power spine: two UK (BS 1363) sockets and a USB-A/USB-C module on each
  // long face: a tall earth slot over two flat slots, and a rocker switch.
  d.box(x, 1.155, z, 0.62, 0.12, 0.09, alu, 'glass', 0.008);
  for (const k of sides) for (let i = 0; i < 4; i++) {
    const u = x - 0.225 + i * 0.15, f = z + k * 0.0455;
    if (i === 1 || i === 2) {
      d.box(u, 1.155, f, 0.086, 0.086, 0.004, white, 'laminate', 0.004);
      d.box(u - 0.008, 1.172, f + k * 0.0021, 0.0045, 0.009, 0.001, black, 'powder');
      for (const dx of [-0.019, 0.003]) d.box(u + dx, 1.147, f + k * 0.0021, 0.0075, 0.004, 0.001, black, 'powder');
      d.box(u + 0.027, 1.17, f + k * 0.0026, 0.013, 0.02, 0.002, 0xd8d8d2, 'laminate');
      d.box(u + 0.027, 1.176, f + k * 0.0037, 0.009, 0.004, 0.0005, 0xc8352b, 'powder');
    } else {
      d.box(u, 1.155, f, 0.05, 0.07, 0.003, 0x1a1c1e, 'laminate');
      d.box(u, 1.169, f + k * 0.0018, 0.013, 0.0055, 0.001, 0x6a7075, 'stainless');
      d.box(u, 1.143, f + k * 0.0018, 0.009, 0.0035, 0.001, 0x6a7075, 'stainless');
      d.box(u, 1.184, f + k * 0.0018, 0.006, 0.006, 0.001, glow(0x7dd598, 1.2), 'light');
    }
  }
  // Bar stools: an oak seat, a stainless column, footring and base, each
  // pulled out a little differently.
  for (const a of sides) for (const b of sides) {
    const u = x + a * (0.3 + 0.03 * b), v = z + b * (0.45 + (second ? 0.06 : 0.02) * (a + 1));
    const y = (h) => h;
    d.add(new THREE.CylinderGeometry(0.19, 0.19, 0.012, 14).translate(u, y(0.006), v), steel, 'powder');
    d.rod([u, y(0.012), v], [u, y(0.72), v], 0.024, stainless, 'stainless', 8);
    d.add(new THREE.TorusGeometry(0.14, 0.009, 4, 14).rotateX(halfPi).translate(u, y(0.3), v), stainless, 'stainless');
    d.add(new THREE.CylinderGeometry(0.165, 0.16, 0.04, 18).translate(u, y(0.74), v), oak, 'laminate');
  }
  // One phone on charge, its cable to the spine; a coffee on the other.
  if (second) {
    d.add(new THREE.CylinderGeometry(0.043, 0.036, 0.11, 16).translate(x - 0.38, 1.148, z - 0.3), white, 'laminate');
    d.add(new THREE.CylinderGeometry(0.047, 0.047, 0.012, 16).translate(x - 0.38, 1.209, z - 0.3), 0x2b2b2b, 'laminate');
  } else {
    d.box(x + 0.32, 1.097, z + 0.3, 0.075, 0.008, 0.155, 0x0d0e10, 'laminate', 0.004, 0.4);
    d.box(x + 0.32, 1.1015, z + 0.3, 0.066, 0.001, 0.14, glow(0x3a5a78, 0.35), 'light', 0, 0.4);
    d.pipe([[x + 0.29, 1.098, z + 0.23], [x + 0.2, 1.098, z + 0.12], [x + 0.08, 1.11, z + 0.07], [x + 0.075, 1.155, z + 0.046]], 0.0018, white, 'laminate', 6, 4);
  }
}

// Phone charging lockers in the west pylon's face to the concourse: three
// rows of four doors with keypads, flush with the lining.
function chargeLockers(d, svc) {
  const x = islandAt(-1)[0] + 0.7, z = islandAt(-1)[1], m = faceMatrix(x, 0, z, halfPi);
  const part = (bw, bh, bd, px, py, pz, color, kind) => d.add(new THREE.BoxGeometry(bw, bh, bd).translate(px, py, pz).applyMatrix4(m), color, kind);
  part(1.1, 0.92, 0.03, 0, 1.62, 0.015, 0x2a2d30, 'powder');
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) {
    const u = -0.39 + i * 0.26, y = 1.3 + r * 0.28;
    part(0.248, 0.268, 0.008, u, y, 0.034, 0xb9bec2, 'stainless');
    part(0.05, 0.07, 0.004, u + 0.08, y + 0.04, 0.039, 0x101214, 'laminate');
    part(0.008, 0.008, 0.002, u + 0.08, y - 0.01, 0.0405, glow(r * 4 + i === 5 ? 0xff3a2a : 0x3adf6a, 1.4), 'light');
  }
  svc('lockers', 1.08, 0.135, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 2.17, 0.031)));
}

// The help desks keep the old check-in counters' bodies. The overhead
// sign hangs from the deck on rods, above head height.
function helpDesks(d, P, level, svc) {
  deskBodies(d, P);
  for (const dx of island.desks) {
    const x = island.x + dx, v = island.z, f = v + 0.65;
    // Leaflet rack: clear acrylic steps with three folded timetables.
    d.box(x - 0.42, 1.18, f - 0.12, 0.26, 0.16, 0.09, 0xd8e4ea, 'glass');
    for (let i = 0; i < 3; i++) {
      d.box(x - 0.505 + i * 0.085, 1.21, f - 0.12 + 0.012, 0.075, 0.15, 0.004, [0x1f6b8a, 0xf2c21b, 0xc33b52][i], 'laminate');
    }
  }
  const sx = island.x + (island.desks[0] + island.desks[1]) / 2, y = 2.72;
  // The case shares one backplate and suspension with the queue indicator.
  for (const k of sides) (level.hallSigns ??= []).push(['I', sx, y, island.z + k * 0.0198, .88, .22, k > 0 ? 0 : Math.PI, false, 0]);
  d.box(sx, y + .12, island.z, .9, .02, .055, alu, 'glass');
  for (const k of sides) {
    const px = sx + k * .34;
    d.rod([px, y + 0.13, island.z], [px, roofUnder(island.z) - 0.01, island.z], 0.006, alu, 'glass', 6);
  }
  // Queue display under the sign, facing the waiting line.
  const m = faceMatrix(sx, 0, island.z + .025, 0);
  d.box(sx, y - .25, island.z, .50, .14, .05, 0x16181a, 'laminate');
  for (const k of sides) d.rod([sx + k*.18, y - .18, island.z], [sx + k*.18, y - .108, island.z], .006, alu, 'glass', 8);
  svc('serving', .46, .115, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, y - .25, 0.0005)), { glow: true });
  // A plain 45 mm wait line leaves 1 m clear for the current customer.
  const line = island.z + island.half[1] + 1;
  d.box(sx, 0.0118, line, 1.83, 0.0016, 0.045, 0xb6a56f, 'laminate');
}

// Help desk bodies: perforated stainless front in a 30 mm frame, laminate
// body, 30 mm worktop with a 6 mm radius, a black plinth set back 60 mm
// and the agent's monitor, its back to the passengers.
function deskBodies(d, P) {
  const s = 1;
  for (const dx of island.desks) {
    const x = island.x + dx, v = island.z, f = v + s * 0.65;
    d.box(x, 0.05, v, 1.13, 0.1, 1.18, 0x0e0f10, 'powder');
    d.box(x, 0.585, v, 1.25, 0.97, 1.3, 0xd7d9d8, 'laminate');
    d.add(new THREE.PlaneGeometry(1.19, 0.91).rotateY(s > 0 ? 0 : Math.PI).translate(x, 0.585, f + s * 0.001), 0x0b0c0d, 'powder');
    P.add(P.perf, uvPlane(1.19, 0.91, 0.006, 0.006).rotateY(s > 0 ? 0 : Math.PI).translate(x, 0.585, f + s * 0.005));
    for (const e of sides) {
      d.box(x + e * 0.612, 0.585, f + s * 0.004, 0.034, 0.97, 0.012, 0xc4c9cd, 'stainless');
      d.box(x, 0.585 + e * 0.47, f + s * 0.004, 1.19, 0.03, 0.012, 0xc4c9cd, 'stainless');
    }
    d.box(x, 1.085, v, 1.29, 0.03, 1.34, 0xe6e6e2, 'laminate', 0.006);
    d.box(x, 1.47, v + s * 0.012, 0.56, 0.36, 0.06, 0x1a1c1e, 'laminate', 0.008);
    d.box(x, 1.2, v - s * 0.03, 0.06, 0.2, 0.04, powderDark, 'powder');
    d.box(x, 1.105, v - s * 0.03, 0.22, 0.01, 0.16, powderDark, 'powder');
    d.box(x + 0.32, 1.108, v - s * 0.35, 0.44, 0.016, 0.15, 0x1a1c1e, 'laminate');
  }
}

// Ticket counter bodies over their colliders: a toe recess, stainless
// panels 0.6 m wide with 4 mm reveals (or the café's oak staves), laminate
// sides and back, and a bullnose top. Behind the glass sit the agents'
// screens and keyboards under a warm 3500 K glow.
function ticketCounters(d, P, svc) {
  for (const kiosk of counters) {
    const { x, w, face, panels, veneer, top, desks, bay } = kiosk;
    counterEnds(d, svc, kiosk);
    const { lip: zf, core, chase, middle: zb, deep } = worktop(kiosk);
    const toe = panels ? 0.1 : 0.15;
    d.box(x, toe / 2, chase, w - 0.12, toe, core - 0.12, 0x0e0f10, 'powder');
    d.box(x, (toe + 1.12) / 2, chase, w, 1.12 - toe, core, 0xd7d9d8, 'laminate');
    if (core < deep) {
      const span = deep - core - 0.035;
      for (let i = 0; i <= desks.length; i++) {
        const u = desks[0] + (i - 0.5) * bay;
        d.box(u, 0.56, zf - face * (core + span/2), 0.033, 1.12, span, 0x929391, 'laminate');
      }
    }
    if (veneer) {
      // The older west counter keeps its oak facing above a replaceable
      // kick plate. The front and sides meet under a narrow steel return.
      const n = 5, step = w / n;
      for (let i = 0; i < n; i++) {
        const u = x - w / 2 + (i + 0.5) * step;
        d.box(u, 0.71, zf - 0.011, step - 0.004, 0.812, 0.022, i % 2 ? 0xac744b : 0x9d6338, 'oak');
      }
      d.box(x, 0.2, zf - 0.011, w, 0.2, 0.022, 0xc6bfb5, 'stainless');
      d.box(x, 0.304, zf - 0.014, w, 0.013, 0.025, alu, 'glass');
      for (const k of sides) {
        const u = x + k * (w / 2 - 0.014);
        d.box(u, 0.609, zf - 0.021, 0.027, 1.018, 0.01, alu, 'stainless');
        d.box(u + k * 0.018, 0.607, zb - 0.008, 0.009, 1.014, deep + 0.016, 0x915c38, 'oak');
      }
      for (let i = 0; i <= n; i++) {
        const u = x + (i - n / 2) * (w - 0.116) / n;
        d.bolt(u, 0.202, zf - 0.022, 0.009, anodised, 0, 0, -1);
      }
    } else if (panels) {
      const n = Math.round(w / 0.6), pw = w / n;
      d.box(x, (toe + 1.12) / 2, zf + face * 0.002, w, 1.12 - toe, 0.004, 0x0b0c0d, 'powder');
      for (let i = 0; i < n; i++) {
        P.add(P.steel, new THREE.BoxGeometry(pw - 0.004, 1.12 - toe - 0.004, 0.012).translate(x - w / 2 + (i + 0.5) * pw, (toe + 1.12) / 2, zf + face * 0.008));
      }
    }
    d.box(x, 1.15, zb, w + 0.04, 0.06, deep + 0.02, top, 'laminate');
    // Ticket counters have an oak nosing, banded onto the laminate top.
    const nosing = desks.length ? 0xa8805a : top;
    // Only the outer half of the bullnose is exposed. Its two tangents
    // meet the top and underside and its end caps butt up to the slab.
    d.add(new THREE.CylinderGeometry(0.03, 0.03, w + 0.04, 12, 1, false, -face * halfPi, Math.PI)
      .rotateZ(halfPi).translate(x, 1.15, zf + face * 0.01), nosing, 'laminate');
    // The 12 mm inlay sits flat. A raised 4 mm strip flickered into
    // individual dashes on the long, brightly lit customer approach.
    if (desks.length) d.add(new THREE.PlaneGeometry(w + 0.04, 0.012)
      .rotateX(-halfPi).translate(x, 1.1807, zf - face * 0.006), 0x795f42, 'laminate');
    for (const cx of desks) ticketDesk(d, svc, kiosk, cx);
    if (desks.length && !veneer) staffWell(d, svc, kiosk);
  }
}

function staffWell(d, svc, kiosk) {
  const { x, z, depth } = kiosk;
  for (const seat of parkedStools(kiosk)) staffChair(d, ...seat);
  const pin = faceMatrix(x + 0.2, 1.98, z-depth/2+0.31, 0);
  d.add(new THREE.BoxGeometry(0.56, 0.74, 0.018).translate(0, 0, 0.009).applyMatrix4(pin), alu, 'glass');
  svc('pinboard', 0.52, 0.7, pin.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.0185)));
}

// Counter-height task chair: five-star base on castors, gas column,
// footring, upholstered seat and back.
function staffChair(d, x, z, yaw) {
  const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z);
  const add = (g, color, kind) => d.add(g.applyMatrix4(m), color, kind);
  for (let i = 0; i < 5; i++) {
    const a = i * 2 * Math.PI / 5;
    add(new THREE.BoxGeometry(0.3, 0.025, 0.04).translate(0.15, 0.075, 0).rotateY(a), 0x1a1c1e, 'powder');
    add(new THREE.CylinderGeometry(0.029, 0.029, 0.03, 10).rotateX(halfPi).translate(0.29, 0.029, 0).rotateY(a), 0x0b0c0d, 'laminate');
    add(new THREE.BoxGeometry(0.018, 0.02, 0.012).translate(0.29, 0.058, 0).rotateY(a), 0x414449, 'powder');
  }
  add(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 10).translate(0, 0.09, 0), 0x1a1c1e, 'powder');
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.626, 8).translate(0, 0.425, 0), 0x6b7175, 'stainless');
  // The height-adjustable footrest clamps to the centre column.
  add(new THREE.CylinderGeometry(0.033, 0.033, 0.04, 10).translate(0, 0.42, 0), 0x373d40, 'powder');
  for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.18, 0.013, 0.018)
    .translate(0.12, 0.42, 0).rotateY(i * 2 * Math.PI / 3), 0x6b7175, 'stainless');
  add(new THREE.TorusGeometry(0.21, 0.01, 6, 18).rotateX(halfPi).translate(0, 0.42, 0), 0x6b7175, 'stainless');
  add(roundBox(0.46, 0.07, 0.44, 0.03).translate(0, 0.77, 0), 0x22313b, 'laminate');
  add(new THREE.BoxGeometry(0.05, 0.3, 0.03).translate(0, 0.9, -0.21), 0x1a1c1e, 'powder');
  add(roundBox(0.42, 0.36, 0.06, 0.03).translate(0, 1.15, -0.24).rotateX(0), 0x22313b, 'laminate');
}

// ------------------------------------------------------------------ portals

// A prism standing on a plan outline [[x, z], ...] between two heights.
function prism(outline, y0, y1) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  return new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-halfPi).translate(0, y0, 0);
}
// A rectangle in plan with 20 mm chamfers on its corners.
function chamfered(x0, x1, z0, z1, c = 0.02) {
  return [[x0 + c, z0], [x1 - c, z0], [x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c]];
}

// The ticket-control openings are cast in place: board-marked concrete
// jambs wrapping the wall ends 30 mm proud, a lintel under the sign, and
// 20 mm chamfers on every arris. Where a canted shop unit meets the wall
// the jamb's return is cut short. The old ticket room's end wall beside
// the west opening is the same concrete, wrapped round the dark slab.
function portals(P) {
  const cast = g => P.add(P.concrete, worldUV(g, 1.2));
  for (const s of sides) {
    const x = 11.7 * s, zc = 3.05 * s, top = 3.4, ret = k => (k === s ? 0.06 : 0.3);
    for (const k of sides) {
      const a = zc + k * 1.48, b = zc + k * (1.5 + ret(k));
      cast(prism(chamfered(x - 0.21, x + 0.21, Math.min(a, b), Math.max(a, b)), 0, 3.1));
    }
    const z0 = zc - 1.5 - ret(-1), z1 = zc + 1.5 + ret(1);
    const section = new THREE.Shape([[-0.23, top], [-0.23, 3.12], [-0.21, 3.1], [0.21, 3.1], [0.23, 3.12], [0.23, top]].map(([u, v]) => new THREE.Vector2(u, v)));
    cast(new THREE.ExtrudeGeometry(section, { depth: z1 - z0, bevelEnabled: false }).translate(x, 0, z0));
  }
  cast(prism(chamfered(-13.21, -11.86, -4.55, -4.38), 0, 4.33));
}

// ------------------------------------------------------------------ lobby finish

// The team lobbies at night, after the St Pancras ticket hall and the
// Amsterdam Centraal tunnels: oak slats below, dark perforated metal above
// and overhead, and recessed linear lights in a 3 m grid. Back wall slats:
// 45 mm oak on 60 mm centres over black felt, after the Tallinn D-terminal.
const lobby = { x0: 33.25, x1: 40.6, z: 12.5, ceiling: 5.0, slatTop: 2.8 };
const lobbyLight = glow(0xe8f0ff, 3.2);

function lobbyFinish(d, P) {
  for (const s of sides) {
    const wx = lobby.x1 * s, mid = (lobby.x0 + lobby.x1) / 2 * s, width = lobby.x1 - lobby.x0;
    for (const [a, b] of [[-12.5, -4.2], [-4.2, 4.2], [4.2, 12.5]]) {
      d.box(wx - s * 0.009, 0.05, (a + b) / 2, 0.018, 0.1, b - a, 0xc4c9cd, 'stainless');
      // Anodised capping over the slat ends: 50 mm high, 36 mm deep.
      d.box(wx - s * 0.018, lobby.slatTop + 0.005, (a + b) / 2, 0.036, 0.05, b - a, 0x3a3e42, 'stainless');
      d.box(wx - s * 0.0362, lobby.slatTop + 0.005, (a + b) / 2, 0.0004, 0.006, b - a, 0x8d9397, 'stainless');
    }
    // The oak runs stop in anodised channels against the end walls, and
    // against the tiles at z = 4.2.
    if (s > 0) for (const z of [-lobby.z + 0.016, 4.2, lobby.z - 0.016]) d.box(wx - s * 0.018, (lobby.slatTop + 0.08) / 2, z, 0.036, lobby.slatTop - 0.12, 0.032, 0x3a3e42, 'stainless');
    // The slats are drawn on the plane of their faces (P.slats), so the
    // pattern is filtered instead of beating against the pixel grid.
    // The west lobby is the lift and stair core: porcelain instead of oak.
    // The east lobby's north half, by the tram doors, is lined in green
    // glazed tile with the ticket machines set into it.
    const ly = (lobby.slatTop + 0.1) / 2, lh = lobby.slatTop - 0.1;
    if (s > 0) {
      P.add(P.slats, new THREE.PlaneGeometry(lobby.z + 4.2, lh).rotateY(-halfPi).translate(wx - 0.022, ly, (4.2 - lobby.z) / 2));
      P.add(P.glazed, uvPlane(lobby.z - 4.2, lh, 1.2, 0.6).rotateY(-halfPi).translate(wx - 0.022, ly, (4.2 + lobby.z) / 2));
    } else P.add(P.porcelain, uvPlane(2 * lobby.z, lh, 1.2, 0.6).rotateY(halfPi).translate(wx + 0.022, ly, 0));
    // Above the slats: perforated anthracite panels in two courses.
    perforated(d, P, { axis: 'x', c: wx, room: -s }, -lobby.z, lobby.z, lobby.slatTop + 0.02, lobby.ceiling + 0.13, 21, 2);
    // The end walls take the same panels between the stainless skirting,
    // mid rail and pilasters, with the route map and ticket machines.
    for (const k of sides) {
      const face = { axis: 'z', c: lobby.z * k, room: -k };
      for (const [a, b, y0, y1] of [[33.25, 34.17, 0.37, 3.44], [34.17, 39.71, 0.37, 3.44], [39.71, 40.6, 0.37, 3.44], [33.25, 40.6, 3.52, 5.15]]) {
        perforated(d, P, face, Math.min(a * s, b * s), Math.max(a * s, b * s), y0, y1, Math.max(1, Math.round((b - a) / 1.2)), 1);
      }
    }
    // Ceiling: dark perforated tiles on a 600 mm grid, with the light
    // lines set flush in anodised trims.
    P.add(P.ceiling, uvPlane(width, 2 * lobby.z, 0.6, 0.6).rotateX(halfPi).translate(mid, lobby.ceiling, 0));
    const y = lobby.ceiling - 0.0045;
    const line = (x, z, lx, lz) => {
      d.box(x, y, z, lx, 0.006, lz, lobbyLight, 'light');
      for (const e of sides) {
        d.box(x + (lx < lz ? e * (lx / 2 + 0.008) : 0), y - 0.002, z + (lx < lz ? 0 : e * (lz / 2 + 0.008)),
          lx < lz ? 0.016 : lx + 0.03, 0.01, lx < lz ? lz + 0.03 : 0.016, anodised, 'laminate');
      }
    };
    const { along, pitch, count, width: beam, length } = lobbyLines;
    for (const x of along) for (let i = 0; i < count; i++) {
      line(s * x, (i - (count - 1) / 2) * pitch, beam, length);
    }
  }
}

// The west lobby is the building's lift, stair and toilet core: two lift
// landing doors with a call station and position indicators, the stair
// door (a fire door with a vision panel) and the toilets, on the porcelain
// back wall. All are closed and stand under 50 mm off the lining; none
// adds a collider. World z of each element along the wall.
// The lifts pair up south of centre, where the lobby's long view finds them.
const core = { x: -lobby.x1, lifts: [-3.75, -5.45], stairs: -8.3, toilets: 7, notice: -9.6, face: 0.022 };

function liftCore(d, P, svc) {
  const wall = z => faceMatrix(core.x, 0, z, halfPi), face = core.face;
  const at = (m, x, y, z) => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const piece = (m, bw, bh, bd, x, y, z, color, kind) => d.add(new THREE.BoxGeometry(bw, bh, bd).translate(x, y, z).applyMatrix4(m), color, kind);
  core.lifts.forEach((z, i) => {
    const m = wall(z), w = 1.1, h = 2.2;
    // A slim stainless architrave 15 mm proud, square in the opening; the
    // brushed landing doors sit 5 mm behind its face and meet at a 12 mm
    // dark slot, wide enough to stay one unbroken line from across the
    // lobby (a hairline seam broke up into dashes).
    for (const k of sides) piece(m, 0.07, h, 0.015, k * (w / 2 + 0.035), h / 2, face + 0.0075, stainless, 'stainless');
    piece(m, w + 0.14, 0.07, 0.015, 0, h + 0.035, face + 0.0075, stainless, 'stainless');
    for (const k of sides) P.add(P.steel, new THREE.BoxGeometry(w / 2 - 0.006, h, 0.008).translate(k * (w / 4 + 0.0015), h / 2, face + 0.006).applyMatrix4(m));
    piece(m, 0.012, h, 0.002, 0, h / 2, face + 0.0102, 0x1a1c1e, 'powder');
    piece(m, w + 0.12, 0.006, 0.09, 0, 0.011, face + 0.045, alu, 'glass');
    piece(m, 0.3, 0.12, 0.02, 0, h + 0.22, face + 0.01, 0x0a0b0c, 'glass');
    svc('liftDigit', 0.2, 0.1, at(m, 0, h + 0.22, face + 0.0205), { glow: true });
    // Landing call station beside each car on its outer side: a brushed
    // plate with up and down buttons (up lit), a tactile level plate and
    // the car's number.
    const mc = at(m, (i ? 1 : -1) * (w / 2 + 0.25), 0, 0);
    piece(mc, 0.15, 0.4, 0.008, 0, 1.05, face + 0.004, stainless, 'stainless');
    piece(mc, 0.152, 0.402, 0.004, 0, 1.05, face + 0.002, 0x2a2d30, 'powder');
    for (const [y, lit] of [[1.12, true], [0.98, false]]) {
      d.add(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 20).rotateX(halfPi).translate(0, y, face + 0.013).applyMatrix4(mc), 0xb9bec2, 'stainless');
      d.add(new THREE.RingGeometry(0.026, 0.033, 20).translate(0, y, face + 0.0085).applyMatrix4(mc), lit ? glow(0x46a8ff, 1.6) : 0x3a3e42, lit ? 'light' : 'powder');
      // Arrow on the button face.
      d.add(new THREE.CircleGeometry(0.012, 3).rotateZ(y > 1.05 ? halfPi : -halfPi).translate(0, y, face + 0.0185).applyMatrix4(mc), 0x2a2d30, 'powder');
    }
    piece(mc, 0.06, 0.04, 0.003, 0, 1.22, face + 0.0095, 0x1a1c1e, 'powder');
    piece(mc, 0.03, 0.022, 0.002, 0, 1.22, face + 0.0115, 0xd9dcdd, 'laminate');
  });
  const mc = wall((core.lifts[0] + core.lifts[1]) / 2);
  piece(mc, .74, .20, 0.012, 0, 2.66, face + 0.006, 0x111315, 'laminate');
  svc('lifts', .72, .18, at(mc, 0, 2.66, face + 0.0125));
  // Single doors in a steel frame, with kick and push plates and a sign.
  const door = (z, leaf, kind, [id, sw, sh]) => {
    const m = wall(z), w = 1.0, h = 2.1;
    for (const k of sides) piece(m, 0.06, h, 0.03, k * (w / 2 + 0.03), h / 2, face + 0.015, 0x3a3f44, 'powder');
    piece(m, w + 0.12, 0.06, 0.03, 0, h + 0.03, face + 0.015, 0x3a3f44, 'powder');
    piece(m, w - 0.006, h - 0.006, 0.01, 0, h / 2, face + 0.005, leaf, kind);
    piece(m, w - 0.04, 0.25, 0.003, 0, 0.14, face + 0.0115, 0xb9bec2, 'stainless');
    piece(m, 0.1, 0.32, 0.003, w / 2 - 0.12, 1.15, face + 0.0115, 0xb9bec2, 'stainless');
    for (const y of [0.25, 1.05, 1.85]) piece(m, 0.014, 0.1, 0.012, -w / 2 + 0.004, y, face + 0.016, 0x8d9397, 'stainless');
    piece(m, sw + 0.02, sh + 0.02, 0.012, 0, h + 0.32, face + 0.006, 0x111315, 'laminate');
    svc(id, sw, sh, at(m, 0, h + 0.32, face + 0.0125));
    return m;
  };
  const ms = door(core.stairs, 0x55616b, 'powder', ['stairs', .60, .15]);
  piece(ms, 0.17, 0.92, 0.004, -0.15, 1.4, face + 0.0115, 0xb9bec2, 'stainless');
  piece(ms, 0.13, 0.88, 0.003, -0.15, 1.4, face + 0.0125, 0x10161a, 'glass');
  svc('fireShut', 0.2, 0.1, at(ms, 0.25, 1.6, face + 0.0108));
  door(core.toilets, 0xb48c60, 'laminate', ['toilets', .84, .14]);
  // Fire action notice in a clip frame.
  const mn = wall(core.notice);
  piece(mn, 0.31, 0.45, 0.008, 0, 1.5, face + 0.004, 0xd9dcdd, 'stainless');
  svc('fireAction', 0.28, 0.42, at(mn, 0, 1.5, face + 0.0085));
}

// Perforated metal panels on a wall face, n columns by `rows`, each 6 mm
// off a dark backing with 12 mm shadow gaps. `face` is a wall run.
function perforated(d, P, face, from, to, y0, y1, n, rows) {
  const w = wallFace(face), step = (to - from) / n, h = (y1 - y0) / rows;
  w.plane(d, (from + to) / 2, (y0 + y1) / 2, 0.002, to - from, y1 - y0, gap, 'laminate');
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
    const [x, z] = w.at(from + (i + 0.5) * step, 0.008);
    P.add(P.acoustic, uvPlane(step - 0.012, h - 0.012, 0.016, 0.016).rotateY(w.yaw).translate(x, y0 + (j + 0.5) * h, z));
  }
  // The 12 mm shadow gaps as anti-aliased lines (seamMesh).
  for (let i = 1; i < n; i++) wallSeam(w, from + i * step, y0, y1, 0.009, 0.006);
  for (let j = 1; j < rows; j++) {
    const [xa, za] = w.at(from, 0.009), [xb, zb] = w.at(to, 0.009);
    seam([xa, y0 + j * h, za], [xb, y0 + j * h, zb], [0, 1, 0], 0.006);
  }
}
// A vertical joint at u along a wall face, off the wall by off.
function wallSeam(w, u, y0, y1, off, half) {
  const [x, z] = w.at(u, off);
  seam([x, y0, z], [x, y1, z], w.axis === 'z' ? [1, 0, 0] : [0, 0, 1], half);
}

// One fascia fits both the concourse and the ferry ends of the lobbies.
// Its rear datum is the finished wall. Controls project at most 65 mm.
export function recessedTicketMachine(d, P, svc, x, wz, yaw) {
  const m = faceMatrix(x, 0, wz, yaw);
  const part = (w, h, depth, dx, y, off, color, kind) => d.add(new THREE.BoxGeometry(w, h, depth).translate(dx, y, off + depth / 2).applyMatrix4(m), color, kind);
  // A face quad from the service atlas, off metres out from the wall.
  const face = (id, w, h, dx, y, off, glowing) => svc(id, w, h, m.clone().multiply(new THREE.Matrix4().makeTranslation(dx, y, off)), { glow: glowing });
  P.add(P.steel, new THREE.BoxGeometry(0.592, 1.032, 0.03).translate(0, 1.004, 0.015).applyMatrix4(m));
  part(0.404, 0.294, 0.008, 0, 1.066, 0.03, 0x101214, 'laminate');
  // Screen: the ticket menu (TidewayArtwork), set 27 mm back in a 35 mm
  // black bezel.
  face('tvmUI', 0.4, 0.29, 0, 1.066, 0.0385, true);
  for (const v of [-1, 1]) {
    part(0.48, 0.035, 0.035, 0, 1.066 + v * 0.1625, 0.03, 0x0c0d0e, 'laminate');
    part(0.04, 0.29, 0.035, v * 0.22, 1.066, 0.03, 0x0c0d0e, 'laminate');
  }
  // Card reader with its contactless face, note slot, PIN pad and tray.
  part(0.13, 0.17, 0.012, 0.2, .79, 0.03, 0x1b1d1f, 'laminate');
  face('tvmReader', 0.12, 0.156, 0.2, .79, 0.0425);
  part(0.012, 0.006, 0.002, 0.171, .846, 0.0425, glow(0x3cff6a, 2), 'light');
  part(0.16, 0.012, 0.006, -0.16, .83, 0.03, 0x050506, 'laminate');
  // Sixteen 6 mm keys on a black plate, each legend printed on its top.
  part(0.13, 0.11, 0.004, -0.03, .74, 0.03, 0x0c0d0e, 'laminate');
  for (let i = 0; i < 16; i++) {
    const kx = -0.075 + (i % 4) * 0.03, ky = .7775 - Math.floor(i / 4) * 0.025;
    part(0.026, 0.021, 0.006, kx, ky, 0.034, 0x2c2f32, 'laminate');
    face('tvmKey' + i, 0.026, 0.021, kx, ky, 0.0403);
  }
  // Return pocket. The bottom and side cheeks reach out below the opening.
  part(.296, .100, .004, 0, .59, .03, 0x090a0b, 'laminate');
  part(.304, .006, .035, 0, .537, .03, 0x888f91, 'stainless');
  part(.304, .012, .004, 0, .546, .061, 0x969c9e, 'stainless');
  for (const v of sides) part(.004, .039, .031, v*.15, .5595, .03, 0x767d80, 'stainless');
}

function lobbyTicketMachines(d, P, level, svc) {
  for (const s of sides) {
    const z = -lobby.z+.007;
    for (const x of [34.85,35.65]) recessedTicketMachine(d, P, svc, x*s, z, 0);
    (level.hallSigns ??= []).push(['i',35.25*s,1.87,z,.64,.16,0]);
  }
}

// Square stainless floor gullies with slotted grates.
function drains(d) {
  for (const [x, z] of [[-4.4, -8.6], [4.4, 8.6], [15.4, 7.8], [-16, 0.6], [-10.2, -1.2], [10.2, 1.2]]) {
    const g = [];
    const flat = (w, dd, px, pz, y) => g.push(new THREE.PlaneGeometry(w, dd).rotateX(-halfPi).translate(x + px, y, z + pz));
    for (const k of sides) { flat(0.32, 0.02, 0, k * 0.15, 0.0138); flat(0.02, 0.28, k * 0.15, 0, 0.0138); }
    for (let i = -4; i <= 4; i++) flat(0.012, 0.28, i * 0.03, 0, 0.0141);
    d.add(merge(g), 0x9ca2a6, 'glass');
    d.add(new THREE.PlaneGeometry(0.28, 0.28).rotateX(-halfPi).translate(x, 0.0136, z), 0x0d0e0f, 'laminate');
  }
}

// ------------------------------------------------------------------ lobbies

// Team lobbies get the hall's lining on the inside of the gate wall, and
// housed linear fittings over each exit approach.
// The west lobby is the lift and toilet core, so its gate wall is not the
// east lobby's TIDEWAY wall (oak flutes and lightbox, TidewayDetail and
// tideway.js, east only). Between the doors it takes the core's porcelain
// to dado height, and the lobby's services stand on it: a bottle-refill
// fountain, the help point and a defibrillator cabinet with their signs.
// All are wall-mounted, under 200 mm deep, with no collider.
function westGateWall(d, P, svc) {
  const x = -lobby.x0, from = -6.95, to = 6.95;
  const m = z => faceMatrix(x, 0, z, -halfPi);
  const part = (mz, w, h, depth, px, py, pz, color, kind) => d.add(new THREE.BoxGeometry(w, h, depth).translate(px, py, pz + depth / 2).applyMatrix4(m(mz)), color, kind);
  const face = (mz, id, w, h, px, py, pz, glowing) => svc(id, w, h, m(mz).multiply(new THREE.Matrix4().makeTranslation(px, py, pz)), { glow: glowing });
  P.add(P.porcelain, uvPlane(to - from, 2.3, 1.2, 0.6).rotateY(-halfPi).translate(x - 0.016, 1.25, (from + to) / 2));
  for (const z of [from, to]) d.box(x - 0.012, 1.25, z, 0.024, 2.3, 0.02, 0x3a3e42, 'stainless');
  // Refill fountain: brushed body, the dark bottle alcove with its spout,
  // sensor and drip grille, a lit fill counter, the sign above.
  // The body is a frame round an open alcove 340 x 460 mm and 165 mm deep,
  // lit by a blue strip under its head: a chrome spout hangs from the head
  // over a slotted stainless drip tray that stands 15 mm proud of the face.
  const zr = -1.75;
  part(zr, 0.46, 0.4, 0.18, 0, 1.43, 0.016, stainless, 'stainless');
  part(zr, 0.46, 0.24, 0.18, 0, 0.65, 0.016, stainless, 'stainless');
  for (const k of sides) part(zr, 0.06, 0.46, 0.18, k * 0.2, 1.0, 0.016, stainless, 'stainless');
  part(zr, 0.34, 0.46, 0.012, 0, 1.0, 0.016, 0x1b1f23, 'laminate');
  for (const k of sides) part(zr, 0.004, 0.46, 0.165, k * 0.168, 1.0, 0.028, 0x6d7377, 'stainless');
  part(zr, 0.34, 0.004, 0.165, 0, 1.228, 0.028, 0x6d7377, 'stainless');
  part(zr, 0.3, 0.006, 0.006, 0, 1.222, 0.17, glow(0x5fc8ff, 1.6), 'light');
  // Spout: a chrome nozzle on a short arm from the alcove head.
  const sm = m(zr);
  d.add(new THREE.CylinderGeometry(0.01, 0.01, 0.09, 12).rotateX(halfPi).translate(0, 1.2, 0.075).applyMatrix4(sm), 0xd2d6d9, 'stainless');
  d.add(new THREE.CylinderGeometry(0.014, 0.011, 0.05, 12).translate(0, 1.175, 0.12).applyMatrix4(sm), 0xd2d6d9, 'stainless');
  d.add(new THREE.CylinderGeometry(0.006, 0.006, 0.003, 10).translate(0, 1.149, 0.12).applyMatrix4(sm), 0x15181b, 'laminate');
  // Drip tray with its slots, proud of the face.
  part(zr, 0.32, 0.02, 0.189, 0, 0.78, 0.016, 0xb4babd, 'stainless');
  part(zr, 0.32, 0.03, 0.006, 0, 0.785, 0.205, 0xb4babd, 'stainless');
  for (let i = -6; i <= 6; i++) part(zr, 0.007, 0.002, 0.14, i * 0.022, 0.7905, 0.045, 0x0c0d0e, 'powder');
  part(zr, 0.12, 0.035, 0.004, 0, 1.42, 0.196, glow(0x2ac6ff, 1.4), 'light');
  part(zr, 0.03, 0.03, 0.004, 0.15, 1.42, 0.196, 0x0c0d0e, 'powder');
  part(zr, 0.42, 0.29, 0.02, 0, 1.92, 0.016, 0xe9ecec, 'laminate');
  face(zr, 'refill', 0.4, 0.274, 0, 1.92, 0.0365);
  // Help point: stainless plate with the intercom face.
  part(0, 0.32, 0.44, 0.02, 0, 1.45, 0.016, stainless, 'stainless');
  face(0, 'helpPoint', 0.3, 0.4, 0, 1.45, 0.0365, true);
  // Defibrillator cabinet: green powder coat, a window on to the yellow
  // AED inside, an alarm label, and the sign above.
  const za = 1.75;
  part(za, 0.42, 0.52, 0.16, 0, 1.28, 0.016, 0x168a48, 'powder');
  part(za, 0.3, 0.3, 0.004, 0, 1.3, 0.176, 0x0d1a12, 'glass');
  part(za, 0.2, 0.2, 0.08, 0, 1.28, 0.06, 0xf0c419, 'powder');
  part(za, 0.08, 0.05, 0.002, 0, 1.11, 0.176, 0xe6e8e6, 'laminate');
  part(za, 0.06, 0.012, 0.03, 0.12, 1.5, 0.176, 0x0c0d0e, 'powder');
  part(za, 0.42, 0.3, 0.02, 0, 1.86, 0.016, 0xe9ecec, 'laminate');
  face(za, 'aed', 0.4, 0.274, 0, 1.86, 0.0365, true);
}

function lobbies(d, put, P) {
  for (const s of sides) {
    lineWall(d, put, { axis: 'x', c: s * 33.25, room: s, from: -12.5, to: 12.5, top: 5.15, holes: [[-9, 4, 3.65], [9, 4, 3.65]], perf: true }, P);
    for (const k of sides) {
      const z = 9 * k, tint = k < 0 ? 0xdcebff : 0xffdcb8;
      for (const p of [-1, 1]) {
        const cx = s * (36.8 + p * 1.8);
        d.box(cx, 4.989, z, 3.5, 0.022, 0.09, alu, 'glass');
        d.box(cx, 4.976, z, 3.44, 0.006, 0.05, glow(tint, 1.5), 'light');
        for (const e of sides) d.box(cx + e * 1.756, 4.989, z, 0.012, 0.028, 0.096, anodised, 'laminate');
      }
    }
  }
}

// ------------------------------------------------------------------ lightboxes

// The station titles, redrawn for indoor lightboxes. Indoors they are
// maintained: a clean diffuser face in a 25 mm anodised return frame with
// concealed fixings, as on the reference terminals. A 3 mm radius would be
// sub-pixel at reading distance, so the frame is a plain box.
const ink = '#071c30', mint = '#4bf4ed', rose = '#ff609d', sand = '#ffbf56';
// Zone signs name a place only where you enter it (thresholds, the gate,
// the lobby doors). Amenities get small pictogram signs, shops their own
// fascias, the café a brand fascia, and the island faces point the way.
const titles = {
  sales: ['SALES', mint, 'Tickets & fares', '1'],
  changes: ['CHANGES', mint, 'Rebooking & refunds', '2'],
};
// Pictograms on a unit square centred on 0, in the given colour.
function pictogram(c, kind, col) {
  c.fillStyle = col; c.strokeStyle = col;
  if (kind === 'info') {
    c.beginPath(); c.arc(0, -0.27, 0.09, 0, Math.PI * 2); c.fill();
    c.fillRect(-0.07, -0.12, 0.14, 0.5); c.fillRect(-0.15, -0.12, 0.1, 0.07); c.fillRect(-0.15, 0.32, 0.3, 0.07);
  } else if (kind === 'ticket') {
    c.save(); c.rotate(-0.25);
    c.fillRect(-0.36, -0.2, 0.72, 0.4);
    c.globalCompositeOperation = 'destination-out';
    for (const x of [-0.36, 0.36]) { c.beginPath(); c.arc(x, 0, 0.08, 0, Math.PI * 2); c.fill(); }
    c.fillRect(-0.02, -0.16, 0.04, 0.32);
    c.restore();
  } else if (kind === 'case') {
    c.fillRect(-0.34, -0.16, 0.68, 0.48); c.fillRect(-0.12, -0.3, 0.24, 0.06); c.fillRect(-0.12, -0.3, 0.05, 0.16); c.fillRect(0.07, -0.3, 0.05, 0.16);
  }
}
// Cells drawn by hand: [id, half height, draw(c, w, h)].
const lightboxCells = [
  // The café's own backlit fascia: cream lettering on dark walnut, with
  // its crescent mark, nothing like the station's navy sign family.
  ['M', false, (c, w, h, type) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3a2618'); g.addColorStop(1, '#24170e');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) { c.fillStyle = `rgba(255,220,170,${0.02 + 0.02 * (i % 3)})`; c.fillRect(0, (i * 37) % h, w, 1); }
    c.fillStyle = '#ffe9c4'; c.beginPath(); c.arc(70, 64, 40, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2f1f14'; c.beginPath(); c.arc(86, 56, 36, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ffe9c4'; c.font = 'italic bold 66px Georgia, serif'; c.fillText('Moon Café', 132, 78, 350);
    c.fillStyle = '#d8a274'; c.font = '17px Georgia, serif'; c.fillText('C O F F E E   ·   P A S T R I E S', 136, 108, 340);
  }],
  ...[['i', 'ticket', 'Tickets'], ['I', 'info', 'Information']].map(([id, glyph, word]) => [id, false, (c, w, h, type) => {
    c.fillStyle = '#13283a'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f1f3ee'; c.fillRect(12, 12, 104, 104);
    c.save(); c.translate(64, 64); c.scale(92, 92); pictogram(c, glyph, '#13283a'); c.restore();
    type(word, 140, 86, 62, '#f1f3ee', 360);
  }]),
  // Shop fascias over the units: their own colours and names.
  ['news', true, (c, w, h, type) => {
    c.fillStyle = '#b3242c'; c.fillRect(0, 0, w, h);
    type('Harbour News', 18, 45, 36, '#ffffff', 250);
    type('NEWS · BOOKS · SNACKS · TRAVEL', 285, 40, 15, '#ffd9d2', 210);
  }],
  ['fx', true, (c, w, h, type) => {
    c.fillStyle = '#0f3b2e'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#d9b35b'; c.fillRect(0, h - 7, w, 3);
    c.fillStyle = '#e8cc85'; c.font = 'bold 34px Georgia, serif'; c.fillText('Quayside Exchange', 18, 42, 320);
    type('TRAVEL MONEY', 352, 40, 17, '#d9b35b', 145);
  }],
  ['luggage', true, (c, w, h, type) => {
    c.fillStyle = '#26323b'; c.fillRect(0, 0, w, h);
    c.save(); c.translate(36, 32); c.scale(42, 42); pictogram(c, 'case', '#f2c14e'); c.restore();
    type('Left luggage', 68, 44, 34, '#eef1ee', 250);
    type('OPEN 24 HOURS', 340, 40, 15, '#aab7bd', 160);
  }],
  // Header over the Pier 06 check-in desks, in the gate's sand colour.
  ['checkin', true, (c, w, h, type) => {
    c.fillStyle = '#13283a'; c.fillRect(0, 0, w, h);
    c.fillStyle = sand; c.fillRect(10, 8, 48, 48);
    c.save(); c.translate(34, 32); c.scale(40, 40); pictogram(c, 'case', ink); c.restore();
    type('Check-in', 72, 45, 36, '#f1f3ee', 200);
    type('PIER 06  ·  FOOT PASSENGERS', 250, 41, 16, sand, 250);
  }],
];

function lightboxAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1024;
  const c = canvas.getContext('2d'), cells = {};
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const type = (s, x, y, size, col, max) => { c.font = 'bold ' + size + 'px sans-serif'; c.fillStyle = col; c.fillText(s, x, y, max); };
  // Full 512 x 128 cells in reading order, then the half-height ones two
  // to a cell.
  let slot = 0, half = null;
  const place = (id, isHalf) => {
    if (isHalf && half) { const at = half; half = null; return (cells[id] = [at[0], at[1] + 64, 512, 64]); }
    const x = (slot % 2) * 512, y = Math.floor(slot / 2) * 128;
    slot++;
    if (isHalf) half = [x, y];
    return (cells[id] = [x, y, 512, isHalf ? 64 : 128]);
  };
  const backlight = (w, h) => {
    // Backlight: the LED rows behind the diffuser leave the middle a
    // little brighter than the ends and the edges by the case.
    c.globalCompositeOperation = 'multiply';
    c.translate(w / 2, h / 2); c.scale(1, 0.3 * h / 128);
    const lamp = c.createRadialGradient(0, 0, 40, 0, 0, 300);
    lamp.addColorStop(0, '#ffffff'); lamp.addColorStop(0.55, '#f7f7f7'); lamp.addColorStop(1, '#dedede');
    c.fillStyle = lamp; c.fillRect(-256, -220 * 128 / h, 512, 440 * 128 / h);
  };
  // The small counter displays share one slot. Keep the larger
  // signs at full resolution and the entire atlas inside 1024 × 1024.
  const small = ['sales', 'changes'];
  const [sx, sy] = place('small', false);
  Object.entries(titles).forEach(([id, [title, col, caption, glyph = id]]) => {
    const i = small.indexOf(id);
    const [x, y, w, h] = i < 0 ? place(id, false)
      : (cells[id] = [sx + (i % 2) * 256, sy + Math.floor(i / 2) * 64, 256, 64]);
    c.save(); c.translate(x, y); c.scale(w / 512, h / 128);
    c.beginPath(); c.rect(0, 0, 512, 128); c.clip();
    // An even printed face: no painted rebates, the frame is real.
    rect(0, 0, 512, 128, '#13283a');
    rect(10, 10, 108, 108, col);
    c.textAlign = 'center'; type(glyph, 64, 95, 86, ink, 92); c.textAlign = 'left';
    type(title, 138, 78, 64, '#f1f3ee', 356);
    rect(139, 89, 350, 2.5, col);
    c.font = '14px Arial, sans-serif'; c.fillStyle = '#c6d2d6'; c.fillText(caption, 139, 109, 228);
    type('TIDEWAY', 424, 109, 12.5, col, 66);
    backlight(512, 128);
    c.restore();
    ageSign(c, x, y, w, h, 0, 'clean');
  });
  for (const [id, isHalf, draw] of lightboxCells) {
    const [x, y, w, h] = place(id, isHalf);
    c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip();
    draw(c, w, h, type);
    backlight(w, h);
    c.restore();
    ageSign(c, x, y, w, h, 0, 'clean');
  }
  return { canvas, cells };
}

function lightboxes(level, d) {
  const list = level.hallSigns;
  if (!list?.length) return;
  delete level.hallSigns;
  const { canvas, cells } = lightboxAtlas();
  const faces = [], dark = [], lip = 0.014;
  for (const [id, x, y, z, w, h, yaw = 0, off = false, depth] of list) {
    const [cx, cy, cw, ch] = cells[id];
    const m = faceMatrix(x, y, z, yaw);
    const part = (bw, bh, bd, px, py, pz, color, kind) => d.add(new THREE.BoxGeometry(bw, bh, bd).translate(px, py, pz).applyMatrix4(m), color, kind);
    // The case runs back into the old insert's box and stands 75 mm proud
    // on its returns, or 40 mm where it is within reach (under 2.1 m). A
    // hanging double-sided sign gives its own depth. The diffuser sits
    // 3.5 mm in front of the case.
    const low = y - h / 2 < 2.1, back = Math.min(0.048, h * 0.09);
    const proud = depth ?? Math.min(0.075, h * 0.2, low ? 0.04 : 1);
    part(w, h, proud + back, 0, 0, (proud - back) / 2, 0x26292c, 'stainless');
    if (depth === undefined && proud > 0.03) {
      // Two angle cleats on top carry the case off the wall, each with
      // its two screw heads.
      for (const k of sides) {
        const u = k * (w / 2 - Math.min(0.25, w * 0.18));
        part(0.04, 0.005, proud - 0.012, u, h / 2 + 0.0025, (proud - 0.012) / 2, 0x8d9397, 'stainless');
        part(0.04, 0.045, 0.004, u, h / 2 + 0.0225, 0.002, 0x8d9397, 'stainless');
        for (const e of sides) part(0.007, 0.002, 0.007, u + e * 0.011, h / 2 + 0.006, proud * 0.6, 0x5b6166, 'stainless');
      }
    }
    const g = new THREE.PlaneGeometry(w - 2 * lip, h - 2 * lip), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (cx + 3 + (cw - 6) * uv.getX(i)) / canvas.width, 1 - (cy + 2 + (ch - 4) * (1 - uv.getY(i))) / canvas.height);
    }
    (off ? dark : faces).push(g.translate(0, 0, proud + 0.0035).applyMatrix4(m));
  }
  const lit = signMaterial(canvas, 'hallLightboxes', 0.64, 0.3);
  level.mesh(lit, mergeGeometries(faces), { cast: false });
  // A failed lamp: the same print, unlit and greyed behind its diffuser.
  if (dark.length) {
    const unlit = new THREE.MeshStandardMaterial({ name: 'hallLightboxesOff', map: lit.map, color: 0x6c6e70, roughness: 0.35 });
    level.mesh(unlit, mergeGeometries(dark), { cast: false });
  }
}

// ------------------------------------------------------------------ services

// Supply ducts along the roof stringers, as in the Tallinn terminal:
// spiral-seam ducting, 380 mm across, with a 12 mm lock seam at 300 mm
// pitch. 25 mm straps every 3 m hang from M10 rods between the trusses.
// The paint is a light grey that sits back from the luminaires at night.
const ductZ = [5.56, 6.03], ductY = 5.317, ductR = 0.191;

function seamTexture() {
  // One turn of the seam per tile: u around the duct, v along 300 mm.
  const canvas = document.createElement('canvas');
  canvas.width = 256; canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = '#e6e8e4'; c.fillRect(0, 0, 256, 64);
  for (const dx of [-256, 0, 256]) {
    for (const [off, col, w] of [[0, '#c3c6c2', 2.6], [-1.6, '#f6f7f4', 0.9]]) {
      c.strokeStyle = col; c.lineWidth = w;
      c.beginPath(); c.moveTo(dx, 64 + off); c.lineTo(dx + 256, off); c.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function ducts(d, level) {
  const material = new THREE.MeshStandardMaterial({ name: 'hallDuct', map: seamTexture(), color: 0xa9adad, roughness: 0.5, metalness: 0 });
  level.mats.applyUnify(material, { grime: 0.03, wet: 0.15, rmin: 0.4, sat: 1, contact: 0.3, streaks: 0 });
  const runs = [];
  for (const s of sides) for (const z of ductZ) {
    const g = new THREE.CylinderGeometry(ductR, ductR, 39.6, 24, 1, true), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 39.6 / 0.3);
    runs.push(g.rotateZ(halfPi).translate(0, ductY, z * s));
    for (let x = -16.5; x <= 16.5; x += 3) {
      d.add(new THREE.CylinderGeometry(ductR + 0.003, ductR + 0.003, 0.025, 16, 1, true).rotateZ(halfPi).translate(x, ductY, z * s), 0x969a9a, 'powder');
      d.rod([x, ductY + ductR, z * s], [x, roofUnder(z), z * s], 0.005, 0x9a9fa2, 'stainless', 4);
    }
  }
  level.mesh(material, mergeGeometries(runs), { cast: false });
}

// Timetable cases: folded aluminium cladding in 1.2 m panels with 9 mm
// shadow gaps and 6 mm edges, stopping 100 mm off the floor over a dark
// plinth set 20 mm back. Stainless angles guard the corners to 1.2 m, and
// the lower panels carry scuffs from bags and trolleys at 0.2 to 0.6 m
// [along, height, half length, half height, tilt]. The lightbox and route
// map are mounted on the cladding.
const caseScuffs = Array.from({ length: 9 }, (_, i) => [
  ((i * 0.618) % 1) * 5.4 - 2.7, 0.2 + ((i * 0.377) % 1) * 0.4, 0.05 + ((i * 0.53) % 1) * 0.16, 0.008 + ((i * 0.29) % 1) * 0.014, ((i * 0.71) % 1 - 0.5) * 0.5]);
function caseCladding(d) {
  // Only the tram half keeps its timetable case; the quay half's is the
  // glazed lounge screen (loungeScreen).
  for (const s of [1]) {
    const x = 0.54 * s, z = 5.56 * s, hw = 2.97, hd = 0.275, y0 = 0.1, y1 = 3.069, t = 0.03, joint = 0.009;
    const h = y1 - y0, ym = (y0 + y1) / 2, n = 5, pw = 2 * hw / n;
    d.box(x, 0.049, z, 2 * hw + 0.02, 0.098, 2 * hd + 0.02, 0x161819, 'powder');
    const scuffs = [];
    for (const k of sides) {
      for (let i = 0; i < n; i++) {
        d.box(x - hw + (i + 0.5) * pw, ym, z + k * (hd + t / 2), pw - joint, h, t, 0xc9cccd, 'powder', 0.006);
      }
      d.box(x + k * (hw + t / 2), ym, z, t, h, 2 * (hd + t) - joint, 0xc9cccd, 'powder', 0.006);
      for (const j of sides) {
        // 50 x 50 x 1.5 mm angle on each vertical corner.
        const cx = x + k * (hw + t), cz = z + j * (hd + t);
        d.box(cx - k * 0.025, 0.7, cz + j * 0.0008, 0.05, 1.2, 0.0015, 0xb9bec2, 'stainless');
        d.box(cx + k * 0.0008, 0.7, cz - j * 0.025, 0.0015, 1.2, 0.05, 0xb9bec2, 'stainless');
      }
      for (const [u, v, w, sh, turn] of caseScuffs) {
        scuffs.push(new THREE.CircleGeometry(1, 8).scale(w, sh, 1).rotateZ(turn * 0.2).rotateY(k > 0 ? 0 : Math.PI)
          .translate(x + k * s * u, v, z + k * (hd + t + 0.0006)));
      }
    }
    d.add(merge(scuffs), 0x8f9294, 'powder');
    // Shadow behind the reveals.
    for (const k of sides) d.add(new THREE.PlaneGeometry(2 * hw, h).rotateY(k > 0 ? 0 : Math.PI).translate(x, ym, z + k * (hd + 0.001)), 0x1a1c1e, 'powder');
  }
}

// The quay half's timetable case is the hall's staffed information desk,
// on the walk from the concourse to the quay doors and Pier 06. After the
// desks of Helsinki T2 and the travel centres at UK termini: a white
// solid-surface counter at 1100 mm with an oak nosing, a 1 m section at
// 760 mm with knee space at its west end for wheelchair users (the
// guidance path ends at it), and a 12 mm glass screen to 2.2 m with a
// transaction gap, a speech grille and the loop sign. Behind it the staff
// side: two agents' monitors, phone, papers and counter-height chairs; a
// customer display faces the concourse through the glass and a leaflet
// rack hangs on the counter front. Overhead a dark canopy on four rods
// carries the Information lightboxes and the downlights over the counter.
// tideway.js stands the colliders on the old case footprint (the counter
// and the screen) and hangs the two-way sign just north of the canopy.
export const infoDesk = { x: -0.54, z: -5.56, hw: 2.97, hd: 0.275, top: 1.1, low: [-3.51, -2.51, 0.76], glass: 2.2,
  canopy: { y: 3.3, h: 0.3, depth: 1.3 }, chairs: [[-1.55, -6.17, 0.25], [1.05, -6.19, -0.45]] };
function infoDeskBody(d, level, quad, svc) {
  const { x, z, hw, hd, top, low: [lx0, lx1, ly], glass: gy, canopy, chairs } = infoDesk;
  const zf = z + hd, zb = z - hd, mx0 = lx1, mx1 = x + hw, mw = mx1 - mx0, mcx = (mx0 + mx1) / 2;
  const solid = 0xe9e8e3, oak = 0xa8805a, dark = 0x16181a;
  // Keep the toe space under the low shelf unobstructed. The agents
  // sit on the other side and need the opposite recess at the tall bays.
  d.box(mcx, 0.05, zf - 0.115, mw - 0.12, 0.1, 0.11, 0x0e0f10, 'powder');
  // Main counter: the body, three solid-surface front panels on 8 mm
  // reveals, a 30 mm top with a 40 mm oak nosing to the customer side.
  d.box(mcx, (top + 0.07) / 2, zf - 0.095, mw - 0.02, top - 0.13, 0.15, 0xd7d9d8, 'laminate');
  for (const u of [mx0 + 0.03, mcx - 0.12, mx1 - 0.03]) {
    d.box(u, (top - 0.03)/2, z - 0.076, 0.032, top - 0.03, 0.35, solid, 'laminate');
  }
  d.box(mcx, 0.585, zf - 0.014, mw - 0.02, 0.97, 0.012, dark, 'powder');
  for (let i = 0; i < 3; i++) {
    const pw = mw / 3, cx = mx0 + (i + 0.5) * pw;
    d.box(cx, 0.585, zf - 0.002, pw - 0.008, 0.95, 0.012, new THREE.Color(solid).multiplyScalar(0.985 + 0.015 * i), 'laminate', 0.003);
  }
  d.box(mcx, top - 0.015, z - 0.01, mw + 0.02, 0.03, 2 * hd + 0.03, solid, 'laminate', 0.006);
  d.add(new THREE.CylinderGeometry(0.02, 0.02, mw + 0.02, 12).rotateZ(halfPi).translate(mcx, top - 0.012, zf + 0.022), oak, 'laminate');
  // Accessible section. The modesty panel is 450 mm behind the oak edge.
  const lcx = (lx0 + lx1) / 2, lw = lx1 - lx0;
  d.box(lcx, 0.05, zb + 0.05, lw - 0.1, 0.1, 0.08, dark, 'powder');
  d.box(lcx, (0.1 + ly - 0.03) / 2, zb + 0.07, lw - 0.074, ly - 0.13, 0.06, 0x565b60, 'laminate');
  for (const e of [lx0 + 0.02, lx1 - 0.02]) d.box(e, (ly - 0.03) / 2, z, 0.03, ly - 0.03, 2 * hd, solid, 'laminate', 0.004);
  d.box(lcx, ly - 0.015, z, lw, 0.03, 2 * hd + 0.03, solid, 'laminate', 0.006);
  d.add(new THREE.CylinderGeometry(0.02, 0.02, lw, 12).rotateZ(halfPi).translate(lcx, ly - 0.012, zf + 0.022), oak, 'laminate');
  // The wheelchair symbol on the low front, white on blue.
  d.box(lx0 + 0.066, ly - 0.092, zf + 0.003, 0.12, 0.12, 0.006, 0x1a5aa8, 'laminate');
  svc('access', 0.116, 0.116, faceMatrix(lx0 + 0.066, ly - 0.092, zf + 0.0064, 0));
  // The screen: glass in a stainless shoe on the counter centreline, a
  // 60 mm transaction gap over the oak, posts at the ends and the step.
  const glassMat = serviceGlass(level);
  const panes = [[mx0, mx1, top + 0.06], [lx0, lx1, ly + 0.06]];
  for (const [a, b, y0] of panes) {
    const left = a === lx0 ? 0.04 : 0.02, right = b === mx1 ? 0.04 : 0.02;
    const cx = (a+b+left-right)/2, width = b-a-left-right;
    level.mesh(glassMat, new THREE.PlaneGeometry(width, gy-y0).translate(cx, (y0+gy)/2, z), { cast: false });
    for (const k of sides) d.box(cx+k*(width-0.009)/2, (y0+gy)/2, z, 0.009, gy-y0, 0.015, black, 'laminate');
    d.box((a + b + left - right) / 2, y0 - 0.06 + 0.012, z, b - a - left - right, 0.024, 0.05, stainless, 'glass');
    d.box((a + b) / 2, gy + 0.012, z, b - a, 0.024, 0.04, stainless, 'glass', 0.004);
  }
  for (const [px, y0] of [[lx0 + 0.02, ly], [lx1, ly], [mx1 - 0.02, top]]) d.box(px, (y0 + gy) / 2, z, 0.04, gy - y0, 0.04, stainless, 'glass');
  // Speech grilles, "Speak here" and the hearing loop on the glass.
  for (const cx of [mcx - 1.1, mcx + 0.9, lcx]) {
    const y = cx === lcx ? ly + 0.42 : top + 0.42;
    for (const k of sides) {
      const side = faceMatrix(cx, y, z + k * 0.007, k > 0 ? 0 : Math.PI);
      svc('bezel', 0.104, 0.0075, side);
      svc('speaker', 0.09, 0.09, side);
    }
    svc('paperBack', 0.16, 0.06, faceMatrix(cx, y + 0.11, z - 0.002, Math.PI));
    svc('paperBack', 0.08, 0.08, faceMatrix(cx + 0.14, y, z - 0.002, Math.PI));
    quad('speak', 0.16, 0.06, faceMatrix(cx, y + 0.11, zf - hd + 0.007, 0), { lit: false });
    quad('loop', 0.08, 0.08, faceMatrix(cx + 0.14, y, zf - hd + 0.007, 0), { lit: false });
  }
  // Customer display behind the glass, facing the concourse.
  const cd = faceMatrix(mcx + 0.15, 0, z - 0.06, 0);
  d.add(new THREE.BoxGeometry(0.33, 0.56, 0.035).translate(0, 1.47, -0.018).applyMatrix4(cd), 0x1a1c1e, 'laminate');
  d.add(new THREE.BoxGeometry(0.04, 0.24, 0.03).translate(0, 1.18, -0.05).applyMatrix4(cd), powderDark, 'powder');
  quad('depart', 0.3, 0.525, cd.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.47, 0.0005)));
  // The desk has a usable depth of 275 mm on the staff side. Move the
  // screens to one side of each speech grille. The low transaction bay
  // stays clear for the agent to reach over with a document or receipt.
  for (const [cx, live] of [[mcx - 1.59, true], [mcx + 1.39, false]]) {
    const m = faceMatrix(cx, top, z - 0.086, Math.PI);
    const add = (g, c, k) => d.add(g.applyMatrix4(m), c, k);
    add(new THREE.BoxGeometry(0.19, 0.008, 0.108).translate(0, 0.004, 0), powderDark, 'powder');
    add(new THREE.BoxGeometry(0.043, 0.203, 0.026).translate(0, 0.109, -0.018), powderDark, 'powder');
    add(roundBox(0.43, 0.256, 0.035, 0.005).translate(0, 0.279, 0.011), 0x202429, 'laminate');
    // Recessed grille and an equipment tag on the public side.
    for (let i=-7; i<=7; i++) add(new THREE.BoxGeometry(0.006, 0.023, 0.0015)
      .translate(i*0.014, 0.362, -0.0068), 0x080b0d, 'laminate');
    svc('serviceTag', 0.092, 0.037, faceMatrix(cx+0.123, top+0.206, z-0.0784, 0));
    if (live) {
      svc('duty', 0.409, 0.233, m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.28, 0.029)), { glow: true });
    } else {
      add(new THREE.PlaneGeometry(0.409, 0.233).translate(0, 0.28, 0.029), 0x10161c, 'glass');
    }
    const shift = live ? -0.11 : 0.11;
    add(new THREE.BoxGeometry(0.326, 0.013, 0.103).translate(shift, 0.0065, 0.12), 0x1a1c1e, 'laminate');
    svc('keys', 0.314, 0.099, m.clone().multiply(new THREE.Matrix4()
      .makeRotationX(-halfPi).setPosition(shift, 0.013, 0.12)));
    const mouse = shift + 0.21;
    add(new THREE.SphereGeometry(1, 16, 10).scale(0.029, 0.022, 0.045)
      .translate(mouse, 0.009, 0.127), 0x252a31, 'laminate');
    add(new THREE.CylinderGeometry(0.009,0.009,0.005,10).rotateZ(halfPi)
      .translate(mouse,0.025,0.113), 0x121517, 'laminate');
    add(new THREE.BoxGeometry(0.0015,0.008,0.018).translate(mouse,0.022,0.098), 0x0d1114, 'laminate');
    d.rod([cx+0.14,top,z-0.057], [cx+0.14,top+0.004,z-0.057], 0.018, dark, 'powder', 8);
    d.pipe([[cx+0.14,top+0.003,z-0.057],[cx+0.13,top+0.03,z-0.058],
      [cx+0.078,top+0.083,z-0.071],[cx+0.072,top+0.165,z-0.087]],0.0038,dark,'laminate',6,5);
    d.pipe([[cx-shift,top+0.006,z-0.157],[cx-shift*1.21,top+0.003,z-0.128],
      [cx+0.108,top+0.015,z-0.09],[cx+0.135,top+0.003,z-0.057]],0.0021,dark,'laminate',6,4);
  }
  // The port operations number on the screen matches the pinned roster.
  const phone = mcx - 0.21;
  const onDesk = (x, y, z, yaw = 0) => new THREE.Matrix4().makeRotationY(yaw)
    .multiply(new THREE.Matrix4().makeRotationX(-halfPi)).setPosition(x,y,z);
  d.box(phone, top+0.026, zb+0.14, 0.2, 0.052, 0.18, 0x1a1c1e, 'laminate', 0.01);
  d.box(phone, top+0.084, zb+0.186, 0.18, 0.022, 0.036, 0x24272d, 'laminate', 0.008);
  for (const k of sides) d.box(phone+k*0.081, top+0.069, zb+0.186, 0.052, 0.041, 0.054, 0x252b2f, 'laminate', 0.012);
  svc('phone', 0.116, 0.096, onDesk(phone,top+0.0526,zb+0.109,Math.PI));
  d.pipe([[phone-0.1,top+0.067,zb+0.18],[phone-0.125,top+0.004,zb+0.167],
    [phone-0.151,top+0.004,zb+0.092],[phone-0.126,top+0.009,zb+0.062],
    [phone-0.095,top+0.025,zb+0.086]],0.003,dark,'laminate',8,5);
  // A single D-ring log book, pages within the two covers and the spine
  // facing the operators. The public side of the desk has the timetables.
  const folder = mcx+0.45;
  for (const k of sides) d.box(folder+k*0.028, top+0.135, zb+0.13, 0.004, 0.27, 0.22, 0x18384e, 'laminate');
  d.box(folder, top+0.135, zb+0.022, 0.052, 0.268, 0.004, 0x18384e, 'laminate');
  d.box(folder, top+0.135, zb+0.129, 0.052, 0.26, 0.21, 0xcccbc2, 'laminate');
  svc('folder',0.057,0.265,faceMatrix(folder,top+0.135,zb+0.019,Math.PI));
  for (const [dx, col, yaw, dy] of [[0.7, 0xf4f4ef, 0.1, 0.0006], [0.74, 0x1f6b8a, -0.14, 0.0018]]) {
    d.box(mcx + dx, top + dy, zb + 0.135, 0.148, 0.0012, 0.21, col, 'laminate', 0, yaw);
  }
  svc('guide0',0.144,0.207,onDesk(mcx+0.74,top+0.0031,zb+0.135,Math.PI-0.14));
  for (const [cx, cz, yaw] of chairs) staffChair(d, cx, cz, yaw);
  // Each rack row has a base and a front return. Leaflets rest on
  // the base. Their route and pier remain above the return.
  const rack = mx1 - 0.55;
  d.box(rack, 0.66, zf+0.010, 0.62, 0.72, 0.012, alu, 'glass');
  for (let r=0; r<3; r++) for (let i=0; i<3; i++) {
    const cx = rack-0.2+i*0.2, y = 0.35+r*0.226;
    const route = [[4,5,4],[1,2,3],[0,0,1]][r][i];
    d.box(cx,y,zf+0.030,0.18,0.006,0.03,0xadb5b7,'glass');
    d.box(cx,y+0.0365,zf+0.043,0.18,0.067,0.004,0xd8e4ea,'glass');
    d.box(cx,y+0.102,zf+0.024,0.102,0.198,0.015,0xdad7ca,'laminate');
    svc('guide'+route,0.101,0.197,faceMatrix(cx,y+0.102,zf+0.0321,0));
  }
  // Handouts for the passengers waiting for the delayed Dune Pier boat.
  for (let i=0; i<4; i++) d.box(mcx+1.6-i*0.012, top+0.0007+i*0.0014, zf-0.11,
    0.102,0.0014,0.20, i===3 ? 0x235c77 : 0xd8d6cb,'laminate',0,0.2-0.12*i);
  svc('guide0',0.101,0.199,onDesk(mcx+1.564,top+0.0063,zf-0.11,-0.16));
  // Canopy: an anodised box on four rods with the Information lightboxes on
  // both long faces (tideway.js) and four downlights and a linear light
  // over the counter on its soffit.
  const cy = canopy.y + canopy.h / 2, cl = 2 * hw + 0.2;
  d.box(x, cy, z, cl, canopy.h, canopy.depth, 0x2a2e31, 'powder', 0.01);
  d.box(x, canopy.y - 0.002, z, cl - 0.04, 0.004, canopy.depth - 0.04, 0x1a1c1e, 'powder');
  for (const k of sides) d.box(x, cy, z + k * (canopy.depth / 2 + 0.003), cl - 0.04, 0.02, 0.004, alu, 'glass');
  for (const k of [-2.1, -0.7, 0.7, 2.1]) {
    d.add(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20).translate(x + k, canopy.y - 0.008, z + 0.32), 0xb9bec2, 'stainless');
    d.add(new THREE.CircleGeometry(0.07, 20).rotateX(halfPi).translate(x + k, canopy.y - 0.0145, z + 0.32), glow(0xfff1dc, 3.2), 'light');
  }
  d.box(x, canopy.y - 0.006, z - 0.35, cl - 0.5, 0.008, 0.05, glow(0xfff1dc, 2.4), 'light');
  for (const a of sides) for (const k of sides) d.rod([x + a * 2.6, canopy.y + canopy.h, z + k * 0.45], [x + a * 2.6, roofUnder(z + k * 0.45) - 0.01, z + k * 0.45], 0.006, alu, 'glass', 6);
}

// The tram half's case as a service wall on its face to the concourse: two
// recessed ticket machines as in the lobbies (brushed fascia, touch screen,
// reader, PIN pad and tray) under the TICKETS lightbox, and the ferry and
// tram screens above the bench (tideway.js hangs the lightboxes).
function caseServices(d, P, quad, svc) {
  const z = 5.286, yaw = Math.PI;
  for (const x of [-1.98, -1.12]) recessedTicketMachine(d, P, svc, x, z, yaw);
  display(d, quad, 'depart', 1.22, 1.78, z, yaw);
  display(d, quad, 'tram', 2.06, 1.78, z, yaw);
}

// East baggage shutter: powder-coated steel laths, 77 mm, in the frame.
function baggageShutter(d) {
  const x = 14.05, z = 9.73, w = 3.72, y0 = 0.16, y1 = 3.32, n = Math.round((y1 - y0) / 0.077);
  d.add(new THREE.PlaneGeometry(w, y1 - y0).rotateY(Math.PI).translate(x, (y0 + y1) / 2, z + 0.012), 0x2a2d30, 'powder');
  for (let i = 0; i < n; i++) {
    const y = y0 + (i + 0.5) * (y1 - y0) / n, tone = new THREE.Color(0xc7cacb).multiplyScalar(0.97 + 0.04 * ((i * 7) % 3) / 2);
    d.box(x, y, z, w, (y1 - y0) / n - 0.006, 0.02, tone, 'powder', 0, 0, 0.06);
  }
  d.box(x, y0 - 0.02, z - 0.005, w, 0.04, 0.035, 0x2a2d30, 'powder');
}

// ------------------------------------------------------------------ prints

// Maps and the two notices beside the readers use a clean indoor sheet.
const readerNotices = ['penalty', 'respect'];

function printAtlas(level) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 1024;
  const ctx = canvas.getContext('2d'), cells = {};
  const slots = { metro:[0,0,512,512], plan:[512,0,256,512], fares:[768,0,256,512],
    penalty:[0,512,256,512], respect:[256,512,256,512] };
  const rect = (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); };
  const type = (label, x, y, size, col, maxWidth = 480) => {
    ctx.font = 'bold ' + size + 'px sans-serif';
    ctx.fillStyle = col; ctx.fillText(label, x, y, maxWidth);
  };
  const tile = (id, _x, _y, _w, _h, graphic) => {
    if (!slots[id]) return;
    const [x, y, w, h] = cells[id] = slots[id];
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    rect(0, 0, w, h, ink); graphic(); ctx.restore();
  };
  // The LINK route map, as on the street, without its street wear.
  tile('metro', 0, 0, 512, 512, () => drawLineMap(ctx, 0, 0, 512));
  for (const id of readerNotices) tile(id, 0, 0, 256, 512, () => drawPoster(ctx, level.adPhotos, id, 0, 0, 256, 512));
  // Station plan, drawn from the level: west at the top, the hall in the
  // middle, the east lobby at the foot; z runs across.
  tile('plan', 0, 0, 256, 512, () => {
    const px = z => 128 + z * 8.16, py = x => 220 + x * 3.4;
    const area = (x0, x1, z0, z1, col) => rect(px(z0), py(x0), px(z1) - px(z0), py(x1) - py(x0), col);
    rect(0, 0, 256, 512, '#f1f1ec');
    rect(0, 0, 256, 66, '#163a5c');
    type('Station plan', 16, 36, 26, '#ffffff', 224);
    type('Level 0  ·  Tideway terminal', 16, 56, 13, '#9fd6e6', 224);
    // Walls, then the rooms and the links between them.
    area(-40.9, -32.9, -12.8, 12.8, '#2b3a44'); area(32.9, 40.9, -12.8, 12.8, '#2b3a44');
    area(-20.3, 20.3, -10.1, 10.1, '#2b3a44');
    for (const s of [-1, 1]) for (const k of [-1, 1]) area(Math.min(20 * s, 33.3 * s), Math.max(20 * s, 33.3 * s), 9 * k - 2, 9 * k + 2, '#d9dcd6');
    area(-40.6, -33.2, -12.5, 12.5, '#e4e6e1'); area(33.2, 40.6, -12.5, 12.5, '#e4e6e1');
    area(-20, 20, -9.8, 9.8, '#e4e6e1');
    for (const s of [-1, 1]) { area(11.5 * s - 0.2, 11.5 * s + 0.2, -9.8, 9.8, '#2b3a44'); area(11.5 * s - 0.3, 11.5 * s + 0.3, 3.05 * s - 1.5, 3.05 * s + 1.5, '#e4e6e1'); }
    const spot = (x, z, w, d, col, label) => {
      area(x - w / 2, x + w / 2, z - d / 2, z + d / 2, col);
      if (label) { ctx.textAlign = 'center'; type(label, px(z), py(x) + 4, 11, '#ffffff', 60); ctx.textAlign = 'left'; }
    };
    spot(-39.8, -4.6, 1.4, 3.4, '#e1ac57', 'L'); spot(-39.8, 7, 1.4, 2.4, '#1a5aa8', 'WC');
    spot(-7.3, 6.32, 5.4, 2.4, '#c33b52', 'Café'); spot(7.3, -6.32, 5.4, 2.4, '#1d6b3d', 'Tickets');
    spot(-8, -7.6, 6, 4, '#e1ac57', '06'); spot(islandAt(-1)[0] - 2.2, islandAt(-1)[1], 2.6, 1.3, '#b48c60'); spot(-0.54, -5.56, 5.9, 0.55, '#2d8f99', 'i'); spot(8.5, -2.25, 2.6, 1.3, '#2d8f99', 'i');
    area(-0.3, 0.3, -2.7, 2.7, '#163a5c');
    type('WEST LOBBY', 74, py(-36.9) + 4, 11, '#2b3a44', 110); type('EAST LOBBY', 74, py(36.9) + 4, 11, '#2b3a44', 110);
    // Legend.
    [['#e1ac57', 'Lifts · Stairs · Toilets', 'West lobby'], ['#2d8f99', 'Information · Help', 'East hall'],
      ['#1d6b3d', 'Tickets & fares', 'East hall'], ['#c33b52', 'Moon Cafe', 'West hall'],
      ['#e1ac57', 'Pier 06 · Boarding', 'West hall'], ['#b48c60', 'Charging · Lockers', 'West hall']].forEach(([col, what, where], i) => {
      const y = 386 + i * 20;
      rect(16, y - 11, 12, 12, col); type(what, 36, y, 12, ink, 128);
      ctx.textAlign = 'right'; type(where, 240, y, 11, '#6b767c', 70); ctx.textAlign = 'left';
    });
    ctx.textAlign = 'left';
    rect(16, 372, 224, 1.5, '#ffb21f');
  });
  // Fares beside the ticket machines.
  tile('fares', 0, 0, 256, 512, () => {
    rect(0, 0, 256, 512, '#f1f1ec');
    rect(0, 0, 256, 78, '#163a5c');
    type('Tickets', 18, 40, 28, '#ffffff', 220);
    type('& fares', 18, 66, 20, '#9fd6e6', 220);
    [['Ferry single', '4.00'], ['Ferry return', '7.00'], ['Day pass', '6.50'], ['Tram single', '2.50'],
      ['Night Line', '3.00'], ['Bike', '1.50'], ['Child', 'half']].forEach(([what, price], i) => {
      const y = 120 + i * 44;
      if (i % 2 === 0) rect(10, y - 28, 236, 40, '#e1e5e4');
      type(what, 18, y, 17, ink, 150);
      type(price, 182, y, 17, '#163a5c', 60);
    });
    rect(18, 432, 220, 2, '#ffb21f');
    type('Pay by card or phone', 18, 462, 14, '#4a5960', 220);
    type('at the machines', 18, 482, 14, '#4a5960', 220);
  });
  for (const [x, y, w, h] of Object.values(cells)) ageSign(ctx, x, y, w, h, 0, 'clean');
  return { canvas, cells };
}

// The only local instructions here are the penalty fares and the
// staff notice next to the two independent access-control readers.
const wallPrints = sides.map(s => [s > 0 ? 'respect' : 'penalty',
  11.944*s, 1.576, -.08*s, .303, .606, s*halfPi]);

function prints(level, d) {
  const list = [...(level.hallPrints ?? []), ...wallPrints];
  delete level.hallPrints;
  const { canvas, cells } = printAtlas(level), faces = [];
  for (const [id, x, y, z, w, h, yaw = 0, framed = false] of list) {
    const [u, v, cw, ch] = cells[id];
    const nx = Math.sin(yaw), nz = Math.cos(yaw);
    let fx = x, fz = z;
    if (framed) {
      // Thin snap frame with a 13 mm overlap.
      d.box(x - nx*.016, y, z - nz*.016, w+.026, h+.026, .032, 0x353739, 'stainless', 0, yaw);
      fx = x + nx*.001; fz = z + nz*.001;
    }
    const g = framed ? new THREE.PlaneGeometry(w,h) : signPanel(w,h), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (u + 3 + (cw - 6) * uv.getX(i)) / canvas.width, 1 - (v + 3 + (ch - 6) * (1 - uv.getY(i))) / canvas.height);
    }
    faces.push(g.rotateY(yaw).translate(fx, y, fz));
  }
  const flat = faces.map(g => {
    g = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'uv') g.deleteAttribute(name);
    return g;
  });
  const merged = mergeGeometries(flat);
  merged.computeVertexNormals();
  level.mesh(signMaterial(canvas, 'hallPrints', 0.64, 0.3), merged, { cast: false });
}

// Lobby thresholds: a brushed nosing with ribbed inserts just inside the
// door grating, then a ribbed entrance mat, 2.3 x 3.54 m, in a recessed
// well with a stainless angle and a dark shadow gap at its edge.
function lobbyMats(d, P) {
  for (const s of sides) for (const k of sides) {
    const x = s * 34.71, z = 9 * k, mw = 2.3, ml = 3.54, nose = s * 33.512;
    P.add(P.mat, uvPlane(ml, mw, 0.4, 0.032).rotateX(-halfPi).rotateY(halfPi).translate(x, 0.0115, z));
    const frame = [], shadow = [], ribs = [];
    for (const e of sides) {
      frame.push(new THREE.PlaneGeometry(0.03, ml + 0.08).rotateX(-halfPi).translate(x + e * (mw / 2 + 0.025), 0.0125, z));
      frame.push(new THREE.PlaneGeometry(mw + 0.02, 0.03).rotateX(-halfPi).translate(x, 0.0125, z + e * (ml / 2 + 0.025)));
      shadow.push(new THREE.PlaneGeometry(0.008, ml).rotateX(-halfPi).translate(x + e * (mw / 2 + 0.005), 0.0121, z));
      shadow.push(new THREE.PlaneGeometry(mw + 0.016, 0.008).rotateX(-halfPi).translate(x, 0.0121, z + e * (ml / 2 + 0.005)));
    }
    d.add(merge(frame), 0x9ca2a6, 'stainless');
    d.add(merge(shadow), 0x060708, 'laminate');
    // Nosing plate across the 4 m opening, its three rubber ribs inset.
    d.box(nose, 0.0128, z, 0.085, 0.004, 4, 0xb9bec2, 'stainless');
    for (const r of [-0.024, 0, 0.024]) ribs.push(new THREE.PlaneGeometry(0.008, 3.96).rotateX(-halfPi).translate(nose + r, 0.0149, z));
    d.add(merge(ribs), 0x15171a, 'laminate');
  }
}

// ------------------------------------------------------------------ guidance

// Tideway's interior guidance paths. Four 30 mm ribs stand 5 mm above
// each 300 mm charcoal tile. A 400 mm decision square carries flat-topped
// studs at every turn and at each end. The shape follows the distinction
// in the DfT tactile paving guidance. These narrower inserts use the
// station's own dimensions.
const tactile = { width: 0.3, base: 0.002, rib: 0.005, ribW: 0.03, ribs: [-0.105, -0.035, 0.035, 0.105], square: 0.4, gap: 0.005 };
function tactilePaths(d) {
  const { width, base, rib, ribW, ribs, square, gap } = tactile, half = square / 2;
  const floorY = x => Math.abs(x) > 30 ? 0.008 : 0.011;
  // Charcoal ceramic and satin steel, with a visible value difference
  // between the four ribs and the backing even in the unlit bays.
  const tile = 0x494a4b, steel = 0x9b9e9f;
  const stud = new THREE.CylinderGeometry(0.0105, 0.0125, rib, 8);
  for (const pts of HALL_TACTILE) {
    const dirs = pts.slice(1).map((b, i) => {
      const dx = b[0] - pts[i][0], dz = b[1] - pts[i][1], l = Math.hypot(dx, dz);
      return [dx / l, dz / l, l];
    });
    const last = pts.length - 1;
    // Squares [cx, cz, ax, az]: the end ones inside the path's ends, the
    // turn ones centred on the vertex and squared to the bisector.
    const squares = pts.map((p, i) => {
      if (i === 0) return [p[0] + half * dirs[0][0], p[1] + half * dirs[0][1], dirs[0][0], dirs[0][1]];
      const a = dirs[i - 1];
      if (i === last) return [p[0] - half * a[0], p[1] - half * a[1], a[0], a[1]];
      const b = dirs[i], x = a[0] + b[0], z = a[1] + b[1], n = Math.hypot(x, z);
      return [p[0], p[1], x / n, z / n];
    });
    for (const [cx, cz, ax, az] of squares) {
      const y = floorY(cx), yaw = Math.atan2(ax, az);
      d.box(cx, y + base / 2, cz, square, base, square, tile, 'powder', 0, yaw);
      const studs = [];
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        const u = (i - 2.5) * 0.064, v = (j - 2.5) * 0.064;
        studs.push(stud.clone().translate(cx + u * az + v * ax, y + base + rib / 2, cz - u * ax + v * az));
      }
      d.add(merge(studs), steel, 'stainless');
    }
    dirs.forEach(([ux, uz, l], i) => {
      // Cut each strip against both faces of the rotated square. In
      // strip coordinates the square sees (a*s - b*u, b*s + a*u), where
      // s is distance along the run and u the cross-track offset. At
      // right angles, stop the two inside tips short of one another.
      const end = (j, sign, left, right) => {
        const [, , ax, az] = squares[j], h = half + gap;
        const a = ux * ax + uz * az, b = ux * az - uz * ax;
        const start = j === 0 || j === last ? half : 0;
        const cut = u => {
          const front = (h + b * u) / a;
          const side = Math.abs(b) > 1e-6 ? (h * Math.sign(b) - a * u) / b : Infinity;
          const t = start + Math.max((gap / 2 + b * u) / a, Math.min(front, side));
          return new THREE.Vector2(sign * u, sign > 0 ? -t : t - l);
        };
        // Include the corner and the inner mitre when either falls
        // inside this particular rib or tile.
        const inner = a * Math.sign(b) * h;
        const breaks = [inner - b * h, inner - b * gap / 2]
          .filter(u => Math.abs(b) > 1e-6 && u > left + 1e-6 && u < right - 1e-6);
        return [left, ...breaks.sort((p, q) => p - q), right].map(cut);
      };
      const [x, z] = pts[i], yaw = Math.atan2(ux, uz), y = floorY(x);
      const strip = (o, w, dy, thick, color, material) => {
        const shape = new THREE.Shape([...end(i, 1, o - w / 2, o + w / 2), ...end(i + 1, -1, -o - w / 2, -o + w / 2)]);
        const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
        d.add(g.rotateX(-halfPi).rotateY(yaw).translate(x, y + dy, z), color, material);
      };
      strip(0, width, 0, base, tile, 'powder');
      for (const o of ribs) strip(o, ribW, base, rib, steel, 'stainless');
    });
  }
}

// ------------------------------------------------------------------ floor

// Footprints [x, z, half x, half z, strength] of everything standing on the
// terrazzo, for the floor's contact shadows (TidewayFinish hallFloor).
// Low furniture on legs casts a lighter shadow than walls and cases.
const footprints = [
  ...sides.flatMap(s => [
    [...islandAt(s), 0.7, 1.28, 1],
    // The east desks are solid; the west charging tables stand on pedestals.
    [islandAt(s)[0] + 2.24 * s, islandAt(s)[1], 1.265, 0.65, s > 0 ? 0.8 : 0.5],
    ...(s > 0 ? [[booth.x, booth.z, booth.depth / 2, booth.w / 2, 0.7]] : []),
    [0.54 * s, 5.56 * s, 2.97, 0.3, 1],
    [8.07 * s, -8.605 * s, 3.45, 1.2, 1],
    [10.78 * s, -6.34 * s, 0.74, 1.065, 1],
  ]),
  ...hallBenches.map(([x, z, yaw, n]) => {
    const l = n * 0.315, across = Math.abs(Math.sin(yaw)) > 0.5;
    return [x, z, across ? 0.3 : l, across ? l : 0.3, 0.7];
  }),
  // Each T-leg foot also gets a tight contact (negative strength: short
  // falloff) inside the bench's soft one.
  ...hallBenches.flatMap(([x, z, yaw, n]) => {
    const leg = n * 0.315 - 0.275, c = Math.cos(yaw), s = Math.sin(yaw), across = Math.abs(s) > 0.5;
    return [-leg, leg].map(k => [x + c * k - 0.02 * s, z - s * k - 0.02 * c, across ? 0.31 : 0.035, across ? 0.035 : 0.31, -0.85]);
  }),
  ...counters.map(({ x, z, w, depth }) => [x, z, w / 2 + 0.2, depth / 2, 0.9]),
  ...lobbyBins.map(([x, z]) => [x, z, 0.18, 0.31, 0.6]),
  ...lobbyAccessories.flatMap(({ wx, binZ, standZ }) => [
    [wx, binZ, 0.12, 0.12, -0.65], [wx, standZ, 0.09, 0.09, -0.55],
  ]),
  [-16.66, -3.31, 3.15, 0.17, 1], [-12.545, -7.1, 0.665, 2.7, 1],
  // Dust lines along the foot of every wall, broken at the doorways.
  ...hallWalls.flatMap(run => freeSpans(run, 0.05).map(([a, b]) => run.axis === 'z'
    ? [(a + b) / 2, run.c, (b - a) / 2, 0.02, 0.55] : [run.c, (a + b) / 2, 0.02, (b - a) / 2, 0.55])),
  ...sides.flatMap(s => [
    [40.6 * s, 0, 0.02, 12.5, 0.55],
    ...sides.map(k => [36.925 * s, 12.5 * k, 3.675, 0.02, 0.55]),
    ...[[-12.5, -11], [-7, 7], [11, 12.5]].map(([a, b]) => [33.25 * s, (a + b) / 2, 0.02, (b - a) / 2, 0.55]),
  ]),
];

// Upload the footprints to the floor shader.
function floorContacts(level) {
  const u = level.hallFloorMat?.userData.hallFloor;
  if (!u) return;
  if (footprints.length > u.uFootK.value.length) console.warn('hall floor: footprints dropped', footprints.length);
  footprints.slice(0, u.uFootK.value.length).forEach(([x, z, hx, hz, k], i) => {
    u.uFoot.value.set([x, z, hx, hz], i * 4);
    u.uFootK.value[i] = k;
  });
}

export function* hallDetail(level, d, put) {
  const quad = hallAtlas();
  yield;
  const svc = serviceAtlas();
  yield;
  const P = yield* hallPatterns(level);
  seamList.length = 0;
  yield;
  deck(d);
  rooflightGlazing(d, level);
  yield;
  boardSoffit(d);
  trussNodes(d);
  sprinklers(d);
  trunking(d);
  yield;
  walls(d, put);
  quayGlazing(d, level);
  yield;
  posts(d);
  pylons(d, put, P);
  yield;
  portals(P);
  yield;
  shopfronts(d, level, P, svc);
  yield;
  pierGate(d, level, P, quad);
  yield;
  checkInDesks(d, level, svc);
  yield;
  newsagent(d, level, P, svc);
  yield;
  cafeClosing(d, level, P, svc);
  yield;
  exits(d, level, quad, P);
  lobbyDoors(d, level, quad);
  for (const c of counters) if (c.desks.length) counterScreen(d, level, quad, svc, c);
  yield;
  queueLane(d);
  wallWashers(d);
  kioskLights(d);
  // West waiting area. Screen at eye level with its feed behind the
  // lining. A second large ARRIVALS legend here duplicated the arch.
  display(d,quad,'arrive',-16.66,1.81,-3.127,0);
  yield;
  fireCabinets(d, level, quad);
  cctv(d, quad);
  domes(d);
  notices(d, svc);
  yield;
  cleanerCart(d);
  speakers(d);
  pylonServices(d, quad);
  yield;
  drains(d);
  ducts(d, level);
  caseCladding(d);
  yield;
  infoDeskBody(d, level, quad, svc);
  caseServices(d, P, quad, svc);
  baggageShutter(d);
  yield;
  benches(d, P, quad);
  lobbyBinUnits(d, quad);
  vendingBank(d, level);
  lobbyServices(d);
  litterBits(d, P);
  trolleys(d);
  yield;
  afterHours(d);
  yield;
  islands(d, P, level, svc);
  yield;
  ticketCounters(d, P, svc);
  lobbyFinish(d, P);
  yield;
  liftCore(d, P, svc);
  yield;
  lobbyTicketMachines(d, P, level, svc);
  yield;
  lightboxes(level, d);
  prints(level, d);
  lobbyMats(d, P);
  yield;
  tactilePaths(d);
  yield;
  lobbies(d, put, P);
  yield;
  westGateWall(d, P, svc);
  photoBooth(d, svc);
  yield;
  quad.finish(level);
  svc.finish(level);
  yield;
  P.finish();
  seamMesh(level);
  yield;
  floorContacts(level);
}
