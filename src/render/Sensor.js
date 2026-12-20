import { HalfFloatType, LinearFilter, Quaternion, RedFormat, ShaderMaterial, Uniform, Vector3,
  Vector4, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ExposureClock, shelterStops } from './DayMeter.js';

// Interpolate shutter times in stops. Use the existing damped incident
// exposure, independent of what the player is holding or aiming at.
export function shutterSeconds(night, clearDayGain) {
  if (night) return 1 / 72;
  const shaded = 1 / 110;
  if (!(clearDayGain > 0) || !Number.isFinite(clearDayGain)) return shaded;
  const open = .0015;
  const shelter = Math.min(1, Math.max(0, Math.log2(clearDayGain) / shelterStops));
  return open * Math.pow(shaded / open, shelter);
}

// Estimate camera travel and turn in the current camera basis. There
// is no rendered history to reproject. A new camera, a pause, a cut, or
// disabling motion invalidates the previous pose instead of trailing it.
export class Shutter {
  constructor() {
    this.rotation = new Vector3();
    this.travel = new Vector3();
    this.projection = new Vector4(1, 1, 1, 0);
    this.previous = new Quaternion();
    this.position = new Vector3();
    this.delta = new Quaternion();
    this.valid = false;
  }
  update(camera, dt, active, night, clearDayGain) {
    this.rotation.setScalar(0);
    this.travel.setScalar(0);
    if (!active || !(dt > 0 && dt <= .10)) {
      this.valid = false;
      return;
    }
    const q = camera.quaternion, p = camera.projectionMatrix.elements;
    const usable = this.valid && this.night === night &&
      Math.abs(p[0] / this.projection.x - 1) < .015 &&
      Math.abs(p[5] / this.projection.y - 1) < .015 &&
      camera.position.distanceToSquared(this.position) < 1;
    if (usable) {
      const d = this.delta.copy(this.previous).invert().multiply(q);
      // Above 16 degrees between two frames assume a cut. For these
      // short arcs 2 sin(angle/2) is within .33% of the angle.
      if (Math.abs(d.w) > .99027) {
        const duration = shutterSeconds(night, clearDayGain);
        this.rotation.set(d.x, d.y, d.z).multiplyScalar(2 * Math.sign(d.w) * duration / dt);
        if (this.rotation.lengthSq() < 1e-8) this.rotation.setScalar(0);
        // Express world displacement in the camera basis used by the depth buffer.
        this.travel.copy(camera.position).sub(this.position)
          .applyQuaternion(this.delta.copy(q).invert()).multiplyScalar(duration / dt);
        if (this.travel.lengthSq() < 1e-8) this.travel.setScalar(0);
      }
    }
    // Reciprocal depth is affine in perspective depth. Include the current
    // near plane in case the player camera shortened it for clearance.
    this.projection.set(p[0], p[5], 1 / camera.near, 1 / camera.far);
    this.previous.copy(q);
    this.position.copy(camera.position);
    this.night = night;
    this.valid = true;
  }
}

// A five-point symmetric shutter on the world only. For tangent-plane
// coordinates p the instantaneous displacement is d = omega x p, followed
// by differentiating the perspective divide. Keep glare and bloom, both
// already filtered, out of the high-frequency difference.
export const shutterShader = /* glsl */`
uniform vec3 sensorTurn;
uniform vec4 sensorProjection;
uniform vec3 sensorTravel;
vec3 shutterDelta(vec2 uv) {
  bool moving = dot(sensorTravel, sensorTravel) > 0.0;
  bool turning = dot(sensorTurn, sensorTurn) > 0.0;
  if (!moving && !turning) return vec3(0.0);
  vec3 p = vec3((2.0 * uv - 1.0) / sensorProjection.xy, -1.0);
  vec3 d = cross(sensorTurn, p);
  vec2 du = .5 * sensorProjection.xy * (d.xy + d.z * p.xy);
  if (moving) {
    float depth = readDepth(uv);
    // Translation depends on the current surface depth. Bilinear taps already
    // spread energy below one pixel, so taper short travel before adding it.
    float invZ = depth < 1.0 ? mix(sensorProjection.z, sensorProjection.w, depth) : 0.0;
    vec2 moveUV = .5 * sensorProjection.xy * (sensorTravel.xy + sensorTravel.z * p.xy) * invZ;
    vec2 pixels = abs(moveUV / texelSize);
    float limit = min(2.5, (2.5 / 720.0) / texelSize.y);
    float weight = min(1.0, limit / max(length(pixels), 1e-5));
    du += moveUV * min(vec2(1.0), pixels / 2.65) * weight;
  }
  if (!turning) {
    // Travel alone keeps both taps on each side in a single bilinear cell.
    // The linear and quadratic weights at .2 and .4 match one tap at 1/3.
    vec3 sides = texture2D(inputBuffer, uv - du / 3.0).rgb
               + texture2D(inputBuffer, uv + du / 3.0).rgb;
    return .36 * (sides - 2.0 * texture2D(inputBuffer, uv).rgb);
  }
  float span = length(du / texelSize);
  // Six source pixels at most, proportionally less at low resolution.
  float maxSpan = min(6.0, .006 / texelSize.y);
  vec2 stepUV = .2 * du * min(1.0, maxSpan / max(span, 1e-5));
  vec3 sum = texture2D(inputBuffer, uv - 2.0 * stepUV).rgb
           + texture2D(inputBuffer, uv - stepUV).rgb
           + texture2D(inputBuffer, uv + stepUV).rgb
           + texture2D(inputBuffer, uv + 2.0 * stepUV).rgb;
  return .2 * (sum - 4.0 * texture2D(inputBuffer, uv).rgb);
}
`;

// The phone's broad local gain, measured separately from its tone curve.
// Compute on a tiny grid so the blur footprint is angular and independent
// of dynamic resolution. Two draws only for the phone, no readback.
const vertexShader = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}
`;

const logLuminance = /* glsl */`
uniform sampler2D source;
uniform float meter;
varying vec2 vUv;
void main() {
  float total = 0.0;
  for (int j = 0; j < 4; ++j) for (int i = 0; i < 4; ++i) {
    vec2 offset = (vec2(float(i), float(j)) - 1.5) / vec2(192.,120.);
    vec3 rgb = texture2D(source, vUv + offset).rgb;
    float l = dot(rgb, vec3(.2126, .7152, .0722)) * meter;
    total += log2(max(l, 1./256.));
  }
  gl_FragColor = vec4(total / 16., 0., 0., 1.);
}
`;

const localGain = /* glsl */`
uniform sampler2D source;
varying vec2 vUv;
void main() {
  float mean = 0.;
  for (int j=0; j<5; ++j) for (int i=0; i<8; ++i)
    mean += texture2D(source, (vec2(float(i),float(j)) + .5) / vec2(8.,5.)).r;
  mean /= 40.;
  float sum = 0., weight = 0.;
  for (int j=-4; j<=4; ++j) for (int i=-4; i<=4; ++i) {
    vec2 t = vec2(float(i),float(j)) * .625;
    float w = exp(-.5 * dot(t,t));
    float logL = texture2D(source, vUv + t * vec2(.1125, .15)).r;
    sum += clamp(logL - mean, -4., 4.) * w;
    weight += w;
  }
  // Calibration coordinates run down from the top edge of the photo.
  float v = 1. - 2. * vUv.y;
  float gain = .05*v*v + .06*v - .073*sum/weight;
  gl_FragColor = vec4(clamp(gain,-.32,.38), 0., 0., 1.);
}
`;

function stage(width, height, fragmentShader) {
  const target = new WebGLRenderTarget(width, height, {
    format: RedFormat, type: HalfFloatType, depthBuffer: false,
    minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false,
  });
  const material = new ShaderMaterial({
    uniforms: { source: new Uniform(null), meter: new Uniform(1) },
    vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false,
  });
  return { target, material };
}

// A small correction to the incident meter when looking into a bright
// doorway or turning back into shade. The center carries more weight.
// Integrate in log space and limit the sky, point lights and black frames.
// One fragment writes the next correction. Neither input leaves the GPU.
const actionMeter = /* glsl */`
uniform sampler2D source;
uniform sampler2D history;
uniform float meter;
uniform float anchor;
uniform float shelteredAnchor;
uniform float sensitivity;
uniform float dt;
uniform bool resetMeter;
void main() {
  float sum = 0., weight = 0.;
  for (int y=0; y<10; y++) {
    for (int x=0; x<16; x++) {
      vec2 uv = (vec2(x,y) + .5) / vec2(16.,10.);
      vec2 p = uv * 2. - 1.;
      float w = .30 + exp(-2. * dot(p,p));
      vec3 rgb = texture2D(source, uv).rgb;
      float Y = dot(rgb,vec3(.2126,.7152,.0722)) * meter;
      // An invalid tap cannot be allowed to poison every subsequent frame.
      if (isnan(Y) || isinf(Y)) continue;
      sum += w * log2(clamp(Y,1./128.,2.));
      weight += w;
    }
  }
  // Twilight applies to open skies. A room lit by its own fixtures can
  // retain its daytime brightness. Ease back as incident light falls.
  float ref = mix(anchor, shelteredAnchor, smoothstep(.50, ${shelterStops}, log2(max(.0001, meter))));
  float delta = weight > 0. ? ref - sum / weight : 0.;
  float ev = clamp(sensitivity * sign(delta) * max(abs(delta) - .18, 0.), -.18, .20);
  if (!resetMeter) {
    float last = texture2D(history, vec2(.5)).r;
    if (isnan(last) || isinf(last)) last = ev;
    float stepEV = (ev-last) * (1. - exp(-dt/(ev < last ? .35 : .60)));
    ev = last + clamp(stepEV, -.5*dt, .5*dt);
  }
  gl_FragColor = vec4(ev,0.,0.,1.);
}
`;

export class ActionExposure {
  constructor() {
    const { target, material } = stage(1,1,actionMeter);
    this.targets = [target, target.clone()];
    this.quad = new FullScreenQuad(material);
    this.u = material.uniforms;
    Object.assign(this.u, {
      history: new Uniform(null), dt: new Uniform(0),
      anchor: new Uniform(0), shelteredAnchor: new Uniform(0),
      sensitivity: new Uniform(.21), resetMeter: new Uniform(true),
    });
    this.clock = new ExposureClock();
    this.orientation = new Quaternion();
    this.index = -1;
  }
  reset() { this.index = -1; }
  render(renderer, texture, camera, now, anchor, aiming, night) {
    const { clock, u, targets, index } = this;
    // Cut across a teleport, time reset or change of lighting program.
    // A frozen QA view may rotate to another shot at the very same time.
    const newView = now === clock.time && (Math.abs(camera.quaternion.dot(this.orientation)) < .999 ||
      camera.position.distanceToSquared(clock.last) > .0001 || this.fov !== camera.fov);
    clock.step(camera.position, now, index < 0 || anchor !== u.anchor.value || newView);
    this.fov = camera.fov;
    this.orientation.copy(camera.quaternion);
    if (!clock.cut && (aiming || clock.dt === 0)) return targets[index].texture;
    const next = index === 0 ? 1 : 0;
    const oldTarget = renderer.getRenderTarget();
    try {
      u.source.value = texture;
      u.history.value = clock.cut ? null : targets[index].texture;
      u.meter.value = renderer.toneMappingExposure;
      u.anchor.value = anchor;
      u.shelteredAnchor.value = night ? anchor : -3.15;
      u.sensitivity.value = night ? .14 : .21;
      u.dt.value = clock.dt;
      u.resetMeter.value = clock.cut;
      renderer.setRenderTarget(targets[next]);
      this.quad.render(renderer);
      this.index = next;
      return targets[next].texture;
    } catch (error) {
      this.reset();
      throw error;
    } finally {
      u.source.value = u.history.value = null;
      renderer.setRenderTarget(oldTarget);
    }
  }
  dispose() {
    this.quad.material.dispose();
    this.quad.dispose();
    for (const target of this.targets) target.dispose();
  }
}

export class PhoneExposure {
  constructor() {
    this.down = stage(48,30,logLuminance);
    this.blur = stage(24,15,localGain);
    this.quad = new FullScreenQuad(this.down.material);
    this.blur.material.uniforms.source.value = this.down.target.texture;
  }
  render(renderer, texture) {
    const oldTarget = renderer.getRenderTarget();
    const { down, blur, quad } = this;
    try {
      down.material.uniforms.source.value = texture;
      down.material.uniforms.meter.value = renderer.toneMappingExposure;
      quad.material = down.material;
      renderer.setRenderTarget(down.target);
      quad.render(renderer);
      quad.material = blur.material;
      renderer.setRenderTarget(blur.target);
      quad.render(renderer);
    } finally {
      renderer.setRenderTarget(oldTarget);
      down.material.uniforms.source.value = null;
    }
    return blur.target.texture;
  }
  dispose() {
    for (const stage of [this.down, this.blur]) {
      stage.material.dispose();
      stage.target.dispose();
    }
    this.quad.dispose();
  }
}
