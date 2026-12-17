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
  `);
}

// The great hall floor: polished grey terrazzo in 1.2 m square panels on
// the movement-joint grid, with 2-6 mm dark and white aggregate flecks.
// The linear lights above reflect in the polish as soft streaks.
export function hallFloor(level, key) {
  return finish(level, key, 'hall', /* glsl */`
    vec2 slab = vUWP.xz / 1.2;
    vec2 cell = floor(slab), f = fract(slab);
    vec2 jw = vec2(.0017), fw = fwidth(slab);
    vec2 g = smoothstep(jw * .5, jw + fw * 1.5, min(f, 1. - f));
    float joint = g.x * g.y;
    float jit = uHash(cell + 3.1);
    // Each pour is a little cloudy: a soft 0.4 m drift in the binder.
    vec2 cq = vUWP.xz / .4 + cell * 7.;
    vec2 ci = floor(cq), cf = fract(cq), cs = cf * cf * (3. - 2. * cf);
    float cloud = mix(mix(uHash(ci), uHash(ci + vec2(1, 0)), cs.x), mix(uHash(ci + vec2(0, 1)), uHash(ci + 1.), cs.x), cs.y);
    diffuseColor.rgb = vec3(.456, .474, .468) * (.982 + .03 * jit + .03 * cloud);
    // Aggregate: three fleck sizes, 2 to 6 mm. Fine sand in the binder
    // gives a grain that averages out with distance.
    float px = max(fw.x, fw.y) * 1.2;
    float fleck = 0.;
    for (int k = 0; k < 3; k++) {
      float size = k == 0 ? .0032 : k == 1 ? .005 : .0085;
      vec2 q = vUWP.xz / size + float(k) * 17.3;
      float h = uHash(floor(q));
      float r = length(fract(q) - .5 + (vec2(uHash(floor(q) + 5.3), uHash(floor(q) + 9.1)) - .5) * .25);
      float dot1 = 1. - smoothstep(.3, .3 + max(.08, px / size), r);
      dot1 *= 1. - smoothstep(size * .45, size * 1.6, px);
      fleck += (h < .02 ? -dot1 : h > .985 ? dot1 * .8 : 0.);
    }
    float grain = uHash(floor(vUWP.xz / .0012)) - .5;
    diffuseColor.rgb *= 1. + grain * .07 * (1. - smoothstep(.0008, .0024, px));
    diffuseColor.rgb = mix(diffuseColor.rgb, fleck < 0. ? vec3(.07, .078, .082) : vec3(.86, .86, .84), min(abs(fleck), 1.));
    diffuseColor.rgb *= mix(.88, 1., joint);
    roughnessFactor = mix(.45, .12 + .06 * jit, joint);
    metalnessFactor = 0.;
    // Movement joints: a dark sealant bead between stainless edge angles,
    // along the hall axis and across it every ten panels.
    vec2 mjd = vec2(min(abs(abs(vUWP.x) - 6.), abs(abs(vUWP.x) - 15.6)), abs(vUWP.z));
    vec2 mjw = fwidth(vUWP.xz);
    vec2 bead = 1. - smoothstep(vec2(.005), .005 + mjw, mjd);
    vec2 angle = (1. - smoothstep(vec2(.011), .011 + mjw, mjd)) - bead;
    float seal = max(bead.x, bead.y), lip = max(angle.x, angle.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .047, .05), seal);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .57, .58), lip);
    roughnessFactor = mix(roughnessFactor, .75, seal);
    roughnessFactor = mix(roughnessFactor, .22, lip);
    metalnessFactor = mix(metalnessFactor, .9, lip);
    joint *= 1. - seal;
    if (uUnifyMode < .5 && abs(vUWP.x) < 20. && abs(vUWP.z) < 10. && vUWN.y > .8) {
      vec2 p = vUWP.xz;
      float lift = max(cameraPosition.y - vUWP.y, .2);
      vec2 ray = (p - cameraPosition.xz) / lift;
      float blur = .22 + .1 * length(ray);
      vec3 glow = vec3(0.);
      // Linear fittings under the clerestory rails at x = +-11.7 +- 0.205.
      vec2 hit = p + ray * 4.55;
      float rail = band(abs(abs(hit.x) - 11.7), .205, blur) * band(hit.y, 0., 9.75);
      glow += rail * (hit.x < 0. ? vec3(1.,.86,.72) : vec3(.86,.92,1.));
      // Wall-washers under the fascias along both long edges of the hall.
      vec2 edge = p + ray * 4.76;
      glow += .4 * band(abs(edge.y), 9.62, .06 + blur) * band(edge.x, 0., 19.8) * (edge.y < 0. ? vec3(.86,.92,1.) : vec3(1.,.86,.72));
      float facing = inversesqrt(1. + dot(ray, ray));
      float fres = .05 + .95 * pow(1. - facing, 5.);
      totalEmissiveRadiance += glow * joint * (.035 + .7 * fres);
    }
  `, /* glsl */`
    float band(float y, float centre, float width) {
      return 1. - smoothstep(width * .3, width, abs(y - centre));
    }
  `);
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
    // A wet paving joint scatters the reflected rectangular boundary.
    vec2 edge = smoothstep(-bleed,vec2(.16,.12),min(uv,1.-uv));
    float coverage = edge.x*edge.y;
    vec4 cell = side > 0. ? front : back;
    vec3 reflected = textureLod(stationSigns, cell.xy + clamp(uv,.025,.975) * cell.zw, 3.5).rgb;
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

export function tramAds(s) {
  return [[s*15.35,18.28,s>0?4:2,5], [s*9.55,15.5,s>0?1:0,s>0?2:1]];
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
  return finish(level, key, 'platform', /* glsl */`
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
    bool gate = !foot && abs(deck.x) < 40. && (abs(deck.x) > 30. || (abs(deck.x) > 20. && abs(deck.y) < 10.));
    if ((gate || foot || (abs(deck.x) <= 30. && abs(deck.y) >= 10.)) && vUWN.y > .8 && uUnifyMode < 1.5) {
      // The platform is paved. The tramway beyond its edge is asphalt with
      // a darker, smoother wearing course.
      float road = foot ? 0. : step(19.95, deck.y) * step(abs(deck.x), 33.3);
      float paving = road < .5 && (gate || (deck.y > 13. && deck.y < 19.95)) ? min(mask.x, mask.y) : 1.;
      diffuseColor.rgb *= (.53 + .47 * paving) * mix(.84 + .31 * pits.b, .5 + .08 * pits.b, road);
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
          // On the sheltered side a smoother film joins the pools of
          // reflected light. Exposed rail beds keep their rough breakup.
          p = mix(deck, p, .6 + .4 * smoothstep(18.,20.,deck.y));
          // Lit saloon windows and the open doors on the platform side of
          // both cars. Each car spans |x| 5.05-20.15 with its side at z 20.25.
          float y = (20.25 - p.y) / max(.001, ray.y);
          float x = abs(p.x + ray.x * y);
          bool behindCar = false;
          if (x > 5.05 && x < 20.15 && ray.y > 0. && p.y < 20.25 && y < 3.06) {
            behindCar = true;
            float u = x - 12.6, a = abs(u);
            float saloon = stripe(a, 0., 5.95) * (1. - .85 * stripe(abs(a - 2.65), 0., .1))
              * (1. - .85 * stripe(abs(a - 4.6), 0., .1)) * (1. - .85 * stripe(abs(a - .7), 0., .1));
            float doors = stripe(abs(u), 0., .62) + stripe(abs(a - 5.3), 0., .62);
            glow += vec3(1.05,.93,.76) * (stripe(y, 1.83, .7) * saloon + stripe(y, 1.36, 1.08) * doors);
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
            glow += vec3(1.,.8,.56) * (.54 * beam * throwLight + 2.8 * head) + vec3(1.,.06,.04) * 1.6 * tail;
          }
          // Shop windows and fascias across the road, where no car is in the way.
          float shop = (25.64 - p.y) / max(.001, ray.y);
          float sx = p.x + ray.x * shop;
          if (ray.y > 0. && !behindCar && (p.y < 20.25 || p.y > 22.75)) {
            float low = stripe(shop, 1.85, 1.25), fascia = stripe(shop, 3.5, .3);
            glow += vec3(.78,.9,1.) * low * stripe(sx, -28.9, 3.6);
            glow += vec3(1.1,1.2,1.25) * low * stripe(sx, -19.4, 4.5);
            glow += vec3(1.3,.8,.42) * low * stripe(sx, -9.8, 3.7);
            glow += vec3(1.25,.86,.5) * low * stripe(sx, 27.4, 5.1);
            glow += fascia * (vec3(.1,.7,.4) * stripe(sx, -19.4, 4.3) + vec3(1.,.55,.2) * stripe(sx, -9.8, 3.7)
              + vec3(.9,.1,.12) * stripe(sx, 27.4, 4.8) + vec3(.5,.7,1.) * stripe(sx, -28.9, 3.5));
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
        if (!gate && deck.y > 10.) {
          float film = 1. - smoothstep(18.,20.,deck.y);
          sheen = mix(sheen,.4 + .28 * pits.b, .62 * film);
          paving = mix(paving, .5 + .5 * paving, film);
          // Asphalt holds broad shallow pools between the rails rather
          // than a fine speckle.
          float pool = smoothstep(.36, .62, texture2D(uNoise, deck * vec2(.06, .11)).b);
          sheen = mix(sheen, .18 + .9 * pool * (.75 + .25 * fine.r), foot ? .55 : .85 * road);
        }
        // Cool skylight in the shallow film, warm kick from practicals.
        glow += vec3(.073,.088,.119) * (gate ? .44 : .76);
        totalEmissiveRadiance += glow * sheen * paving * uWet * .54;
      }
    }
  `, reflections, { stationSigns: { value: sign.map } });
}
