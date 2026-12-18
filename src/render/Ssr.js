import * as THREE from 'three';
import { Pass } from 'postprocessing';
import { probeEstimateGlsl, probeLayout, probeUniforms } from './SceneProbes.js';

/**
 * Screen-space reflections (render owner). A linear HDR pass between ambient
 * occlusion and bloom that ray-marches the reflected view ray against the
 * world depth, so wet ground, a polished floor or still water mirror the lit
 * glazing, strips, signs and lamps a few metres away, which a probe captured
 * from one point cannot place.
 *
 * Which pixels reflect: opted-in materials (ssrSurface) write a negative
 * alpha into the HDR scene target, -(1 + level + strength / 2), with level
 * the roughness in 0.04 steps (15 marks still water) and strength in [0, 2):
 * 1 is the water film's own Fresnel, more lifts it (puddles at night read as
 * mirrors of the lamps).
 * Every other opaque material writes 1. While the world pass draws, the
 * renderer masks alpha writes for blended draws (ssrAlphaLock), so rain,
 * halos and glass leave the mask intact; N8AO passes alpha through.
 *
 * The material keeps its probe reflection. Where a ray hits, the pass swaps
 * the probe's estimate along that ray for what the screen shows there:
 * colour + w * conf * (g * hit - probe / 2), with w the environment BRDF and g
 * the strength. Where the ray misses, the probe reflection stays as it was
 * (lifted by g - 1 where g > 1), so nothing changes at quality 0 or for maps
 * that never opt in.
 *
 * Passes, no scene draws: a half-size mip chain of the frame (rough lobes
 * read coarser mips), the trace (half or full size), and a full-size
 * composite with a depth-aware upsample that also restores alpha to 1.
 */

export const ssrUniforms = { uSsrOn: { value: 0 } };

// Roughness levels and the still-water class (decodeSsr mirrors the GLSL).
export const SSR_ROUGH_STEP = 0.04;
export const SSR_MAX_LEVEL = 14;
export const SSR_WATER = 15;
// Half floats keep 7 fraction bits from 8 to 16: stay clear of the next level.
const K_MAX = 0.985;

/** Encode a strength (0-2, 1 the physical Fresnel) and roughness r into the HDR alpha; water marks still water. */
export function encodeSsr(strength, r, water = false) {
  const lvl = water ? SSR_WATER : Math.min(SSR_MAX_LEVEL, Math.max(0, Math.round(r / SSR_ROUGH_STEP)));
  return -(1 + lvl + Math.min(Math.max(strength * 0.5, 0), K_MAX));
}

/** Decode an HDR alpha: null where the pixel does not reflect. */
export function decodeSsr(a) {
  if (!(a < -0.5)) return null;
  const m = -a, lvl = Math.floor(m - 1);
  const water = lvl >= SSR_WATER;
  return { strength: 2 * (m - 1 - lvl), water, roughness: water ? 0.05 : Math.min(lvl, SSR_MAX_LEVEL) * SSR_ROUGH_STEP };
}

/** Quality level (QUALITY_PRESETS[q].ssr) to trace settings; null when off. */
export function ssrConfig(level) {
  if (!(level > 0)) return null;
  if (level === 1) return { scale: 0.5, steps: 40, refine: 5 };
  if (level === 2) return { scale: 0.5, steps: 56, refine: 5 };
  return { scale: 1, steps: 64, refine: 6 };
}

/** Karis' fit of the split-sum environment BRDF for F0 = 0.04 (shared with the GLSL). */
export function envBrdf(roughness, nDotV, f0 = 0.04) {
  const r = [roughness * -1 + 1, roughness * -0.0275 + 0.0425, roughness * -0.572 + 1.04, roughness * 0.022 - 0.04];
  const a004 = Math.min(r[0] * r[0], 2 ** (-9.28 * nDotV)) * r[0] + r[1];
  return f0 * (-1.04 * a004 + r[2]) + (1.04 * a004 + r[3]);
}

const SSR_ENCODE_GLSL = /* glsl */`
uniform float uSsrOn;
// A material sets these anywhere in main (TidewayFinish does per pixel):
// ssrK the reflection strength 0-2 (1 the physical Fresnel), ssrRough the roughness its reflection
// is blurred by (negative: the material's own).
float ssrK = SSR_K;
float ssrRough = SSR_ROUGH;
float ssrEncode(float k, float r, bool water) {
  float lvl = water ? ${SSR_WATER.toFixed(1)} : floor(clamp(r, 0.0, ${(SSR_MAX_LEVEL * SSR_ROUGH_STEP).toFixed(2)}) / ${SSR_ROUGH_STEP.toFixed(2)} + 0.5);
  return -(1.0 + lvl + clamp(k * 0.5, 0.0, ${K_MAX}));
}
`;

const surfaces = new Set();
/** True once any material has opted in (Renderer enables the pass then). */
export const ssrWanted = () => surfaces.size > 0;

/**
 * Opt an opaque lit material into screen-space reflections.
 *   strength  0-2, 1 the physical reflectance (the material may set ssrK per pixel)
 *   roughness blur roughness; default: the material's own per-pixel roughness
 *   water     still water: rippled by two scrolling layers in the pass
 * Idempotent. The material keeps its probe reflection, which stays wherever
 * a ray misses (and at quality 0, where the pass is off).
 */
export function ssrSurface(material, { strength = 1, roughness = null, water = false } = {}) {
  if (!material || material.transparent || material.userData.ssr) return material;
  material.userData.ssr = { strength, roughness, water };
  surfaces.add(material);
  material.addEventListener?.('dispose', () => surfaces.delete(material));
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = function (sh, r) {
    prev?.call(this, sh, r);
    if (sh.fragmentShader.includes('float ssrEncode(')) return;
    sh.uniforms.uSsrOn = ssrUniforms.uSsrOn;
    const pre = SSR_ENCODE_GLSL.replace('SSR_K', Number(strength).toFixed(4)).replace('SSR_ROUGH', roughness === null ? '-1.0' : Number(roughness).toFixed(4));
    sh.fragmentShader = pre + sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
      if (uSsrOn > 0.5) {
        float ssrR = ssrRough >= 0.0 ? ssrRough : material.roughness;
        if (ssrK > 0.004) gl_FragColor.a = ssrEncode(ssrK, ssrR, ${water ? 'true' : 'false'});
      }`);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + `|ssr${water ? 'W' : ''}${strength}${roughness ?? ''}`;
  material.needsUpdate = true;
  return material;
}

/**
 * While the world pass draws into `isTarget`, blended draws (rain, halos,
 * glass, decals) keep the scene alpha: the reflection mask survives them.
 * Wraps gl.colorMask (three caches its own state, so the requested mask is
 * replayed when the lock lifts) and the renderer's renderBufferDirect.
 */
export function ssrAlphaLock(renderer, isTarget) {
  const gl = renderer.getContext();
  if (!gl || gl.__ssrLock) return;
  const colorMask = gl.colorMask.bind(gl);
  let last = [true, true, true, true], lock = false;
  gl.colorMask = (r, g, b, a) => { last = [r, g, b, a]; colorMask(r, g, b, lock ? false : a); };
  gl.__ssrLock = true;
  const direct = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const blended = material && material.blending !== THREE.NoBlending && (material.transparent || material.blending !== THREE.NormalBlending);
    if (!blended || ssrUniforms.uSsrOn.value < 0.5 || !isTarget(renderer.getRenderTarget())) return direct.call(this, camera, scene, geometry, material, object, group);
    lock = true;
    colorMask(last[0], last[1], last[2], false);
    try { return direct.call(this, camera, scene, geometry, material, object, group); } finally {
      lock = false;
      colorMask(last[0], last[1], last[2], last[3]);
    }
  };
}

const VERT = /* glsl */`void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COMMON = /* glsl */`
uniform highp sampler2D tDepth;
uniform vec2 uFull;
uniform mat4 uProj;
uniform float uNear, uFar;
float viewZ(float d) { return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
float depthAt(ivec2 p) { return texelFetch(tDepth, clamp(p, ivec2(0), ivec2(uFull) - 1), 0).r; }
vec3 viewPos(vec2 uv, float z) {
  return vec3(-z * (uv * 2.0 - 1.0 + vec2(uProj[2][0], uProj[2][1])) / vec2(uProj[0][0], uProj[1][1]), z);
}
// View-space normal from the depth around a texel, taking the flatter side
// each way so silhouettes do not bend it.
vec3 normalAt(ivec2 p, vec3 P) {
  vec2 px = 1.0 / uFull, uv = (vec2(p) + 0.5) * px;
  float zl = viewZ(depthAt(p - ivec2(1, 0))), zr = viewZ(depthAt(p + ivec2(1, 0)));
  float zb = viewZ(depthAt(p - ivec2(0, 1))), zt = viewZ(depthAt(p + ivec2(0, 1)));
  vec3 dx = abs(zl - P.z) < abs(zr - P.z) ? P - viewPos(uv - vec2(px.x, 0.0), zl) : viewPos(uv + vec2(px.x, 0.0), zr) - P;
  vec3 dy = abs(zb - P.z) < abs(zt - P.z) ? P - viewPos(uv - vec2(0.0, px.y), zb) : viewPos(uv + vec2(0.0, px.y), zt) - P;
  vec3 n = normalize(cross(dx, dy));
  return dot(n, P) > 0.0 ? -n : n;
}
`;

function downsampleMaterial() {
  return new THREE.ShaderMaterial({
    name: 'SsrDownsample', depthTest: false, depthWrite: false,
    uniforms: { tInput: { value: null }, uInv: { value: new THREE.Vector2() } },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      uniform sampler2D tInput; uniform vec2 uInv;
      void main() {
        // One bilinear tap at the corner shared by four texels averages them.
        vec3 c = texture2D(tInput, gl_FragCoord.xy * uInv).rgb;
        if (any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
        gl_FragColor = vec4(min(max(c, vec3(0.0)), vec3(64.0)), 1.0);
      }`,
  });
}

function traceMaterial(cfg) {
  return new THREE.ShaderMaterial({
    name: 'SsrTrace', depthTest: false, depthWrite: false,
    defines: { STEPS: cfg.steps, REFINE: cfg.refine },
    uniforms: {
      ...probeUniforms,
      tDepth: { value: null }, tInput: { value: null }, tColor: { value: null },
      uFull: { value: new THREE.Vector2(1, 1) }, uScale: { value: 2 },
      uProj: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() }, uPrbCam: { value: new THREE.Vector3() },
      uNear: { value: 0.1 }, uFar: { value: 1000 }, uFog: { value: 0 }, uTime: { value: 0 },
      uMaxDist: { value: 60 }, uThick: { value: 0.25 }, uDebug: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      ${COMMON}
      uniform sampler2D tInput; uniform sampler2D tColor;
      uniform int uScale; uniform mat4 uViewInv; uniform vec3 uPrbCam;
      uniform float uFog, uTime, uMaxDist, uThick, uDebug;
      ${probeEstimateGlsl('uPrbCam')}
      vec2 envBrdf(float r, float nv) {
        vec4 c = r * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
        float a004 = min(c.x * c.x, exp2(-9.28 * nv)) * c.x + c.y;
        return vec2(-1.04, 1.04) * a004 + c.zw;
      }
      // Reflections of lamps run to 50 in scene radiance: a soft shoulder
      // from 8 keeps one image from flooding the bloom.
      vec3 softCap(vec3 c) {
        float m = max(max(c.r, c.g), c.b);
        return m > 8.0 ? c * (8.0 + 8.0 * (1.0 - exp((8.0 - m) / 8.0))) / m : c;
      }
      // Still water: two scrolling ripple layers (world xz slopes), faded
      // where a pixel spans their wavelength.
      vec2 ripple(vec2 p, float foot) {
        vec2 s = vec2(0.0);
        float k1 = 1.0 - smoothstep(0.12, 0.4, foot / 0.9), k2 = 1.0 - smoothstep(0.12, 0.4, foot / 0.31);
        vec2 a = vec2(0.83, 0.56), b = vec2(-0.38, 0.92), c = vec2(0.97, -0.24), d = vec2(0.2, 0.98);
        s += k1 * 0.022 * (a * cos(dot(a, p) * 6.98 - uTime * 1.9) + b * cos(dot(b, p) * 5.4 + uTime * 1.6 + 1.3));
        s += k2 * 0.012 * (c * cos(dot(c, p) * 20.3 - uTime * 3.4 + 0.7) + d * cos(dot(d, p) * 17.1 + uTime * 2.9 + 2.1));
        return s;
      }
      float edgeFade(vec2 S) {
        vec2 e = min(S, 1.0 - S);
        return smoothstep(0.0, 0.07, min(e.x, e.y));
      }
      // The frame's colour where a ray lands. A rough lobe reads a coarser
      // mip; on up-facing ground (upK) the lobe draws out along the view, as
      // wet asphalt streaks lamps: seven taps along the ray, no further
      // apart than the mip's texel.
      vec3 hitColor(vec2 Sh, float hdist, float depth, float r, float nv, float upK, vec2 dS) {
        float px = hdist * (r * r * 0.75 + 0.0015) * uFull.y * 0.5 * uProj[1][1] / max(depth, 0.1);
        float st = mix(1.0, clamp(0.5 / nv, 1.0, 6.0), upK);
        vec2 dir = normalize(dS * uFull + 1e-6) / uFull;
        float lod = log2(max(px * max(1.0, st / 3.0) / float(uScale), 1.0));
        vec3 c = vec3(0.0);
        for (int j = -3; j <= 3; j++) {
          c += (4.0 - abs(float(j))) * textureLod(tColor, Sh + dir * float(j) * px * st / 3.0, lod).rgb;
        }
        return c / 16.0;
      }
      void main() {
        ivec2 hp = ivec2(gl_FragCoord.xy), fp = hp * uScale;
        // The first reflecting texel of the block.
        float a = texelFetch(tInput, fp, 0).a;
        if (uScale > 1 && a > -0.5) {
          ivec2 o[3] = ivec2[3](ivec2(1, 0), ivec2(0, 1), ivec2(1, 1));
          for (int i = 0; i < 3; i++) {
            ivec2 q = min(fp + o[i], ivec2(uFull) - 1);
            float b = texelFetch(tInput, q, 0).a;
            if (b < -0.5) { a = b; fp = q; break; }
          }
        }
        if (a > -0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, -1.0); return; }
        float m = -a, lvl = floor(m - 1.0), k = m - 1.0 - lvl, g = 2.0 * k;
        bool water = lvl > 14.5;
        float r = water ? 0.05 : lvl * 0.04;
        float d = depthAt(fp);
        if (d >= 1.0 || k < 0.004) { gl_FragColor = vec4(0.0); return; }
        vec2 uv = (vec2(fp) + 0.5) / uFull;
        vec3 P = viewPos(uv, viewZ(d)), N = normalAt(fp, P), V = normalize(-P);
        vec3 Pw = (uViewInv * vec4(P, 1.0)).xyz;
        vec3 Nw = normalize(mat3(uViewInv) * N);
        if (water && Nw.y > 0.7) {
          float foot = -P.z / (uFull.y * 0.5 * uProj[1][1]);
          vec2 s = ripple(Pw.xz, foot);
          Nw = normalize(Nw + vec3(-s.x, 0.0, -s.y));
          N = normalize((vec4(Nw, 0.0) * uViewInv).xyz);
        }
        float nv = max(dot(N, V), 1e-3);
        vec2 ab = envBrdf(r, nv);
        float w = (0.04 * ab.x + ab.y) * (1.0 - smoothstep(0.32, 0.56, r));
        if (w * g < 1e-3) { gl_FragColor = uDebug > 1.5 ? vec4(0.0, 0.0, 0.3, 1.0) : vec4(0.0); return; }
        vec3 R = reflect(-V, N);
        // March in screen space with perspective-correct depth, from just
        // off the surface to uMaxDist or the near plane, clipped to the screen.
        vec3 P0 = P + N * (0.01 + 0.002 * -P.z);
        float L = uMaxDist;
        if (R.z > 0.0) L = min(L, (-2.0 * uNear - P0.z) / R.z);
        vec3 P1 = P0 + R * L;
        vec4 H0 = uProj * vec4(P0, 1.0), H1 = uProj * vec4(P1, 1.0);
        float k0 = 1.0 / H0.w, k1 = 1.0 / H1.w;
        vec2 S0 = H0.xy * k0 * 0.5 + 0.5, S1 = H1.xy * k1 * 0.5 + 0.5, dS = S1 - S0;
        float tEnd = 1.0;
        if (dS.x > 1e-6) tEnd = min(tEnd, (1.0 - S0.x) / dS.x); else if (dS.x < -1e-6) tEnd = min(tEnd, -S0.x / dS.x);
        if (dS.y > 1e-6) tEnd = min(tEnd, (1.0 - S0.y) / dS.y); else if (dS.y < -1e-6) tEnd = min(tEnd, -S0.y / dS.y);
        float zk0 = P0.z * k0, zk1 = P1.z * k1;
        float conf = 0.0, tHit = 0.0;
        vec3 hitC = vec3(0.0);
        float upK = smoothstep(0.6, 0.9, Nw.y);
        if (tEnd > 0.0 && length(dS * tEnd * uFull) > 2.0) {
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          // tf: the last sample in front of a visible surface; tOcc: where
          // the ray first passed behind one after that.
          float ta = 0.0, tb = -1.0, tf = -1.0, tOcc = -1.0, gap = 0.0, rzPrev = P0.z, thick = uThick;
          // About one sample per 5 trace texels along the screen path, at
          // least 8 and at most STEPS: a lit window band 20 texels tall
          // is never stepped over.
          float lenPx = length(dS * tEnd * uFull) / float(uScale);
          int n = int(clamp(lenPx / 5.0, 8.0, float(STEPS)));
          float fn = float(n);
          for (int i = 0; i < STEPS; i++) {
            if (i >= n) break;
            float t = tEnd * (float(i) + 0.3 + 0.7 * jit) / fn;
            vec2 S = S0 + dS * t;
            float rz = mix(zk0, zk1, t) / mix(k0, k1, t);
            float sd = depthAt(ivec2(S * uFull));
            float sz = viewZ(sd);
            float dz = sz - rz;
            thick = uThick + abs(rz - rzPrev) + 0.015 * -rz;
            if (dz > 0.0 && dz < thick) { tb = t; break; }
            if (dz <= 0.0) { if (sd < 1.0) { tf = t; gap = -dz; } }
            else if (tf >= 0.0 && tOcc < 0.0) tOcc = t;
            ta = t; rzPrev = rz;
          }
          if (tb > 0.0) {
            tHit = 0.5;
            for (int j = 0; j < REFINE; j++) {
              float t = 0.5 * (ta + tb);
              vec2 S = S0 + dS * t;
              float rz = mix(zk0, zk1, t) / mix(k0, k1, t);
              float dz = viewZ(depthAt(ivec2(S * uFull))) - rz;
              if (dz > 0.0) tb = t; else ta = t;
            }
            vec2 Sh = S0 + dS * tb;
            ivec2 hq = ivec2(Sh * uFull);
            float hd = depthAt(hq);
            float rz = mix(zk0, zk1, tb) / mix(k0, k1, tb), hz = viewZ(hd);
            if (hd < 1.0 && hz - rz < thick * 1.5) {
              tHit = 1.0;
              vec3 Ph = viewPos(Sh, hz);
              vec3 Nh = normalAt(hq, Ph);
              conf = edgeFade(Sh) * (1.0 - smoothstep(0.75, 1.0, tb))
                * (1.0 - smoothstep(0.3, 0.75, R.z))
                * (1.0 - smoothstep(-0.05, 0.2, dot(Nh, R)));
              hitC = hitColor(Sh, length(Ph - P), -Ph.z, r, nv, upK, dS);
            }
          }
          // No surface met, but the ray went through an opening (glazing,
          // which writes no depth, or a gap) and on behind a nearer surface:
          // what it saw last, the lit room through a shop or hall window,
          // stands in for what it would meet, weaker with the gap left.
          if (conf <= 0.0 && tOcc > 0.0 && gap > 0.5) {
            vec2 Sf = S0 + dS * tf;
            float rz = mix(zk0, zk1, tf) / mix(k0, k1, tf);
            vec3 Pf = viewPos(Sf, rz);
            tHit = 0.25;
            conf = 0.65 * edgeFade(Sf) * (1.0 - smoothstep(0.75, 1.0, tf))
              * (1.0 - smoothstep(0.3, 0.75, R.z)) * exp(-gap / 25.0);
            hitC = hitColor(Sf, length(Pf - P) + 0.5 * gap, -rz, r, nv, upK, dS);
          }
        }
        // QA view 2: red the weight x4, green the confidence, blue a refined hit.
        if (uDebug > 1.5) { gl_FragColor = vec4(w * 4.0, conf, tHit, 1.0); return; }
        if (conf <= 0.0 && g <= 1.0) { gl_FragColor = vec4(0.0); return; }
        vec3 Rw = normalize(mat3(uViewInv) * R);
        // The materials hold their own probe lamps to a soft shoulder (the
        // hall polish near 1.3, the deck's film blurs them): the estimate
        // taken away is held the same way, so a hit never digs a dark hole
        // where the probe saw a lamp.
        vec3 pe = probeEstimate(Pw, Rw, max(r, 0.05));
        float pm = max(max(pe.r, pe.g), pe.b);
        if (pm > 0.75) pe *= (0.75 + 0.6 * (1.0 - exp((0.75 - pm) / 0.6))) / pm;
        // A hit adds g times the screen's image and takes back half the
        // probe's estimate there: the estimate cannot see what a material
        // made of its own probe light (the hall polish, the deck's held-back
        // grazing images), and taking all of it greyed lit floors. A miss
        // keeps the probe, lifted where the strength passes 1.
        vec3 dHit = g * softCap(hitC) - 0.5 * min(g, 1.0) * pe;
        vec3 dMiss = max(g - 1.0, 0.0) * pe;
        float wt = w * exp(-uFog * length(P) * 0.7);
        gl_FragColor = vec4(wt * mix(dMiss, dHit, conf), 0.5 * wt * min(g, 1.0) * conf);
      }`,
  });
}

function compositeMaterial() {
  return new THREE.ShaderMaterial({
    name: 'SsrComposite', depthTest: false, depthWrite: false,
    uniforms: {
      tDepth: { value: null }, tInput: { value: null }, tTrace: { value: null },
      uFull: { value: new THREE.Vector2(1, 1) }, uTrace: { value: new THREE.Vector2(1, 1) }, uScale: { value: 2 },
      uProj: { value: new THREE.Matrix4() }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uPass: { value: 0 }, uDebug: { value: 0 },
    },
    vertexShader: VERT,
    fragmentShader: /* glsl */`
      ${COMMON}
      uniform sampler2D tInput; uniform sampler2D tTrace;
      uniform vec2 uTrace; uniform int uScale; uniform float uPass, uDebug;
      void main() {
        ivec2 fp = ivec2(gl_FragCoord.xy);
        vec4 c = texelFetch(tInput, fp, 0);
        if (c.a > -0.5) { gl_FragColor = uDebug > 0.5 ? vec4(vec3(dot(c.rgb, vec3(0.1))), 1.0) : c; return; }
        if (uPass > 0.5) { gl_FragColor = vec4(c.rgb, 1.0); return; }
        float z0 = viewZ(depthAt(fp));
        // Gather the trace over 5 x 5 texels: a Gaussian as wide as the
        // lobe (about 1.5 px for still water, 3 px at roughness 0.2) that
        // keeps to this surface's depth, so single rays' hits and misses
        // merge into one soft image.
        float r = floor(-c.a - 1.0);
        r = r > 14.5 ? 0.05 : r * 0.04;
        float sig = (1.2 + 10.0 * r) / float(uScale);
        vec2 tp = (vec2(fp) + 0.5) / float(uScale) - 0.5;
        ivec2 b = ivec2(floor(tp + 0.5));
        float zs = 1.0 / (0.04 * -z0 + 0.03);
        vec4 acc = vec4(0.0);
        float ws = 0.0;
        for (int j = -2; j <= 2; j++) {
          for (int i = -2; i <= 2; i++) {
            ivec2 q = clamp(b + ivec2(i, j), ivec2(0), ivec2(uTrace) - 1);
            vec4 t = texelFetch(tTrace, q, 0);
            if (t.a < 0.0) continue;
            vec2 d = vec2(q) - tp;
            float zq = viewZ(depthAt(q * uScale));
            float wt = exp(-dot(d, d) / (2.0 * sig * sig) - abs(zq - z0) * zs) + 1e-6;
            acc += t * wt;
            ws += wt;
          }
        }
        vec4 ref = ws > 0.0 ? acc / ws : vec4(0.0);
        if (uDebug > 1.5) { gl_FragColor = vec4(ref.rgb, 1.0); return; }
        if (uDebug > 0.5) {
          // QA view: red the strength, green the applied weight x5, blue the roughness level.
          float m = -c.a, lvl = floor(m - 1.0);
          gl_FragColor = vec4(m - 1.0 - lvl, clamp(ref.a * 5.0, 0.0, 1.0), lvl / 15.0, 1.0);
          return;
        }
        // Never darker than taking half the reflected share away.
        vec3 col = max(c.rgb + ref.rgb, c.rgb * (1.0 - clamp(ref.a, 0.0, 1.0)));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

export class SsrPass extends Pass {
  constructor(camera, scene) {
    super('SsrPass');
    this.viewCamera = camera;
    this.world = scene;
    this.needsDepthTexture = true;
    this.depthTexture = null;
    this.level = 1;
    this.cfg = ssrConfig(1);
    this.time = 0;
    this.width = 1; this.height = 1;
    const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace };
    this.colorTarget = new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true });
    this.colorTarget.texture.name = 'Ssr.color';
    this.traceTarget = new THREE.WebGLRenderTarget(1, 1, { ...half, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
    this.traceTarget.texture.name = 'Ssr.trace';
    this.downsample = downsampleMaterial();
    this.composite = compositeMaterial();
    this.trace = null;
    this._layout = undefined;
    this.fullscreenMaterial = this.composite;
  }

  getDepthTexture() { return this.depthTexture; }
  setDepthTexture(texture) { this.depthTexture = texture; }

  /** Quality level 1-3 (ssrConfig); rebuilds the trace program when the step counts change. */
  setLevel(level) {
    const cfg = ssrConfig(level);
    if (!cfg) return;
    const changed = !this.cfg || cfg.steps !== this.cfg.steps || cfg.refine !== this.cfg.refine;
    const resized = !this.cfg || cfg.scale !== this.cfg.scale;
    this.level = level; this.cfg = cfg;
    if (changed) { this.trace?.dispose(); this.trace = null; }
    if (resized) this.setSize(this.width, this.height);
  }

  setSize(width, height) {
    this.width = width; this.height = height;
    const s = this.cfg?.scale ?? 0.5;
    const tw = Math.max(1, Math.floor(width * s)), th = Math.max(1, Math.floor(height * s));
    this.colorTarget.setSize(tw, th);
    this.traceTarget.setSize(tw, th);
  }

  _traceMaterial() {
    // The probe lookup is generated for the map's layout (SceneProbes).
    const layout = probeLayout();
    if (this.trace && this._layout === layout) return this.trace;
    this.trace?.dispose();
    this._layout = layout;
    return (this.trace = traceMaterial(this.cfg));
  }

  render(renderer, inputBuffer, outputBuffer, deltaTime = 0) {
    const cam = this.viewCamera, depth = this.depthTexture;
    const target = this.renderToScreen ? null : outputBuffer;
    // The scene's blended draws are done: lift the alpha lock and the
    // materials' encode for every later pass.
    ssrUniforms.uSsrOn.value = 0;
    const c = this.composite, cu = c.uniforms;
    cu.tInput.value = inputBuffer.texture;
    cu.uPass.value = depth && cam ? 0 : 1;
    this.fullscreenMaterial = c;
    if (cu.uPass.value) {
      // No depth yet: only restore the alpha.
      renderer.setRenderTarget(target);
      renderer.render(this.scene, this.camera);
      return;
    }
    this.time += Math.min(deltaTime || 0, 0.1);
    const full = cu.uFull.value.set(inputBuffer.width, inputBuffer.height);
    const scale = this.cfg.scale >= 1 ? 1 : 2;
    const tw = this.traceTarget.width, th = this.traceTarget.height;

    // 1. Half-size copy of the frame with mips for rough lobes.
    const ds = this.downsample;
    ds.uniforms.tInput.value = inputBuffer.texture;
    ds.uniforms.uInv.value.set(1 / tw, 1 / th);
    this.fullscreenMaterial = ds;
    renderer.setRenderTarget(this.colorTarget);
    renderer.render(this.scene, this.camera);

    // 2. Trace.
    const tr = this._traceMaterial(), u = tr.uniforms;
    u.tDepth.value = depth; u.tInput.value = inputBuffer.texture; u.tColor.value = this.colorTarget.texture;
    u.uFull.value.copy(full); u.uScale.value = scale;
    u.uProj.value.copy(cam.projectionMatrix); u.uViewInv.value.copy(cam.matrixWorld);
    u.uPrbCam.value.setFromMatrixPosition(cam.matrixWorld);
    u.uNear.value = cam.near; u.uFar.value = cam.far;
    const fog = this.world?.fog;
    u.uFog.value = fog?.isFogExp2 ? fog.density : 0;
    u.uTime.value = this.time;
    u.uDebug.value = this.composite.uniforms.uDebug.value;
    this.fullscreenMaterial = tr;
    renderer.setRenderTarget(this.traceTarget);
    renderer.render(this.scene, this.camera);

    // 3. Composite at full size.
    cu.tDepth.value = depth; cu.tTrace.value = this.traceTarget.texture;
    cu.uTrace.value.set(tw, th); cu.uScale.value = scale;
    cu.uProj.value.copy(cam.projectionMatrix); cu.uNear.value = cam.near; cu.uFar.value = cam.far;
    this.fullscreenMaterial = c;
    renderer.setRenderTarget(target);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.colorTarget.dispose(); this.traceTarget.dispose();
    this.downsample.dispose(); this.composite.dispose(); this.trace?.dispose();
  }
}
