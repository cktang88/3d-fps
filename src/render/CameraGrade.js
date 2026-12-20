// Scale sets the exposure of a neutral patch. Tideway's lamps also reach
// display white sooner. Keep the previous low-health color ratios.
export const dayResponse = Object.freeze({ scale: 7.48, white: 1.04, fade: 0.49 / 0.83 });
export const nightResponse = Object.freeze({ scale: 10.56, white: 1.064, fade: 0.49 });

// Shared by the world and the output-resolution FSR viewmodel. Linear sRGB
// in and out. The canvas pass applies the display encoding once.
// See docs/CAMERA_COLOR.md for the measured curve and the gamut checks.
export const cameraGrade = /* glsl */`
uniform vec3 cameraResponse; // exposure including meter, white scale, health saturation

vec3 grade(vec3 scene) {
  const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
  vec3 x = max(scene, 0.0) * cameraResponse.x;
  float l = dot(x, Y);

  // Couple the channels before the curve. The fourth component tracks
  // neutral gray. Keep a nonzero slope near black and separate midtones.
  vec4 z = vec4(mix(vec3(l), x, 0.63), l);
  vec4 n = z * (z * (z + 0.09) + 0.041);
  vec4 f = n / (n + z * (0.88 * z + 3.55) + 0.95);

  // Keep part of the original color direction as bright channels roll
  // off. Let very bright lamps approach white.
  float m = dot(f.rgb, Y);
  float center = clamp(mix(m, f.a, 0.45) * cameraResponse.y, 0.0, 1.0);
  float chroma = 1.10 - 0.70 * smoothstep(0.29, 0.97, f.a);

  // Retain more of the original color in shade. The adjustment has
  // tapered to zero by 16% linear light, just below middle gray.
  float shade = 1.0 - smoothstep(0.005, 0.16, f.a);
  float gain = (0.316 * chroma + 0.18 * shade) * f.a / max(l, 1e-5);
  vec3 d = 0.455 * (f.rgb - m) + (x - l) * gain;

  // A low blue channel relative to luminance identifies many yellows,
  // oranges and leaf greens. Keep their color without warming gray walls.
  float yellow = (l - x.b) / max(l, 1e-5);
  d *= 1.0 + 0.35 * smoothstep(0.33, 0.80, yellow);
  d *= cameraResponse.y;

  // Compress the whole color vector into the available headroom before
  // a single channel can clip. Start gently at 74% of the distance.
  float hi = max(d.r, max(d.g, d.b)) / max(1.0 - center, 1e-6);
  float lo = -min(d.r, min(d.g, d.b)) / max(center, 1e-6);
  float extent = max(hi, lo);
  float excess = max(extent - 0.74, 0.0);
  float scale = 1.0 - excess * excess / max(extent * (excess + 0.26), 1e-8);
  return clamp(center + d * (scale * cameraResponse.z), 0.0, 1.0);
}`;
