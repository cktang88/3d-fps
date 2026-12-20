import * as THREE from 'three';
import { ssrSurface } from '../../render/Ssr.js';
import { FORECOURT_CARS, PARKING } from './TidewayCars.js';

// Shared by the gate openings, sign surrounds, pier fittings and wet deck.
export const gateOffset = 3.1;
export const platformPosts = [-18, -11, -5.55, 0.6, 5.55, 11, 18];

// Preserve the source scans, contact dirt and shared precipitation uniforms.
// Only Tideway's copies use the station lights and occupied office floors.
function finish(level, key, suffix, code, functions = '', uniforms = {}, end = '') {
  const base = level.mats.get(key);
  const m = base.clone();
  level.mats.surfaceOf.set(m, level.mats.surface(base));
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '|tideway-' + suffix;
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = functions + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + code)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + end);
  };
  return m;
}

// The towers are distant, always outside the playable walls. Project into
// bays on both axes, each building its own module, so the same floor
// continues around corners.
// Filter mullions toward the horizon and leave unlit floors in the scan.
export function officeWindows(level, key) {
  return finish(level, key, 'offices', /* glsl */`
    vec3 facade = vUWP;
    // Each face plane (each tier of each tower) is one building, offices or
    // flats, with its own bay width and storey height. Its offset along its
    // own normal tells one face from the next.
    float plane = abs(vUWN.z) > abs(vUWN.x) ? facade.z : facade.x;
    // Rounded, not floored: the quay's low blocks have faces on whole
    // metres, where floor() flipped between two ids from pixel to pixel
    // and lit their windows as dither.
    vec2 tower = vec2(floor(plane * 4. + .5), floor(facade.x * .01)) * 17.;
    float office = step(uHash(tower + 3.7), .45);
    vec2 bh = vec2(uHash(tower + 9.1), uHash(tower + 5.3));
    vec2 bayM = mix(vec2(1.05 + .45 * bh.x, 2.75 + .3 * bh.y), vec2(1.35 + .45 * bh.x, 3.4 + .5 * bh.y), office);
    vec2 bay = vec2(facade.x + facade.z, facade.y) / bayM;
    vec2 pane = fract(bay), cell = floor(bay);
    vec2 aa = clamp(fwidth(bay), 0.003, 0.3);
    float towerFace = 0.;
    if (abs(vUWN.y) < .5 && facade.y > 3. && (abs(facade.x) > 42. || abs(facade.z) > 28.)) {
      towerFace = 1.;
      // About a fifth of the windows lit and never a whole floor: offices
      // by small tenancies and a few late desks, flats one window in four
      // or five. Some floors are plant or empty and stay dark throughout.
      float occupied = uHash(cell + tower);
      float tenancy = uHash(vec2(floor(cell.x / mix(2., 4., office) + 3. * uHash(vec2(cell.y, tower.x))), cell.y) + tower);
      float on = office > .5 ? step(.72, tenancy) * step(.3, occupied) + step(.96, occupied)
        : step(.77, occupied * .85 + tenancy * .15) + step(.992, occupied);
      on = min(on, 1.) * step(uHash(vec2(cell.y, tower.y + 4.)), .87);
      vec2 size = mix(vec2(.28 + .08 * bh.y, .25 + .06 * bh.x), vec2(.42 + .05 * bh.y, .33 + .07 * bh.x), office);
      vec2 opening = 1. - smoothstep(size - aa, size + aa, abs(pane - .5));
      float divider = smoothstep(.011, .017 + aa.x, abs(pane.x - .52));
      float lamp = opening.x * opening.y * (.33 + .67 * divider) * on;
      // Night facades read as dark masses; only the windows carry light.
      // Flats are a warmer render, offices grey cladding.
      diffuseColor.rgb *= (.12 + .05 * occupied) * mix(vec3(1.12, .98, .86), vec3(.9, .96, 1.05), office);
      // q runs 0-1 across and up the glass.
      vec2 qa = aa / (2. * size), q = clamp((pane - .5 + size) / (2. * size), 0., 1.);
      // Lamps from 2700 to 5000 K; offices on the cool side.
      float kt = mix(.8 * fract(occupied * 37.), .35 + .65 * fract(tenancy * 37.), office);
      vec3 tint = kt < .5 ? mix(vec3(1., .6, .3), vec3(1., .82, .62), kt * 2.) : mix(vec3(1., .82, .62), vec3(.9, .94, 1.), kt * 2. - 1.);
      float bright = .3 + .7 * fract(occupied * 53.);
      // Ceiling lights fall off down the glass; a room lit by a table lamp
      // glows from one low corner instead.
      float pick = fract(occupied * 71.);
      vec2 corner = vec2(step(.5, fract(occupied * 13.)) * .7 + .15, .15);
      float fall = office < .5 && pick < .45 ? .25 + .9 * exp(-6. * dot(q - corner, q - corner)) : .3 + .7 * q.y * q.y;
      // A television: blue and restless.
      if (office < .5 && pick > .94) {
        tint = vec3(.35, .5, 1.);
        bright = .5 * (.75 + .25 * sin(uTime * (3. + 5. * occupied)) * sin(uTime * 1.7 + 20. * occupied));
        fall = .7;
      }
      // Blinds and curtains: a blind let down part way from the head, or
      // curtains drawn in from both sides, lit through in their own colour.
      float cover = fract(occupied * 97.), shade = 0.;
      vec3 cloth = vec3(.82, .78, .7);
      if (cover < mix(.4, .25, office)) {
        float drop = .2 + .75 * fract(occupied * 151.);
        shade = smoothstep(1. - drop - qa.y, 1. - drop + qa.y, q.y);
      } else if (office < .5 && cover < .7) {
        float c = .12 + .3 * fract(occupied * 211.), c2 = 1. - c * (.6 + .8 * fract(occupied * 7.));
        shade = 1. - smoothstep(c - qa.x, c + qa.x, q.x) * (1. - smoothstep(c2 - qa.x, c2 + qa.x, q.x));
        float hue = fract(occupied * 263.);
        cloth = hue < .25 ? vec3(.8, .22, .16) : hue < .5 ? vec3(.85, .62, .25) : hue < .75 ? vec3(.25, .55, .55) : vec3(.9, .85, .72);
      }
      tint = mix(tint, tint * cloth * .55, shade);
      totalEmissiveRadiance += lamp * bright * fall * tint;
    }
  `, '', {}, /* glsl */`
    // Weathered night facades: keep the dusk sky out of their reflections.
    reflectedLight.indirectSpecular *= 1. - .8 * towerFace;
    reflectedLight.directSpecular *= 1. - .7 * towerFace;
    // Harbour air past 80 m: a blue-grey veil (#1a2230) that rises from 35%
    // to 55% across the far city, so the far towers sit behind the near ones.
    {
      float hDist = length(vUWP - cameraPosition);
      float hz = smoothstep(72., 88., hDist) * mix(.35, .55, smoothstep(80., 200., hDist));
      reflectedLight.directDiffuse *= 1. - hz;
      reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * (1. - hz) + vec3(.0103, .016, .0296) * hz;
      reflectedLight.directSpecular *= 1. - hz;
      reflectedLight.indirectSpecular *= 1. - hz;
      // The scene's rain haze already dims the far windows; a lit window is
      // still the brightest thing on a far block, so it keeps more of itself
      // than the facade does.
      totalEmissiveRadiance *= (1. - .25 * hz) * (1. + 1.4 * smoothstep(60., 130., hDist));
    }
  `);
}

// The great hall floor: seamless polished terrazzo. Fine chips of 3-5 mm
// cover about two thirds of a warm grey binder, and a scatter of 6-8 mm
// chips stays readable from standing height. Mean albedo is about 0.25,
// dark enough that the hall's lights and storefronts show in the polish.
// It is poured in 4 m bays on the truss grid between 3 mm zinc strips, each
// bay a slightly different shade, with a charcoal border band against
// walls, islands and counters (refs_judge/wt2: Helsinki West Terminal 2).
// Away from traffic the polish is close to a mirror (roughness 0.07-0.1);
// the walking lanes between the doors, the
// ticket counter and the gates are scuffed duller and a little darker. The
// hall reflects in it through the shared scene probe; the linear lights
// also leave crisp analytic streaks in a soft haze, drawn out towards the
// viewer as on a polished station floor (refs/hall/r7dl). Footprints of the
// furniture and the wall lines (TidewayHall) darken the floor along their
// bases and dull the reflections there. A negative strength gives a tight
// contact shadow only (bench leg feet, table pedestals).
const HALL_FEET = 80;
// Light pools under the fittings that throw one, [x, z, half width x, half
// width z, linear rgb]: the café's 2700 K pendants, the ticket counters'
// 3500 K downlights, the board's soffit light, and the help desk and
// charging tables. The lamp bake's 1 m grid is too coarse to draw a pool,
// so each is a soft decal of the same light, shaded under the furniture.
const K2700 = [1, 0.66, 0.34], K3000 = [1, 0.74, 0.48], K3500 = [1, 0.8, 0.6], K4000 = [1, 0.86, 0.71];
const pool = (x, z, rx, rz, c, e) => [x, z, rx, rz, c.map(v => v * e)];
// Strengths are set so each pool shows from where it is usually seen.
const HALL_POOLS = [
  pool(0, 0, 1.4, 3.2, K4000, 2.2),
  pool(-8.9, 4.8, 1.0, 0.8, K2700, 2.2), pool(-5.7, 4.8, 1.0, 0.8, K2700, 2.2), pool(-7.3, 4.6, 2.6, 1.2, K2700, 0.6),
  pool(7.3, -4.7, 2.6, 0.95, K3500, 2.6), pool(-16.7, -5.4, 1.9, 0.85, K3500, 2.4),
  pool(8.54, -1.0, 1.5, 0.85, K4000, 2.6), pool(-8.94, 2.25, 1.8, 1.25, K3000, 2.4),
];
// The four trunking rows 5.5 m up, [z, spans]; TidewayHall builds them in
// pieces of about 3.6 m. After the last sailing about half are switched
// off, so the light falls in pools along the rows: piece p of row r is lit
// when p + r is even, or when it ends an inner row at the board. The floor
// draws a streak and a pool for each lit one. The rows run over the east half and the board's bay only. The two inner
// rows stop at the x = 4 truss node, short of the hung departure board,
// with an end cap there and their end piece lit; the board's soffit light
// carries the light under it. The west half has its own fittings: ring
// pendants 5.2 m up in a staggered grid between the trusses [x, z], none
// over the charging pylon or near the ducts. Each ring is one entry with
// ring set; its length along x is its diameter.
const HALL_TRUNKING = [-3.4, -1.2, 1.2, 3.4].map(z => [z, Math.abs(z) < 2 ? [[4, 19.6]] : [[-4, 19.6]]]);
export const HALL_RING = { r: 0.7, y: 5.2 };
const HALL_RINGS = [[-6, -2.6], [-10, -4.2], [-10, 0], [-10, 4.2], [-14, -2.6], [-14, 2.6], [-18, -4.2], [-18, 0], [-18, 4.2]];
export const HALL_LAMP = 4;
export const trunkingPieces = () => [...HALL_TRUNKING.flatMap(([z, spans], r) => spans.flatMap(([a, b]) => {
  const n = Math.round((b - a) / 3.6), step = (b - a) / n;
  return Array.from({ length: n }, (_, p) => ({ x: a + (p + 0.5) * step, z, step, lit: (p + r) % 2 === 0 || (Math.abs(z) < 2 && p === 0), first: p === 0, last: p === n - 1 }));
})), ...HALL_RINGS.map(([x, z]) => ({ x, z, step: 2 * HALL_RING.r, lit: true, ring: true, first: false, last: false }))];
const HALL_LIT = trunkingPieces().filter(p => p.lit);
// The ride-on scrubber's last pass down the east lobby, from where it is
// parked (TidewayHall afterHours) back to where it started: a 0.8 m damp
// band that has dried in patches towards the start.
export const HALL_SCRUB = [[39.55, -10.2], [39.55, -6.5], [39.45, -3], [39.2, 0.6]];
const HALL_SCRUB_LEN = HALL_SCRUB.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - HALL_SCRUB[i][0], z - HALL_SCRUB[i][1]), 0);
// [share, linear colour] for each chip family, and the binder between them.
const HALL_CHIPS = [
  [0.24, [0.6, 0.585, 0.54]], // white Carrara
  [0.3, [0.33, 0.315, 0.29]], // pale grey limestone
  [0.14, [0.4, 0.32, 0.23]], // buff Botticino
  [0.22, [0.14, 0.135, 0.125]], // grey basalt
  [0.1, [0.035, 0.034, 0.032]], // black Marquina
];
const HALL_BIG = [
  [0.45, [0.6, 0.585, 0.54]],
  [0.25, [0.14, 0.135, 0.125]],
  [0.15, [0.4, 0.32, 0.23]],
  [0.15, [0.035, 0.034, 0.032]],
];
const HALL_BINDER = [0.2, 0.188, 0.168];
// Worn walking lanes off the guided route [ax, az, bx, bz]: the ticket
// counter queue, the Pier 06 gate, both pier doors through the cases, the
// clock room and each lobby door to the spawn floor.
const HALL_LANES = [
  [4, 0.8, 7.3, -4.3], [-4.5, -0.9, -7.9, -7], [3.1, -9.6, 3.2, -5], [3.2, -5, 1.2, -0.6],
  [-3.1, 9.6, -3.2, 5], [-3.2, 5, -1.2, 0.6], [-19.6, -6.4, -15.6, -9.6],
  [33.4, 9, 36.2, 3.2], [33.4, -9, 36.2, -3.2], [-33.4, 9, -36.2, 3.2], [-33.4, -9, -36.2, -3.2],
];
// The guidance paths [[x, z], ...]. TidewayHall (tactilePaths) builds them
// as raised stainless ribs on charcoal tiles, with a 400 mm blister square
// at every turn and end. In the hall they lead to staffed points: from the
// west doors' mat through the clock room to the information desk's low
// counter, from the quay doors to its main counter, and from the east
// doors' mat to the help desk's wait line. In each lobby they run from the
// assembly floor to the corner of the entrance mat.
export const HALL_TACTILE = [
  [[-17.09, 5.9], [-12.94, -0.6], [-12.94, -3.05], [-6.4, -3.05], [-3.0, -4.75]],
  [[3.1, -9.0], [3.1, -4.75], [1.0, -4.75]],
  [[17.09, -5.9], [12.94, 0.6], [12.94, 3.05], [9.6, 3.05], [8.54, -0.35]],
  ...[-1, 1].flatMap(s => [-1, 1].map(k => [[36.75 * s, 3.27 * k], [36.75 * s, 5.86 * k], [35.7 * s, 7.2 * k]])),
];
// The floor shader no longer paints the guidance paths: they are geometry
// with real relief (TidewayHall tactilePaths). One segment and one field
// far off the map keep its arrays non-empty.
function tacData() {
  return { segs: [{ ab: [999, 999, 1000, 999], n: [1, 0, 1, 0], run: 0 }], fields: [[999, 999, 1, 0]] };
}
// Outside doors: inner face centre x, z, the inward direction and the clear
// width. Rain comes in on shoes and dries out over the first 5 m.
const HALL_DOORS = [
  [-19.81, 5.9, 1, 0, 3.46], [-19.81, -6.4, 1, 0, 2.84], [19.81, -5.9, -1, 0, 3.46],
  [gateOffset, -9.8, 0, 1, 2.8], [-15.6, -9.8, 0, 1, 2.8], [-gateOffset, 9.8, 0, -1, 2.8],
  [33.25, -9, 1, 0, 4], [33.25, 9, 1, 0, 4], [-33.25, -9, -1, 0, 4], [-33.25, 9, -1, 0, 4],
];
// Measured chip cover of the Voronoi below: 65% for the fine chips; the
// large chips fill 57% of the 25% of coarse cells that hold one.
const HALL_COVER = 0.654, HALL_BIG_COVER = 0.25 * 0.568;
const glslVec = c => `vec3(${c.map(v => v.toFixed(4)).join(', ')})`;
const chipMean = list => [0, 1, 2].map(i => list.reduce((sum, [share, c]) => sum + share * c[i], 0));
// Pick a family by a uniform hash, in the order listed.
const chipPicker = (name, list) => {
  let edge = 0;
  const steps = list.slice(0, -1).map(([share, c]) => `if (h < ${(edge += share).toFixed(3)}) return ${glslVec(c)};`);
  return `vec3 ${name}(float h) { ${steps.join(' ')} return ${glslVec(list.at(-1)[1])}; }`;
};
export function hallFloor(level, key, route) {
  const uniforms = {
    // Centre x, z and half extents; unused slots have negative extents.
    uFoot: { value: new Float32Array(HALL_FEET * 4).fill(-1) },
    // Contact strength per footprint, 0 to 1, packed four to a vec4.
    uFootK: { value: new Float32Array(HALL_FEET) },
  };
  const path = route.map(([x, z]) => `vec2(${x.toFixed(2)}, ${z.toFixed(2)})`).join(', ');
  const tac = tacData(route);
  const fine = chipMean(HALL_CHIPS).map((c, i) => HALL_BINDER[i] * (1 - HALL_COVER) + c * HALL_COVER);
  const all = chipMean(HALL_BIG).map((c, i) => fine[i] * (1 - HALL_BIG_COVER) + c * HALL_BIG_COVER);
  const m = finish(level, key, 'hall', /* glsl */`
    // Poured seamless in 6 m bays, divided by 4 mm movement joints. Each
    // joint is box-filtered, so far away it thins to a faint line rather
    // than a grout grid.
    vec2 slab = (vUWP.xz + vec2(0., 3.)) / 6.;
    vec2 cell = floor(slab), f = fract(slab);
    vec2 toStrip = min(f, 1. - f) * 6., sw = max(fwidth(vUWP.xz), vec2(1e-4));
    vec2 cover = clamp((.002 + sw * .5 - toStrip) / sw, 0., 1.) * min(vec2(1.), .004 / sw);
    float joint = 1. - max(cover.x, cover.y);
    float jit = hallHash(cell, 3u);
    // Each pour is a little cloudy: a soft 0.4 m drift in the binder.
    vec2 cq = vUWP.xz / .4 + cell * 7.;
    vec2 ci = floor(cq), cf = fract(cq), cs = cf * cf * (3. - 2. * cf);
    float cloud = mix(mix(hallHash(ci, 1u), hallHash(ci + vec2(1, 0), 1u), cs.x), mix(hallHash(ci + vec2(0, 1), 1u), hallHash(ci + 1., 1u), cs.x), cs.y);
    float px = max(fwidth(vUWP.x), fwidth(vUWP.z));
    // Contact shadow: a soft decal 0.15 m past each footprint that fades
    // out over the next 0.25 m. The bodies also hide the reflections. Along
    // the walls the same falloff is the grey dust line the mops leave.
    // Walls, islands, cases and counters also get a 250 mm charcoal border
    // band, poured against them and closed by its own strip.
    // Every footprint also gets a tight dark line at its base, where the
    // floor sees almost no sky of the room.
    float hallContact = 0., hallTight = 0., border = 1e3;
    for (int i = 0; i < ${HALL_FEET}; i++) {
      vec4 b = uFoot[i];
      vec2 e = abs(vUWP.xz - b.xy) - b.zw;
      float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.);
      float k = uFootK[i >> 2][i & 3], reach = k < 0. ? .12 : .4;
      k = abs(k);
      float o = 1. - smoothstep(-.03, reach, d);
      hallContact = max(hallContact, k * o * sqrt(o));
      hallTight = max(hallTight, k * (1. - smoothstep(-.01, .06, d)));
      if (k > .85 || abs(k - .55) < .02) border = min(border, d);
    }
    // Light pools under the fittings (HALL_POOLS), added after the lights,
    // and a broad 4000 K pool under each lit trunking piece.
    vec3 hallPool = vec3(0.);
    for (int i = 0; i < ${HALL_POOLS.length}; i++) {
      vec2 q = (vUWP.xz - hallPools[i].xy) / hallPools[i].zw;
      hallPool += hallPoolC[i] * exp(-2.2 * dot(q, q));
    }
    for (int i = 0; i < ${HALL_LIT.length}; i++) {
      vec2 q = (vUWP.xz - hallLit[i].xy) / vec2(hallLit[i].z + 1.1, 1.9);
      hallPool += ${glslVec(K4000)} * .45 * exp(-2.2 * dot(q, q));
    }
    // Chips on a 4.5 mm Voronoi grid, 3-5 mm across. Each chip keeps its
    // own gap to the next, so sizes vary. Where a pixel covers several chips
    // only their average colour remains, so the floor does not shimmer.
    vec3 binder = ${glslVec(HALL_BINDER)};
    vec3 col = ${glslVec(fine)};
    float detail = 1. - smoothstep(.001, .0042, px);
    if (detail > 0.) {
      vec2 id;
      float chip = hallChipCell(vUWP.xz / .0045, .07, px / .0045, 0u, id);
      vec3 tone = hallChip(hallHash(id, 7u)) * (.93 + .14 * hallHash(id, 9u));
      col = mix(col, mix(binder, tone, chip), detail);
    }
    // One coarse cell in four holds a 6-8 mm chip, which survives to about
    // 2.5 m before it too blends into the mean.
    float coarse = 1. - smoothstep(.0025, .01, px);
    if (coarse > 0.) {
      vec2 id;
      float chip = hallChipCell(vUWP.xz / .011, .12, px / .011, 20u, id);
      chip *= step(hallHash(id, 21u), .25);
      vec3 tone = hallBig(hallHash(id, 22u)) * (.92 + .16 * hallHash(id, 23u));
      col = mix(col, tone, chip);
    }
    col = mix(${glslVec(all)}, col, coarse);
    // Further away a few chips share each pixel, but their mix still varies
    // from spot to spot, and chips cluster. Three octaves of grain at 8, 25
    // and 70 mm each fade only once a pixel spans them, so the speckle still
    // reads at 10 m without shimmering and the floor never turns to plaster.
    float mott = 0.;
    for (int o = 0; o < 3; o++) {
      float s = o == 0 ? .008 : o == 1 ? .025 : .07;
      float k = (1. - smoothstep(.35 * s, 1.1 * s, px)) * (o == 0 ? .22 * (1. - detail) : o == 1 ? .13 : .09);
      if (k <= 0.) continue;
      mott += k * (hallNoise(vUWP.xz / s + float(o) * 17.3, 13u + uint(o)) - .5);
    }
    col *= 1. + mott;
    // The border band against walls and islands: the same chips in a
    // charcoal binder.
    float bandIn = 1. - smoothstep(.25 - px, .25 + px, border);
    col = mix(col, col * vec3(.46, .48, .52), bandIn);
    // Plus or minus 3% between bays, and the cloud within a bay.
    diffuseColor.rgb = col * (.97 + .06 * jit) * (.95 + .1 * cloud);
    // Polished to 0.10-0.14 away from traffic, a little different on every
    // bay, so the reflections change from slab to slab. Traffic dulls a
    // 1.2 m band along the guided route and the lanes off it to 0.22-0.30,
    // scuffed in the walking direction, greyer with tracked-in grit and
    // marked by heels.
    vec2 lane = hallRoute(vUWP.xz), side = hallLane(vUWP.xz);
    float wear = max(1. - smoothstep(.35, .8, lane.x), .85 * (1. - smoothstep(.3, .8, side.x))) * (.75 + .25 * cloud);
    vec2 walk = lane.x < side.x ? lane : side;
    float scuff = mix(hallNoise(vec2(walk.y * 3., walk.x * 25.), 14u), .5, smoothstep(.01, .03, px));
    roughnessFactor = mix(.1 + .04 * hallHash(cell, 4u), .22 + .08 * scuff, wear);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .165, .155), .18 * wear) * (1. - .05 * wear * scuff);
    // Trolley wheels leave paired grey rubber arcs, 0.48 m apart, in the
    // lanes: one 1.6 m cell in three carries a short curved run.
    if (wear > .1) {
      vec2 ti = floor(vUWP.xz / 1.6);
      if (hallHash(ti, 51u) < .34) {
        vec2 tc = (ti + .5) * 1.6;
        float ang = (hallHash(ti, 52u) - .5) * 1.2 + (abs(vUWP.x) > abs(vUWP.z) * 2. ? 0. : 1.5708), ca = cos(ang), sa = sin(ang);
        vec2 r = vUWP.xz - tc;
        r = vec2(ca * r.x + sa * r.y, ca * r.y - sa * r.x);
        float bend = (hallHash(ti, 53u) - .5) * .5, tw = max(px, .002);
        float y = r.y - bend * r.x * r.x;
        float arcs = max(1. - smoothstep(.006, .006 + tw, abs(y - .24)), 1. - smoothstep(.006, .006 + tw, abs(y + .24)));
        arcs *= (1. - smoothstep(.5, .75, abs(r.x))) * (.4 + .6 * hallNoise(vec2(r.x * 9., 0.), 54u)) * min(1., .012 / tw);
        diffuseColor.rgb *= 1. - .22 * arcs * wear;
        roughnessFactor += .08 * arcs;
      }
    }
    if (wear > .05 && px < .008) {
      vec2 mi = floor(vUWP.xz / .3);
      if (hallHash(mi, 41u) < .4) {
        vec2 mc = (mi + .2 + .6 * vec2(hallHash(mi, 42u), hallHash(mi, 43u))) * .3;
        float ang = hallHash(mi, 44u) * 3.1416, ca = cos(ang), sa = sin(ang);
        vec2 r = vUWP.xz - mc;
        r = vec2(ca * r.x + sa * r.y, ca * r.y - sa * r.x);
        float len = .015 + .045 * hallHash(mi, 45u), aw = px + .0005;
        float mark = clamp((.0018 + aw * .5 - abs(r.y + .6 * r.x * r.x)) / aw, 0., 1.) * min(1., .0036 / aw)
          * (1. - smoothstep(len - aw, len + aw, abs(r.x)));
        mark *= wear * (1. - smoothstep(.003, .008, px)) * (.5 + .5 * hallHash(mi, 46u));
        diffuseColor.rgb *= 1. - .55 * mark;
        roughnessFactor += .2 * mark;
      }
    }
    // The polishing pad rides over the divider strips, so the last 15 mm
    // of each bay stay a little hazy.
    float haze = mix(1. - smoothstep(.003, .015, min(toStrip.x, toStrip.y)), 0., smoothstep(.006, .02, px));
    roughnessFactor += .12 * haze;
    // Movement joints and the joint closing each border band: grey
    // polysulphide sealant, a little darker than the binder.
    float aB = max(px, 1e-4);
    joint *= 1. - clamp((.002 + aB * .5 - abs(border - .25)) / aB, 0., 1.) * min(1., .004 / aB);
    diffuseColor.rgb = mix(vec3(.075, .075, .072), diffuseColor.rgb, mix(joint, 1., .45 * smoothstep(.004, .02, px)));
    roughnessFactor = mix(.55, roughnessFactor, joint);
    metalnessFactor = 0.;
    // Brushed stainless threshold strips, 50 mm wide, where one zone meets
    // the next: the outside doors and the ticket-control portals.
    float sill = 0.;
    for (int i = 0; i < ${HALL_DOORS.length + 2}; i++) {
      vec4 dr = i < ${HALL_DOORS.length} ? hallDoors[i] : vec4(i == ${HALL_DOORS.length} ? 11.7 : -11.7, i == ${HALL_DOORS.length} ? 3.05 : -3.05, 1., 0.);
      float hw = i < ${HALL_DOORS.length} ? hallDoorW[i] * .5 : 1.48;
      vec2 rel = vUWP.xz - dr.xy;
      float a = dot(rel, dr.zw), b = dot(rel, vec2(-dr.w, dr.z));
      float ws = max(px, 1e-4);
      sill = max(sill, clamp((.025 + ws * .5 - abs(a - .03)) / ws, 0., 1.) * (1. - smoothstep(hw - ws, hw, abs(b))));
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .56, .57), sill);
    roughnessFactor = mix(roughnessFactor, .32, sill);
    metalnessFactor = mix(metalnessFactor, 1., sill);
    // The guidance path, the same in the hall and the lobbies (tacData):
    // flush 300 mm charcoal porcelain tiles laid along it, each with four
    // 25 mm brushed stainless ribs that stop 15 mm short of the tile's
    // ends, and a 600 mm field of 25 mm stainless studs on a 60 mm grid at
    // either end. A fine shadow line rings each rib and stud; far away the
    // ribs average to a third steel and the studs to a seventh.
    vec2 tacQ = hallTacFieldAt(vUWP.xz);
    vec2 tac = tacQ.x < 1e2 ? vec2(1e3) : hallTacPath(vUWP.xz);
    // The ribs run along the path, so across it they are resolved by the
    // footprint across the path, not the long one up the view.
    vec2 tacW = clamp(fwidth(tac), vec2(1e-4), vec2(1.));
    float wA = max(px, 1e-4), farT = smoothstep(.004, .02, px), fine = min(1., .003 / wA) * (1. - farT);
    float tacArea = 0., steel = 0., tacLine = 0.;
    if (tacQ.x < 1e2) {
      tacArea = clamp((.3 + wA * .5 - max(abs(tacQ.x), abs(tacQ.y))) / wA, 0., 1.);
      vec2 sf = (fract((tacQ + .3) / .06) - .5) * .06;
      float r = length(sf);
      steel = mix(clamp((.0125 + wA * .5 - r) / wA, 0., 1.), .136, farT);
      tacLine = clamp((.0012 + wA * .5 - abs(r - .0135)) / wA, 0., 1.) * fine;
      // The field is four 300 mm tiles.
      vec2 tj = abs(tacQ);
      tacLine = max(tacLine, clamp((.0012 + wA * .5 - min(tj.x, tj.y)) / wA, 0., 1.) * fine);
    } else if (abs(tac.x) < .16) {
      tacArea = clamp((.15 + wA * .5 - abs(tac.x)) / wA, 0., 1.);
      float along = fract(tac.y / .3) * .3, toEnd = min(along, .3 - along);
      float rib = 0., wX = tacW.x, wY = max(tacW.y, wX), farX = smoothstep(.008, .025, wX);
      float ribEnd = mix(clamp((toEnd - .015 + wY * .5) / wY, 0., 1.), .9, smoothstep(.01, .03, wY));
      for (int b = 0; b < 4; b++) {
        float e = abs(tac.x - (float(b) - 1.5) * .075);
        rib += clamp((.0125 + wX * .5 - e) / wX, 0., 1.) * ribEnd;
        tacLine = max(tacLine, clamp((.0012 + wA * .5 - abs(e - .0135)) / wA, 0., 1.) * step(.014, toEnd) * fine);
      }
      steel = mix(min(rib, 1.), .33, farX);
      // Tile joints across the path.
      tacLine = max(tacLine, clamp((.0012 + wA * .5 - toEnd) / wA, 0., 1.) * fine);
    }
    steel *= tacArea;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .072, .075), tacArea);
    roughnessFactor = mix(roughnessFactor, .5, tacArea);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.38, .385, .39), steel);
    roughnessFactor = mix(roughnessFactor, .45, steel);
    metalnessFactor = mix(metalnessFactor, .6, steel);
    diffuseColor.rgb *= 1. - .7 * tacLine * tacArea;
    diffuseColor.rgb *= (1. - .45 * hallContact * (.8 + .4 * cloud)) * (1. - .3 * hallTight);
    roughnessFactor = mix(roughnessFactor, .5, .6 * hallContact);
    // Rain walked in from outside: prints of four walkers per door at a
    // 0.72 m stride over a thin film across the first metre. The mats take
    // the worst; the prints run on past them and dry out over the next 4 m.
    // Wet terrazzo darkens and turns glossy.
    float hallWet = 0.;
    for (int i = 0; i < ${HALL_DOORS.length}; i++) {
      vec4 dr = hallDoors[i];
      vec2 rel = vUWP.xz - dr.xy;
      float a = dot(rel, dr.zw), b = dot(rel, vec2(-dr.w, dr.z)), hw = hallDoorW[i] * .5;
      if (a < 0. || a > 6.7 || abs(b) > hw + .6) continue;
      float dry = 1. - smoothstep(2.4, 6.5, a), soft = clamp(px / .05, .2, 1.);
      hallWet = max(hallWet, .55 * (1. - smoothstep(.2, 1.1, a)) * (1. - smoothstep(hw - .3, hw + .1, abs(b))) * (.6 + .4 * cloud));
      for (int k = 0; k < 4; k++) {
        vec2 wid = vec2(float(i), float(k));
        float track = (hallHash(wid, 31u) - .5) * (2. * hw - .5) + (hallHash(wid, 32u) - .5) * .35 * a;
        float phase = hallHash(wid, 33u) * .72, n = floor((a - phase) / .36);
        vec2 q = vec2(a - phase - n * .36, b - track - (mod(n, 2.) < .5 ? .09 : -.09));
        float sole = 1. - smoothstep(1. - soft, 1., length(vec2((q.x - .19) / .095, q.y / .043)));
        float heel = 1. - smoothstep(1. - soft, 1., length(vec2((q.x - .045) / .04, q.y / .038)));
        hallWet = max(hallWet, max(sole, heel) * dry * (.6 + .4 * hallHash(wid + vec2(0., n), 34u)));
      }
    }
    // The tread breaks each print up close; further away it averages out.
    hallWet *= mix(.6 + .4 * hallNoise(vUWP.xz / .015, 35u), .8, smoothstep(.004, .015, px));
    // The scrubber's damp trail (HALL_SCRUB): a soft edge where the
    // squeegee ends, fine streaks along the run, wettest by the machine.
    vec2 scrub = hallScrubLine(vUWP.xz);
    if (scrub.x < .6) {
      float band = 1. - smoothstep(.34, .42, scrub.x + .04 * (hallNoise(vUWP.xz / .25, 36u) - .5));
      float dried = smoothstep(.35 + .4 * hallNoise(vUWP.xz / .7, 37u), 1.05, scrub.y / ${HALL_SCRUB_LEN.toFixed(2)});
      float streaks = mix(.7 + .3 * hallNoise(vec2(scrub.x * 70., scrub.y * .5), 38u), .85, smoothstep(.004, .02, px));
      float trail = band * (1. - dried) * streaks;
      // The squeegee leaves a thin water line along each edge.
      float rim = (1. - smoothstep(.006, .03 + px, abs(scrub.x - .38))) * (1. - .6 * dried) * mix(1., .3, smoothstep(.01, .04, px));
      hallWet = max(hallWet, max(.85 * trail, rim));
      // Standing film: the wet stone reads a step darker than a print.
      diffuseColor.rgb *= 1. - .3 * trail;
    }
    diffuseColor.rgb *= 1. - .42 * hallWet;
    roughnessFactor = mix(roughnessFactor, .04, hallWet);
    // Each bay was ground a fraction out of level, so reflections step
    // slightly at the strips.
    if (vUWN.y > .8) normal = normalize((viewMatrix * vec4(hallHash(cell, 11u) - .5, 220., hallHash(cell, 12u) - .5, 0.)).xyz);
    // Screen-space reflections (Ssr.js): the glazing, columns, benches and
    // shopfronts, soft on the polish (0.18-0.25, rougher in the walked
    // lanes and from pour to pour), sharp in wet prints, none on the
    // tactile path, the joints or under furniture.
    ssrK = vUWN.y > .8 ? 1.95 * joint * (1. - .9 * hallContact) * (1. - tacArea) * (1. - steel) * (1. - .7 * sill) : 0.;
    ssrRough = mix(mix(.18, .25, wear) + .04 * (cloud - .5), .06, hallWet);
    bool inHall = abs(vUWP.x) < 20. && abs(vUWP.z) < 10.;
    // The line lights' images, added to the probe's reflection at the end.
    vec3 hallGlow = vec3(0.);
    if (uUnifyMode < .5 && vUWN.y > .8 && (inHall ||(abs(vUWP.x) > 33.2 && abs(vUWP.x) < 40.6 && abs(vUWP.z) < 12.5))) {
      vec2 p = vUWP.xz;
      float lift = max(cameraPosition.y - vUWP.y, .2);
      vec2 ray = (p - cameraPosition.xz) / lift;
      float blur = .22 + .1 * length(ray);
      vec3 glow = vec3(0.);
      float facing = inversesqrt(1. + dot(ray, ray));
      // Fresnel held down at grazing angles: the polish's own roughness
      // shadows its microfacets there, so the far floor keeps a sheen and
      // never turns into a milky mirror of the roof.
      float fres = min(.05 + .95 * pow(1. - facing, 5.), .3);
      // Off the mirror direction the polish scatters more along the view
      // ray than across it, so each line light draws out into a streak
      // towards the viewer: a crisp core in a soft haze. Worn lanes break
      // the core up.
      vec2 rd = ray / max(length(ray), 1e-3);
      float st = min(1. / (facing * facing), 14.);
      vec2 stretch = mix(vec2(1.), vec2(st), rd * rd);
      // The polish is never perfectly even: reflections break up a little
      // with the cloud of each pour.
      float polish = (1. - .8 * wear) * (1. - .7 * haze) * (.55 + .9 * cloud);
      float soft = (1.3 + .2 * length(ray)) * roughnessFactor;
      // The haze round each image thins with distance instead of piling up.
      float hazeK = 1. / (1. + .2 * length(ray));
      if (!inHall) {
        // The lobby ceiling lines, 4.99 m up: two runs along the room and
        // five across it.
        vec2 tr = p + ray * 4.99;
        float ax = abs(tr.x), core = 0., halo = 0.;
        // The 70 mm lines are far narrower than the hall's lamps: seen end
        // on their image stays a thin line, not a wide bright slab.
        soft *= .45;
        float alongRun = 1. - smoothstep(12.3, 12.4 + .3 * stretch.y, abs(tr.y));
        for (int r = 0; r < 2; r++) {
          vec2 sk = hallStreak(abs(ax - (r == 0 ? 35. : 38.85)), .02, stretch.x, soft) * alongRun;
          core += sk.x; halo += sk.y;
        }
        float acrossRun = smoothstep(33.25, 33.35, ax) * (1. - smoothstep(40.5, 40.6 + .3 * stretch.x, ax));
        for (int r = -2; r <= 2; r++) {
          vec2 sk = hallStreak(abs(tr.y - float(r) * 3.), .02, stretch.y, soft) * acrossRun;
          core += sk.x; halo += sk.y;
        }
        glow += vec3(1.3, 1.45, 1.7) * 1.5 * (core * polish + .1 * halo * (1. + wear) * hazeK);
        hallGlow = glow * joint * (.035 + .7 * fres) * (1. - .9 * hallContact) * (1. - .9 * tacArea);
      } else {
      // Wall-washers under the fascias along both long edges of the hall.
      vec2 edge = p + ray * 4.76;
      vec2 ww = hallStreak(abs(abs(edge.y) - 9.62), .025, stretch.y, soft) * (1. - smoothstep(19.7, 19.8 + .3 * stretch.x, abs(edge.x)));
      glow += .5 * (ww.x * polish + .3 * ww.y * hazeK) * (edge.y < 0. ? vec3(.86, .92, 1.) : vec3(1., .86, .72));
      // The lit trunking pieces (HALL_LIT), 5.48 m above the floor. A lamp
      // is far brighter than anything round it, so its image in the polish
      // stays bright: a soft core drawn out towards the viewer in a wide
      // halo, each streak ending with its fitting.
      vec2 tr = p + ray * 5.48;
      float core = 0., halo = 0.;
      for (int i = 0; i < ${HALL_LIT.length}; i++) {
        vec4 l = hallLit[i];
        // About a metre of streak past each end at 10 m, never a band
        // running on across the hall.
        float along = 1. - smoothstep(l.z - .2, l.z + .3 + min(.2 * stretch.x * (1. + soft), 4.), abs(tr.x - l.x));
        if (along <= 0.) continue;
        vec2 sk = hallStreak(abs(tr.y - l.y), .029, stretch.y, soft) * along;
        core += sk.x; halo += sk.y;
      }
      glow += ${glslVec([0.93, 0.97, 1.0])} * ${HALL_LAMP.toFixed(1)} * .45 * (core * polish + .12 * halo * (1. + wear) * hazeK);
      hallGlow = glow * joint * (.035 + .7 * fres) * (1. - .9 * hallContact) * (1. - sill) * (1. - .9 * tacArea);
      }
    }
  `, /* glsl */`
    uniform vec4 uFoot[${HALL_FEET}];
    uniform vec4 uFootK[${HALL_FEET / 4}];
    const vec4 hallPools[${HALL_POOLS.length}] = vec4[${HALL_POOLS.length}](${HALL_POOLS.map(p => `vec4(${p.slice(0, 4).map(v => v.toFixed(2)).join(', ')})`).join(', ')});
    const vec3 hallPoolC[${HALL_POOLS.length}] = vec3[${HALL_POOLS.length}](${HALL_POOLS.map(p => glslVec(p[4])).join(', ')});
    const vec4 hallDoors[${HALL_DOORS.length}] = vec4[${HALL_DOORS.length}](${HALL_DOORS.map(([x, z, nx, nz]) => `vec4(${[x, z, nx, nz].map(v => v.toFixed(2)).join(', ')})`).join(', ')});
    const float hallDoorW[${HALL_DOORS.length}] = float[${HALL_DOORS.length}](${HALL_DOORS.map(e => e[4].toFixed(2)).join(', ')});
    float band(float y, float centre, float width) {
      return 1. - smoothstep(width * .3, width, abs(y - centre));
    }
    // Reflection of a line light of half width hw at offset d (metres in
    // the light's plane), blurred s times along the offset: x is the crisp
    // core, y the soft haze around it.
    // b is the polish's own blur in the light's plane, from its roughness
    // and the length of the path: a soft core, never a ruled line.
    vec2 hallStreak(float d, float hw, float s, float b) {
      float cw = (hw + b) * s, q = d / ((.8 + 3. * b) * s);
      return vec2((1. - smoothstep(0., cw, d)) * .75 * inversesqrt(sqrt(s)) * sqrt(.12 / (hw + b)), exp(-3. * q * q));
    }
    // Integer hash: stable for millimetre cells across the whole hall.
    float hallHash(vec2 p, uint seed) {
      uvec2 q = uvec2(ivec2(floor(p)) + 65536);
      uint h = (q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (seed * 2654435769u);
      h ^= h >> 15; h *= 2246822519u; h ^= h >> 13; h *= 3266489917u; h ^= h >> 16;
      return float(h >> 8) / 16777216.;
    }
    float hallNoise(vec2 p, uint seed) {
      vec2 i = floor(p), f = fract(p), s = f * f * (3. - 2. * f);
      return mix(mix(hallHash(i, seed), hallHash(i + vec2(1, 0), seed), s.x), mix(hallHash(i + vec2(0, 1), seed), hallHash(i + 1., seed), s.x), s.y);
    }
    ${chipPicker('hallChip', HALL_CHIPS)}
    ${chipPicker('hallBig', HALL_BIG)}
    // Voronoi chips in grid units q: 1 inside a chip, 0 in the binder. Each
    // chip keeps its own gap to the next, so sizes vary; aa is the pixel
    // size in grid units.
    float hallChipCell(vec2 q, float gap0, float aa, uint seed, out vec2 id) {
      vec2 qi = floor(q), qf = fract(q);
      float d1 = 9., d2 = 9.;
      id = qi;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
        vec2 o = vec2(i, j), c = qi + o;
        vec2 r = o + .15 + .7 * vec2(hallHash(c, seed + 5u), hallHash(c, seed + 6u)) - qf;
        float dd = dot(r, r);
        if (dd < d1) { d2 = d1; d1 = dd; id = c; } else if (dd < d2) d2 = dd;
      }
      float gap = gap0 + .2 * hallHash(id, seed + 8u);
      aa += .02;
      return smoothstep(gap - aa, gap + aa, sqrt(d2) - sqrt(d1));
    }
    // Distance to the nearest worn lane and a distance along it.
    const vec4 hallLanes[${HALL_LANES.length}] = vec4[${HALL_LANES.length}](${HALL_LANES.map(l => `vec4(${l.map(v => v.toFixed(2)).join(', ')})`).join(', ')});
    vec2 hallLane(vec2 p) {
      vec2 best = vec2(1e3, 0.);
      for (int i = 0; i < ${HALL_LANES.length}; i++) {
        vec2 a = hallLanes[i].xy, ab = hallLanes[i].zw - a;
        float t = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.);
        float d = length(p - a - ab * t);
        if (d < best.x) best = vec2(d, t * length(ab) + float(i) * 17.);
      }
      return best;
    }
    // The guidance paths (tacData): the signed offset across the nearest
    // path and the run along it, or x = 1e3 off every path. Each segment
    // keeps the side of its mitres, so bends close without a rounded end.
    const vec4 hallTacSeg[${tac.segs.length}] = vec4[${tac.segs.length}](${tac.segs.map(s => `vec4(${s.ab.map(v => v.toFixed(3)).join(', ')})`).join(', ')});
    const vec4 hallTacMit[${tac.segs.length}] = vec4[${tac.segs.length}](${tac.segs.map(s => `vec4(${s.n.map(v => v.toFixed(4)).join(', ')})`).join(', ')});
    const float hallTacRun[${tac.segs.length}] = float[${tac.segs.length}](${tac.segs.map(s => s.run.toFixed(3)).join(', ')});
    vec2 hallTacPath(vec2 p) {
      vec2 best = vec2(1e3, 0.);
      for (int i = 0; i < ${tac.segs.length}; i++) {
        vec2 a = hallTacSeg[i].xy, ab = hallTacSeg[i].zw - a, r = p - a;
        vec2 d = ab / length(ab);
        float c = d.x * r.y - d.y * r.x;
        if (abs(c) > .2 || abs(c) >= abs(best.x)) continue;
        if (dot(r, hallTacMit[i].xy) < 0. || dot(p - hallTacSeg[i].zw, hallTacMit[i].zw) > 0.) continue;
        best = vec2(c, hallTacRun[i] + dot(r, d));
      }
      return best;
    }
    // The 600 mm decision fields at both ends of each path: coordinates
    // along and across the field from its centre, or 1e3 outside them all.
    const vec4 hallTacField[${tac.fields.length}] = vec4[${tac.fields.length}](${tac.fields.map(f => `vec4(${f.map(v => v.toFixed(4)).join(', ')})`).join(', ')});
    vec2 hallTacFieldAt(vec2 p) {
      for (int i = 0; i < ${tac.fields.length}; i++) {
        vec2 r = p - hallTacField[i].xy, d = hallTacField[i].zw;
        vec2 q = vec2(dot(r, d), d.x * r.y - d.y * r.x);
        if (max(abs(q.x), abs(q.y)) < .31) return q;
      }
      return vec2(1e3);
    }
    // The scrubber's last pass: distance to the trail and how far back
    // along it from the parked machine.
    const vec4 hallScrub[${HALL_SCRUB.length - 1}] = vec4[${HALL_SCRUB.length - 1}](${HALL_SCRUB.slice(1).map((b, i) => `vec4(${[...HALL_SCRUB[i], ...b].map(v => v.toFixed(2)).join(', ')})`).join(', ')});
    vec2 hallScrubLine(vec2 p) {
      vec2 best = vec2(1e3, 0.);
      float run = 0.;
      for (int i = 0; i < ${HALL_SCRUB.length - 1}; i++) {
        vec2 a = hallScrub[i].xy, ab = hallScrub[i].zw - a;
        float t = clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.), d = length(p - a - ab * t);
        if (d < best.x) best = vec2(d, run + t * length(ab));
        run += length(ab);
      }
      return best;
    }
    const vec4 hallLit[${HALL_LIT.length}] = vec4[${HALL_LIT.length}](${HALL_LIT.map(p => `vec4(${[p.x, p.z, p.step / 2 - 0.05].map(v => v.toFixed(3)).join(', ')}, 0.)`).join(', ')});
    // Distance to the guided route, the hall's main walking line, and the
    // distance along it from its west end.
    const vec2 hallPath[${route.length}] = vec2[${route.length}](${path});
    vec2 hallRoute(vec2 p) {
      vec2 best = vec2(1e3, 0.);
      float run = 0.;
      for (int i = 0; i < ${route.length - 1}; i++) {
        vec2 a = hallPath[i], ab = hallPath[i + 1] - a;
        float len = length(ab), t = clamp(dot(p - a, ab) / (len * len), 0., 1.);
        float d = length(p - a - ab * t);
        if (d < best.x) best = vec2(d, run + t * len);
        run += len;
      }
      return best;
    }
  `, uniforms, /* glsl */`
    reflectedLight.indirectDiffuse += material.diffuseContribution * hallPool * (1. - .8 * hallContact);
    #ifdef IRON_PROBE
    // The polish reads the room's probe again, its own way. The box's roof
    // is brought down to the lamps' plane (5.48 m), so each fitting's image
    // lands under the fitting, where the streaks draw it, not 1.8 times
    // further out as a stray dash. Three taps up the view's vertical plane,
    // no further apart than their lobe, draw every image out towards the
    // viewer as one continuous smear, as on honed terrazzo. A lamp's image
    // is held to a soft glow (the streaks carry the fittings), and grazing
    // reflectance is held down as for the streaks. Past the probe's box the
    // shared lookup fills in.
    // The room's probe: the last whose box holds this point (rooms win).
    int prbI = -1;
    float prbW = 0.;
    for (int i = 0; i < 10; i++) {
      if (i >= uProbeCount || uProbeOn < .5 || vUWN.y <= .8) break;
      float w = probeWeight(i, vUWP);
      if (w > 0.) { prbI = i; prbW = w; }
    }
    if (prbI >= 0) {
      vec3 Vw = normalize(cameraPosition - vUWP);
      vec3 Rw = reflect(-Vw, inverseTransformDirection(normal, viewMatrix));
      float rr = material.roughness, rL = clamp(rr + .04, .12, .6);
      float spread = (.05 + .4 * rr) * (1. - .6 * clamp(Rw.y, 0., 1.));
      vec3 prbLo = uProbeMin[prbI], prbHi = vec3(uProbeMax[prbI].x, min(uProbeMax[prbI].y, 5.48), uProbeMax[prbI].z);
      vec3 prbAt = uProbePos[prbI];
      vec4 prm = uProbeParam[prbI];
      float prbGain = uProbeGain * abs(prm.w);
      vec3 polishRad = vec3(0.);
      for (int k = 0; k < 3; k++) {
        float o = float(k) - 1.;
        vec3 R = normalize(Rw + vec3(0., spread * o, 0.));
        R.y = max(R.y, .005);
        vec3 Rs = R + vec3(R.x < 0. ? -1e-5 : 1e-5, 1e-5, R.z < 0. ? -1e-5 : 1e-5);
        vec3 t = max((prbHi - vUWP) / Rs, (prbLo - vUWP) / Rs);
        vec3 dir = normalize(vUWP + R * max(min(min(t.x, t.y), t.z), 0.) - prbAt);
        if (prm.z > .5) dir.x = -dir.x;
        vec3 c = probeSample(prm.xy, dir, rL) * prbGain;
        float L = max(max(c.r, c.g), max(c.b, 1e-4));
        c *= (L < .75 ? L : .75 + .6 * (1. - exp((.75 - L) / .6))) / L;
        polishRad += c * (k == 1 ? .5 : .25);
      }
      polishRad = mix(radiance / max(envMapIntensity, 1e-4), polishRad, prbW);
      vec3 ssD = vec3(0.), msD = vec3(0.), ssM = vec3(0.), msM = vec3(0.);
      computeMultiscattering(material.dfg, material.specularColor, material.specularF90, ssD, msD);
      computeMultiscattering(material.dfg, material.diffuseColor, material.specularF90, ssM, msM);
      vec3 ss = mix(ssD, ssM, material.metalness);
      float ssPk = max(max(ss.r, ss.g), max(ss.b, 1e-4));
      reflectedLight.indirectSpecular += polishRad * envMapIntensity * ss * min(1., .5 / ssPk) - radiance * ss;
    }
    #endif
    reflectedLight.indirectSpecular *= 1. - .85 * hallContact;
    // Polished stone at night keeps its own colour under a gentle sheen;
    // only a thin core under a fitting nears white. The probe's lamps and
    // the streaks share one soft shoulder, so overlapping halos cannot pile
    // up into a glare pool, and the floor stays under the bloom threshold.
    vec3 sheen = reflectedLight.indirectSpecular + hallGlow;
    float sheenPk = max(max(sheen.r, sheen.g), max(sheen.b, 1e-4));
    float sheenTo = sheenPk < .16 ? sheenPk : .16 + .34 * (1. - exp((.16 - sheenPk) / .34));
    reflectedLight.indirectSpecular = sheen * (sheenTo / sheenPk);
    // Overhead lights are hidden from the floor under a bench or desk. The
    // point lamps that stand in for the linear fittings would leave round
    // blobs in the polish; the probe and the streaks above carry those
    // reflections instead.
    reflectedLight.directSpecular *= .1 * (1. - .95 * hallContact);
  `);
  m.userData.hallFloor = uniforms;
  // The polish streaks the probe itself (above), so the shared lookup it
  // replaces stays a single tap; set before the material first compiles
  // (SceneProbes reads it there).
  m.userData.probeStreak = false;
  // Reflections only where the floor sets ssrK (its up-facing polish).
  return ssrSurface(m, { strength: 0 });
}

// Analytic reflections. A ray direction is in horizontal metres per metre
// of elevation, measured from the wet deck; lobe is the film's blur in
// radians, which draws an image out up its height (along the view) and
// about a third as much across. Images are blurred, never cut: a band is
// a smoothstep over the blur plus the pixel's footprint.
const reflections = /* glsl */`
  uniform sampler2D stationSigns;
  float soft(float d, float hw, float b) {
    return 1. - smoothstep(hw - b, hw + b, abs(d));
  }
  // An illuminated face at x = centre.x: the front face's poster rectangle.
  vec3 poster(vec2 p, vec2 ray, vec2 centre, vec4 front, vec4 back, float lobe, float aa) {
    if (abs(ray.x) < .001) return vec3(0.);
    float side = -sign(ray.x);
    float h = (centre.x + side * .23 - p.x) / ray.x;
    if (h <= 0.) return vec3(0.);
    float rl = length(ray);
    float bV = (h * (rl + 1. / rl) * lobe + aa) / 2.51, bU = (h * sqrt(1. + rl * rl) * lobe * .35 + aa) / 1.34;
    vec2 uv = vec2(side * (centre.y - p.y - ray.y * h) / 1.34 + .5, (h - .325) / 2.51);
    float coverage = soft(uv.x - .5, .5, bU + .01) * soft(uv.y - .5, .5, bV + .01);
    if (coverage <= 0.) return vec3(0.);
    vec4 cell = side > 0. ? front : back;
    // The print blurs across by the mip, up and down by three taps.
    vec2 c = clamp(uv, .02, .98);
    float lod = clamp(log2(max(bU * 256., 1.)) + 1., 1., 7.), s = min(bV * .7, .3);
    vec3 reflected = (textureLod(stationSigns, cell.xy + vec2(c.x, clamp(c.y - s, .02, .98)) * cell.zw, lod).rgb
      + 2. * textureLod(stationSigns, cell.xy + c * cell.zw, lod).rgb
      + textureLod(stationSigns, cell.xy + vec2(c.x, clamp(c.y + s, .02, .98)) * cell.zw, lod).rgb) * .25;
    return reflected * coverage;
  }
  // A small lamp at lamp.y above the deck: its image is drawn out along the
  // view and stays narrow across; the peak falls as it spreads.
  float lampImage(vec2 p, vec2 ray, vec3 lamp, float size, float lobe) {
    float rl = max(length(ray), 1e-3);
    vec2 dirV = ray / rl, q = p + ray * lamp.y - lamp.xz;
    float a = dot(q, dirV), c = q.x * dirV.y - q.y * dirV.x;
    float sa = size + lamp.y * (1. + rl * rl) * lobe, sc = size + lamp.y * sqrt(1. + rl * rl) * lobe * .35;
    return size * size / (sa * sc) * exp(-.5 * (a * a / (sa * sa) + c * c / (sc * sc)));
  }
  float stripe(float y, float height, float width) {
    return 1. - smoothstep(width * .28, width, abs(y - height));
  }
`;

// Both the reflected quads and the steel cases use these placements and
// the same two-sided advert assignment. Each entrance has a different bill.
export function quayAds(s) {
  // Poster cells of the street atlas (STREET_ADS in tideway.js), front then back.
  return [[s*12.1,-15.85,s>0?10:13,s>0?1:5], [s*5,-14.3,s>0?4:1,s>0?0:2]];
}

// The tram platform is raised to 0.25 m for near-level boarding, 5 cm below
// the car floors. It is level along both cars and 1 m past their outer
// ends, and falls at 1 in 12 to the forecourts past the ends, to the
// dropped crossing between the cars and to a strip along the hall frontage
// that keeps the door drains at ground level. Its edge stands 9 cm from
// the car bodies. Everything on the platform stands on stopFloor.
export const STOP = { top: 0.25, back: 10.6, edge: 20.16, end: 21.15, crossing: 1.05, run: 3 };
export function stopFloor(x, z) {
  const { top, back, edge, end, crossing, run } = STOP, ax = Math.abs(x);
  if (z < back || z > edge || ax > end + run) return 0;
  const cross = Math.hypot(Math.max(ax - crossing, 0), edge - z);
  return top * Math.min(1, Math.max(0, Math.min(z - back, end + run - ax, cross) / run));
}
// Detail for fittings on the raised platform: the same calls, dy higher.
// Every detail call ends in add, so lifting there lifts them all.
export function raiseDetail(d, dy) {
  const raised = Object.create(d);
  raised.add = (g, ...rest) => d.add(g.translate(0, dy, 0), ...rest);
  return raised;
}
// The precast edge units: grimy concrete that stays dull in the rain, so
// the nosing reads as worn stone instead of glittering.
export function edgeStone(level) {
  return finish(level, 'concrete', 'edgeStone', 'roughnessFactor = clamp(roughnessFactor, .35, .6);');
}
// Where the end ramps meet the street level.
const STOP_END = (STOP.end + STOP.run).toFixed(2);
const stopGlsl = /* glsl */`
  float stopFloor(vec2 p) {
    float ax = abs(p.x);
    if (p.y < ${STOP.back.toFixed(2)} || p.y > ${STOP.edge.toFixed(2)} || ax > ${STOP_END}) return 0.;
    float cross = length(vec2(max(ax - ${STOP.crossing.toFixed(2)}, 0.), ${STOP.edge.toFixed(2)} - p.y));
    return ${STOP.top.toFixed(2)} * clamp(min(min(p.y - ${STOP.back.toFixed(2)}, ${STOP_END} - ax), cross) / ${STOP.run.toFixed(1)}, 0., 1.);
  }
  // Platform edge tactile (DfT, on-street): buff modules 400 mm square in a
  // strip 400 mm deep, set back 500 mm from the platform edge. Each module
  // carries three columns of six rows of lozenges 83 x 45 mm, 6 mm high,
  // long side along the edge: columns 133 mm apart, rows 67 mm apart, and
  // alternate rows offset by half a column. Each is a low flat-topped bar:
  // a crown about 64 x 30 mm on a shoulder that rises 6 mm over 7 mm, so
  // only a thin rim tilts the light and the pattern reads low, with grit
  // and grime packed round the feet and the crowns worn a little paler.
  // q is metres along the strip and back from its front edge; the module
  // joint comes back in w. With distance the relief settles to its mean.
  vec4 lozenge(vec2 q, float depth, float px, inout vec3 nW) {
    float row = floor(q.y / .06667), shift = .5 * mod(row, 2.);
    vec2 id = vec2(floor(q.x / .13333 + shift), row);
    vec2 l = vec2(fract(q.x / .13333 + shift) - .5, fract(q.y / .06667) - .5) * vec2(.13333, .06667);
    // Distance from the bar's 38 mm spine.
    vec2 sp = vec2(max(abs(l.x) - .019, 0.), l.y);
    float r = length(sp), aa = max(px, .001);
    float body = 1. - smoothstep(.0225 - .5 * aa, .0225 + .5 * aa, r);
    float crown = 1. - smoothstep(.0155 - .5 * aa, .0155 + .5 * aa, r);
    float far = smoothstep(.0045, .013, px);
    vec2 g = vec2(sign(l.x) * sp.x, sp.y) / max(r, 1e-4);
    float slope = .35 * body * (1. - crown) * (1. - far);
    nW = normalize(vec3(g.x * slope, 1., g.y * slope));
    float wear = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
    vec3 slab = vec3(.45, .38, .23);
    vec3 col = mix(slab * .97, vec3(.5, .43, .27) * (.9 + .2 * wear), crown * (1. - far));
    // Grime packed round each foot, a dark ring 6 mm wide.
    float foot = smoothstep(.019, .0225, r) * (1. - smoothstep(.0225, .029 + px, r));
    col = mix(col, vec3(.15, .125, .08), .45 * foot * (1. - far));
    col = mix(col, slab * .95, far);
    vec2 sj = vec2(abs(fract(q.x / .4 + .5) - .5) * .4, min(q.y, depth - q.y));
    return vec4(col, 1. - smoothstep(.002, .002 + px, min(sj.x, sj.y)));
  }
  // Blister paving at a dropped crossing: flat-topped domes 25 mm across on
  // a 66 mm square grid, in the same buff slabs. The crowns are filtered
  // by the pixel, so with distance they settle to their share of the slab
  // instead of fading out by 2 m.
  vec4 blister(vec2 q, float depth, float px, inout vec3 nW) {
    vec2 l = (fract(q / .0667) - .5) * .0667;
    float r = length(l), aw = max(px, .001);
    float dome = 1. - smoothstep(.0125 - .5 * aw, .0125 + .5 * aw, r);
    float flank = smoothstep(.009, .011, r) * (1. - smoothstep(.0125, .0125 + aw, r)) * (1. - smoothstep(.006, .016, px));
    nW = normalize(vec3(l / max(r, 1e-4) * flank * .8, 1.).xzy);
    vec3 col = mix(vec3(.584, .445, .195), vec3(.687, .571, .323), dome);
    col = mix(col, vec3(.147, .109, .051), .2 * (1. - dome) * (1. - smoothstep(.0125, .0165 + aw, r)));
    vec2 sj = vec2(abs(fract(q.x / .4 + .5) - .5) * .4, min(q.y, depth - q.y));
    return vec4(col, 1. - smoothstep(.002, .002 + px, min(sj.x, sj.y)));
  }
`;

// Raindrops on standing water: a third of the 4-5 cm cells is struck at a
// time, and each ring spreads to 1-4 cm across and fades in 0.4 s. Returns
// the water's xz tilt, and in z how much of the ringing is too fine for
// the pixel and goes to roughness instead.
const rainGlsl = /* glsl */`
  float rainHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 deckRain(vec2 p, float t, float fp) {
    vec3 acc = vec3(0.);
    for (int k = 0; k < 2; k++) {
      float scale = k == 0 ? 21. : 27.;
      float keep = 1. - smoothstep(.035, .07, fp * scale);
      acc.z += .5 * (1. - keep);
      if (keep <= 0.) continue;
      vec2 q = p * scale + float(k) * 7.31, c = floor(q), d = fract(q) - .25 - .5 * vec2(rainHash(c + 3.1), rainHash(c + 7.7));
      float ph = fract(t * 2.5 + rainHash(c)), r = length(d), front = ph * .42;
      float w = sin((r - front) * 70.) * (1. - smoothstep(.02, .09, abs(r - front))) * (1. - ph) * step(rainHash(c + 5.3), .34) * keep;
      acc.xy += (r > 1e-4 ? d / r : vec2(0.)) * w;
    }
    return acc;
  }
`;

// The footway boarding kerb for the west car runs x -20.96 to -4.24 with
// its ramps (BOARD in TidewayStreet); no yellow lines run along it.
const BOARD_ENDS = [-20.96, -4.24];
const BOARD_MID = ((BOARD_ENDS[0] + BOARD_ENDS[1]) / 2).toFixed(2), BOARD_HALF = ((BOARD_ENDS[1] - BOARD_ENDS[0]) / 2).toFixed(2);
// The sett channel in front of the footway kerb begins at z 22.695.
const KERB_CHANNEL = '22.695';
// Pieces of the tramway asphalt, in metres: a box's signed distance, an
// antialiased line of half width hw, and a cast-iron cover set flush. q is
// metres from the cover's centre and lid the signed distance to the lid's
// edge. Raised studs on a 40 mm grid turned 45 degrees are worn bright on
// top with grit between, inside a plain rim; a dark joint rings the lid and
// a round lid has two lifting keyholes `keys` either side. Returns colour,
// and in w how much is bright worn crown; the world normal tilts on the
// stud flanks.
const roadGlsl = /* glsl */`
  float roadBox(vec2 q, vec2 h) {
    vec2 e = abs(q) - h;
    return max(e.x, e.y);
  }
  float roadLine(float d, float hw, float px) {
    return 1. - smoothstep(hw - .5 * px, hw + .5 * px, abs(d));
  }
  vec4 ironCover(vec2 q, float lid, float keys, float px, inout vec3 nW) {
    float fade = 1. - smoothstep(.005, .018, px);
    vec2 l = fract(mat2(.7071, .7071, -.7071, .7071) * q / .04) - .5;
    float s = max(abs(l.x), abs(l.y));
    float top = 1. - smoothstep(.26, .3, s), flank = smoothstep(.26, .3, s) * (1. - smoothstep(.38, .42, s));
    vec2 dir = mat2(.7071, -.7071, .7071, .7071) * (abs(l.x) > abs(l.y) ? vec2(sign(l.x), 0.) : vec2(0., sign(l.y)));
    float field = 1. - smoothstep(-.03 - px, -.03 + px, lid);
    nW = normalize(vec3(dir.x, 0., dir.y) * flank * field * fade * .8 + vec3(0., 1., 0.));
    float crown = mix(.8, mix(.45, top, fade), field);
    vec2 k = vec2(abs(q.x) - keys, q.y);
    float hole = keys > 0. ? (1. - smoothstep(.022 - px, .022 + px, abs(k.x))) * (1. - smoothstep(.008 - px, .008 + px, abs(k.y))) : 0.;
    float dark = max(1. - smoothstep(.004, .004 + px, abs(lid)), hole);
    vec3 col = mix(mix(vec3(.03, .028, .026), vec3(.15, .14, .13), crown), vec3(.012), dark);
    return vec4(col, crown * (1. - dark));
  }
`;

// One free-standing totem on the platform: the ferry information board on
// the west half, clear of the door zone, as [x, z, front, back] ad cells.
// Its back carries the stop's own name panel (TidewayStreet stopFurniture).
// Ads go in the shelter ends instead.
export function tramAds(s) {
  return s < 0 ? [[-15.35, 16.6, 10, 1]] : [];
}

// A ticket island on each half of the platform (TidewayStreet
// stopFurniture), standing in the footprint of the old inner totems.
export function ticketIslands(s) {
  return [[s * 9.55, 15.5]];
}

function reflectAds(sign, placements) {
  const { width, height } = sign.map.image;
  const cell = id => {
    const [x,y,w,h] = sign.cells['ad'+id];
    return `vec4(${x/width}, ${1-(y+h)/height}, ${w/width}, ${h/height})`;
  };
  return [-1,1].flatMap(placements).map(([x,z,a,b]) =>
    `glow += posterGain * poster(p, ray, vec2(${x.toFixed(2)}, ${z.toFixed(2)}), ${cell(a)}, ${cell(b)}, lobe, aa);`
  ).join('\n');
}

// Oil under each parked car's engine (by the gable when nosed in, at the
// bay's outer end when reversed in) and an older drip in each empty bay:
// world x, z, radius and strength. The wheel tracks run either side of
// each bay's middle. Each forecourt has its own bays (TidewayCars).
const BAYS = Object.fromEntries([1, -1].map(s => [s, PARKING.bays[s].map(([a, b], i) =>
  ({ mid: (a + b) / 2, empty: !FORECOURT_CARS.some(c => c.s === s && c.bay === i) }))]));
const OIL = [
  ...FORECOURT_CARS.map(c => [c.s * (PARKING.wall + (c.nose ? 1.3 : 4.1)), c.z, .55, .9]),
  ...[1, -1].flatMap(s => BAYS[s].filter(b => b.empty).map(b => [s * (PARKING.wall + 2.7), b.mid + .3 * s, .4, .4])),
];
const oilGlsl = `const vec4 forecourtOil[${OIL.length}] = vec4[${OIL.length}](${OIL.map(o => `vec4(${o.map(v => v.toFixed(2)).join(', ')})`).join(', ')});\n`;
// Distance to the nearest wheel track on one side, fainter in empty bays,
// and the stretch of gable its bays cover.
const bayTrack = s => BAYS[s].map(b => `abs(abs(v - ${b.mid.toFixed(2)}) - .78)${b.empty ? ' + .04' : ''}`).reduce((a, t) => `min(${a}, ${t})`);
const bayReach = s => { const z = PARKING.bays[s].flat(); return `vec2(${(Math.min(...z) - .15).toFixed(2)}, ${(Math.max(...z) + .15).toFixed(2)})`; };

// The outdoor deck: tram road, raised stop, footway, forecourts, quay and
// the gantry top, under one wet rule. Rain darkens every surface and
// leaves a film whose roughness runs from about 0.34 on the crowns to 0.16
// in the hollows; water stands as still pools with rain rings in the
// hollows, joints, ruts and by the drains. The scene probes and the
// lamps' own highlights give the reflections. Only lit things the probes
// place badly (the tram saloons and lamps, the totem posters, the ferry)
// are added here, blurred by the same film. References: Market Street,
// Manchester, in rain; Dundee and the Albert Dock at night.
export function platform(level, key, sign) {
  // The shared pass's puddles follow a 95 m noise: they glazed one
  // forecourt and left the other dry. The deck lays its own water.
  const pu = level.mats.get(key).userData.unify ?? {};
  const uUni = { value: [pu.grime ?? .3, pu.wet ?? .7, 0, pu.rmin ?? .38] };
  const m = finish(level, key, 'platform', /* glsl */`
    vec2 deck = vUWP.xz;
    vec2 deckDx = dFdx(deck), deckDy = dFdy(deck), deckFw = abs(deckDx) + abs(deckDy);
    float px = max(deckFw.x, deckFw.y);
    vec2 joint = deck / vec2(1.44, .9);
    vec2 gap = abs(fract(joint + .5) - .5);
    vec2 mask = smoothstep(vec2(0.), clamp(fwidth(joint), .002, .15) + .009, gap);
    vec4 pits = texture2D(uNoise, deck * .36);
    // The water table: a 6.7 m noise with shores wandering on a 0.2 m one.
    // It, the rain rings and the normal's footprint are read before the
    // surfaces branch.
    float lie = textureGrad(uNoise, deck * .15 + .41, deckDx * .15, deckDy * .15).b * .86
      + textureGrad(uNoise, deck * .3 + .13, deckDx * .3, deckDy * .3).g * .14;
    float lieW = fwidth(lie) + .004, lieM = fwidth(lie) / max(px, 1e-4);
    // Rain rings on standing water, and a slow wind swell 0.3-0.5 m long
    // that tilts it by up to 0.006, so the mirror image wobbles but holds.
    vec3 ripple = uRain > 0. ? deckRain(deck, uTime, sqrt(max(dot(deckDx, deckDx), dot(deckDy, deckDy)))) * vec3(uRain * .2, uRain * .2, uRain) : vec3(0.);
    vec2 windQ = deck * .6 + uTime * vec2(.04, .025), windR = deck * 1.1 - uTime * vec2(.03, .05) + .5;
    vec4 wq = textureGrad(uNoise, windQ, deckDx * .6, deckDy * .6), wr = textureGrad(uNoise, windR, deckDx * 1.1, deckDy * 1.1);
    vec2 wind = (vec2(wq.r + wr.b, wq.b + wr.r) - 1.) * .02;
    // Specular anti-aliasing: the normal's change across the pixel, and
    // the relief the normal map's mips have averaged away (Toksvig), both
    // widen the highlight instead of letting it fizz.
    vec3 dn = fwidth(normal);
    float normalAA = min(.18, 2. * dot(dn, dn));
    #ifdef USE_NORMALMAP_TANGENTSPACE
      float nmLen = length(texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.);
      normalAA = min(.25, normalAA + min(.08, .5 * dot(normalScale, normalScale) * clamp((1. - nmLen) / max(nmLen, .05), 0., 1.)));
    #endif
    // Each surface sets its water table, water forced by drains and
    // channels, water held in joints and gaps, the film's mean roughness,
    // how much darker it soaks beyond the shared film, how much of it is
    // non-porous and how much is under cover. Iron and steel tops (lidK)
    // shed water; lidCrown is their worn, rougher share.
    float waterLevel = 2., wetSpot = 0., seam = 0., filmR = .23, soak = .86, sealed = 0., cover = 0.;
    float lidK = 0., lidCrown = 0., onRoad = 0., carSide = 0., poolK = 0., gateK = 0.;
    // How far the film fills the surface's own relief (smooth paint).
    float fill = 0.;
    bool foot = deck.y > 22.9 && abs(deck.x) < 33.3;
    float stopX = abs(deck.x);
    bool stop = !foot && deck.y > 10. && stopX < ${STOP_END};
    float road = foot ? 0. : step(stop ? ${STOP.edge.toFixed(2)} : 19.95, deck.y) * step(stopX, 33.3);
    // The forecourt concrete runs on past the hall's quay end to z -13.
    bool gate = road < .5 && !foot && abs(deck.x) < 40. && (abs(deck.x) > 30. || (abs(deck.x) > 20. && deck.y > -13. && deck.y < 10.));
    if ((gate || foot || road > .5 || (abs(deck.x) <= 30. && abs(deck.y) >= 10.)) && vUWN.y > .8 && uUnifyMode < 1.5) {
      // The platform is paved. The tramway beyond its edge is asphalt with
      // a darker, smoother wearing course. Past the raised stop's end ramps
      // the old painted edge line still marks where it begins.
      float paving = road < .5 && !gate && deck.y > 13. && deck.y < 19.95 ? min(mask.x, mask.y) : 1.;
      if (!gate) diffuseColor.rgb *= (.53 + .47 * paving) * mix(.84 + .31 * pits.b, .5 + .08 * pits.b, road);
      if (gate) {
        // Forecourts: broom-finished concrete cast in bays and laid to fall
        // to a slot drain along the lobby kerb and to two gullies past the
        // parking bays (painted by TidewayCars against the hall gable). A
        // flush granite kerb keeps a 2 m footway along the lobby front.
        // Oil drips under the parked engines, tyre polish runs into each
        // bay, a reinstated trench and a newer slab break the casting, and
        // each bay was cast from its own batch. u runs out from the hall
        // gable, v along it; both forecourts share the plan.
        float side = sign(deck.x), u = abs(deck.x) - ${PARKING.wall.toFixed(2)}, v = deck.y, av = abs(v);
        float band = u < 5.1 ? 0. : u < 7.85 ? 1. : u < 10.35 ? 2. : 3.;
        vec2 slabId = vec2(band + side * 7., floor(v * .25 + .5));
        float h = uHash(slabId), h2 = uHash(slabId + 4.2);
        vec2 bk = vec2(3.5, .35);
        float broom = textureGrad(uNoise, vec2(v, u) * bk + h * 7., deckDx.yx * bk, deckDy.yx * bk).a;
        float grain = textureGrad(uNoise, deck * 6.1, deckDx * 6.1, deckDy * 6.1).g;
        vec3 tone = vec3(.84 + .3 * h) * (.93 + .14 * broom) * mix(vec3(1.), vec3(1.04, 1., .93), h2);
        // The flush granite kerb, 250 mm wide in 900 mm lengths.
        float kerbD = abs(u - 10.475) - .125;
        float kerb = 1. - smoothstep(-.5 * px, .5 * px, kerbD);
        tone = mix(tone, vec3(.6, .61, .68) * (.7 + .6 * grain), kerb);
        // Sealed saw cuts between the bays and the kerb lengths.
        float cutD = min(min(abs(u - 5.1), abs(u - 7.85)), abs(fract(v * .25 + .5) - .5) * 4.);
        cutD = min(min(cutD, abs(kerbD)), mix(9., abs(fract(v / .9 + .5) - .5) * .9, kerb));
        // East: a trench reinstated in asphalt across the aisle. West: one
        // newer, paler slab.
        vec2 pq = side > 0. ? vec2(u - 8.95, v + 2.6) : vec2(u - 6.5, v + 6.2);
        float patchD = roadBox(pq, side > 0. ? vec2(1.1, .32) : vec2(.68, .52));
        float patchK = 1. - smoothstep(-.5 * px, .5 * px, patchD);
        tone = mix(tone, side > 0. ? vec3(.28) * (.85 + .3 * grain) : vec3(1.15, 1.13, 1.08) * (.95 + .1 * broom), patchK);
        float bitumen = side > 0. ? 1. - smoothstep(.025, .025 + px, abs(patchD)) : 0.;
        cutD = min(cutD, side > 0. ? 9. : abs(patchD));
        // Oil under each parked car's engine and an older drip in the empty bay.
        float oilN = textureGrad(uNoise, deck * 1.9, deckDx * 1.9, deckDy * 1.9).r;
        float oil = 0.;
        for (int i = 0; i < ${OIL.length}; i++) {
          vec4 o = forecourtOil[i];
          float d = length((deck - o.xy) / vec2(1., 1.3)) + (oilN - .5) * .6 * o.z;
          oil = max(oil, (1. - smoothstep(.1 * o.z, o.z, d)) * o.w);
        }
        // Tyre polish along the wheel tracks into the bays, faint in the empty one.
        float tyreN = textureGrad(uNoise, vec2(u * .5, v * 3.), vec2(deckDx.x * .5, deckDx.y * 3.), vec2(deckDy.x * .5, deckDy.y * 3.)).r;
        float track = side > 0. ? ${bayTrack(1)} : ${bayTrack(-1)};
        vec2 reach = side > 0. ? ${bayReach(1)} : ${bayReach(-1)};
        float tyre = (1. - smoothstep(.05, .14 + px, track)) * smoothstep(.7, 1.8, u) * (1. - smoothstep(6.5, 9.5, u)) * step(reach.x, v) * step(v, reach.y) * smoothstep(.3, .7, tyreN);
        tone *= (1. - .6 * oil) * (1. - .2 * tyre) * (1. - .6 * bitumen);
        float cut = 1. - smoothstep(.004, .004 + px, cutD);
        tone *= 1. - .55 * cut;
        diffuseColor.rgb *= tone;
        // A heelguard slot drain on the lobby kerb: 8 mm slots at 30 mm.
        float fine = 1. - smoothstep(.004, .015, px);
        float slotD = abs(u - 10.22) - .08, slotK = 1. - smoothstep(-.5 * px, .5 * px, slotD);
        float open = mix(.27, 1. - smoothstep(.004 - .5 * px, .004 + .5 * px, abs(fract(v / .03 + .5) - .5) * .03), fine) * (1. - smoothstep(-.06, -.05, slotD));
        // Cast-iron gullies 450 mm square past the bays, slotted along the fall.
        vec2 gq = vec2(u - 5.5, av - 5.);
        float gBox = roadBox(gq, vec2(.23)), gK = 1. - smoothstep(-.5 * px, .5 * px, gBox);
        float gSlot = mix(.43, 1. - smoothstep(.009 - .5 * px, .009 + .5 * px, abs(fract(gq.x / .042 + .5) - .5) * .042), fine) * (1. - smoothstep(-.04, -.03, gBox));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.15, .15, .14), vec3(.005), open), slotK);
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.045, .042, .04), vec3(.004), gSlot), gK);
        metalnessFactor = mix(metalnessFactor, .7 * (1. - open), slotK);
        lidK = max(slotK, gK);
        lidCrown = .6;
        // Water: a sheet runs to the slot drain over the last 0.7 m, with
        // rills across the aisle before it; a pool stands round each gully.
        wetSpot = (1. - smoothstep(.05, .7, 10.14 - u)) * step(u, 10.14);
        wetSpot = max(wetSpot, 1. - smoothstep(.3, 1.1, length(gq) + (lie - .5) * .8));
        vec2 rk = vec2(1.7, .21);
        float rill = smoothstep(.62, .8, textureGrad(uNoise, vec2(v, u) * rk + .3, deckDx.yx * rk, deckDy.yx * rk).a) * smoothstep(7.4, 9.6, u) * step(u, 10.1);
        seam = max(cut, rill);
        waterLevel = .83;
        soak = .95;
        filmR = .25 - .05 * kerb - .11 * oil - .05 * tyre - .05 * patchK * step(0., side);
        sealed = max(max(.4 * kerb, oil * .6), bitumen);
      }
      if (!gate && !foot && road < .5 && deck.y > 10.) {
        // The raised stop is laid to fall to the slot drain along z 13.84:
        // water stands only in a few dished slabs, in the joints and by the
        // drain. The shelter roof keeps the paving under it damp.
        waterLevel = .86;
        soak = .9;
        seam = 1. - paving;
        if (stop) {
          // Textured concrete flags 400 mm square, laid square to the
          // tactile strip behind the coping. Mid grey and rough when dry:
          // in rain the gloss is the film's and the few pools', not the
          // stone's. Each flag sits a little out of true, so the film on
          // it catches the lamps at its own angle. The 3 mm joints are
          // box-filtered, so far off they grey the paving a little
          // instead of drawing a grid.
          vec2 fq = vec2(stopX - ${STOP.crossing.toFixed(2)}, 19.26 - deck.y) / .4;
          vec2 fe = abs(fract(fq + .5) - .5) * .4, fp = max(vec2(px), 1e-4);
          vec2 fo = max(vec2(0.), min(fe + .5 * fp, .0015) - max(fe - .5 * fp, -.0015)) / fp;
          float fj = max(fo.x, fo.y);
          float fh = uHash(floor(fq) + vec2(step(deck.x, 0.) * 31., 2.3)), fh2 = uHash(floor(fq) + 9.7);
          float fg = textureGrad(uNoise, deck * 4.3 + .7, deckDx * 4.3, deckDy * 4.3).g;
          float fs = textureGrad(uNoise, deck * 23. + .2, deckDx * 23., deckDy * 23.).r;
          vec3 flag = vec3(.25, .245, .235) * (.86 + .26 * fh) * (.9 + .2 * fg) * (.92 + .16 * fs);
          // Soaked concrete is dark: the lanterns' pools read in the film's
          // highlights and reflections, not as a pale lit floor.
          diffuseColor.rgb = mix(flag * mix(1., .32, smoothstep(.15, .5, uWet)), vec3(.03), fj);
          roughnessFactor = .8;
          metalnessFactor = 0.;
          vec2 rock = (vec2(fh, fh2) - .5) * .024;
          normal = normalize(mix(normal, nonPerturbedNormal, .6) + (viewMatrix * vec4(rock.x, 0., rock.y, 0.)).xyz);
          seam = .6 * fj;
          filmR = .22 + .08 * fh2;
        }
        wetSpot = (1. - smoothstep(.1, .5, abs(deck.y - 13.84))) * (1. - smoothstep(20.8, 21.4, abs(deck.x)));
        cover = (1. - smoothstep(3., 3.9, abs(deck.x))) * (1. - smoothstep(1.5, 2.3, abs(deck.y - 15.1)));
      }
      if (!gate && deck.y < -10.) {
        // Quay: asphalt out to z -17, then the timber deck to the cope. The
        // quay drains by the deck at x 10-18 on each side. The promenade
        // deck roofs |x| < 10, z -22.75 to -17.25; rain blows in under its edges.
        waterLevel = .76;
        wetSpot = (1. - smoothstep(.12, .6, abs(deck.y + 17.39))) * (1. - smoothstep(4.1, 4.5, abs(abs(deck.x) - 14.)));
        cover = (1. - smoothstep(9.2, 10.4, abs(deck.x))) * smoothstep(-23.5, -22.1, deck.y) * (1. - smoothstep(-17.9, -16.5, deck.y));
        if (deck.y < -17. && abs(deck.x) < 28.5) {
          // Wet timber: darker, glossy boards, water held in the gaps and
          // splits (the scan's dark lines). Boards shed water through the
          // gaps, so only a few cupped ones hold a pool.
          #ifdef USE_MAP
            float lum = dot(texture2D(map, vMapUv).rgb, vec3(.2126, .7152, .0722));
            float mean = dot(textureLod(map, vMapUv, 9.).rgb, vec3(.2126, .7152, .0722));
            seam = 1. - smoothstep(.35, .7, lum / max(mean, 1e-3));
          #endif
          waterLevel = .9;
          wetSpot = 0.;
          filmR = .22;
          soak = .78;
        }
        if (vUWP.y > 2.5) {
          // The gantry deck: painted steel plate laid flat, open to the rain.
          // Water lies along both fascia edges and in a few shallow dents;
          // the grey paint is worn to steel along the walking line.
          float worn = smoothstep(.55, .8, pits.g) * (1. - smoothstep(.6, 1.6, abs(deck.y + 20.)));
          diffuseColor.rgb = mix(vec3(.13, .14, .145) * (.85 + .3 * pits.b), diffuseColor.rgb * .7, worn);
          metalnessFactor *= mix(.1, 1., worn);
          cover = 0.;
          seam = 0.;
          waterLevel = .86;
          wetSpot = 1. - smoothstep(.15, .45, 2.75 - abs(deck.y + 20.));
          // On smooth paint the film lies level over the plate's texture,
          // so the deck mirrors the strip lights and signs instead of
          // reading as matte grey.
          filmR = .18;
          fill = .8;
          soak = .9;
        }
      }
      if (road > .5) {
        // Tramway asphalt in street metres. Pale chippings show where the
        // surface has worn, buses polish two wheel paths outside the rails,
        // patches and a service trench have been relaid, every saw cut and
        // crack is sealed with bitumen, two iron covers sit flush and the
        // lines are worn to a ghost. The detail varies the tone about its
        // mean; only the rain below darkens the road as a whole.
        float px = max(deckFw.x, deckFw.y);
        vec3 nW = vec3(0., 1., 0.);
        // Pale stones and dark voids in equal share average away with distance.
        float chip = textureGrad(uNoise, deck * 7.3 + .21, deckDx * 7.3, deckDy * 7.3).g;
        float chips = .3 * smoothstep(.64, .76, chip) - .3 * (1. - smoothstep(.24, .36, chip));
        vec2 wk = vec2(.05, .3);
        float wander = textureGrad(uNoise, deck * wk + .7, deckDx * wk, deckDy * wk).b;
        float path = stripe(abs(deck.y - 21.5), 1. + .12 * (wander - .5), .36);
        // Patches: about half of each 4.2 m run of road has one, and the
        // gas trench crosses the road just west of the crossing.
        float pc = floor(deck.x / 4.2);
        vec2 pq = deck - vec2((pc + .5 + .38 * (uHash(vec2(pc, 4.7)) - .5)) * 4.2, mix(20.7, 22.35, uHash(vec2(pc, 5.9))));
        float patchD = uHash(vec2(pc, 3.1)) < .45 ? roadBox(pq, vec2(.4 + .8 * uHash(vec2(pc, 6.3)), .3 + .35 * uHash(vec2(pc, 7.7)))) : 9.;
        float trench = roadBox(deck - vec2(-2.68, 21.56), vec2(.28, 1.4)), cut = min(patchD, trench);
        float relaid = 1. - smoothstep(-px, px, cut), newer = trench < .05 ? 1. : step(uHash(vec2(pc, 8.9)), .5);
        float tone = (1. + chips * mix(1., .35, relaid * newer)) * mix(1., mix(1.24, .78, newer), relaid);
        tone *= 1. - path * (.14 + .14 * uWet);
        // Bitumen overbanding: on every cut, round the covers, and on cracks
        // in a few areas. A crack is the noise's middle contour; dividing by
        // its gradient keeps the band 3 cm wide in metres.
        // The valve sits in the reinstated service trench. At x = -1
        // its frame would run underneath the cast gully beside the kerb.
        vec2 mq = deck - vec2(2.55, 21.5), vq = deck - vec2(-2.68, 22.47);
        float frame = min(roadBox(mq, vec2(.38)), roadBox(vq, vec2(.19, .14)));
        float seal = 1. - smoothstep(.03, .03 + px, abs(cut));
        seal = max(seal, 1. - smoothstep(.035, .035 + px, frame));
        vec2 ck = vec2(.55, .8), cq = deck * ck + .37, cdx = deckDx * ck, cdy = deckDy * ck;
        float c0 = textureGrad(uNoise, cq, cdx, cdy).r;
        vec2 grad = vec2(textureGrad(uNoise, cq + vec2(.004, 0.), cdx, cdy).r - c0, textureGrad(uNoise, cq + vec2(0., .004), cdx, cdy).r - c0) * ck / .004;
        float crackD = abs(c0 - .5) / max(length(grad), .05);
        float zone = smoothstep(.6, .72, textureGrad(uNoise, deck * .11 + .19, deckDx * .11, deckDy * .11).b) * (1. - smoothstep(.01, .03, px));
        seal = max(seal, zone * (1. - smoothstep(.015 * zone - .5 * px, .015 * zone + .5 * px, crackD)));
        diffuseColor.rgb *= tone * mix(1., .45, seal);
        roughnessFactor *= (1. - .3 * path) * mix(1., .4, seal);
        normal = normalize(mix(normal, nonPerturbedNormal, seal));
        // Double yellow lines in front of the sett channel, ending in bars
        // where the boarding kerb begins, and dashed white lines either side
        // of the crossing. They flake, wear through in the wheel paths and
        // are missing where the trench was relaid. Chippings show through.
        vec2 fk = vec2(1.3, 2.1);
        float flake = textureGrad(uNoise, deck * fk + .5, deckDx * fk, deckDy * fk).r;
        float off = step(${BOARD_ENDS[0]}, deck.x) * step(deck.x, ${BOARD_ENDS[1]});
        float yellow = max(roadLine(deck.y - 22.615, .0375, px), roadLine(deck.y - 22.465, .0375, px)) * (1. - off);
        yellow = max(yellow, roadLine(abs(deck.x - ${BOARD_MID}) - ${BOARD_HALF} - .1, .0375, px) * roadLine(deck.y - 22.54, .1125, px));
        float dash = roadLine(fract((deck.y - 20.16) / .5) - .5, .3, px / .5) * step(.14, min(abs(deck.y - 20.78), abs(deck.y - 22.22)));
        float white = roadLine(abs(deck.x) - 1.32, .05, px) * dash * step(deck.y, 22.36);
        float wear = smoothstep(.3, .55, flake) * (1. - .45 * path) * (1. - .9 * relaid * newer) * .7;
        vec3 paint = (yellow > white ? vec3(.38, .28, .06) : vec3(.4, .4, .38)) * (1. + 1.5 * chips);
        diffuseColor.rgb = mix(diffuseColor.rgb, paint * mix(1., .7, uWet), max(yellow, white) * wear);
        // In rain the asphalt darkens to about .05. Water lies longest in
        // the wheel ruts and stands in a 0.3 m channel against the kerb
        // setts; the polished wheel paths and the bitumen seals carry a
        // smoother film than the open wearing course.
        onRoad = 1.;
        waterLevel = .7 - .1 * path;
        wetSpot = 1. - smoothstep(.27, .3 + px, ${KERB_CHANNEL} - deck.y);
        filmR = .25 - .07 * path - .08 * seal;
        soak = .5;
        sealed = .5 * seal;
        // The covers: a 600 mm manhole between the rails, a valve box by
        // the kerb. Wet iron is near black with its worn studs catching the
        // light, and it stands a little proud, so water runs off it.
        lidK = 1. - smoothstep(-px, px, frame);
        if (lidK > 0.) {
          bool manhole = roadBox(mq, vec2(.38)) < px;
          vec4 iron = ironCover(manhole ? mq : vq, manhole ? length(mq) - .3 : roadBox(vq, vec2(.15, .1)), manhole ? .19 : 0., px, nW);
          diffuseColor.rgb = mix(diffuseColor.rgb, iron.rgb * mix(1., .35, uWet), lidK);
          lidCrown = iron.w;
          metalnessFactor = mix(metalnessFactor, .55 * iron.w, lidK);
          normal = normalize(mix(normal, (viewMatrix * vec4(nW, 0.)).xyz, lidK));
          sealed = max(sealed, lidK);
        }
      }
      if (stop && deck.y > 19.) {
        // Raised stop: the lozenge warning strip 500 mm back from the
        // platform edge (z 19.26-19.66, behind the edge units), blister paving only where the crossing between
        // the cars drops flush, and the shadow under the edge nosing on the
        // track bed in front.
        float px = max(deckFw.x, deckFw.y), crossing = ${STOP.crossing.toFixed(2)}, stopEdge = ${STOP.edge.toFixed(2)};
        vec3 nW = vec3(0., 1., 0.);
        vec4 tactile = vec4(-1.);
        if (stopX < crossing && deck.y > stopEdge - .8 && deck.y < stopEdge) {
          tactile = blister(vec2(deck.x + 1.2, deck.y - stopEdge + .8), .8, px, nW);
        } else if (stopX > crossing && stopX < ${STOP_END} - .7 && deck.y > 19.26 && deck.y < 19.66) {
          tactile = lozenge(vec2(stopX - crossing, deck.y - 19.26), .4, px, nW);
          nW.x *= sign(deck.x);
        }
        if (tactile.x >= 0.) {
          // Crowns stay a little rough; the valleys and joints hold water.
          // Years of feet and rain leave the buff slabs blotched with grime.
          float tg = textureGrad(uNoise, deck * 2.3 + .4, deckDx * 2.3, deckDy * 2.3).g;
          diffuseColor.rgb = mix(tactile.rgb * (.78 + .34 * tg) * (.88 + .2 * pits.b), vec3(.028, .027, .025), tactile.w);
          roughnessFactor = mix(.72, .55, tactile.w);
          soak = .62;
          seam = tactile.w;
          waterLevel = 2.;
          wetSpot = 0.;
          filmR = .3;
          metalnessFactor = 0.;
          normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);
        }
        float drop = stopFloor(vec2(deck.x, stopEdge - .001)) / ${STOP.top.toFixed(2)};
        if (deck.y > stopEdge) diffuseColor.rgb *= 1. - .55 * drop * (1. - smoothstep(0., .45, deck.y - stopEdge));
      }
      if (foot) {
        // Footway: 600 x 450 mm concrete flags in stretcher bond from the
        // kerb, 4 mm dark joints, one in twenty cracked and a few sunk
        // enough to hold water. Gum is trodden in by the shop doors and
        // cigarette ends lie by the bins. Values are the street's metres.
        float px = max(deckFw.x, deckFw.y);
        vec2 q = vec2(deck.x, deck.y - 23.) / vec2(.6, .45);
        q.x += .5 * mod(floor(q.y), 2.);
        vec2 flag = floor(q), lp = fract(q) * vec2(.6, .45);
        float h1 = uHash(flag + 3.7), h2 = uHash(flag + 9.1), h3 = uHash(flag + 1.3);
        vec2 em = min(lp, vec2(.6, .45) - lp);
        float edge = min(em.x, em.y);
        float joint = 1. - smoothstep(.002, .002 + px, edge);
        vec3 grain = textureGrad(uNoise, deck * 1.7, deckDx * 1.7, deckDy * 1.7).rgb;
        vec3 col = vec3(.215, .215, .202) * (.92 + .16 * h1) * (.88 + .24 * grain.r);
        // Broad trodden stains, and grime gathered along the building line
        // and the kerb where feet seldom scuff it clean.
        // Two scales that never line up, so no stain repeats along the street.
        float stain = mix(textureGrad(uNoise, deck * .21 + .53, deckDx * .21, deckDy * .21).g,
          textureGrad(uNoise, deck * .077 + vec2(.17, .61), deckDx * .077, deckDy * .077).b, .55);
        col *= (.78 + .34 * smoothstep(.2, .8, stain)) * (1. - .2 * smoothstep(25.1, 25.62, deck.y)) * (1. - .12 * (1. - smoothstep(22.95, 23.25, deck.y)));
        col *= mix(.82, 1., smoothstep(.0, .03, edge));
        // A crack runs across the flag from edge to edge.
        if (h2 < .05) {
          vec2 n = vec2(cos(h3 * 6.28), sin(h3 * 6.28));
          float c = abs(dot(lp - vec2(.3, .225), n) + .004 * sin(dot(lp, n.yx) * 47.));
          joint = max(joint, (1. - smoothstep(.0008, .0008 + px, c)) * .8);
        }
        // Gum discs, densest outside the five shop doors.
        vec2 gc = floor(deck / .2);
        float gh = uHash(gc + 5.5), near = 0.;
        for (int i = 0; i < 5; i++) {
          float dx = deck.x - (i == 0 ? -25.95 : i == 1 ? -15.55 : i == 2 ? -6.75 : i == 3 ? 2.25 : 22.95);
          near = max(near, exp(-dx * dx / 2.2));
        }
        vec2 gp = (gc + .25 + .5 * vec2(uHash(gc + 1.1), uHash(gc + 2.2))) * .2;
        float gr = .0075 + .0075 * uHash(gc + 3.3);
        float gum = step(gh, .05 + .45 * near * smoothstep(23.3, 24.2, deck.y)) * (1. - smoothstep(gr - px, gr + px, length(deck - gp)));
        gum *= 1. - smoothstep(gr, gr * 3., px);
        col = mix(col, vec3(.102, .095, .084) * (.8 + .4 * uHash(gc + 4.4)), gum);
        // Cigarette ends within a metre and a half of the two bins.
        vec2 bin = vec2(deck.x < -15. ? -26.6 : -3.6, 25.09);
        vec2 cc = floor(deck / .12);
        float bh = uHash(cc + 7.7);
        if (bh < .35 * (1. - smoothstep(.3, 1.5, length(deck - bin)))) {
          float a = uHash(cc + 8.8) * 6.28;
          vec2 dirB = vec2(cos(a), sin(a)), cp = (cc + .3 + .4 * vec2(uHash(cc + 6.1), uHash(cc + 6.2))) * .12;
          float s = dot(deck - cp, dirB), t = dot(deck - cp, vec2(-dirB.y, dirB.x));
          float butt = (1. - smoothstep(.004 - px, .004 + px, abs(t))) * (1. - smoothstep(.0125 - px, .0125 + px, abs(s)));
          butt *= 1. - smoothstep(.004, .012, px);
          col = mix(col, s > .004 ? vec3(.58, .32, .12) : vec3(.69, .66, .58), butt);
        }
        // A sunk flag holds a pool in its dished middle. Its shore wanders
        // with the noise and stays clear of the joints, so it never fills
        // the flag as a square.
        float sunk = step(h3, .07) * step(.05, h2);
        float dish = textureGrad(uNoise, deck * 1.1 + h1 * 5., deckDx * 1.1, deckDy * 1.1).g;
        float shore = length((lp - vec2(.3, .225)) / vec2(.3, .225)) + .5 * (dish - .5);
        float footPool = sunk * (1. - smoothstep(.5 - px, .68 + px, shore));
        // Lozenge warning strip behind the boarding kerb.
        vec3 nW = vec3(0., 1., 0.);
        if (deck.x > -22.6 && deck.x < -2.6 && deck.y > 23.45 && deck.y < 23.85) {
          vec4 tactile = lozenge(vec2(deck.x, deck.y - 23.45), .4, px, nW);
          float tg = textureGrad(uNoise, deck * 2.3 + .4, deckDx * 2.3, deckDy * 2.3).g;
          col = tactile.rgb * (.78 + .34 * tg) * (.88 + .2 * pits.b);
          joint = tactile.w;
          footPool = 0.;
        }
        // Joints are the flags' own concrete gone darker with wet grit, in
        // places brushed full and nearly flush, never an inked outline;
        // beyond a few metres they average into the flags.
        float grit = textureGrad(uNoise, deck * 7.3 + .2, deckDx * 7.3, deckDy * 7.3).r;
        float filled = smoothstep(.45, .7, grit);
        vec3 jointC = col * mix(.5, .82, filled) * (.9 + .2 * grain.g);
        diffuseColor.rgb = mix(col, jointC, joint * (1. - .55 * smoothstep(.003, .012, px)));
        // Crowns stay a little rough, water stands in the joints and pools.
        roughnessFactor = mix(mix(.72, .55, joint), .5, gum);
        soak = .56;
        seam = joint;
        wetSpot = footPool;
        filmR = .24 + .2 * gum;
        metalnessFactor = 0.;
        // Each flag sits a fraction out of level, so reflections step.
        nW = normalize(nW + (1. - footPool) * vec3(h1 - .5, 0., h2 - .5) * .012);
        normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);
      }
      // One wet rule for the whole deck. The film is smoothest toward the
      // water table, so pools sit in glossier hollows behind a shore 10-20
      // cm wide. Standing water takes the rain rings and a wind ripple and
      // is never quite a mirror; cover leaves the paving damp. Iron and
      // steel tops shed water and keep their own gloss.
      float rain = smoothstep(.15, .5, uWet);
      float hollow = smoothstep(waterLevel - .15, waterLevel, lie);
      // Pools fade out over a wide shore: mirror water, then a glossy
      // margin, then the film, never a cut edge.
      float shore = clamp(.075 * lieM, .006, .05) + .5 * lieW;
      float pool = max(smoothstep(waterLevel - shore - .025, waterLevel + shore, lie), wetSpot) * (1. - lidK) * rain * (1. - cover);
      // The film's gloss varies on a metre scale as well as with the water
      // table, so the wet sheen breaks up instead of banding along the
      // table's 7 m contours.
      float mottle = textureGrad(uNoise, deck * .9 + .27, deckDx * .9, deckDy * .9).g;
      float film = mix(filmR + .03, filmR - .07, hollow) + .05 * (mottle - .5);
      // The forecourt probes cannot place the parked cars, so their pools
      // blur what they show low down (and give back less of it, below).
      vec3 toEye = cameraPosition - vUWP;
      float poolR = gate ? mix(.1, .05, smoothstep(.1, .35, toEye.y / max(length(toEye), 1e-3))) : .04;
      float wetR = mix(mix(film, .08, seam), poolR + .02 * ripple.z, pool);
      wetR = mix(wetR, mix(.12, .28, lidCrown), lidK);
      float wetK = rain * (1. - .5 * cover);
      wetR = mix(wetR, .38, cover);
      diffuseColor.rgb *= mix(1., mix(soak, .8, sealed) * (1. - .12 * hollow), wetK) * mix(1., .62, pool);
      // The water film fills the surface's fine relief: what the normal map
      // averages away within a pixel widens a wet highlight far less than a
      // dry one, so the ground keeps its sheen into the distance.
      normalAA *= 1. - .6 * wetK;
      roughnessFactor = sqrt(pow2(mix(roughnessFactor, wetR, wetK)) + normalAA * (1. - pool) * (1. - fill * wetK));
      normal = normalize(mix(normal, nonPerturbedNormal, fill * wetK));
      metalnessFactor *= 1. - pool;
      vec2 tilt = ripple.xy + wind;
      normal = normalize(mix(normal, (viewMatrix * vec4(normalize(vec3(tilt.x, 1., tilt.y)), 0.)).xyz, pool));
      poolK = pool;
      // Lamp highlights drag into streaks toward the eye on the wet film
      // (deckStreakGGX); iron tops keep a round one.
      // Stretched by about two, not 3.6: the lobe keeps its energy, and a
      // longer one spread each footway lamp's glint too thin to read.
      deckStreak = 1. + 1.2 * wetK * (1. - lidK);
      gateK = gate ? 1. : 0.;
      // Screen-space reflections (Ssr.js) of what the probes cannot place:
      // shopfronts, lamps, the trams and people, blurred by this film's
      // roughness and drawn out along the view on the pass's side. Iron
      // tops and covered paving give back less.
      // The film's own gloss (0.15-0.3 with its metre-scale mottle), still
      // water at 0.03 feathered through the shore, damp covered paving no
      // rougher than 0.3.
      ssrK = wetK * (1. - .5 * lidK) * (1. - .35 * cover) * mix(1.35, 1.9, pool);
      ssrRough = mix(mix(clamp(mix(film, .08, seam), .15, .3), .03 + .02 * ripple.z, pool), mix(.12, .28, lidCrown), lidK);
      ssrRough = mix(ssrRough, .3, cover);
      if (uWet > .15 && uUnifyMode < .5 && !gate && (deck.y > 10. || deck.y < -10.)) {
        // Lit things the probes cannot place, reflected by water's Fresnel
        // and blurred by this film's lobe (as the probe's mip).
        float hEye = max(cameraPosition.y - vUWP.y, .15);
        vec2 ray = (deck - cameraPosition.xz) / hEye;
        float rl = max(length(ray), 1e-3);
        vec2 dirV = ray / rl;
        float fres = .02 + .98 * pow(1. - inversesqrt(1. + rl * rl), 5.);
        float lobe = 2.1 * roughnessFactor * roughnessFactor + .003;
        float along = rl + 1. / rl, across = .35 * sqrt(1. + rl * rl), aa = 2. * px;
        float posterGain = 2.2;
        vec2 p = deck;
        vec3 glow = vec3(0.);
        if (vUWP.y > 2.5) {
          // On the gantry deck: the LED strips along the tops of the
          // boarding walls, 1 m up at z -20 +- 2.57 over |x| 2.55-9.45.
          for (int i = 0; i < 2; i++) {
            float dz = (i == 0 ? -22.57 : -17.43) - p.y;
            if (dz * ray.y > 0.) {
              float y = dz / ray.y, u = abs(p.x + ray.x * y) - 6.;
              float bY = y * along * lobe + aa * (1. + y / hEye) / rl, bX = y * across * lobe + aa * (1. + y / hEye);
              glow += vec3(.93,.96,1.) * 2.5 * soft(u, 3.45, bX) * soft(y - 1.01, .03, bY) * min(1., .06 / bY);
              // The kick light at each wall's foot, 90 mm up (TidewayPier).
              glow += vec3(.93,.96,1.) * 1.6 * soft(u, 3.38, bX) * soft(y - .09, .011, bY) * min(1., .022 / bY);
            }
          }
        } else if (deck.y > 10.) {
          // Lit saloon windows and the open doors on the platform side of
          // both cars. Each car spans |x| 5.05-20.15 with its side at z 20.25.
          if (ray.y > 0. && p.y < 20.25) {
            float y = (20.25 - p.y) / ray.y;
            float u = abs(p.x + ray.x * y) - 12.6, a = abs(u);
            float bY = y * along * lobe + aa * (1. + y / hEye) / rl, bX = y * across * lobe + aa * (1. + y / hEye);
            carSide = soft(u, 7.55, bX) * soft(y - 1.53, 1.53, bY);
            // The pillars between the windows read as soft dark streaks.
            float saloon = soft(a, 3.8, bX) * (1. - .6 * soft(a - 2.65, .1, bX))
              * (1. - .6 * soft(a - 4.6, .1, bX)) * (1. - .6 * soft(a - .7, .1, bX));
            float doors = soft(u, .4, bX) + soft(a - 5.3, .4, bX);
            // The strip just behind the edge units is all that sees the
            // windows from above; the units beside it stay dull, so keep
            // it from flaring there into a white band.
            float units = stop ? 1. - .7 * smoothstep(19.5, 19.72, deck.y) : 1.;
            glow += vec3(1.05,.93,.76) * units * (soft(y - 1.83, .45, bY) * saloon + soft(y - 1.36, .69, bY) * doors);
            glow += vec3(.86,.83,.78) * .18 * soft(y - 2.56, .045, bY);
          }
          // Head lamps at the outer cab of each car face out along the
          // track, tail lamps at the inner ends face each other.
          for (int i = 0; i < 2; i++) {
            float s = i == 0 ? -1. : 1.;
            float headFace = smoothstep(-.1, .3, -dirV.x * s), tailFace = smoothstep(-.1, .3, dirV.x * s);
            for (int k = 0; k < 2; k++) {
              float dz = k == 0 ? -1. : 1.;
              glow += vec3(1.,.8,.56) * 24. * headFace * lampImage(p, ray, vec3(s * 20.17, .9, 21.5 + dz * .82), .09, lobe);
              glow += vec3(1.,.06,.04) * 10. * tailFace * lampImage(p, ray, vec3(s * 5.03, .9, 21.5 + dz * 1.02), .07, lobe);
            }
          }
          ${reflectAds(sign, tramAds)}
        } else {
          // The ferry's berth side is 32.55 m north. Its portholes and two
          // cabin decks reflect only on exposed paving; a third of the
          // deck A cabins are dark, as on the ship itself. Under the
          // promenade the soffit and the quay wall hide the ship.
          float height = (-32.55 - p.y) / min(-.001, ray.y);
          float hullX = p.x + ray.x * height;
          float bY = height * along * lobe + aa * (1. + height / hEye) / rl, bX = height * across * lobe + aa * (1. + height / hEye);
          float bayA = (hullX + 29.4) / 1.9 + .5, bayB = (hullX + 25.1) / 2.5 + .5;
          float litA = step(.36, fract(sin(floor(bayA) * 12.9898) * 43758.5453));
          float clearDeck = (1. - stripe(deck.x,0.,11.) * stripe(deck.y,-20.,3.1)) * (1. - cover);
          // Once the blur spans a bay the windows merge to their mean.
          float port = mix(soft((fract(hullX / 2.2 + .5) - .5) * 2.2, .17, bX), .155, smoothstep(.3, 1.1, bX));
          float winA = mix(soft((fract(bayA) - .5) * 1.9, .38, bX), .4, smoothstep(.4, 1.2, bX));
          float winB = mix(soft((fract(bayB) - .5) * 2.5, .72, bX), .58, smoothstep(.5, 1.5, bX));
          glow += clearDeck * soft(hullX, 13.3, bX) * vec3(.62,.38,.16) * port * soft(height - 2.6, .32, bY);
          glow += clearDeck * vec3(.62,.4,.2) * (
            soft(hullX + 5.65, 15.7, bX) * litA * winA * soft(height - 4.93, .38, bY)
            + soft(hullX + 3.85, 14.2, bX) * winB * soft(height - 7.65, .58, bY));
          ${reflectAds(sign, quayAds)}
          float tread = (18. - abs(p.x)) / min(-.001, ray.x * sign(p.x));
          float tb = max(tread, 0.);
          glow += vec3(.7,.8,.9) * soft(tread - .16, .08, tb * along * lobe + .01) * soft(abs(p.y + 20. + ray.y * tread) - 1.52, .36, tb * across * lobe + .02);
        }
        totalEmissiveRadiance += glow * fres * wetK;
        // The screen pass leaves these images to the lines above.
        ssrK *= 1. - smoothstep(.01, .15, max(glow.r, max(glow.g, glow.b)) * fres) - .9 * carSide;
        ssrK = max(ssrK, 0.);
      }
    }
  `, '#define PROBE_STREAK_FILM\nfloat deckStreak = 1.0;\n' + oilGlsl + stopGlsl + roadGlsl + rainGlsl + reflections, { stationSigns: { value: sign.map }, uUni }, /* glsl */`
    // The probes see a brighter street than the night one. Looking along
    // the road their mirror image held the track pale, so at grazing angles
    // it is held back by up to 60%; looking down into a pool it is kept.
    if (onRoad > 0.) {
      float grazing = 1. - abs(dot(normal, normalize(vViewPosition)));
      reflectedLight.indirectSpecular *= 1. - .6 * smoothstep(.6, .9, grazing);
    }
    // The street probe hangs between the cars and sees their lit saloons
    // close up; projected onto its box, they smeared white along the
    // platform edge. Where the mirror ray meets a car the analytic saloon
    // image above stands in, so the probe's is mostly held back.
    reflectedLight.indirectSpecular *= 1. - .8 * carSide;
    // A far forecourt pool showed a dark car-shaped smear where none
    // stands. Seen low, those pools give back less of the probe.
    // On the platform a pool before the ticket machine laid its yellow
    // housing down as a flat stain: the same, a little less.
    {
      vec3 toEye = cameraPosition - vUWP;
      float elev = toEye.y / max(length(toEye), 1e-3);
      reflectedLight.indirectSpecular *= 1. - mix(.3, .4, gateK) * poolK * (1. - smoothstep(.12, .45, elev));
    }
    // The saloon lamps cast no shadows, so their highlights leaked through
    // the car bodies onto the wet strips at the cars' feet, which the bodies
    // shade from them. Direct highlights are held back there.
    float carX = abs(vUWP.x);
    float feet = step(5.05, carX) * step(carX, 20.15) * smoothstep(18.9, 19.5, vUWP.z) * step(vUWP.z, 23.6) * step(vUWP.y, .4);
    reflectedLight.directSpecular *= 1. - .9 * feet;
  `);
  // The lamps' own highlights (LightPool) on the wet deck: an anisotropic
  // lobe whose long axis lies along the view, so each lamp draws a streak
  // down the paving toward the eye, as in the Dundee and Albert Dock
  // references. The film's ripples and grain tilt its facets far more
  // along the view than across it.
  const compile = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    compile(sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', streakChunk());
  };
  // Opt in with no strength by default: only the wet deck sets ssrK.
  return ssrSurface(m, { strength: 0 });
}

let streakSrc = null;
function streakChunk() {
  if (streakSrc) return streakSrc;
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  const call = 'vec3 specularBRDF = BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );';
  const at = src.indexOf('void RE_Direct_Physical(');
  if (!src.includes(call) || at < 0) return (streakSrc = '#include <lights_physical_pars_fragment>');
  // Burley's anisotropic GGX with alpha stretched by deckStreak along T,
  // the view projected on the surface; it keeps its energy, so a longer
  // streak is a dimmer one.
  const fn = `
vec3 deckStreakGGX( const in vec3 L, const in vec3 V, const in vec3 N, const in PhysicalMaterial material ) {
  vec3 T = V - N * dot( N, V );
  float tl = length( T );
  if ( deckStreak <= 1.01 || tl < 1e-3 ) return BRDF_GGX( L, V, N, material );
  T /= tl;
  vec3 B = cross( N, T ), H = normalize( L + V );
  float alpha = pow2( material.roughness ), aT = min( 1.0, alpha * deckStreak );
  float dotNL = saturate( dot( N, L ) ), dotNV = saturate( dot( N, V ) ), dotNH = saturate( dot( N, H ) ), dotVH = saturate( dot( V, H ) );
  vec3 F = F_Schlick( material.specularColorBlended, material.specularF90, dotVH );
  float a2 = aT * alpha;
  vec3 v = vec3( alpha * dot( T, H ), aT * dot( B, H ), a2 * dotNH );
  float w2 = a2 / max( dot( v, v ), 1e-12 );
  return F * ( V_GGX_SmithCorrelated( alpha, dotNL, dotNV ) * RECIPROCAL_PI * a2 * pow2( w2 ) );
}
`;
  return (streakSrc = src.slice(0, at) + fn + src.slice(at).replace(call, call.replace('BRDF_GGX(', 'deckStreakGGX(')));
}
