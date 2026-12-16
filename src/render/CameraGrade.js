// Used after ACES in the world grade and in the native-resolution FSR composite.
// The HUD is drawn separately and never passes through this curve.
export const cameraGrade = /* glsl */`
vec3 grade(vec3 c0) {
  vec3 c = max(c0 * exposure, 0.0);
  c = pow(c, vec3(1.0 / 2.2));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c += shadowTint * (1.0 - smoothstep(0.0, 0.55, l)) + highTint * smoothstep(0.4, 1.0, l);
  c = c * gain + lift * (1.0 - c);
  c = pow(max(c, 0.0), 1.0 / gammaV);
  vec3 s = c * c * (3.0 - 2.0 * c);
  c = mix(c, s, contrast);
  float l2 = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Keep color separation in the middle of the exposure range. Roll
  // chroma off at the toe and shoulder to avoid neon blacks and clipped signs.
  float chroma = 0.84 + 0.16 * smoothstep(0.015, 0.23, l2) - 0.26 * smoothstep(0.66, 1.0, l2);
  c = mix(vec3(l2), c, saturation * chroma);
  return pow(clamp(c, 0.0, 1.0), vec3(2.2));
}`;
