import * as THREE from 'three';
import { thrownModel } from '../../render/ThrownProps.js';
import { cullRigidParts } from '../../render/ForegroundCull.js';
import { foregroundDetail } from '../../render/ForegroundDetail.js';
import { skipEmptyBatches } from '../../render/BatchDraws.js';
import { keepOriginalMaps } from '../../render/BotTextures.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GunModels, POSES, RELOAD_PHASES, M, vmTune, VM_TUNE } from './GunModels.js';
import { ATTACHMENTS } from './WeaponDefs.js';
import { lensBlend } from './Weapon.js';
import { FPArms, FP_K, FP_TUNE, alignEffectOrigin, measureEffectOrigin } from './FPRig.js';
import { alignCarry, poseCarryFingers } from './CarryPose.js';
import { MAG_WELL, applyMagFit, extendMagazine, followWell, guardWell, topSection, wellOf } from './MagWell.js';
import { alignContact } from './ContactPose.js';
import { fitLongGrip, fitM24Grip, followRaisedPalm, turnSleeve, openLongThumb, prepareLongTransfer } from './LongGrip.js';
import { fitSMGGrip, prepareSMGTransfer, returnToVerticalGrip } from './SMGGrip.js';
import { fitSleeves, prepareSleeves } from './FPSleeves.js';
import { opticBase, railSection } from './OpticBase.js';
import { awmTrim } from './AwmTrim.js';
import { applyShellGrip } from './ShellPose.js';
import { composeDelta } from './FPAnims.js';
import { RIFLE_TAC, rifleEmptyKeys, SEAT_E, TPL_SEAT, BOLT_PHASE, PISTOL_TAC, PISTOL_EMPTY, PISTOL_PHASE, sampleInspect, sampleKeys, phase } from './ReloadChoreo.js';
import { Spring, Spring3, damp, clamp, DEG, smoothstep, easeInOutSine, rand } from '../../core/MathUtil.js';
import { reticleTex, glowTex } from '../../render/ProcTex.js';
import { FlashBurst } from '../../render/FlashBurst.js';
import { Impulse } from './Impulse.js';
import { FLIP_RATE, KICK, SLIDE, FLASH as SIDEARM_FLASH, slideStroke } from './SidearmKick.js';
import { WallClearance, measureReach } from './WallClearance.js';
import { ForegroundDaylight } from './ForegroundDaylight.js';
import { daylight } from '../../render/Daylight.js';
import { applyGripFit, findGripFit } from './GripFit.js';
import { PlayerBody } from '../PlayerBody.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const opticHousing = id => ATTACHMENTS[id]?.housing ?? id;

// Key the rendered parts in the stable slot order from computeStats.
// Different lens powers can share a housing, arms and animation resources.
function rigKey(weapon) {
  const { att } = weapon.stats;
  return weapon.id + JSON.stringify({ ...att, optic: opticHousing(att.optic) });
}

// Keep the brief reflection on the actual lens, below the central marker.
// Both lens geometries have +Y up and a unit disc in centred UV space.
const lowerGlass = /* glsl */`
  uniform sampler2D flashMap;
  uniform vec2 flashTile;
  float lowerGlass(vec2 p) {
    vec2 d = p + vec2(0.0, 0.74);
    // Use the same plume as the world-facing card. Keep the aperture centre
    // clear, and break up the reflected pool with two uneven shoulders.
    vec2 uv = vec2(d.x * 0.135, (d.y - abs(d.x) * 0.54) * 0.17);
    float heat = texture2D(flashMap, flashTile + uv).a;
    float veil = 1.0 - smoothstep(0.0, 1.12, dot(d, d));
    float reach = -p.y + 0.38 * abs(p.x) + 0.25 * heat;
    return smoothstep(0.15, 0.86, reach) * veil * (0.12 + 1.85 * heat);
  }`;
const HOLSTER_TIME = 0.17;
const PROBE_LAYER = 4; // render layer for the viewmodel light probe
const PROBE_STILL_INTERVAL = 2; // seconds between sweeps at one eye position
const PROBE_EPSILON = 1e-8; // don't postpone an exact refresh boundary by a full face interval
const PROBE_OUTDOOR_LUM = 0.16; // probe luminance that counts as full daylight for the viewmodel
// UAL2 "OverhandThrow" (CC0) wind-up mirrored onto the left hand in view space.
// The original full-body follow-through exceeds the first-person arm span.
// Keep the release compact and ease down and out of frame over the same five keys.
const THROW_WIND = 4;
const THROW_PATH = [
  [-0.30815,-0.5913,-0.46065],[-0.39825,-0.50885,-0.40455],[-0.41865,-0.3482,-0.2898],[-0.326,-0.1714,-0.2082],[-0.2206,-0.0286,-0.2201],
  [-0.228,0.013,-0.307],[-0.161,0,-0.407],[-0.12,-0.099,-0.446],[-0.121,-0.2,-0.419],[-0.149,-0.267,-0.36],
].map(V);
const THROW_TURN = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.65, 0.35, 0.35));
const THROW_RELEASE = new THREE.CatmullRomCurve3(THROW_PATH.slice(THROW_WIND), false, 'catmullrom');
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _skyRotation = new THREE.Quaternion();

// Align the camera-space reflection with the same world-space cloud as a
// barrel, rail or pane in the main draw. The probe below still needs camQi.
export function orientViewSky(viewScene, scene, camQi) {
  _skyRotation.setFromEuler(scene.environmentRotation).premultiply(camQi);
  viewScene.environmentRotation.setFromQuaternion(_skyRotation);
}
const _k = new Array(6), _e = new THREE.Euler(), _pv = new THREE.Vector3(), _pole = new THREE.Vector3();
// Camera-space offsets for the relaxed pose. A shared world camera must
// not shift just because a different model fills more of the foreground.
const HIP_TAN = Math.tan(26 * Math.PI / 180);
const carryOffset = {
  // Camera right, up, and optionally back, in metres at the authored scale.
  m4a1: [-0.003, -0.013], ak74: [0.002, -0.013], scarl: [0.002, -0.023],
  mp5a5: [0.006, -0.029], shotgun: [-0.002, -0.014],
  m24: [-0.003, -0.013, 0.039], awm: [0, -0.013], vss: [-0.006, -0.003],
  p226: [0.014, 0], m1911: [0.014, 0],
};

// Share of the sight's distance from the eye taken up by the sprint carry,
// and the most it moves in metres.
const SPRINT_TUCK = 0.25, SPRINT_TUCK_MAX = 0.08;
const _sprintPivot = new THREE.Vector3();
const _posePos = new THREE.Vector3(), _poseRot = new THREE.Euler(), _shoulder = new THREE.Vector3();
const _grip = new THREE.Vector3();
// Support-arm elbow pole (view-camera space): when the hand travels far from its grip (magazine pouch, belt) the
// elbow hangs down and out instead of flaring up into the left edge of the frame.
const ELBOW_POLE_L = [-0.5, -0.85, 0.15];
// Left shoulder shift during reloads (view space, m): back, out and down, within the arm's reach.
const SHOULDER_BACK_L = [-0.04, -0.03, 0.07];
// Magazine pouch / belt (view space, m): below the bottom-left of the frame, close to the body.
const POUCH = [-0.12, -0.42, -0.08];
const _eye = new THREE.Vector3();

function find(root, name) {
  let r = null;
  root.traverse((o) => { if (!r && o.name === name) r = o; });
  return r;
}
function findAny(root, names) { for (const n of names) { const f = find(root, n); if (f) return f; } return null; }

/** Lowest visible gun surface (root-local y) within a z slab around `z` near the centre line. */
function undersideAt(gun, root, z, half) {
  return scanAt(gun, root, z, half, (v, acc) => (Math.abs(v.x) < 0.05 ? Math.min(acc, v.y) : acc), Infinity, -0.1);
}
/** Right-most gun surface (root-local x) within a z slab. */
function sideAt(gun, root, z, half) {
  return scanAt(gun, root, z, half, (v, acc) => Math.max(acc, v.x), -Infinity, 0.03);
}
function scanAt(gun, root, z, half, fn, init, fallback) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  let acc = init;
  gun.traverse((o) => {
    if (!o.isMesh || !o.visible || o.userData.glass) return;
    let vis = true; for (let p = o; p && p !== gun; p = p.parent) if (!p.visible) vis = false;
    if (!vis || /Magazine|Spare/i.test(o.parent?.name || '') || /Magazine/i.test(o.name)) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      if (Math.abs(v.z - z) < half) acc = fn(v, acc);
    }
  });
  return Number.isFinite(acc) ? acc : fallback;
}

/**
 * Six face tiles → world-space SH (L0 + L1 only), like LightProbeGenerator.fromCubeRenderTarget
 * but with per-texel luminance clamping so the sun disc / flash sprites don't swamp the ambient term.
 */
async function captureSH(renderer, rt, data, clampLum = 6) {
  const W = rt.width, faceSize = W * W * 4;
  await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, rt.height, data);
  const acc = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const coord = new THREE.Vector3(), px = 2 / W, h = THREE.DataUtils.fromHalfFloat;
  let total = 0;
  for (let f = 0; f < 6; f++) {
    const offset = f * faceSize;
    for (let i = offset; i < offset + faceSize; i += 4) {
      let r = h(data[i]), g = h(data[i + 1]), b = h(data[i + 2]);
      if (!(r >= 0 && g >= 0 && b >= 0)) continue;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (!Number.isFinite(l)) continue; // an overflowing HDR texel must not poison the running blend
      if (l > clampLum) { const k = clampLum / l; r *= k; g *= k; b *= k; }
      const pi = (i - offset) / 4, col = -(1 - ((pi % W) + 0.5) * px), row = 1 - (Math.floor(pi / W) + 0.5) * px;
      switch (f) {
        case 0: coord.set(1, row, -col); break;
        case 1: coord.set(-1, row, col); break;
        case 2: coord.set(col, 1, -row); break;
        case 3: coord.set(col, -1, row); break;
        case 4: coord.set(col, row, 1); break;
        default: coord.set(-col, row, -1);
      }
      const l2 = coord.lengthSq(), wgt = 4 / (Math.sqrt(l2) * l2);
      total += wgt;
      coord.normalize();
      // Basis (as SphericalHarmonics3.getBasisAt): 0.282095, 0.488603·y, 0.488603·z, 0.488603·x
      const b0 = 0.282095 * wgt, b1 = 0.488603 * coord.y * wgt, b2 = 0.488603 * coord.z * wgt, b3 = 0.488603 * coord.x * wgt;
      acc[0].x += b0 * r; acc[0].y += b0 * g; acc[0].z += b0 * b;
      acc[1].x += b1 * r; acc[1].y += b1 * g; acc[1].z += b1 * b;
      acc[2].x += b2 * r; acc[2].y += b2 * g; acc[2].z += b2 * b;
      acc[3].x += b3 * r; acc[3].y += b3 * g; acc[3].z += b3 * b;
    }
  }
  const sh = new THREE.SphericalHarmonics3();
  const norm = (4 * Math.PI) / Math.max(1e-6, total);
  for (let j = 0; j < 4; j++) sh.coefficients[j].copy(acc[j]).multiplyScalar(norm);
  return sh;
}

/** Matrix of `node` expressed in `root`'s local space. */
function relMatrix(node, root, out = new THREE.Matrix4()) {
  root.updateMatrixWorld(true);
  return out.copy(root.matrixWorld).invert().multiply(node.matrixWorld);
}

/**
 * First-person weapon presentation.
 * WeaponRoot (in view-camera space) holds the gun at identity, authored static arms mounted on the
 * firing grip and (during reloads) the authored animated support arm with the magazine following
 * the hand. All extra motion (sway, bob, kick, ADS, sprint, equip, inspect, melee) is procedural
 * spring animation layered on the root.
 */
export class ViewModel {
  constructor(game, models) {
    this.game = game;
    this.models = models;
    this.viewScene = game.renderer.viewScene;
    this.viewCam = game.renderer.viewCamera;
    this.holder = new THREE.Group(); // receives procedural offsets
    this.viewCam.add(this.holder);
    this.rigs = new Map();
    this.rig = null;

    // Springs.
    this.swayPos = new Spring3(14 * 14, 0.9);
    this.swayRot = new Spring3(15 * 15, 0.9);
    this.landY = new Spring(140, 0.55);
    this.rise = new Impulse(21);
    this.push = new Impulse(29);
    // Shorter than the main rotation so consecutive shots have distinct peaks.
    this.zoomLift = new Impulse(36);
    this.zoomPulse = 0;
    this.drift = new Impulse(22);
    // Sidearms: a faster, harder muzzle flip about the wrist (SidearmKick.js) in place of `rise`.
    this.flip = new Impulse(FLIP_RATE);
    this.adsBlend = 0;
    this.sprintBlend = 0;
    this.sprintCarry = new Spring(18 * 18);
    this.sprintLift = new Spring(9 * 9); // the high carry rises and settles over a few strides
    this.wall = new WallClearance(game.physics);
    this.wallBlend = 0;
    this.reloadBlend = 0;
    this.equipT = 1;
    this.inspectT = 0;
    this._inspectPose = new Float32Array(6);
    this._inspectFrom = new Float32Array(6);
    this._inspectWeight = this._inspectFromWeight = 0;
    this.meleeT = 0;
    this.bobT = 0;
    this.slideBlend = 0;
    this.time = 0;
    this.mantleBlend = 0;
    this.hidden = false;

    this.flash = new FlashBurst(this.viewCam);
    this.flashUniforms = {
      flashMap: this.flash.front.material.uniforms.map,
      flashTile: { value: this.flash.tileCenter },
    };
    this._buildLighting();
    this._buildAnimatedArms();
    this._buildScopeRT();
    this.laserDot = this._buildLaserDot();
  }

  // ------------------------------------------------------------------ setup
  _buildLighting() {
    this.foregroundDay = new ForegroundDaylight();
    const s = this.viewScene;
    const q = this.game.settings?.quality ?? 2;
    this.lightQ = q;
    // Key: the real sun (direction/colour from the level), with a tight shadow map covering only the
    // viewmodel so hands shadow the gun and the gun shadows the hands (Medium+).
    this.vmSun = new THREE.DirectionalLight(0xfff0dc, 2.2);
    this.vmSun.position.set(0.4, 1, 0.3);
    this.vmSunTarget = new THREE.Object3D();
    this.vmSunTarget.position.set(0.15, -0.22, -0.55);
    this.vmSun.target = this.vmSunTarget;
    // Built on every quality (render owner): presets / adaptive quality / the benchmark toggle it at runtime
    // (applyFeatures), and a Low boot can be raised later without rebuilding the lighting rig.
    {
      this.vmSun.castShadow = q >= 1;
      const sh = this.vmSun.shadow;
      sh.mapSize.setScalar(q >= 2 ? 1024 : 512);
      Object.assign(sh.camera, { left: -0.75, right: 0.75, top: 0.75, bottom: -0.75, near: 0.05, far: 4 });
      sh.camera.updateProjectionMatrix();
      sh.bias = -0.0004; sh.normalBias = 0.012; sh.radius = 2.5;
      // Both the composer and the output-resolution pass render this scene. Request
      // the map just before Three collects the lights, without a second model draw.
      s.onBeforeRender = (renderer, scene, camera, target) => {
        const low = this.lightQ === 0 && !this.vmSun.castShadow && !this.inspectT && !this._inspectWeight && camera === this.viewCam;
        this.rig?.detail?.(camera, low ? target : null);
        if (this.vmSun.castShadow && this.holder.visible) renderer.shadowMap.needsUpdate = true;
      };
    }
    // Ambient: hemisphere until the local light probe has data, then the probe takes over.
    this.vmHemi = new THREE.HemisphereLight(0xbcc8d6, 0x4a4036, 0.35);
    // The local probe's L0 + L1 irradiance as a hemisphere light (see the update below): three r188
    // no longer renders LightProbe, and its hemisphere light now adds a matching glossy term.
    this.vmProbe = new THREE.HemisphereLight(0x000000, 0x000000, 0);
    // Rim: grazing back-light from upper-left-front so silhouettes separate from dark backgrounds.
    this.vmRim = new THREE.DirectionalLight(0xbcd2ff, 0);
    this.vmRim.position.set(-0.9, 0.7, -1.1);
    // Mirrors of the nearest bright scene lights (fires, lamps, explosions) — fixed count, no recompiles.
    this.vmLocal = [0, 1].map(() => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); s.add(l); return l; });
    // Small emissive accents (red-dot / laser spill onto the housing).
    this.vmAccent = new THREE.PointLight(0xff2a1a, 0, 0.08, 2);
    this.viewCam.add(this.vmAccent);
    s.add(this.vmSun, this.vmSunTarget, this.vmHemi, this.vmProbe, this.vmRim);
    // Stack the six eye views in one target so Three only needs one GPU fence and readback.
    // Limit both clear and draw to the current face. Earlier faces stay intact between frames.
    {
      const size = 32;
      this.probeRT = new THREE.WebGLRenderTarget(size, size * 6, { type: THREE.HalfFloatType, generateMipmaps: false });
      this.probeRT.scissorTest = true;
      this.probeRT.texture.userData.lightProbe = true;
      this.probeCams = [];
      // Same face set-up as THREE.CubeCamera (WebGL coordinate system, negative fov flip).
      const dirs = [[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, -1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];
      for (const d of dirs) {
        const c = new THREE.PerspectiveCamera(-90, 1, 0.1, 30);
        c.up.set(d[3], d[4], d[5]); c.lookAt(d[0], d[1], d[2]);
        c.layers.set(PROBE_LAYER); // static level + sky + lights only (tagged lazily, see _tagProbeLayer)
        this.probeCams.push(c);
      }
      this.probeFace = 0;
      this.probeInterval = q >= 2 ? 0.25 : 0.5;
      this.probeEvery = q >= 2 ? 2 : q >= 1 ? 4 : 0; // render one cube face every Nth frame (0 = probe off)
      this._probeTick = 0;
      this._probeBusy = false;
      this._probeEpoch = 0;
      this._probeErr = 0; // Consecutive rejected reads in this epoch.
      this.probeTimer = 0;
      this.shTarget = null; // world-space SH from the last readback
      this.shWorld = new THREE.SphericalHarmonics3();
      this.probeLum = 0; this.probeLumRef = 0.05;
    }
    this._lightCache = []; this._lightScanT = 0; this._occ = new Map();
  }

  _buildAnimatedArms() {
    const g = this.models.armsReload;
    if (!g) return;
    this.reloadArms = g.scene;
    this.reloadArms.visible = false;
    this.reloadArms.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; }
    });
    this.reloadClips = new Map(g.animations.map((c) => [c.name, c]));
    this.reloadMixer = new THREE.AnimationMixer(this.reloadArms);
    this.reloadMeshes = {
      long: find(this.reloadArms, 'LongGunReloadForearmsMesh'),
      side: find(this.reloadArms, 'SidearmReloadForearmsMesh'),
      full: find(this.reloadArms, 'FullReloadArmsAuditMesh'),
    };
    if (this.reloadMeshes.full) this.reloadMeshes.full.visible = false;
    this.reloadGrip = find(this.reloadArms, 'RightGripFrame');
    this.leftGripAnchor = find(this.reloadArms, 'LeftGripAnchorFrame');
    this.leftPalm = find(this.reloadArms, 'LeftPalmFrame');
    this.leftSideMagAnchor = find(this.reloadArms, 'LeftSidearmMagazineAnchorFrame');
    // The clip also carries a right forearm; the static rig's right arm already holds the grip, so
    // the animated one is collapsed (its open sleeve otherwise swings into view when the gun tilts).
    this.reloadRightArmBone = find(this.reloadArms, 'R_arm_024');
    // Clip names are in the form reload_<stem>_<empty|tactical>.
  }

  _buildScopeRT() {
    this.scopeRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, samples: 0 });
    this.scopeCam = new THREE.PerspectiveCamera(10, 1, 0.1, 900);
    // Both kinds of glass use the same moving reflection. The transparent
    // version has no texture inputs and cannot show a stale zoom frame.
    const reflection = `varying vec2 vUv, vGlint;
        vec3 reflectedSky(vec2 c, float r) {
          vec2 p = c + vGlint * 0.72;
          float band = p.y - p.x * 0.38;
          float glint = 1.0 - smoothstep(0.0, 0.42, abs(band - 0.54));
          vec3 glass = mix(vec3(0.007,0.011,0.017), vec3(0.044,0.086,0.112), smoothstep(-0.1, 0.95, band));
          glass += vec3(0.026,0.052,0.064) * glint * (1.0 - smoothstep(0.68, 1.0, r));
          glass += vec3(0.042,0.030,0.022) * smoothstep(0.66, 1.0, -band);
          return glass;
        }`;
    this._scopeOrigin = new THREE.Vector3();
    this._scopeOrientation = new THREE.Quaternion();
    this.scopeLensMat = new THREE.ShaderMaterial({
      uniforms: {
        ...this.flashUniforms, historyFromCurrent: { value: new THREE.Matrix3() },
        collimation: { value: new THREE.Vector3() }, map: { value: this.scopeRT.texture },
        fade: { value: 1 },
        exposure: { value: 1 }, spill: { value: 0 },
        // Unaimed view through the exit pupil: lit disc centre and radius in
        // lens radii, then its brightness (0 shows only the glass).
        pupil: { value: new THREE.Vector4() },
        // Part of the target drawn at hip: its fraction, then half a texel.
        crop: { value: new THREE.Vector2(1, 0) },
      },
      vertexShader: `varying vec2 vUv, vGlint;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          vUv = uv;
          vGlint = reflect(normalize(view.xyz), normalize(normalMatrix * normal)).xy;
          gl_Position = projectionMatrix * view;
        }`,
      fragmentShader: `uniform sampler2D map;
        uniform mat3 historyFromCurrent;
        uniform vec3 collimation;
        uniform vec4 pupil;
        uniform vec2 crop;
        uniform float fade, exposure, spill;
        ${lowerGlass}
        ${reflection}
        vec3 sampleScene(vec2 c, vec2 uv) {
          if (historyFromCurrent[2][2] > 0.0) {
            vec3 p = historyFromCurrent * vec3(c, 1.0);
            vec2 delta = p.xy / max(p.z, 0.0001) - c;
            delta *= 0.15 / max(0.15, length(delta));
            // Spend at most half the remaining texture space on each axis.
            uv += 0.5 * clamp(delta, -uv, 1.0 - uv);
          }
          // A reduced hip draw fills only the lower corner of the target.
          if (crop.x < 1.0) uv = clamp(uv, crop.y, 1.0 - crop.y) * crop.x;
          return texture2D(map, uv).rgb * exposure;
        }
        // Fine etched lines and a small illuminated centre. Keep the
        // centre legible as resolution changes, without a HUD sprite.
        vec3 etch(vec3 scene, vec2 c, float k) {
          float d = length(c);
          float px = max(fwidth(c.x), fwidth(c.y));
          float line = min(abs(c.x) + step(-0.13, c.y), abs(c.y) + step(abs(c.x), 0.13));
          float ink = 1.0 - smoothstep(0.001, 0.005 + 0.65 * px, line);
          scene *= 1.0 - 0.95 * ink * k;
          float core = max(0.017, 0.85 * px);
          float mark = 1.0 - smoothstep(core - 0.5 * px, core + 0.5 * px, d);
          scene = mix(scene, vec3(2.8, 0.115, 0.025), mark * k);
          scene += vec3(0.24, 0.008, 0.001) * k * (1.0 - smoothstep(0.0, 2.6 * core, d));
          return scene;
        }
        void main() {
          vec2 pane = 2.0 * vUv - 1.0;
          float r = length(pane);
          vec3 glass = reflectedSky(pane, r);
          // Multi-layer coating: a faint green to violet sheen towards the rim.
          float sheen = smoothstep(0.25, 0.95, r) * (0.55 + 0.45 * vGlint.y);
          glass += mix(vec3(0.006, 0.026, 0.012), vec3(0.022, 0.010, 0.030),
            smoothstep(-0.5, 0.5, vGlint.x + 0.35 * pane.x)) * sheen;
          vec3 col = glass;
          float lit = 1.0, aim = fade;
          // Until the eye nears the axis the aimed picture sits mostly
          // outside the glass. Keep the exit-pupil view until it centres.
          if (pupil.w > 0.0 && fade < 1.0)
            aim *= mix(1.0 - smoothstep(0.6, 1.4, length(collimation.xy)), 1.0, fade * fade * fade * fade);
          if (pupil.w > 0.0) {
            // Off the optical axis only the exit pupil carries the image: a
            // soft lit disc that shifts away from the eye inside a dark ring.
            // Stray light keeps the rest of the field faintly readable.
            lit = 1.0 - smoothstep(0.7 * pupil.z, 1.05 * pupil.z + 0.06, length(pane - pupil.xy));
            vec2 c = (pane - mix(0.5 * pupil.xy, collimation.xy, aim)) * mix(0.85, 1.0, aim);
            vec3 scene = etch(sampleScene(c, 0.5 + 0.5 * c), c, 0.6);
            float light = pupil.w * mix(0.14, 1.0, lit) * (1.0 - 0.6 * smoothstep(0.45, 1.0, r));
            // Transmission through the coated glass tints the image slightly.
            col = glass * (1.0 - 0.7 * lit) + scene * vec3(0.86, 0.97, 0.82) * light;
          }
          if (fade > 0.0) {
            // Project the image and mark together. Keep reflections and the
            // rim on the glass, and reproject the image from its shifted ray.
            vec2 c = pane - collimation.xy;
            vec3 scene = sampleScene(c, vUv - 0.5 * collimation.xy);
            if (spill > 0.0) scene += vec3(1.0, 0.68, 0.22) * spill * lowerGlass(pane);
            scene = etch(scene, c, 1.0);
            scene *= 1.0 - smoothstep(0.86, 1.0, length(c));
            // The eye box closes in until the sight picture is complete.
            if (pupil.w > 0.0 && fade < 1.0) scene *= mix(mix(0.14, 1.0, lit), 1.0, fade);
            col = mix(col, scene, aim);
          }
          gl_FragColor = vec4(col * (1.0 - smoothstep(0.77, 1.0, r)), 1.0);
        }`,
    });
    this.restGlassMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { opacity: { value: 1 } },
      vertexShader: this.scopeLensMat.vertexShader,
      fragmentShader: `uniform float opacity;
        ${reflection}
        void main() {
          vec2 c = 2.0 * vUv - 1.0;
          float r = length(c);
          // A reflex window is clear glass: the world stays visible through
          // it at the hip. Keep a faint blue-green coating tint and let only
          // the moving sky reflection build up any real coverage.
          vec3 sky = reflectedSky(vec2(c.x, -c.y), r);
          float glint = smoothstep(0.035, 0.13, dot(sky, vec3(0.2126, 0.7152, 0.0722)));
          vec3 col = mix(vec3(0.05, 0.085, 0.1), vec3(0.42, 0.55, 0.62), glint);
          float rim = 1.0 - smoothstep(0.77, 1.0, r);
          gl_FragColor = vec4(col, opacity * mix(0.14, 0.34, glint) * mix(1.0, 0.6, rim));
        }`,
    });
  }

  _buildLaserDot() {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshBasicMaterial({
      map: glowTex(), color: new THREE.Color(6, 0.3, 0.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    }));
    m.visible = false;
    this.game.renderer.scene.add(m);
    const beamGeo = new THREE.CylinderGeometry(0.0012, 0.0012, 1, 4, 1, true);
    beamGeo.translate(0, 0.5, 0); beamGeo.rotateX(-Math.PI / 2); // y∈[0,1] → z∈[−1,0]: down range
    this.beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.1, 0.08), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.beam.visible = false;
    return m;
  }

  // ------------------------------------------------------------------ rig build
  /** Build (or fetch cached) rig for weapon id + loadout. */
  getRig(weapon) {
    const key = rigKey(weapon);
    const cached = this.rigs.get(key);
    if (cached) {
      cached.weapon = weapon;
      cached.stats = weapon.stats;
      return cached;
    }
    const rig = this._buildRig(weapon);
    this.rigs.set(key, rig);
    return rig;
  }

  _buildRig(weapon) {
    const s = weapon.stats;
    const modelKey = s.model;
    const src = this.models.src[modelKey];
    keepOriginalMaps(src);
    const poseKey = s.pose;
    // Authored FP rig (gun + posed arms): its own tune; the steel-tide VM_TUNE numbers belong to the old meshes.
    const fp = this.models.fp?.[modelKey];
    const tune = fp ? { ...VM_TUNE.default, ...FP_TUNE.default, ...(FP_TUNE[modelKey] || {}) } : vmTune(poseKey);
    // FP rigs: true size (1 / FP_K) times the gun's presentation scale; the arms are scaled back below.
    const gunScale = fp ? window.__vmGunScale ?? tune.gunScale ?? 1 : 1;
    if (fp) tune.scale = gunScale / FP_K;
    const basePose = POSES[poseKey] || POSES.m4a1;
    const pose = { ...basePose, primary: tune.primary || basePose.primary, support: tune.support || basePose.support };
    if (fp?.gripR) { pose.primary = fp.gripR.toArray(); pose.support = (fp.gripL || fp.gripR).toArray(); }
    const sidearm = pose.kind === 'sidearm';
    const root = new THREE.Group();
    root.name = 'WeaponRoot';
    const scale = tune.scale;
    root.scale.setScalar(scale);
    // FP rigs: wrap so `gun` is an identity frame (attachments below are placed in WeaponRoot coordinates,
    // while M4/AK carry a uniform scale on their own root node).
    const gun = fp ? new THREE.Group().add(src.clone(true)) : src.clone(true);
    root.add(gun);
    root.updateMatrixWorld(true);
    const rig = { root, gun, weapon, pose, poseKey, sidearm, scale, gunScale, kind: pose.kind, stats: s, tune, owned: new Set() };
    // Only the procedural factories below allocate fresh geometries. Their lit
    // materials come from M(), while the two unlit accents belong to the rig.
    // Authored meshes and the bevelled optic base are shared across rigs.
    const generated = (part) => {
      part.traverse((o) => {
        if (!o.isMesh) return;
        rig.owned.add(o.geometry);
        if (o.material.isMeshBasicMaterial) rig.owned.add(o.material);
      });
      return part;
    };
    rig.smgGrip = !!fp && (modelKey === 'mp5a5' || modelKey === 'vss');
    rig.magazine = find(gun, 'Magazine');
    rig.spare = find(gun, 'SpareMagazine');
    if (rig.spare) rig.spare.visible = false;
    rig.charging = find(gun, 'ChargingHandle');
    if (tune.magOffset) for (const m of [rig.magazine, rig.spare]) m?.position.add(V(tune.magOffset));
    // Seat the authored magazine (and spare) centred and square in its well (MagWell.js, tools/qa/mag_fit.test.mjs).
    const magSpec = fp ? MAG_WELL[modelKey] : null;
    if (magSpec?.fit) for (const m of [rig.magazine, rig.spare]) if (m) applyMagFit(m, root, magSpec.fit);
    if (tune.chargingOffset && rig.charging) rig.charging.position.add(V(tune.chargingOffset));
    rig.magHome = rig.magazine ? { p: rig.magazine.position.clone(), q: rig.magazine.quaternion.clone() } : null;
    if (fp && rig.magHome && !sidearm) {
      // The prop animates, but its parent stays fixed relative to the root throughout the clip.
      const parent = _m.copy(root.matrixWorld).invert().multiply(rig.magazine.parent.matrixWorld);
      rig.magHome.well = rig.magHome.p.clone().applyMatrix4(parent);
      rig.magHome.parInv = parent.clone().invert();
    }
    rig.spareHome = rig.spare ? { p: rig.spare.position.clone(), q: rig.spare.quaternion.clone() } : null;
    // Bolt-action: hang the bolt on a pivot on the bore axis so the handle can lift, run back and
    // lock down (the authored handle node sits out at the knob).
    if (rig.charging && s.modes[0] === 'bolt') {
      const pivot = new THREE.Group(); pivot.name = 'BoltPivot';
      pivot.position.set(0, rig.charging.position.y - 0.01, rig.charging.position.z);
      rig.charging.parent.add(pivot);
      rig.charging.position.sub(pivot.position);
      pivot.add(rig.charging);
      rig.boltPivot = pivot; rig.boltHome = pivot.position.clone();
    }
    rig.chargingHome = rig.charging ? rig.charging.position.clone() : null;
    rig.magGrip = rig.magazine ? findAny(rig.magazine, ['MagazineGripSocket', 'MagazineGrip']) : null;
    rig.spareGrip = rig.spare ? findAny(rig.spare, ['SpareMagazineGrip', 'MagazineGripSocket']) : null;

    // ---- Attachments ----
    const att = s.att;
    // Authored attachment nodes count only when they carry geometry (the AK ships empty markers).
    const hasMesh = (o) => { let r = false; o?.traverse((c) => { if (c.isMesh) r = true; }); return r; };
    const authored = (n) => { const o = find(gun, n); return hasMesh(o) ? o : null; };
    const authoredSup = authored('Suppressor'), authoredMuzzleDev = authored('MuzzleDevice');
    const authoredForegrip = authored('Foregrip'), authoredOptic = authored('OpticMount');
    const rear = findAny(gun, ['RearIronSight']), front = findAny(gun, ['FrontIronSight']);
    let muzzleTip = findAny(gun, ['MuzzleDeviceTip', 'MuzzleSocket']);
    if (!muzzleTip) {
      // Compute from bounds: front-most point at barrel height.
      const bb = new THREE.Box3().setFromObject(gun);
      muzzleTip = new THREE.Object3D();
      muzzleTip.position.set(0, 0.06, bb.min.z + 0.02);
      gun.add(muzzleTip);
    }
    if (authoredSup) { authoredSup.visible = att.muzzle === 'suppressor'; if (tune.supOffset) authoredSup.position.add(V(tune.supOffset)); }
    if (authoredMuzzleDev) authoredMuzzleDev.visible = !att.muzzle || att.muzzle === 'flashhider';
    if (authoredForegrip) authoredForegrip.visible = att.underbarrel === 'vgrip';
    if (authoredOptic) authoredOptic.visible = false;
    if (tune.muzzle) muzzleTip.position.copy(V(tune.muzzle)).applyMatrix4(new THREE.Matrix4().copy(muzzleTip.parent.matrixWorld).invert().multiply(root.matrixWorld));
    gun.updateMatrixWorld(true);
    const socket = root.worldToLocal(muzzleTip.getWorldPosition(new THREE.Vector3()));
    rig.boreY = tune.boreY ?? socket.y;
    // Keep the exported marker for framing. A legacy marker can belong to
    // the hidden part we just replaced, so use the visible model as parent.
    if (fp) alignEffectOrigin(modelKey, socket);
    else measureEffectOrigin(root, gun, socket);
    const mount = fp ? muzzleTip : gun;
    muzzleTip = new THREE.Object3D();
    muzzleTip.position.copy(mount.worldToLocal(root.localToWorld(socket)));
    mount.add(muzzleTip);
    // Build outward in order so an optional piece starts at the end of the
    // extended model. Each child inherits its parent's orientation and scale.
    if (s.rpkScale) {
      const length = 0.22;
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, length, 12), M('darkSteel'));
      sleeve.name = 'ExtendedSleeve';
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.z = -length / 2;
      const end = new THREE.Object3D();
      end.position.z = -length;
      muzzleTip.add(generated(sleeve), end);
      muzzleTip = end;
    }
    if (att.muzzle && !authoredSup?.visible && !authoredMuzzleDev?.visible) {
      const part = att.muzzle === 'suppressor'
        ? GunModels.suppressor(sidearm ? 0.2 : 0.32, sidearm ? 0.026 : 0.036)
        : GunModels.muzzleDevice(att.muzzle, sidearm ? 0.016 : 0.022);
      part.name = 'EndAccessory';
      const end = find(part, 'tip');
      // The factory marker can extend beyond its mesh. Measure in the
      // unscaled part's frame once, before attaching it to the rig.
      end.position.z = new THREE.Box3().setFromObject(part, true).min.z;
      part.scale.setScalar(sidearm ? 1 : (tune.opticScale ?? 0.72) / 0.72);
      muzzleTip.add(generated(part));
      muzzleTip = end;
    }
    rig.muzzle = muzzleTip;
    // Under-barrel.
    const support = V(pose.support);
    // Attachments are modelled at the steel-tide (~1.7x) scale; the M4 asset is larger, AK/MP5 smaller.
    const attScale = (tune.opticScale ?? 0.72) / 0.72;
    const under = undersideAt(gun, root, support.z, 0.05);
    const sideX = sideAt(gun, root, support.z - 0.04, 0.05);
    // vgripShift (FP_TUNE, gun units along the bore): with the gun drawn larger (gunScale) the support hand holds the
    // handguard further forward, as the reference rifles are held (GripFitData moves the palm by the same amount),
    // and the vertical grip moves with it.
    const vgripShift = gunScale !== 1 && !window.__vmNoHoldShift ? tune.vgripShift ?? 0 : 0;
    const vgripMount = fp?.vgripMount && fp.vgripMount.clone().setZ(fp.vgripMount.z + vgripShift);
    if (att.underbarrel === 'vgrip' && fp?.vgripMount) {
      // FP rigs: the support hand was authored around a grip at this exact mount (pose clip grip_vgrip).
      if (authoredForegrip) authoredForegrip.visible = false;
      const vg = GunModels.vgrip(); vg.scale.setScalar(attScale); vg.position.copy(vgripMount); gun.add(generated(vg));
    } else if (att.underbarrel === 'vgrip' && !authoredForegrip) {
      const vg = GunModels.vgrip(); vg.scale.setScalar(attScale); vg.position.set(support.x, under + 0.004, support.z + 0.02); gun.add(generated(vg));
    } else if (att.underbarrel === 'agrip') {
      const ag = GunModels.agrip(); ag.scale.setScalar(attScale);
      // Centre the short mesh beneath the fitted palm, clear of the moving prop.
      if (rig.smgGrip) ag.position.set(0, under + 0.01, support.z - 0.05);
      else ag.position.set(support.x, under + 0.004, support.z + 0.04);
      gun.add(generated(ag));
    } else if (att.underbarrel === 'bipod') {
      const bz = support.z - 0.16 * attScale;
      const bp = GunModels.bipod(); bp.scale.setScalar(attScale); bp.position.set(0, undersideAt(gun, root, bz, 0.05) - 0.012, bz); gun.add(generated(bp));
    }
    // Support hand rides the grip it is given: on a vertical grip the palm wraps the grip itself.
    if (att.underbarrel === 'vgrip' && fp?.vgripMount) pose.support = vgripMount.toArray();
    else if (att.underbarrel === 'vgrip') {
      const gy = authoredForegrip ? find(gun, 'Foregrip').position.y + 0.03 : under - 0.05 * attScale;
      pose.support = [support.x, Math.min(support.y, gy), support.z];
    } else if (att.underbarrel === 'agrip') pose.support = [support.x, Math.min(support.y, under - 0.02 * attScale), support.z];
    if (att.laser) {
      const lz = GunModels.laser(); lz.scale.setScalar(attScale);
      lz.position.set(sideX + 0.018 * attScale, (support.y + under) / 2 + 0.01, support.z - 0.06); gun.add(generated(lz));
      rig.laser = find(lz, 'emitter');
    }
    if (s.drum && rig.magazine) {
      // The drum's feed neck takes the section of the magazine it replaces, so it fills the same well.
      const neck = topSection(rig.magazine, root, 30);
      rig.magazine.traverse((o) => { if (o.isMesh) o.visible = false; });
      rig.magazine.add(generated(GunModels.drum(neck)));
      if (rig.spare) { rig.spare.traverse((o) => { if (o.isMesh) o.visible = false; }); rig.spare.add(generated(GunModels.drum(neck))); }
    }
    if (att.magazine === 'extmag' && rig.magazine && !s.drum) {
      // Lengthen below the well only: the part inside keeps its section and seat.
      for (const m of [rig.magazine, rig.spare]) if (m) for (const geo of extendMagazine(m, root, magSpec?.depth ?? 0)) rig.owned.add(geo);
    }
    if (magSpec && rig.magazine) rig.magWell = wellOf(rig.magazine, new THREE.Matrix4().copy(root.matrixWorld).invert(), magSpec);

    // Shotgun: authored model has no sights; add a ghost ring + bead (rear hides under an optic).
    if (poseKey === 'shotgun' && tune.ironRear) {
      const sg = GunModels.shotgunSights(tune.ironRear, tune.ironFront);
      gun.add(generated(sg.rear), generated(sg.front));
      sg.rear.visible = !att.optic || att.optic === 'irons';
    }
    // Optic.
    gun.updateMatrixWorld(true);
    rig.aim = this._mountOptic(rig, gun, opticHousing(att.optic), authoredOptic, rear, front);
    if (fp && modelKey === 'awm') gun.add(awmTrim());

    // Ejection port.
    rig.eject = findAny(gun, ['EjectionPort', 'ChargingHandleSocket']) || (() => { const o = new THREE.Object3D(); o.position.set(0.05, 0.07, -0.25); gun.add(o); return o; })();

    // ---- Static arms ----
    const armsSrc = sidearm ? this.models.armsPistol : this.models.armsRifle;
    if (fp) {
      // Skinned arms posed onto this exact gun offline (contact-solved); the support arm is IK-driven.
      rig.fp = new FPArms(fp, att.underbarrel === 'vgrip' && fp.vgripMount ? 'grip_vgrip' : null, tune.shoulderOffset);
      if (modelKey === 'ak47') fitLongGrip(rig.fp, att);
      else if (rig.smgGrip) fitSMGGrip(rig, att);
      else if (modelKey === 'm24') fitM24Grip(rig.fp);
      rig.vgripCarry = modelKey === 'm4a1' && rig.fp.variant === 'grip_vgrip';
      rig.fp.object.traverse((o) => {
        if (o.isMesh) o.material.envMapIntensity = 0.9;
        if (o.isSkinnedMesh) rig.owned.add(o.skeleton);
      });
      prepareSleeves(rig.fp);
      root.add(rig.fp.object);
      rig.fpBase = rig.fp.base;
      if (gunScale !== 1) {
        // Draw the gun gunScale x larger than the arms (FP_TUNE gunScale): undo the root's extra scale on the arms
        // about the firing grip, so the right hand keeps its grip and its true size, and shift the support hand's
        // IK home by the same map so its palm stays on its own grip of the larger gun.
        const arms = rig.fp.object, G = V(pose.primary);
        root.updateMatrixWorld(true);
        const palm = (n) => root.worldToLocal(arms.getObjectByName(n).getWorldPosition(new THREE.Vector3()));
        const hand = rig.fp.ik.L.ok ? palm('Hand_L').add(palm(THREE.PropertyBinding.sanitizeNodeName('Bone_L.009'))).multiplyScalar(0.5) : G.clone();
        arms.scale.setScalar(1 / gunScale);
        rig.fpBase.copy(G).multiplyScalar(1 - 1 / gunScale);
        arms.position.copy(rig.fpBase);
        rig.fp.bias = hand.sub(G).multiplyScalar(1 - 1 / gunScale);
        rig.fp.homeL = null;
      }
      // Refit the holds to the larger gun (GripFit.js). __vmGripFit: offline fitting / review.
      const gripFit = gunScale !== 1 ? (window.__vmGripFit !== undefined ? window.__vmGripFit : findGripFit(modelKey, att)) : null;
      if (gripFit) applyGripFit(rig, gripFit);
      rig.pump = find(gun, 'Pump');
      rig.pumpHome = rig.pump ? rig.pump.position.clone() : null;
    } else if (armsSrc) {
      const arms = armsSrc.scene.clone(true);
      arms.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.material.envMapIntensity = 0.9; } });
      root.add(arms);
      rig.arms = arms;
      rig.leftArm = find(arms, 'LeftArm');
      rig.rightArm = find(arms, 'RightArm');
      this._alignStaticArms(rig);
    }
    // Hip / ADS positions (WeaponRoot in view-camera space).
    rig.hipRot = new THREE.Euler(tune.hipRot[0], tune.hipRot[1], tune.hipRot[2]);
    // Hip: place the weapon so its bore line at the firing grip lands on a shared view-space anchor
    // (consistent framing across platforms regardless of where each model's origin is).
    const boreAnchor = new THREE.Vector3(0, rig.boreY, pose.primary[2]).multiplyScalar(scale);
    rig.hip = tune.hip ? V(tune.hip) : V(tune.hipAnchor).sub(boreAnchor.applyEuler(rig.hipRot)).add(V(tune.hipOffset || [0, 0, 0]));
    if (fp?.meta.hip) {
      // Authored hip framing (docs/FP_FRAMING.md): camera-space (x right, y fwd, z up, metres) of the bore
      // point above the grip, plus pitch / yaw / roll in degrees.
      const h = fp.meta.hip, D = Math.PI / 180;
      rig.hipRot = new THREE.Euler(h.rot[0] * D, h.rot[1] * D, h.rot[2] * D, 'YXZ');
      const b = new THREE.Vector3(h.boreRef[0], h.boreRef[2], -h.boreRef[1]).applyEuler(rig.hipRot);
      rig.hip = new THREE.Vector3(h.pos[0], h.pos[2], -h.pos[1]).sub(b).add(V(tune.hipOffset || [0, 0, 0]));
      rig.hipRot = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(rig.hipRot));
    }
    // gunScale: the sight (optic glass, rear iron) at true size, in camera space at the authored hip framing. The frame
    // holds it on that view ray (see "Root pose"), so the gun grows about the sight and the grip and arms ride lower.
    // The hip carry was framed with every housing at the rail's reference station (FP_TUNE rail). Frame from that
    // station so moving an optic along its rail leaves the gun and the arms where they were.
    const station = rig.aim.point.clone().setZ(rig.aim.point.z - (rig.opticShift ?? 0));
    if (gunScale !== 1) rig.hipSight = station.multiplyScalar(1 / FP_K).applyEuler(rig.hipRot);
    // At rest, let the top of the housing rise at most 7 mm above the
    // eye in the range. Measure once, before idle motion moves the root.
    if (fp && rig.aim.optic) {
      const bounds = new THREE.Box3().setFromObject(rig.aim.optic);
      rig.rangeCarryY = 0.007 - bounds.applyMatrix4(_m.makeRotationFromEuler(rig.hipRot)).max.y;
    }
    // ADS: rotate so the sight axis (rear → front) runs exactly along the view axis, then put the
    // rear sight reference on the axis at the platform's eye relief.
    const a = rig.aim;
    const axis = a.front.clone().sub(a.point).normalize();
    const qAds = new THREE.Quaternion().setFromUnitVectors(axis, new THREE.Vector3(0, 0, -1));
    // Sight line relative to the bore (root -Z): the collimated reticle and the scope camera look along it.
    rig.sightQ = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), axis);
    rig.adsRot = new THREE.Euler().setFromQuaternion(qAds);
    // gunScale: magnified glass keeps its tuned sight picture and handguns their sight size (slide 4.6% of the width,
    // docs/FP_FRAMING.md): the eye backs off with the larger gun, so the hands step out with it and read smaller.
    // Reflex / holo windows too (the larger receiver would rise into the window). Rifle irons keep their relief,
    // so the gun reads larger against the hands.
    const back = rig.sidearm || a.reticle ? gunScale : 1;
    // A reflex sight moved back along its rail comes closer to the eye; the gun keeps its cheek weld.
    // Magnified optics keep their tuned eye relief instead (the gun rides forward by the same amount).
    const relief = a.overlay ? 0.3 * gunScale : a.lens ? (tune.scopeRelief ?? 0.12) * gunScale
      : a.reticle ? (tune.dotRelief ?? 0.3) * back - (rig.opticShift ?? 0) * scale : (tune.ironRelief ?? 0.26) * back;
    rig.ads = a.point.clone().multiplyScalar(scale).applyQuaternion(qAds).negate().add(new THREE.Vector3(0, 0, -relief));
    const glass = a.lens ?? a.eyepiece;
    if (glass) {
      // Eye relief in lens radii: the eye's distance in front of the glass in the aimed pose.
      glass.updateWorldMatrix(true, false);
      const aimed = new THREE.Matrix4().compose(rig.ads, qAds, root.scale)
        .multiply(_m.copy(root.matrixWorld).invert()).multiply(glass.matrixWorld);
      a.eyeRelief = new THREE.Vector3().applyMatrix4(aimed.invert()).z / glass.geometry.parameters.radius;
    }
    rig.wall = measureReach(rig);
    if (fp) cullRigidParts(gun);
    rig.phases = RELOAD_PHASES[sidearm ? 'sidearm' : pose.kind === 'long' ? 'long' : 'rifle'];
    rig.clipStem = { m4a1: 'm4a1', ak74: 'ak74', scarl: 'scarl', mp5a5: 'mp5a5', vss: 'vss', m24: 'm24', awm: 'awm', p226: 'p226', m1911: 'm1911' }[poseKey];
    return rig;
  }

  // The VSS asset has a flared rubber silhouette that nearly doubles
  // the apparent glass diameter. Taper just that part of the avatar mesh.
  // Keep the UV seams, lens opening and shared third-person art intact.
  _compactRim(rig, rootInv, center, radius) {
    const rim = rig.gun.getObjectByName('Body_11');
    if (!rim?.isMesh || !radius) return;
    const geo = rim.geometry = rim.geometry.clone();
    rig.owned.add(geo);
    const position = geo.attributes.position;
    const model = new THREE.Matrix4().multiplyMatrices(rootInv, rim.matrixWorld);
    const inverse = model.clone().invert(), p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(model).sub(center);
      const r = Math.hypot(p.x, p.y);
      if (r <= radius * 1.05 || p.z <= -radius) continue;
      // Limit compression through the bevel so adjacent faces keep their winding.
      const taper = smoothstep(clamp(1 + p.z / radius, 0, 1));
      const scale = 1 - taper * Math.min(0.28, 0.78 * (1 - 1.05 * radius / r));
      p.x *= scale; p.y *= scale;
      p.add(center).applyMatrix4(inverse);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  }

  // Flip-up irons merged into the receiver mesh fold flat under a mounted optic, so neither the
  // rear aperture nor the front post sits in the reflex window. FP_TUNE foldSights.
  _foldSights(rig, rootInv) {
    const hinge = 0.19, folded = 0.22;
    const zones = [[0.15, 0.25], [-0.54, -0.46]];
    const p = new THREE.Vector3();
    rig.gun.traverse((o) => {
      if (!o.isMesh) return;
      const model = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
      const inverse = model.clone().invert();
      const src = o.geometry.attributes.position;
      let geo = null;
      for (let i = 0; i < src.count; i++) {
        p.fromBufferAttribute(src, i).applyMatrix4(model);
        if (p.y <= hinge || !zones.some(([z0, z1]) => p.z > z0 && p.z < z1)) continue;
        if (!geo) { geo = o.geometry = o.geometry.clone(); rig.owned.add(geo); }
        p.y = hinge + (p.y - hinge) * folded;
        p.applyMatrix4(inverse);
        geo.attributes.position.setXYZ(i, p.x, p.y, p.z);
      }
      // Keep the authored normals: the folded leaves stay lit like the rail they now lie on.
      if (geo) { geo.computeBoundingBox(); geo.computeBoundingSphere(); }
    });
  }

  _mountOptic(rig, gun, opticId, authoredOptic, rear, front) {
    const toRoot = (o) => o.getWorldPosition(new THREE.Vector3()).applyMatrix4(_m.copy(rig.root.matrixWorld).invert());
    const rootInv = new THREE.Matrix4().copy(rig.root.matrixWorld).invert();
    // ---- Integrated (fixed) scopes: VSS / M24 / AWM carry their own glass; derive the optical axis from it.
    if (rig.tune.integratedScope) {
      const verts = [];
      gun.traverse((o) => {
        if (!o.isMesh || !o.userData.glass) return;
        const pos = o.geometry.attributes.position; const mm = new THREE.Matrix4().multiplyMatrices(rootInv, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) verts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mm));
        o.visible = false; // replaced by our lens / overlay below
      });
      if (verts.length) {
        let maxZ = -Infinity, minZ = Infinity;
        for (const v of verts) { maxZ = Math.max(maxZ, v.z); minZ = Math.min(minZ, v.z); }
        const ring = (zz) => { const bb = new THREE.Box3(); for (const v of verts) if (Math.abs(v.z - zz) < 0.012) bb.expandByPoint(v); return bb; };
        const rb = ring(maxZ), fb = ring(minZ);
        const rearC = rb.getCenter(new THREE.Vector3()), frontC = fb.getCenter(new THREE.Vector3());
        const rearR = Math.min(rb.max.x - rb.min.x, rb.max.y - rb.min.y) / 2;
        const info = { point: rearC.clone(), front: frontC, type: opticId, scope: opticId === 'acog', integrated: true };
        if (rig.poseKey === 'vss') this._compactRim(rig, rootInv, rearC, rearR);
        const lensParent = new THREE.Group(); gun.add(lensParent);
        // gun is identity inside root, so root-space == gun-space here.
        if (opticId === 'sniper') {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(rearR, 48), this.scopeLensMat);
          rig.owned.add(lens.geometry);
          lens.position.copy(rearC); lensParent.add(lens);
          info.overlay = true;
          info.eyepiece = lens;
        } else {
          const lens = new THREE.Mesh(new THREE.CircleGeometry(rearR * 0.96, 40), this.scopeLensMat);
          rig.owned.add(lens.geometry);
          lens.position.copy(rearC).add(new THREE.Vector3(0, 0, -0.002)); lensParent.add(lens);
          info.lens = lens; info.lensRadius = rearR * 0.96; info.scope = true;
        }
        return info;
      }
    }
    const railAdapter = find(gun, 'OpticRailAdapterGeometry');
    if (railAdapter) railAdapter.visible = !!opticId && opticId !== 'irons';
    if (opticId && opticId !== 'irons' && rear) {
      rear.visible = false;
      // M4: the flip-up rear sight's loose leaves sit right under the eye at ADS; stow them too.
      for (const n of ['M4A1Body_05_Switch1', 'M4A1Body_06_Switch2']) { const o = find(gun, n); if (o) o.visible = false; }
    }
    if (opticId && opticId !== 'irons' && front && rig.poseKey !== 'ak74') front.visible = false;
    if (!opticId || opticId === 'irons') {
      // Iron sight line: through the rear notch/aperture and the front post tip, so ADS can align
      // the actual sight picture with the eye (front post sits exactly in the rear notch).
      const t = rig.tune;
      let rp, fp;
      if (t.ironRear) rp = V(t.ironRear);
      else if (rear) { const bb = new THREE.Box3().setFromObject(rear).applyMatrix4(rootInv); rp = new THREE.Vector3(bb.getCenter(_v).x, bb.max.y - (t.notch ?? 0.012), bb.getCenter(_v).z); }
      if (t.ironFront) fp = V(t.ironFront);
      else if (front) { const bb = new THREE.Box3().setFromObject(front).applyMatrix4(rootInv); fp = new THREE.Vector3(bb.getCenter(_v).x, bb.max.y - 0.004, bb.getCenter(_v).z); }
      if (!rp) {
        const bb = new THREE.Box3().setFromObject(gun).applyMatrix4(rootInv);
        rp = new THREE.Vector3(0, bb.max.y - 0.01, rig.sidearm ? 0.3 : 0);
      }
      if (!fp) fp = rp.clone().add(new THREE.Vector3(0, 0, -0.3));
      return { point: rp, front: fp, type: 'irons' };
    }
    const optics = this.models.src.optics;
    const realSniper = opticId === 'sniper' && !!find(optics, 'SniperOptic'); // dedicated riflescope model
    const nodeName = opticId === 'reddot' ? 'MicroOptic' : opticId === 'holo' ? 'HoloOptic' : realSniper ? 'SniperOptic' : 'ScopeOptic';
    const prefix = opticId === 'reddot' ? 'Micro' : opticId === 'holo' ? 'Holo' : realSniper ? 'Sniper' : 'Scope';
    const srcNode = find(optics, nodeName);
    const optic = srcNode.clone(true);
    rig.detail = foregroundDetail(optic);
    optic.position.set(0, 0, 0); optic.rotation.set(0, 0, 0);
    // Rail position: authored socket, tuned rail, or receiver top.
    const railSock = findAny(gun, ['OpticRailSocket', 'OpticRailContact']);
    let mount;
    if (rig.tune.rail) {
      // Each housing has its own station on the rail (FP_TUNE railZ). Reflex sights keep the
      // shooter's cheek weld, so remember how far the glass moved from the tuned reference.
      mount = V(rig.tune.rail);
      mount.z = rig.tune.railZ?.[opticId] ?? mount.z;
      rig.opticShift = mount.z - rig.tune.rail[2];
      if (rig.tune.railSection) gun.add(railSection(rig.tune.railSection, mount.y));
      if (rig.tune.foldSights) this._foldSights(rig, rootInv);
    }
    else if (railSock) mount = toRoot(railSock);
    else if (rig.poseKey === 'm4a1') mount = new THREE.Vector3(0, 0.167 - 0.07, -0.25);
    else {
      const bb = new THREE.Box3().setFromObject(gun).applyMatrix4(rootInv);
      mount = new THREE.Vector3(0, bb.max.y - 0.01, rig.sidearm ? 0.2 : -0.25);
    }
    // Rail contact offsets (steel-tide constants): micro 0.070, holo 0.092, scope 0.084.
    const contact = { reddot: 0.07, holo: 0.092, acog: 0.084, sniper: 0.084 }[opticId];
    const osc = rig.sidearm ? 0.6 : rig.tune.opticScale;
    optic.position.copy(mount);
    optic.position.y += contact * osc;
    if (opticId === 'sniper' && !realSniper) optic.scale.set(1.3, 1.3, 1.5);
    optic.scale.multiplyScalar(osc);
    if (rig.tune.rail) {
      const { base, lift } = opticBase(opticId, contact, rig.stats.model);
      optic.position.y += lift * osc;
      rig.glassLift = lift * osc * rig.scale;
      optic.add(base);
    }
    gun.add(optic);
    gun.updateMatrixWorld(true);
    const reticleAnchor = find(optic, prefix + 'ReticleAnchor');
    const frontAp = find(optic, prefix + 'FrontApertureAnchor');
    const rearAp = find(optic, prefix + 'RearApertureAnchor');
    const point = toRoot(reticleAnchor);
    const info = { point, front: toRoot(frontAp), type: opticId, frontAp, rearAp, optic, scope: opticId === 'acog' };
    if (opticId === 'reddot' || opticId === 'holo') {
      // Opening extents in the artwork's local space. The parent already
      // applies the model scale, including on the smaller view rigs.
      const radius = opticId === 'reddot' ? 0.030 : 0.033;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(radius, 24), new THREE.MeshPhysicalMaterial({
        color: 0x6688aa, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.12, envMapIntensity: 2, depthWrite: false,
      }));
      lens.material.defines.USE_UV = '';
      lens.material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, this.flashUniforms);
        shader.fragmentShader = lowerGlass + '\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>',
          'if (totalEmissiveRadiance.r > 0.0) totalEmissiveRadiance *= lowerGlass(vUv * 2.0 - 1.0);');
      };
      lens.position.copy(frontAp.position);
      frontAp.parent.add(lens);
      info.glass = lens;
      rig.owned.add(lens.geometry).add(lens.material);
      if (opticId === 'reddot') {
        // The far pane is mostly occluded at rest. Reflect the sky on
        // the circular opening facing the camera, leaving the clear pane in place.
        const rest = new THREE.Mesh(lens.geometry, this.restGlassMat);
        rest.position.copy(rearAp.position);
        rest.scale.setScalar(1.02); // Tuck the 24 straight edges under the rounded rim.
        rest.renderOrder = 1;
        rearAp.parent.add(rest);
        info.restGlass = rest;
      }

      // Use the very same silhouette for both layers. Opaque mesh and world
      // depth still occlude the artwork, even during an interrupted zoom.
      const ret = new THREE.Mesh(lens.geometry, new THREE.MeshBasicMaterial({
        map: reticleTex(opticId === 'reddot' ? 'dot' : 'holo', '#ff2416'),
        transparent: true, depthTest: true, depthWrite: false, toneMapped: false,
        color: new THREE.Color(1.9, 0.34, 0.3),
      }));
      ret.renderOrder = 30;
      ret.frustumCulled = false;
      ret.visible = false;
      this.viewCam.add(ret);
      info.reticle = ret;
      rig.owned.add(ret.material).add(ret.material.map);
      info.reticleAnchor = reticleAnchor;
      info.reticleAngle = opticId === 'reddot' ? 0.028 : 0.075;
    } else if (opticId === 'acog') {
      // Picture-in-picture lens at the rear aperture.
      const r = (srcNode.userData.lensRadius ?? 0.034) * osc; // fills the eyepiece bore
      const lens = new THREE.Mesh(new THREE.CircleGeometry(r, 48), this.scopeLensMat);
      rig.owned.add(lens.geometry);
      lens.position.copy(rearAp.position).add(new THREE.Vector3(0, 0, -0.006));
      rearAp.parent.add(lens);
      info.lens = lens;
      info.lensRadius = r * (opticId === 'sniper' ? 1.3 : 1);
    } else if (opticId === 'sniper') {
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 40), this.scopeLensMat);
      rig.owned.add(lens.geometry);
      lens.position.copy(rearAp.position);
      rearAp.parent.add(lens);
      info.overlay = true;
      info.eyepiece = lens;
    }
    return info;
  }

  /** Port of AlignAuthoredArmsToWeapon: rigid mount of authored arm pose onto the firing grip. */
  _alignStaticArms(rig) {
    const arms = rig.arms;
    const right = find(arms, 'RightArm'), left = find(arms, 'LeftArm');
    right.position.set(0, 0, 0); left.position.set(0, 0, 0);
    arms.position.set(0, 0, 0); arms.quaternion.identity(); arms.scale.setScalar(1);
    arms.updateMatrixWorld(true);
    const gripFrame = find(arms, 'RightGripFrame');
    const gripInArms = relMatrix(gripFrame, arms);
    const presScale = rig.sidearm ? 0.64 : 0.72;
    const inherited = rig.scale;
    const pres = new THREE.Matrix4().makeRotationY(Math.PI);
    if (rig.sidearm) pres.premultiply(new THREE.Matrix4().makeRotationX(0.3));
    const target = pres.clone().scale(new THREE.Vector3().setScalar(presScale / inherited)).setPosition(V(rig.pose.primary));
    const armsM = target.multiply(gripInArms.clone().invert());
    armsM.decompose(arms.position, arms.quaternion, arms.scale);
    arms.updateMatrixWorld(true);
    // Support arm translation onto the support grip.
    const supportInArms = V(rig.pose.support).applyMatrix4(arms.matrix.clone().invert());
    const leftGrip = find(arms, 'LeftGripFrame');
    const lgInArms = new THREE.Vector3().setFromMatrixPosition(relMatrix(leftGrip, arms));
    left.position.add(supportInArms.sub(lgInArms));
    rig.leftArmHome = left.position.clone();
  }

  /** Port of AlignAnimatedReloadArmsToWeapon. */
  _alignReloadArms(rig) {
    const arms = this.reloadArms;
    arms.position.set(0, 0, 0); arms.quaternion.identity(); arms.scale.setScalar(1);
    arms.updateMatrixWorld(true);
    // WeaponRoot node inside the GLB carries the 0.015 cm→m scale; measure grip relative to gltf scene.
    const grip = relMatrix(this.reloadGrip, arms);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    grip.decompose(pos, q, sc);
    const sidearm = rig.sidearm;
    // FP rigs show real-size guns (the steel-tide set was ~1.36x), so the donor clip is scaled to match.
    const presScale = (rig.poseKey === 'scarl' ? 0.8 : rig.poseKey === 'awm' ? 0.75 : sidearm ? 0.64 : 0.72) * (rig.fp ? rig.tune.donorScale ?? 0.74 : 1);
    const pres = new THREE.Matrix4().makeRotationY(Math.PI);
    if (sidearm) pres.premultiply(new THREE.Matrix4().makeRotationX(0.3));
    const basis = pres.multiply(new THREE.Matrix4().makeRotationFromQuaternion(q).invert());
    basis.scale(new THREE.Vector3().setScalar(presScale / rig.scale));
    const origin = V(rig.pose.primary).sub(pos.clone().applyMatrix4(basis));
    basis.setPosition(origin);
    basis.decompose(arms.position, arms.quaternion, arms.scale);
  }

  // ------------------------------------------------------------------ switching
  /**
   * Holster (lower-out) the current weapon, then call `onDone` (the caller swaps weapons there and
   * the new one plays its draw via setWeapon → equip). `holstering` is true while it is pending.
   */
  holster(onDone, dur = HOLSTER_TIME) {
    if (!this.rig) { onDone(); return; }
    this._holster = { t: 0, dur, onDone, fromReload: !!this.reloading };
  }

  get holstering() { return !!this._holster; }
  get returningToSlot() { return !!this._holster?.reverse; }

  get wallBlocked() { return this.wall.blocked; }
  get wallDistance() { return this.wall.distance; }

  checkWall(player) {
    return !!this.rig && this.wall.check(player, this.rig.wall.reach);
  }

  reverseHolster(reverse) {
    if (this._holster) this._holster.reverse = reverse;
  }

  setWeapon(weapon, spawning = false) {
    // A respawn can reuse this very rig before a throw or flash has faded.
    if (spawning) {
      this.wall.reset();
      this.wallBlend = 0;
      this.throwPhase = null;
      this.throwU = this.throwK = this._throwBlend = 0;
      this.reloadBlend = this.slideT = this.equipT = 0;
      this.flash.reset();
    }
    this._holster = null; this.holsterK = 0;
    this._scopeFresh = false;
    this.scopeLensMat.uniforms.fade.value = 0;
    this._inspectPose.fill(0);
    this._inspectWeight = this._inspectFromWeight = 0;
    this.inspectT = this.inspK = this._inspectLeft = 0;
    this._inspecting = false;
    this.rise.reset(); this.push.reset(); this.drift.reset(); this.flip.reset();
    this.zoomLift.reset();
    this.zoomPulse = 0;
    const replacing = this.rig?.weapon !== weapon;
    const rig = this.getRig(weapon);
    if (this.rig === rig) {
      if (replacing) this.equipT = 0;
      return;
    }
    if (this.rig) {
      this.holder.remove(this.rig.root);
      if (this.rig.aim.reticle) this.rig.aim.reticle.visible = false;
    }
    this.rig = rig;
    rig.root.visible = false; // A paused resize can draw before the first pose update.
    this.holder.add(rig.root);
    this.flash.reset();
    rig.root.add(this.flash);
    rig.root.add(this.beam);
    this.equipT = 0;
    this.endReload(rig);
  }

  invalidate(weaponId, replacement) {
    const keep = replacement?.id === weaponId ? rigKey(replacement) : null;
    for (const [k, r] of this.rigs) if (r.weapon.id === weaponId && k !== keep) {
      r.aim.reticle?.removeFromParent();
      // These move between roots. A detached root must not stay alive through
      // a hidden effect or keep ownership of a shared attachment.
      for (const part of [this.flash, this.beam, this.reloadArms, this.shell]) {
        if (part?.parent === r.root) part.removeFromParent();
      }
      this.rigs.delete(k);
      if (this._shadowRig === r) this._shadowRig = null;
      if (this.rig === r) { this.holder.remove(r.root); this.rig = null; }
      for (const resource of r.owned) resource.dispose();
    }
  }

  // ------------------------------------------------------------------ events
  onFire(shot) {
    const rig = this.rig; if (!rig) return;
    // Use a continuous response about the grip. The visual layers follow the
    // existing game impulse, without restarting a camera-space clip mid-motion.
    const s = rig.stats;
    const scale = Math.sqrt(s.kick) * (this.game.settings.reduceMotion ? 0.5 : 1);
    const k = scale * (1 - this.adsBlend * 0.70);
    const lift = rig.sidearm || this.game.settings.reduceMotion ? k : scale * (1.14 - this.adsBlend * 0.73);
    const total = Math.abs(shot?.pitch || 0) + Math.abs(shot?.yaw || 0);
    const side = total > 0 ? shot.yaw / total : 0;
    if (rig.sidearm) {
      // Snap the wrist: a hard flip that peaks in two frames and is back within ~160 ms (SidearmKick.js).
      // `scale` already halves both under Reduce Motion. The .45 kicks harder, but within the per-frame step
      // budget at the hip (tools/qa/kick_motion.mjs).
      const aim = this.adsBlend, hard = Math.min(scale, KICK.maxScale);
      this.flip.add(hard * (KICK.flip[0] + (KICK.flip[1] - KICK.flip[0]) * aim));
      this.push.add(hard * (KICK.push[0] + (KICK.push[1] - KICK.push[0]) * aim));
    } else {
      this.rise.add(lift * 1.65);
      this.push.add(scale * (1 - this.adsBlend * 0.42) * 1.85);
    }
    // Camera-space lift of the whole aimed pose. A handgun's aimed snap comes mostly from the flip about the grip
    // (the front sight jumps clear of the notch), so it keeps only part of this lift (KICK.aimedLift).
    if (!this.game.settings.reduceMotion && this.adsBlend) this.zoomLift.add(scale * this.adsBlend * (rig.sidearm ? KICK.aimedLift : 1));
    this.drift.add(side * k);
    if (!s.suppressed) {
      const fl = clamp(s.flash ?? 1, 0.55, 1.5);
      // A handgun's flash is a short, very hot pop (SidearmKick.FLASH); long guns keep the default pulse.
      this.flash.start(fl * (rig.sidearm ? SIDEARM_FLASH.size : 1) * (s.pellets > 1 ? 1.35 : 1),
        this.game.settings.reduceMotion ? 0 : this.adsBlend, !!rig.aim.glass, s.att.muzzle, rig.sidearm ? SIDEARM_FLASH : null);
    }
    // Slide / bolt carrier cycles. A pistol slide slams back within the first frame and runs home in ~55 ms.
    if (rig.charging && (rig.sidearm || s.closedBolt)) this.slideT = rig.sidearm ? SLIDE.cycle : 0.06;
  }

  startReload(rig = this.rig, type) {
    if (!rig) return;
    this.reloading = { type, progress: 0, exit: 0, fade: 0 };
    rig.grabbed = null;
  }

  endReload(rig = this.rig) {
    this.reloading = null;
    if (!rig) return;
    if (this.reloadArms) {
      this.reloadArms.visible = false;
      // Three updates every bone under an invisible root. Keep the donor
      // attached for static fallback warmup, otherwise only while in use.
      if (this.models.armsRifle || this.models.armsPistol) {
        if (this.reloadArms.parent !== rig.root) rig.root.add(this.reloadArms);
      } else this.reloadArms.removeFromParent();
    }
    if (rig?.fp) { rig.fp.setLeft(rig.root, null); rig.fpA0 = null; }
    if (rig.leftArm) rig.leftArm.visible = true;
    if (rig.magazine && rig.magHome) { rig.magazine.position.copy(rig.magHome.p); rig.magazine.quaternion.copy(rig.magHome.q); rig.magazine.visible = true; }
    if (rig.magGeo?.insert) rig.magGeo.insert.visible = false;
    if (rig.spare) rig.spare.visible = false;
  }

  // The game can cancel a reload immediately. Continue the outgoing animation
  // underneath the live holster / movement pose until its contribution reaches zero.
  _reloadPose(rig, w, dt, authored) {
    if (w.state === 'reload' && !rig.stats.tube) {
      if (!this.reloading || this.reloading.exit) this.startReload(rig, w.reloadType);
      const pose = this.reloading;
      pose.type = w.reloadType;
      pose.duration = w.stateDur;
      pose.progress = clamp(w.stateTime / w.stateDur, 0, 1);
    } else if (this.reloading) {
      const pose = this.reloading;
      if (authored && pose.duration && !this.game.paused) {
        // The high reach turns past a half rotation relative to the resting
        // hand. Blending a moving sample across that boundary reverses the
        // quaternion interpolation. Leave from the last displayed pose.
        if (!pose.exit && this._holster?.fromReload && rig.contactPose?.highReach) {
          pose.highExit = this._fingerL?.contact || 0;
        }
        if (!pose.exit) pose.unwind = !!(this._fingerL?.contact && rig.contactPose?.arm?.unwind);
        if (!pose.highExit) pose.progress = Math.min(1, pose.progress + dt / pose.duration);
        pose.exit = Math.min(1, pose.exit + dt / (this._holster?.dur ?? HOLSTER_TIME));
        // Lower a close-up primary before bringing its support hand back to the grip.
        const lower = this._holster?.fromReload && !rig.sidearm;
        pose.fade = pose.highExit || pose.unwind ? THREE.MathUtils.lerp(smoothstep(pose.exit), pose.exit, 0.4)
          : smoothstep(lower ? pose.exit * pose.exit : pose.exit);
      }
      // Restore props before the normal grip is solved, including the first frame back at ADS.
      if (!authored || !pose.duration || pose.progress >= 1 || pose.exit >= 1) this.endReload(rig);
    }
    return this.reloading;
  }

  // ------------------------------------------------------------------ update
  prepareBody() {
    // Full-body awareness (legs/torso under the camera + full player shadow), Medium quality and up.
    const bodyEnabled = (this.game.settings?.quality ?? 2) >= 1;
    const template = this.game.charTemplate;
    if (bodyEnabled && !this.body && template && template !== this._bodyTemplate) {
      // A failed rig clone can be expensive. Retry with a replacement template.
      this._bodyTemplate = template;
      try { this.body = new PlayerBody(this.game); } catch (e) { console.warn('player body:', e?.message ?? e); }
    }
    return bodyEnabled;
  }

  /**
   * ctx: { weapon, player, mouse:{x,y}, dt, adsT, sprint, reloadProgress, reloadType, fpcam, aimDir }
   */
  update(dt, ctx) {
    const bodyEnabled = this.prepareBody();
    if (this.body) {
      if (bodyEnabled) this.body.update(dt);
      else this.body.ch.root.visible = false; // keep the rig cached for a live preset change
    }
    // Unarmed exploration still animates the player's legs and shadow.
    if (!this.rig || !ctx.weapon) return;
    this._presented = this.game.renderer.renderer.info.render.frame !== this._offFrame; // see _updateLighting
    this.time += dt;
    this._updateRig(dt, ctx);
  }

  _updateRig(dt, ctx) {
    const rig = this.rig;
    rig.root.scale.setScalar(rig.scale);
    const w = ctx.weapon, p = ctx.player;
    const s = rig.stats;
    // Authored camera-space animation for the rifle family. Sidearms use their own pose keys.
    const tpl = rig.fp && !rig.sidearm && this.models.tplAnims && !window.__vmProcAnims ? this.models.tplAnims : null;
    const tplReload = tpl && !s.tube;
    const pistolAuth = rig.fp && rig.sidearm && !window.__vmProcAnims;
    // A hand-only clip also contributes a model transform until the pose fades out.
    const donorHand = rig.tune.donorReach && rig.fpA0;
    const pose = this._reloadPose(rig, w, dt, (tplReload || pistolAuth) && (rig.magazine || donorHand));

    // Blends.
    this.adsBlend = w.adsT;
    const adsE = easeInOutSine(this.adsBlend);
    this.wallBlend = this.wall.update(dt);
    const lower = this.wallBlend * (1 - adsE);
    // Keep velocity through short presses and reversals. Settle back sooner on quicker draws.
    const sprint = p.sprinting && w.state !== 'reload';
    this.sprintCarry.target = sprint ? 1 : 0;
    const settleTime = w.adsT > 0 ? s.ads : s.sprintToFire;
    // Ease into the tucked carry; sprint-to-fire still sets the way out.
    this.sprintCarry.k = sprint ? 13 * 13 : clamp(3.2 / settleTime, 18, 32) ** 2;
    this.sprintBlend = this.sprintCarry.update(dt);
    this.sprintLift.target = sprint && p.tacSprint ? 1 : 0;
    const tactical = this.sprintLift.update(dt);
    const sb = smoothstep(this.sprintBlend);
    this.slideBlend = damp(this.slideBlend, p.sliding ? 1 : 0, 10, dt);
    this.mantleBlend = damp(this.mantleBlend, p.mantle ? 1 : 0, 12, dt);
    this.equipT = Math.min(1, this.equipT + dt / Math.max(0.2, s.equip));
    if (this._holster && !this.game.paused) {
      const hs = this._holster;
      hs.t = Math.max(0, hs.t + (hs.reverse ? -dt : dt));
      this.holsterK = clamp(hs.t / hs.dur, 0, 1);
      // A quick reversal can bring the root up before the hand and prop are back.
      // Keep the switch pending until the grip is restored, without pausing the camera.
      if (hs.reverse ? hs.t <= 0 && !(hs.fromReload && pose) : hs.t >= hs.dur) {
        this._holster = null;
        this.holsterK = 0;
        hs.onDone(!!hs.reverse);
        // Render the incoming rig at equip time zero on this very frame.
        // Otherwise a fresh rig flashes its bind pose, or a reused rig its last pose.
        if (this.rig !== rig) return this._updateRig(0, { ...ctx, weapon: this.game.currentWeapon });
      }
    }
    const reloading = w.state === 'reload';
    this.reloadBlend = damp(this.reloadBlend, reloading ? 1 : 0, 9, dt);
    const prone = smoothstep(clamp(p.proneAmount ?? (p.prone ? 1 : 0), 0, 1));
    const brace = prone * (1 - adsE) * (1 - smoothstep(this.reloadBlend));
    this.inspectT = w.state === 'inspect' ? Math.min(1, w.stateTime / w.stateDur) : 0;
    this.meleeT = w.state === 'melee' ? w.stateTime / w.stateDur : 0;

    // Glass close to the eye magnifies even a small offset during a turn.
    // Fade mouse sway through zoom without changing the footstep rhythm.
    const nearGlass = rig.aim.lens || rig.aim.overlay;
    const swayK = (nearGlass ? 0.19 : 0.36) * (1 - adsE * 0.94) * (this.game.settings.reduceMotion ? 0.45 : 1);
    // Convert mouse travel to counts per 60 Hz frame before limiting sway.
    const to60Hz = dt > 0 ? 1 / (60 * dt) : 0;
    const mx = clamp(ctx.mouse.x * to60Hz, -40, 40) * swayK, my = clamp(ctx.mouse.y * to60Hz, -40, 40) * swayK;
    this.swayRot.target.set(-my * 0.0016, -mx * 0.0016, -mx * 0.0012);
    this.swayPos.target.set(-mx * 0.0004, my * 0.0003, 0);
    // Movement lag/tilt.
    const right = p.right(_v), fwd = p.forward(_pv);
    const lat = p.velocity.dot(right), lon = p.velocity.dot(fwd);
    this.swayRot.target.z += -lat * 0.006 * (1 - adsE * 0.7);
    this.swayPos.target.x += -lat * 0.0018 * (1 - adsE);
    this.swayPos.target.z += -lon * 0.0016 * (1 - adsE);
    // Vertical velocity lag only in the air: a grounded player carries a constant -2 m/s ground-stick velocity, which
    // lifted every sight picture 4 mm off the eye line.
    if (!p.grounded) this.swayPos.target.y += -p.velocity.y * 0.002;
    this.swayRot.update(dt); this.swayPos.update(dt);
    this.rise.update(dt); this.push.update(dt); this.drift.update(dt); this.flip.update(dt);
    this.zoomLift.update(dt);
    this.zoomPulse = this.zoomLift.x && !this.game.settings.reduceMotion ? adsE * Math.tanh(1.1 * this.zoomLift.x) : 0;
    this.landY.update(dt);

    // Fade the procedural walk just like the authored one. Both share the sprint cycle below.
    const ph = ctx.fpcam.bobPhase, ba = ctx.fpcam.bobAmount * (1 - adsE * 0.9) * (tpl ? 0 : 1 - brace) * (1 - sb);
    const bobX = Math.sin(ph) * 0.012 * ba;
    const bobY = -Math.abs(Math.cos(ph)) * 0.01 * ba;
    const bobRot = Math.sin(ph) * 0.02 * ba;
    // Idle breathing.
    const breath = tpl ? 0 : Math.sin(this.time * 1.6) * 0.0015 * (1 - adsE * 0.7);
    const breathR = tpl ? 0 : Math.sin(this.time * 0.8) * 0.004 * (1 - adsE * 0.8);

    // ---- Root pose ----
    // hipPush (FP_TUNE): scales the hip pose about the eye. The gun keeps its place on screen but sits further out,
    // so it reads smaller (framing is purely angular, docs/FP_FRAMING.md).
    // The widest view already fits the longer models. Bring them back within
    // arm's reach using the configured FOV so zoom doesn't shift the anchor.
    let push = window.__vmHipPush ?? rig.tune.hipPush ?? 1;
    if (rig.tune.hipPushWide && window.__vmHipPush == null) {
      const wide = clamp(((this.game.settings.viewmodelFov ?? 52) - 52) / 18, 0, 1);
      push = THREE.MathUtils.lerp(push, rig.tune.hipPushWide, wide);
    }
    const pos = _posePos.copy(rig.hip).multiplyScalar(push);
    if (rig.hipSight) {
      // gunScale: put the sight back on the ray it had at true size, gunBack (FP_TUNE) times as far out. hipAim
      // (FP_TUNE, % of a 16:9 frame at the default 52 deg) moves that ray: the camera-space framing of the
      // gameplay references (docs/FP_FRAMING.md), so it holds across foreground FOVs like the authored pose.
      const baseBack = window.__vmGunBack?.[rig.poseKey] ?? rig.tune.gunBack ?? 1;
      // inspectBack (FP_TUNE): a long receiver turned side-on needs more depth than its hip carry. Eased over the
      // first and last third of the inspection so the depth change stays slower than the turn itself.
      const inspectBack = window.__vmInspectBack?.[rig.poseKey] ?? rig.tune.inspectBack ?? baseBack;
      const depthBlend = Math.min(this._inspectWeight ?? 0, this.inspectT ? smoothstep(Math.min(1, 3 * Math.min(this.inspectT, 1 - this.inspectT))) : 0);
      const back = THREE.MathUtils.lerp(baseBack, inspectBack, depthBlend);
      const aim = window.__vmHipAim?.[rig.poseKey] ?? rig.tune.hipAim;
      if (aim) {
        const depth = -(pos.z + rig.hipSight.z) * back;
        pos.set((aim[0] / 50 - 1) * HIP_TAN * 16 / 9, (1 - aim[1] / 50) * HIP_TAN, -1).multiplyScalar(depth)
          .addScaledVector(rig.hipSight, -rig.gunScale);
      } else pos.multiplyScalar(back).addScaledVector(rig.hipSight, back - rig.gunScale);
    }
    pos.lerp(rig.ads, adsE);
    const rot = _poseRot.set(
      rig.hipRot.x + (rig.adsRot.x - rig.hipRot.x) * adsE,
      rig.hipRot.y + (rig.adsRot.y - rig.hipRot.y) * adsE,
      rig.hipRot.z + (rig.adsRot.z - rig.hipRot.z) * adsE);
    // Slide / mantle: lower and roll.
    pos.y -= 0.05 * this.slideBlend + 0.18 * this.mantleBlend;
    rot.z += 0.22 * this.slideBlend + 0.25 * this.mantleBlend;
    rot.x -= 0.5 * this.mantleBlend;
    // Reload offset: bring gun in & roll toward the support hand.
    const rb = smoothstep(this.reloadBlend) * (tplReload || (rig.fp && rig.sidearm && !window.__vmProcAnims) ? 0 : 1);
    {
      const rp = rig.tune.reloadPos, rr = rig.tune.reloadRot;
      pos.x += rp[0] * rb; pos.y += rp[1] * rb; pos.z += rp[2] * rb;
      rot.x += rr[0] * rb; rot.y += rr[1] * rb; rot.z += rr[2] * rb;
    }
    // Bolt/pump cycle.
    if (w.state === 'bolt') {
      // Bolt cycle: lift (0–.18) → run back (.18–.45) → drive home (.45–.7) → lock down (.7–.85).
      const t = clamp(w.stateTime / w.stateDur, 0, 1);
      const k = Math.sin(t * Math.PI) ** 2 * (1 - 0.96 * adsE);
      rot.z += 0.22 * k; rot.x += 0.07 * k; rot.y -= 0.05 * k; pos.y -= 0.025 * k; pos.x -= 0.015 * k;
      if (rig.boltPivot) {
        const lift = smoothstep(clamp(t / 0.18, 0, 1)) * (1 - smoothstep(clamp((t - 0.7) / 0.15, 0, 1)));
        const back = smoothstep(clamp((t - 0.18) / 0.27, 0, 1)) * (1 - smoothstep(clamp((t - 0.45) / 0.25, 0, 1)));
        rig.boltPivot.rotation.z = 1.05 * lift;
        rig.boltPivot.position.z = rig.boltHome.z + 0.16 * back;
      }
    } else if (rig.boltPivot && (rig.boltPivot.rotation.z !== 0 || rig.boltPivot.position.z !== rig.boltHome.z)) {
      rig.boltPivot.rotation.z = 0; rig.boltPivot.position.copy(rig.boltHome);
    }
    // Pump / shell loading: drive the support arm in WeaponRoot space.
    const leftTarget = this._supportArmOffset(rig, w, dt, reloading);
    if (rig.leftArm && leftTarget) rig.leftArm.position.copy(rig.leftArmHome).add(leftTarget);
    else if (rig.leftArm && w.state !== 'reload') rig.leftArm.position.lerp(rig.leftArmHome, 1 - Math.exp(-20 * dt));
    // Pistols at ADS: both hands drop a little under the frame (the template's thumbs-forward hold rides high and the
    // firing hand's knuckles covered the slide at the sight line). FP_TUNE adsHandsDrop: WeaponRoot K-space offset.
    if (rig.fp) {
      const hd = window.__vmHandsDrop || rig.tune.adsHandsDrop;
      rig.fp.object.position.copy(rig.fpBase);
      // (Arm-sized: in true metres it stays the same with the gun drawn larger, gunScale.)
      if (hd) rig.fp.object.position.addScaledVector(_v.set(hd[0], hd[1], hd[2]), adsE / rig.gunScale);
    }
    if (rig.fp) {
      // Support hand: IK to its grip + choreography offset (WeaponRoot space); the pump rides with it.
      rig.fpLeft = rig.fpLeft || new THREE.Vector3();
      // Pistols at ADS: support hand tucked a little lower and inboard under the firing hand (compact two-hand grip
      // that stays under the sight line; FP_TUNE adsSupport, WeaponRoot K-space).
      const ads = !leftTarget && rig.tune.adsSupport && adsE > 0 ? _v.fromArray(rig.tune.adsSupport).multiplyScalar(adsE) : null;
      // Support-hand regrip (FP_TUNE supportGrip {off, rot}: WeaponRoot K-space offset + XYZ deg), applied at hip and
      // ADS: pistols re-seat the authored template hand (thumb up beside the slide) into a cupped grip under the firing hand.
      const sg = window.__vmSupGrip || rig.tune.supportGrip;
      const base = sg && !leftTarget ? _pv.fromArray(sg.off) : null;
      const tgt = leftTarget || (base ? base.add(ads || _v.set(0, 0, 0)) : ads);
      rig.fpLeft.lerp(tgt || _v.set(0, 0, 0), tgt ? 1 : 1 - Math.exp(-20 * dt));
      if (!pose) {
        const rq = sg && !leftTarget ? _q2.setFromEuler(_e.set(sg.rot[0] * DEG, sg.rot[1] * DEG, sg.rot[2] * DEG)) : null;
        const hp = this._hipPole(rig);
        rig.fp.setLeft(rig.root, rig.fpLeft.lengthSq() > 1e-8 || rq ? rig.fpLeft : null, rq, hp && hp.pole, hp ? hp.k : 0);
      }
      if (rig.pump) rig.pump.position.z = rig.pumpHome.z + (w.state === 'pump' ? Math.max(0, rig.fpLeft.z) : 0);
    }
    if (w.state === 'pump') {
      const t = clamp(w.stateTime / w.stateDur, 0, 1);
      const k = Math.sin(t * Math.PI) ** 2 * (1 - 0.85 * adsE);
      pos.z += 0.025 * k; rot.x += 0.05 * k; rot.z += 0.04 * k;
    }
    // Use the compact lowering arc for interrupted reloads too. The template's
    // camera-space sweep would pull the already tilted rig through the camera.
    if (this.holsterK > 0 && (!tpl || this._holster?.fromReload)) {
      const t = this.holsterK;
      // A high reach needs to lower earlier so the sleeve can follow on
      // reversal. Ease into the drop for the slower close-up handoff.
      const leadStart = 0.18 - 0.04 * (pose?.highExit || 0);
      const lead = tpl ? 0.2 * phase(t, [leadStart, 0.4]) * (1 - t) ** 2 : 0;
      // These gloves are already low during the close-up. Start gently so
      // a cancelled animation can finish leaving the frame over several ticks.
      const k = tpl && rig.smgGrip ? t ** 3 * (0.35 + 0.65 * t) : t * t + lead;
      pos.y -= 0.3 * k; pos.x += 0.05 * k; pos.z += 0.04 * k;
      rot.x -= 0.75 * k; rot.z += 0.4 * k; rot.y += 0.15 * k;
    }
    // Grenade: wind up while cooking (game.cook), release + follow-through on throw.
    this._updateThrow(dt);
    this._applyThrowHand(rig);
    if (this.throwK > 0) {
      const k = smoothstep(this.throwK);
      pos.y -= 0.13 * k; pos.x += 0.06 * k; pos.z += 0.05 * k;
      rot.x -= 0.32 * k; rot.z -= 0.25 * k; rot.y -= 0.1 * k;
    }
    // Equip: swing up from the hip with weight — fast rise, slight overshoot, then settle.
    if (!tpl) {
      const e = this.equipT;
      const rise = 1 - Math.pow(1 - e, 3);
      const settle = Math.sin(e * Math.PI * 2.2) * Math.pow(1 - e, 1.5);
      pos.y -= (1 - rise) * 0.32; pos.x += (1 - rise) * 0.06; pos.z += (1 - rise) * 0.05;
      rot.x -= (1 - rise) * 0.85 - settle * 0.05; rot.z += (1 - rise) * 0.45 + settle * 0.04; rot.y += (1 - rise) * 0.2;
    }
    // ADS in/out travels on a slight arc (dip + roll into the shoulder) instead of a straight lerp.
    { const arc = Math.sin(adsE * Math.PI); pos.y -= arc * 0.012; rot.z += arc * 0.05 * (rig.sidearm ? 0.5 : 1); }
    // Inspect: rotate to show the right side then the left.
    if (this.inspectT > 0 && !rig.fp) { // FP rigs: authored keys below (INSPECT_*)
      const t = this.inspectT;
      const a = Math.sin(Math.min(1, t * 2.2) * Math.PI / 2) * (1 - smoothstep(clamp((t - 0.8) / 0.2, 0, 1)));
      const flip = smoothstep(clamp((t - 0.4) / 0.25, 0, 1));
      rot.y += (0.9 - flip * 1.6) * a; rot.z += (0.5 - flip * 0.2) * a; rot.x += 0.25 * a;
      pos.add(new THREE.Vector3(-0.12, 0.06, 0.08).multiplyScalar(a));
    }
    // Melee: stock thrust.
    if (this.meleeT > 0) {
      const t = this.meleeT;
      const k = t < 0.35 ? smoothstep(t / 0.35) : 1 - smoothstep((t - 0.35) / 0.65);
      pos.add(new THREE.Vector3(-0.18, 0.08, -0.25).multiplyScalar(k)); rot.y += 0.9 * k; rot.z -= 0.7 * k;
    }
    // Landing dip + springs.
    pos.y += ctx.fpcam.dip.x * 0.025 + bobY + breath;
    pos.x += bobX;
    // Aimed handguns sit at 0.32 m rather than 0.5 m (FP_TUNE ironRelief), where the same camera-space sway reads
    // 1.56x larger at the sights; scale it by 0.32 / 0.5 so the sight drifts on screen as it did before.
    const swayAds = rig.sidearm ? 1 - adsE * 0.36 : 1;
    pos.addScaledVector(this.swayPos.x, swayAds);
    rot.x += this.swayRot.x.x * swayAds + breathR;
    rot.y += this.swayRot.x.y * swayAds;
    rot.z += this.swayRot.x.z * swayAds + bobRot;
    rig.root.position.copy(pos);
    rig.root.rotation.copy(rot);
    if (tpl) this._applyTemplate(rig, tpl, w, ctx, dt, adsE, sb, tplReload, brace);
    // Roll around the sight itself so leaning never pulls it off the aim point.
    if (p.lean) {
      _k.fill(0);
      _k[5] = -p.lean * (this.game.settings.reduceMotion ? 1.5 : 6);
      this._pivotDelta(rig, _k, rig.aim.point);
    }
    // Sprint carry: the gun comes in to the chest at low ready, muzzle down
    // and canted across the body; pistols turn about the hand. Each footfall
    // drops it hard and it floats back up mid-step, and the torso's twist
    // swings and rolls it once per stride. The template Run clip has a seam,
    // so all rigs use the continuous footstep phase, which reduced motion and
    // leaving the ground scale down.
    const carry = sb * (1 - adsE) * (1 - 0.9 * lower);
    if (carry > 0.0001) {
      const sp = (rig.sidearm ? window.__vmPistolSprint : window.__vmRunAdj) || rig.tune.sprintPose || FP_TUNE.default.sprintPose;
      // Limit projected travel on close scopes. Use the resting depth so this cannot
      // feed back into the motion or amplify the arc during a transition.
      const depth = -rig.hip.z * push - rig.aim.point.z * rig.scale;
      const scale = clamp(depth / 0.27, 0.5, 1);
      // The high carry sits nearer the eye, where the same swing looks larger.
      const high = tactical * carry;
      const gait = carry * ctx.fpcam.bobAmount / 1.6 * (1 - 0.3 * high);
      // Footfalls land at ph = 0 and π. The dip trails each one slightly and
      // its second harmonic makes the landing sharp and the float broad.
      const hit = 2 * ph - 0.5;
      const bounce = Math.cos(hit) + 0.3 * Math.cos(2 * hit);
      const nod = Math.cos(hit - 0.45) + 0.3 * Math.cos(2 * hit - 0.9);
      const swing = Math.sin(ph - 0.5), twist = Math.sin(ph - 1.05);
      for (let i = 0; i < 6; i++) _k[i] = sp[i] * carry;
      // Draw a long gun in along its line to the eye. It grows without
      // leaving its place on screen, as if tucked to the chest. A pistol
      // already rides close to the chest.
      if (!rig.sidearm) {
        const tuck = _sprintPivot.copy(rig.aim.point).multiplyScalar(rig.scale).applyQuaternion(rig.root.quaternion)
          .add(rig.root.position);
        const share = Math.min(window.__vmTuck ?? SPRINT_TUCK, SPRINT_TUCK_MAX / tuck.length());
        tuck.multiplyScalar(-100 * share * carry);
        _k[0] += tuck.x; _k[1] += tuck.y; _k[2] += tuck.z;
      }
      _k[0] += scale * 0.95 * swing * gait;
      _k[1] += scale * (3.2 * high - 0.7 * bounce * gait);
      _k[2] -= scale * 0.35 * bounce * gait;
      _k[3] += 12 * high - 1.6 * nod * gait;
      _k[4] += 1.4 * twist * gait;
      _k[5] -= 7 * high + 2.8 * twist * gait;
      this._pivotDelta(rig, _k, rig.sidearm ? null : rig.aim.point);
    }
    if (brace > 0) {
      // Brace low on the elbows. Alternate weight with the crawl cycle, using the camera's
      // motion-reduced amplitude. Move both hands together and leave the aimed pose unchanged.
      const crawl = brace * clamp(ctx.fpcam.bobAmount * 4, 0, 1);
      const sway = Math.sin(ph) * crawl, lift = Math.sin(2 * ph) * crawl;
      _k[0] = -0.9 * brace + sway;
      _k[1] = -0.7 * brace + 0.65 * lift;
      _k[2] = -2.5 * brace - 0.7 * lift;
      _k[3] = 0.8 * brace - 0.55 * lift;
      _k[4] = -0.7 * sway;
      _k[5] = -4 * brace + 2 * sway;
      this._pivotDelta(rig, _k, rig.sidearm ? null : rig.aim.point);
    }
    // Blend from the currently displayed pose on interruption, including
    // an immediate restart while the previous inspection is still fading.
    if (rig.fp) {
      const inspecting = w.state === 'inspect';
      const pose = this._inspectPose;
      if (inspecting !== this._inspecting) {
        this._inspecting = inspecting;
        this._inspectFrom.set(pose);
        this._inspectFromWeight = this._inspectWeight;
        this._inspectLeft = 1;
      }
      this.inspK = damp(this.inspK || 0, inspecting ? 1 : 0, inspecting ? 40 : 15, dt);
      if (inspecting || this._inspectLeft > 0) {
        // The arms follow the displayed pose, including its outgoing blend
        // if a new action starts partway through the inspection.
        this._inspectWeight = smoothstep(Math.min(1, 8 * Math.min(this.inspectT, 1 - this.inspectT)));
        if (inspecting) sampleInspect(rig, this.inspectT, pose);
        else pose.fill(0);
        if (this._inspectLeft > 0) {
          const duration = !inspecting && w.ctx?.aim ? clamp(s.ads, 0.08, 0.23) : 0.23;
          this._inspectLeft = Math.max(0, this._inspectLeft - dt / duration);
          const previous = smoothstep(this._inspectLeft);
          this._inspectWeight += (this._inspectFromWeight - this._inspectWeight) * previous;
          for (let i = 0; i < 6; i++) pose[i] += (this._inspectFrom[i] - pose[i]) * previous;
        }
        this._pivotDelta(rig, pose, rig.sidearm ? null : rig.aim.point);
      }
    }
    // Compensate for the extra lower frame in a wide vertical projection.
    // Use the same placement through both holds so the arm stays relaxed
    // without a second, faster movement on the way into inspection.
    if (!rig.sidearm && rig.fp && adsE < 1) {
      const halfHeight = 1 / this.viewCam.projectionMatrix.elements[5];
      rig.root.position.y -= (1 - adsE) * clamp(halfHeight - 0.56, 0, rig.poseKey === 'vss' ? 0.25 : 0.3) * 0.31;
      if (this._inspectWeight && this.viewCam.zoom < 1 && (rig.poseKey === 'awm' || rig.poseKey === 'm24')) {
        // The tall-screen projection exposes the elbow of these long poses.
        // Follow only the extra height introduced by portrait framing.
        const extra = halfHeight - Math.max(0.655, halfHeight * this.viewCam.zoom);
        rig.root.position.y -= this._inspectWeight * Math.max(0, extra) * 0.35;
      }
    }
    const offset = carryOffset[rig.poseKey];
    if (offset && rig.fp && adsE < 1) {
      // Taper around the 16:9 composition so a narrow viewport keeps the
      // hand and glass inside its right edge. Zoom always uses its own pose.
      const fov = this.game.settings.viewmodelFov ?? 52;
      const width = this.viewCam.aspect * Math.tan(fov * DEG / 2);
      const room = smoothstep(clamp((width - 0.48) / 0.39, 0, 1));
      const carry = push * (1 - adsE) * (1 - sb) * (1 - smoothstep(this.reloadBlend)) ** 2 * (1 - 0.25 * this._inspectWeight);
      // Move the entire silhouette together. Keep the authored direction
      // and tilt, including the diagonal running from the glove to the rear.
      // Reserve space for the outer edge of the glass during walking bob.
      const narrow = Math.max(0, 0.9 - this.viewCam.aspect);
      // The larger gun (gunScale) needs a little more room for the glass at the right edge of a narrow window.
      const inset = (rig.poseKey === 'vss' ? -0.025 - 0.0026 * Math.max(0, fov - 52) * narrow * (1 - 0.88 * this._inspectWeight) : 0)
        - 0.1 * (rig.gunScale - 1) * narrow;
      rig.root.position.x += carry * THREE.MathUtils.lerp(inset, offset[0], room);
      let vertical = offset[1] * (0.7 + 0.3 * room);
      // Keep the glass at its previous screen height during relaxed carry.
      if (rig.glassLift && push > 0) vertical -= rig.glassLift / push;
      // Leave the gallery visible without moving the world camera. Use
      // the same fade as the normal carry so zoom keeps its exact pose.
      if (this.game.mode?.range && rig.rangeCarryY != null && push > 0) {
        vertical = Math.min(vertical, rig.rangeCarryY / push - rig.hip.y);
      }
      rig.root.position.y += carry * vertical;
      if (offset[2]) rig.root.position.z += carry * room * offset[2];
    }
    if (this.rise.x || this.push.x || this.drift.x || this.flip.x) {
      const side = this.drift.x;
      // Sidearms flip about the wrist (pivot below) with a little roll toward the thumb.
      const rise = this.rise.x + this.flip.x;
      // Small offsets are greatly magnified at the closest zoom surfaces. Aimed handguns keep more of the ride up
      // and back so the hands visibly take the shot (SidearmKick KICK.aimedTravel).
      const travel = 1 - adsE * (rig.aim.lens ? 0.93 : rig.sidearm ? 1 - KICK.aimedTravel : 0.65);
      _k[0] = -0.13 * side * travel; _k[1] = 0.07 * rise * travel; _k[2] = this.push.x * travel;
      // Limit tilt on a clear pane so the projected marker stays inside it.
      _k[3] = rise * (rig.aim.glass ? 1 - 0.32 * adsE : 1);
      const roll = KICK.roll[0] + (KICK.roll[1] - KICK.roll[0]) * adsE;
      _k[4] = 0.55 * side; _k[5] = -0.11 * rise - roll * this.flip.x - 0.38 * side;
      this._pivotDelta(rig, _k, rig.sidearm ? null : rig.aim.point);
      // Carry the complete pose in camera space. At the depth of the glass
      // the lift is bounded to 2.3% of frame height, even through a burst.
      if (this.zoomPulse && !rig.aim.overlay) {
        const anchor = _pv.copy(rig.aim.point).multiplyScalar(rig.scale).applyQuaternion(rig.root.quaternion);
        const depth = Math.max(0, -rig.root.position.z - anchor.z);
        rig.root.position.y += 0.023 * this.zoomPulse * 2 * depth / this.viewCam.projectionMatrix.elements[5];
      }
    }
    // Authored reload gun pose (ReloadChoreo): rifles (template timing) and pistols, pivoting about the firing grip.
    if (pose && (tplReload || pistolAuth)) {
      const u = pose.progress, empty = pose.type === 'empty';
      const keys = rig.sidearm ? (empty ? PISTOL_EMPTY : PISTOL_TAC)
        : empty && this._emptyAction(rig) ? (rig._emptyKeys ||= rifleEmptyKeys(this._emptyAction(rig), rig.tune.rackRoll ?? 12)) : (window.__vmReloadKeys || RIFLE_TAC);
      sampleKeys(keys, u, _k);
      if (rig.sidearm) {
        // Extend the whole pose during the handoff to clear the lower-left HUD at compact sizes.
        const present = phase(u, [0.05, 0.24]) * (1 - phase(u, [0.55, 0.76]));
        _k[0] += 5 * present; _k[1] += 4.5 * present; _k[2] -= 9 * present;
        // Draw the extended hands back to the authored hip depth during the handoff.
        // Keep both gloves inside the foreground band even when aim stays held.
        // Keep the extended index inside the band until the hand has settled.
        const drawIn = phase(u, [0, 0.16]) * (1 - phase(u, [0.59, 0.83]));
        _k[2] += 100 * (rig.hip.z * push - rig.ads.z) * adsE * drawIn;
      }
      if (pose.fade) for (let i = 0; i < 6; i++) _k[i] *= 1 - pose.fade;
      this._pivotDelta(rig, _k);
    }

    // Lower both hands as one. Swing the front down and inward while
    // keeping the rear silhouette in the bottom of the frame. Fade the
    // gesture for actions that already swing the model out of the way.
    if (lower > 0) {
      const action = Math.max(this._inspectWeight, this.reloadBlend, this.mantleBlend, this.throwK || 0, this.holsterK || 0, 1 - this.equipT);
      const k = lower * (1 - 0.8 * action);
      const anchor = _pv.copy(rig.aim.point).multiplyScalar(rig.scale).applyQuaternion(rig.root.quaternion).add(rig.root.position);
      const depth = Math.max(0.12, -anchor.z);
      const halfHeight = depth / this.viewCam.projectionMatrix.elements[5];
      _k[0] = (Math.min(0.105, halfHeight * this.viewCam.aspect * 0.45) - anchor.x) * 80 * k;
      _k[1] = Math.min(0, -halfHeight * (rig.sidearm ? 0.6 : 0.46) - anchor.y) * 90 * k;
      _k[2] = 3.2 * k;
      _k[3] = (rig.sidearm ? -29 : -20) * k;
      _k[4] = (rig.sidearm ? 14 : 25) * k;
      _k[5] = (rig.sidearm ? 17 : 39) * k;
      this._pivotDelta(rig, _k, rig.aim.point);
    }

    // Slide / bolt carrier.
    if (rig.charging && w.state !== 'bolt') {
      this.slideT = Math.max(0, (this.slideT || 0) - dt);
      const lockBack = rig.sidearm && w.ammo === 0 && w.state !== 'reload';
      const T = rig.sidearm ? SLIDE.cycle : 0.06, u = 1 - this.slideT / T;
      const cycle = this.slideT <= 0 ? 0 : rig.sidearm ? slideStroke(u) : Math.sin(u * Math.PI);
      // Empty: the last shot still drives the slide to full travel, then the slide stop catches it.
      const z = rig.sidearm ? Math.max(cycle * SLIDE.travel, lockBack ? SLIDE.lock : 0) : cycle * 0.1;
      rig.charging.position.z = rig.chargingHome.z + z;
    }

    // Fixed-scope rifles: the bolt knob sits right beside the eyepiece and reads as a huge blob in
    // the sight picture; tuck it while fully aimed (it is back for the bolt cycle).
    if (rig.tune.integratedScope && rig.charging) rig.charging.visible = !(w.adsT > 0.8 && w.state !== 'bolt');

    // ---- Reload arms ----
    this._fingerL = null;
    if (pose) {
      const z = rig.charging?.position.z;
      this._updateReload(rig, pose);
      if (pose.fade && rig.magazine) {
        rig.magazine.position.lerp(rig.magHome.p, pose.fade);
        rig.magazine.quaternion.slerp(rig.magHome.q, pose.fade);
        if (rig.charging) rig.charging.position.z += (z - rig.charging.position.z) * pose.fade;
      }
    }
    // ---- Fingers: trigger finger indexed along the frame while sprinting / reloading / inspecting / switching;
    // the support hand closes on a carried magazine and opens for the palm slap.
    if (rig.fp?.setFingers) {
      const idx = Math.max(lower, sb * (1 - adsE), reloading && !s.tube ? smoothstep(this.reloadBlend) : 0, this.inspK || 0, this.holsterK || 0, 1 - smoothstep(clamp(this.equipT * 1.4, 0, 1)));
      this._idxK = damp(this._idxK ?? 0, idx, 14, dt);
      const rth = window.__vmThumbR ?? rig.tune.thumbR ?? 0; // firing-hand thumb tuck (pistols: keep it below the slide)
      rig.fp.setFingers('R', (rig.sidearm ? 0.08 : 0.23) * this._idxK, 0, rth);
      // Resting support-hand fingers (FP_TUNE supportFingers [curl, thumb]; pistols: wrap the firing hand).
      const rest = window.__vmSupFingers || rig.tune.supportFingers;
      const fl = this._fingerL, curl = fl?.curl ?? rest?.[0] ?? 0;
      this._flC = damp(this._flC ?? 0, curl, 16, dt);
      this._flT = damp(this._flT ?? 0, fl?.thumb ?? rest?.[1] ?? 0, 16, dt);
      this._flI = damp(this._flI ?? 0, fl ? -0.6 * curl : curl, 16, dt);
      const weight = 1 - (pose?.fade ?? 0), contact = (fl?.contact ?? 0) * weight;
      if (rig.sidearm) {
        // Let the damped fingers follow the palm all the way home. Otherwise
        // the fingertips keep sliding after the wrist has stopped.
        const k = (fl?.away ?? 0) * weight;
        const bend = rest?.[0] ?? 0;
        rig.fp.setFingers('L', THREE.MathUtils.lerp(bend, this._flI, k),
          THREE.MathUtils.lerp(bend, this._flC, k), THREE.MathUtils.lerp(rest?.[1] ?? 0, this._flT, k));
      } else rig.fp.setFingers('L', this._flI, this._flC, this._flT);
      if (s.tube) applyShellGrip(rig, w);
      else {
        const hold = (fl?.hold ?? 0) * weight;
        poseCarryFingers(rig, hold, contact);
        if (s.id === 'rpk' && !rig.fp.variant) followRaisedPalm(rig.fp, contact);
        // The angled glove rests further around the cuff. Ease its extra
        // twist out as the palm turns inward, leaving the elbow alone.
        if (s.id === 'mp5' && !rig.fp.variant) {
          const reach = hold + contact;
          const cuff = s.att.underbarrel === 'agrip' ? -25.5 * (1 - reach) : 0;
          turnSleeve(rig.fp, 0.60 * reach, cuff);
        }
        if ((s.model === 'ak47' || rig.smgGrip) && fl?.hold > 0 && fl.hold < 1 && !fl.contact) {
          openLongThumb(rig, fl.hold, weight);
        }
      }
      fitSleeves(rig, this.viewCam, this._inspectPose, this._inspectWeight, contact);
    }

    // ---- Muzzle flash ----
    this.hidden = !!(rig.aim.overlay && w.adsT > 0.92);
    this.flash.update(dt, rig.muzzle, adsE, this.hidden, this.game.settings.reduceMotion);

    // Preserve the apparent near plane and the flash's camera-space fill
    // when the foreground needs less depth in a tight corner.
    const depth = this.game.started && p.alive ? this.wall.fit(this.game.renderer.camera, rig, dt) : 1;
    if (depth < 1 && this.flash.visible) {
      this.flash.fill.position.multiplyScalar(depth);
      this.flash.fill.intensity *= depth * depth;
    }
    const near = 0.01 + ((rig.aim.type === 'irons' && rig.tune.adsNear) || 0.06) * adsE - 0.01 * adsE;
    if (Math.abs(this.viewCam.near - near * depth) > 1e-4) {
      this.viewCam.near = near * depth;
      this.viewCam.updateProjectionMatrix();
    }

    // ---- Optic reticle / scope ----
    this._updateOptic(rig, ctx, dt);

    // ---- Laser ----
    this._updateLaser(rig, w, ctx);

    // Hide viewmodel when overlay scope is fully up.
    rig.root.visible = !this.hidden;

    // The clearance pass has placed the hands for the light sample.
    this._updateLighting(ctx, dt);
  }

  /**
   * Authored clip layer (camera-space deltas from the template base pose, composed onto the procedural pose):
   * idle and walk loops with aimed variants, equip and holster.
   */
  _applyTemplate(rig, A, w, ctx, dt, adsE, sb, tplReload, brace = 0) {
    const T = (this._tplT ||= { a: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, b: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, acc: { p: new THREE.Vector3(), q: new THREE.Quaternion() } });
    const acc = T.acc; acc.p.set(0, 0, 0); acc.q.identity();
    const blend = (hip, aim, t, k) => {
      A.gun(hip, t, T.a, k);
      if (aim && adsE > 0) { A.gun(aim, t, T.b, k); T.a.p.lerp(T.b.p, adsE); T.a.q.slerp(T.b.q, adsE); }
      composeDelta(T.a, acc, acc);
    };
    const TAU = Math.PI * 2;
    const stride = ((ctx.fpcam.bobPhase % TAU) + TAU) % TAU / TAU;
    const move = clamp(ctx.fpcam.bobAmount ?? 0, 0, 1) * (1 - brace);
    blend('Idle', 'IdleAimed', this.time, 1);
    if (move > 0.01) blend('Walk', 'WalkAimed', A.at('Walk', stride), move * (1 - sb));
    if (this.equipT < 1) blend('Equip', null, A.at('Equip', this.equipT), 1);
    if (this.holsterK > 0 && !this._holster?.fromReload) blend('Holster', null, A.at('Holster', this.holsterK), 1);
    // root := acc * root (camera space)
    rig.root.position.applyQuaternion(acc.q).add(acc.p);
    rig.root.quaternion.premultiply(acc.q);
  }

  /** Template reload: magazine + support hand follow the retargeted tracks (re-anchored to this gun). */
  _tplReload(rig, A, progress) {
    const R = (this._tplR ||= {
      h: { dg: new THREE.Vector3(), dw: new THREE.Vector3(), w: 0, dq: new THREE.Quaternion() },
      m: { p: new THREE.Vector3(), q: new THREE.Quaternion() },
      p: new THREE.Vector3(), q: new THREE.Quaternion(), magRoot: new THREE.Vector3(),
    });
    const t = A.at('Reload', progress);
    if (!rig.fp.homeL) rig.fp.captureHome(rig.root);
    // Clip metres are gun metres: the template's palm and magazine tracks grow with the drawn gun (gunScale).
    const K = rig.gunScale / rig.scale;
    const { well, parInv } = rig.magHome;
    A.mag(t, R.m);
    if (rig.magWell) {
      // Strip and seat along the well (AK / RPK: rock off and onto the front hook); the template path takes over below.
      R.m.p.multiplyScalar(K);
      followWell(rig.magWell, R.m.p, R.m.q);
      R.m.p.multiplyScalar(1 / K);
    }
    A.handL(t, R.h);
    const p = R.p.copy(rig.fp.homeL.p).addScaledVector(R.h.dg, K);
    p.lerp(_v.copy(well).addScaledVector(R.h.dw, K), R.h.w);
    // Pouch run: far from the gun the template's gun-space path is replaced by a body-fixed belt point (view space),
    // so the hand drops out of the bottom of the frame whatever the reload cant; the magazine moves with the hand.
    // (Gun-space pouch offsets swung "down-left" round to "left and up" with the cant: round 1's left-edge "dark blob".)
    // Use the prop's displacement in clip metres. The wrist has a nonzero offset even at rest and after seating.
    const far = smoothstep(clamp((R.m.p.length() * rig.gunScale - 0.12) / 0.25, 0, 1)); // drawn displacement
    const shift = _pv.set(0, 0, 0);
    if (far > 0) {
      const belt = rig.root.worldToLocal(this.viewCam.localToWorld(_v.fromArray(rig.tune.pouch || POUCH)));
      shift.copy(belt).sub(p).multiplyScalar(far);
      p.add(shift);
    }
    const magRoot = R.magRoot.copy(well).addScaledVector(R.m.p, K).add(shift);
    const q = R.q.copy(R.h.dq).multiply(rig.fp.homeL.q);
    if (rig.vgripCarry) {
      // Keep the returning glove in frame until the final approach. The hand and prop share this arc.
      // Not once the magazine is in the well, so it enters along the well axis.
      const W = rig.magWell, free = W ? smoothstep(clamp((R.m.p.length() * K - W.reach) / W.band, 0, 1)) : 1;
      const lift = phase(progress, [0.4, 0.46]) * (1 - phase(progress, [0.49, 0.54])) * free;
      magRoot.addScaledVector(_v.set(-0.005, 0.165, -0.156), lift);
      if (W) guardWell(W, magRoot.sub(W.pivot)).add(W.pivot);
    }
    // Start turning the wrist before making contact and uncurl over the full
    // return, independent of the clip's much shorter positional handoff.
    const grasp = rig.smgGrip ? 0.118 : 0.105;
    R.h.hold = phase(progress, [0, grasp]) * (1 - phase(progress, [0.625, 0.80]));
    if ((rig.stats.model === 'ak47' || rig.smgGrip) && R.h.hold < 1) {
      // The template reaches this mesh before the wrist finishes turning.
      R.h.w = R.h.hold;
      if (rig.smgGrip) prepareSMGTransfer(rig, p, q, R.h.hold);
      else prepareLongTransfer(rig, p, q, R.h.hold);
    }
    alignCarry(rig, p, q, magRoot, R.m.q, R.h.w, R.h.hold);
    if (far > 0) {
      // The drawn gun (gunScale) swings the pouch run level with the eye below the frame: keep the wrist at least
      // 4 cm in front of the camera plane, moving the magazine with it.
      // Soft limit: eases in from 7 cm, so the wrist cannot step.
      const eye = this.viewCam.worldToLocal(rig.root.localToWorld(_eye.copy(p)));
      const over = eye.z + 0.07;
      if (over > 0) {
        eye.z -= far * (over < 0.06 ? over * over / 0.12 : over - 0.03);
        const moved = rig.root.worldToLocal(this.viewCam.localToWorld(eye));
        magRoot.add(moved).sub(p);
        p.copy(moved);
      }
    }
    rig.magazine.position.copy(magRoot).applyMatrix4(parInv);
    rig.magazine.quaternion.copy(R.m.q).multiply(rig.magHome.q);
    rig.magazine.visible = true;
    if (rig.spare) rig.spare.visible = false;
    return R;
  }

  /** Empty-reload bolt action for this rifle: 'release' (bolt catch), 'rack' (charging handle) or null. */
  _emptyAction(rig) {
    if (rig.tune.emptyAction !== undefined) return rig.tune.emptyAction;
    return rig.charging ? 'release' : null;
  }

  /** root := T(pivot + off) R T(-pivot) * root, k = [x, y, z (cm), pitch, yaw, roll (deg)]; pivot = firing grip or a root-local point. */
  _pivotDelta(rig, k, pivotLocal = null) {
    const q = _q.setFromEuler(_e.set(k[3] * DEG, k[4] * DEG, k[5] * DEG, 'YXZ'));
    const piv = (pivotLocal ? _pv.copy(pivotLocal) : _pv.fromArray(rig.pose.primary)).multiplyScalar(rig.scale).applyQuaternion(rig.root.quaternion).add(rig.root.position);
    rig.root.position.sub(piv).applyQuaternion(q).add(piv).add(_v.set(k[0] / 100, k[1] / 100, k[2] / 100));
    rig.root.quaternion.premultiply(q);
  }

  /**
   * Hip elbow pole (FP_TUNE hipPole: [x, y, z] view-camera space + weight): drops the support elbow under the gun so
   * the forearm rises steeply from the bottom edge (Sandstorm / BF framing) instead of reaching in straight from the
   * bottom-left corner. Returns { pole (world), k } or null.
   */
  _hipPole(rig) {
    const hp = window.__vmHipPole || rig.tune.hipPole;
    if (!hp || !(hp[3] > 0)) return null;
    return { pole: this.viewCam.localToWorld(new THREE.Vector3(hp[0], hp[1], hp[2])), k: hp[3] };
  }

  // Match FPArms.setLeft when the support hand leaves or rejoins the grip.
  _leftGrip(rig) {
    return _grip.copy(rig.fp.homeL.p).add(rig.fp.object.position).sub(rig.fp.base).add(rig.fpLeft);
  }

  /** Support hand IK to a WeaponRoot-space target, with the elbow pole blended in as the hand leaves its grip. */
  _solveLeft(rig, p, q, sleeveDrop = 0, arm = null) {
    const home = this._leftGrip(rig);
    const fade = this.reloading?.fade;
    if (fade) {
      if (!arm?.unwind) p.lerp(home, fade);
      if (this.reloading.highExit && !arm?.unwind) {
        // Pass outside the prop and rejoin from below, as on the full return.
        const h = 1 - fade, arc = 4 * fade * h;
        const mm = 0.001 * (0.58 + 0.42 * smoothstep(this.reloading.highExit)) * rig.gunScale / rig.scale;
        p.x -= mm * arc * (170 - 130 * h * h);
        p.y += mm * (arc * (230 * h - 180 * fade + 40 * arc) - 2200 * h * fade ** 12);
      }
      if (!arm?.unwind) q.slerp(rig.fp.homeL.q, fade);
      sleeveDrop *= 1 - fade;
    }
    const k = smoothstep(clamp((p.distanceTo(home) - 0.06) / 0.2, 0, 1));
    _pole.fromArray(ELBOW_POLE_L);
    if (arm) _pole.lerp(arm.pole, arm.weight);
    const far = this.viewCam.localToWorld(_pole);
    // Shoulder eased back toward the body while the hand is away from its grip (the rigs' shoulders sit ~12 cm in
    // front of the eye, slid toward the handguard at build time, so a bent arm otherwise shows its upper arm).
    const sh = k > 0 || sleeveDrop ? _shoulder.fromArray(SHOULDER_BACK_L).multiplyScalar(k) : null;
    if (sh) {
      sh.y -= sleeveDrop;
      if (arm) sh.addScaledVector(arm.shoulder, arm.weight);
      sh.applyQuaternion(this.viewCam.getWorldQuaternion(_q));
    }
    const hip = this._hipPole(rig);
    if (hip) { rig.fp.setLeftAbs(rig.root, p, q, hip.pole.lerp(far, k), hip.k + (1 - hip.k) * k, sh); return; }
    rig.fp.setLeftAbs(rig.root, p, q, k > 0 ? far : null, k, sh);
  }

  /**
   * Rifle reload: template support-hand / magazine tracks (FPAnims), compressed on an empty reload so the bolt action
   * fits after the seat: the hand reaches the bolt catch (release) or the charging handle (rack), works it, and
   * returns to the handguard.
   */
  _rifleReload(rig, A, u, empty) {
    const act = empty ? this._emptyAction(rig) : null;
    const tplU = act ? Math.min(u * TPL_SEAT / SEAT_E, TPL_SEAT) : u;
    const { p, q, h } = this._tplReload(rig, A, tplU);
    // Carrying a magazine: fingers close round it (template weight 1 = at the magazine well / pouch).
    // Fitted SMG grips blend directly between the two finger poses. Extra
    // damped curl would persist after the palm has returned to its support.
    const carry = rig.smgGrip ? 0 : h.w;
    const curl = (rig.vgripCarry ? 0.08 : 0.35) * carry;
    const thumb = (rig.vgripCarry ? 0.15 : 0.3) * carry;
    this._fingerL = { curl, thumb, hold: h.hold };
    const ch = rig.charging, travel = rig.tune.boltTravel ?? 0.1;
    let contact = null;
    if (act) {
      const ph = BOLT_PHASE[act];
      const reach = phase(u, ph.reach), pull = phase(u, ph.pull), snap = phase(u, ph.snap), back = phase(u, ph.back);
      if (reach > 0) contact = alignContact(rig, p, q, reach, pull, back, act === 'rack' && ch ? travel : 0, this.reloading?.fade);
      if (contact && back && rig.stats.id === 'mp5' && rig.fp.variant) returnToVerticalGrip(rig, p, back);
      if (reach > 0 && !contact) {
        // Both reaches start at SEAT_E. The clip is already held on TPL_SEAT, so p is the
        // seated palm pose without sampling and applying the clip twice more.
        const rack = act === 'rack' && ch;
        const base = rack ? rig.root.worldToLocal(ch.parent.localToWorld(_v.copy(rig.chargingHome))) : p;
        const off = rig.tune.boltHand || (rack ? [0.05, -0.09, 0.08] : [-0.04, 0.1, 0.1]);
        const B = _pv.fromArray(off).add(base);
        if (act === 'rack') B.z += travel * pull * (1 - snap * 0.2); else B.y += 0.025 * Math.sin(pull * Math.PI);
        p.lerp(B, reach).lerp(rig.fp.homeL.p, back);
        q.slerp(rig.fp.homeL.q, back);
      }
      if (ch) {
        // Bolt locked open on the empty gun until released / racked; the rack carries it back with the hand.
        const k = act === 'rack' ? Math.max(pull, 0) * (1 - snap) : 1 - snap;
        ch.position.z = rig.chargingHome.z + travel * k;
      }
      // Fade the seated finger pose into the contact pose, then back to rest.
      const work = reach * (1 - back);
      this._fingerL = { hold: h.hold * (1 - reach), contact: contact ? work : 0,
        curl: (act === 'rack' ? 0.45 : -0.35) * work + curl * (1 - reach), thumb: 0.3 * work + thumb * (1 - reach) };
    }
    const cant = phase(u, [0, 0.1]) * (1 - phase(u, act ? [0.74, 0.88] : [0.68, 0.82]));
    this._solveLeft(rig, p, q, 0.12 * cant, contact?.arm);
  }

  /** Magazine geometry in WeaponRoot space: well (pivot = top centre), unit axis down the magazine, length. */
  _magGeo(rig) {
    const mag = rig.magazine;
    mag.position.copy(rig.magHome.p); mag.quaternion.copy(rig.magHome.q);
    mag.updateWorldMatrix(true, true);
    const toRoot = _m.copy(rig.root.matrixWorld).invert();
    const well = new THREE.Vector3().setFromMatrixPosition(mag.matrixWorld).applyMatrix4(toRoot);
    const bb = new THREE.Box3();
    mag.traverse((o) => { if (o.isMesh && o.visible) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox.clone().applyMatrix4(_m2.copy(toRoot).multiply(o.matrixWorld))); } });
    const bottom = new THREE.Vector3((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2);
    const axis = bottom.clone().sub(well); const len = axis.length(); axis.normalize();
    // A raked magazine leaves along its own line (the bounds' centre would steer it through the front strap).
    if (rig.magWell?.depth > 0.02) axis.copy(rig.magWell.axis);
    const parM = _m2.copy(toRoot).multiply(mag.parent.matrixWorld).clone();
    // The P226 asset exports only the visible base plate. Give the carried prop a body while away
    // from the grip, leaving the original pivot and the seated silhouette untouched.
    let insert = null, carryLen = len;
    if (rig.sidearm && len < 0.03 && !bb.isEmpty()) {
      const size = bb.getSize(new THREE.Vector3());
      const height = size.z * 1.7;
      insert = new THREE.Mesh(new RoundedBoxGeometry(size.x * 0.76, height, size.z * 0.72, 1, 0.005), M('darkSteel'));
      rig.owned.add(insert.geometry);
      insert.position.y = height / 2;
      insert.visible = false;
      mag.add(insert);
      carryLen += height;
    }
    // The palm-to-magazine and belt offsets are arm-sized: shrink them with the arms (gunScale) so the hand keeps
    // its hold and reach on the larger gun.
    const k = 1 / (rig.gunScale ?? 1);
    const wrist = V(rig.tune.palmOff || [0.015, -0.07, 0.24]).multiplyScalar(k).addScaledVector(axis, len);
    // Line the new magazine up just under the well: 15% of its length, 10% with the gun drawn 1.2x (gunScale) so
    // the larger magazine stays off the HUD.
    const below = well.clone().addScaledVector(axis, carryLen * (1.15 - 0.25 * ((rig.gunScale ?? 1) - 1)));
    const belt = V(rig.tune.beltOff || [-0.14, -0.6, 0.32]).multiplyScalar(k).add(rig.fp.homeL.p);
    return { well, axis, len, carryLen, insert, parInv: parM.invert(), wrist, below, belt,
      magP: new THREE.Vector3(), hp: new THREE.Vector3(), q: new THREE.Quaternion() };
  }

  /**
   * Pistol reload (procedural): the magazine drops free, the support hand fetches a new one from the belt, inserts it
   * along the grip axis with a palm slap, and (empty) the slide is released from lock-back.
   */
  _pistolReload(rig, u, empty) {
    if (!rig.fp.homeL) rig.fp.captureHome(rig.root);
    const g = (rig.magGeo ||= this._magGeo(rig));
    const P = PISTOL_PHASE, mag = rig.magazine, home = rig.fp.homeL;
    const { hp, magP, q, belt, below, wrist } = g;
    // Leave and rejoin the current grip. Both arm-root and support-hand offsets
    // change as the player zooms, including while the hand is away.
    const grip = this._leftGrip(rig);
    magP.copy(g.well);
    if (u >= P.drop[0] && u < P.drop[1]) {
      const s = (u - P.drop[0]) / (P.drop[1] - P.drop[0]);
      const travel = g.carryLen * 0.35 * Math.min(1, s * 3) + 1.4 * s * s;
      magP.addScaledVector(g.axis, travel);
      // Drifts sideways only once its top has cleared the grip.
      const W = rig.magWell, clear = W ? Math.min(1, Math.max(0, (travel - W.reach) / W.band)) : 1;
      magP.x -= 0.04 * s * clear * clear * (3 - 2 * clear);
    }
    if (u < P.fetch[1]) hp.copy(grip).lerp(belt, phase(u, P.fetch));
    else if (u < P.bring[1]) {
      hp.copy(belt).lerp(_v.copy(below).add(wrist), phase(u, P.bring));
      magP.copy(hp).sub(wrist);
    } else if (u < P.insert[1]) {
      magP.copy(below).lerp(g.well, phase(u, P.insert));
      hp.copy(magP).add(wrist);
    } else {
      hp.copy(g.well).add(wrist);
      if (u < P.slap[1]) hp.addScaledVector(g.axis, -0.025 * Math.sin(phase(u, P.slap) * Math.PI));
      else hp.lerp(grip, phase(u, P.home));
    }
    mag.visible = u < P.drop[1] || u >= P.bring[0];
    if (g.insert) g.insert.visible = mag.visible && u > P.drop[0] && u < P.insert[1];
    if (mag.visible) { mag.position.copy(magP).applyMatrix4(g.parInv); mag.quaternion.copy(rig.magHome.q); }
    // Palm turns up under the magazine while away from the grip.
    const away = phase(u, [P.fetch[0], P.fetch[0] + 0.08]) * (1 - phase(u, P.home));
    q.setFromAxisAngle(_v.set(0, 0, 1), (rig.tune.palmRoll ?? 0.8) * away).multiply(home.q);
    // Close around the carried body, then open the hand as it seats.
    const grasp = phase(u, [0.24, P.bring[0]]) * (1 - phase(u, [0.49, P.slap[0]]));
    const hold = phase(u, [0.20, P.bring[0]]) * (1 - phase(u, [0.475, 0.61]));
    // During the fetch the visible prop is still falling. Follow the incoming
    // prop at the pouch, so the wrist is continuous when the mesh swaps.
    if (hold) {
      const pivot = u < P.bring[0] ? _pv.copy(hp).sub(wrist) : magP;
      alignCarry(rig, hp, q, pivot, null, grasp, hold);
    }
    // Keep the open end of the sleeve below the frame as the pistol rolls toward the camera.
    const cant = phase(u, [0, 0.09]) * (1 - phase(u, [0.66, 0.82]));
    // Clear the near edge on an interrupted handoff. _solveLeft blends
    // again by (1 - fade), so the arc peaks at 32 mm left, 11 mm toward the camera.
    const fade = this.reloading?.fade ?? 0;
    if (fade && hold) {
      const arc = fade * (1 - fade) * hold / rig.scale; // camera mm: the glove clears the edge by the same reach at any gunScale
      hp.x -= 0.216 * arc;
      hp.z += 0.072 * arc;
    }
    this._solveLeft(rig, hp, q, 0.17 * cant);
    const slap = phase(u, [P.insert[0] + 0.04, P.slap[0]]) * (1 - phase(u, P.home));
    if (away > 0) this._fingerL = { hold, away, curl: 0.12 * away - 0.22 * slap, thumb: 0.4 * away };
    if (rig.charging) rig.charging.position.z = rig.chargingHome.z + (empty ? SLIDE.lock * (1 - phase(u, P.slide)) : 0);
  }

  _updateReload(rig, { progress, type }) {
    const empty = type === 'empty';
    if (rig.fp && !rig.sidearm && this.models.tplAnims && rig.magazine && !window.__vmProcAnims) {
      this._rifleReload(rig, this.models.tplAnims, progress, empty);
      return;
    }
    if (rig.fp && rig.sidearm && rig.magazine && !window.__vmProcAnims) { this._pistolReload(rig, progress, empty); return; }
    const clipName = rig.clipStem ? `reload_${rig.clipStem}_${empty ? 'empty' : 'tactical'}` : null;
    const clip = clipName && this.reloadClips?.get(clipName);
    if (!clip) { this._proceduralReload(rig, progress); return; }
    if (this.reloadArms.parent !== rig.root) rig.root.add(this.reloadArms);
    // Show animated support arm, hide static left arm.
    this.reloadArms.visible = !rig.fp; // FP rigs: the clip only drives the IK target of our own hand
    if (rig.leftArm) rig.leftArm.visible = false;
    // The cropped (forearm-only) mesh reads better with our closer camera for every platform: the
    // long-gun mesh's upper-arm sleeve swings into frame during the mag swap.
    this.reloadMeshes.long.visible = false;
    this.reloadMeshes.side.visible = true;
    if (this.reloadRightArmBone) this.reloadRightArmBone.scale.setScalar(1);
    // When only the donor hand drives the rig, the alignment is constant throughout the clip.
    const handOnly = rig.fp && !rig.magazine;
    if (!handOnly || !rig.fpA0) this._alignReloadArms(rig);
    const action = this.reloadMixer.clipAction(clip);
    if (this._curClip !== clip) {
      this.reloadMixer.stopAllAction();
      action.reset().play();
      action.paused = true;
      this._curClip = clip;
    }
    if (handOnly && !rig.fpA0 && progress > 0) {
      // Measure the initial anchor at frame zero even if a slow frame skipped past it.
      action.time = 0;
      this.reloadMixer.update(0);
      this._fpReloadHand(rig, 0);
    }
    action.time = progress * clip.duration;
    this.reloadMixer.update(0);
    if (handOnly) { this._fpReloadHand(rig, progress); return; }
    this.reloadArms.updateMatrixWorld(true);
    // The authored clips swing the support hand far below the receiver (framed for a lower camera).
    // Compress the hand's excursion around the magazine well so the whole mag swap stays on screen.
    if (rig.magazine && rig.magHome) {
      const hand0 = rig.sidearm ? this.leftPalm : this.leftGripAnchor;
      const rootInv = _m2.copy(rig.root.matrixWorld).invert();
      const hp = hand0.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInv);
      const well = rig.magazine.parent === rig.root ? rig.magHome.p.clone()
        : rig.magHome.p.clone().applyMatrix4(_m.copy(rig.root.matrixWorld).invert().multiply(rig.magazine.parent.matrixWorld));
      const k = rig.tune.reloadReach ?? 0.5;
      this.reloadArms.position.addScaledVector(hp.sub(well), -(1 - k));
    }
    if (this.reloadRightArmBone) this.reloadRightArmBone.scale.setScalar(1e-4);
    this.reloadArms.updateMatrixWorld(true);
    // Magazine follows the support hand between reach→stow (old mag) and acquire→seat (new mag).
    const ph = rig.phases;
    if (rig.fp) this._fpReloadHand(rig, progress);
    const hand = rig.fp ? rig.fp.leftHand : rig.sidearm ? this.leftPalm : this.leftGripAnchor;
    if (!rig.magazine) return;
    const toGun = _m.copy(rig.magazine.parent.matrixWorld).invert();
    const handPos = hand.getWorldPosition(new THREE.Vector3()).applyMatrix4(toGun);
    const handQ = hand.getWorldQuaternion(new THREE.Quaternion());
    const parentQ = rig.magazine.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    const handLocalQ = parentQ.clone().multiply(handQ);
    const carryRemoved = progress >= ph.reach && progress < ph.stow;
    const carryNew = progress >= ph.acquire && progress < ph.seat;
    const gripOffset = (mag, grip) => (grip ? grip.position.clone().applyQuaternion(mag.quaternion).multiply(mag.scale) : new THREE.Vector3());
    if (carryRemoved) {
      if (!rig.grabbed || rig.grabbed.which !== 'old') rig.grabbed = { which: 'old', off: handLocalQ.clone().invert().multiply(rig.magHome.q) };
      rig.magazine.visible = true;
      rig.magazine.quaternion.copy(handLocalQ).multiply(rig.grabbed.off);
      rig.magazine.position.copy(handPos).sub(gripOffset(rig.magazine, rig.magGrip));
      if (rig.spare) rig.spare.visible = false;
    } else if (progress >= ph.stow && progress < ph.acquire) {
      rig.magazine.visible = false;
      if (rig.spare) rig.spare.visible = false;
    } else if (carryNew) {
      // Spare mag: blend orientation toward home as it seats.
      const target = rig.spare && rig.spareGrip ? rig.spare : rig.magazine;
      const tgrip = target === rig.spare ? rig.spareGrip : rig.magGrip;
      const seatK = smoothstep(clamp((progress - ph.acquire) / (ph.seat - ph.acquire), 0, 1));
      if (!rig.grabbed || rig.grabbed.which !== 'new') rig.grabbed = { which: 'new', off: handLocalQ.clone().invert().multiply(rig.magHome.q) };
      const qHand = handLocalQ.clone().multiply(rig.grabbed.off);
      target.visible = true;
      target.quaternion.copy(qHand).slerp(rig.magHome.q, seatK * seatK);
      const p = handPos.clone().sub(gripOffset(target, tgrip));
      target.position.copy(p).lerp(rig.magHome.p, Math.pow(seatK, 4));
      if (target === rig.spare) rig.magazine.visible = false;
    } else {
      // Before reach / after seat: magazine home in the gun.
      if (rig.spare) rig.spare.visible = false;
      rig.magazine.visible = true;
      rig.magazine.position.copy(rig.magHome.p);
      rig.magazine.quaternion.copy(rig.magHome.q);
    }
    // Empty reload: rack charging handle near the end.
    if (empty && rig.charging && progress > ph.seat) {
      const t = clamp((progress - ph.seat) / (ph.action - ph.seat), 0, 1);
      rig.charging.position.z = rig.chargingHome.z + Math.sin(t * Math.PI) * 0.1;
    }
  }

  /**
   * FP rigs: the support hand rigidly follows the reload clip's hand anchor, keeping the offset it had at
   * the start of the reload (so it leaves from and returns to its authored grip).
   */
  _fpReloadHand(rig, u) {
    const anchor = rig.sidearm ? this.leftPalm : this.leftGripAnchor;
    if (!anchor || !rig.fp.ik.L.ok) return;
    anchor.updateWorldMatrix(true, false);
    const rootInv = _m2.copy(rig.root.matrixWorld).invert();
    const A = _m.multiplyMatrices(rootInv, anchor.matrixWorld);
    if (!rig.fpA0) {
      if (!rig.fp.homeL) rig.fp.captureHome(rig.root);
      const home = rig.fp.homeL;
      rig.fpA0 = A.clone().invert().multiply(_m2.compose(home.p, home.q, home.s));
    }
    const p = _pv, q = _q2;
    A.multiply(rig.fpA0).decompose(p, q, _v);
    const reach = rig.tune.donorReach;
    if (reach) {
      // The donor swings well outside the compact rig. Scale translation and rotation
      // about the original glove, then release the clip before its final wide flourish.
      const home = rig.fp.homeL, k = 1 - phase(u, [0.65, 0.86]);
      p.sub(home.p).multiply(_v.fromArray(reach)).multiplyScalar(k).add(home.p);
      // donorAdjust (FP_TUNE, gun mm): the true-size glove on the drawn gun (gunScale) falls short of the mid-clip
      // contact [mid] and lies on the mesh late in the empty clip [late].
      const adjust = rig.tune.donorAdjust;
      if (adjust) {
        const mm = 0.001 * rig.gunScale / rig.scale;
        p.addScaledVector(_v.fromArray(adjust.mid), mm * k * phase(u, [0.1, 0.3]) * (1 - phase(u, [0.43, 0.5])));
        p.addScaledVector(_v.fromArray(adjust.late), mm * phase(u, [0.55, 0.62]) * (1 - phase(u, [0.7, 0.78])));
      }
      // Let the fingertips clear the underside before lifting back into the grip.
      // _solveLeft applies the remaining weight to the position, including this offset.
      const remaining = k * (1 - (this.reloading?.fade ?? 0));
      p.y -= 0.22 * k * (1 - remaining);
      q.slerp(home.q, 1 - reach[3] * k);
      const cant = phase(u, [0, 0.08]) * (1 - phase(u, [0.74, 0.94]));
      this._solveLeft(rig, p, q, 0.04 * cant);
      return;
    }
    rig.fp.setLeftAbs(rig.root, p, q);
  }

  // Fallback (shotgun/no-clip weapons): support arm dips to the magazine/port.
  _proceduralReload(rig, progress) {
    if (rig.fp) { const k = Math.sin(progress * Math.PI); rig.fp.setLeft(rig.root, new THREE.Vector3(0.02, -0.12 * k, 0.25 * k)); return; }
    if (!rig.leftArm) return;
    const k = Math.sin(progress * Math.PI);
    rig.leftArm.position.copy(rig.leftArmHome).add(new THREE.Vector3(0.02, -0.12 * k, 0.25 * k));
  }

  /** Only a confirmed release plays the follow-through, including a tap between frames. */
  releaseThrow() {
    this._startThrow('release', THROW_WIND);
  }

  _startThrow(phase, u) {
    // A second input can interrupt the follow-through or a partial wind-up.
    // Blend from the displayed hand target instead of jumping to a new path key.
    this._throwBlend = 0;
    if (this.throwK > 0 && this._throwTarget && this.throwU !== u) {
      (this._throwFrom ??= new THREE.Vector3()).copy(this._throwTarget);
      this._throwRollFrom = this._throwRoll || 0;
      this._throwBlend = 1;
    }
    this.throwPhase = phase;
    this.throwU = u;
  }

  _updateThrow(dt) {
    if (this.game.cook != null) {
      if (this.throwPhase !== 'wind') this._startThrow('wind', 0);
      this.throwU = Math.min(THROW_WIND, this.throwU + dt / 0.06); // reach the wind-up in ~0.25 s
    } else if (this.throwPhase === 'wind') {
      // Focus loss cleared the hold without a throw. Ease directly back to the grip.
      this.throwPhase = 'recover';
    }
    if (this.throwPhase === 'wind' || this.throwPhase === 'release') {
      this.throwK = Math.min(1, (this.throwK || 0) + dt / 0.15);
    }
    if (this.throwPhase === 'release') {
      this.throwU += dt / 0.045; // release + follow-through ~0.25 s
      if (this.throwU >= THROW_PATH.length - 1) { this.throwPhase = 'recover'; this.throwU = THROW_PATH.length - 1; }
    } else if (this.throwPhase === 'recover' || !this.throwPhase) {
      this.throwK = Math.max(0, (this.throwK || 0) - dt / 0.22);
      if (this.throwK === 0) this.throwPhase = null;
    }
    if (this._throwBlend > 0) this._throwBlend = Math.max(0, this._throwBlend - dt / 0.15);
  }

  /** Left hand follows the throw path (view space → WeaponRoot), blended by throwK. */
  _applyThrowHand(rig) {
    const k = this.throwK || 0;
    const showNade = this.throwPhase === 'wind' && k > 0.3;
    if (this.nade) this.nade.visible = false;
    if (k <= 0 || !rig) return;
    const u = Math.min(THROW_PATH.length - 1, Math.max(0, Number.isFinite(this.throwU) ? this.throwU : 0));
    const vp = this._throwTarget ??= new THREE.Vector3();
    if (u < THROW_WIND) {
      const i = Math.floor(u);
      vp.lerpVectors(THROW_PATH[i], THROW_PATH[i + 1], u - i);
    } else THROW_RELEASE.getPoint((u - THROW_WIND) / (THROW_PATH.length - 1 - THROW_WIND), vp);
    const weight = smoothstep(k);
    let roll = weight * phase(u, [THROW_WIND, 6]) * (1 - phase(u, [6.2, 9]));
    if (this._throwBlend > 0) {
      const blend = smoothstep(this._throwBlend);
      vp.lerp(this._throwFrom, blend);
      roll += (this._throwRollFrom - roll) * blend;
    }
    this._throwRoll = roll;
    const target = rig.root.worldToLocal(this.viewCam.localToWorld(_pv.copy(vp)));
    const off = target.sub(_v.fromArray(rig.pose.support)).multiplyScalar(weight);
    if (rig.fp) {
      // Roll in view space, independent of the tilt of the current rig.
      const turn = _q2.identity().slerp(THROW_TURN, roll);
      const local = _q.copy(rig.root.quaternion).invert().multiply(turn).multiply(rig.root.quaternion);
      rig.fp.setLeft(rig.root, off, local);
    } else if (rig.leftArm) rig.leftArm.position.copy(rig.leftArmHome).add(this._rootToArms(rig, off));
    // Frag in the fingers until release.
    if (!showNade) return;
    if (!this.nade) {
      this.nade = thrownModel(false,true);
      this.viewCam.add(this.nade);
    }
    this.nade.visible = true;
    this.nade.position.copy(vp).add(_v.set(0, 0.015, 0)); // in the fist, where the grip would be
  }

  /** Root-local delta → static-arms LeftArm local delta (arms carry a Y-flip and presentation scale). */
  _rootToArms(rig, v) {
    const par = rig.leftArm.parent;
    const m = relMatrix(par, rig.root, _m2);
    const lin = new THREE.Matrix3().setFromMatrix4(m).invert();
    return v.clone().applyMatrix3(lin);
  }

  /**
   * Support-hand choreography for pump guns (rack and shell-by-shell loading). Returns the LeftArm
   * offset (arms space) or null when the hand should rest on its grip.
   */
  _supportArmOffset(rig, w, dt, reloading) {
    if (!rig.fp && (!rig.leftArm || !rig.arms)) return null;
    const conv = (v) => (rig.fp ? v : this._rootToArms(rig, v));
    if (w.state === 'pump') {
      // Rack: snap back fast, drive forward a touch slower.
      const t = clamp(w.stateTime / w.stateDur, 0, 1);
      const back = t < 0.45 ? smoothstep(t / 0.45) : 1 - smoothstep((t - 0.45) / 0.45);
      this._hideShell();
      return conv(new THREE.Vector3(0, -0.01, rig.tune.pumpStroke ?? 0.17).multiplyScalar(back));
    }
    if (reloading && rig.stats.tube) {
      const sup = V(rig.pose.support);
      // The small prop and the glove share an arc around the near side of the body.
      const t = clamp(w.stateTime / w.stateDur, 0, 1);
      const port = V(rig.tune.shellPort || [0, -0.36, -0.12]);
      const belt = V(rig.tune.shellBelt || [0.12, -0.75, 0.15]);
      const via = port.clone().add(new THREE.Vector3(-0.18, 0.012, -0.16));
      port.add(new THREE.Vector3(-0.084, -0.048, -0.062));
      let p;
      if (t < 0.3) p = sup.clone().lerp(belt, phase(t, [0, 0.3]));
      else if (t < 0.54) p = belt.lerp(via, phase(t, [0.3, 0.54]));
      else if (t < 0.8) p = via.lerp(port, phase(t, [0.54, 0.76]));
      else p = port.lerp(sup, phase(t, [0.8, 1]));
      // Sweep down slightly on the return so the fingertips clear the body.
      if (t > 0.8) p.y -= 0.135 * Math.sin(phase(t, [0.8, 1]) * Math.PI);
      const carry = t >= 0.22 && t < 0.78 && w.ammo < rig.stats.mag;
      // Slide out along the fingertips before releasing the prop.
      const insert = phase(t, [0.65, 0.75]), release = phase(t, [0.737, 0.777]);
      this._showShell(rig, carry ? p.clone().add(new THREE.Vector3(0.002 + 0.11 * release, 0.035 + 0.074 * release, -0.02 - 0.131 * insert)) : null);
      return conv(p.sub(sup));
    }
    this._hideShell();
    return null;
  }

  _showShell(rig, posRoot) {
    if (!this.shell) {
      const g = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.0115, 0.0115, 0.058, 12), new THREE.MeshStandardMaterial({ color: 0x7a1d18, roughness: 0.55 }));
      const head = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.014, 12), M('brass'));
      head.position.y = -0.03;
      g.add(hull, head);
      g.rotation.x = Math.PI / 2; // lies along the bore, brass to the rear
      g.traverse((o) => { o.frustumCulled = false; });
      this.shell = g;
    }
    if (!posRoot) { this.shell.visible = false; return; }
    if (this.shell.parent !== rig.root) rig.root.add(this.shell);
    this.shell.visible = true;
    this.shell.position.copy(posRoot);
    this.shell.scale.setScalar(1.7); // 12ga hull at the guns' ~1.75x model scale
  }

  _hideShell() { if (this.shell) this.shell.visible = false; }

  shellInsert() {
    // Shotgun: quick push of the support hand to the loading port.
    const rig = this.rig;
    if (!rig?.leftArm) return;
    this._shellPush = 1;
  }

  _updateOptic(rig, ctx, dt) {
    this._halfRateScopeDrawn = false;
    const collimation = this.scopeLensMat.uniforms.collimation?.value;
    collimation?.set(0, 0, 0);
    const a = rig.aim;
    const w = ctx.weapon;
    const spill = this.flash.visible ? this.flash.spill * 3.6 : 0;
    this.scopeLensMat.uniforms.spill.value = spill;
    if (a.glass) a.glass.material.emissive.setRGB(1, 0.68, 0.22).multiplyScalar(spill / a.glass.material.opacity);
    const reveal = rig.sidearm ? 0.78 : 0.65;
    if (a.restGlass) {
      // Draw both panes only during the short fade. Finish before the marker appears.
      const clear = smoothstep(clamp((w.adsT - 0.1) / 0.45, 0, 1));
      a.restGlass.material.uniforms.opacity.value = 1 - clear;
      a.restGlass.visible = clear < 1;
      a.glass.visible = clear > 0;
    }
    if (a.reticle && (w.state === 'inspect' || w.adsT <= reveal || this.hidden)) {
      a.reticle.visible = false;
      a.reticle.material.opacity = 0;
    } else if (a.reticle) {
      // Keep the mesh on the glass. Slide its texture instead, so the
      // moving edges clip the artwork without a stencil or another pass.
      const ret = a.reticle, map = ret.material.map;
      const anchor = a.reticleAnchor.getWorldPosition(_v);
      const camInv = _m.copy(this.viewCam.matrixWorld).invert();
      anchor.applyMatrix4(camInv);
      a.glass.updateWorldMatrix(true, false);
      _m2.multiplyMatrices(camInv, a.glass.matrixWorld).decompose(ret.position, ret.quaternion, ret.scale);

      const axis = _pole.copy(ret.position).sub(anchor).normalize();
      const normal = _pv.set(0, 0, -1).applyQuaternion(ret.quaternion);
      const dir = anchor.addScaledVector(axis, 200).normalize();
      const hit = dir.multiplyScalar(ret.position.dot(normal) / dir.dot(normal));
      const width = a.reticleAngle * Math.max(hit.length(), 1e-5);
      const radius = ret.geometry.parameters.radius * ret.scale.x;
      const shift = Math.hypot(hit.x, hit.y) / Math.max(-hit.z, 1e-5);
      const offset = hit.sub(ret.position).applyQuaternion(_q.copy(ret.quaternion).invert());
      const repeat = 2 * radius / width;
      map.repeat.setScalar(repeat);
      map.offset.set(0.5 - repeat / 2 - offset.x / width, 0.5 - repeat / 2 - offset.y / width);

      // Ease in as the marker clears the edge. Keep it hidden while the
      // whole view is still swinging back from an inspection.
      const edge = smoothstep(clamp((1 - offset.length() / radius) / 0.7, 0, 1));
      const settled = smoothstep(clamp((0.024 - shift) / 0.012, 0, 1));
      ret.material.opacity = edge * settled * smoothstep(clamp((w.adsT - reveal) / (1 - reveal), 0, 1));
      ret.visible = ret.material.opacity > 0.001;
    }
    if (a.overlay) this.scopeLensMat.uniforms.fade.value = 0;
    // Riflescopes without a picture-in-picture sight still image the world
    // in their eyepiece until the overlay takes over.
    const glass = a.lens ?? a.eyepiece;
    const pupil = this.scopeLensMat.uniforms.pupil?.value;
    pupil?.set(0, 0, 0, 0);
    if (glass) {
      // Picture-in-picture scope render.
      const g = this.game, features = g.renderer.features;
      const aimed = !!a.lens && w.adsT > 0.16;
      // Magnified optics also show a dim image at hip and through the
      // transition, as seen through the exit pupil from off the axis.
      const hip = !aimed && !!(pupil && collimation && rig.stats.scope) && (features?.pipHip ?? 1) > 0;
      // Leaving the round or dying can retain an aimed pose. Invalidate the lens
      // so the first visible frame refreshes it, even on the half-rate preset.
      // The shader samples only the reflection until the zoom image fades in.
      let active = g.started && g.player.alive && !this.hidden && (aimed || hip);
      if (this._scopeLensId !== glass.id) {
        this._scopeLensId = glass.id;
        this._scopeFresh = false;
      }
      glass.visible = true;
      this.scopeLensMat.uniforms.fade.value = 0;
      let zoom = 1, eye = 0;
      if (active) {
        const cam = g.renderer.camera;
        // The world camera eases toward its target. Using that target
        // to undo zoom causes a second small change in lens power.
        zoom = a.lens ? (w.lensZoom ? w.lensZoom() : rig.stats.zoomLevel) : w.zoom?.() ?? rig.stats.zoomLevel;
        const tanBase = g.fpcam?.hipFov
          ? Math.tan(g.fpcam.hipFov * DEG / 2)
          : Math.tan(cam.fov * DEG / 2) * (1 + (w.zoom() - 1) * w.adsT);
        // Lens angular radius on screen (view camera), as a fraction of the half screen height.
        const camInv = _m.copy(this.viewCam.matrixWorld).invert();
        const lp = glass.getWorldPosition(_v).applyMatrix4(camInv);
        let r = (a.lensRadius ?? 0) * rig.root.scale.x;
        if (rig.stats.scope && collimation) {
          // Intersect the view-space optical axis through the eye with the
          // lens plane. Work in lens space so roll and tilt move the image
          // correctly even when the aperture is offset from the camera.
          const lens = _m2.multiplyMatrices(camInv, glass.matrixWorld);
          const radius = glass.geometry.parameters.radius;
          r = radius * _pv.setFromMatrixColumn(lens, 1).length();
          const inverse = lens.invert();
          const pos = _pv.setFromMatrixPosition(inverse);
          eye = pos.z / radius; // distance in front of the glass, in lens radii
          const axis = _pole.set(0, 0, -1).applyQuaternion(rig.sightQ)
            .applyQuaternion(rig.root.quaternion).transformDirection(inverse);
          if (pos.z > 0 && axis.z < -1e-5) {
            pos.addScaledVector(axis, -pos.z / axis.z);
            collimation.set(pos.x / radius, pos.y / radius, 1);
          } else collimation.set(3, 0, 1); // No forward intersection in the aperture.
        }
        const P = this.viewCam.projectionMatrix.elements;
        const Rs = (r / Math.abs(lp.z)) * P[5];
        const height = g.renderer.outputSize?.h ?? 540;
        // At hip, skip glass that faces away, lies off screen or spans only a few pixels.
        if (!aimed) {
          const x = lp.x / -lp.z * P[0], y = lp.y / -lp.z * P[5];
          active = lp.z < 0 && eye > 0 && Math.abs(y) < 1 + Rs && Math.abs(x) < 1 + Rs * P[0] / P[5] && Rs * height >= 10;
        }
        if (active) {
          const tanHalf = Rs * tanBase / zoom;
          this.scopeCam.fov = 2 * Math.atan(Math.max(1e-4, tanHalf)) / DEG;
          this.scopeCam.position.copy(cam.position);
          // Weapon-axis aim: camera orientation * (viewmodel root rotation relative to camera).
          this.scopeCam.quaternion.copy(cam.quaternion).multiply(rig.root.quaternion).multiply(rig.sightQ);
          this.scopeCam.updateProjectionMatrix();
          this.scopeCam.updateMatrixWorld();
          const r2 = g.renderer.renderer;
          const res = this.scopeSize();
          if (res > 0 && this.scopeRT.width !== res) {
            this.scopeRT.setSize(res, res);
            this._scopeFresh = false; // resizing discards the image, even on a half-rate frame
          }
          // The aimed image uses the whole target. Elsewhere draw about one
          // texel per lens pixel, following the dynamic render scale, in a
          // corner of the same target. Grow at once but shrink with a margin.
          let view = res;
          if (!aimed) {
            const scale = g.renderer.internalSize?.scale ?? 1;
            const need = Math.min(res, 32 * Math.ceil(Math.max(1, Rs * height * scale * (w.adsT > 0.16 ? 1.5 : 1)) / 32));
            view = this._scopeView;
            if (!(view <= res) || need > view || need < view - 32) view = need;
          }
          if (view !== this._scopeView) {
            this._scopeView = view;
            this._scopeFresh = false;
          }
          const every = features?.pipEvery ?? ((g.settings.quality ?? 2) >= 2 ? 1 : 2);
          // Perf: on Medium and Low the PiP refreshes every 2nd frame (the lens image is small and mostly static while aiming).
          // The dim unaimed image refreshes at half that rate, and at a
          // quarter of it once adaptive or dynamic resolution cuts the scale.
          const strained = (features?.scaleMul ?? 1) < 1 || (g.renderer.dynScale ?? 1) < 0.85;
          const cadence = aimed || w.adsT > 0.16 ? every : features?.pipHip ?? every * (strained ? 4 : 2);
          this._scopeTick = (this._scopeTick || 0) + 1;
          if (res <= 0 || window.__qaSkipRender) this._scopeFresh = false;
          // Compare against the last submitted image. A phone rotation or a
          // fast transition can change the projection between half-rate draws.
          const scale = this.scopeCam.projectionMatrix.elements[5];
          const history = this.scopeLensMat.uniforms.historyFromCurrent.value;
          history.elements[8] = 0; // disabled for fresh draws
          const due = cadence <= 1 || this._scopeTick % cadence === 0;
          let refresh = due || Math.abs(this._scopeScale / scale - 1) > 0.05;
          if (!refresh && this._scopeFresh && this._presented && scale > 0 && Number.isFinite(scale)) {
            // A stale unaimed image is cheaper than an early redraw.
            refresh = this._reprojectScope(history, scale) && w.adsT > 0.16;
          }
          if (!window.__qaSkipRender && res > 0 && (!this._scopeFresh || (this._presented && refresh))) {
            const prevTarget = r2.getRenderTarget();
            // Reuse shadows from the last main pass. This frame’s main draw follows the scope.
            const sa = r2.shadowMap.autoUpdate, direct = r2.renderBufferDirect;
            const scope = this.scopeCam, target = this.scopeRT;
            r2.shadowMap.autoUpdate = false;
            this._scopeFresh = false;
            try {
              target.viewport.set(0, 0, view, view);
              target.scissor.set(0, 0, view, view);
              target.scissorTest = view < target.width;
              r2.setRenderTarget(target);
              r2.renderBufferDirect = skipEmptyBatches(direct, g.renderer.scene, scope, target);
              r2.render(g.renderer.scene, scope);
              this._halfRateScopeDrawn = cadence >= 2 && due;
              this._scopeScale = scale;
              this._scopeOrientation.copy(this.scopeCam.quaternion);
              this._scopeOrigin.copy(this.scopeCam.position);
              this._scopeFresh = true;
            } finally {
              r2.renderBufferDirect = direct;
              r2.shadowMap.autoUpdate = sa;
              r2.setRenderTarget(prevTarget);
            }
          }
          this.scopeLensMat.uniforms.crop?.value.set(view / this.scopeRT.width, 0.5 / Math.max(1, view));
        }
      }
      if (!active) this._scopeFresh = false;
      if (this._scopeFresh) {
        if (a.lens) this.scopeLensMat.uniforms.fade.value = lensBlend(w.adsT);
        if (pupil && rig.stats.scope && (hip || w.adsT < 0.71)) this._exitPupil(pupil, a, eye, zoom, w.adsT);
      }
    }
  }

  /**
   * Seen from behind its eye relief, a scope passes light only through its
   * exit pupil (objective diameter / power). From further back the lit disc
   * shrinks and moves away from the eye, leaving a dark ring (scope shadow).
   * Distances are in lens radii. Far outside the eye box keep a dim disc on
   * the glass rather than letting it leave, so the optic still reads as glass.
   */
  _exitPupil(pupil, a, eye, zoom, adsT) {
    const c = this.scopeLensMat.uniforms.collimation.value;
    const relief = a.eyeRelief ?? 4;
    const exit = clamp(0.62 / Math.sqrt(Math.max(1, zoom)), 0.2, 0.5);
    const back = Math.max(eye - relief, 0) + 0.25 * relief;
    const radius = Math.min(1.6, exit * Math.max(eye, relief) / back);
    const off = Math.hypot(c.x, c.y), shift = off * relief / back;
    const limit = Math.max(0, 1 - 0.9 * radius);
    const k = off > 1e-6 ? -Math.min(shift, limit) / off : 0;
    // Brighten an overlay eyepiece as the eye settles behind it.
    const base = a.lens ? 0.8 : 0.8 + 0.2 * smoothstep(clamp(adsT / 0.9, 0, 1));
    pupil.set(c.x * k, c.y * k, radius, base * (1 - 0.3 * smoothstep(clamp((shift - limit) / 6, 0, 1))));
  }

  /** Square zoom target size for the current screen, preset and viewmodel FOV. */
  scopeSize() {
    const g = this.game;
    // At full zoom the lens spans about 30% of screen height at 52°.
    // Leave about 2x sampling headroom and round up to whole 32px tiles.
    // Output height and the saved FOV are stable through zoom animations
    // and dynamic resolution changes, avoiding reallocations mid-turn.
    const preset = g.renderer.features?.pip ?? [256, 384, 512, 768][g.settings.quality] ?? 512;
    const height = g.renderer.outputSize?.h;
    const tanFov = Math.tan((g.settings.viewmodelFov ?? 52) * DEG / 2);
    const cap = height ? Math.max(128, 32 * Math.ceil(height * 0.28 / tanFov / 32)) : preset;
    return Math.min(preset, cap);
  }

  /**
   * Scoped rigs draw their lens from the first frame at hip. Size and
   * allocate the target before play so the first draw creates nothing.
   */
  prepareScope() {
    const r = this.game.renderer?.renderer;
    let scoped = false;
    for (const rig of this.rigs.values()) if (rig.aim?.lens || rig.aim?.eyepiece) scoped = true;
    const res = this.scopeSize();
    if (!scoped || !(res > 0) || !r?.initRenderTarget) return false;
    if (this.scopeRT.width !== res) {
      this.scopeRT.setSize(res, res);
      this._scopeFresh = false;
    }
    // Setup can leave the new framebuffer bound. Restore the caller's binding.
    const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    try { r.initRenderTarget(this.scopeRT); } finally { r.setRenderTarget(target, face, mip); }
    return true;
  }

  _reprojectScope(history, scale) {
    // Map the current square-camera ray into the last submitted image.
    const q = _q.copy(this._scopeOrientation).invert().multiply(this.scopeCam.quaternion);
    const e = _m.makeRotationFromQuaternion(q).elements;
    const s = this._scopeScale, k = s / scale;
    // A strafe moves the eye several centimetres each frame. Cancel the
    // rotation component even then, or every other frame sticks in place.
    // Large turns expose content outside the old image and need a redraw.
    const travel = this._scopeOrigin.distanceToSquared(this.scopeCam.position);
    const shift = s * s * (e[8] * e[8] + e[9] * e[9]);
    if (shift > 0.15 ** 2 || e[10] <= 0.5) return true;
    if (travel > 0.15 ** 2) return shift > 0.01 ** 2;
    if (s > 0 && Number.isFinite(s)) history.set(
       k * e[0],      k * e[4],     -s * e[8],
       k * e[1],      k * e[5],     -s * e[9],
      -e[2] / scale, -e[6] / scale,  e[10]
    );
    return false;
  }

  _updateLaser(rig, w, ctx) {
    const on = rig.laser && w.laserOn && w.state !== 'inspect' && this.game.started && ctx.player.alive && !this.hidden && this.sprintBlend < 0.5 && !this.wallBlocked;
    this.beam.visible = !!on;
    this.laserDot.visible = false;
    if (!on) return;
    // getWorldPosition refreshes the anchor and its ancestors, including
    // the model root, without touching the arms or the other attachments.
    rig.laser.getWorldPosition(this.beam.position);
    this.beam.position.applyMatrix4(_m.copy(rig.root.matrixWorld).invert());
    this.beam.scale.set(1, 1, 2.5 / rig.scale);
    // Show only one red marker while the camera overlay is visible.
    if (rig.aim.reticle?.visible) return;
    const g = this.game;
    const cam = g.renderer.camera;
    const dir = _v.set(0, 0, -1).applyQuaternion(_q.copy(cam.quaternion).multiply(rig.root.quaternion)).normalize();
    const hit = g.physics.raycast(cam.position, dir, 120, 1);
    if (hit) {
      this.laserDot.visible = true;
      this.laserDot.position.copy(hit.point).addScaledVector(hit.normal, 0.01);
      this.laserDot.lookAt(_v.copy(hit.point).add(hit.normal));
      const d = hit.distance;
      this.laserDot.scale.setScalar(0.4 + d * 0.02);
    }
  }

  _updateLighting(ctx, dt) {
    const g = this.game;
    if (!g.started || !g.player.alive) {
      // A new life may start in a different room. Reject pending reads and
      // restart all six faces there, leaving any active readback to finish.
      if (!this._lightingSuspended) {
        this._lightingSuspended = true;
        this._probeEpoch++;
        this._probeErr = 0;
        this.probeFace = this._probeTick = this.probeTimer = 0;
        this.shTarget = null;
        this.vmProbe.intensity = 0;
        this._lightTimer = 0;
        this.foregroundDay.last.x = Infinity;
      }
      return;
    }
    this._lightingSuspended = false;
    const lvl = g.level;
    if (!lvl?.sun) return;
    const r = g.renderer.renderer, cam = g.renderer.camera;
    const camQ = cam.quaternion, camQi = camQ.clone().invert();
    const eye = cam.position;
    const hand = this.foregroundDay;
    const cut = hand.last.distanceToSquared(eye) > 2.25;
    this._lightTimer = (this._lightTimer || 0) - dt;
    if (this._lightTimer <= 0 || cut) {
      this._lightTimer = 0.05;
      this._sunTarget = hand.sample(g.physics, cam, this.viewCam, this.rig, lvl.sunDir, daylight);
      this._indoor = lvl.isIndoors(eye) ? 1 : 0;
    }
    this._sunK = cut ? this._sunTarget : damp(this._sunK, this._sunTarget, 18, dt);
    this._indoorK = cut ? this._indoor : damp(this._indoorK, this._indoor, 4, dt);
    this._handSky = cut ? hand.visibility : damp(this._handSky, hand.visibility, 12, dt);
    hand.fill.lerp(hand.direction, 1 - Math.exp(-14 * dt)).normalize();

    if (window.__vmLegacyLight) return this._legacyLighting(camQi); // QA A/B switch

    // ---- Key (sun) in view space, tight shadow frustum around the weapon.
    const sunV = _v.copy(lvl.sunDir).applyQuaternion(camQi).normalize();
    this.vmSun.position.copy(this.vmSunTarget.position).addScaledVector(sunV, 2);
    this.vmSun.color.copy(lvl.sun.color);
    this.vmSun.intensity = Math.min(lvl.sun.intensity, 4) * 0.85 * this._sunK;
    this.vmSun.castShadow = this.vmShadowOn !== false && this._sunK > 0.15;

    // ---- IBL: the sky env map is world-oriented; the view scene lives in camera space.
    orientViewSky(this.viewScene, g.renderer.scene, camQi);

    // ---- Local light probe (round-robin cube faces + async SH readback).
    // Limit offscreen probe work to one face per presented frame. Skipped renders (QA fast-sim steps
    // or a stalled tab) could otherwise accumulate work: 21 probe faces in one 1.4 s __qa.sim
    // were read back as a 1,160-call "spike" on the first frame after a weapon swap.
    const skip = !!window.__qaSkipRender || !this._presented;
    if (!skip && this.probeRT && this.probeEvery > 0) this._updateProbe(r, eye, dt);
    if (this.shTarget) {
      // Blend toward the latest capture over ~0.3 s, then rotate L1 into view space (L2 dropped:
      // only the low-frequency "where is the light coming from" survives a 32 px probe anyway).
      const k = 1 - Math.exp(-dt / 0.3);
      const cw = this.shWorld.coefficients, ct = this.shTarget.coefficients;
      for (let i = 0; i < 4; i++) cw[i].lerp(ct[i], k);
      // L0 + L1 irradiance is a + b·n per channel; a hemisphere light gives (S + G)/2 + (S - G)/2 (n·d).
      // Put d on the luminance-weighted L1 axis (exact when the channels share it) and read S and G off
      // it, with three's SH irradiance constants (shGetIrradianceAt).
      const l1 = (this._probeL1 ??= [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
      for (let ch = 0; ch < 3; ch++) {
        // three's SH order: [1]=y, [2]=z, [3]=x.
        l1[ch].set(cw[3].getComponent(ch), cw[1].getComponent(ch), cw[2].getComponent(ch)).applyQuaternion(camQi);
      }
      _v.copy(l1[0]).multiplyScalar(0.2126).addScaledVector(l1[1], 0.7152).addScaledVector(l1[2], 0.0722);
      if (_v.lengthSq() < 1e-12) _v.set(0, 1, 0);
      _v.normalize();
      const sky = this.vmProbe.color, ground = this.vmProbe.groundColor;
      const a = (ch) => 0.886227 * cw[0].getComponent(ch), b = (ch) => 1.023328 * l1[ch].dot(_v);
      sky.setRGB(Math.max(0, a(0) + b(0)), Math.max(0, a(1) + b(1)), Math.max(0, a(2) + b(2)));
      ground.setRGB(Math.max(0, a(0) - b(0)), Math.max(0, a(1) - b(1)), Math.max(0, a(2) - b(2)));
      this.vmProbe.position.copy(_v);
      this.probeLum = cw[0].x * 0.2126 + cw[0].y * 0.7152 + cw[0].z * 0.0722;
      this.probeLumRef = Math.max(this.probeLumRef * (1 - dt * 0.02), this.probeLum); // slow-decaying "outdoor" reference
      this.vmProbe.intensity = damp(this.vmProbe.intensity, 0.8, 3, dt);
    }
    const probeOn = this.vmProbe.intensity / 0.8;
    // Absolute reference (open daylight at the eye ≈ 0.16–0.2 probe luminance) rather than a running max: a single
    // bright capture (muzzle flash, explosion, sun face) used to set the max and leave the gun dark for a minute.
    // Crossfade exposure with the probe so the first readback cannot flash the model dark.
    const room = THREE.MathUtils.lerp(1 - this._indoorK * 0.65, this._handSky, hand.amount);
    const dark = THREE.MathUtils.lerp(room, clamp(this.probeLum / PROBE_OUTDOOR_LUM, 0.25, 1), probeOn * (1 - .32 * hand.amount));
    // With the probe carrying diffuse ambient, the sky IBL is mostly there for reflections.
    this.viewScene.environmentIntensity = (0.9 - 0.4 * probeOn) * dark;
    this.vmHemi.intensity = 0.3 * (1 - this._indoorK * 0.5) * (1 - probeOn);
    this.vmHemi.position.set(0, 1, 0).lerp(hand.fill, hand.amount).applyQuaternion(camQi);

    // Direct the soft edge light towards the opening, even when the
    // weapon turns away. Retain the night treatment without a daylight grid.
    const strength = THREE.MathUtils.lerp(.35 + .35 * (1 - dark), .43 * this._handSky, hand.amount);
    this.vmRim.intensity = strength * (this.lightQ >= 1 ? 1 : 0.6);
    this.vmRim.position.set(-.9, .7, -1.1).normalize().lerp(_v.copy(hand.fill).applyQuaternion(camQi), hand.amount);

    // ---- Mirror the 1–2 most significant scene lights (with flicker, colour, falloff, occlusion).
    this._mirrorLocalLights(hand.point, dt);

    // ---- Accents: red-dot / laser spill onto the housing.
    const rig = this.rig, w = ctx.weapon;
    let acc = 0;
    if (rig?.aim?.reticle?.visible && rig.aim.reticleAnchor) {
      rig.aim.reticleAnchor.getWorldPosition(this.vmAccent.position); this.viewCam.worldToLocal(this.vmAccent.position);
      // Spill only while raising: fully aimed, the housing and rail fill the lower frame and an unshadowed red
      // glow on them reads as a bug (QA round 2).
      acc = 0.004 * Math.sin(Math.PI * clamp(w.adsT, 0, 1));
    } else if (rig?.laser && this.beam.visible) {
      rig.laser.getWorldPosition(this.vmAccent.position); this.viewCam.worldToLocal(this.vmAccent.position);
      acc = 0.03;
    }
    this.vmAccent.intensity = acc;

    if (this.vmSun.castShadow && rig && this._shadowRig !== rig) {
      this._shadowRig = rig;
      rig.root.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = !(o.material?.isMeshBasicMaterial || o.material?.transparent);
      });
      this.reloadArms?.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    }
    this._offFrame = r.info.render.frame;
  }

  /**
   * Graphics features (render owner; Renderer.features via Game.applyGraphicsFeatures): light-probe rate
   * (0 = off, the hemisphere fill takes over) and the viewmodel sun-shadow map size (0 = off).
   */
  applyFeatures(f) {
    this.lightQ = this.game.settings?.quality ?? 2;
    const every = f.probe | 0;
    if (every !== this.probeEvery) {
      this.probeEvery = every;
      this.probeInterval = every === 2 ? 0.25 : 0.5;
      this.probeFace = this.probeTimer = 0;
      this._probeTick = this._probeErr = 0;
      this._probeEpoch++;
      if (!every) { this.shTarget = null; this.vmProbe.intensity = 0; }
    }
    this.vmShadowOn = f.vmShadow > 0;
    if (f.vmShadow > 0 && this.vmSun.shadow.mapSize.x !== f.vmShadow) {
      this.vmSun.shadow.mapSize.setScalar(f.vmShadow); // three resizes the map on its next shadow render
    }
  }

  /** Pre-rig lighting (sun + hemi + fixed-orientation IBL), kept for A/B comparisons. */
  _legacyLighting(camQi) {
    const lvl = this.game.level;
    this.vmSun.position.copy(lvl.sunDir).applyQuaternion(camQi).multiplyScalar(5);
    this.vmSun.color.set(0xfff0dc); this.vmSun.intensity = 3.0 * this._sunK; this.vmSun.castShadow = false;
    this.viewScene.environmentRotation.set(0, 0, 0);
    this.viewScene.environmentIntensity = 0.9 * (1 - this._indoorK * 0.65);
    this.vmHemi.intensity = 0.3 * (1 - this._indoorK * 0.5);
    this.vmHemi.position.set(0, 1, 0).applyQuaternion(camQi);
    this.vmProbe.intensity = 0; this.vmRim.intensity = 0; this.vmAccent.intensity = 0;
    for (const l of this.vmLocal) l.intensity = 0;
  }

  _updateProbe(r, eye, dt) {
    if (this._probeErr >= 2) return;
    this.probeTimer -= dt;
    const tick = ++this._probeTick;
    if (tick < this.probeEvery) return;
    // A half-rate scope and a four-frame probe can collide on every face.
    // Shift the cadence onto the intervening frames. A forced scope redraw
    // on the next frame must not postpone the same face a second time.
    if (this._halfRateScopeDrawn && this.probeEvery === 4 && tick === this.probeEvery) return;
    this._probeTick = 0;
    // Keep all six faces intact until their shared readback completes.
    if (this._probeBusy) return;
    if (!this.probeFace && this.probeTimer > PROBE_EPSILON) {
      // A change of position or light zone can start a fresh sweep as
      // soon as the ordinary cooldown has elapsed.
      if (this.probeTimer > PROBE_STILL_INTERVAL - this.probeInterval + PROBE_EPSILON) return;
      // These views face the world axes, so even a full turn can reuse the
      // same diffuse light. Direct lights and shadows still update live.
      if (this.shTarget && !this._probeErr && !this._probePulse && this._probeSun === this._sunTarget &&
          this._probeIndoor === this._indoor && this.probeCams[0].position.distanceToSquared(eye) < 0.1 ** 2) return;
    }
    if (!this._probeTagged) this._tagProbeLayer();
    // A cube spans several frames. Crossing a doorway mid-capture must not mix two rooms.
    if (this.probeFace === 0) {
      this._probePulse = false;
      this._probeIndoor = this._indoor;
      this._probeSun = this._sunTarget;
      for (const c of this.probeCams) c.position.copy(eye);
    }
    const c = this.probeCams[this.probeFace];
    // A pulse baked into any one of the six faces must fade on the normal
    // schedule, even if the eye stays still after the light goes out.
    const slots = this.game.lightPool?.slots;
    if (!this._probePulse && slots) {
      for (const { src, light } of slots) {
        if (!src?.userData.transient || !(light.intensity > 0)) continue;
        this._probePulse = true;
        break;
      }
    }
    c.updateMatrixWorld();
    const sm = r.shadowMap, au = sm.autoUpdate, nu = sm.needsUpdate;
    const prevT = r.getRenderTarget(), prevF = r.getActiveCubeFace?.() ?? 0, prevMip = r.getActiveMipmapLevel?.() ?? 0;
    sm.autoUpdate = false; sm.needsUpdate = false;
    try {
      const rt = this.probeRT, size = rt.width;
      rt.viewport.set(0, this.probeFace * size, size, size);
      rt.scissor.copy(rt.viewport);
      r.setRenderTarget(rt);
      r.render(this.game.renderer.scene, c);
    } finally {
      r.setRenderTarget(prevT, prevF, prevMip);
      sm.autoUpdate = au; sm.needsUpdate = nu;
    }
    this.probeFace = (this.probeFace + 1) % 6;
    if (this.probeFace !== 0) return;
    this.probeTimer = PROBE_STILL_INTERVAL;
    this._probeBusy = true;
    const epoch = this._probeEpoch;
    // Only one readback can be in flight. Reuse its 48 KiB buffer across captures.
    this._probePixels ??= new Uint16Array(this.probeRT.width * this.probeRT.height * 4);
    captureSH(r, this.probeRT, this._probePixels).then((sh) => {
      if (epoch !== this._probeEpoch) return;
      this._probeErr = 0;
      if (!this.shTarget) this.shWorld.copy(sh);
      this.shTarget = sh;
    }).catch((e) => {
      if (epoch !== this._probeEpoch || this.game.paused || globalThis.document?.hidden) return;
      // A pending read may take seconds. Count only explicit failures from the active view.
      if (++this._probeErr < 2) return;
      this.shTarget = null;
      this.vmProbe.intensity = 0;
      console.warn('Viewmodel light probe disabled after two failed reads', e?.message ?? e ?? 'GPU readback rejected');
    }).finally(() => { this._probeBusy = false; });
  }

  /** Share the world's light set and material programs on all six probe faces. */
  _tagProbeLayer() {
    const { renderer, level } = this.game, list = [];
    renderer.scene.traverse((o) => {
      if (o.isLight) {
        // Include every physical slot, even a hidden one a later preset may activate.
        if (o.layers.test(renderer.camera.layers)) o.layers.enable(PROBE_LAYER);
        else o.layers.disable(PROBE_LAYER);
        // The held model selects nearby sources independently, including off-camera lights.
        if ((o.isPointLight || o.isSpotLight) && !o.userData.lightPool) list.push(o);
      } else if (!this._probeTagged && (o === level?.sky || (o.isMesh && /^lvl_/.test(o.name)))) {
        o.layers.enable(PROBE_LAYER);
      }
    });
    this._probeTagged = true;
    this._lightCache = list;
    this._lightScanT = 2;
  }

  _mirrorLocalLights(eye, dt) {
    const g = this.game;
    this._lightScanT -= dt;
    if (this._lightScanT <= 0) this._tagProbeLayer();
    const cands = [];
    for (const L of this._lightCache) {
      // A pooled light can switch between world-only and mirrored bursts between scans.
      if (!L.visible || L.intensity <= 0 || !L.parent || L.userData.vmIgnore) continue;
      L.getWorldPosition(_v);
      const d2 = Math.max(0.25, _v.distanceToSquared(eye));
      if (L.distance > 0 && d2 > L.distance * L.distance) continue;
      const score = L.intensity / d2 * L.color.r + L.intensity / d2 * L.color.g;
      if (score > 0.02) cands.push({ L, score, pos: _v.clone() });
    }
    cands.sort((a, b) => b.score - a.score);
    const camInv = g.renderer.camera.matrixWorldInverse;
    for (let i = 0; i < this.vmLocal.length; i++) {
      const vl = this.vmLocal[i], c = cands[i];
      if (!c || (i > 0 && this.lightQ < 1)) { vl.intensity = damp(vl.intensity, 0, 12, dt); continue; }
      // Occlusion: re-tested at most 5x/s per source, smoothed so lights fade around corners.
      let o = this._occ.get(c.L);
      if (!o) { o = { v: 1, t: 0 }; this._occ.set(c.L, o); }
      o.t -= dt;
      if (o.t <= 0) {
        o.t = 0.2;
        const dir = c.pos.clone().sub(eye); const dist = dir.length();
        const hit = dist > 0.3 ? g.physics.raycast(eye.clone(), dir.normalize(), dist - 0.3, 1) : null;
        o.target = hit ? 0.12 : 1;
      }
      o.v = damp(o.v, o.target ?? 1, 8, dt);
      vl.position.copy(c.pos).applyMatrix4(camInv);
      vl.color.copy(c.L.color);
      vl.distance = c.L.distance; vl.decay = c.L.decay;
      vl.intensity = c.L.intensity * o.v * 0.75; // copied every frame → flickers with the source
    }
  }

  /** World-space position of the ejection port / muzzle (for shells & flashes). */
  worldPoint(obj) {
    const rig = this.rig;
    if (!rig) return null;
    const p = obj.getWorldPosition(new THREE.Vector3()); // in view-camera space (camera at origin)
    const cam = this.game.renderer.camera;
    const camSpace = p.applyMatrix4(_m2.copy(this.viewCam.matrixWorld).invert());
    // Scale correction for FOV difference (approx): map view-camera space to main camera space.
    return cam.localToWorld(camSpace);
  }
}
