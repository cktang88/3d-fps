// A stationary separable filter for the directional depth cache. For each
// pair of adjacent weights, one bilinear comparison at their weighted
// centre integrates both taps. Fractional offsets follow the shadow texel,
// so moving the camera never rotates the sample pattern.
//
// The 3x3 binomial filter has four hardware taps. The larger, 4096-wide
// maps use nine for a 5x5 footprint. Low keeps one hardware comparison.
const filter = /* glsl */`
float sunCompare(sampler2DShadow tex, vec3 p, vec2 pitch, vec2 slope, vec2 offset) {
  float depth = p.z + dot(slope,offset);
  return texture(tex, vec3(p.xy + offset*pitch,depth));
}

float getShadow(sampler2DShadow tex, vec2 size, float intensity, float bias, float radius, vec4 position) {
  vec3 p = position.xyz / position.w;
  vec2 pitch = 1. / size;
  // Derivatives give the receiver's depth change per light-space texel.
  // Bound it on edge-on triangles. One more fraction of a texel accounts
  // for the two depths inside each hardware interpolation.
  vec3 dp = vec3(p.xy*size,p.z);
  vec3 dx = dFdx(dp), dy = dFdy(dp);
  vec3 plane = cross(dx,dy);
  vec2 slope = abs(plane.z) > 1e-8 ? clamp(-plane.xy/plane.z,vec2(-.0025),vec2(.0025)) : vec2(0.);
  p.z += bias - min(.0025, .82 * dot(abs(slope),vec2(1.)));
  if (any(lessThan(p.xy,vec2(0.))) || any(greaterThan(p,vec3(1.)))) return 1.;
  if (radius < .5) return mix(1.,texture(tex,p),intensity);

  vec2 f = fract(dp.xy-.5);
  float s;
  if (size.x < 3072.) {
    // Convolve [1,2,1] with the fractional shift, then pair neighbours.
    vec2 a = 3.-2.*f, b = 1.+2.*f;
    vec2 lo = -1.-f+(2.-f)/a, hi = 1.-f+f/b;
    s = (a.x*a.y*sunCompare(tex,p,pitch,slope,lo)
      + b.x*a.y*sunCompare(tex,p,pitch,slope,vec2(hi.x,lo.y))
      + a.x*b.y*sunCompare(tex,p,pitch,slope,vec2(lo.x,hi.y))
      + b.x*b.y*sunCompare(tex,p,pitch,slope,hi)) * (1./16.);
  } else {
    // [1,4,6,4,1] becomes three pairs. The middle weight is constant.
    vec2 a = 5.-4.*f, c = 1.+4.*f;
    vec2 lo = -2.-f+(4.-3.*f)/a, mid = .4-.8*f, hi = 2.-f+f/c;
    s = (a.x*a.y*sunCompare(tex,p,pitch,slope,lo)
      + 10.*a.y*sunCompare(tex,p,pitch,slope,vec2(mid.x,lo.y))
      + c.x*a.y*sunCompare(tex,p,pitch,slope,vec2(hi.x,lo.y))
      + a.x*10.*sunCompare(tex,p,pitch,slope,vec2(lo.x,mid.y))
      + 100.*sunCompare(tex,p,pitch,slope,mid)
      + c.x*10.*sunCompare(tex,p,pitch,slope,vec2(hi.x,mid.y))
      + a.x*c.y*sunCompare(tex,p,pitch,slope,vec2(lo.x,hi.y))
      + 10.*c.y*sunCompare(tex,p,pitch,slope,vec2(mid.x,hi.y))
      + c.x*c.y*sunCompare(tex,p,pitch,slope,hi)) * (1./256.);
  }
  return mix(1.,s,intensity);
}
`;

// Keep Three's point, VSM and basic paths intact. Fall back to the native
// chunk on an upstream signature or block change.
export function stableSunFilter(source) {
  const start = source.indexOf('float getShadow( sampler2DShadow shadowMap,');
  const end = source.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )',start);
  if (start<0 || end<start || !source.slice(start,end).includes('vogelDiskSample( 4, 5, phi )')) return source;
  return source.slice(0,start)+filter+source.slice(end);
}
