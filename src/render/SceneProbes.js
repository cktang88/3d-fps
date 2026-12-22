import * as THREE from 'three';
import { copyToSlot } from './LightPool.js';
import { CubeUVPMREMGenerator, CUBE_UV_GLSL } from './CubeUVPMREM.js';

/**
 * Scene-captured reflection probes. A night map is lit by its own lamps, so a
 * sky panorama is the wrong thing for its glass, paint and wet ground to
 * reflect. Each probe renders the lit level once into a cube from a point in
 * its region. PMREM prefilters it into the cube-UV layout (three r186's, which
 * CubeUVPMREM.js keeps: r187+ prefilters into cube maps), and all probes are
 * packed into one atlas, so a material gains a single sampler. Fragments inside a probe's box sample it, with the reflected ray
 * parallax-corrected against the box, and blend to the panorama outside.
 *
 * Level contract: `level.probes = [{ pos: [x, y, z], min: [...], max: [...],
 * gain?, mirror?: index, interior? }]`. A `mirror` entry reuses that
 * probe's capture flipped in x (symmetric rooms on either side of the map).
 * An `interior` probe serves only a camera inside its box: a tram saloon's
 * windows mirror the lit car from within, while its skin outside does not.
 */
export const MAX_PROBES = 10;
const COLS = 2;
const FADE = 0.25; // metres inside a probe box over which it fades in (pad boxes past their walls)

export const probeUniforms = {
  uProbeAtlas: { value: null },
  uProbeOn: { value: 0 },
  uProbeCount: { value: 0 },
  uProbeGain: { value: 1 },
  uProbeDiffuse: { value: 0.22 },
  uProbeMin: { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector3()) },
  uProbeMax: { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector3()) },
  uProbePos: { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector3()) },
  // x, y: atlas cell; z: 1 to mirror x; w: gain, negative for an interior probe
  uProbeParam: { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector4()) },
  // x: baked lamp irradiance at the probe; y: how far its light follows the bake
  uProbeNorm: { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector2()) },
  // Outdoor fill (Conditions NIGHT.skyFill): the cloud deck's glow and the
  // town's bounce on surfaces an outdoor probe serves; 1 marks those probes.
  uProbeSky: { value: new THREE.Color(0, 0, 0) },
  uProbeOut: { value: new Array(MAX_PROBES).fill(0) },
};

/** Active layout, set by setupProbes() before any program compiles; null when the map has none. */
let layout = null;
export const probeLayout = () => layout;

// Tideway captures eight cubes twice. Halve the CPU rasterizer's face
// dimension before allocating the atlas, filtering or reading cache cells.
export function setupLevelProbes(defs, gpuInfo) {
  return setupProbes(defs, gpuInfo?.software ? 128 : 256);
}

/** Declare the map's probes. Programs compiled afterwards carry the probe code. */
export function setupProbes(defs, size = 256) {
  layout = null;
  probeUniforms.uProbeOn.value = 0;
  probeUniforms.uProbeCount.value = 0;
  probeUniforms.uProbeSky.value.setRGB(0, 0, 0);
  if (!defs?.length) return null;
  defs = defs.slice(0, MAX_PROBES);
  const cells = defs.filter(d => d.mirror === undefined).length;
  const w = 3 * Math.max(size, 112), h = 4 * size;
  layout = { size, defs, w, h, cols: Math.min(COLS, cells), rows: Math.ceil(cells / COLS), maxMip: Math.log2(size) };
  const u = probeUniforms;
  u.uProbeCount.value = defs.length;
  let cell = 0;
  defs.forEach((d, i) => {
    u.uProbeMin.value[i].fromArray(d.min);
    u.uProbeMax.value[i].fromArray(d.max);
    u.uProbePos.value[i].fromArray(d.pos);
    if (d.mirror === undefined) d.cell = cell++;
  });
  defs.forEach((d, i) => {
    const c = d.mirror === undefined ? d.cell : defs[d.mirror].cell;
    u.uProbeParam.value[i].set(c % COLS, Math.floor(c / COLS), d.mirror === undefined ? 0 : 1, (d.gain ?? 1) * (d.interior ? -1 : 1));
    u.uProbeNorm.value[i].set(d.bakeLum ?? 0, d.bakeLum > 0 ? d.norm ?? 0 : 0);
    // A room's probe (norm: the hall, a lobby, a tram saloon) takes no sky.
    u.uProbeOut.value[i] = d.outdoor ?? (d.norm || d.interior ? 0 : 1);
  });
  return layout;
}

const PROBE_VERT_PARS = /* glsl */`
varying vec3 vPrbW;`;
const PROBE_VERT = /* glsl */`
{
  vec4 pw = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    pw = instanceMatrix * pw;
  #endif
  #ifdef USE_BATCHING
    pw = batchingMatrix * pw;
  #endif
  vPrbW = (modelMatrix * pw).xyz;
}`;

// The atlas lookup shared by lit materials and the screen-space pass:
// probeSample(cell, dir, roughness), with its own copy of r186's cube-UV
// helpers (cuv*: three r187+ dropped them and defines its own roughnessToMip).
function atlasGlsl(L) {
  const f = (v) => Number(v).toFixed(1);
  return /* glsl */`
#define PROBE_MAX_MIP ${f(L.maxMip)}
#ifndef ENVMAP_TYPE_CUBE_UV
#define ENVMAP_TYPE_CUBE_UV
#endif
#define CUBEUV_TEXEL_WIDTH 1.0
#define CUBEUV_TEXEL_HEIGHT 1.0
#define CUBEUV_MAX_MIP PROBE_MAX_MIP
${CUBE_UV_GLSL}
uniform sampler2D uProbeAtlas;
uniform float uProbeOn; uniform int uProbeCount; uniform float uProbeGain; uniform float uProbeDiffuse;
uniform vec3 uProbeSky; uniform float uProbeOut[${MAX_PROBES}];
uniform vec3 uProbeMin[${MAX_PROBES}]; uniform vec3 uProbeMax[${MAX_PROBES}];
uniform vec3 uProbePos[${MAX_PROBES}]; uniform vec4 uProbeParam[${MAX_PROBES}];
vec3 probeBilinear(vec2 cell, vec3 direction, float mipInt) {
  float face = cuvGetFace(direction);
  float filterInt = max(cubeUV_minMipLevel - mipInt, 0.0);
  mipInt = max(mipInt, cubeUV_minMipLevel);
  float faceSize = exp2(mipInt);
  highp vec2 uv = cuvGetUV(direction, face) * (faceSize - 2.0) + 1.0;
  if (face > 2.0) { uv.y += faceSize; face -= 3.0; }
  uv.x += face * faceSize;
  uv.x += filterInt * 3.0 * cubeUV_minTileSize;
  uv.y += 4.0 * (exp2(PROBE_MAX_MIP) - faceSize);
  uv += cell * vec2(${f(L.w)}, ${f(L.h)});
  uv *= vec2(${(1 / (L.w * L.cols)).toPrecision(9)}, ${(1 / (L.h * L.rows)).toPrecision(9)});
  return textureGrad(uProbeAtlas, uv, vec2(0.0), vec2(0.0)).rgb;
}
vec3 probeSample(vec2 cell, vec3 dir, float roughness) {
  float mip = clamp(cuvRoughnessToMip(roughness), cubeUV_m0, PROBE_MAX_MIP);
  float mipF = fract(mip), mipInt = floor(mip);
  vec3 c0 = probeBilinear(cell, dir, mipInt);
  if (mipF == 0.0) return c0;
  return mix(c0, probeBilinear(cell, dir, mipInt + 1.0), mipF);
}`;
}

function probeGlsl(L) {
  const f = (v) => Number(v).toFixed(1);
  return /* glsl */`
varying vec3 vPrbW;
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
${atlasGlsl(L)}
float probeWeight(int i, vec3 P) {
  vec3 d = min(P - uProbeMin[i], uProbeMax[i] - P);
  if (min(min(d.x, d.y), d.z) <= 0.0) return 0.0;
  // An interior probe (negative gain) serves only a camera inside its box:
  // from outside, the same surfaces show the surroundings instead.
  if (uProbeParam[i].w < 0.0) {
    vec3 c = min(cameraPosition - uProbeMin[i], uProbeMax[i] - cameraPosition);
    if (min(min(c.x, c.y), c.z) <= 0.0) return 0.0;
  }
  vec3 a = smoothstep(0.0, ${f(FADE)}, d);
  return a.x * a.y * a.z;
}
float probeCoverAt(vec3 P) {
  float k = 0.0;
  if (uProbeOn < 0.5) return k;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    if (i >= uProbeCount) break;
    k = max(k, probeWeight(i, P));
  }
  return k;
}
// A probe holds the light at its own centre, the same across its room. In a
// room that follows the bake, its light is scaled down where the lamp bake
// here is below the room's median, so it falls off away from the fittings
// (a lightmap-normalised probe). nrm: x the bake here, y how far to follow.
#ifdef IRON_BAKE
uniform vec2 uProbeNorm[${MAX_PROBES}];
float probeBakeAt(vec3 P, vec3 N) {
  vec3 q = (P + N * vec3(0.45, 0.24, 0.45)) * uBakeScale + uBakeOffset;
  return dot(texture(uBakeA, q).rgb, vec3(0.2126, 0.7152, 0.0722)) * uBakeGain;
}
#endif
// Blend the panorama sample g toward every probe whose box holds P. R is a
// world direction; rough lobes keep less parallax, like the lobe itself.
vec3 probeBlend(vec3 P, vec3 R, float roughness, vec3 g, float k, vec2 nrm) {
  if (uProbeOn < 0.5) return g;
  vec3 acc = g;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    if (i >= uProbeCount) break;
    float w = probeWeight(i, P);
    if (w <= 0.0) continue;
    vec3 Rs = R + vec3(R.x < 0.0 ? -1e-5 : 1e-5, R.y < 0.0 ? -1e-5 : 1e-5, R.z < 0.0 ? -1e-5 : 1e-5);
    vec3 t = max((uProbeMax[i] - P) / Rs, (uProbeMin[i] - P) / Rs);
    float dist = max(min(min(t.x, t.y), t.z), 0.0);
    vec3 dir = normalize(P + R * dist - uProbePos[i]);
    dir = normalize(mix(dir, R, smoothstep(0.55, 1.0, roughness)));
    vec4 prm = uProbeParam[i];
    if (prm.z > 0.5) dir.x = -dir.x;
    float s = uProbeGain * abs(prm.w) * k;
    #ifdef IRON_BAKE
      float follow = uProbeNorm[i].y * nrm.y;
      if (follow > 0.0) s *= mix(1.0, clamp(nrm.x / max(uProbeNorm[i].x, 1e-3), 0.3, 1.0), follow);
    #endif
    acc = mix(acc, probeSample(prm.xy, dir, roughness) * s, w);
  }
  return acc;
}
vec2 probeNorm(vec3 wn, float amount) {
  #ifdef IRON_BAKE
    return vec2(probeBakeAt(vPrbW, wn), amount);
  #else
    return vec2(0.0);
  #endif
}
// Outdoors the overcast's glow and the town's bounce reach every surface a
// little, most from above: a soft fill where an outdoor probe serves.
vec3 probeSkyFill(vec3 P, vec3 wn) {
  if (uProbeOn < 0.5) return vec3(0.0);
  float k = 0.0;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    if (i >= uProbeCount) break;
    float w = probeWeight(i, P);
    if (w > 0.0) k = mix(k, uProbeOut[i], w);
  }
  return uProbeSky * (uProbeGain * k * (0.62 + 0.38 * wn.y));
}
vec4 probeIrradianceCube(vec3 wn) {
  // The capture sees the lamps themselves, whose direct light the lamp bake
  // already gives: keep about the bounce share of its irradiance.
  vec3 irr = probeBlend(vPrbW, wn, 1.0, textureLod(envMap, envMapRotation * wn, ENVMAP_MAX_LOD).rgb, uProbeDiffuse, probeNorm(wn, 1.0));
  return vec4(irr + probeSkyFill(vPrbW, wn), 1.0);
}
vec4 probeRadianceCube(vec3 R, float roughness, vec3 wn) {
  vec3 g = textureLod(envMap, envMapRotation * R, roughnessToMip(roughness)).rgb;
  // A rough lobe gathers light much as the diffuse does: it follows the bake
  // too. A glossy one mirrors the lamps themselves and keeps the capture.
  vec2 nrm = probeNorm(wn, smoothstep(0.45, 0.9, roughness));
  // A rain film or polished floor smears reflections along the view: lamps
  // and signs streak vertically on wet paving. Glossy up-facing surfaces
  // take a sharper lobe spread over three elevations instead of one.
#ifdef PROBE_STREAK_FILM
  // A material that defines this spaces the taps no further apart than
  // the lobe each one samples: a lamp draws one continuous streak, longest
  // at grazing angles, and still water keeps a single sharp image.
  float streak = smoothstep(0.75, 0.95, wn.y) * (1.0 - smoothstep(0.3, 0.55, roughness)) * step(0.5, uProbeOn);
  if (streak <= 0.0) return vec4(probeBlend(vPrbW, R, roughness, g, 1.0, nrm), 1.0);
  // Even a puddle's rain rings stretch what it shows along the view, and a
  // capture cannot hold a mirror-sharp image of things far from its centre
  // (they smear into blocks). Pools read the probe no sharper than 0.08
  // and always streak a little.
  float r = max(roughness * mix(1.0, 0.55, streak), 0.08 * streak), a = (0.9 * roughness * roughness + 0.03) * streak * (1.0 - R.y * R.y);
#elif defined(PROBE_STREAK)
  float streak = smoothstep(0.75, 0.95, wn.y) * (1.0 - smoothstep(0.12, 0.45, roughness)) * step(0.5, uProbeOn);
  if (streak <= 0.0) return vec4(probeBlend(vPrbW, R, roughness, g, 1.0, nrm), 1.0);
  float r = roughness * mix(1.0, 0.5, streak), a = (0.05 + roughness * 0.9) * streak;
#else
  // Props and interiors keep the plain lobe: a bin lid or a car roof is no
  // rain-filmed ground.
  return vec4(probeBlend(vPrbW, R, roughness, g, 1.0, nrm), 1.0);
  float r = roughness, a = 0.0;
#endif
  vec3 hi = normalize(R + vec3(0.0, a, 0.0)), lo = R - vec3(0.0, a, 0.0);
  lo.y = max(lo.y, 0.02);
  vec3 c = probeBlend(vPrbW, R, r, g, 1.0, nrm) * 0.4
    + probeBlend(vPrbW, hi, r, g, 1.0, nrm) * 0.3
    + probeBlend(vPrbW, normalize(lo), r, g, 1.0, nrm) * 0.3;
  return vec4(c, 1.0);
}
#define IRON_PROBE
#else
float probeCoverAt(vec3 P) { return 0.0; }
#endif
`;
}

/**
 * GLSL for a fullscreen pass (Ssr.js): `vec3 probeEstimate(vec3 P, vec3 R,
 * float roughness)`, the box-projected probe radiance a surface at world P
 * reflects along R, as a lit material reads it (without the bake's
 * normalisation). `cam` names a vec3 uniform holding the camera position,
 * for interior probes; bind probeUniforms to the material. A stub returning
 * black when the map declares no probes.
 */
export function probeEstimateGlsl(cam = 'cameraPosition') {
  const L = layout;
  if (!L) return 'vec3 probeEstimate(vec3 P, vec3 R, float roughness) { return vec3(0.0); }';
  return /* glsl */`
${atlasGlsl(L)}
float probeWeightEst(int i, vec3 P) {
  vec3 d = min(P - uProbeMin[i], uProbeMax[i] - P);
  if (min(min(d.x, d.y), d.z) <= 0.0) return 0.0;
  if (uProbeParam[i].w < 0.0) {
    vec3 c = min(${cam} - uProbeMin[i], uProbeMax[i] - ${cam});
    if (min(min(c.x, c.y), c.z) <= 0.0) return 0.0;
  }
  vec3 a = smoothstep(0.0, ${FADE.toFixed(2)}, d);
  return a.x * a.y * a.z;
}
vec3 probeEstimate(vec3 P, vec3 R, float roughness) {
  vec3 acc = vec3(0.0);
  if (uProbeOn < 0.5) return acc;
  for (int i = 0; i < ${MAX_PROBES}; i++) {
    if (i >= uProbeCount) break;
    float w = probeWeightEst(i, P);
    if (w <= 0.0) continue;
    vec3 Rs = R + vec3(R.x < 0.0 ? -1e-5 : 1e-5, R.y < 0.0 ? -1e-5 : 1e-5, R.z < 0.0 ? -1e-5 : 1e-5);
    vec3 t = max((uProbeMax[i] - P) / Rs, (uProbeMin[i] - P) / Rs);
    vec3 dir = normalize(P + R * max(min(min(t.x, t.y), t.z), 0.0) - uProbePos[i]);
    dir = normalize(mix(dir, R, smoothstep(0.55, 1.0, roughness)));
    vec4 prm = uProbeParam[i];
    if (prm.z > 0.5) dir.x = -dir.x;
    acc = mix(acc, probeSample(prm.xy, dir, roughness) * (uProbeGain * abs(prm.w)), w);
  }
  return acc;
}`;
}

/**
 * Glass that mirrors its surroundings (shop windows, curtain walls, doors):
 * a Fresnel reflection (Schlick, F0 0.04 by default, strong at grazing
 * angles) of the nearest probe, box-projected, taken from the probe on the
 * viewer's side of the pane, so the hall face of a curtain wall shows the
 * lit hall and its street face the street. It replaces the material's own
 * environment reflection and is divided by the pane's alpha (blending
 * scales it back), like Materials.applyGlassSpecular, which it stands in
 * for. Opts: f0, strength (scales the reflection), side (metres the lookup
 * is pushed towards the viewer, default 0.35). Call before the level's
 * programs compile; harmless on a map without probes (plain envmap then).
 *   probeGlass(level.mats.get('glass').clone(), { strength: 1.2 })
 */
export function probeGlass(mat, { f0 = 0.04, strength = 1, side = 0.35 } = {}) {
  if (!mat || mat.userData.probeGlass) return mat;
  if (!(mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial)) return mat;
  // Apply the alpha compensation here unless applyGlassSpecular already has.
  const compensate = !mat.userData.glassSpec;
  mat.userData.probeGlass = true;
  mat.userData.glassSpec = true;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    #if defined(IRON_PROBE)
    {
      vec3 gV = normalize(cameraPosition - vPrbW);
      vec3 gN = inverseTransformDirection(normal, viewMatrix);
      if (dot(gN, gV) < 0.0) gN = -gN;
      float gCos = clamp(dot(gN, gV), 0.0, 1.0), gR = material.roughness;
      vec3 gRw = reflect(-gV, gN);
      // Schlick with the roughness cap at grazing (rough glass stays milder).
      float gF = ${f0.toFixed(3)} + (max(1.0 - gR, ${f0.toFixed(3)}) - ${f0.toFixed(3)}) * pow(1.0 - gCos, 5.0);
      vec3 gEnv = textureLod(envMap, envMapRotation * gRw, roughnessToMip(gR)).rgb * envMapIntensity;
      gEnv = probeBlend(vPrbW + gN * ${side.toFixed(2)}, gRw, gR, gEnv, envMapIntensity, vec2(0.0));
      reflectedLight.indirectSpecular = gEnv * gF * ${strength.toFixed(3)};
    }
    #endif`)
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance; vec3 glassSpecP = totalSpecular;')
      .replace('#include <opaque_fragment>', `${compensate ? 'outgoingLight += glassSpecP * ( 1.0 / max( diffuseColor.a, 0.08 ) - 1.0 );' : ''}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + `|probeGlass${f0}${strength}${side}${compensate ? 'c' : ''}`;
  mat.needsUpdate = true;
  return mat;
}

let patchedChunk = null;
function physicalChunk() {
  if (patchedChunk) return patchedChunk;
  const src = THREE.ShaderChunk.envmap_physical_pars_fragment;
  const irr = 'textureLod( envMap, envMapRotation * worldNormal, ENVMAP_MAX_LOD )';
  const rad = 'textureLod( envMap, envMapRotation * reflectVec, roughnessToMip( roughness ) )';
  if (!src.includes(irr) || !src.includes(rad)) return null;
  patchedChunk = src.replace(irr, 'probeIrradianceCube( worldNormal )').replace(rad, 'probeRadianceCube( reflectVec, roughness, transformDirectionByInverseViewMatrix( normal, viewMatrix ) )');
  return patchedChunk;
}

/**
 * Patch a lit material to read the probes. Idempotent; a no-op when the map
 * declares none, or for materials that never sample an environment.
 */
export function applyProbes(mat) {
  if (!layout || !mat || mat.userData.probes) return;
  if (!(mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial)) return;
  const chunk = physicalChunk();
  if (!chunk) return;
  const L = layout, key = `|probe${L.size}x${L.cols}x${L.rows}`;
  mat.userData.probes = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    // A copy whose hook calls its source's can arrive with the probes in.
    if (sh.vertexShader.includes('varying vec3 vPrbW;')) return;
    Object.assign(sh.uniforms, probeUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + PROBE_VERT_PARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + PROBE_VERT);
    sh.fragmentShader = (probeStreaks(mat) ? '#define PROBE_STREAK\n' : '') + sh.fragmentShader
      .replace('#include <envmap_physical_pars_fragment>', probeGlsl(L) + chunk);
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + key + (probeStreaks(mat) ? 'S' : '');
  mat.needsUpdate = true;
}

// Open ground that takes a rain film (it holds puddles, or wets right
// through) streaks lamps along the view. Other materials keep the plain
// lobe unless they set userData.probeStreak.
function probeStreaks(mat) {
  const u = mat.userData.unify;
  return mat.userData.probeStreak ?? ((u?.puddle ?? 0) > 0 || (u?.wet ?? 0) >= 1);
}

const _frustum = new THREE.Frustum(), _m = new THREE.Matrix4(), _sph = new THREE.Sphere(), _p = new THREE.Vector3();

// Light the pool's physical slots with the lamps a capture face sees, nearest first.
function lightFace(pool, cam, eye) {
  if (!pool) return;
  _frustum.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const cands = [];
  for (const l of pool.logical) {
    if (!(l.intensity > 0) || !pool._visibleChain(l)) continue;
    const p = l.getWorldPosition(new THREE.Vector3());
    const range = l.distance > 0 ? l.distance : 1e4;
    if (!_frustum.intersectsSphere(_sph.set(p, range + 2))) continue;
    const d = p.distanceTo(eye);
    if (l.distance > 0 && d > range + 40) continue;
    cands.push({ l, p, score: Math.max(0, d - range * 0.5) - Math.min(30, l.intensity) * 0.05 });
  }
  cands.sort((a, b) => a.score - b.score);
  pool.slots.forEach((s, i) => {
    const c = cands[i], L = s.light;
    s.src = null; s.fading = false;
    if (!c) { L.intensity = 0; return; }
    // The same encoding as a game frame, so a capture does not add a baked
    // lamp's diffuse on top of the bake.
    copyToSlot(L, c.l); L.position.copy(c.p);
  });
}

function copyMaterial() {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { src: { value: null }, offset: { value: new THREE.Vector2() } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform highp sampler2D src; uniform vec2 offset; layout(location = 0) out highp vec4 probeOut;\n'
      + 'void main() { probeOut = texelFetch(src, ivec2(gl_FragCoord.xy - offset), 0); }',
    depthTest: false, depthWrite: false,
  });
}

/**
 * Render every probe and fill the atlas. Call once the level, its lights and
 * its programs exist. Two passes: the second sees the first's reflections.
 * Returns { ms, atlas, draws } or null when the map declares no probes.
 */
export function captureProbes(game, opts) {
  const job = probeCapture(game, opts);
  if (!job) return null;
  while (!job.step(Infinity));
  return job.result;
}

/**
 * The same capture as a resumable job: `step(budgetMs)` renders cube faces
 * until the budget is spent and returns true once the atlas is complete.
 * Between steps the scene, the PVS and the light pool are left as the game
 * had them, so other frames can draw in between. `cancel()` releases it.
 *
 * The PVS stays off while a probe draws: the capture is also the first draw
 * of every level program before play, not only of those near a probe.
 */
export function probeCapture(game, { passes = 2, warm = false, size } = {}) {
  const L = layout;
  if (!L) return null;
  const R = game.renderer, r = R.renderer, scene = R.scene, level = game.level, u = probeUniforms;
  const W = L.w * L.cols, H = L.h * L.rows;
  // `warm` draws one small cube that reaches the whole map, into the same
  // target format: the first draw of every level program, which the capture
  // also gave a load that restored the atlas instead (render/ProbeCache.js).
  const atlas = warm ? null : probeAtlas();
  const cube = new THREE.WebGLCubeRenderTarget(size ?? L.size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter });
  const cam = new THREE.CubeCamera(0.05, warm ? 4000 : 400, cube);
  cam.coordinateSystem = r.coordinateSystem;
  cam.updateCoordinateSystem();
  const pmrem = new CubeUVPMREMGenerator(r);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copyMaterial());
  quad.frustumCulled = false;
  const blit = new THREE.Scene(); blit.add(quad);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pool = game.lightPool, pvs = game.pvs;
  // Only the static level, its moving scenery, the sky and the lights.
  const keep = new Set([level.group, level.sky, ...(level.motions ?? []).map(m => m.root)]);
  const probes = L.defs.filter(d => d.mirror === undefined).slice(0, warm ? 1 : undefined);
  const per = warm ? 6 : 7; // six faces, then the prefilter
  const total = (warm ? 1 : passes) * probes.length * per;
  let next = 0, ms = 0, draws = 0, released = false;
  // passSteps: the steps in one pass, a stop point for step().
  const job = { result: null, warm, passSteps: probes.length * per, get done() { return next >= total; }, get progress() { return next / total; } };

  function release() {
    if (released) return;
    released = true;
    cube.dispose(); pmrem.dispose(); quad.geometry.dispose(); quad.material.dispose();
  }
  function run(budget, until) {
    const t0 = performance.now();
    const hidden = [];
    for (const o of scene.children) if (o.visible && !keep.has(o) && !o.isLight) { o.visible = false; hidden.push(o); }
    const pvsOff = pvs?.enabled;
    if (pvsOff) pvs.disable();
    const prev = { target: r.getRenderTarget(), face: r.getActiveCubeFace(), mip: r.getActiveMipmapLevel(), autoClear: r.autoClear, xr: r.xr.enabled };
    const autoReset = r.info.autoReset;
    // A slice between menu frames hands the pool back exactly as it found it.
    const slots = (pool?.slots ?? []).map(s => ({ s, src: s.src, fade: s.fade, fading: s.fading,
      color: s.light.color.clone(), intensity: s.light.intensity, distance: s.light.distance, decay: s.light.decay, position: s.light.position.clone() }));
    r.xr.enabled = false;
    r.autoClear = false;
    r.info.autoReset = false;
    try {
      while (next < until) {
        const step = next % per, d = probes[Math.floor(next / per) % probes.length];
        if (step < 6) {
          cam.position.fromArray(d.pos);
          cam.updateMatrixWorld(true);
          const c = cam.children[step];
          lightFace(pool, c, cam.position);
          r.setRenderTarget(cube, step);
          r.clear(true, true, true);
          const calls = r.info.render.calls;
          r.render(scene, c);
          draws += r.info.render.calls - calls;
        } else {
          const env = pmrem.fromCubemap(cube.texture);
          const cx = d.cell % COLS, cy = Math.floor(d.cell / COLS);
          atlas.viewport.set(cx * L.w, cy * L.h, L.w, L.h);
          atlas.scissor.copy(atlas.viewport); atlas.scissorTest = true;
          quad.material.uniforms.src.value = env.texture;
          quad.material.uniforms.offset.value.set(cx * L.w, cy * L.h);
          r.setRenderTarget(atlas);
          r.render(blit, ortho);
          atlas.scissorTest = false; atlas.viewport.set(0, 0, W, H);
          env.dispose();
          // After each pass every lit material reads the atlas: the next
          // pass sees this one's reflections.
          if ((next + 1) % (probes.length * 7) === 0) publishAtlas(atlas.texture, scene);
        }
        next++;
        if (performance.now() - t0 >= budget) break;
      }
    } finally {
      r.setRenderTarget(prev.target, prev.face, prev.mip);
      r.autoClear = prev.autoClear; r.xr.enabled = prev.xr;
      r.info.autoReset = autoReset;
      for (const k of slots) {
        Object.assign(k.s, { src: k.src, fade: k.fade, fading: k.fading });
        const L = k.s.light;
        L.color.copy(k.color); L.position.copy(k.position);
        L.intensity = k.intensity; L.distance = k.distance; L.decay = k.decay;
      }
      for (const o of hidden) o.visible = true;
      if (pvsOff) pvs.enable();
      ms += performance.now() - t0;
    }
    if (next < total) return false;
    release();
    job.result = { ms, atlas: warm ? null : [W, H], draws, passes: warm ? 0 : passes, warm };
    return true;
  }
  // Render until `budget` ms have passed (at least one step) or step
  // `until` is reached. True once the whole capture is complete.
  job.step = (budget, until = total) => {
    if (released) return true;
    try { return run(budget, Math.min(until, total)); } catch (e) { release(); throw e; }
  };
  job.cancel = release;
  return job;
}

/** The atlas render target: the published one, or a new empty one. */
export function probeAtlas() {
  const L = layout, u = probeUniforms;
  if (u.uProbeAtlas.value?.isTexture && u.uProbeAtlas.value.userData.probeAtlas) return u.uProbeAtlas.value.userData.target;
  const atlas = new THREE.WebGLRenderTarget(L.w * L.cols, L.h * L.rows, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false,
  });
  atlas.texture.name = 'sceneProbes';
  atlas.texture.userData.probeAtlas = true;
  atlas.texture.userData.target = atlas;
  return atlas;
}

/** Atlas cell rectangles [x, y, w, h], one per captured (non-mirror) probe, in cell order. */
export function probeCells() {
  const L = layout;
  if (!L) return [];
  return L.defs.filter(d => d.mirror === undefined)
    .map(d => [(d.cell % COLS) * L.w, Math.floor(d.cell / COLS) * L.h, L.w, L.h]);
}

/** Make the atlas the one every lit material reads. */
export function publishAtlas(texture, scene) {
  const u = probeUniforms;
  u.uProbeAtlas.value = texture;
  u.uProbeGain.value = 1 / Math.max(1e-3, scene.environmentIntensity ?? 1); // kept in step per frame by the level
  u.uProbeOn.value = 1;
}

if (typeof window !== 'undefined') window.__probes = { captureProbes, probeCapture, probeLayout, probeCells };
