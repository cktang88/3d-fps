// One underlying camera response. Curve parameters add exposure in stops
// around a fixed middle gray before the shared shoulder and gamut limit.
// The darker terminal uses a smaller shadow change than an outdoor camera.
// See docs/PHOTOGRAPHIC_REALISM.md and tools/qa/camera_profiles.test.mjs.
const neutral = Object.freeze({ curve: [0,0,0,0], chroma: 1 });
const daylight = Object.freeze({ curve: [.20,-.115,-.62,.62], chroma: .78 });
const terminal = Object.freeze({ curve: [.105,.005,-.26,.55], chroma: .86 });
const phone = Object.freeze({ curve: [0,0,0,0], chroma: 1.055 });
export const cameraProfiles = Object.freeze({
  action: { title: 'Action', day: daylight, night: terminal, sharpness: .65 },
  mirrorless: { title: 'Mirrorless', day: neutral, night: neutral, sharpness: 1 },
  phone: { title: 'Phone', day: phone, night: phone, sharpness: 1 },
});
export const defaultCamera = 'action';

export const sensorExposure = /* glsl */`
uniform vec4 cameraCurve;
uniform bool useCameraField;
uniform sampler2D cameraField;
vec3 exposeSensor(vec3 scene, vec2 uv) {
  if (useCameraField) return scene * exp2(texture(cameraField, uv).r);
  if (cameraCurve.x == 0.0) return scene;
  float light = dot(max(scene, 0.0), vec3(.2126, .7152, .0722)) * cameraResponse.x;
  float stops = cameraCurve.x * log2(max(light, 1e-5) / 1.1) + cameraCurve.y;
  return scene * exp2(clamp(stops, cameraCurve.z, cameraCurve.w));
}
`;
