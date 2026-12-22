import { cameraProfiles, sensorExposure } from './CameraProfiles.js';
import { ActionExposure, Shutter, PhoneExposure, shutterShader } from './Sensor.js';
import { stableSunFilter } from './SunFilter.js';
import { cameraGrade, dayResponse, nightResponse } from './CameraGrade.js';
import * as THREE from 'three';
import {
  EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, SMAAPreset,
  VignetteEffect, ChromaticAberrationEffect, NoiseEffect, BlendFunction, GodRaysEffect,
  Effect, EffectAttribute, KernelSize,
} from 'postprocessing';
import { DepthType, N8AOPostPass } from 'n8ao';
import { FsrPass, PRESET_UPSCALING } from './Fsr.js';
import { drawBatchRuns, skipEmptyBatches } from './BatchDraws.js';
import { installTriangleFilter } from './TriangleFilter.js';
import { GpuTimer } from './GpuTimer.js';
import { SsrPass, ssrAlphaLock, ssrUniforms, ssrWanted } from './Ssr.js';
import { uploadRing } from './UploadRing.js';
import { wireUniforms } from './WireAA.js';
import { occUniforms } from './OccField.js';

/* ------------------------------------------------------------------------------------------------
 * Custom effects
 * ---------------------------------------------------------------------------------------------- */

/** Contrast-adaptive sharpening (after AMD FidelityFX CAS). Restores the crispness lost to SMAA, TAA-free
 * upscaling (dynamic resolution / render scale) and half-res effects, without ringing on hard edges. */
export class SharpenEffect extends Effect {
  constructor(amount = 0.5) {
    super('SharpenEffect', /* glsl */`
      uniform float sharpness;
      uniform float opticalSpread;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 b = texture2D(inputBuffer, uv + vec2(0.0, -texelSize.y)).rgb;
        vec3 d = texture2D(inputBuffer, uv + vec2(-texelSize.x, 0.0)).rgb;
        vec3 e = inputColor.rgb;
        vec3 f = texture2D(inputBuffer, uv + vec2(texelSize.x, 0.0)).rgb;
        vec3 h = texture2D(inputBuffer, uv + vec2(0.0, texelSize.y)).rgb;
        vec3 mn = min(e, min(min(b, d), min(f, h)));
        vec3 mx = max(e, max(max(b, d), max(f, h)));
        // This footprint has five samples. Its ceiling is one. Choose
        // one weight for all channels to preserve the hue of painted text.
        vec3 headroom = clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0);
        float w = -sqrt(min(headroom.x,min(headroom.y,headroom.z))) / mix(8.0, 5.0, sharpness);
        vec3 c = (e + (b + d + f + h) * w) / (1.0 + 4.0 * w);
        c = mix(e, clamp(c, 0.0, 1.0), .80 * sharpness);
        // Measured subpixel spread toward the image circle edge. Reuse the
        // same symmetric taps so straight lines keep their position and hue.
        if (opticalSpread > 0.0) {
          float radius = length((2.0 * uv - 1.0) / texelSize) / length(1.0 / texelSize);
          float field = opticalSpread * (1.0 + smoothstep(.42, .90, radius));
          c = mix(c, (b + d + f + h) * .25, field);
        }
        outputColor = vec4(c, inputColor.a);
      }`, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map([['sharpness', new THREE.Uniform(amount)], ['opticalSpread', new THREE.Uniform(0)]]),
    });
  }
}

/** One scene-to-display response shared with the full-resolution composite. */
export class GradeEffect extends Effect {
  constructor(field = new THREE.Uniform(null)) {
    super('GradeEffect', /* glsl */`
      ${cameraGrade}
      ${sensorExposure}
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        outputColor = vec4(grade(exposeSensor(inputColor.rgb, uv)), inputColor.a);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map([
        ['cameraResponse', new THREE.Uniform(new THREE.Vector3(dayResponse.scale, dayResponse.white, 1))],
        ['cameraCurve', new THREE.Uniform(new THREE.Vector4(0,0,0,0))],
        ['useCameraField', new THREE.Uniform(false)],
        ['cameraField', field],
      ]),
    });
    this.profile = dayResponse;
    this.look = cameraProfiles.mirrorless;
    this.lowHealth = 0;
  }

  setNight(active) {
    this.profile = active ? nightResponse : dayResponse;
  }

  update(renderer) {
    // The meter updates inside the sky draw. Sample it here, after the
    // world pass, so the foreground and world use the same frame.
    const { scale, white, fade } = this.profile;
    const { curve, chroma } = this.profile === nightResponse ? this.look.night : this.look.day;
    this.uniforms.get('cameraCurve').value.fromArray(curve);
    this.uniforms.get('useCameraField').value = this.look !== cameraProfiles.mirrorless && !!this.uniforms.get('cameraField').value;
    this.uniforms.get('cameraResponse').value.set(
      renderer.toneMappingExposure * scale, white, chroma * (1 - this.lowHealth * fade),
    );
  }
}

/** Lens: dirt lit by bloom + soft sun glare (only when the sun disc is on screen and unoccluded). HDR, pre-tonemap. */
export class LensEffect extends Effect {
  constructor(bloom, dirtTex) {
    const shutter = new Shutter();
    super('LensEffect', /* glsl */`
      ${shutterShader}
      uniform sampler2D tBloom; uniform sampler2D tDirt;
      uniform vec2 sunUV; uniform float sunOn; uniform vec3 sunColor; uniform float dirtK; uniform float aspect;
      float skyAt(vec2 p) { return step(0.9999, readDepth(clamp(p, 0.001, 0.999))); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        vec3 dirt = texture2D(tDirt, uv).rgb;
        vec3 b = texture2D(tBloom, uv).rgb;
        vec3 col = max(inputColor.rgb + shutterDelta(uv), 0.0) + b * dirt * dirtK;
        if (sunOn > 0.0) {
          // Visibility of the sun disc from the depth buffer (9 taps).
          float vis = 0.0;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) vis += skyAt(sunUV + vec2(float(i), float(j)) * vec2(0.012 / aspect, 0.012));
          vis = vis / 9.0 * sunOn;
          vec2 d = (uv - sunUV) * vec2(aspect, 1.0);
          float r = length(d);
          float glow = exp(-r * 5.0) * 0.18 + exp(-r * 18.0) * 0.35;
          float streak = exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 3.0) * 0.12;
          // Faint ghost opposite the sun.
          vec2 g = (uv - (1.0 - sunUV)) * vec2(aspect, 1.0);
          float ghost = (1.0 - smoothstep(0.0, 0.07, abs(length(g) - 0.05))) * 0.02;
          col += sunColor * vis * (glow + streak + ghost + dirt * exp(-r * 1.6) * 0.22);
        }
        outputColor = vec4(col, inputColor.a);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['sensorTurn', new THREE.Uniform(shutter.rotation)],
        ['sensorTravel', new THREE.Uniform(shutter.travel)],
        ['sensorProjection', new THREE.Uniform(shutter.projection)],
        ['tBloom', new THREE.Uniform(bloom.texture)],
        ['tDirt', new THREE.Uniform(dirtTex)],
        ['sunUV', new THREE.Uniform(new THREE.Vector2(0.5, 0.5))],
        ['sunOn', new THREE.Uniform(0)],
        ['sunColor', new THREE.Uniform(new THREE.Color(1.0, 0.72, 0.42))],
        ['dirtK', new THREE.Uniform(0.55)],
        ['aspect', new THREE.Uniform(1.6)],
      ]),
    });
    this.bloom = bloom;
    this.shutter = shutter;
    this.field = new THREE.Uniform(null);
    this.usePhone = false;
    this.meterTime = 0;
  }
  update(renderer, inputBuffer) {
    this.uniforms.get('tBloom').value = this.bloom.texture;
    // Meter only the world. The same texture is sampled at the foreground
    // pixel in both the native pass and the output-resolution FSR composite.
    if (this.meterCamera) {
      this.field.value = (this.action ??= new ActionExposure()).render(renderer,
        inputBuffer.texture, this.meterCamera, this.meterTime, this.meterAnchor, this.aiming, this.night);
    } else {
      this.field.value = this.usePhone
        ? (this.phone ??= new PhoneExposure()).render(renderer, inputBuffer.texture) : null;
    }
  }
  dispose() {
    this.field.value = null;
    this.phone?.dispose();
    this.phone = null;
    this.action?.dispose();
    this.action = null;
    super.dispose();
  }
}

/** Procedural lens-dirt texture: smudges, specks, faint streaks (subtle, only visible against bright light). */
function lensDirtTexture(w = 1024, h = 576) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  let s = 1337; const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) { // large soft smudges
    const x = R() * w, y = R() * h, r = 30 + R() * 140, a = 0.03 + R() * 0.07;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,245,230,${a})`); gr.addColorStop(1, 'rgba(255,245,230,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  for (let i = 0; i < 260; i++) { // specks / droplets
    const x = R() * w, y = R() * h, r = 1 + R() * 6, a = 0.08 + R() * 0.22;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.5})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  g.lineCap = 'round';
  for (let i = 0; i < 14; i++) { // wipe streaks
    g.strokeStyle = `rgba(255,250,240,${0.02 + R() * 0.04})`; g.lineWidth = 8 + R() * 30;
    const x = R() * w, y = R() * h, l = 120 + R() * 300, a = R() * Math.PI;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 40, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* ------------------------------------------------------------------------------------------------
 * Quality presets (render owner). One table drives every graphics cost; adaptive quality and the benchmark apply
 * overrides on top (Renderer.features). Keys consumed outside the Renderer (Game.applyGraphicsFeatures):
 * lights, probe, vmShadow, unify, pip, particles, fog.
 * ---------------------------------------------------------------------------------------------- */
export const QUALITY_PRESETS = [
  { // Low: genuinely cheap. One-tap PCF, no AO / god rays / probe / viewmodel shadow, 2 point lights, lite materials.
    name: 'Low', ao: null, aoHalf: true, ssr: 0, godRays: 0, bloom: true, bloomLevels: 4, lens: true, shadow: 1024, pcfLite: true,
    probe: 0, vmShadow: 0, lights: 2, unify: 'lite', pip: 256, pipEvery: 2, smaa: true, particles: true, fog: true, occ: 0,
  },
  { // Medium (default on Apple / integrated GPUs).
    name: 'Medium', ao: 'Low', aoHalf: true, ssr: 1, godRays: 32, bloom: true, bloomLevels: 5, lens: true, shadow: 2048, pcfLite: false,
    probe: 4, vmShadow: 512, lights: 4, unify: 'full', pip: 384, pipEvery: 2, smaa: true, particles: true, fog: true, occ: 6,
  },
  {
    name: 'High', ao: 'Medium', aoHalf: true, ssr: 2, godRays: 48, bloom: true, bloomLevels: 7, lens: true, shadow: 4096, pcfLite: false,
    probe: 2, vmShadow: 1024, lights: 6, unify: 'full', pip: 512, pipEvery: 1, smaa: true, particles: true, fog: true, occ: 8,
  },
  {
    name: 'Ultra', ao: 'High', aoHalf: false, ssr: 3, godRays: 48, bloom: true, bloomLevels: 7, lens: true, shadow: 4096, pcfLite: false,
    probe: 2, vmShadow: 1024, lights: 8, unify: 'full', pip: 768, pipEvery: 1, smaa: true, particles: true, fog: true, occ: 12,
  },
];
/** Pixel-ratio cap per quality. With FSR on it caps the *internal* ratio (the expensive part); the output is native. */
const PR_CAP = [0.75, 1, 1.5, 2];
const SUN_RADIUS = 18;
const SUN_DISTANCE = 900;
const RESOLUTION_WINDOW_MS = 700, STALL_MS = 250;

// Ignore a one-off stall, but don't mistake a sustained 2–4 fps for a series
// of tab suspends. Count another stall after <500 ms of healthy frames, capped
// at one resolution window. Measure *between* stalls, excluding their duration.
export function frameSampleMs(sampler, now, ms) {
  if (ms <= STALL_MS) return ms;
  const previousEnd = sampler._stallEnd;
  sampler._stallEnd = now;
  return previousEnd !== undefined && now - ms - previousEnd < 500 ? Math.min(ms, RESOLUTION_WINDOW_MS) : 0;
}

/** Adaptive quality: cumulative step-downs, in order (src/render/Adaptive.js). */
export const ADAPTIVE_STEPS = [
  { label: 'ambient occlusion and screen reflections off', apply: () => ({ ao: null, ssr: 0 }) },
  { label: 'god rays off', apply: () => ({ godRays: 0 }) },
  { label: 'smaller shadow map', apply: (f) => ({ shadow: Math.max(1024, f.shadow / 2), pcfLite: true }) },
  { label: 'viewmodel light probe off', apply: () => ({ probe: 0, vmShadow: 0 }) },
  { label: 'lighter bloom', apply: () => ({ bloomLevels: 3 }) },
  { label: 'lower render resolution', apply: (f, s) => (s.upscalingAuto === false ? {} : { scaleMul: 0.75 }) },
];

// Return the next *effective* reduction. Low already disables the first four features.
// Waiting through their sampling windows would waste nearly a minute and show false toasts.
export function nextAdaptiveLevel(features, settings, { darkSun, noSunShadows } = {}) {
  const start = Math.max(0, settings.adaptiveLevel | 0);
  for (let i = start; i < ADAPTIVE_STEPS.length; i++) {
    const changes = ADAPTIVE_STEPS[i].apply(features, settings);
    for (const key in changes) {
      if (key === 'godRays' && (darkSun || settings.fxGodRays === false)) continue;
      if (noSunShadows && (key === 'shadow' || key === 'pcfLite')) continue;
      if (key === 'bloomLevels' && settings.fxBloom === false) continue;
      if (changes[key] !== features[key]) return i + 1;
    }
  }
  return null;
}

// MipmapBlurPass.levels disposes even the large surviving targets and
// both materials. The first N downsample and N-1 upsample levels have
// the exact same size after a cut. Keep those targets and their programs.
function shrinkBloom(pass, levels) {
  const down = pass.downsamplingMipmaps, up = pass.upsamplingMipmaps;
  if (!Array.isArray(down) || !Array.isArray(up) || levels < 2 || levels >= down.length ||
      up.length !== down.length - 1 || up[0] !== pass.renderTarget || pass.levels !== down.length) return false;
  while (down.length > levels) down.pop().dispose();
  while (up.length > levels - 1) up.pop().dispose();
  return true;
}

// The bloom filter samples normalized coordinates and derives its texel
// size from each actual input. During a live scale change the old pyramid
// can still filter the new frame. Replace just one level after each draw,
// without keeping two pyramids in memory. The depth and AA passes must
// continue to match the main buffer on every frame.
export class LiveBloom extends BloomEffect {
  setSize(width, height) {
    if (this.stagger && this._active !== false && this.mipmapBlurPass?.enabled) {
      this.pendingSize = { width, height, w: width, h: height, level: -1 };
      return;
    }
    this.pendingSize = null;
    super.setSize(width, height);
  }

  afterFrame() {
    const next = this.pendingSize;
    if (!next) return;
    const { width, height } = next;
    const blur = this.mipmapBlurPass, i = next.level++;
    if (i < 0) {
      this.luminancePass.setSize(width, height);
      return;
    }
    if (i < blur.levels) {
      next.w = Math.round(next.w / 2);
      next.h = Math.round(next.h / 2);
      blur.downsamplingMipmaps[i].setSize(next.w, next.h);
      blur.upsamplingMipmaps[i]?.setSize(next.w, next.h);
      if (next.level < blur.levels) return;
    }
    // Synchronize the effect's own resolution and any inactive targets.
    this.setSize(width, height);
  }
}

/** Upscaling modes → internal scale of the output (FSR 1 presets; 'dynamic' = dynamic resolution, 0.5–1). */
export const UPSCALING = { off: 1, quality: 0.77, balanced: 0.67, performance: 0.5, dynamic: 1 };

{
  const k = 'shadowmap_pars_fragment', src = THREE.ShaderChunk[k];
  THREE.ShaderChunk[k] = stableSunFilter(src);
  if (THREE.ShaderChunk[k] === src) console.info('[render] Sun filter skipped (three shadow chunk changed)');
}

// FastRender's skipDarkLights (js/three-programs.js) checks the uniform RGB before doing any light math.
// Three multiplies color by intensity, so dark pool slots can turn on without changing programs.
// In r186 attenuation is zero at and beyond a positive cutoff. A distance of zero means unlimited.
{
  const k = 'lights_fragment_begin', src = THREE.ShaderChunk[k];
  const point = /(getPointLightInfo\( pointLight, geometryPosition, directLight \);\s+#if[^#]+#endif\s+)(RE_Direct\( directLight,[^;\n]+;)/;
  if (point.test(src)) THREE.ShaderChunk[k] = src.replace(point, `if ( pointLight.color != vec3( 0.0 ) ) {
      vec3 toLight = pointLight.position - geometryPosition;
      if ( pointLight.distance <= 0.0 || dot( toLight, toLight ) <= pointLight.distance * pointLight.distance ) {
        $1#ifdef STANDARD
        if ( directLight.visible )
        #endif
        $2
      }
    }`);
  else console.info('[render] Point-light patch skipped (three lighting chunk changed)');
}

// Three r188 gives hemisphere lights a GGX reflection, about 35 ALU per light on every standard
// fragment. The viewmodel crossfades two of them and the lightning fill idles at zero, so skip a
// dark one as above. The branch is uniform across the draw.
{
  const k = 'lights_pars_begin', src = THREE.ShaderChunk[k];
  const from = 'radiance += getHemisphereLightRadiance( hemisphereLights[ i ], radianceVec, roughness );';
  if (src.includes(from)) THREE.ShaderChunk[k] = src.replace(from,
    `if ( hemisphereLights[ i ].skyColor + hemisphereLights[ i ].groundColor != vec3( 0.0 ) ) ${from}`);
  else console.info('[render] Hemisphere reflection patch skipped (three lighting chunk changed)');
}

// Guard against non-finite values. A single NaN or Inf pixel in the HDR buffer turns into a black
// (or white) block once the bloom mip chain spreads it, so lit materials write only finite, bounded radiance.
{
  const k = 'opaque_fragment', src = THREE.ShaderChunk[k];
  const from = 'gl_FragColor = vec4( outgoingLight, diffuseColor.a );';
  if (src.includes(from)) THREE.ShaderChunk[k] = src.replace(from, `if ( any( isnan( outgoingLight ) ) || any( isinf( outgoingLight ) ) ) outgoingLight = vec3( 0.0 );
${from.replace('outgoingLight,', 'min( outgoingLight, vec3( 6e4 ) ),')}`);
  else console.info('[render] Finite-colour guard skipped (three opaque chunk changed)');
}

/**
 * Fill the viewmodel's depth buffer from the composer's world-depth copy before drawing the
 * first-person meshes. Both the internal pass and FSR's output-res path draw this same scene.
 */
class ViewModelPass extends RenderPass {
  constructor(scene, camera) {
    super(scene, camera);
    this.clearPass.setClearFlags(false, true, false);
    this.ignoreBackground = true;
    this.skipShadowMapUpdate = true;
    this.needsDepthTexture = true;
    this.needsDepthBlit = false; // Keep the world copy. No later pass needs the model's depth.

    // Pass supplies the shared fullscreen triangle. Normalized UVs also cover a larger FSR target.
    this.fullscreenMaterial = new THREE.ShaderMaterial({
      colorWrite: false, depthFunc: THREE.AlwaysDepth, depthWrite: true,
      uniforms: { worldDepth: { value: null }, depthMap: { value: new THREE.Vector3() } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vUv;
        uniform highp sampler2D worldDepth;
        uniform vec3 depthMap;
        void main() {
          float d = texture2D(worldDepth, vUv).r;
          gl_FragDepth = clamp(d * depthMap.x + depthMap.y, depthMap.z, 1.0);
          gl_FragColor = vec4(0.0);
        }`,
    });
    this.screen.renderOrder = -1000;
    this.screen.visible = false;
  }

  getDepthTexture() { return this.fullscreenMaterial.uniforms.worldDepth.value; }
  setDepthTexture(texture) { this.fullscreenMaterial.uniforms.worldDepth.value = texture; }

  prepareDepth(world) {
    // For forward distance z, perspective depth = A * (1 - near / z), A = far / (far - near).
    // Only the depth range changes here. The two independent FOVs and framing stay intact.
    const view = this.camera;
    const aw = world.far / (world.far - world.near), av = view.far / (view.far - view.near);
    const scale = (av * view.near) / (aw * world.near);
    // Reserve a short foreground band for the gloves and centered optics. Otherwise close
    // cover can split a sleeve from its hand or leave a floating reticle.
    const foreground = 0.56;
    this.fullscreenMaterial.uniforms.depthMap.value.set(scale, av - aw * scale, av * (1 - view.near / foreground));
    this.screen.visible = !!this.getDepthTexture();
    // The first opaque triangle writes every depth pixel with AlwaysDepth.
    this.clearPass.enabled = !this.screen.visible;
  }
}

function skipCopy() {}

// Check the depth-copy uniforms and mask parity in ao_matrices.test.mjs before upgrading N8AO.
// N8AO 2.1 keeps its visibility map private and restores it only on
// success. Keep its masks and depth copies, but restore state even if a
// draw throws. Reuse scratch space and release object references each pass.
export class WorldAOPass extends N8AOPostPass {
  reuseWorld = false;
  _nodes = [];
  _visible = [];
  _count = 0;
  _clearColor = new THREE.Color();

  configureHalfResTargets() {
    super.configureHalfResTargets();
    // N8AO 2.1 writes sampled depth and normals to two color textures.
    // Its depthBuffer flags on the textures leave the target's depth buffer enabled.
    const target = this.depthDownsampleTarget, m = this.depthDownsampleQuad?.material;
    if (target && !target.depthTexture && m?.depthTest === false && m.depthWrite === false) target.depthBuffer = false;
    // N8AO 2.1 composites straight from its write target unless `accumulate`
    // is on, so the accumulation target is never bound and never allocated.
  }

  _mask = o => {
    const i = this._count++;
    this._nodes[i] = o;
    this._visible[i] = o.visible;
    const m = o.material;
    if (m) o.visible = o.visible && ((m.transparent && !m.depthWrite && !o.userData.treatAsOpaque) || !!o.userData.cannotReceiveAO);
  };

  releaseTargets() {
    // The direct pass temporarily borrows the composer's output. Never
    // dispose it or the shared world depth. Three recreates private
    // attachments on the first bind after reactivation.
    if (!this._usedTargets || this.reuseWorld) return;
    for (const target of [this.readTargetInternal, this.writeTargetInternal, this.accumulationRenderTarget,
      this.depthDownsampleTarget, this.transparencyRenderTargetDWFalse, this.transparencyRenderTargetDWTrue,
      this.outputTargetInternal, this.depthMipAtlas?.target]) target?.dispose();
    this._usedTargets = false;
    this.firstFrame();
  }

  render(renderer, input, output) {
    this._usedTargets = true;
    const xr = renderer.xr.enabled, auto = renderer.autoClear;
    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    // N8AO 2.1 normally composites to a private image then samples it
    // unchanged into output. Matching HDR targets can skip that extra filtering step.
    // Keep the final copy's depth state and never sample the bound target.
    const stage = this.outputTargetInternal, copy = this.copyQuad, draw = copy.render;
    const mat = this.effectCompositerQuad.material, depthTest = mat.depthTest;
    const direct = this.reuseWorld && !this.renderToScreen && this.configuration.depthBufferType === DepthType.Default &&
      !renderer.capabilities.reversedDepthBuffer && !renderer.capabilities.reverseDepthBuffer && !renderer.capabilities.logarithmicDepthBuffer &&
      output && !output.samples && !output.scissorTest && output.width === stage.width && output.height === stage.height &&
      output.viewport.equals(stage.viewport) &&
      input.texture.type === THREE.HalfFloatType && output.texture.type === input.texture.type &&
      output.texture.format === input.texture.format && output.texture.colorSpace === input.texture.colorSpace &&
      output.texture !== input.texture && output.depthTexture !== this.depthTexture;
    const sampled = copy.material.uniforms.tDiffuse;
    const saved = sampled.value;
    if (direct) {
      this.outputTargetInternal = output;
      mat.depthTest = copy.material.depthTest;
      copy.render = skipCopy;
    }
    try { return super.render(renderer, input, output); }
    catch (error) {
      renderer.xr.enabled = xr;
      renderer.autoClear = auto;
      renderer.setRenderTarget(target, face, mip);
      throw error;
    } finally {
      if (direct) {
        this.outputTargetInternal = stage;
        mat.depthTest = depthTest;
        copy.render = draw;
        sampled.value = saved;
      }
    }
  }

  renderTransparency(renderer) {
    const scene = this.scene, background = scene.background, update = scene.matrixWorldAutoUpdate;
    const depth = renderer.autoClearDepth, alpha = renderer.getClearAlpha();
    renderer.getClearColor(this._clearColor);
    try {
      // The adjacent world pass already updated every transform.
      if (this.reuseWorld) scene.matrixWorldAutoUpdate = false;
      scene.background = null;
      renderer.autoClearDepth = false;
      renderer.setClearColor(0, 0);
      const u = this.depthCopyPass.material.uniforms;
      u.depthTexture.value = this.depthTexture;
      u.reverseDepthBuffer.value = this.configuration.depthBufferType === DepthType.Reverse;
      renderer.setRenderTarget(this.transparencyRenderTargetDWFalse);
      scene.traverse(this._mask);
      this._drawMasked(renderer);
      const target = this.transparencyRenderTargetDWTrue;
      let empty = true;
      for (let i = 0; i < this._count; i++) {
        const o = this._nodes[i], m = o.material;
        if (!m) continue;
        o.visible = this._visible[i] && m.transparent && m.depthWrite && !o.userData.treatAsOpaque;
        // Three only skips explicit false. Material arrays can yield undefined.
        if (o.visible !== false) empty = false;
      }
      // N8AO 2.1 compares scene depth for exact equality with this mask.
      // An empty mask copies min(depth + 1e-5, 1) into D24 with zero alpha.
      // Clearing to far depth and zero alpha gives the same match only at 1.
      const clearOnly = empty && this.reuseWorld && this.configuration.depthBufferType === DepthType.Default &&
        renderer.capabilities.precision === 'highp' && this.depthTexture?.type === THREE.FloatType &&
        target.depthTexture?.type === THREE.UnsignedIntType;
      // Both mask samplers use normalized UVs. A uniform clear needs only
      // one texel. Once a writer appears, retain full size through visibility
      // changes to avoid reallocating attachments while turning the camera.
      if (!empty) this._hasDepthWriters = true;
      if (clearOnly && !this._hasDepthWriters) target.setSize(1, 1);
      else target.setSize(this.width, this.height);
      renderer.setRenderTarget(target);
      if (clearOnly) renderer.clear(true, true, true);
      else this._drawMasked(renderer);
    } finally {
      for (let i = 0; i < this._count; i++) {
        this._nodes[i].visible = this._visible[i];
        this._nodes[i] = null;
      }
      this._count = 0;
      scene.matrixWorldAutoUpdate = update;
      try { renderer.setClearColor(this._clearColor, alpha); }
      finally {
        scene.background = background;
        renderer.autoClearDepth = depth;
      }
    }
  }

  _drawMasked(renderer) {
    renderer.clear(true, true, true);
    this.depthCopyPass.render(renderer);
    renderer.render(this.scene, this.camera);
  }
}

/**
 * Owns the WebGL renderer + post stack.
 * Pipeline (all at the internal resolution): world RenderPass -> N8AO -> [HDR] god rays + bloom + lens (need world
 *   depth) -> viewmodel RenderPass (world depth, own FOV) -> camera response + vignette + CA + optional grain -> SMAA
 *   -> CAS (upscaling Off only) -> FSR 1 (EASU to the output size + RCAS; render/Fsr.js) -> canvas.
 * With upscaling Off and no dynamic-res drop, internal == output and the FSR pass is skipped entirely.
 * Grain is available when the FSR pass is skipped.
 * Effects are motivated & subtle; each can be toggled via settings: fxBloom, fxGodRays, fxLens, fxCA, fxGrain.
 */
export class Renderer {
  constructor(canvas, settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance',
    });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping; // tonemapping happens in post
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r18x; PCF + shadow.radius gives soft edges
    r.info.autoReset = false;
    // Install inside drawBatchRuns so each camera filters only its final tile ranges.
    // URL overrides are for comparisons. Never overwrite the saved preference at boot.
    const query = new URLSearchParams(globalThis.location?.search);
    const mode = query.get('fastrender');
    const depot = (query.get('map') || 'depot') === 'depot';
    this.fastRender = installTriangleFilter(r, {
      pixelCenters: true,
      // Only opt in patched shaders whose vertices keep their authored positions.
      rigid: (object, material) => {
        if (material.transparent || material.userData.windMargin || material.userData.wireAA) return false;
        if (object.userData.rigidDetail) return true;
        if (!depot) return false;
        if (object.userData.drawRuns) return true;
        for (let p = object.parent; p; p = p.parent) if (p === this.viewScene) return true;
        return false;
      },
    });
    Object.assign(this.fastRender, {
      enabled: mode === '0' ? false : mode === 'batch' || mode === '1' || settings.fastRender !== false,
      triangles: mode === '1' || (mode !== 'batch' && settings.fastRenderTriangles === true),
      batch: true, batchPacks: 0, batchReuses: 0, runsMerged: 0,
      cullClusters: true, culledTriangles: 0,
    });
    // Every pass (world, AO, probes, scope, shadows) draws only the visible
    // tile runs of merged static batches.
    r.renderBufferDirect = drawBatchRuns(r.renderBufferDirect, this.fastRender);
    this.lastFrameCalls = 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(80, 1, 0.05, 1500);
    this.scene.add(this.camera);

    // Independent first-person FOV and near plane, including during zoom transitions.
    this.viewScene = new THREE.Scene();
    this.viewCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.viewScene.add(this.viewCamera);

    this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.worldPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.worldPass);

    this.aoPass = new WorldAOPass(this.scene, this.camera, 1, 1);
    Object.assign(this.aoPass.configuration, {
      aoRadius: .58, distanceFalloff: 1.85, intensity: 2.1, halfRes: true, depthAwareUpsampling: true,
      gammaCorrection: false, color: new THREE.Color(0x0d0a08),
      // N8AO 2.1 reads far samples from a depth-mip atlas: less bandwidth, more ALU per
      // sample. Under SwiftShader it cost about 16% of an Ultra frame. Opt-in until the
      // benchmark's A/B step shows a win on real GPUs.
      depthMips: false,
    });
    this.aoPass.setQualityMode('Medium');
    this.composer.addPass(this.aoPass);

    // Screen-space reflections on opted-in surfaces (Ssr.js), in linear HDR
    // ahead of bloom. Off until a map opts a material in. While the world
    // pass draws, blended draws leave the target's alpha (the reflection mask).
    this.ssrPass = new SsrPass(this.camera, this.scene);
    this.ssrPass.enabled = false;
    this.composer.addPass(this.ssrPass);
    ssrAlphaLock(r, (t) => t === this.composer.inputBuffer);

    this.viewPass = new ViewModelPass(this.viewScene, this.viewCamera);

    // ---- HDR stage
    this.bloom = new LiveBloom({
      // Tight bloom (level art A/B, job *_level_veil): the wide 0.82 radius laid a milky veil over distant silhouettes.
      intensity: 0.33, luminanceThreshold: 1.25, luminanceSmoothing: 0.35, mipmapBlur: true, radius: 0.62, levels: 7,
    });
    // Sun proxy for god rays (never added to the visible scene; positioned at "infinity" each frame).
    this.sunSource = new THREE.Mesh(
      new THREE.SphereGeometry(SUN_RADIUS, 16, 8),
      new THREE.MeshBasicMaterial({ color: 0xffc890, transparent: true, depthWrite: false, fog: false }),
    );
    this.sunDir = null;
    this.godRays = new GodRaysEffect(this.camera, this.sunSource, {
      resolutionScale: 0.5, kernelSize: KernelSize.SMALL, density: 0.94, decay: 0.93, weight: 0.18, exposure: 0.45,
      samples: 48, clampMax: 1.0, blur: true,
    });
    this.godRays.blendMode.opacity.value = 0;
    this.lens = new LensEffect(this.bloom, lensDirtTexture());
    this.hdrPass = new EffectPass(this.camera, this.godRays, this.bloom, this.lens);

    // ---- display stage
    this.grade = new GradeEffect(this.lens.field);
    this.hdrExposure = 1; // updated by the incident meter during the scene draw
    this.clearDay = false;
    this.chroma = new ChromaticAberrationEffect({ offset: new THREE.Vector2(0, 0), radialModulation: true, modulationOffset: 0.45 });
    this.vignette = new VignetteEffect({ offset: 0.38, darkness: 0.32 });
    this.noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false });
    this.noise._blendOn = this.noise.blendMode.blendFunction;
    this.gradePass = new EffectPass(this.camera, this.grade, this.vignette, this.chroma, this.noise);
    this.smaa = new SMAAEffect({ preset: SMAAPreset.HIGH });
    this.aaPass = new EffectPass(this.camera, this.smaa);
    this.sharpen = new SharpenEffect(0.55);
    this.sharpenPass = new EffectPass(this.camera, this.sharpen);
    this.fsrPass = new FsrPass();

    // Keep HDR effects on the world alone, before overlaying the first-person scene.
    this.composer.addPass(this.hdrPass);
    this.composer.addPass(this.viewPass);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(this.aaPass);
    this.composer.addPass(this.sharpenPass);
    this.composer.addPass(this.fsrPass);
    this.composer.autoRenderToScreen = false; // routed by _route(): the last *enabled* pass draws to the canvas

    // Postprocessing calls effect.update() even for skipped blends. Keep subpasses idle when settings
    // disable an effect or the sun's viewport fade reaches zero.
    for (const e of [this.godRays, this.bloom, this.lens]) {
      const u = e.update.bind(e);
      e._blendOn = e.blendMode.blendFunction;
      e.update = (...a) => { if (e._active !== false && e.blendMode.opacity.value > 0) u(...a); };
    }

    // GPU timing per pass (EXT_disjoint_timer_query_webgl2; off unless gpuTimer.enabled).
    this.gpuTimer = new GpuTimer(r.getContext());
    this._installGpuTimer();

    this.damagePulse = 0;
    this.ads = 0;
    this._v = new THREE.Vector3();
    this.bench = {};          // benchmark overrides (render/Benchmark.js)
    this.dynScale = 1;
    this.autoQuality();
    this.applySettings();
    addEventListener('resize', () => this.resize());
  }

  _installGpuTimer() {
    const t = this.gpuTimer, r = this.renderer;
    if (!t.available) return;
    const names = new Map([[this.worldPass, 'world'], [this.aoPass, 'ao_n8ao'], [this.ssrPass, 'ssr'], [this.hdrPass, 'hdr_godrays_bloom_lens'], [this.viewPass, 'viewmodel'],
      [this.gradePass, 'grade_tonemap'], [this.aaPass, 'smaa'], [this.sharpenPass, 'cas'], [this.fsrPass, 'fsr_easu_rcas']]);
    for (const [p, label] of names) {
      const orig = p.render.bind(p);
      p.render = (...a) => { t.push(label); try { return orig(...a); } finally { t.pop(); } };
    }
    const sm = r.shadowMap, origSm = sm.render.bind(sm);
    sm.render = (...a) => {
      const will = sm.enabled && (sm.autoUpdate || sm.needsUpdate);
      if (!will || !t.on) return origSm(...a);
      t.push('shadow_map'); try { return origSm(...a); } finally { t.pop(); }
    };
    // Renders outside the composer (scope PiP and light-probe faces).
    const origRender = r.render.bind(r);
    r.render = (scene, camera) => {
      if (!t.on || t.stack.length) return origRender(scene, camera);
      const rt = r.getRenderTarget();
      const label = scene === this.viewScene ? 'vm_sun_shadow' : scene === this.scene ? (rt?.texture?.userData?.lightProbe ? 'vm_light_probe' : camera === this.camera ? 'world_extra' : 'pip_scope') : 'other';
      t.push(label); try { return origRender(scene, camera); } finally { t.pop(); }
    };
  }

  /**
   * GPU tier from the unmasked renderer string. Until the player picks a quality / upscaling mode themselves
   * (settings.qualityAuto / upscalingAuto): software + phones → Low + FSR Performance; integrated (Apple M-series,
   * Intel Iris/UHD, Radeon APUs) → Medium + FSR Balanced; discrete → High + FSR Quality. Result in this.gpuInfo.
   */
  autoQuality() {
    const s = this.settings, gl = this.renderer.getContext();
    let name = '';
    try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch { /* ignore */ }
    const touch = navigator.maxTouchPoints > 1;
    const software = /swiftshader|llvmpipe|softpipe|microsoft basic render/i.test(name);
    // Chrome/ANGLE: "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, …)"; Safari masks it as "Apple GPU" (Mac and iOS).
    const apple = /apple m\d|apple gpu/i.test(name) && !(touch && /iphone|ipad|mobile/i.test(navigator.userAgent)) && !(touch && /apple gpu/i.test(name) && !/mac/i.test(navigator.platform || ''));
    const mobile = !apple && (/mali|adreno|powervr|apple gpu/i.test(name) || (touch && /android|iphone|ipad/i.test(navigator.userAgent)));
    const integrated = apple || /intel|uhd graphics|iris|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics/i.test(name);
    const tier = software || mobile ? 0 : integrated ? 1 : 2;
    this.gpuInfo = { name, tier, software, mobile, integrated, apple };
    if (window.__qaFixedDt || navigator.webdriver) return;
    if (s.qualityAuto !== false || !Number.isInteger(s.quality) || !PRESET_UPSCALING[s.quality]) s.quality = tier;
    if (s.upscalingAuto !== false) s.upscaling = PRESET_UPSCALING[s.quality];
  }

  // Keep the glow close to lamp glass. The street already draws its own
  // halos. Blooming a second copy of each halo obscures nearby signs.
  nightBloom() {
    this.bloom.luminanceMaterial.threshold = 1.6;
    this.bloom.intensity = 0.3;
    this.bloom.mipmapBlurPass.radius = 0.45;
  }

  /** Called by the level once the sun is known. dir = unit vector toward the sun. */
  setSun(dir, color) {
    this.sunDir = dir.clone().normalize();
    this.darkSun = !!color && color.r === 0 && color.g === 0 && color.b === 0;
    if (color) { this.sunSource.material.color.copy(color); this.lens.uniforms.get('sunColor').value.copy(color); }
    // The level adds its light after the initial settings pass. Apply the saved
    // adaptive tier before primeShadows allocates both the live and cached maps.
    this._applySunShadows(this.features);
  }

  _applySunShadows(f) {
    const size = Math.min(f.shadow, this.renderer.capabilities.maxTextureSize);
    this.scene.traverse((o) => {
      if (!o.isDirectionalLight || !o.castShadow) return;
      o.userData.baseShadowRadius ??= o.shadow.radius;
      o.shadow.radius = f.pcfLite ? 0 : o.userData.baseShadowRadius;
      // Three resizes the existing map on the next shadow render. Disposing it here
      // would leave a depth sampler without a matching texture in intervening passes.
      if (size > 0 && (o.shadow.mapSize.x !== size || o.shadow.mapSize.y !== size)) {
        o.shadow.mapSize.setScalar(size);
      }
    });
  }

  /** Preset for the current quality, plus adaptive step-downs, plus benchmark overrides. */
  computeFeatures() {
    const s = this.settings, q = THREE.MathUtils.clamp(s.quality | 0, 0, 3);
    const f = { ...QUALITY_PRESETS[q], scaleMul: 1 };
    // Apple GPUs (ANGLE-Metal) on auto quality: skip the viewmodel probe's GPU→CPU readback and the extra viewmodel
    // shadow pass — both stall a tile-based GPU far more than they cost on desktop (gun falls back to hemi + rim + local lights).
    if (this.gpuInfo?.apple && s.qualityAuto !== false) { f.probe = 0; f.vmShadow = 0; }
    // Even a completed WebGL fence can leave getBufferSubData blocking for
    // hundreds of ms under software rendering. Retain the local lights and
    // shadow settings on manual presets without scheduling those readbacks.
    if (this.gpuInfo?.software) f.probe = 0;
    const lvl = s.qualityAuto !== false && s.adaptiveQuality !== false ? Math.min(ADAPTIVE_STEPS.length, s.adaptiveLevel | 0) : 0;
    for (let i = 0; i < lvl; i++) Object.assign(f, ADAPTIVE_STEPS[i].apply(f, s));
    return Object.assign(f, this.bench);
  }

  _setEffectActive(e, on) {
    if ((e._active !== false) === on) return;
    e._active = on;
    e.blendMode.blendFunction = on ? e._blendOn : BlendFunction.SKIP; // dispatches "change" → pass recompiles once
  }

  applySettings({ adaptive = false } = {}) {
    // Manual changes can select new light counts and fog programs.
    if (!adaptive) this._batchesReady = false;
    const s = this.settings;
    const on = (k) => s[k] !== false;
    const previous = this.features;
    const f = this.features = this.computeFeatures();
    // A manual upscaler can keep the same resolution on Low, so resize
    // alone may retain every AO buffer. Leave temporary feature cuts warm.
    if (s.quality === 0 && !f.ao && !this.benchRunning) this.aoPass.releaseTargets();
    if (f.ao && previous?.ao !== f.ao) this.aoPass.setQualityMode(f.ao);
    if (f.ao && this.aoPass.configuration.halfRes !== !!f.aoHalf) this.aoPass.configuration.halfRes = !!f.aoHalf;
    if (this.aoPass.configuration.depthMips !== (f.aoDepthMips === true)) this.aoPass.configuration.depthMips = f.aoDepthMips === true;
    // Reflection occlusion march steps (OccField.js): a uniform, no program change.
    occUniforms.uOccSteps.value = f.unify === 'full' ? (f.occ ?? 6) : 0;
    if (this.ssrPass) {
      if (f.ssr > 0) this.ssrPass.setLevel(f.ssr);
      this.ssrPass.enabled = f.ssr > 0 && ssrWanted();
    }
    const bloomOn = !!f.bloom && on('fxBloom');
    this._setEffectActive(this.bloom, bloomOn);
    const blur = this.bloom.mipmapBlurPass;
    if (bloomOn && blur.levels !== f.bloomLevels && !(adaptive && shrinkBloom(blur, f.bloomLevels))) {
      blur.levels = f.bloomLevels;
    }
    const raysOn = f.godRays > 0 && on('fxGodRays');
    if (adaptive && !raysOn) {
      // The same zero-weight path as an off-screen sun. Skip the ray
      // passes and leave the combined HDR program linked during play.
      this.godRays._active = false;
      this.godRays.blendMode.opacity.value = 0;
    } else this._setEffectActive(this.godRays, raysOn);
    if (f.godRays > 0 && this.godRays.samples !== f.godRays) this.godRays.samples = f.godRays;
    this.lensOn = on('fxLens') && f.lens !== false;
    const profile = Object.hasOwn(cameraProfiles, s.cameraProfile)
      ? cameraProfiles[s.cameraProfile] : cameraProfiles.mirrorless;
    this.grade.look = profile;
    this.lens.usePhone = profile === cameraProfiles.phone;
    this.lens.meterCamera = this.lensOn && profile === cameraProfiles.action && !s.reduceMotion ? this.camera : null;
    if (!this.lens.meterCamera) this.lens.action?.reset();
    if (this.lens.field) this.lens.field.value = null;
    this._setEffectActive(this.lens, this.lensOn || bloomOn || this.lens.usePhone);
    this.caOn = on('fxCA');
    this.aaPass.enabled = f.smaa !== false;
    uploadRing.enabled = f.uploadRing === true; // opt-in until verified on Metal (benchmark A/B step turns it on)
    const r = this.renderer;
    r.shadowMap.enabled = f.shadow > 0;
    if (previous?.shadow !== f.shadow || previous?.pcfLite !== f.pcfLite) this._applySunShadows(f);
    // Upscaling + sharpening.
    const mode = UPSCALING[s.upscaling] !== undefined ? s.upscaling : 'off';
    this.upscaling = mode;
    const sharp = THREE.MathUtils.clamp(s.sharpness ?? 0.8, 0, 1) * profile.sharpness;
    this.fsrPass.sharpness = sharp;
    this.sharpen.uniforms.get('sharpness').value = sharp * 0.7;
    this._casBase = sharp * 0.7;
    if (s.dynamicRes === false && mode !== 'dynamic') this.dynScale = 1;
    if (mode === 'dynamic' && this._lastMode !== 'dynamic' && !(window.__qaFixedDt || navigator.webdriver)) this.dynScale = 0.77;
    this._lastMode = mode;
    this.resize(adaptive);
    this.onFeatures?.(f);
  }

  /** Effective internal scale bounds for the current mode (used by resize and dynamic resolution). */
  _scaleTarget(outPR) {
    const s = this.settings, q = THREE.MathUtils.clamp(s.quality | 0, 0, 3), mode = this.upscaling;
    const f = this.features;
    let t = mode === 'off' ? 1 : Math.min(UPSCALING[mode], PR_CAP[q] / outPR);
    t *= f.scaleMul ?? 1;
    if (f.renderScale) t *= f.renderScale; // benchmark "render scale 0.5"
    return Math.min(1, t);
  }

  resize(liveScale = false) {
    const r = this.renderer, size = r.getSize(this._viewportSize ??= new THREE.Vector2());
    // A collapsed viewport can report 0×0 during a preset change. Keep the
    // previous aspect so an invalid projection cannot poison camera smoothing.
    const sized = innerWidth > 0 && innerHeight > 0;
    const w = sized ? innerWidth : Math.max(1, size.x);
    const h = sized ? innerHeight : Math.max(1, size.y);
    const s = this.settings;
    const q = THREE.MathUtils.clamp(s.quality | 0, 0, 3), fsrOn = this.upscaling !== 'off';
    const dpr = devicePixelRatio || 1;
    // Both FSR passes shade every output pixel even when the world has reached
    // its dynamic floor. Bound that cost on software Auto Low. Manual quality
    // restores the normal output density, independent of the upscaler choice.
    const autoSoftware = this.gpuInfo?.software && q === 0 && s.qualityAuto !== false;
    const ratio = fsrOn ? Math.min(dpr, autoSoftware ? 1 : 2) : Math.min(dpr, PR_CAP[q]) * (s.renderScale ?? 1);
    // The output also backs textures. On high-DPI ultrawides a legal
    // canvas size can exceed the GPU's maximum texture dimension.
    const cap = (r.capabilities?.maxTextureSize || Infinity) / Math.max(w, h);
    const outPR = Math.max(Math.min(ratio, cap), 1 / w, 1 / h);
    // setPixelRatio calls setSize itself. Use a single canvas write for a real
    // viewport or DPR change and leave it untouched on internal scale steps.
    const resize = size.x !== w || size.y !== h || r.getPixelRatio() !== outPR;
    if (resize) r.setDrawingBufferSize(w, h, outPR);
    const out = r.getDrawingBufferSize(size);
    if (resize) {
      // The canvas floors w * outPR, but three r188 rounds the screen viewport (r186 floored it).
      // At a fractional size the final pass would cover one pixel more than the buffers behind it.
      r.setViewport(0, 0, out.x / outPR, out.y / outPR);
      r.setScissor(0, 0, out.x / outPR, out.y / outPR);
    }
    const target = this._scaleTarget(outPR);
    // Floors for dynamic resolution: 50% of the output with FSR (33% on Retina-class outputs), 55% without.
    this._effFloor = fsrOn ? (outPR >= 1.5 ? 0.33 : 0.5) : 0.55;
    this._dynFloor = Math.min(1, this._effFloor / target);
    const eff = THREE.MathUtils.clamp(target * this.dynScale, Math.min(target, this._effFloor), 1);
    const iw = Math.max(1, Math.round(out.x * eff)), ih = Math.max(1, Math.round(out.y * eff));
    // N8AO floors half-resolution dimensions. Skip its draws if either
    // target edge would be zero, and restore the pass on the next valid resize.
    this.aoPass.enabled = !!this.features.ao && (!this.features.aoHalf || (iw > 1 && ih > 1));
    const internalChanged = this.internalSize?.w !== iw || this.internalSize?.h !== ih;
    if (internalChanged) {
      const c = this.composer;
      c.inputBuffer.setSize(iw, ih);
      c.outputBuffer.setSize(iw, ih);
      c.depthRenderTarget?.setSize(iw, ih);
      const bloom = liveScale && this.bloom;
      if (bloom) bloom.stagger = true;
      try {
        for (const p of c.passes) p.setSize(iw, ih);
      } finally {
        if (bloom) bloom.stagger = false;
      }
    }
    const upscale = iw !== out.x || ih !== out.y;
    const fsr = this.fsrPass;
    const outputChanged = this.outputSize?.w !== out.x || this.outputSize?.h !== out.y;
    if (outputChanged) fsr.setOutputSize(out.x, out.y);
    fsr.upscale = upscale;
    fsr.rcas = fsrOn && (s.sharpness ?? 0.8) > 0 && s.sharpen !== false;
    fsr.enabled = fsrOn || upscale;
    // EASU and RCAS work on the clean image. Grain at internal resolution would be enlarged or sharpened.
    // Switching blend functions recompiles the grade pass. Keep its program
    // fixed across live scale changes. Only a settings change can remove grain.
    this._setEffectActive(this.noise, s.fxGrain !== false && !fsrOn);
    this.noise.blendMode.opacity.value = upscale ? 0 : 0.02;
    // CAS only with upscaling Off (RCAS replaces it); sharper while dynamic resolution has dropped.
    this.sharpenPass.enabled = !fsrOn && (s.sharpness ?? 0.8) > 0 && s.sharpen !== false;
    const amount = Math.min(1, (this._casBase ?? 0.55) * (1 + (1 - eff) * 1.6));
    this.sharpen.uniforms.get('sharpness').value = amount;
    // Leave reconstructed frames alone. Ease out below 900 lines and as
    // the slider approaches off to match the pass bypass at zero.
    this.sharpen.uniforms.get('opticalSpread').value =
      this.sharpenPass.enabled && !fsr.enabled && this.grade.look === cameraProfiles.action
        ? .11 * (.65 + .35 * THREE.MathUtils.smoothstep(ih, 360, 900)) * THREE.MathUtils.smoothstep(amount, 0, .15)
        : 0;
    // Viewmodel at output resolution (composited in the RCAS pass) or through the internal chain (default).
    const vmOut = fsr.enabled && upscale && s.fsrViewmodel === 'output';
    this.viewPass.enabled = !vmOut;
    if (vmOut) fsr.viewmodel ??= { scene: this.viewScene, camera: this.viewCamera, grade: this.grade, vignette: this.vignette };
    else fsr.viewmodel = null;
    this._route();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.lens.uniforms.get('aspect').value = w / h;
    this.internalSize = { w: iw, h: ih, scale: +eff.toFixed(3) };
    wireUniforms.uWireH.value = ih;
    this.outputSize = { w: out.x, h: out.y, pixelRatio: outPR };
    const limited = !!autoSoftware && fsrOn && dpr > 1 && cap > 1;
    const limitChanged = this.softwareDprLimited !== limited;
    this.softwareDprLimited = limited;
    if (internalChanged || outputChanged || limitChanged) this.onResolutionChange?.();
  }

  /** The last enabled pass renders to the canvas; every other pass to the internal ping-pong buffers. */
  _route() {
    const { passes, inputBuffer, depthRenderTarget } = this.composer;
    let last = null;
    for (const p of passes) if (p.enabled) last = p;
    for (const p of passes) { const want = p === last; if (p.renderToScreen !== want) p.renderToScreen = want; }

    // With AO off, HDR draws into the other buffer. The view then writes there
    // or into its own FSR target, so both passes can sample world depth directly.
    // AO or a skipped HDR swap can put a depth reader back on the world target.
    // Reflections read depth before HDR and swap the buffers: keep the blit then.
    const direct = !this.aoPass.enabled && !this.ssrPass?.enabled && this.hdrPass.enabled && this.hdrPass.needsSwap
      && !inputBuffer.samples && !!inputBuffer.depthTexture;
    const depth = direct ? inputBuffer.depthTexture : depthRenderTarget.depthTexture;
    this.worldPass.needsDepthBlit = !direct;
    if (this.ssrPass && this.ssrPass.getDepthTexture() !== depth) this.ssrPass.setDepthTexture(depth);
    if (this.hdrPass.getDepthTexture() !== depth) this.hdrPass.setDepthTexture(depth);
    if (this.viewPass.getDepthTexture() !== depth) this.viewPass.setDepthTexture(depth);
  }

  /** Render the shadow maps once (via an empty 1x1 view) so no pass ever samples a not-yet-created map. */
  primeShadows() {
    const r = this.renderer, rt = new THREE.WebGLRenderTarget(1, 1);
    const cam = new THREE.PerspectiveCamera(1, 1, 0.1, 0.2);
    cam.position.set(0, 1e4, 0); cam.lookAt(0, 2e4, 0); cam.updateMatrixWorld();
    const prev = r.getRenderTarget();
    r.setRenderTarget(rt);
    r.shadowMap.needsUpdate = true;
    r.render(this.scene, cam);
    r.setRenderTarget(prev);
    rt.dispose();
  }

  // Waiting for a fullscreen program after submitting the whole world can
  // flush the graphics queue. Compile the enabled stages with the matching
  // output color space while the loader is still linking world programs.
  compileDisplay() {
    const s = this.settings;
    const canDrop = !this.fsrPass.upscale && this._dynFloor < 1 &&
      (this.upscaling === 'dynamic' || s.dynamicRes !== false ||
       (s.qualityAuto !== false && s.adaptiveQuality !== false && s.upscalingAuto !== false));
    const internal = [], output = [];
    for (const p of [this.hdrPass, this.gradePass, this.aaPass, this.sharpenPass]) {
      if (p.enabled && (!p.skipRendering || p.renderToScreen)) {
        (p.renderToScreen ? output : internal).push(p.fullscreenMaterial);
        // After a native-to-upscaled transition the previous last pass
        // writes to the linear target instead of the sRGB canvas.
        if (canDrop && p.renderToScreen && !p.skipRendering) internal.push(p.fullscreenMaterial);
      }
    }
    if (this.aaPass.enabled) internal.push(this.smaa.edgeDetectionMaterial, this.smaa.weightsMaterial);
    if (this.bloom._active !== false) {
      const blur = this.bloom.mipmapBlurPass;
      internal.push(this.bloom.luminanceMaterial, blur.downsamplingMaterial, blur.upsamplingMaterial);
    }
    if (this.fsrPass.enabled) {
      if (this.fsrPass.upscale) internal.push(this.fsrPass.easuMat);
      output.push(this.fsrPass.rcasMat);
    }
    const r = this.renderer, scene = new THREE.Scene();
    const screen = new THREE.Mesh(this.gradePass.screen.geometry, internal);
    scene.add(screen);
    if (internal.length) r.compile(scene, this.camera);
    if (!output.length) return;
    const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    try {
      r.setRenderTarget(null);
      screen.material = output;
      r.compile(scene, this.camera);
    } finally {
      r.setRenderTarget(target, face, mip);
    }
    if (canDrop) this.fsrPass.prepareScaleChange(r);
  }

  /** Called with the HDR target bound while the scene shaders compile. */
  compileGodRays() {
    const rays = this.godRays;
    if (this.darkSun || rays._active === false) return;
    // The sun proxy and fullscreen passes run only when the sun enters the viewport.
    // Share their materials in an unlit scene without drawing or reparenting the proxy.
    const { copyPass, blurPass } = rays;
    const materials = [copyPass.fullscreenMaterial, rays.godRaysMaterial];
    if (blurPass.enabled) materials.push(blurPass.blurMaterial, blurPass.copyMaterial);
    const scene = new THREE.Scene();
    scene.add(rays.lightSource.clone(false), new THREE.Mesh(copyPass.screen.geometry, materials));
    this.renderer.compile(scene, this.camera);
  }

  /**
   * The god-ray subpasses first run when the sun nears the viewport, and
   * that frame allocated five targets and made their first draws. Run them
   * once offscreen at the current size instead. Only the effect's own
   * targets are written; any frame that blends them renders them again first.
   */
  warmGodRays() {
    const rays = this.godRays, r = this.renderer;
    if (this.darkSun || rays._active === false || !this.composer.inputBuffer) return;
    const opacity = rays.blendMode.opacity, prev = opacity.value;
    const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    try {
      opacity.value = 1;
      rays.update(r, this.composer.inputBuffer, 0);
    } finally {
      opacity.value = prev;
      r.setRenderTarget(target, face, mip);
    }
  }

  setDamage(amount) { this.damagePulse = Math.min(1, this.damagePulse + amount); }

  _updateSun() {
    const cam = this.camera, lu = this.lens.uniforms;
    const rayOpacity = this.godRays.blendMode.opacity, sunOn = lu.get('sunOn');
    rayOpacity.value = sunOn.value = 0;
    lu.get('dirtK').value = this.lensOn && this.bloom._active !== false ? 0.55 : 0;
    const raysOn = this.godRays._active !== false;
    if (this.darkSun || !this.sunDir || (!raysOn && !this.lensOn)) return;

    const facing = cam.getWorldDirection(this._v).dot(this.sunDir);
    if (facing <= 0) return;
    this.sunSource.position.setFromMatrixPosition(cam.matrixWorld).addScaledVector(this.sunDir, SUN_DISTANCE);
    const v = this._v.copy(this.sunSource.position).project(cam);
    if (v.z < -1 || v.z >= 1) return;

    // Pad the viewport by the sun proxy's projected radius, including at high scope magnification.
    const projection = cam.projectionMatrix.elements;
    const pad = (1 + Math.max(projection[0], projection[5])) * SUN_RADIUS / (SUN_DISTANCE * facing);
    const edge = Math.max(Math.abs(v.x), Math.abs(v.y));
    const fade = 1 - THREE.MathUtils.smoothstep(edge, 1 + pad, 1.2 + pad);
    if (fade <= 0) return;
    if (raysOn) {
      rayOpacity.value = fade;
      this.sunSource.updateMatrixWorld();
    }
    lu.get('sunUV').value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5);
    if (this.lensOn) sunOn.value = fade * THREE.MathUtils.smoothstep(facing, 0.4, 0.9);
  }

  resetFrameTiming() {
    // Restart sampling on the next render, preserving the current resolution.
    this._drT0 = this._drLastUp = this._stallEnd = undefined;
  }

  /**
   * Dynamic resolution: hold ~60 fps by trading the *internal* render scale (FSR upscales to the output). Active in
   * the 'dynamic' upscaling mode, or with the Dynamic resolution option on top of a fixed mode (down to the floor).
   */
  _updateDynRes() {
    const dynOn = this.upscaling === 'dynamic' || this.settings.dynamicRes !== false;
    // Off when disabled, in QA (fixed-step / automation: 1-fps software rendering would ratchet it down) — reset to 100%.
    if (!dynOn || window.__qaFixedDt || navigator.webdriver || this.benchRunning) {
      if (this._drT0 !== undefined) this.resetFrameTiming();
      if (this.dynScale !== 1) { this.dynScale = 1; this.resize(); }
      return;
    }
    if (document.hidden) { this.resetFrameTiming(); return; }
    const now = performance.now();
    if (this._drT0 === undefined) {
      this._drLast = this._drT0 = this._drOkSince = now;
      this._drN = this._drHoldUntil = this._drRiseAfter = 0;
      this._drCheckRise = false;
      this._drBackoff = 4000;
      return;
    }
    const frameMs = now - this._drLast;
    // The first draw after an upward probe allocates the resized targets.
    // If that frame missed 50 ms, avoid repeating this work during the next
    // minute. Keep the new size if it runs well. Cuts remain available.
    if (this._drCheckRise) {
      this._drCheckRise = false;
      if (frameMs > 50) this._drRiseAfter = now + 60000;
    }
    // Two consecutive stalls can otherwise rebuild large render targets
    // several times while the graphics queue is already saturated.
    const consecutiveStalls = frameMs > STALL_MS && this._stallEnd === this._drLast;
    this._drLast = now;
    // A single long gap can skew an entire 700 ms mean. Restart the window
    // before counting it, without treating the pause as headroom for a probe.
    const sample = frameSampleMs(this, now, frameMs);
    if (sample === 0 && frameMs > 0) {
      this._drT0 = this._drOkSince = now;
      this._drN = 0;
      return;
    }
    this._drT0 += frameMs - sample;
    this._drN++;
    const span = now - this._drT0;
    if (span < RESOLUTION_WINDOW_MS) return;
    const ms = span / this._drN;
    this._drT0 = now; this._drN = 0;
    // Under vsync a frame that fits takes ~16.7 ms (8.3 at 120 Hz), so "has headroom" can't be read from wall
    // time. Instead: step down on misses; after 3 s at refresh rate, probe one step up. If that probe causes misses
    // within 2 s, step back down and double the wait before the next probe (4 s → 60 s): no oscillation,
    // but resolution recovers after a heavy moment passes. (perf, docs/PERF.md)
    let sc = this.dynScale;
    const floor = this._dynFloor ?? 0.55;
    const probing = now - (this._drLastUp ?? -1e9) < 2500;
    if (ms > 19) {
      if (probing) {
        // The probe step failed: undo it, remember the ceiling, back off exponentially before probing again.
        sc = this._drPrev;
        this._drCeil = this.dynScale;
        this._drHoldUntil = now + this._drBackoff;
        this._drBackoff = Math.min(60000, this._drBackoff * 2);
        this._drLastUp = -1e9;
      } else sc = consecutiveStalls ? floor : Math.max(floor, sc - (ms > 40 ? 0.15 : 0.08));
      this._drOkSince = now;
    } else if (ms <= 17.6) {
      if (now > this._drHoldUntil) this._drCeil = 2;
      const next = Math.min(1, sc + 0.05);
      if (sc < 1 && now >= this._drRiseAfter && now - this._drOkSince > 3000 && next < (this._drCeil ?? 2) - 1e-6) {
        this._drPrev = sc;
        sc = next;
        this._drLastUp = now;
        this._drCheckRise = true;
        this._drOkSince = now;
      }
    } else this._drOkSince = now;
    if (sc !== this.dynScale) {
      this.dynScale = sc;
      this.resize(true);
    }
  }

  render(dt, lowHealth = 0, showView = true, aim = 0, simulationSeconds, firstPerson = showView) {
    // Paused resize and capture draws can be seconds apart.
    if (dt > 0) this._updateDynRes();
    this.damagePulse = Math.max(0, this.damagePulse - dt * 1.8);
    const ca = this.caOn ? this.damagePulse * 0.006 + lowHealth * 0.002 : 0;
    this.chroma.offset.set(ca, ca * 0.6);
    // Vignette: barely there at rest; deepens with damage / low health / ADS.
    // A wide display can have a vertical FOV below 60 degrees at rest.
    // The weapon knows whether the player is actually raising the sight.
    const adsT = THREE.MathUtils.clamp(aim, 0, 1);
    this.ads += (adsT - this.ads) * Math.min(1, dt * 8);
    this.vignette.darkness = 0.3 + this.ads * 0.12 + lowHealth * 0.35 + this.damagePulse * 0.25;
    this.grade.lowHealth = lowHealth;
    this.lens.meterTime = simulationSeconds ?? this.lens.meterTime + dt;
    this.lens.aiming = adsT > 0;
    this.lens.night = this.grade.profile === nightResponse;
    this.lens.meterAnchor = this.lens.night ? -4.55 : this.twilight ? -4.45 : -3.15;
    this.lens.shutter.update(this.camera, dt, firstPerson && this.lensOn && !adsT &&
      this.grade.look === cameraProfiles.action && !this.settings.reduceMotion &&
      this.settings.cameraShutter !== false, this.grade.profile === nightResponse,
      this.clearDay ? this.hdrExposure : undefined);
    this.renderer.toneMappingExposure = this.hdrExposure;
    this._updateSun();
    // Refresh world shadows once per frame in the world pass. With autoUpdate every
    // renderer.render(scene) re-rendered them — N8AO's two transparency passes and the PiP scope included.
    const sm = this.renderer.shadowMap;
    sm.autoUpdate = !!window.__perfLegacy; // QA A/B switch (docs/PERF.md)
    sm.needsUpdate = true;
    // A solid background already clears both buffers in WebGLBackground.
    this.worldPass.clearPass.enabled = !(this.scene.background?.isColor &&
      this.renderer.autoClearColor && this.renderer.autoClearDepth);
    // Death cameras and the lobby need neither a model depth fill nor an FSR
    // overlay. The reticle and hand props also live outside the model holder.
    const native = this.viewPass.enabled;
    const overlay = this.fsrPass.viewmodel;
    if (showView) this.viewPass.prepareDepth(this.camera);
    else {
      this.viewPass.enabled = false;
      this.fsrPass.viewmodel = null;
    }
    const ao = this.aoPass, world = this.worldPass, passes = this.composer.passes;
    const reuse = ao?.enabled && world.enabled && passes[0] === world && passes[1] === ao &&
      world.scene === ao.scene && world.camera === ao.camera;
    if (reuse) ao.reuseWorld = true;
    // Keep the first preparation draw intact so empty effects still warm
    // their programs and samplers. Shadow and AO targets are independent.
    const direct = this.renderer.renderBufferDirect;
    if (this._batchesReady && this.composer.inputBuffer) {
      this.renderer.renderBufferDirect = skipEmptyBatches(direct, this.scene, this.camera, this.composer.inputBuffer);
    }
    // Reflections start once the map opts a surface in; the opted-in
    // materials write their mask only during this frame's world pass.
    const ssrOn = !!this.ssrPass && this.features?.ssr > 0 && ssrWanted() && world.enabled;
    if (this.ssrPass && this.ssrPass.enabled !== ssrOn) { this.ssrPass.enabled = ssrOn; this._route(); }
    ssrUniforms.uSsrOn.value = ssrOn ? 1 : 0;
    try { this.composer.render(dt); } finally {
      ssrUniforms.uSsrOn.value = 0;
      this.renderer.renderBufferDirect = direct;
      if (reuse) ao.reuseWorld = false;
      this.viewPass.screen.visible = false;
      this.viewPass.enabled = native;
      this.fsrPass.viewmodel = overlay;
    }
    if (world.enabled) this._batchesReady = true;
    this.bloom?.afterFrame?.();
    this.lastFrameCalls = this.renderer.info.render.calls; // HUD updates before the next frame finishes.
    this.gpuTimer.endFrame();
  }
}
