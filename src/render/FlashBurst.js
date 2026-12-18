import * as THREE from 'three';
import { muzzleFlashAtlas, muzzleSideTex } from './ProcTex.js';

const DURATION = 0.068;
const inverse = new THREE.Matrix4(), eye = new THREE.Vector3(), rotation = new THREE.Quaternion();
const anchorRotation = new THREE.Quaternion();

// The width multiplier is applied after the screen-space cap. Otherwise
// the cap gives nearly every assembled model the same silhouette.
const profiles = {
  plain:       { width: 1,   length: 1,    light: 1,    x: 0.17, y: 0.09, zoomX: 0.38, zoomY: 0.18 },
  flashhider:  { width: 0.9, length: 0.72, light: 0.8,  x: 0.11, y: 0.05, zoomX: 0.40, zoomY: 0.11 },
  compensator: { width: 1,   length: 1.06, light: 1.05, x: 0.07, y: 0.27, zoomX: 0.18, zoomY: 0.41 },
  brake:       { width: 1,   length: 0.88, light: 1.1,  x: 0.29, y: 0.03, zoomX: 0.43, zoomY: 0.04, paired: true },
  suppressor:  { width: 0,   length: 0,    light: 0 },
};

export function flashProfile(muzzle) {
  return profiles[muzzle] ?? profiles.plain;
}

// Integral in remaining lifetime. Hold the peak briefly, then decay quadratically.
function exposure(t, decay) {
  return Math.max(0, t - decay) + Math.min(t, decay) ** 3 / (3 * decay * decay);
}

function layer(geometry, map) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    uniforms: {
      map: { value: map }, tint: { value: new THREE.Vector4() },
      aperture: { value: 0 }, shoulder: { value: new THREE.Vector2() }, paired: { value: false },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv, vOffset, vLocal;
      void main() {
        vUv = uv;
        vLocal = position.xy * 2.0;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vOffset = p.xy * (0.5 * projectionMatrix[1][1]);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D map;
      uniform vec4 tint;
      uniform float aperture;
      uniform vec2 shoulder;
      uniform bool paired;
      varying vec2 vUv, vOffset, vLocal;
      void main() {
        // Normalise by viewport height, so the soft centre stays round at any aspect.
        float d = length(vOffset) * gl_FragCoord.w;
        vec4 plume = texture2D(map, vUv);
        if (dot(shoulder, shoulder) > 0.0) {
          // Keep the uneven hot folds, but suppress the long radial strands
          // of the shared atlas. Only a little soft light reaches past them.
          vec2 p = vLocal - (paired && dot(vLocal, shoulder) < 0.0 ? -shoulder : shoulder);
          vec2 fold = vec2(-p.y * 1.27, p.x);
          vec2 center = vUv - 0.25 * vLocal;
          float wisp = texture2D(map, center + 0.25 * clamp(fold, -0.98, 0.98)).a;
          float radius2 = min(dot(vLocal, vLocal), dot(p, p));
          float edge = 1.0 - smoothstep(0.046, 0.18, radius2);
          float heat = plume.a * plume.r + 0.85 * wisp * wisp;
          heat = edge * (heat * smoothstep(0.03, 0.32, heat) + 0.038 * exp2(-21.0 * radius2));
          float hot = smoothstep(0.055, 0.83, heat);
          vec3 color = mix(vec3(1.0, 0.48, 0.066), vec3(1.0, 0.98, 0.95), hot);
          float k = sqrt(heat);
          plume = vec4(color * k, k);
        }
        gl_FragColor = plume * tint;
        gl_FragColor.a *= smoothstep(0.005 + aperture, 0.044 + 3.5 * aperture, d);
        #include <colorspace_fragment>
      }`,
  }));
  mesh.renderOrder = 20;
  mesh.frustumCulled = false;
  return mesh;
}

/** Two single-sided cards. One faces the camera and one turns around the local
 * forward axis to present its full profile, even when viewed obliquely. */
export class FlashBurst extends THREE.Group {
  constructor(camera) {
    super();
    this.camera = camera;
    this.front = layer(new THREE.PlaneGeometry(), muzzleFlashAtlas());
    this.tileCenter = new THREE.Vector2();
    const strip = new THREE.PlaneGeometry().translate(0.5, 0, 0).rotateY(Math.PI / 2);
    this.side = layer(strip, muzzleSideTex());
    this.add(this.front, this.side);
    // Keep the light in the scene while the cards are hidden to avoid shader variants.
    this.fill = new THREE.PointLight(0xffb776, 0, 0.84, 2);
    camera.add(this.fill);
    this.reset();
  }

  // compileAsync prepares shaders only. Upload both cards before their first visible frame.
  initTextures(renderer) {
    renderer.initTexture(this.front.material.uniforms.map.value);
    renderer.initTexture(this.side.material.uniforms.map.value);
  }

  reset() {
    this.life = 0;
    this.duration = DURATION; this.heat = 1; this.fillGain = 1;
    this.spill = 0;
    this.visible = false;
    this.fill.intensity = 0;
  }

  // `punch` (optional, e.g. SidearmKick.FLASH): a shorter, hotter pulse that lights the hands harder.
  start(size, zoom = 0, clearGlass = false, muzzle, punch = null) {
    const profile = this.profile = flashProfile(muzzle);
    if (!profile.light) return this.reset();
    this.life = 1;
    this.duration = punch?.duration ?? DURATION;
    this.heat = punch?.heat ?? 1;
    this.fillGain = punch?.fill ?? 1;
    this.spill = 0;
    // Reserve space for the moving marker on transparent glass. Opaque
    // magnified views already mask the plume with their own depth.
    const aperture = clearGlass ? 0.021 * zoom : 0;
    this.front.material.uniforms.aperture.value = aperture;
    this.side.material.uniforms.aperture.value = aperture;
    this.roll = Math.random() * Math.PI * 2;
    this.length = profile.length * (0.85 + Math.random() * 0.3);
    this.size = size * (0.93 + Math.random() * 0.14);
    // Keep the same flow and orientation throughout each burst.
    const tile = Math.floor(Math.random() * 4);
    const u = (tile % 2) * 0.5, v = Math.floor(tile / 2) * 0.5;
    this.tileCenter.set(u + 0.25, v + 0.25);
    const uv = this.front.geometry.attributes.uv;
    uv.setXY(0, u, v + 0.5); uv.setXY(1, u + 0.5, v + 0.5);
    uv.setXY(2, u, v); uv.setXY(3, u + 0.5, v);
    uv.needsUpdate = true;
  }

  update(dt, anchor, aim, hidden, reduced = false) {
    if (!this.life) return this.reset();
    // Average over the whole frame, including any fraction past the end.
    // Reduce Motion retains the original short pulse without the peak hold.
    const decay = reduced ? 1 : 0.8;
    const a = this.life, step = dt / (reduced ? 0.05 : this.duration);
    const b = Math.max(0, a - step);
    this.life = b;
    const energy = step > 0 ? (exposure(a, decay) - exposure(b, decay)) / step : Math.min(1, a / decay) ** 2;
    if (energy < 0.001) return this.reset();
    // Full-screen zoom hides the geometry, but its glass still catches the pulse.
    const zoom = reduced ? 0 : aim;
    const profile = this.profile;
    this.spill = zoom * energy * (0.7 + 0.3 * this.size) * profile.light;
    if (hidden) {
      this.visible = false;
      this.fill.intensity = 0;
      return;
    }
    this.visible = true;

    const { camera, parent, front, side, fill } = this;
    anchor.getWorldPosition(this.position);
    fill.position.copy(this.position).applyMatrix4(camera.matrixWorldInverse);
    // Limit screen coverage on close-ups while keeping the outer wisps visible.
    const height = -2 * fill.position.z / camera.projectionMatrix.elements[5];
    if (height <= 0) return this.reset();
    // The center remains attached even when obscured by the foreground.
    // Only the surrounding textured fold reaches around the silhouette.
    const width = reduced
      ? Math.min(this.size * (0.43 + 0.10 * aim), height * (0.43 - 0.04 * aim))
      : profile.width * Math.min(this.size * (0.56 + 0.34 * zoom), height * (0.42 + 0.20 * zoom));
    const brightness = energy * (1 - 0.48 * aim + 0.98 * zoom) * (reduced ? 1 : this.heat);
    fill.intensity = 0.23 * energy * (1 - 0.48 * aim + 0.55 * zoom) * (reduced ? 1 : profile.light * this.fillGain);

    inverse.copy(parent.matrixWorld).invert();
    this.position.applyMatrix4(inverse);
    anchor.getWorldQuaternion(anchorRotation);
    this.quaternion.copy(parent.getWorldQuaternion(rotation)).invert().multiply(anchorRotation);
    this.scale.setScalar(1 / parent.scale.x);
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse).sub(this.position);
    eye.applyQuaternion(rotation.copy(this.quaternion).invert());
    side.rotation.z = Math.atan2(eye.y, eye.x);

    // The front card faces the viewer. Roll the folds and the local fill
    // with the model, including when the camera and the model lean apart.
    const age = 1 - 0.5 * (a + b);
    const spread = width * (reduced ? 0.86 + 0.36 * age : 1 - 0.31 * age);
    front.quaternion.copy(anchorRotation).invert().multiply(camera.getWorldQuaternion(rotation));
    rotation.copy(front.quaternion).invert();
    fill.position.add(eye.set(0, 0.085, -0.10).applyQuaternion(rotation));
    eye.set(1, 0, 0).applyQuaternion(rotation);
    front.rotateZ(this.roll + Math.atan2(eye.y, eye.x));
    front.scale.setScalar(spread);
    // Counter-rotate the offset into tile space. Vary sides between
    // shots, keeping the same fold throughout the pulse.
    const shoulder = front.material.uniforms.shoulder.value;
    front.material.uniforms.paired.value = !reduced && !!profile.paired;
    if (reduced) shoulder.set(0, 0);
    else {
      const c = Math.cos(this.roll), s = Math.sin(this.roll);
      const x = (c < 0 ? -1 : 1) * THREE.MathUtils.lerp(profile.x, profile.zoomX, zoom);
      const y = THREE.MathUtils.lerp(profile.y, profile.zoomY, zoom) + 0.05 * s;
      shoulder.set(c * x + s * y, c * y - s * x);
    }
    front.material.uniforms.tint.value.set(3.55, 3.28 - 0.44 * age, 2.65 - 1.1 * age, brightness);

    side.scale.set(1, spread * 0.52, width * this.length * (0.9 + 0.7 * age));
    side.material.uniforms.tint.value.set(2.3, 2.1 - 0.32 * age, 1.52 - 0.65 * age, brightness);
  }
}
