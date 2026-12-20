// The texture holds a photographed cloud deck and its broad illumination.
// Project the small bright solar disc at the actual shadow direction.
// skySpecGain samples the same weather response for specular reflections.
export const DAY_SKY = /* glsl */`
{
  vec3 direction = normalize(vSkyDir);
  float facing = clamp(dot(direction, uSkyParams.xyz),0.,1.);
  float cloud = max(0., uSkyParams.w);
  float low = 1. - smoothstep(.22,.65,uSkyParams.y);
  float side = smoothstep(.01,.56,direction.y)*(1.-pow(facing,6.));
  vec3 luminance = vec3(.2126,.7152,.0722);
  vec3 source = min(texture2D(map, vMapUv).rgb,vec3(12.));
  float level = dot(source,luminance);
  vec3 sky = source / (1. + .15 * level);
  vec3 grey = vec3(.83,.91,1.) * (level / (1. + .19 * level));
  sky = mix(sky, grey, cloud * .64);
  sky = mix(sky, sky * vec3(.66,.75,.94), side * low);
  sky *= diffuseColor.rgb;
  float horizon = 1. - smoothstep(.0,.15+.17*cloud,direction.y);
  sky = mix(sky, uSkyHaze, horizon*(.34+.50*cloud));
  vec3 warm = mix(vec3(1.,.964,.9),vec3(1.,.51,.215),low);
  float visible = 1. - smoothstep(.04,.82,cloud);
  float forward = pow(facing,14.);
  float halo = .40*forward + .54*pow(facing,110.) + 1.85*pow(facing,1450.);
  float angle = length(direction-uSkyParams.xyz);
  // The half angle subtends about 0.27 degrees. Integrate the limb
  // across a pixel so it stays round on low-resolution and scoped draws.
  float footprint = max(1.e-5, .5*(length(dFdx(direction))+length(dFdy(direction))));
  float disc = 1.-smoothstep(.00465-.5*footprint,.00465+.5*footprint,angle);
  sky += warm * (visible*halo + 11.*disc*visible*visible);
  diffuseColor.rgb = sky;
}
`;
