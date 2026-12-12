import * as THREE from 'three';
import { muzzleFlashAtlas, muzzleSideTex } from './ProcTex.js';

const DURATION = 0.068;
const inverse = new THREE.Matrix4(), eye = new THREE.Vector3(), rotation = new THREE.Quaternion();

// Integral in remaining lifetime. Hold the peak briefly, then decay quadratically.
function exposure(t, decay) {
  return Math.max(0, t - decay) + Math.min(t, decay) ** 3 / (3 * decay * decay);
}

function layer(geometry, map) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    uniforms: {
      map: { value: map }, tint: { value: new THREE.Vector4() },
      aperture: { value: 0 }, shoulder: { value: new THREE.Vector2() },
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
      varying vec2 vUv, vOffset, vLocal;
      void main() {
        // Normalise by viewport height, so the soft centre stays round at any aspect.
        float d = length(vOffset) * gl_FragCoord.w;
        vec4 plume = texture2D(map, vUv);
        if (dot(shoulder, shoulder) > 0.0) {
          // The foreground is drawn after bloom. Scatter light into one
          // asymmetric fold outside the silhouette on this same card.
          vec2 p = vLocal - shoulder;
          vec2 fold = vec2(-p.y, p.x) * 1.08;
          vec2 center = vUv - 0.25 * vLocal;
          float wisp = texture2D(map, center + 0.25 * clamp(fold, -0.98, 0.98)).a;
          float edge = 1.0 - smoothstep(0.60, 0.97, dot(vLocal, vLocal));
          float glow = exp2(-9.0 * dot(p, p));
          float heat = plume.a * plume.r + edge * (0.85 * wisp * wisp + 0.054 * glow);
          float hot = smoothstep(0.035, 0.75, heat);
          vec3 color = mix(vec3(1.0, 0.19, 0.065), vec3(1.0, 0.93, 0.80), hot);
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
    this.spill = 0;
    this.visible = false;
    this.fill.intensity = 0;
  }

  start(size, zoom = 0, clearGlass = false) {
    this.life = 1;
    this.spill = 0;
    // Reserve space for the moving marker on transparent glass. Opaque
    // magnified views already mask the plume with their own depth.
    const aperture = clearGlass ? 0.021 * zoom : 0;
    this.front.material.uniforms.aperture.value = aperture;
    this.side.material.uniforms.aperture.value = aperture;
    this.roll = Math.random() * Math.PI * 2;
    this.length = 0.85 + Math.random() * 0.3;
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
    const a = this.life, step = dt / (reduced ? 0.05 : DURATION);
    const b = Math.max(0, a - step);
    this.life = b;
    const energy = step > 0 ? (exposure(a, decay) - exposure(b, decay)) / step : Math.min(1, a / decay) ** 2;
    if (energy < 0.001) return this.reset();
    // Full-screen zoom hides the geometry, but its glass still catches the pulse.
    const zoom = reduced ? 0 : aim;
    this.spill = zoom * energy * (0.7 + 0.3 * this.size);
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
    // The model obscures most of the core in zoom. Let the plume spread out
    // around its silhouette and rise into view, still behind the foreground.
    const width = reduced
      ? Math.min(this.size * (0.43 + 0.10 * aim), height * (0.43 - 0.04 * aim))
      : Math.min(this.size * (0.60 + 0.36 * zoom), height * (0.46 + 0.22 * zoom));
    const lift = Math.min(width * 0.17, Math.max(0, -fill.position.y) * 0.76) * zoom;
    const brightness = energy * (1 - 0.48 * aim + 0.98 * zoom);
    fill.position.y += 0.085;
    fill.position.z -= 0.10;
    fill.intensity = 0.23 * energy * (1 - 0.48 * aim + 0.55 * zoom);

    inverse.copy(parent.matrixWorld).invert();
    this.position.applyMatrix4(inverse);
    this.scale.setScalar(1 / parent.scale.x);
    eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse).sub(this.position);

    // The wisps spread and cool while the bright centre moves forward.
    const age = 1 - 0.5 * (a + b);
    const spread = width * (0.86 + 0.36 * age);
    front.quaternion.copy(parent.getWorldQuaternion(rotation)).invert().multiply(camera.getWorldQuaternion(rotation));
    front.position.set(0, lift, 0).applyQuaternion(front.quaternion);
    front.rotateZ(this.roll);
    front.position.z -= width * (0.08 + 0.28 * age);
    front.scale.setScalar(spread);
    // Counter-rotate the offset into tile space. Vary sides between
    // shots, keeping the same fold during its expansion and fade.
    const shoulder = front.material.uniforms.shoulder.value;
    if (reduced) shoulder.set(0, 0);
    else {
      const c = Math.cos(this.roll), s = Math.sin(this.roll);
      const x = (c < 0 ? -1 : 1) * (0.11 + 0.29 * zoom);
      const y = 0.05 + 0.12 * s - 0.14 * zoom;
      shoulder.set(c * x + s * y, c * y - s * x);
    }
    front.material.uniforms.tint.value.set(3.8, 3.1 - 1.8 * age, 2.7 - 2.6 * age, brightness);

    side.rotation.z = Math.atan2(eye.y, eye.x);
    side.scale.set(1, spread * 0.52, width * this.length * (0.9 + 0.7 * age));
    side.material.uniforms.tint.value.set(2.3, 1.65 - age, 1.15 - age, brightness);
  }
}
