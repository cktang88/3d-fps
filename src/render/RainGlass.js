/**
 * Rain on glass: beads of water on a window and a few runs that slide down
 * it. Static drops sit in two sizes of cell in the pane's own plane; a run is
 * a drop that slides down a wavering path and leaves a thin wet trail. Each
 * drop is a small lens, so the pane's reflections of lamps and signs break
 * into points of light. Below a pixel the drops fade and the pane just turns
 * a little rougher, so nothing glitters. Weather sets the amount, so dry maps
 * and dry spells show clean glass.
 *
 * Opt in per material: `rainGlass(material)`, or `rainGlass(material, { drops, runs })`
 * for a sheltered pane (fewer drops) or a streaming one (more runs).
 */
import * as THREE from 'three';

export const rainGlassUniforms = { uGlassRain: { value: 0 }, uGlassTime: { value: 0 } };

const VERT_PARS = /* glsl */`
varying vec3 vRgW; varying vec3 vRgN;`;
const VERT = /* glsl */`
{
  vec4 rgP = vec4(transformed, 1.0);
  vec3 rgN = objectNormal;
  #ifdef USE_INSTANCING
    rgP = instanceMatrix * rgP;
    rgN = mat3(instanceMatrix) * rgN;
  #endif
  vRgW = (modelMatrix * rgP).xyz;
  vRgN = mat3(modelMatrix) * rgN;
}`;

const FRAG_PARS = /* glsl */`
uniform float uGlassRain; uniform float uGlassTime; uniform vec2 uGlassMix;
varying vec3 vRgW; varying vec3 vRgN;
float rgHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// One layer of beads, s metres apart: xy the slope of the water, z its cover.
// A bead is a small soft-edged lens: it tilts most part-way out and lies
// flat again at the rim, so it shows as a point of light, never a dark ring.
vec3 rgDrops(vec2 uv, float s, float density, float fw) {
  vec2 g = uv / s, c = floor(g), f = fract(g) - 0.5;
  if (rgHash(c) > density) return vec3(0.0);
  vec2 o = (vec2(rgHash(c + 1.7), rgHash(c + 4.3)) - 0.5) * 0.4;
  float r = 0.12 + 0.14 * rgHash(c + 9.1);
  vec2 d = (f - o) / r;
  // A bead sags: flatter above, fuller below.
  d.y *= d.y > 0.0 ? 0.85 : 1.2;
  float q = dot(d, d);
  if (q >= 1.0) return vec3(0.0);
  float vis = 1.0 - smoothstep(0.7, 1.8, fw / (r * s)), e = 1.0 - q;
  return vec3(d * (0.9 * e), e * e) * vis;
}
// Runs: in a few 8 cm columns a drop slides down a 1.6 m band, then waits.
vec3 rgRuns(vec2 uv, float runs, float fw) {
  float W = 0.08, H = 1.6, col = floor(uv.x / W);
  float h = rgHash(vec2(col, 7.0));
  if (h > runs) return vec3(0.0);
  float band = floor(uv.y / H), ly = uv.y - band * H;
  float hb = rgHash(vec2(col, band));
  float speed = 0.14 + 0.3 * rgHash(vec2(col, band + 3.0)), period = H / speed + 2.0 + 6.0 * hb;
  float yh = H - mod(uGlassTime + hb * 37.0, period) * speed;
  float xc = (col + 0.5 + 0.25 * (hb - 0.5)) * W + 0.01 * sin(ly * 9.0 + hb * 20.0) + 0.004 * sin(ly * 23.0 + h * 11.0);
  float dx = uv.x - xc, vis = 1.0 - smoothstep(0.002, 0.006, fw);
  vec3 o = vec3(0.0);
  // The trail: a thin wet line above the head, drying from the top.
  float trail = ly - yh, w = 0.0018;
  if (trail > 0.0 && trail < 0.6 && abs(dx) < w) {
    float x = dx / w;
    o = vec3(x * (1.0 - x * x) * 0.6, 0.0, (1.0 - trail / 0.6) * 0.5);
  }
  // The head: a bead heavier than the rest, about a centimetre long.
  vec2 d = vec2(dx, (ly - yh) * (ly > yh ? 0.7 : 1.3)) / 0.004;
  float q = dot(d, d);
  if (q < 1.0) o = vec3(d * ((1.0 - q) * 0.9), (1.0 - q) * (1.0 - q));
  return o * vis;
}`;

const FRAG = /* glsl */`
if (uGlassRain > 0.0) {
  vec3 Nw = normalize(vRgN);
  bool hz = abs(Nw.y) > 0.9;
  vec3 T = hz ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), Nw));
  vec3 B = hz ? normalize(cross(Nw, T)) : vec3(0.0, 1.0, 0.0);
  vec2 uv = vec2(dot(vRgW, T), dot(vRgW, B));
  float fw = length(fwidth(uv));
  float amt = clamp(uGlassRain, 0.0, 1.0);
  // Beads 2 to 6 mm across, and a finer scatter of 1 to 3 mm.
  vec3 a = rgDrops(uv, 0.012, 0.55 * uGlassMix.x, fw);
  vec3 b = rgDrops(uv + 3.7, 0.007, 0.45 * uGlassMix.x, fw);
  vec3 c = hz ? vec3(0.0) : rgRuns(uv, 0.12 * uGlassMix.y, fw);
  vec3 sum = (a + b + c) * amt;
  float cover = clamp(max(max(a.z, b.z), c.z), 0.0, 1.0) * amt;
  // The water surface tilts out from each bead's centre.
  normal = normalize(normal + (viewMatrix * vec4(T * sum.x + B * sum.y, 0.0)).xyz);
  // Beads too small to see still scatter: the pane reads a little rougher.
  roughnessFactor = max(roughnessFactor, mix(0.0, 0.16, smoothstep(0.004, 0.03, fw) * amt * uGlassMix.x));
  // A bead bends what is behind it a little: the faintest spot on the pane.
  diffuseColor.a = min(1.0, diffuseColor.a + cover * 0.04);
}`;

/** Beads and runs of rain on a glass material. drops and runs scale the defaults (1, 1). */
export function rainGlass(material, { drops = 1, runs = 1 } = {}) {
  if (!material?.isMeshStandardMaterial || material.userData.rainGlass) return material;
  material.userData.rainGlass = true;
  const mix = { value: new THREE.Vector2(drops, runs) };
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    if (sh.vertexShader.includes('varying vec3 vRgW;')) return;
    Object.assign(sh.uniforms, rainGlassUniforms, { uGlassMix: mix });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>' + VERT_PARS)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + VERT);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + FRAG_PARS)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + FRAG);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|rainGlass';
  material.needsUpdate = true;
  return material;
}
