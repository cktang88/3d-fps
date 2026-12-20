import * as THREE from 'three';

// Keep the uniform arrays for surface shading and weather particles in sync.
export const MAX_INDOOR_VOLUMES = 5;

/**
 * Environment helpers for the level: HDRI analysis/re-orientation, IBL sun clamping, height fog with sun
 * in-scattering (global ShaderChunk override), fake volumetric light shafts and dust motes.
 */

const LUMA = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** Read accessor for an HDR DataTexture (half-float or float RGBA). */
function reader(tex) {
  const { data, width: w, height: h } = tex.image;
  const half = data instanceof Uint16Array;
  const ch = data.length / (w * h);
  const f = half ? (i) => THREE.DataUtils.fromHalfFloat(data[i]) : (i) => data[i];
  return { data, w, h, half, ch, f };
}

/**
 * Rotate the equirect horizontally (column shift) so the sun ends up at azimuth `targetPhi`
 * (three.js convention: dir = (cos phi cos el, sin el, sin phi cos el)). Done on the data so the visible sky,
 * the IBL and the sun light stay consistent by construction. Returns sun info.
 */
export function orientHDR(tex, targetPhi, anchor) {
  const { data, w, h, ch, f } = reader(tex);
  // The packed photographs already have a measured bearing and a masked
  // solar disc. Only a source panorama needs a brightest-pixel search.
  let best = -1, bx = 0, by = 0;
  if (anchor) {
    bx=Math.floor((.5+anchor.phi/(2*Math.PI))*w);
    by=Math.floor((.5-anchor.el/Math.PI)*h);
    const i=(by*w+bx)*ch;
    best=LUMA(f(i),f(i+1),f(i+2));
  } else for (let y = 1; y < h / 2; y += 2) for (let x = 1; x < w - 1; x += 2) {
    const i = (y * w + x) * ch;
    const l = LUMA(f(i), f(i + 1), f(i + 2));
    if (l > best) { best = l; bx = x; by = y; }
  }
  const u0 = (bx + 0.5) / w;
  const uT = targetPhi / (Math.PI * 2) + 0.5;
  const shift = anchor ? 0 : Math.round((u0 - uT) * w);
  if (shift !== 0) {
    const row = new data.constructor(w * ch);
    const s = ((shift % w) + w) % w;
    for (let y = 0; y < h; y++) {
      const o = y * w * ch;
      row.set(data.subarray(o, o + w * ch));
      for (let x = 0; x < w; x++) {
        const src = ((x + s) % w) * ch;
        for (let c = 0; c < ch; c++) data[o + x * ch + c] = row[src + c];
      }
    }
    tex.needsUpdate = true;
  }
  const bxN = (((bx - shift) % w) + w) % w;
  const u = (bxN + 0.5) / w, v = 1 - (by + 0.5) / h;
  const phi = (u - 0.5) * Math.PI * 2, el = (v - 0.5) * Math.PI;
  const dir = new THREE.Vector3(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)).normalize();
  // Colours: horizon ring average, horizon toward the sun, zenith, and the sun's own colour.
  const avg = (rows, uFrom, uTo) => {
    const c = new THREE.Color(0, 0, 0); let n = 0;
    for (const vv of rows) {
      const y = Math.min(h - 1, Math.max(0, Math.round((1 - vv) * h)));
      for (let k = 0; k < 64; k++) {
        const uu = uFrom + (uTo - uFrom) * (k / 63);
        const x = Math.floor(((uu % 1) + 1) % 1 * w) % w;
        const i = (y * w + x) * ch;
        const r = f(i), g = f(i + 1), b = f(i + 2);
        if (LUMA(r, g, b) > 20) continue; // skip the sun disc
        c.r += r; c.g += g; c.b += b; n++;
      }
    }
    return n ? c.multiplyScalar(1 / n) : c;
  };
  const vh = 0.5 + 2.5 / 180; // ~2.5° above horizon
  const horizon = avg([vh, vh + 0.01, vh + 0.02], 0, 1);
  const sunHorizon = avg([vh, vh + 0.015], u - 0.05, u + 0.05);
  const zenith = avg([0.92, 0.96], 0, 1);
  const sunPx = (by * w + bxN) * ch;
  const sunColor = new THREE.Color(f(sunPx), f(sunPx + 1), f(sunPx + 2));
  const m = Math.max(sunColor.r, sunColor.g, sunColor.b) || 1;
  sunColor.multiplyScalar(1 / m);
  return { dir, el, phi, horizon, sunHorizon, zenith, sunColor, peak: best };
}

// Remove the photographed solar disc before adding the one that casts
// shadows. Restrict work to a few degrees around the measured centre.
// The packer and the uncompressed daylight fallback use the same mask.
export function maskSolarCore(tex, { phi, el }) {
  const { data, w, h, half, ch, f } = reader(tex);
  const bx = Math.floor((.5+phi/(2*Math.PI))*w) % w, by = Math.floor((.5-el/Math.PI)*h);
  const cos = Math.max(.01, Math.cos(el));
  const scale = h/1024, dy = Math.ceil(42*scale), dx = Math.min(w/2-1, Math.ceil(dy/cos));
  const ring = [], patch = [];
  for (let y = -dy; y <= dy; y++) {
    if (by+y < 0 || by+y >= h/2) continue;
    for (let x = -dx; x <= dx; x++) {
      const d2 = ((x*cos)**2 + y*y)/(scale*scale);
      if (d2 > 42*42) continue;
      const i = ((by+y)*w + (bx+x+w)%w)*ch;
      const l = LUMA(f(i), f(i+1), f(i+2));
      if (d2 >= 28*28 && d2 <= 40*40) ring.push(l);
      patch.push(i, l, d2);
    }
  }
  ring.sort((a,b)=>a-b);
  const surround = Math.min(2.9, ring[ring.length>>1] ?? 2.9);
  for (let j = 0; j < patch.length; j += 3) {
    const i = patch[j], lum = patch[j+1];
    if (lum <= surround || lum === 0) continue;
    const gain = THREE.MathUtils.lerp(surround/lum, 1,
      THREE.MathUtils.smoothstep(patch[j+2], 10*10, 42*42));
    for (let c = 0; c < 3; c++) {
      const v = f(i+c)*gain;
      data[i+c] = half ? THREE.DataUtils.toHalfFloat(v) : v;
    }
  }
  tex.needsUpdate = true;
}

/** Copy of an HDR equirect with values clamped (removes the sun spike for IBL: the sun is a real light). */
export function clampedHDR(tex, maxV = 12, reduce = false) {
  let { data, w, h, half, ch } = reader(tex);
  let out;
  if (reduce && half && w >= 2048 && w % 2 === 0 && h % 2 === 0) {
    // Only the lighting copy is smaller. Average in linear light after
    // clipping the sun, so a single hot texel cannot brighten the whole block.
    out = new Uint16Array(data.length / 4);
    const row = w * ch;
    const value = new Float32Array(65536);
    for (let i = 0; i < value.length; i++) value[i] = Math.min(maxV, THREE.DataUtils.fromHalfFloat(i));
    let dst = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const start = y * row + x * ch;
      for (let i = start; i < start + ch; i++) {
        const sum = value[data[i]] + value[data[i + ch]] + value[data[i + row]] + value[data[i + row + ch]];
        out[dst++] = THREE.DataUtils.toHalfFloat(sum * 0.25);
      }
    }
    w /= 2; h /= 2;
  } else {
    out = data.slice();
    if (half) {
      const lim = THREE.DataUtils.toHalfFloat(maxV);
      for (let i = 0; i < out.length; i++) if ((out[i] & 0x8000) === 0 && out[i] > lim) out[i] = lim;
    } else {
      for (let i = 0; i < out.length; i++) if (out[i] > maxV) out[i] = maxV;
    }
  }
  const t = new THREE.DataTexture(out, w, h, tex.format, tex.type);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.colorSpace = tex.colorSpace;
  t.flipY = tex.flipY;
  t.magFilter = tex.magFilter; t.minFilter = tex.minFilter; t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

// Box tests in the fog. Maps have at most five indoor volumes today.
export const MAX_FOG_BOXES = 8;

/**
 * The atmosphere's per-map values, shared by every material with fog. The
 * fog chunks below are the same text on every map, so the GPU program cache
 * can serve a gun, an arm or a shadow caster compiled on another map, and a
 * program kept across maps reads the current map's fog.
 *
 * Built-in materials copy their uniforms from THREE.ShaderLib when a program
 * is acquired (UniformsUtils.clone), which clones vectors, colours and arrays
 * of them but keeps any other value by reference. Flat Float32Arrays are
 * therefore shared by every material: they are written in place, never
 * replaced.
 */
export const fogUniforms = {
  // vec4 [0] xyz: sun direction (world), w: height falloff
  //      [1] xyz: sun scatter colour, w: height share
  //      [2] x: 1 - height share, y: scatter strength, z: indoor box count, w: -height falloff * log2(e)
  fogAtmos: { value: new Float32Array(12) },
  // Indoor boxes, a vec4 each: min.x, max.x, min.z, max.z (see installAtmosphere)
  fogBoxes: { value: new Float32Array(4 * MAX_FOG_BOXES) },
  // max.y of each box, four to a vec4
  fogBoxTop: { value: new Float32Array(MAX_FOG_BOXES) },
};
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, fogUniforms);
Object.assign(THREE.UniformsLib.fog, fogUniforms);

const FOG_PARS_VERTEX = `#ifdef USE_FOG
  varying float vFogDepth; varying vec3 vFogWorld;
#endif`;
const FOG_VERTEX = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
const FOG_PARS_FRAGMENT = `#ifdef USE_FOG
  uniform vec3 fogColor; varying float vFogDepth; varying vec3 vFogWorld;
  uniform vec4 fogAtmos[3]; uniform vec4 fogBoxes[${MAX_FOG_BOXES}]; uniform vec4 fogBoxTop[${MAX_FOG_BOXES / 4}];
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear; uniform float fogFar;
  #endif
#endif`;
const FOG_FRAGMENT = `#ifdef USE_FOG
  {
    vec3 fw = vFogWorld;
    float fd = length(fw);
    vec3 fdir = fw / max(fd, 1e-3);
    #ifdef FOG_EXP2
      float HF = fogAtmos[0].w;
      float hc = max(cameraPosition.y, 0.0);
      float dyF = fw.y * HF;
      // exp(-HF x), written as compilers fold it for a constant HF: the fog
      // matches the per-map literal chunks this replaced bit for bit (ANGLE
      // on Mesa); exp() of a uniform HF moved the fog factor by up to 2e-6.
      float hfac = exp2(hc * fogAtmos[2].w) * (abs(dyF) > 1e-3 ? (1.0 - exp2(fw.y * fogAtmos[2].w)) / dyF : 1.0);
      float fogFactor = 1.0 - exp(-fogDensity * fd * (hfac * fogAtmos[1].w + fogAtmos[2].x));
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    vec3 fwp = cameraPosition + fw; float fin = 0.0;
    int fogCount = int(fogAtmos[2].z);
    for (int i = 0; i < ${MAX_FOG_BOXES}; i++) {
      if (i >= fogCount) break;
      vec4 b = fogBoxes[i];
      fin = max(fin, step(b.x, fwp.x) * step(fwp.x, b.y) * step(b.z, fwp.z) * step(fwp.z, b.w) * step(fwp.y, fogBoxTop[i / 4][i % 4]));
    }
    fogFactor *= 1.0 - fin * 0.7; // interiors: much less haze
    #if defined(STANDARD) && NUM_DIR_LIGHTS > 0
      vec3 fogSun = (vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz;
    #else
      vec3 fogSun = fogAtmos[0].xyz;
    #endif
    float sunAmt = pow(max(dot(fdir, fogSun), 0.0), 6.0) * (1.0 - fin);
    vec3 fcol = fogColor + fogAtmos[1].xyz * sunAmt * fogAtmos[2].y;
    #if defined(IRON_BAKE) && defined(FOG_EXP2)
    {
      // A map with a lamp bake (LampBake.js) lights its haze: the wet air
      // along the view scatters the bake's light, about E / 4pi, and far
      // more of it forward, so a lamp seen through the rain wears a glow.
      // Half the flat fog colour stays for the skyglow. Past the bake's
      // reach (40 m) the haze holds the skyglow alone, so far blocks fade
      // to the sky's own horizon colour.
      vec3 ins = vec3(0.0);
      float span = min(fd, 40.0);
      for (int k = 0; k < 3; k++) {
        vec3 q = (cameraPosition + fdir * span * (0.17 + 0.33 * float(k))) * uBakeScale + uBakeOffset;
        vec3 a = texture(uBakeA, q).rgb, b = texture(uBakeB, q).rgb;
        float l = max(dot(a, vec3(0.2126, 0.7152, 0.0722)), 1e-4), bl = length(b);
        float fwd = bl > 1e-5 ? max(dot(b / bl, fdir), 0.0) : 0.0;
        // Three taps at fixed fractions of the ray turn a light's hot core
        // into a sharp disc floating in the haze (a fill light with no
        // fitting shows as an orphan glow). A soft knee keeps the broad
        // lamp-lit haze and flattens the cores; the halos (LampHalos.js)
        // draw the glow round each fitting.
        ins += a * (1.0 + 4.0 * min(bl / l, 1.0) * pow(fwd, 6.0)) / (1.0 + l);
      }
      // Round 8's 0.11 laid a lit veil over the terminal fascia and a fog
      // wedge off the canopy; the haze lit by the lamps is a fainter share.
      vec3 litHaze = fcol * 0.5 + ins * (uBakeGain * 0.06 / 3.0);
      float nearHaze = 1.0 - pow(max(1.0 - fogFactor, 1e-4), span / max(fd, 1e-3));
      fcol = fogFactor > 1e-4 ? (litHaze * nearHaze + fcol * (fogFactor - nearHaze)) / fogFactor : litHaze;
    }
    #endif
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fcol, fogFactor);
  }
#endif`;

/**
 * Global fog override: exponential *height* fog (dense near the ground, thinning with altitude) with
 * forward in-scattering toward the sun, so distance haze glows warm against the light and cool away from it.
 * Must run before shaders compile. Applies to every material with fog enabled. The map's values go
 * into fogUniforms; a later call (another map) only rewrites them.
 */
export function installAtmosphere({ sunDir, sunColor, heightFalloff = 0.07, heightShare = 0.75, scatter = 0.9, indoor = [] }) {
  // The values keep the precision the chunks once printed them with.
  const q = (x, digits) => Number(x.toFixed(digits)), f32 = Math.fround;
  if (indoor.length > MAX_FOG_BOXES) console.warn(`Fog keeps the first ${MAX_FOG_BOXES} of ${indoor.length} indoor volumes`);
  const boxes = indoor.slice(0, MAX_FOG_BOXES), falloff = q(heightFalloff, 4);
  fogUniforms.fogAtmos.value.set([
    q(sunDir.x, 5), q(sunDir.y, 5), q(sunDir.z, 5), falloff,
    q(sunColor.r, 4), q(sunColor.g, 4), q(sunColor.b, 4), q(heightShare, 3),
    q(1 - heightShare, 3), q(scatter, 3), boxes.length, f32(f32(-falloff) * f32(Math.LOG2E)),
  ]);
  // Move fog cutoffs a centimetre inside the wall. Reconstructing a fragment's
  // world position can otherwise alternate between indoor and outdoor on one face.
  const low = x => q(x - 0.01, 2), high = x => q(x + 0.01, 2);
  fogUniforms.fogBoxes.value.fill(0).set(boxes.flatMap(b => [low(b.min.x), high(b.max.x), low(b.min.z), high(b.max.z)]));
  fogUniforms.fogBoxTop.value.fill(0).set(boxes.map(b => high(b.max.y)));
  THREE.ShaderChunk.fog_pars_vertex = FOG_PARS_VERTEX;
  THREE.ShaderChunk.fog_vertex = FOG_VERTEX;
  THREE.ShaderChunk.fog_pars_fragment = FOG_PARS_FRAGMENT;
  THREE.ShaderChunk.fog_fragment = FOG_FRAGMENT;
}

/** Soft gradient texture for light shaft cards (u across, v along the beam). */
function shaftTexture() {
  const W = 64, H = 256;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / (W - 1), v = y / (H - 1);
    const across = Math.pow(Math.sin(Math.PI * u), 1.6);
    const along = Math.pow(1 - v, 1.4) * Math.min(1, v * 14 + 0.25);
    const n = 0.75 + 0.25 * Math.sin(u * 37 + Math.sin(v * 9) * 2) * Math.sin(u * 13 + 1.7);
    const a = across * along * n;
    const i = (y * W + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * Math.min(1, a)); img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  // Row zero belongs at the window (v = 0), with the falloff extending into the room.
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/**
 * Fake volumetric sun shafts through openings: each opening (centre, width, height, wall normal) spawns
 * three crossed additive cards extruded along the sun direction. Cards fade when seen edge-on and glow
 * more when looking toward the sun (forward scattering). Returns { mesh, update(camera) }.
 */
export function buildLightShafts(openings, sunDir, color, { length = 26, intensity = 0.16 } = {}) {
  const L = sunDir.clone().negate().normalize(); // light travel direction
  const pos = [], uv = [], nrm = [];
  const quad = (a, b, c, d, n) => {
    for (const [p, t] of [[a, [0, 0]], [b, [1, 0]], [c, [1, 1]], [a, [0, 0]], [c, [1, 1]], [d, [0, 1]]]) {
      pos.push(p.x, p.y, p.z); uv.push(t[0], t[1]); nrm.push(n.x, n.y, n.z);
    }
  };
  for (const o of openings) {
    const c = o.center, wn = o.normal; // wn: wall normal pointing toward the sun side
    const tang = new THREE.Vector3(0, 1, 0).cross(wn).normalize(); // horizontal along wall
    const len = o.length ?? length;
    for (let k = 0; k < 3; k++) {
      // Card spanning the opening: k=0 width-wise, k=1 height-wise, k=2 diagonal.
      const ax = k === 0 ? tang.clone().multiplyScalar(o.w / 2)
        : k === 1 ? new THREE.Vector3(0, o.h / 2, 0)
          : tang.clone().multiplyScalar(o.w / 2).add(new THREE.Vector3(0, o.h / 2, 0)).multiplyScalar(0.8);
      const a = c.clone().sub(ax), b = c.clone().add(ax);
      const a2 = a.clone().addScaledVector(L, len), b2 = b.clone().addScaledVector(L, len);
      const n = ax.clone().cross(L).normalize();
      quad(a, b, b2, a2, n);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      tShaft: { value: shaftTexture() }, uColor: { value: color.clone() }, uIntensity: { value: intensity },
      uLightDir: { value: L }, uTime: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D tShaft; uniform vec3 uColor; uniform float uIntensity; uniform vec3 uLightDir; uniform float uTime;
      varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main() {
        vec3 V = normalize(vW - cameraPosition);
        float edge = abs(dot(normalize(vN), V));
        float face = smoothstep(0.05, 0.5, edge);
        // Incoming sunlight travels along uLightDir. Scattered light travels toward the eye.
        float fwd = 0.35 + 1.4 * pow(max(dot(-V, uLightDir), 0.0), 4.0);
        float s = texture2D(tShaft, vUv).r;
        float flick = 0.9 + 0.1 * sin(uTime * 0.7 + vW.x * 0.3);
        float near = smoothstep(0.4, 2.5, length(vW - cameraPosition));
        gl_FragColor = vec4(uColor * s * face * fwd * uIntensity * flick * near, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/** Dust motes drifting inside given boxes (sparkle when lit along the light direction). */
export function buildDust(boxes, count, color, sunDir) {
  const pos = [], seed = [];
  let s = 4242; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    const b = boxes[i % boxes.length];
    pos.push(b.min.x + R() * (b.max.x - b.min.x), b.min.y + R() * (b.max.y - b.min.y), b.min.z + R() * (b.max.z - b.min.z));
    seed.push(R());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: color.clone() }, uLightDir: { value: sunDir.clone().negate() } },
    vertexShader: /* glsl */`
      attribute float seed; uniform float uTime; uniform vec3 uLightDir; varying float vA;
      void main() {
        vec3 p = position;
        float t = uTime * (0.05 + seed * 0.08);
        p += vec3(sin(t * 2.1 + seed * 40.0) * 0.6, sin(t * 1.3 + seed * 17.0) * 0.4 - fract(t * 0.1 + seed) * 0.6, cos(t * 1.7 + seed * 23.0) * 0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // Fine particles catch the sunlight briefly, fading out before they reach the lens.
        float depth = max(-mv.z, 0.01);
        gl_PointSize = clamp((6.0 + 3.0 * seed) / depth, 1.0, 1.8);
        float fade = smoothstep(1.2, 2.8, depth) * (1.0 - smoothstep(5.0, 12.0, depth));
        float glint = smoothstep(0.1, 0.95, sin(uTime * (0.4 + seed * 0.5) + seed * 50.0));
        float sun = max(dot(normalize(cameraPosition - p), uLightDir), 0.0);
        vA = fade * glint * (0.08 + 0.16 * sun * sun);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5; float r = dot(d, d);
        float a = (1.0 - smoothstep(0.0, 0.25, r)) * vA;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

/**
 * Sky reflection grade. The IBL is the sun-clamped panorama times the scene's
 * environment intensity; the sky drawn behind the level is the same panorama
 * through the sky dome's weather grade (Level.js: the cloud deck replaces
 * most of the photographed sky in rain, the upper sky is greyed and dimmed
 * on the storm maps, and the dome is tinted for the time of day). A wet road
 * mirrors the sky it is under, so the reflections take the ratio of the two,
 * in two bands of elevation (low sky, upper sky). Mirrors the dome shader's
 * grade; returns [low, upper] per-channel gains, each at most 1.
 * The direct sun is already present in the lighting model.
 */
export function skySpecGain(tex, opts) {
  const { w, h, ch, f } = reader(tex);
  const { sunDir, tint, haze, env = 1, clampV = 6 } = opts;
  const cloud = Math.max(0, opts.cloud ?? 0);
  const tintChannels = tint.toArray(), hazeChannels = haze.toArray();
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Two bands: the low sky (what a floor mirrors at the grazing angles that
  // fill most of the screen) and the upper sky (steep views, puddles at the feet).
  const bands = [[0, 12], [25, 90]].map(([lo, hi]) => ({ lo: lo * Math.PI / 180, hi: hi * Math.PI / 180, graded: [0, 0, 0], raw: [0, 0, 0] }));
  const rows = 36, cols = 64;
  for (let j = 0; j < rows; j++) {
    const el = (j + 0.5) / rows * Math.PI / 2, wgt = Math.cos(el);
    const band = bands.find((b) => el >= b.lo && el < b.hi);
    if (!band) continue;
    const y = Math.min(h - 1, Math.floor((0.5 - el / Math.PI) * h));
    for (let k = 0; k < cols; k++) {
      const phi = ((k + 0.5) / cols - 0.5) * Math.PI * 2;
      const x = Math.min(w - 1, Math.floor((k + 0.5) / cols * w));
      const i = (y * w + x) * ch;
      const px = [f(i), f(i + 1), f(i + 2)];
      const d = [Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el)];
      const facing = Math.max(0, d[0] * sunDir.x + d[1] * sunDir.y + d[2] * sunDir.z);
      // Match DaySky.js except for the direct disc and halo.
      const side = sm(.01,.56,d[1]) * (1 - facing**6) * (1-sm(.22,.65,sunDir.y));
      const horizon = (1-sm(0,.15+.17*cloud,d[1])) * (.34+.50*cloud);
      const source = px.map(v => Math.min(v,12)), l = LUMA(...source);
      const grey = l / (1 + .19*l);
      for (let n = 0; n < 3; n++) {
        const base = source[n] / (1+.15*l), overcast = [.83,.91,1][n] * grey;
        const colour = (base + (overcast-base) * (.64*cloud))
          * (1 - side * [.34,.25,.06][n]) * tintChannels[n];
        const graded = colour + (hazeChannels[n]-colour) * horizon;
        band.graded[n] += wgt * graded;
        band.raw[n] += wgt * Math.min(px[n], clampV) * env;
      }
    }
  }
  return bands.map((b) => b.graded.map((v, n) => Math.min(1, Math.max(0.05, v / Math.max(1e-6, b.raw[n])))));
}
