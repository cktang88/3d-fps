import { HalfFloatType, LinearFilter, Quaternion, RedFormat, ShaderMaterial, Uniform, Vector2,
  Vector3, WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { shelterStops } from './DayMeter.js';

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

// Estimate an angular exposure interval in the current camera basis. There
// is no rendered history to reproject. A new camera, a pause, a cut, or
// disabling motion invalidates the previous pose instead of trailing it.
export class Shutter {
  constructor() {
    this.rotation = new Vector3();
    this.projection = new Vector2(1, 1);
    this.previous = new Quaternion();
    this.position = new Vector3();
    this.delta = new Quaternion();
    this.valid = false;
  }
  update(camera, dt, active, night, clearDayGain) {
    this.rotation.setScalar(0);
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
      }
    }
    this.projection.set(p[0], p[5]);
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
uniform vec2 sensorProjection;
vec3 shutterDelta(vec2 uv) {
  if (dot(sensorTurn, sensorTurn) == 0.0) return vec3(0.0);
  vec3 p = vec3((2.0 * uv - 1.0) / sensorProjection, -1.0);
  vec3 d = cross(sensorTurn, p);
  vec2 du = .5 * sensorProjection * (d.xy + d.z * p.xy);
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
