import { surfaceSampling } from './SurfaceSampling.js';
import { laidPaving } from './Paving.js';
import { fixtureGlass } from './FixtureGlass.js';
import * as THREE from 'three';
import { surfaceNoise } from './SurfaceNoise.js';
import { MAX_INDOOR_VOLUMES } from './LevelEnv.js';
import { applyProbes } from '../render/SceneProbes.js';
import { bakeActive, bakeUniforms } from './LampBake.js';
import { OCC_GLSL, occUniforms } from '../render/OccField.js';
import { contacts } from '../render/ContactAtlas.js';
import { daylight, DAYLIGHT_PARS, DAYLIGHT_LIGHT } from '../render/Daylight.js';

/**
 * Material library + the scene-wide COHESION PIPELINE ("unify" shader patch).
 *
 * Every lit material in the world (level, props, bots — and, with softer settings, the viewmodel) is run
 * through `applyUnify()`. It injects one shared shader block that:
 *   1. normalises albedo into a PBR-plausible band, pulls saturation toward the palette, remaps roughness
 *      so no asset reads as plastic or chalk;
 *   2. adds a shared world-space weathering layer: low-frequency grime / tint variation (anti-tiling),
 *      ground-contact dirt on vertical faces, dust on indoor up-facing surfaces;
 *   3. WEATHER-DRIVEN WETNESS: darker albedo + low roughness on exposed up-facing
 *      surfaces, rain streaks on walls, and mirror-like puddles collecting in low areas of ground surfaces
 *      (with optional animated rain ripples via `Materials.unify.uRain`);
 *   4. indoor IBL attenuation (fake large-scale occlusion inside building volumes, no wetness indoors).
 * See docs/ART_PIPELINE.md.
 */
const DEFS = {
  asphalt: { set: 'Asphalt031', tint: 0x9d9a96, normal: 1, surface: 'concrete', grime: 0.55, wet: 1, puddle: 1, rmin: 0.35 },
  ground: { set: 'Ground110', tint: 0xb3aa9c, normal: 1.3, surface: 'dirt', grime: 0.6, wet: 1, puddle: 1, rmin: 0.4 },
  brick: { set: 'Bricks097', tint: 0xc9bdb2, normal: 1.2, surface: 'concrete', grime: 0.45, wet: 0.8, rmin: 0.45 },
  plaster: { set: 'Plaster003', tint: 0xbcae96, normal: 1.4, surface: 'concrete', grime: 0.5, wet: 0.8, rmin: 0.5 },
  plasterGreen: { set: 'Plaster003', tint: 0x7d8a7c, normal: 1.0, surface: 'concrete', grime: 0.45, wet: 0.5, rmin: 0.45 },
  plasterWhite: { set: 'Plaster003', tint: 0xd6d0c4, normal: 1.1, surface: 'concrete', grime: 0.35, wet: 0.6, rmin: 0.5 },
  concrete: { set: 'Concrete034', tint: 0xb0aba3, normal: 1, surface: 'concrete', grime: 0.45, wet: 0.9, rmin: 0.45 },
  concreteDirty: { set: 'Concrete047A', tint: 0xb8b0a2, normal: 1, surface: 'concrete', grime: 0.5, wet: 1, puddle: 1, rmin: 0.4 },
  concreteFloor: { set: 'concrete_floor', tint: 0xc0bab1, normal: 1, surface: 'concrete', grime: 0.45, wet: 1, puddle: 1, rmin: 0.35 },
  metalDark: { set: 'Metal046B', tint: 0x8a8a8a, normal: 1, metal: 0.85, surface: 'metal', grime: 0.35, wet: 0.6, rmin: 0.3 },
  metalPainted: { set: 'Metal063', tint: 0x7f8c96, normal: 1, metal: 0.55, surface: 'metal', grime: 0.35, wet: 0.6, rmin: 0.35 },
  steel: { set: 'Metal055A', tint: 0x9c9c9c, rough: 0.9, normal: 1, metal: 0.9, surface: 'metal', grime: 0.3, wet: 0.5, rmin: 0.25 },
  corrugated: { set: 'corrugated_iron', tint: 0xaaa69e, normal: 1.5, metal: 0.7, surface: 'metal', grime: 0.45, wet: 0.7, rmin: 0.3 },
  // Containers re-paint the red paint of the scan with their own colour, keeping rust streaks.
  containerRed: { set: 'rusty_painted_metal', tint: 0xe0d8d0, paint: 0x8e2f22, normal: 0.22, metal: 0.09, surface: 'metal', grime: 0.4, wet: 0.7, rmin: 0.35 },
  containerBlue: { set: 'rusty_painted_metal', tint: 0xe0d8d0, paint: 0x2c4f73, normal: 0.22, metal: 0.09, surface: 'metal', grime: 0.4, wet: 0.7, rmin: 0.35 },
  containerGreen: { set: 'rusty_painted_metal', tint: 0xe0d8d0, paint: 0x3f5a35, normal: 0.22, metal: 0.09, surface: 'metal', grime: 0.4, wet: 0.7, rmin: 0.35 },
  containerTan: { set: 'rusty_painted_metal', tint: 0xe0d8d0, paint: 0x9a7d55, normal: 0.22, metal: 0.09, surface: 'metal', grime: 0.4, wet: 0.7, rmin: 0.35 },
  containerWhite: { set: 'rusty_painted_metal', tint: 0xe0d8d0, paint: 0xa9a7a0, normal: 0.22, metal: 0.09, surface: 'metal', grime: 0.45, wet: 0.7, rmin: 0.35 },
  woodDark: { set: 'Wood051', tint: 0x9c9286, normal: 1, surface: 'wood', grime: 0.4, wet: 0.9, rmin: 0.5 },
  wood: { set: 'Wood092', tint: 0x9a9184, sat: 0.6, normal: 1, surface: 'wood', grime: 0.35, wet: 0.9, rmin: 0.5 },
  tiles: { set: 'Tiles139', tint: 0xb8b2a8, normal: 1, surface: 'concrete', grime: 0.4, wet: 0.3, rmin: 0.2 },
  sandbag: { set: 'Fabric083', tint: 0x9a8865, normal: 2, surface: 'dirt', grime: 0.5, wet: 1, rmin: 0.6 },
  paving: { set: 'PavingStones138', tint: 0xaca598, normal: 1.2, surface: 'concrete', grime: 0.5, wet: 1, puddle: 1, rmin: 0.35 },
  concreteWall: { set: 'Concrete048', tint: 0xbab2a5, normal: 1, surface: 'concrete', grime: 0.5, wet: 0.9, rmin: 0.45 },
  // Round-2 sets (Poly Haven / ambientCG, CC0) — see README credits.
  planks: { set: 'WeatheredPlanks', tint: 0xb3a998, normal: 1.3, surface: 'wood', grime: 0.4, wet: 0.9, rmin: 0.5 },
  rustSheet: { set: 'RustyCorrugated', tint: 0xd2c2b2, sat: 0.62, normal: 1.6, metal: 0.3, surface: 'metal', grime: 0.35, wet: 0.75, rmin: 0.32 },
  ceilingTile: { set: 'OfficeCeiling006', tint: 0xcfc8bb, normal: 1, surface: 'concrete', grime: 0.08, streaks: 0, wet: 0, rmin: 0.6 },
  wornPlaster: { set: 'PaintedPlaster015', tint: 0xc4bcae, normal: 1.2, surface: 'concrete', grime: 0.35, wet: 0.5, rmin: 0.5 },
  facadeA: { set: 'Facade018A', tint: 0xa89d92, sat: 0.8, normal: 1, surface: 'concrete', grime: 0.5, wet: 0.6, rmin: 0.2 },
  facadeB: { set: 'Facade020A', tint: 0xa89d92, sat: 0.8, normal: 1, surface: 'concrete', grime: 0.5, wet: 0.6, rmin: 0.2 },
};

// Measured repeats per UV tile (U, V) and effective roughness once the ridges
// become subpixel. The latter includes the spread of the unresolved normals.
const RIBS = {
  corrugated_iron: [15, 0, 0.78],
  RustyCorrugated: [61, 0, 0.95],
  rusty_painted_metal: [8, 0, 0.85],
  MetalWalkway013: [16, 32, 0.62],
};

// Measure before the grating's alpha test discards fragments. Keep full relief
// above five pixels per rib and fade it out before the two-pixel sampling limit.
const RIB_FOOTPRINT = /* glsl */`
#ifdef USE_NORMALMAP_TANGENTSPACE
  vec2 ribCycles = fwidth(vNormalMapUv) * uRibs.xy;
  float ribFade = smoothstep(0.20, 0.46, max(ribCycles.x, ribCycles.y));
#endif
`;
const RIB_FILTER = /* glsl */`
#ifdef USE_NORMALMAP_TANGENTSPACE
  normal = normalize(mix(normal, nonPerturbedNormal, ribFade));
  roughnessFactor = mix(roughnessFactor, roughness * uRibs.z, ribFade);
#endif
`;

/**
 * Decal atlas (public/assets/textures/DecalAtlas, built by the level art pass from CC0 sources + our own procedural
 * cells): pixel rects [x, y, w, h] in the 2048² atlas. All decals share ONE material → one draw call.
 */
/**
 * Glass reflects at full strength while it lets most light through. Alpha
 * blending scales a transparent pane's whole output by its opacity, so its
 * specular is divided back out here: the blended result is diffuse * a +
 * specular + background * (1 - a). Night panes then mirror the lamps.
 */
export function applyGlassSpecular(mat) {
  if (!mat?.isMeshStandardMaterial || !mat.transparent || mat.userData.glassSpec) return;
  mat.userData.glassSpec = true;
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;',
        'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance; vec3 glassSpec = totalSpecular;')
      .replace('#include <opaque_fragment>', 'outgoingLight += glassSpec * ( 1.0 / max( diffuseColor.a, 0.08 ) - 1.0 );\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|glassSpec';
  mat.needsUpdate = true;
}

export const DECAL_ATLAS = {
  size: 2048,
  rects: {
    graf0: [0, 0, 256, 256], graf1: [256, 0, 256, 256], graf2: [512, 0, 256, 256], graf3: [768, 0, 256, 256],
    graf4: [0, 256, 256, 256], graf5: [256, 256, 256, 256], graf6: [512, 256, 256, 256], graf7: [768, 256, 256, 256],
    graf8: [0, 512, 256, 256], graf9: [256, 512, 256, 256], graf10: [512, 512, 256, 256], graf11: [768, 512, 256, 256],
    graf12: [0, 768, 256, 256], graf13: [256, 768, 256, 256], graf14: [512, 768, 256, 256], graf15: [768, 768, 256, 256],
    leak0: [1024, 0, 256, 1024], leak1: [1280, 0, 256, 1024], leak2: [1536, 0, 256, 1024], leak3: [1792, 0, 256, 1024],
    sign0: [0, 1024, 512, 512], sign1: [512, 1024, 512, 512], sign2: [0, 1536, 512, 512],
    stZone: [512, 1536, 512, 160], stNoEntry: [512, 1696, 512, 128], st07: [512, 1824, 512, 224],
    patch: [1024, 1024, 512, 512], tyre: [1024, 1792, 512, 128], tape: [1536, 1792, 512, 64],
    oil0: [1024, 1536, 256, 256], oil1: [1280, 1536, 256, 256], scorch: [1536, 1024, 512, 512], crack: [1536, 1536, 512, 256],
  },
};

// Build once in parallel with image decoding. A blocked or unresponsive
// worker falls back to the same generator without leaving the menu waiting.
function prepareNoise() {
  if (Materials.unify.uNoise.value) return;
  return new Promise(resolve => {
    let worker, timer;
    function finish(data) {
      clearTimeout(timer);
      worker?.terminate();
      Materials.unify.uNoise.value ??= unifyNoiseTex(data);
      resolve();
    }
    try {
      worker = new Worker(new URL('./SurfaceNoiseWorker.js', import.meta.url), { type: 'module' });
      worker.onmessage = event => finish(event.data);
      worker.onerror = e => { e.preventDefault(); finish(); };
      worker.onmessageerror = () => finish();
      timer = setTimeout(finish, 2000);
    } catch {
      finish();
    }
  });
}

function unifyNoiseTex(data = surfaceNoise()) {
  const size = 512;
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
}

const UNIFY_VERT_PARS = /* glsl */`
varying vec3 vUWP; varying vec3 vUWN;`;
const UNIFY_VERT = /* glsl */`
{
  vec4 uwp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    uwp = instanceMatrix * uwp;
  #endif
  #ifdef USE_BATCHING
    uwp = batchingMatrix * uwp;
  #endif
  vUWP = (modelMatrix * uwp).xyz;
  vUWN = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);
}`;
const UNIFY_FRAG_PARS = /* glsl */`
varying vec3 vUWP; varying vec3 vUWN;
uniform sampler2D uNoise; uniform float uWet; uniform float uRain; uniform float uTime;
uniform vec3 uSkySpec; uniform vec3 uSkySpecHi;
uniform float uUnifyMode; // render owner: 0 full, 1 lite (no streaks / puddles / ripples: Low preset), 2 off (benchmark)
uniform vec4 uUni; uniform vec4 uUni2;
uniform vec3 indoorMin[${MAX_INDOOR_VOLUMES}]; uniform vec3 indoorMax[${MAX_INDOOR_VOLUMES}];
uniform vec3 indoorFill[${MAX_INDOOR_VOLUMES}]; uniform int indoorCount; uniform float indoorAmount;
vec3 uFillAcc;

// Stable translation for unstructured surfaces. Keep paint joints,
// bricks, and timber grain on their authored coordinates.
vec2 ironGrainShift(vec2 cell) {
  vec2 a = fract(cell * vec2(.12345, .17693));
  float b = fract(dot(cell, vec2(.13317, .1587)));
  float phase = dot(a, a.yx + 21.119) + b * (b + 9.817);
  return fract((a + b + phase) * (a.yx + phase));
}
vec4 ironMineral(vec2 projected, float plane, vec2 warp, vec2 dx, vec2 dy) {
  vec2 uv = projected * vec2(.51, .68) + .08 * warp;
  // Shift in the third dimension too, so parallel walls can age differently.
  vec2 p = projected + plane * vec2(.328, .117);
  vec2 lattice = 1.1 * vec2(p.x - .5773503 * p.y, 1.1547005 * p.y);
  vec2 start = floor(lattice), f = fract(lattice);
  float t = f.x + f.y;
  bool upper = t > 1.;
  vec3 w = vec3(abs(1. - t), upper ? 1. - f.yx : f);
  w = w * w * (3. - 2. * w);
  // Derivatives of the continuous coordinate avoid mip seams at cell edges.
  dx *= vec2(.51, .68); dy *= vec2(.51, .68);
  vec4 a = textureGrad(uNoise, uv + ironGrainShift(start + (upper ? 1. : 0.)), dx, dy);
  vec4 b = textureGrad(uNoise, uv + ironGrainShift(start + vec2(1., 0.)), dx, dy);
  vec4 c = textureGrad(uNoise, uv + ironGrainShift(start + vec2(0., 1.)), dx, dy);
  // Heitz & Neyret's contrast correction around the four measured means
  // of SurfaceNoise. Leave a little smoothing where several chips meet.
  const vec4 mean = vec4(.577770, .516566, .552664, .453353);
  float scale = mix(length(w), dot(w, vec3(1.)), .18);
  return clamp(mean + ((a-mean)*w.x + (b-mean)*w.y + (c-mean)*w.z) / scale, 0., 1.);
}
float indoorFactor(vec3 p) {
  float k = 0.0;
  uFillAcc = vec3(0.0);
  for (int i = 0; i < ${MAX_INDOOR_VOLUMES}; i++) {
    if (i >= indoorCount) break;
    // The opposite fades never overlap. Only the nearer face contributes on each axis.
    vec3 d = min(p - indoorMin[i], indoorMax[i] - p);
    if (min(min(d.x, d.y), d.z) <= -0.05) continue;
    vec3 a = smoothstep(-0.05, 0.6, d);
    float ki = a.x * a.y * a.z;
    k = max(k, ki);
    uFillAcc += indoorFill[i] * ki;
  }
  return k;
}
#ifdef IRON_BAKE
// Baked lamp irradiance (LampBake.js): L1, sampled half a cell out along the
// normal so a face reads the air in front of it, not the wall behind.
uniform highp sampler3D uBakeA; uniform highp sampler3D uBakeB;
uniform vec3 uBakeScale; uniform vec3 uBakeOffset; uniform float uBakeGain;
vec3 bakeIrradiance(vec3 P, vec3 N) {
  vec3 q = (P + N * vec3(0.45, 0.24, 0.45)) * uBakeScale + uBakeOffset;
  vec3 a = texture(uBakeA, q).rgb, b = texture(uBakeB, q).rgb;
  float l = dot(a, vec3(0.2126, 0.7152, 0.0722));
  return max(a + a * (dot(b, N) / max(l, 1e-4)), 0.0) * uBakeGain;
}
#endif
${OCC_GLSL}
float uHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// Expanding rain-ripple rings (returns xz normal offset).
vec2 uRipple(vec2 p, float t, float footprint) {
  vec2 acc = vec2(0.0);
  for (int k = 0; k < 2; k++) {
    // Raindrop rings stay small (about 5 cm across before they fade) and
    // dense, as on real puddles; two offset layers break up the grid.
    float scale = k == 0 ? 7.3 : 10.1;
    // Fade the wave before its phase changes by half a cycle per pixel.
    float waveFilter = 1.0 - smoothstep(1.57, 3.14, footprint * scale * 40.0);
    if (waveFilter <= 0.0) break;
    vec2 q = p * scale + float(k) * 7.31;
    vec2 c = floor(q); vec2 f = fract(q);
    float h = uHash(c);
    vec2 o = vec2(uHash(c + 3.1), uHash(c + 7.7)) * 0.6 + 0.2;
    float ph = fract(t * 1.1 + h);
    vec2 d = f - o; float r = length(d);
    float w = sin((r - ph * 0.45) * 40.0) * smoothstep(0.0, 0.1, ph * 0.45 - r + 0.1)
      * (1.0 - smoothstep(0.0, 0.45, r)) * (1.0 - ph) * (1.0 - ph) * waveFilter;
    acc += (r > 1e-4 ? d / r : vec2(0.0)) * w;
  }
  return acc;
}`;
const UNIFY_FRAG = /* glsl */`
float occUp = 0.;
if (uUnifyMode < 1.5) {
  vec3 P = vUWP; vec3 N = normalize(vUWN); vec3 aN = abs(N);
  occUp = N.y;
  // Two oblique projections of the same world position. The projected
  // basis vectors have unit length and meet at 120 degrees. A metre has
  // the same scale on any axis. Different null directions keep the two
  // broad grime fields from stretching together, even on diagonal faces.
  // Both masks are 512 pixels across. Compute a footprint before the
  // projection loop. Keep full directional gradients for mineral grain
  // so small deposits stay sharp when looking along the wall.
  vec3 dxP = dFdx(P), dyP = dFdy(P);
  float lod = log2(512.) + .5 * log2(max(max(dot(dxP,dxP), dot(dyP,dyP)), 1e-14));
  const mat3x2 broad = mat3x2(.8660254,.5, 0.,-1., -.8660254,.5);
  vec4 n1 = textureLod(uNoise, (broad * P) * .021, lod + log2(.021));
  vec4 n2 = textureLod(uNoise, (broad * vec3(-P.x, P.z, P.y)) * .083 + .37, lod + log2(.083));
  vec4 grain = vec4(0.);
  vec3 marks = vec3(0.);
  float streak = 0.;
  #ifdef IRON_WEAR
    const bool useFine = true;
  #else
    bool useFine = uUni2.z > 0.;
  #endif
  if (uUnifyMode < .5 && useFine) {
    // Blend fine wear across the axes. Average the samples, since
    // interpolating UVs drags the scratches around the circumference.
    vec3 axis = smoothstep(vec3(.36),vec3(.90),aN);
    axis /= dot(axis,vec3(1.));
    for (int dir=0; dir<3; dir++) {
      float share = axis[dir];
      if (share == 0.) continue;
      vec2 tp = dir==0 ? P.zy : (dir==1 ? P.xz : P.xy);
      if (uUni2.z > 0.) {
        vec2 dt = dir==0 ? dxP.zy : (dir==1 ? dxP.xz : dxP.xy);
        vec2 db = dir==0 ? dyP.zy : (dir==1 ? dyP.xz : dyP.xy);
        grain += share * ironMineral(tp, P[dir], n1.bg, dt, db);
        if (uWet > 0.) {
          vec2 rainUV = vec2(tp.x*.11+P[dir]*.043, P.y*.035+n1.r*.08);
          streak += share * textureLod(uNoise,rainUV,lod+log2(.08)).a;
        }
      }
      #ifdef IRON_WEAR
        const mat2 skew = mat2(.73,-.13,.13,.73);
        // Give the same point on parallel panels different scratches.
        vec2 wearUV = skew * tp + P[dir]*vec2(.317, .143) + n1.rb*.28 + n2.rg*.07;
        marks += share * textureLod(uWear,wearUV,lod+log2(.741)).rgb;
      #endif
    }
  }
  float g = n1.r * 0.65 + n2.g * 0.35;
  float ind = indoorFactor(P);
  float outside = 1.0 - ind;
  float up = smoothstep(0.55, 0.92, N.y);
  // 1. albedo normalisation + palette pull
  float lum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  diffuseColor.rgb = max(mix(vec3(lum), diffuseColor.rgb, uUni2.x), 0.0);
  float tl = clamp(lum, 0.022, 0.70);
  diffuseColor.rgb *= tl / max(lum, 1e-4);
  // 2. shared weathering: macro grime / tint variation
  float gk = uUni.x;
  diffuseColor.rgb *= mix(1.0 - gk * 0.55, 1.0 + gk * 0.18, smoothstep(0.2, 0.8, g));
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 0.97, 0.86), n2.g * gk * 0.8);
  // Large walls and paving use the same roof and obstacle field as
  // reflections. Sample out in front of a wall to avoid seeing its
  // own height. The close footprint resolves the edge of a doorway.
  // The wide one includes rain reaching under a canopy from the side.
  float rainReach = outside, skirt = 0., shelter = 0.;
  float contact = (1.0 - smoothstep(0.0, 0.9 + n2.g * 0.4, P.y)) * (1.0 - up) * uUni2.y;
  #ifdef IRON_SITE
    if (uUnifyMode < .5 && uOccOn > .5) {
      vec2 plan = (P.xz + N.xz * .54 - uOccBox.xy) * uOccBox.zw;
      vec4 nearSite = textureLod(uOccTex, plan, .85);
      vec4 blockSite = textureLod(uOccTex, plan, 2.65);
      // The two heights are premultiplied by overhead coverage. A
      // bridge shelters the street beneath it, never its own top.
      float roof = nearSite.a * smoothstep(.0,.22,nearSite.g-(P.y+.06)*nearSite.a);
      float lee = blockSite.a * smoothstep(.0,.42,blockSite.g-(P.y+.06)*blockSite.a);
      shelter = clamp(.7*roof+.3*lee,0.,1.);
      rainReach = outside * (1.-.96*shelter);
      // Splash heights vary with exposure and the surrounding grade.
      // The upper tail is broken by changes in porosity, not a level line.
      float frontage = smoothstep(.24,.78,.53*n1.g+.32*n2.g+.15*grain.g);
      float splash = .07 + (.13+.58*frontage)*rainReach;
      float ragged = .09*(grain.g-.52)+.14*(n2.a-.45);
      contact = (1.-smoothstep(.0,splash,max(0.,P.y+ragged))) *
        (1.-up) * uUni2.y * (.43+.69*rainReach);
      // Paving alongside raised edges collects deposits. The walkable
      // centre stays scoured. Do not paint halos above a lower floor.
      float nearEdge = smoothstep(.044,.51,nearSite.r-P.y);
      float bank = smoothstep(.10,1.3,blockSite.r-P.y);
      skirt = up * (.55*nearEdge+.45*bank) * (.38+.62*rainReach);
      float soil = smoothstep(.29,.78,grain.r*.34+n2.g*.33+n1.b*.33);
      diffuseColor.rgb *= mix(vec3(1.),vec3(.62,.65,.57),skirt*(.38+.62*soil));
      // Shelter leaves exposed wall material cleaner around the
      // opening, with an irregular rain line beyond the eave.
      float face = smoothstep(.64,.94,n1.g*.31+n2.g*.46+grain.a*.23+.17*streak);
      diffuseColor.rgb *= 1. + gk*(.09*frontage - .36*face*rainReach);
    }
  #endif
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.56, 0.48), contact * 0.75);
  // indoor dust on up-facing surfaces
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.28, 0.25) * (0.7 + 0.6 * n2.g), up * ind * 0.22 * uUni2.y);
  // A smaller scale of broken mineral deposits, runoff and abraded paint.
  // Use one mip-filtered mask for both color and gloss so a stain shades as one surface.
  float patina = 0.0;
  if (uUnifyMode < 0.5 && uUni2.z > 0.0) {
    float wash = (1.0 - up) * (0.16 + 0.84 * contact) * grain.a;
    float broken = smoothstep(0.54, 0.83, n2.a * 0.32 + grain.g * 0.43 + wash * 0.41 + n1.r * 0.16);
    patina = broken * uUni2.z;
    #ifdef IRON_SITE
      patina *= .5+.50*rainReach;
    #endif
    diffuseColor.rgb *= (1.0 + (grain.g - 0.5) * gk * 0.37)
      * mix(vec3(1.0), vec3(0.67,0.56,0.48), patina);
  }
  // roughness band remap
  roughnessFactor = mix(uUni.w, 1.0, roughnessFactor) * (0.93 + n2.g * 0.14) + 0.13 * patina;
  #ifdef IRON_WEAR
    // Fittings accumulate exposed edges and pitting in separate patches.
    // Different wall planes sample different parts of the same sheet. Keep
    // the pattern stationary in the world and filter away subpixel chips.
    if (uUnifyMode < 0.5) {
      float useBand = 1.0 - smoothstep(0.32, 1.05, abs(P.y - 1.06));
      float disturbance = smoothstep(0.24, 0.83, n2.g * 0.68 + n1.r * 0.32);
      float weight = min(1.0, 0.09 + disturbance * 0.76 + max(contact, useBand) * 0.25);
      float oxide = marks.r * weight;
      float exposed = marks.g * weight;
      float residue = marks.b * weight;
      #ifdef IRON_FREIGHT
        // Most of a standing wall is sound paint. Abrasion follows the
        // handling height and lower rim, and exposes clean metal only
        // in the core of a fresh scrape. The rest darkens with oxide.
        float handling = max(useBand * 0.55, contact);
        float work = smoothstep(0.43, 0.87, g + handling * 0.19);
        exposed *= smoothstep(0.06, 0.57, marks.g) * mix(0.055, 0.88, work);
        oxide = max(oxide, marks.g * 0.35) * mix(0.28, 0.97, work);
        oxide = max(oxide, oldOxide * (0.045 + work * (0.20 + 0.62 * disturbance)));
        residue *= 0.28 + 0.63 * work;
      #endif
      diffuseColor.rgb *= 1.0 - residue * vec3(0.48,0.62,0.71);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.061,0.029,0.013), oxide);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36,0.34,0.30), exposed);
      metalnessFactor = mix(metalnessFactor * (1.0 - 0.7 * oxide), 0.88, exposed);
      roughnessFactor = mix(roughnessFactor + residue*0.25 + oxide*0.21, 0.29, exposed);
    }
  #endif
  // 3. wetness
  float wetK = uWet * uUni.y * rainReach;
  streak = smoothstep(0.42, 0.78, streak) * (1.0 - up) * uUni2.z;
  float baseWet = 0.12 + 0.3 * (1.0 - smoothstep(0.0, 0.6, P.y));
  #ifdef IRON_SITE
    baseWet = .09 + .49*contact;
    roughnessFactor += .055*skirt;
  #endif
  float wet = wetK * clamp(up * 0.8 + streak * 0.75 + (1.0 - up) * baseWet, 0.0, 1.0);
  // Damp vs drying patches; in steady rain the wet film is continuous.
  wet *= mix(mix(0.3, 0.78, uRain), 1.0, smoothstep(0.3, 0.72, g));
  float pud = 0.0, soak = 0.0;
  float rippleFootprint = 0.0;
  if (uUni.z > 0.0 && uWet > 0.15 && uUnifyMode < 0.5) {
    // Derivatives need neighboring fragments, so evaluate them before branching on the puddle mask.
    if (uRain > 0.0) {
      vec2 dx = dFdx(P.xz), dy = dFdy(P.xz);
      rippleFootprint = sqrt(max(dot(dx, dx), dot(dy, dy)));
    }
    if (up > 0.5) {
      // Standing water is the exception on a drained yard: low spots, ruts
      // and gutters, about a tenth of open ground (the rest is a damp film).
      // Puddles are a few metres across, in clusters where the yard sags:
      // a broad wetness field (b, ~95 m) gathers a finer, rotated pattern
      // (no visible tiling) into low districts.
      vec2 rq = mat2(0.8, 0.6, -0.6, 0.8) * P.xz;
      float pf = texture2D(uNoise, P.xz * 0.0105 + 0.13).b * 0.3 + texture2D(uNoise, rq * 0.047 + vec2(0.31, 0.57)).r * 0.4
        + n2.g * 0.3 - P.y * 1.5;
      // Ragged shores that follow the surface relief, not smooth blobs.
      pf += (texture2D(uNoise, P.xz * 0.37 + 0.71).g - 0.5) * 0.06;
      // Gutters: water collects where the ground meets a kerb or a wall
      // foot. The occlusion field's mean height over about a metre rises
      // next to a solid (render/OccField.js; -64 where there is no field).
      float kerb = textureLod(uOccTex, (P.xz - uOccBox.xy) * uOccBox.zw, 2.0).r - P.y;
      pf += 0.05 * smoothstep(0.02, 0.15, kerb) * uOccOn;
      // A soaked ring (darker, glossier film) round each puddle.
      soak = smoothstep(0.665, 0.715, pf) * up * rainReach * uWet;
      pud = smoothstep(0.715, 0.737, pf) * up * rainReach * uUni.z * uWet;
      wet = max(wet, soak);
    }
  }
  float porous = 1.0 - metalnessFactor * 0.7;
  diffuseColor.rgb *= mix(1.0, 0.58, wet * porous);
  // A damp film on asphalt or concrete stays fairly rough (about 0.35 to
  // 0.6): the aggregate pokes through it, so its sheen is soft and broken
  // and shows mostly at grazing angles. It is thicker in the low texture
  // and in the soaked ring round a puddle.
  float film = smoothstep(0.3, 0.8, g * 0.55 + n2.a * 0.45);
  float dampR = roughnessFactor * 0.5 + mix(0.13, 0.05, film);
  dampR = mix(dampR, min(dampR, 0.2), soak);
  roughnessFactor = mix(roughnessFactor, dampR, wet);
  if (pud > 0.0) {
    // The bed under standing water is already saturated: it darkens little more than the damp film.
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.78, pud);
    roughnessFactor = mix(roughnessFactor, 0.025, pud);
    metalnessFactor = mix(metalnessFactor, 0.0, pud);
    vec3 nUp = vec3(0.0, 1.0, 0.0);
    if (uRain > 0.0) {
      vec2 rp = uRipple(P.xz, uTime, rippleFootprint) * uRain * 0.35;
      nUp = normalize(vec3(rp.x, 1.0, rp.y));
    }
    vec3 vUp = normalize((viewMatrix * vec4(nUp, 0.0)).xyz);
    normal = normalize(mix(normal, vUp, pud * 0.97));
  }
  roughnessFactor = clamp(roughnessFactor, 0.02, 1.0);
  // A water film fills the fine relief, and sub-pixel normal detail widens
  // the highlight instead of glittering (geometric specular anti-aliasing).
  normal = normalize(mix(normal, nonPerturbedNormal, (0.2 + 0.3 * soak) * wet * (1.0 - pud)));
  {
    vec3 dn = fwidth(normal);
    roughnessFactor = sqrt(roughnessFactor * roughnessFactor + min(0.18, 2.0 * dot(dn, dn)));
  }
  uIndoorK = ind;
  // Motivated bounce fill inside buildings (sunlit floors / practicals bouncing back): a little more on
  // down-facing surfaces (ceilings, undersides) which only see the floor.
  uIndoorFillC = uFillAcc * (1.24 + 0.54 * max(-N.y, 0.0));
}`;

// Keep the modeled paint hue while retaining the scan's scuffs and grain.
// All three maps use the same metric UVs. Three decodes the color scan to linear RGB.
const TINT_SCAN = /* glsl */`
#ifdef USE_MAP
  float grainLuma = dot(texture2D(map, vMapUv).rgb, vec3(0.2126, 0.7152, 0.0722));
  float reflectance = clamp(grainLuma / uUni2.w, 0.36, 1.65);
  diffuseColor.rgb *= mix(1.0, reflectance, 0.64);
#endif`;

// Keep fine variation in the scanned enamel. The scan contains large dark
// rust runs on one particular box. Admit these mostly where a separate,
// world-space abrasion mask has broken through the new coat.
const REPAINT_FRAG = /* glsl */`
float oldOxide = 0.0;
#ifdef USE_MAP
  {
    vec4 sampleCoat = texture2D(map, vMapUv);
    float yCoat = dot(sampleCoat.rgb, vec3(0.2126, 0.7152, 0.0722));
    oldOxide = 1.0 - smoothstep(0.014, 0.051, yCoat);
    // Intact enamel in this scan centres on linear Y = 0.08.
    float film = clamp(1.0 + 8.1 * (yCoat - 0.08), 0.79, 1.29);
    diffuseColor *= vec4(uPaint * film, sampleCoat.a);
  }
#endif`;

// Pool copies of baked lamps carry a negative cutoff (LightPool): they add
// their specular only, as the bake already holds their diffuse light.
const POINT_HEAD = 'pointLight = pointLights[ i ];';
// The tag is on pool slots only. Decode it before unpacking the optional
// radius. A muzzle flash and other dynamic effects keep their full power.
const CONTACT_DECODE = `
    if (pointLight.decay < 0.) {
      pointLight.decay = -pointLight.decay;
      #ifdef IRON_CONTACT
        pointLight.color *= 1. - .83 * localBlock.g;
      #endif
    }
`;
// Every other lit material (glass, unify opt-outs) decodes those pool lights
// back to an ordinary lamp: the true cutoff, and the decay without the radius
// packed above it. Unified materials replace this chunk with bakedLightsChunk().
export const POOL_DECODE = CONTACT_DECODE + ' if ( pointLight.distance < 0.0 ) { pointLight.distance = - pointLight.distance; pointLight.decay -= 4.0 * floor( pointLight.decay * 0.25 ); }';
{
  const src = THREE.ShaderChunk.lights_fragment_begin;
  if (src.includes(POINT_HEAD) && !src.includes(POOL_DECODE)) THREE.ShaderChunk.lights_fragment_begin = src.replace(POINT_HEAD, POINT_HEAD + POOL_DECODE);
  else console.info('[render] Pool light decoding skipped (three lighting chunk changed)');
}
let bakedChunk = null;
export function bakedLightsChunk() {
  if (bakedChunk) return bakedChunk;
  // Built from the shared chunk (with the Renderer's patches), minus the plain
  // decoding: the bake needs the sign of the cutoff to drop the lamp's diffuse.
  let src = THREE.ShaderChunk.lights_fragment_begin.replace(POOL_DECODE, '');
  const head = POINT_HEAD;
  const at = src.indexOf(head), re = at < 0 ? -1 : src.indexOf('RE_Direct( directLight,', at);
  const end = re < 0 ? -1 : src.indexOf(';', re);
  if (end < 0 || !src.includes('PointLight pointLight;')) return (bakedChunk = '#include <lights_fragment_begin>');
  // A fitting is not a point: its highlight spreads by its size (Karis 2013,
  // sphere lights: alpha' = alpha + radius / 2d). LightPool packs the radius in
  // 5 cm steps above the decay of baked lamps (decay + 4 * steps; decays < 4).
  const widen = `
    #ifdef STANDARD
    roughBefore = material.roughness;
    if ( lampR > 0.0 ) material.roughness = sqrt( min( 1.0, pow2( material.roughness ) + lampR / ( 2.0 * length( pointLight.position - geometryPosition ) ) ) );
    #endif
    `;
  const restore = `
    #ifdef STANDARD
    material.roughness = roughBefore;
    #endif
    `;
  src = src.slice(0, re) + widen + src.slice(re, end + 1) + restore + ' reflectedLight.directDiffuse = mix( reflectedLight.directDiffuse, diffuseBefore, bakedOnly );' + src.slice(end + 1);
  src = src.replace(head, head + CONTACT_DECODE + ` bakedOnly = step( pointLight.distance, -1e-6 ); pointLight.distance = abs( pointLight.distance ); diffuseBefore = reflectedLight.directDiffuse;
    lampR = 0.0;
    if ( bakedOnly > 0.5 ) { float steps = floor( pointLight.decay * 0.25 ); lampR = steps * 0.05; pointLight.decay -= 4.0 * steps; }`)
    .replace('PointLight pointLight;', 'PointLight pointLight; float bakedOnly; vec3 diffuseBefore; float lampR; float roughBefore;');
  return (bakedChunk = src);
}

export class Materials {
  /** Shared uniforms for the unify pass (other systems may animate uWet / uRain / uTime). */
  static unify = {
    uNoise: { value: null },
    uUnifyMode: { value: 0 },
    uWet: { value: 1 },
    uRain: { value: 0 },
    uTime: { value: 0 },
    // Grade of the sky reflection (Conditions.js skySpecGain): the IBL is the
    // raw panorama, while the sky drawn behind the level is graded for the
    // weather (cloud deck, storm dimming, time-of-day tint). Reflections of
    // the sky are scaled by the ratio so a wet road mirrors the sky it is
    // under, not the sunny panorama. 1 where no grade applies.
    uSkySpec: { value: new THREE.Vector3(1, 1, 1) }, // low sky (grazing reflections)
    uSkySpecHi: { value: new THREE.Vector3(1, 1, 1) }, // upper sky
    indoorMin: { value: Array.from({ length: MAX_INDOOR_VOLUMES }, () => new THREE.Vector3()) },
    indoorMax: { value: Array.from({ length: MAX_INDOOR_VOLUMES }, () => new THREE.Vector3()) },
    indoorCount: { value: 0 },
    indoorAmount: { value: 0.62 },
    indoorFill: { value: Array.from({ length: MAX_INDOOR_VOLUMES }, () => new THREE.Vector3()) },
  };
  static get indoor() { return Materials.unify; }

  /** Per-category presets for applyUnify(mat, preset). */
  static PRESETS = {
    level: { grime: 0.45, wet: 0.9, puddle: 0, rmin: 0.4, sat: 0.88, contact: 1, streaks: 1 },
    prop: { grime: 0.3, wet: 0.75, puddle: 0, rmin: 0.38, sat: 0.85, contact: 1, streaks: 0.5 },
    character: { grime: 0.18, wet: 0.35, puddle: 0, rmin: 0.45, sat: 0.85, contact: 0.8, streaks: 0, occ: false },
    viewmodel: { grime: 0.08, wet: 0, puddle: 0, rmin: 0.3, sat: 0.9, contact: 0, streaks: 0, occ: false },
  };

  constructor(assets) {
    this.assets = assets;
    this.mats = {};
    if (typeof Worker === 'undefined') Materials.unify.uNoise.value ??= unifyNoiseTex();
    this.surfaceOf = new Map();
  }

  get noise() { return Materials.unify.uNoise.value; }

  async load() {
    const sets = [...new Set(Object.values(DEFS).map((d) => d.set))];
    const alphaSets = ['Fence006', 'MetalWalkway013', 'Leaking003', 'DecalAtlas'];
    const alpha = {};
    const [wear] = await Promise.all([
      this.assets.texture('textures/wear.webp', false),
      prepareNoise(),
      ...sets.map((s) => this.assets.materialSet(s)),
      ...alphaSets.map(async (s) => {
        const [map, normalMap, roughnessMap] = await Promise.all([
          this.assets.texture(`textures/${s}/ColorA.webp`, true),
          this.assets.texture(`textures/${s}/NormalGL.webp`, false),
          this.assets.texture(`textures/${s}/Roughness.webp`, false),
        ]);
        alpha[s] = { map, normalMap, roughnessMap };
      }),
    ]);
    this.wear = wear;
    // Non-square scans cover a non-square physical area: keep texels square under world-space UVs.
    for (const name of sets) {
      const set = this.assets.materialsets[name];
      const img = set?.map?.image;
      if (!img || !img.width || !img.height || img.width === img.height) continue;
      const k = img.width / img.height;
      for (const t of [set.map, set.normalMap, set.roughnessMap]) if (t) { t.repeat.set(1, k); t.needsUpdate = true; }
    }
    for (const [key, d] of Object.entries(DEFS)) {
      const set = this.assets.materialsets[d.set];
      const m = new THREE.MeshStandardMaterial({
        map: set.map, normalMap: set.normalMap, roughnessMap: set.roughnessMap,
        color: d.tint, roughness: d.rough ?? 1, metalness: d.metal ?? 0,
        normalScale: new THREE.Vector2(d.normal, d.normal),
      });
      m.name = key;
      this.applyUnify(m, { site: d.surface === 'concrete' || d.surface === 'dirt', wear: d.surface === 'metal', grime: d.grime, wet: d.wet, puddle: d.puddle ?? 0, rmin: d.rmin, sat: d.sat ?? 0.86, contact: 1, streaks: d.streaks ?? 1, paint: d.paint, ribs: RIBS[d.set] });
      if (key === 'paving') laidPaving(m);
      this.mats[key] = m;
      this.surfaceOf.set(m, d.surface);
    }
    // Fence006's thin wires average to ~8% alpha in distant mips. Blend that
    // coverage in one pass per panel, discarding only fully clear texels.
    const fs = alpha.Fence006;
    this.mats.chainlink = new THREE.MeshStandardMaterial({
      map: fs.map, normalMap: fs.normalMap, roughnessMap: fs.roughnessMap, metalness: 0.85, roughness: 0.8,
      transparent: true, depthWrite: false, alphaTest: 1 / 255,
      side: THREE.DoubleSide, forceSinglePass: true, color: 0xa8a49c,
    });
    this.mats.chainlink.name = 'chainlink';
    this.applyUnify(this.mats.chainlink, { grime: 0.2, wet: 0.5, rmin: 0.3, sat: 0.9, contact: 0.4, streaks: 0, alphaOK: true });
    this.surfaceOf.set(this.mats.chainlink, 'metal');
    // Perforated steel grating (catwalk floor).
    const gs = alpha.MetalWalkway013;
    this.mats.grating = new THREE.MeshStandardMaterial({
      map: gs.map, normalMap: gs.normalMap, roughnessMap: gs.roughnessMap, metalness: 0.8, roughness: 0.75,
      alphaTest: 0.5, side: THREE.DoubleSide, color: 0x8f8b84,
    });
    this.mats.grating.name = 'grating';
    this.applyUnify(this.mats.grating, { grime: 0.3, wet: 0.2, rmin: 0.3, sat: 0.9, contact: 0, streaks: 0, alphaOK: true, ribs: RIBS.MetalWalkway013 });
    this.surfaceOf.set(this.mats.grating, 'metal');
    // Decal: rain/leak streaks on walls. Depth-tested, no depth write, polygon offset.
    const ls = alpha.Leaking003;
    ls.map.wrapS = ls.map.wrapT = THREE.ClampToEdgeWrapping;
    this.mats.leakDecal = new THREE.MeshStandardMaterial({
      map: ls.map, normalMap: ls.normalMap, roughness: 0.45, metalness: 0, color: 0x6e6a62, transparent: true, opacity: 0.8,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.mats.leakDecal.name = 'leakDecal';
    // Decal atlas (graffiti, leaks, signage, oil, scorch, cracks, tyre tracks, tape): one material, one draw call.
    // Goes through the unify pass (alphaOK) so decals get the same grade, grime, wetness and puddles as the
    // surfaces they sit on.
    const da = alpha.DecalAtlas;
    for (const t of [da.map, da.normalMap, da.roughnessMap]) { if (t) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 16; } }
    this.mats.decals = new THREE.MeshStandardMaterial({
      map: da.map, normalMap: da.normalMap, roughnessMap: da.roughnessMap, roughness: 1, metalness: 0,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      normalScale: new THREE.Vector2(0.8, 0.8),
    });
    this.mats.decals.name = 'decals';
    this.applyUnify(this.mats.decals, { grime: 0.12, wet: 0.85, puddle: 1, rmin: 0.08, sat: 0.8, contact: 0, streaks: 0, alphaOK: true });
    // Window glass: dirty, slightly reflective, see-through.
    this.mats.glass = new THREE.MeshPhysicalMaterial({
      color: 0x6f7f84, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.32, envMapIntensity: 1.6,
      depthWrite: false, side: THREE.DoubleSide,
    });
    this.mats.glass.name = 'glass';
    this.surfaceOf.set(this.mats.glass, 'glass');
    this.mats.black = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.9 });
    this.mats.light = fixtureGlass();
    this.mats.lightCool = fixtureGlass(true);
    this.mats.black.userData.noUnify = true;
    return this;
  }

  get(key) { return this.mats[key]; }

  setIndoorVolumes(boxes) {
    const u = Materials.unify;
    u.indoorCount.value = Math.min(MAX_INDOOR_VOLUMES, boxes.length);
    for (let i = 0; i < u.indoorCount.value; i++) {
      const b = boxes[i];
      u.indoorMin.value[i].copy(b.min); u.indoorMax.value[i].copy(b.max);
      const f = b.userData?.fill; u.indoorFill.value[i].set(f?.[0] ?? 0, f?.[1] ?? 0, f?.[2] ?? 0);
    }
  }

  /** Back-compat alias (Game.js applies this to bot materials): unify with character preset. */
  applyIndoor(mat) {
    if (mat?.userData?.unify) return;
    this.applyUnify(mat, mat?.skinning || mat?.userData?.character ? 'character' : 'prop');
  }

  /**
   * The cohesion pass. `preset` is a key of Materials.PRESETS or an object
   * { grime, wet, puddle, rmin, sat, contact, streaks }. Idempotent per material.
   */
  applyUnify(mat, preset = 'prop') {
    if (!mat || !(mat.isMeshStandardMaterial || mat.isMeshPhysicalMaterial)) return;
    if (mat.userData.unify || mat.userData.noUnify) return;
    const p = typeof preset === 'string' ? Materials.PRESETS[preset] ?? Materials.PRESETS.prop : preset;
    if (mat.transparent && !p.alphaOK) return;
    mat.userData.unify = p;
    // Preserve authored low relief, neutral axes and handedness. In
    // particular, freight shells already model the folds in geometry.
    if (mat.normalMap && mat.normalScale && !p.scanMean) mat.normalScale.clampScalar(-2, 2);
    const uUni = { value: new THREE.Vector4(p.grime ?? 0.3, p.wet ?? 0.7, p.puddle ?? 0, p.rmin ?? 0.38) };
    const uUni2 = { value: new THREE.Vector4(p.sat ?? 0.86, p.contact ?? 1, p.streaks ?? 0.5, p.scanMean ?? 0) };
    const wear = p.wear && this.wear;
    const uPaint = p.paint !== undefined ? { value: new THREE.Color(p.paint) } : null;
    const uRibs = p.ribs && mat.normalMap ? { value: new THREE.Vector3(...p.ribs) } : null;
    const hasContacts = () => mat.userData.hasContacts && contacts.uContactMap.value !== null;
    const hasDaylight = () => daylight.uDayGrid.value !== null && p !== Materials.PRESETS.viewmodel;
    const prev = mat.onBeforeCompile;
    const prevKey = mat.customProgramCacheKey?.bind(mat);
    mat.onBeforeCompile = (sh, r) => {
      prev?.call(mat, sh, r);
      Object.assign(sh.uniforms, Materials.unify, occUniforms, { uUni, uUni2 });
      if (hasContacts()) {
        Object.assign(sh.uniforms, contacts);
        sh.vertexShader = 'attribute vec2 ironContact; varying vec2 vContact;\n' + sh.vertexShader
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n vContact = ironContact;');
        sh.fragmentShader = `#define IRON_CONTACT
          varying vec2 vContact;
          uniform sampler2D uContactMap;
          uniform float uContactGain;
          ` + sh.fragmentShader.replace('#include <lights_fragment_begin>', `
            vec2 localBlock = texture2D(uContactMap, vContact).rg * (uUnifyMode < 1.5 ? uContactGain : 0.);
            #include <lights_fragment_begin>`);
      }
      if (hasDaylight()) {
        Object.assign(sh.uniforms, daylight);
        sh.fragmentShader = '#define IRON_DAYLIGHT\n' + DAYLIGHT_PARS + sh.fragmentShader;
      }
      if (p.site && p.occ !== false) sh.fragmentShader = '#define IRON_SITE\n' + sh.fragmentShader;
      if (p.occ === false) sh.fragmentShader = '#define IRON_NOOCC\n' + sh.fragmentShader;
      if (bakeActive()) {
        Object.assign(sh.uniforms, bakeUniforms);
        sh.fragmentShader = '#define IRON_BAKE\n' + sh.fragmentShader.replace('#include <lights_fragment_begin>', bakedLightsChunk());
      }
      if (wear) {
        sh.uniforms.uWear = { value: wear };
        sh.fragmentShader = '#define IRON_WEAR\nuniform sampler2D uWear;\n' + sh.fragmentShader;
      }
      if (uPaint) { sh.uniforms.uPaint = uPaint; sh.fragmentShader = '#define IRON_FREIGHT\nuniform vec3 uPaint;\n' + sh.fragmentShader; }
      if (uRibs) {
        sh.uniforms.uRibs = uRibs;
        sh.fragmentShader = 'uniform vec3 uRibs;\n' + sh.fragmentShader
          .replace('#include <map_fragment>', RIB_FOOTPRINT + '#include <map_fragment>')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + RIB_FILTER);
      }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>' + UNIFY_VERT_PARS)
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + UNIFY_VERT);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>' + UNIFY_FRAG_PARS)
        .replace('#include <map_fragment>', uPaint ? REPAINT_FRAG : p.scanMean ? TINT_SCAN : '#include <map_fragment>')
        .replace('#include <emissivemap_fragment>', 'float uIndoorK = 0.0; vec3 uIndoorFillC = vec3(0.0);' + UNIFY_FRAG + '\n#include <emissivemap_fragment>')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          {
            // A scene probe already holds the room's own light: keep its
            // reflections and most of its irradiance, and less of the fill.
            #ifdef IRON_PROBE
              float probeK = probeCoverAt(vPrbW);
            #else
              float probeK = 0.0;
            #endif
            float ik = 1.0 - uIndoorK * indoorAmount * (1.0 - probeK);
            float fillK = 1.0 - probeK;
            reflectedLight.indirectDiffuse *= ik;
            reflectedLight.indirectSpecular *= mix(ik, 1.0, 0.2);
            // The environment's sky, graded to the sky on screen (a probe holds its own radiance).
            {
              float rY = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix).y;
              reflectedLight.indirectSpecular *= mix(mix(uSkySpec, uSkySpecHi, smoothstep(0.12, 0.45, rY)), vec3(1.0), probeK);
            }
            ${DAYLIGHT_LIGHT}
            // Three r186 keeps raw albedo in diffuseColor for its Fresnel
            // calculation. Only the dielectric share scatters diffuse fill.
            reflectedLight.indirectDiffuse += material.diffuseContribution * uIndoorFillC * fillK;
            // Conductors have almost no diffuse response. Retain a little of the
            // practical lights in their broad indoor reflections.
            reflectedLight.indirectSpecular += material.specularColorBlended * uIndoorFillC * (0.24 + 0.45 * material.roughness) * fillK;
            #ifdef IRON_BAKE
              vec3 bakeE = bakeIrradiance(vUWP, transformDirectionByInverseViewMatrix(normal, viewMatrix));
              #ifdef IRON_CONTACT
                bakeE *= 1. - .59 * localBlock.g;
              #endif
              reflectedLight.indirectDiffuse += bakeE * BRDF_Lambert(material.diffuseContribution);
            #else
              vec3 bakeE = vec3(0.0);
            #endif
            #ifndef IRON_NOOCC
            // Reflection occlusion (render/OccField.js): where the mirrored
            // ray meets a kerb, container, wall or ceiling, the floor shows
            // that solid's own dim ambient radiance instead of open sky.
            // Off on Low (lite materials) and on rough films, whose reflection is a
            // dim, broad sheen: the march runs on puddles, wet rims and polished floors.
            if (uOccOn > 0.5 && uOccSteps > 0.5 && occUp > 0.55 && material.roughness < 0.5 && uUnifyMode < 0.5) {
              // Trace along the lobe's axis: the fine relief of the film would
              // otherwise dither the edge of each reflected solid per pixel.
              vec3 Rw = inverseTransformDirection(reflect(-geometryViewDir, normalize(mix(normal, nonPerturbedNormal, 0.7))), viewMatrix);
              // Mirror-like water takes every step; a damp film's blurred lobe
              // three. Far floors (small on screen) take fewer.
              float occSteps = material.roughness < 0.3 ? uOccSteps : 3.0;
              occSteps = max(3.0, floor(occSteps * (1.0 - 0.5 * smoothstep(15.0, 45.0, length(vUWP - cameraPosition)))));
              float occ = occReflect(vUWP + vec3(0.0, 0.02, 0.0), Rw, material.roughness, occSteps) * (1.0 - smoothstep(0.36, 0.5, material.roughness));
              // The height field is reliable on flat ground. Taper its
              // influence around a curved shoulder so the tracing cutoff
              // cannot draw a dark line around pipes, rails and rims.
              occ *= smoothstep(0.55, 0.84, occUp);
              // A probe holds the room it was captured in (its ceiling and
              // walls): keep the probe's view of the room overhead.
              occ *= 1.0 - 0.6 * probeK * smoothstep(0.35, 0.7, Rw.y);
              if (occ > 0.0) {
                // Typical paint, concrete and steel reflect about a quarter
                // of the ambient light they receive.
                // three r187+ adds the environment's irradiance into irradiance (r186 kept it in iblIrradiance).
                vec3 occL = 0.22 * (irradiance * RECIPROCAL_PI * ik + uIndoorFillC * fillK + bakeE * RECIPROCAL_PI);
                vec3 occS = occL * EnvironmentBRDF(normal, geometryViewDir, material.specularColorBlended, material.specularF90, material.roughness);
                reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, min(occS, reflectedLight.indirectSpecular), occ);
              }
            }
            #endif
            #ifdef IRON_CONTACT
              // Short-range diffuse visibility. The directional light and
              // dynamic flashes retain their own shadow and distance tests.
              float open = max(.11, 1. - 1.2 * localBlock.r);
              reflectedLight.indirectDiffuse *= open;
              reflectedLight.indirectSpecular *= mix(1., open, .83);
            #endif
          }`);
    };
    mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|unify' + (uPaint ? 'P' : p.scanMean ? 'T' : '') + (uRibs ? 'R' : '') + (wear ? 'W' : '') + (bakeActive() ? 'B' : '') + (hasContacts() ? 'C' : '') + (hasDaylight() ? 'D' : '') + (p.occ === false ? 'N' : p.site ? 'S' : '');
    if (p.site) surfaceSampling(mat);
    mat.needsUpdate = true;
    applyProbes(mat);
  }

  surface(m) { return this.surfaceOf.get(m) || 'concrete'; }

  /** Kept for API compatibility; level materials get their weathering through applyUnify. */
  macro() {}
}
