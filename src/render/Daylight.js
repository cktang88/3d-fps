import { lightingData } from './LightingData.js';
import { Data3DTexture, LinearFilter, Vector3 } from 'three';
import { daylightGrids, pitch, originFor, decodeDaylight } from './DaylightGrid.js';

// One map per page, just like the reflection and lamp bakes. Every lit world
// material, including a moving character, reads the same radiance at a point.
export const daylight = {
  uDayGrid: { value: null },
  uDayExtent: { value: new Vector3() },
  uDayOrigin: { value: new Vector3() },
  uDaySky: { value: new Vector3() },
  uDaySun: { value: new Vector3() },
  uDayPhase: { value: new Vector3() },
  uDayStrength: { value: 1 },
};

export async function loadDaylight(id, budget = 6000) {
  daylight.uDayGrid.value?.dispose();
  daylight.uDayGrid.value = null;
  if (!Object.hasOwn(daylightGrids,id)) return;
  const data=await lightingData('daylight',id,decodeDaylight,budget);
  if (!data) return;
  const dims = daylightGrids[id];
  const grid = new Data3DTexture(data, dims[0], 3*dims[1], dims[2]);
  grid.name = id + ' diffuse transport';
  grid.magFilter = grid.minFilter = LinearFilter;
  grid.needsUpdate = true;
  daylight.uDayOrigin.value.fromArray(originFor(dims));
  daylight.uDayExtent.value.fromArray(dims).multiplyScalar(pitch);
  daylight.uDayGrid.value = grid;
}

export function setDaylight(sun, id, time, cloud, scattered = 0, clearFill) {
  const day = time === 'day', dawn = time === 'dawn';
  const cold = id === 'keel';
  daylight.uDayPhase.value.set(+dawn,+day,+(time === 'dusk'));
  const { r,g,b } = sun.color;
  daylight.uDaySun.value.set(r,g,b).multiplyScalar(sun.intensity / Math.PI);
  // Skylight is bluer than the sun in clear air. Clouds bring the two closer.
  const sky = daylight.uDaySky.value;
  if (clearFill) {
    sky.fromArray(clearFill);
    return;
  }
  if (day) sky.set(.54,.69,.92);
  else if (dawn) sky.set(.44,.46,.59);
  else sky.set(.27,.34,.51);
  if (cold) sky.multiplyScalar(1.15);
  sky.lerp(new Vector3(.56,.635,.74).multiplyScalar(day ? 1 : .8),cloud);
  sky.addScaledVector(new Vector3(r,g,b),scattered / Math.PI);
}

export const DAYLIGHT_PARS = /* glsl */`
uniform highp sampler3D uDayGrid;
uniform vec3 uDayOrigin, uDayExtent, uDaySky, uDaySun, uDayPhase;
uniform float uDayStrength;

void daylightAt(vec3 p, vec3 outward, vec3 n, out vec3 fill, out float visibility, out float weight) {
  // Sample on the visible side of a thin wall. Bias with the geometric
  // normal so a strongly embossed surface cannot look through its backing.
  const float h = ${pitch};
  vec3 q = p + outward * (h * .81) - uDayOrigin;
  vec3 inset = min(q, uDayExtent - q);
  weight = uDayStrength * smoothstep(0., 2. * h, min(inset.x, min(inset.y + h, inset.z)));
  vec3 coord = clamp(q, vec3(.5*h), uDayExtent - .5*h) / uDayExtent;
  coord.y /= 3.;
  vec4 openSky = texture(uDayGrid, coord);
  vec4 energy = texture(uDayGrid, coord + vec3(0.,1./3.,0.));
  vec4 surfaces = texture(uDayGrid, coord + vec3(0.,2./3.,0.));

  // First-order cosine convolution of the visible sky. The mean and
  // directional moments of the entire upper hemisphere are .5 and (0,.25,0).
  vec3 moment = (openSky.gba - vec3(.5,0.,.5)) / vec3(3.,4.,3.);
  float sky = clamp(openSky.r * .5 + 2. * dot(n,moment), 0., 1.);
  vec2 rb = 2. * surfaces.rg;
  float green = (1. - dot(rb,vec2(.2126,.0722))) / .7152;
  vec3 tint = mix(vec3(1.), vec3(rb.x,green,rb.y), .68);
  energy = .5 * energy * energy;
  float alignment = clamp(1. + (4. * surfaces.b - 2.) * n.y, .08, 1.96);
  vec3 bounce = (uDaySky * energy.r + uDaySun * dot(uDayPhase,energy.gba)) * tint * alignment;
  float local = 1. - .46 * smoothstep(.21,.76,surfaces.a);
  fill = (sky * uDaySky + bounce) * local;
  visibility = local * clamp(.36 + openSky.r * .84 + energy.r * 1.2, .36, 1.);
}
`;

export const DAYLIGHT_LIGHT = /* glsl */`
#ifdef IRON_DAYLIGHT
  if (uUnifyMode < 1.5 && uDayStrength > 0.) {
    vec3 exterior; float skySpec, blend;
    vec3 geom = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
    vec3 nWorld = inverseTransformDirection(normal, viewMatrix);
    daylightAt(vUWP, geom, nWorld, exterior, skySpec, blend);
    // Preserve the low surrounding fill and all practical lights. The
    // transport coefficients account for daylight only.
    vec3 incident = exterior + vec3(.046,.05,.058);
    vec3 lit = material.diffuseContribution * incident + .13 * reflectedLight.indirectDiffuse;
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, lit, blend);
    reflectedLight.indirectSpecular *= mix(1., skySpec, blend);
  }
#endif
`;
