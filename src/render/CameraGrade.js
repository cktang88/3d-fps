// Scale sets the exposure of a neutral patch. Tideway's lamps also reach
// display white sooner. Keep the previous low-health color ratios.
export const dayResponse = Object.freeze({ scale: 7.2, white: 1, fade: 0.49 / 0.83 });
export const nightResponse = Object.freeze({ scale: 8.5, white: 1.105, fade: 0.49 });

// Shared by the world and the output-resolution FSR viewmodel. Linear sRGB
// in and out. The canvas pass applies the display encoding once.
// See docs/CAMERA_COLOR.md for the measured curve and the gamut checks.
export const cameraGrade = /* glsl */`
uniform vec3 cameraResponse; // exposure including meter, white scale, health saturation

vec3 grade(vec3 scene) {
  const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
  vec3 x = max(scene, 0.0) * cameraResponse.x;
  float l = dot(x, Y);

  // Develop three partially coupled channels and a neutral patch of
  // the same luminance. Zero maps to black. Bright values approach one.
  vec4 z = vec4(mix(vec3(l), x, 0.68), l);
  vec4 n = z * (z * (z + 3.4) + 0.14);
  vec4 f = n / (n + z * (0.30 * z + 14.1) + 5.8);

  // Keep some of the original color direction as bright channels roll
  // off. This keeps red paint red and lets lamps progress toward white.
  float m = dot(f.rgb, Y);
  float center = clamp(mix(m, f.a, 0.36) * cameraResponse.y, 0.0, 1.0);
  float chroma = 1.10 - 0.75 * smoothstep(0.29, 0.97, f.a);
  vec3 d = 0.74 * (f.rgb - m) + (x - l) * (0.36 * chroma * f.a / max(l, 1e-5));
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
