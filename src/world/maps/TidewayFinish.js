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
// metre-sized bays on both axes, so the same floor continues around corners.
// Filter mullions toward the horizon and leave unlit floors in the scan.
export function officeWindows(level, key) {
  return finish(level, key, 'offices', /* glsl */`
    vec3 facade = vUWP;
    vec2 bay = vec2(facade.x + facade.z, facade.y) / vec2(1.08, 2.64);
    vec2 pane = fract(bay);
    vec2 aa = clamp(fwidth(bay), 0.003, 0.3);
    float towerFace = 0.;
    if (abs(vUWN.y) < .5 && facade.y > 3. && (abs(facade.x) > 42. || abs(facade.z) > 28.)) {
      towerFace = 1.;
      // Occupancy clusters by floor and by tenancy (runs of five bays),
      // then varies per window: most of a lit floor glows, the rest is dark.
      vec2 tower = floor(facade.xz * .01) * 17.;
      float tenancy = uHash(vec2(floor(bay.x / 5.), floor(bay.y)) + tower);
      float occupied = uHash(floor(bay) + tower);
      float on = step(.72, tenancy) * step(.3, occupied) + step(.965, occupied);
      vec2 opening = 1. - smoothstep(vec2(.36,.3) - aa, vec2(.36,.3) + aa, abs(pane - .5));
      float divider = smoothstep(.011, .017 + aa.x, abs(pane.x - .52));
      float lamp = opening.x * opening.y * (.33 + .67 * divider) * min(on, 1.);
      // Night facades read as dark masses; only the windows carry light.
      diffuseColor.rgb *= .12 + .05 * occupied;
      vec3 tint = fract(tenancy * 37.) < .7 ? vec3(1.,.7,.4) : vec3(.72,.84,1.);
      totalEmissiveRadiance += lamp * (.3 + .7 * fract(occupied * 53.)) * (.18 + .5 * pane.y) * tint;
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
      totalEmissiveRadiance *= 1. - hz;
    }
  `);
}

// The great hall floor: polished terrazzo in 1.2 m square panels with zinc
// divider strips. Fine chips of 3-5 mm cover about two thirds of a warm grey
// binder, and a scatter of 6-8 mm chips stays readable from standing
// height. Mean albedo is about 0.27, dark enough that the hall's lights and
// storefronts show in the polish. Each panel was poured separately, so each
// has a slightly different shade. Away from traffic the polish is close to
// a mirror (roughness 0.07-0.1); the walking lanes between the doors, the
// ticket counter and the gates are scuffed duller and a little darker. The
// hall reflects in it through the shared scene probe; the linear lights
// also leave crisp analytic streaks in a soft haze, drawn out towards the
// viewer as on a polished station floor (refs/hall/r7dl). Footprints of the
// furniture and the wall lines (TidewayHall) darken the floor along their
// bases and dull the reflections there.
const HALL_FEET = 64;
// [share, linear colour] for each chip family, and the binder between them.
const HALL_CHIPS = [
  [0.3, [0.6, 0.585, 0.54]], // white Carrara
  [0.3, [0.33, 0.315, 0.29]], // pale grey limestone
  [0.15, [0.4, 0.32, 0.23]], // buff Botticino
  [0.17, [0.14, 0.135, 0.125]], // grey basalt
  [0.08, [0.035, 0.034, 0.032]], // black Marquina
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
  const fine = chipMean(HALL_CHIPS).map((c, i) => HALL_BINDER[i] * (1 - HALL_COVER) + c * HALL_COVER);
  const all = chipMean(HALL_BIG).map((c, i) => fine[i] * (1 - HALL_BIG_COVER) + c * HALL_BIG_COVER);
  const m = finish(level, key, 'hall', /* glsl */`
    // Poured seamless in 4 m bays on the truss grid, divided by 3 mm zinc
    // strips. Each strip is box-filtered, so far away it thins to a faint
    // pale line rather than a grout grid.
    vec2 slab = (vUWP.xz + vec2(0., 2.)) / 4.;
    vec2 cell = floor(slab), f = fract(slab);
    vec2 toStrip = min(f, 1. - f) * 4., sw = max(fwidth(vUWP.xz), vec2(1e-4));
    vec2 cover = clamp((.0015 + sw * .5 - toStrip) / sw, 0., 1.) * min(vec2(1.), .003 / sw);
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
    float hallContact = 0., border = 1e3;
    for (int i = 0; i < ${HALL_FEET}; i++) {
      vec4 b = uFoot[i];
      vec2 e = abs(vUWP.xz - b.xy) - b.zw;
      float d = length(max(e, 0.)) + min(max(e.x, e.y), 0.);
      float k = uFootK[i >> 2][i & 3], o = 1. - smoothstep(-.03, .4, d);
      hallContact = max(hallContact, k * o * sqrt(o));
      if (k > .85 || abs(k - .55) < .02) border = min(border, d);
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
    // Polished to 0.07-0.1, a little different on every panel, so the
    // reflections change from slab to slab. Traffic dulls a 0.8 m band
    // along the guided route and the lanes off it, scuffed in the walking
    // direction, greyer with tracked-in grit and marked by heels.
    vec2 lane = hallRoute(vUWP.xz), side = hallLane(vUWP.xz);
    float wear = max(1. - smoothstep(.25, .55, lane.x), .85 * (1. - smoothstep(.2, .65, side.x))) * (.75 + .25 * cloud);
    vec2 walk = lane.x < side.x ? lane : side;
    float scuff = mix(hallNoise(vec2(walk.y * 3., walk.x * 25.), 14u), .5, smoothstep(.01, .03, px));
    roughnessFactor = mix(.07 + .03 * hallHash(cell, 4u), .3 + .12 * scuff, wear);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .165, .155), .18 * wear) * (1. - .05 * wear * scuff);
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
    // Zinc divider strips, and one closing each border band: pale satin
    // metal, so they read as fine lines, never as dark grout.
    float aB = max(px, 1e-4);
    joint *= 1. - clamp((.0015 + aB * .5 - abs(border - .25)) / aB, 0., 1.) * min(1., .003 / aB);
    diffuseColor.rgb = mix(vec3(.42, .43, .43), diffuseColor.rgb, joint);
    roughnessFactor = mix(.3, roughnessFactor, joint);
    metalnessFactor = .6 * (1. - joint);
    // The tactile guide: a 240 mm charcoal band inlaid with three 6 mm
    // stainless strips at 60 mm. Far away it is a dark line with a sheen.
    float wA = max(px * 1.4, 1e-4);
    float guide = clamp((.12 + wA * .5 - lane.x) / wA, 0., 1.);
    float rib = (clamp((.003 + wA * .5 - lane.x) / wA, 0., 1.) + clamp((.003 + wA * .5 - abs(lane.x - .06)) / wA, 0., 1.)) * min(1., .006 / wA);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.42, .44, .48), guide);
    float bar = guide * min(rib, 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5, .52, .53), bar);
    roughnessFactor = mix(roughnessFactor, .25, bar);
    metalnessFactor = mix(metalnessFactor, .8, bar);
    diffuseColor.rgb *= 1. - .45 * hallContact * (.8 + .4 * cloud);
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
    diffuseColor.rgb *= 1. - .42 * hallWet;
    roughnessFactor = mix(roughnessFactor, .04, hallWet);
    // Each bay was ground a fraction out of level, so reflections step
    // slightly at the strips.
    if (vUWN.y > .8) normal = normalize((viewMatrix * vec4(hallHash(cell, 11u) - .5, 220., hallHash(cell, 12u) - .5, 0.)).xyz);
    bool inHall = abs(vUWP.x) < 20. && abs(vUWP.z) < 10.;
    if (uUnifyMode < .5 && vUWN.y > .8 && (inHall || (abs(vUWP.x) > 33.2 && abs(vUWP.x) < 40.6 && abs(vUWP.z) < 12.5))) {
      vec2 p = vUWP.xz;
      float lift = max(cameraPosition.y - vUWP.y, .2);
      vec2 ray = (p - cameraPosition.xz) / lift;
      float blur = .22 + .1 * length(ray);
      vec3 glow = vec3(0.);
      float facing = inversesqrt(1. + dot(ray, ray));
      float fres = .05 + .95 * pow(1. - facing, 5.);
      // Off the mirror direction the polish scatters more along the view
      // ray than across it, so each line light draws out into a streak
      // towards the viewer: a crisp core in a soft haze. Worn lanes break
      // the core up.
      vec2 rd = ray / max(length(ray), 1e-3);
      float st = min(1. / (facing * facing), 14.);
      vec2 stretch = mix(vec2(1.), vec2(st), rd * rd);
      float polish = (1. - .8 * wear) * (1. - .7 * haze);
      if (!inHall) {
        // The lobby ceiling lines, 4.99 m up: two runs along the room and
        // five across it.
        vec2 tr = p + ray * 4.99;
        float ax = abs(tr.x), core = 0., halo = 0.;
        float alongRun = 1. - smoothstep(12.3, 12.4 + .3 * stretch.y, abs(tr.y));
        for (int r = 0; r < 2; r++) {
          vec2 sk = hallStreak(abs(ax - (r == 0 ? 35. : 38.85)), .02, stretch.x) * alongRun;
          core += sk.x; halo += sk.y;
        }
        float acrossRun = smoothstep(33.25, 33.35, ax) * (1. - smoothstep(40.5, 40.6 + .3 * stretch.x, ax));
        for (int r = -2; r <= 2; r++) {
          vec2 sk = hallStreak(abs(tr.y - float(r) * 3.), .02, stretch.y) * acrossRun;
          core += sk.x; halo += sk.y;
        }
        glow += vec3(1.3, 1.45, 1.7) * 1.4 * (core * polish + .05 * halo * (1. + wear));
        totalEmissiveRadiance += glow * joint * (.035 + .7 * fres) * (1. - .9 * hallContact);
      } else {
      // Linear fittings under the clerestory rails at x = +-11.7 +- 0.205.
      vec2 hit = p + ray * 4.55;
      float rail = band(abs(abs(hit.x) - 11.7), .205, blur) * band(hit.y, 0., 9.75);
      glow += rail * (hit.x < 0. ? vec3(1.,.86,.72) : vec3(.86,.92,1.));
      // Wall-washers under the fascias along both long edges of the hall.
      vec2 edge = p + ray * 4.76;
      glow += .4 * band(abs(edge.y), 9.62, .06 + blur) * band(edge.x, 0., 19.8) * (edge.y < 0. ? vec3(.86,.92,1.) : vec3(1.,.86,.72));
      // The four trunking rows (TidewayHall) 5.48 m above the floor; the
      // ridge pair stops either side of the board.
      vec2 tr = p + ray * 5.48;
      float run = 1. - smoothstep(19.5, 19.6 + .3 * stretch.x, abs(tr.x));
      float ridgeGap = smoothstep(.56, .64 + .3 * stretch.x, abs(tr.x));
      float core = 0., halo = 0.;
      for (int r = 0; r < 2; r++) {
        vec2 sk = hallStreak(abs(abs(tr.y) - (r == 0 ? 1.2 : 3.4)), .029, stretch.y) * (r == 0 ? ridgeGap : 1.);
        core += sk.x; halo += sk.y;
      }
      glow += vec3(1.3, 1.45, 1.7) * run * (core * polish + .07 * halo * (1. + wear));
      totalEmissiveRadiance += glow * joint * (.035 + .7 * fres) * (1. - .9 * hallContact);
      }
    }
  `, /* glsl */`
    uniform vec4 uFoot[${HALL_FEET}];
    uniform vec4 uFootK[${HALL_FEET / 4}];
    const vec4 hallDoors[${HALL_DOORS.length}] = vec4[${HALL_DOORS.length}](${HALL_DOORS.map(([x, z, nx, nz]) => `vec4(${[x, z, nx, nz].map(v => v.toFixed(2)).join(', ')})`).join(', ')});
    const float hallDoorW[${HALL_DOORS.length}] = float[${HALL_DOORS.length}](${HALL_DOORS.map(e => e[4].toFixed(2)).join(', ')});
    float band(float y, float centre, float width) {
      return 1. - smoothstep(width * .3, width, abs(y - centre));
    }
    // Reflection of a line light of half width hw at offset d (metres in
    // the light's plane), blurred s times along the offset: x is the crisp
    // core, y the soft haze around it.
    vec2 hallStreak(float d, float hw, float s) {
      float cw = (hw + .016) * s;
      return vec2((1. - smoothstep(cw * .35, cw, d)) * inversesqrt(s), 1. - smoothstep(0., .6 * s, d));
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
    reflectedLight.indirectSpecular *= 1. - .85 * hallContact;
    // Overhead lights are hidden from the floor under a bench or desk. The
    // point lamps that stand in for the linear fittings would leave round
    // blobs in the polish; the probe and the streaks above carry those
    // reflections instead.
    reflectedLight.directSpecular *= .2 * (1. - .95 * hallContact);
  `);
  m.userData.hallFloor = uniforms;
  return m;
}

// Reflect an illuminated face at x = centre.x. Ray direction is in
// horizontal metres per metre of elevation, measured from the wet deck.
// Restrict the lookup to the front face and the actual poster rectangle.
const reflections = /* glsl */`
  uniform sampler2D stationSigns;
  vec3 poster(vec2 p, vec2 ray, vec2 centre, vec4 front, vec4 back) {
    if (abs(ray.x) < .001) return vec3(0.);
    float side = -sign(ray.x);
    float h = (centre.x + side * .23 - p.x) / ray.x;
    vec2 uv = vec2(side * (centre.y - p.y - ray.y * h) / 1.34 + .5, (h - .325) / 2.51);
    // A shallow film on the tiled side mixes light across the poster
    // boundary. Keep the lookup inside its cell even in the penumbra.
    vec2 bleed = centre.y > 0. ? vec2(.18,.13) : vec2(0.);
    if (any(lessThan(uv, -bleed)) || any(greaterThan(uv, 1.+bleed))) return vec3(0.);
    // A wet paving joint scatters the reflected rectangular boundary, so
    // the image fades out well inside the lookup rather than at its edge.
    vec2 edge = smoothstep(-bleed,vec2(.26,.3),min(uv,1.-uv));
    float coverage = edge.x*edge.y;
    vec4 cell = side > 0. ? front : back;
    // Rain on the film smears the print up and down, never into blocks: a
    // soft mip averaged along the poster's height.
    vec2 c = clamp(uv,.025,.975);
    vec3 reflected = (textureLod(stationSigns, cell.xy + vec2(c.x, max(c.y - .12, .025)) * cell.zw, 4.5).rgb
      + textureLod(stationSigns, cell.xy + c * cell.zw, 4.5).rgb
      + textureLod(stationSigns, cell.xy + vec2(c.x, min(c.y + .12, .975)) * cell.zw, 4.5).rgb) / 3.;
    if (centre.y > 0.) {
      // Broad scatter from the backlit header across the rougher paving.
      vec3 header = textureLod(stationSigns, cell.xy + vec2(.62,.79) * cell.zw, 6.).rgb;
      return coverage * (reflected * .83 + header * 1.45) * vec3(1.12,.84,.7);
    }
    return reflected * coverage;
  }
  float stripe(float y, float height, float width) {
    return 1. - smoothstep(width * .28, width, abs(y - height));
  }
`;

// Both the reflected quads and the steel cases use these placements and
// the same two-sided advert assignment. Each entrance has a different bill.
export function quayAds(s) {
  return [[s*12.1,-15.85,s>0?5:4,s>0?6:5], [s*5,-14.3,s>0?3:1,s>0?0:2]];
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
  // Lozenge tactile in buff slabs 400 mm square: raised lozenges 80 x 30 x
  // 6 mm, crowns worn pale and grime in the valleys. q is metres along the
  // strip and back from its front edge; the slab joint comes back in w and
  // the world normal is tilted on the lozenge flanks.
  vec4 lozenge(vec2 q, float depth, float px, inout vec3 nW) {
    vec2 lq = q / vec2(.12, .0667);
    lq.x += .5 * mod(floor(lq.y), 2.);
    vec2 l = (fract(lq) - .5) * vec2(.12, .0667);
    float side = abs(l.y) - .015, tip = (abs(l.x) + abs(l.y) - .04) * .7071;
    float dz = max(side, tip);
    float crown = 1. - smoothstep(-.0065, -.0055, dz), valley = smoothstep(-.0005, .0005, dz);
    float fade = 1. - smoothstep(.002, .012, px);
    vec2 g = side > tip ? vec2(0., sign(l.y)) : .7071 * sign(l);
    float slope = (1. - crown) * (1. - valley) * fade;
    nW = normalize(vec3(g.x * slope, 1., g.y * slope));
    vec3 col = mix(vec3(.584, .445, .195), vec3(.687, .571, .323), crown * fade);
    col = mix(col, vec3(.147, .109, .051) * .8, valley * .55 * fade);
    col = mix(col, vec3(.52, .4, .18), 1. - fade);
    vec2 sj = vec2(abs(fract(q.x / .4 + .5) - .5) * .4, min(q.y, depth - q.y));
    return vec4(col, 1. - smoothstep(.002, .002 + px, min(sj.x, sj.y)));
  }
  // Blister paving at a dropped crossing: flat-topped domes 25 mm across on
  // a 66 mm square grid, in the same buff slabs.
  vec4 blister(vec2 q, float depth, float px, inout vec3 nW) {
    vec2 l = (fract(q / .0667) - .5) * .0667;
    float r = length(l), fade = 1. - smoothstep(.002, .012, px);
    float flank = smoothstep(.0125, .0135, r) * (1. - smoothstep(.0165, .0175, r)) * fade;
    nW = normalize(vec3(l / max(r, 1e-4) * flank * .8, 1.).xzy);
    vec3 col = mix(vec3(.584, .445, .195), vec3(.687, .571, .323), (1. - smoothstep(.0125, .0135, r)) * fade);
    col = mix(col, vec3(.52, .4, .18), 1. - fade);
    vec2 sj = vec2(abs(fract(q.x / .4 + .5) - .5) * .4, min(q.y, depth - q.y));
    return vec4(col, 1. - smoothstep(.002, .002 + px, min(sj.x, sj.y)));
  }
`;

// The footway boarding kerb for the west car runs x -20.96 to -4.24 with
// its ramps (BOARD in TidewayStreet); no yellow lines run along it.
const BOARD_ENDS = [-20.96, -4.24];
const BOARD_MID = ((BOARD_ENDS[0] + BOARD_ENDS[1]) / 2).toFixed(2), BOARD_HALF = ((BOARD_ENDS[1] - BOARD_ENDS[0]) / 2).toFixed(2);
// The sett channel in front of the footway kerb begins at z 22.695.
const KERB_CHANNEL = '22.695';
// Street lanterns on the catenary poles (catenaryPole in TidewayStreet).
const STREET_LAMPS = [[-22, 24.42], [-3, 24.42], [2.3, 24.42], [24, 24.42]];
const LAMP_Y = 5.48;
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

// The outer totems stand back from the trams, clear of the door zone. On
// the east side the deck pier fills x 14.7-16, so that totem stands west of it.
// Faces as [front, back] ad cells: the ferry boarding board, the moon and
// the aurora posters appear once each; the rest carry the network map and
// smaller events. The west inner back is covered by the stop's own name
// panel (TidewayStreet stopFurniture).
export function tramAds(s) {
  return [[s>0?13.4:-15.35,16.6,s>0?4:2,s>0?6:5], [s*9.55,15.5,s>0?1:0,s>0?3:1]];
}

function reflectAds(sign, placements) {
  const { width, height } = sign.map.image;
  const cell = id => {
    const [x,y,w,h] = sign.cells['ad'+id];
    return `vec4(${x/width}, ${1-(y+h)/height}, ${w/width}, ${h/height})`;
  };
  return [-1,1].flatMap(placements).map(([x,z,a,b]) =>
    `glow += poster(p, ray, vec2(${x.toFixed(2)}, ${z.toFixed(2)}), ${cell(a)}, ${cell(b)});`
  ).join('\n');
}

// Only fixed luminous objects are represented. Rain breaks up the reflection
// over the stone and timber grain. No extra camera or screen-space pass.
export function platform(level, key, sign) {
  const pu = level.mats.get(key).userData.unify ?? {};
  const uUni = { value: [pu.grime ?? .3, pu.wet ?? .7, pu.puddle ?? 0, pu.rmin ?? .38] };
  const uWetDbg = { value: 0 };
  const mm = finish(level, key, 'platform', /* glsl */`
    vec2 deck = vUWP.xz;
    vec2 joint = deck / vec2(1.44, .9);
    vec2 gap = abs(fract(joint + .5) - .5);
    vec2 filterWidth = clamp(fwidth(joint), .002, .15);
    vec2 mask = smoothstep(vec2(0.), filterWidth + .009, gap);
    vec4 pits = texture2D(uNoise, deck * .36);
    // Compute the mip footprint before fragments diverge at the deck edge.
    vec2 rippleUv = deck.yx * vec2(2.3, 1.25);
    vec2 rippleDx = dFdx(rippleUv), rippleDy = dFdy(rippleUv);
    // The raised footway in front of the shops shares the reflections.
    bool foot = deck.y > 22.9 && abs(deck.x) < 33.3;
    // Its flags, tactile strip and litter filter on the pixel footprint.
    vec2 deckDx = dFdx(deck), deckDy = dFdy(deck), deckFw = abs(deckDx) + abs(deckDy);
    float footJoint = 0., footPool = 0., footStreak = 1., roadWater = 0., onRoad = 0., carSide = 0.;
    bool gate = !foot && abs(deck.x) < 40. && (abs(deck.x) > 30. || (abs(deck.x) > 20. && abs(deck.y) < 10.));
    if ((gate || foot || (abs(deck.x) <= 30. && abs(deck.y) >= 10.)) && vUWN.y > .8 && uUnifyMode < 1.5) {
      // The platform is paved. The tramway beyond its edge is asphalt with
      // a darker, smoother wearing course. Past the raised stop's end ramps
      // the old painted edge line still marks where it begins.
      float stopX = abs(deck.x);
      bool stop = !foot && !gate && stopX < ${STOP_END};
      float road = foot ? 0. : step(stop ? ${STOP.edge.toFixed(2)} : 19.95, deck.y) * step(stopX, 33.3);
      float paving = road < .5 && (gate || (deck.y > 13. && deck.y < 19.95)) ? min(mask.x, mask.y) : 1.;
      diffuseColor.rgb *= (.53 + .47 * paving) * mix(.84 + .31 * pits.b, .5 + .08 * pits.b, road);
      // Forecourt flags were cast in batches: each slab differs a little in tone.
      if (gate) diffuseColor.rgb *= .86 + .28 * uHash(floor(joint + .5));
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
        float chips = .3 * smoothstep(.64, .76, chip) - .3 * smoothstep(.36, .24, chip);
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
        vec2 mq = deck - vec2(2.55, 21.5), vq = deck - vec2(-.95, 22.47);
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
        // In rain the asphalt darkens to about .05 and holds water: pools
        // over about half of it, lying longest in the wheel ruts, and a
        // 0.3 m channel against the kerb setts. Between pools it stays a
        // rough film; the pools and the channel are near mirrors.
        float rain = smoothstep(.15, .5, uWet);
        onRoad = 1.;
        vec2 lk = vec2(.22, .35);
        float lie = textureGrad(uNoise, deck * lk + .41, deckDx * lk, deckDy * lk).b + .2 * path;
        float shoreW = .02 + px;
        float channel = 1. - smoothstep(.27, .3, ${KERB_CHANNEL} - deck.y);
        roadWater = max(smoothstep(.5 - shoreW, .5 + shoreW, lie), channel) * rain;
        diffuseColor.rgb *= mix(1., .48, rain) * mix(1., .72, roadWater);
        float film = .4 * (1. - .25 * path) * mix(1., .6, seal);
        roughnessFactor = mix(roughnessFactor, mix(film, mix(.12, .04, channel), roadWater), rain);
        normal = normalize(mix(normal, nonPerturbedNormal, roadWater));
        // The covers: a 600 mm manhole between the rails, a valve box by the kerb.
        if (frame < 0.) {
          bool manhole = roadBox(mq, vec2(.38)) < 0.;
          vec4 iron = ironCover(manhole ? mq : vq, manhole ? length(mq) - .3 : roadBox(vq, vec2(.15, .1)), manhole ? .19 : 0., px, nW);
          diffuseColor.rgb = iron.rgb * mix(1., .72, uWet);
          roughnessFactor = mix(mix(.8, .45, uWet), mix(.4, .16, uWet), iron.w);
          metalnessFactor = .55 * iron.w;
          normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);
        }
      }
      if (stop && deck.y > 19.) {
        // Raised stop: a lozenge warning strip behind the gold line, blister
        // paving where the crossing between the cars drops flush, and the
        // shadow under the edge nosing on the track bed in front.
        float px = max(deckFw.x, deckFw.y), crossing = ${STOP.crossing.toFixed(2)}, stopEdge = ${STOP.edge.toFixed(2)};
        vec3 nW = vec3(0., 1., 0.);
        vec4 tactile = vec4(-1.);
        if (stopX < crossing && deck.y > stopEdge - .8 && deck.y < stopEdge) {
          tactile = blister(vec2(deck.x + 1.2, deck.y - stopEdge + .8), .8, px, nW);
        } else if (stopX > crossing && stopX < ${STOP_END} - .7 && deck.y > 19.15 && deck.y < 19.55) {
          tactile = lozenge(vec2(stopX - crossing, deck.y - 19.15), .4, px, nW);
          nW.x *= sign(deck.x);
        }
        if (tactile.x >= 0.) {
          diffuseColor.rgb = mix(tactile.rgb, vec3(.028, .027, .025), tactile.w) * mix(1., .56, uWet);
          roughnessFactor = mix(mix(.72, .3, uWet), mix(.55, .08, uWet), tactile.w);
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
        vec3 col = vec3(.215, .215, .202) * (.94 + .12 * h1) * (.88 + .24 * grain.r);
        // Broad trodden stains, and grime gathered along the building line
        // and the kerb where feet seldom scuff it clean.
        float stain = textureGrad(uNoise, deck * .21 + .53, deckDx * .21, deckDy * .21).g;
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
        float lie = textureGrad(uNoise, deck * 1.1 + h1 * 5., deckDx * 1.1, deckDy * 1.1).g;
        float shore = length((lp - vec2(.3, .225)) / vec2(.3, .225)) + .5 * (lie - .5);
        footPool = sunk * (1. - smoothstep(.5, .68, shore)) * smoothstep(.15, .5, uWet);
        // Lozenge warning strip behind the boarding kerb.
        vec3 nW = vec3(0., 1., 0.);
        if (deck.x > -22.6 && deck.x < -2.6 && deck.y > 23.45 && deck.y < 23.85) {
          vec4 tactile = lozenge(vec2(deck.x, deck.y - 23.45), .4, px, nW);
          col = tactile.rgb;
          joint = tactile.w;
          footPool = 0.;
        }
        col = mix(col, vec3(.028, .027, .025), joint);
        diffuseColor.rgb = col * mix(1., .56, uWet * (1. - .6 * footPool));
        diffuseColor.rgb *= mix(1., .5, footPool);
        // Crowns stay a little rough, water stands in the joints and pools.
        roughnessFactor = mix(mix(.72, .3, uWet), mix(.55, .08, uWet), joint);
        roughnessFactor = mix(roughnessFactor, .5, gum);
        roughnessFactor = mix(roughnessFactor, .03, footPool);
        metalnessFactor = 0.;
        // Each flag sits a fraction out of level, so reflections step.
        nW = normalize(nW + (1. - footPool) * vec3(h1 - .5, 0., h2 - .5) * .012);
        normal = normalize((viewMatrix * vec4(nW, 0.)).xyz);
        footJoint = joint;
      }
      if (uWet > .15 && uUnifyMode < .5) {
        vec2 eye = cameraPosition.xz - deck;
        vec2 ray = -eye / max(cameraPosition.y, .15);
        // Break long highlights at two scales, with finer streaks
        // across the viewer's reflection and darker seams in the paving.
        vec3 fine = textureGrad(uNoise, rippleUv, rippleDx, rippleDy).rga;
        vec2 jitter = pits.ga * .42 + fine.gb * .84 - .63;
        vec2 p = deck + jitter * (.28 + .054 * length(ray));
        vec3 glow = vec3(0.);
        if (gate) {
          float h = (33.31 - abs(p.x)) / min(-.001, ray.x * sign(p.x));
          float u = abs(p.y + ray.y * h);
          vec3 route = p.x > 0. ? vec3(.62,.7,.78) : vec3(.8,.68,.56);
          if (abs(p.x) > 33.3) {
            glow += stripe(h,.76,.16) * stripe(u,0.,3.2) * route;
            glow += stripe(h,2.,.66) * stripe(u,6.23,.64) * vec3(.39,.51,.44);
            glow += stripe(h,3.7,.22) * stripe(u,9.,2.) * vec3(.61,.58,.46);
          }
        } else if (deck.y > 10.) {
          // The film breaks light into streaks running toward the viewer:
          // displace along the view, wobble slowly sideways, and vary the
          // strength across the streaks. Breaking it up sideways as well
          // gave blocks and dotted rows, so the platform streaks too. The
          // road's pools draw them out furthest; under the shelter the
          // film is smoother.
          vec2 dirV = normalize(ray + vec2(1e-5)), sideV = vec2(-dirV.y, dirV.x);
          {
            // Streak coordinates go round the viewer by angle and slowly
            // outward with distance, so streaks keep their width on screen
            // wherever the viewer stands.
            float dist = max(length(eye), .3), ring = 26. + .19 * dist;
            vec2 su = dirV * ring;
            vec2 sdx = sideV * dot(deckDx, sideV) * ring / dist + dirV * .19 * dot(deckDx, dirV);
            vec2 sdy = sideV * dot(deckDy, sideV) * ring / dist + dirV * .19 * dot(deckDy, dirV);
            vec3 sn = textureGrad(uNoise, su, sdx, sdy).rgb;
            // Looking down near one's feet the film has no streak direction.
            float grazing = smoothstep(.8, 3., length(ray));
            float reach = foot ? .3 + .04 * length(ray) : road > .5 ? .55 + .09 * length(ray)
              : (.4 + .06 * length(ray)) * (.6 + .4 * smoothstep(18., 20., deck.y));
            p = deck + grazing * (dirV * (sn.r - .5) * reach + sideV * (sn.g - .5) * .025) + (1. - grazing) * (pits.ga - .5) * .12;
            footStreak = 1. + grazing * (.55 * smoothstep(.25, .75, textureGrad(uNoise, su * 1.6 + .37, sdx * 1.6, sdy * 1.6).b) - .3);
          }
          // Lit saloon windows and the open doors on the platform side of
          // both cars. Each car spans |x| 5.05-20.15 with its side at z 20.25.
          float y = (20.25 - p.y) / max(.001, ray.y);
          float x = abs(p.x + ray.x * y);
          bool behindCar = false;
          if (x > 5.05 && x < 20.15 && ray.y > 0. && p.y < 20.25 && y < 3.06) {
            behindCar = true;
            carSide = 1.;
            float u = x - 12.6, a = abs(u);
            // The pillars between the windows read as soft dark streaks.
            float saloon = stripe(a, 0., 5.95) * (1. - .6 * stripe(abs(a - 2.65), 0., .16))
              * (1. - .6 * stripe(abs(a - 4.6), 0., .16)) * (1. - .6 * stripe(abs(a - .7), 0., .16));
            float doors = stripe(abs(u), 0., .62) + stripe(abs(a - 5.3), 0., .62);
            // The strip just behind the edge units is all that sees the
            // windows from above; the units beside it stay dull, so keep
            // it from flaring there into a white band.
            float units = stop ? 1. - .7 * smoothstep(19.5, 19.72, deck.y) : 1.;
            glow += vec3(1.05,.93,.76) * units * (stripe(y, 1.83, .7) * saloon + stripe(y, 1.36, 1.08) * doors);
            glow += vec3(.86,.83,.78) * .18 * stripe(y, 2.56, .07);
          }
          // Headlamps at the outer cab of each car, tail lamps at the inner.
          if (deck.y > 18.) {
            float ahead = abs(deck.x) - 20.15;
            vec2 hit = p + ray * .9;
            float head = stripe(abs(hit.x), 20.17, .12) * stripe(abs(hit.y - 21.5), .82, .2);
            float tail = stripe(abs(hit.x), 5.03, .1) * stripe(abs(hit.y - 21.5), 1.02, .12);
            float beam = stripe(abs(p.y - 21.5), .93, .65 + .35 * max(ahead, 0.));
            float throwLight = stripe(ahead, 1.4, 4.7) * smoothstep(0., .94, ahead);
            // Wet asphalt throws the beam on forward, so the road ahead
            // only lights up for a viewer out in front looking back at the
            // cab; from beside or behind the tram it stays a dim wash.
            float towardCab = smoothstep(0., .5, -dirV.x * sign(deck.x));
            float throwK = road > .5 ? .05 + .4 * towardCab : .54;
            glow += vec3(1.,.8,.56) * (throwK * beam * throwLight + 2.8 * head) + vec3(1.,.06,.04) * 1.6 * tail;
          }
          // Shop windows and fascias across the road, where no car is in the way.
          float shop = (25.64 - p.y) / max(.001, ray.y);
          float sx = p.x + ray.x * shop;
          // Only fragments in front of the glass line see the windows, and
          // from the road only where the ray leaves clear of a car.
          float ye = (22.75 - p.y) / max(.001, ray.y), xe = abs(p.x + ray.x * ye);
          bool carHides = p.y > 20.25 && p.y < 22.75 && xe > 5.05 && xe < 20.15 && ye < 3.06;
          if (ray.y > 0. && !behindCar && !carHides && p.y < 25.6) {
            // Mullions about every 1.6 m and the transom break the glass.
            float bars = (.3 + .7 * smoothstep(.03, .07, abs(fract(sx / 1.6 + .5) - .5) * 1.6)) * (1. - .75 * stripe(shop, 2.62, .07));
            float low = stripe(shop, 1.85, 1.25) * bars, fascia = stripe(shop, 3.5, .3);
            glow += vec3(.78,.9,1.) * low * stripe(sx, -28.9, 3.6);
            glow += vec3(.95,1.02,1.05) * low * stripe(sx, -19.4, 4.5);
            glow += vec3(1.3,.8,.42) * low * stripe(sx, -9.8, 3.7);
            glow += vec3(1.25,.86,.5) * low * stripe(sx, 27.4, 5.1);
            glow += fascia * (vec3(.1,.7,.4) * stripe(sx, -19.4, 4.3) + vec3(1.,.55,.2) * stripe(sx, -9.8, 3.7)
              + vec3(.9,.1,.12) * stripe(sx, 27.4, 4.8) + vec3(.5,.7,1.) * stripe(sx, -28.9, 3.5)
              + vec3(.4,.62,.48) * stripe(sx, -.9, 4.2));
          }
          // Street lanterns over the footway. Each image lies up the
          // reflected ray at the lantern's height; the film draws it out
          // toward the viewer and keeps it narrow across.
          if (!behindCar && !carHides) {
            ${STREET_LAMPS.map(([x, z]) => `{
              vec2 q = p + ray * ${LAMP_Y.toFixed(2)} - vec2(${x.toFixed(2)}, ${z.toFixed(2)});
              float a = dot(q, dirV), c = dot(q, sideV);
              glow += vec3(1.,.82,.6) * 1.8 * exp(-c * c / .05 - a * a / (1. + .5 * length(ray)));
            }`).join('\n')}
          }
          float canopy = (10.54 - p.y) / min(-.001, ray.y);
          if (ray.y < 0. && abs(p.x + ray.x * canopy) < 20.) {
            glow += stripe(canopy, 4.85, .32) * vec3(.9,.74,.56);
            float door = abs(p.x + ray.x * canopy);
            float entrance = stripe(p.x + ray.x * canopy,-${gateOffset.toFixed(2)},1.4);
            float windowBay = stripe(door,7.9,1.45);
            glow += vec3(.34,.23,.14) * (entrance * stripe(canopy,1.9,1.94)
              + windowBay * stripe(canopy,2.4,1.35));
            glow += vec3(1.45,1.06,.61) * stripe(canopy,3.63,.28)
              * (stripe(door,12.98,1.18) + stripe(door,7.9,1.74));
          }
          // Pool of light at the thresholds, feathering into the cool
          // pavement beside the cast channel and the concrete barrier.
          float threshold = stripe(abs(deck.x),12.98,2.61) + stripe(abs(deck.x),7.9,3.4);
          glow += vec3(.39,.24,.13) * stripe(deck.y,10.67,4.19) * threshold;
          ${reflectAds(sign, tramAds)}
        } else {
          // The ferry's berth side is 32.55 m north. Its portholes and two
          // cabin decks reflect only on exposed paving; a third of the
          // deck A cabins are dark, as on the ship itself.
          float height = (-32.55 - p.y) / min(-.001,ray.y);
          float hullX = p.x + ray.x * height;
          float port = abs(fract(hullX / 2.2 + .5) - .5);
          float bayA = (hullX + 29.4) / 1.9 + .5, bayB = (hullX + 25.1) / 2.5 + .5;
          float litA = step(.36, fract(sin(floor(bayA) * 12.9898) * 43758.5453));
          float clearDeck = 1. - stripe(deck.x,0.,11.) * stripe(deck.y,-20.,3.1);
          // Under the promenade (|x| < 10) the soffit and the quay wall
          // hide the ship, so the covered quay carries no ship reflections.
          if (abs(p.x) < 10. && p.y > -25.8 && p.y < -12.) clearDeck = 0.;
          glow += clearDeck * stripe(hullX,0.,20.8) * vec3(.62,.38,.16) * stripe(port,0.,.12) * stripe(height,2.6,.5);
          glow += clearDeck * vec3(.62,.4,.2) * (
            stripe(hullX,-5.65,24.6) * litA * stripe(abs(fract(bayA) - .5),0.,.32) * stripe(height,4.93,.6)
            + stripe(hullX,-3.85,22.2) * stripe(abs(fract(bayB) - .5),0.,.45) * stripe(height,7.65,.9));
          ${reflectAds(sign, quayAds)}
          float tread = (18. - abs(p.x)) / min(-.001, ray.x * sign(p.x));
          float offset = abs(p.y + 20. + ray.y * tread);
          glow += vec3(.7,.8,.9) * stripe(tread,.16,.12) * stripe(offset,1.52,.56);
        }
        float sheen = .06 + .98 * smoothstep(.3,.78,pits.b * .39 + fine.g * .41 + pits.a * .2);
        sheen *= .42 + .94 * fine.r;
        // The forecourts' broom-finished concrete holds an even film. Its
        // sheen varies across broad shallow falls; the fine ripple mask
        // put pale blotches on the black slabs, which read as camouflage.
        if (gate) sheen = (.2 + .24 * smoothstep(.3, .7, pits.b)) * (.75 + .5 * uHash(floor(joint + .5) + .37));
        // The quay keeps a little of the fine breakup, enough to fray the
        // ferry's reflected windows without speckling the slabs.
        else if (deck.y <= 10.) sheen = (.16 + .5 * smoothstep(.3, .7, pits.b)) * (.7 + .6 * fine.r);
        if (!gate && deck.y > 10.) {
          // The tram platform's film lies in broad patches and streaks;
          // the fine ripple noise scattered it into snow by the cars.
          sheen = (.06 + .98 * smoothstep(.3, .78, pits.b * .6 + pits.a * .2 + .08)) * footStreak;
          float film = 1. - smoothstep(18.,20.,deck.y);
          sheen = mix(sheen,.4 + .28 * pits.b, .62 * film);
          paving = mix(paving, .5 + .5 * paving, film);
        }
        // The road mirrors in its pools and kerb channel, dimly between.
        if (road > .5) sheen = mix(.1 + .12 * fine.r, 1.2 * (.8 + .2 * fine.r), roadWater) * footStreak;
        // Footway: the rough crowns give a dim smear, the wet joints and
        // standing pools a bright one.
        if (foot) sheen = (.13 + .87 * max(footJoint * .55, footPool)) * footStreak;
        // Cool skylight in the shallow film, warm kick from practicals. The
        // road's pools see mostly the dark street sky between the facades.
        glow += vec3(.073,.088,.119) * (gate ? .44 : road > .5 ? .4 : .76);
        // Water reflects little looking straight down, so close under the
        // eye the street's mirror images fade (the edge units' white band).
        if (!gate && deck.y > 10.) sheen *= .3 + .7 * smoothstep(.35, 1.4, length(ray));
        if (mod(uWetDbg, 2.) < .5) totalEmissiveRadiance += glow * sheen * paving * uWet * .54;
      }
    }
  `, 'uniform float uWetDbg;\n' + stopGlsl + roadGlsl + reflections, { stationSigns: { value: sign.map }, uUni, uWetDbg }, /* glsl */`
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
    // The saloon lamps cast no shadows, so their highlights leaked through
    // the car bodies onto the wet strips at the cars' feet, which the bodies
    // shade from them. Direct highlights are held back there.
    float carX = abs(vUWP.x);
    float feet = step(5.05, carX) * step(carX, 20.15) * smoothstep(18.9, 19.5, vUWP.z) * step(vUWP.z, 23.6) * step(vUWP.y, .4);
    reflectedLight.directSpecular *= 1. - .9 * feet;
    if (mod(floor(uWetDbg / 2.), 2.) > .5) reflectedLight.directSpecular *= 0.;
    if (mod(floor(uWetDbg / 4.), 2.) > .5) reflectedLight.indirectSpecular *= 0.;
    if (mod(floor(uWetDbg / 8.), 2.) > .5) { reflectedLight.directDiffuse *= 0.; reflectedLight.indirectDiffuse *= 0.; }
  `);
  mm.userData.wetDbg = uWetDbg;
  mm.userData.uUni = uUni;
  return mm;
}
