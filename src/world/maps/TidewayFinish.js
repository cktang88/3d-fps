// Shared by the gate openings, sign surrounds, pier fittings and wet deck.
export const gateOffset = 3.1;
export const platformPosts = [-18, -11, -5.55, 0.6, 5.55, 11, 18];

// Preserve the source scans, contact dirt and shared precipitation uniforms.
// Only Tideway's copies use the station lights and occupied office floors.
function finish(level, key, suffix, code, functions = '', uniforms = {}) {
  const base = level.mats.get(key);
  const m = base.clone();
  level.mats.surfaceOf.set(m, level.mats.surface(base));
  m.customProgramCacheKey = () => base.customProgramCacheKey() + '|tideway-' + suffix;
  m.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = functions + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + code);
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
    if (abs(vUWN.y) < .5 && facade.y > 3. && (abs(facade.x) > 42. || abs(facade.z) > 28.)) {
      float occupied = uHash(floor(bay) + floor(facade.xz * .01) * 17.);
      vec2 opening = 1. - smoothstep(vec2(.351,.212) - aa, vec2(.351,.212) + aa, abs(pane - .5));
      float divider = smoothstep(.011, .017 + aa.x, abs(pane.x - .52));
      float lamp = opening.x * opening.y * (.33 + .67 * divider) * smoothstep(.62, .99, occupied);
      diffuseColor.rgb *= .53 + .24 * occupied;
      totalEmissiveRadiance += lamp * (.06 + .62 * pane.y * pane.y) *
        mix(vec3(.50,.74,1.), vec3(1.,.65,.32), fract(occupied * 84.));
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
    bool gate = abs(deck.x) > 30. && abs(deck.x) < 40.;
    if ((gate || (abs(deck.x) < 29. && abs(deck.y) >= 10.)) && vUWN.y > .8 && uUnifyMode < 1.5) {
      float paving = (gate || deck.y > 13.) ? min(mask.x, mask.y) : 1.;
      diffuseColor.rgb *= (.53 + .47 * paving) * (.84 + .31 * pits.b);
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
          vec3 route = p.x > 0. ? vec3(.07,.82,.87) : vec3(.77,.12,.29);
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
            glow += stripe(canopy, 4.85, .32) * vec3(1.,.04,.19);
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
          float height = (-33. - p.y) / min(-.001,ray.y);
          // The ship stops at the bow. Its windows reflect only on
          // exposed planking and each casting has its own dark interval.
          float hullX = p.x + ray.x * height;
          float port = abs(fract(hullX / 2.2 + .5) - .5);
          float cabin = abs(fract(hullX / 1.45) - .5);
          float clearDeck = 1. - stripe(deck.x,0.,11.) * stripe(deck.y,-20.,3.1);
          glow += clearDeck * stripe(hullX,0.,23.) * vec3(1.85,.88,.23) * stripe(port,0.,.24) * stripe(height,2.09,.51);
          glow += clearDeck * stripe(hullX,0.,18.) * stripe(cabin,0.,.45)
            * vec3(1.12,.56,.19) * (stripe(height,5.,.79) + stripe(height,7.83,.69));
          ${reflectAds(sign, quayAds)}
          float tread = (18. - abs(p.x)) / min(-.001, ray.x * sign(p.x));
          float offset = abs(p.y + 20. + ray.y * tread);
          glow += vec3(.04,.92,1.) * stripe(tread,.16,.12) * stripe(offset,1.52,.56);
        }
        float sheen = .06 + .98 * smoothstep(.38,.68,pits.b * .39 + fine.g * .41 + pits.a * .2);
        sheen *= .42 + .94 * fine.r;
        if (!gate && deck.y > 10.) {
          float film = 1. - smoothstep(18.,20.,deck.y);
          sheen = mix(sheen,.4 + .28 * pits.b, .62 * film);
          paving = mix(paving, .5 + .5 * paving, film);
        }
        // Cool skylight in the shallow film, warm kick from practicals.
        glow += vec3(.073,.088,.119) * (gate ? .44 : .76);
        totalEmissiveRadiance += glow * sheen * paving * uWet * .54;
      }
    }
  `, reflections, { stationSigns: { value: sign.map } });
}
