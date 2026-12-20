import { MeshStandardMaterial } from 'three';

// The existing Bricks097 scan shows alternating header and stretcher courses.
// Each rectangle is a brick and its share of the surrounding lime mortar,
// measured from the top left in the 2048 × 1024 colour and normal maps.
// Some run through an edge of this seamless scan. Use the same normalized
// address for the half-resolution roughness map.
const BRICKS = /* glsl */ `
const vec4 depotCuts[64] = vec4[64](
  // Headers
  vec4(1881, 642, 128, 60), vec4(2012, 643, 128, 59), vec4(259, -3, 122, 62), vec4(1771, 126, 131, 60),
  vec4(1627, 639, 125, 59), vec4(1920, -1, 122, 58), vec4(1756, 641, 121, 59), vec4(220, 638, 127, 62),
  vec4(1878, 766, 122, 63), vec4(-2, 0, 127, 55), vec4(1498, 643, 122, 59), vec4(993, 380, 128, 53),
  vec4(512, -2, 128, 59), vec4(384, -1, 126, 58), vec4(712, 765, 120, 61), vec4(372, 126, 128, 58),
  vec4(975, 637, 127, 63), vec4(2004, 769, 125, 55), vec4(1001, 126, 130, 61), vec4(1620, 509, 126, 60),
  vec4(592, 769, 118, 59), vec4(116, 124, 128, 64), vec4(878, 126, 119, 58), vec4(1234, 504, 125, 64),
  // Stretchers
  vec4(49, 190, 250, 58), vec4(1807, 704, 254, 59), vec4(66, 958, 246, 60), vec4(1180, 574, 245, 59),
  vec4(933, 571, 240, 61), vec4(1723, 63, 248, 60), vec4(1433, 574, 239, 61), vec4(1555, 703, 250, 62),
  vec4(196, 63, 249, 60), vec4(1839, 190, 250, 60), vec4(303, 191, 251, 59), vec4(1687, 571, 249, 64),
  vec4(1589, 191, 237, 60), vec4(1942, 572, 247, 63), vec4(1679, 833, 251, 60), vec4(772, 711, 235, 52),
  vec4(457, 64, 255, 61), vec4(1988, 62, 248, 64), vec4(20, 709, 241, 52), vec4(703, 63, 253, 59),
  vec4(1279, 707, 270, 62), vec4(411, 571, 248, 65), vec4(277, 440, 252, 63), vec4(1212, 826, 247, 63),
  // Salt and frost damage, headers
  vec4(1653, 2, 129, 55), vec4(131, -2, 125, 58), vec4(473, 507, 129, 55), vec4(986, 511, 113, 54),
  vec4(89, 765, 125, 62), vec4(618, 248, 128, 74), vec4(641, -10, 128, 68), vec4(212, 366, 119, 69),
  // Salt and frost damage, stretchers
  vec4(961, 60, 248, 62), vec4(1022, 709, 250, 58), vec4(323, 961, 245, 53), vec4(546, 442, 245, 52),
  vec4(278, 707, 238, 54), vec4(1076, 447, 217, 53), vec4(811, 445, 216, 51), vec4(1843, 953, 260, 64)
);
`;

// Work in metres after rotation, so a wall section above or below a window
// keeps the bond on either side. The normal map needs this continuous basis
// even when two adjacent bricks come from different parts of the scan.
const WALL = /* glsl */ `
vec2 wallUV = abs(vUWN.y) > .5 ? vUWP.xz : abs(vUWN.x) > .5 ? vUWP.zy : vUWP.xy;
#ifdef USE_MAP
  vMapUv = wallUV;
#endif
#ifdef USE_NORMALMAP
  vNormalMapUv = wallUV;
#endif
`;

const BOND = /* glsl */ `
#ifdef USE_MAP
  // Fifty 68 mm courses per floor. Half a brick stagger between stretcher
  // courses. The headers straddle the intervening joints.
  // Exposed horizontal returns show the 200 × 100 mm bed of the unit.
  bool bed = abs(vUWN.y) > .5;
  float pitch = bed ? .1 : .068;
  int row = int(floor(vMapUv.y / pitch));
  bool header = !bed && (row & 1) != 0;
  vec2 unit = vec2(header ? .1 : .2, pitch);
  float phase = header || (row & (bed ? 1 : 2)) != 0 ? .5 : 0.;
  vec2 grid = vMapUv / unit + vec2(phase, 0.);
  int column = int(floor(grid.x));
  vec2 local = fract(grid);

  // Constant over the face, including where a brick spans two wall meshes.
  float along = (float(column) + .5 - phase) * unit.x;
  float crossWall = (float(row) + .5) * pitch;
  float height = bed ? vUWP.y : crossWall;
  vec2 plan = bed ? vec2(along, crossWall) :
    abs(vUWN.x) > .5 ? vec2(vUWP.x, along) : vec2(along, vUWP.z);
  // Drain stacks stand 250 mm out from the four office corners. Splash
  // and salt damage fall away towards dry courses above the pavement.
  vec2 d = abs(plan - vec2(-2., 38.)) - vec2(12.25, 6.25);
  float pipe = 1. - smoothstep(.045, .28, dot(d, d));
  float damp = max(pipe * (1. - smoothstep(.23, 3., height)), 1. - smoothstep(.13, .86, height));

  uint face = uint(round(dot(vUWN, vec3(2., 3., 4.)) + 8.));
  uint seed = uint(column) * 1033u ^ uint(row) * 14983u ^ face * 211u;
  // Wellons lowbias32 finalizer.
  seed ^= seed >> 16u;
  seed *= 0x7feb352du;
  seed ^= seed >> 15u;
  seed *= 0x846ca68bu;
  seed ^= seed >> 16u;
  // Disjoint choices for neighbours avoid two identical chips side by side.
  int slot = (column + (row & 2) + int((uint(row) * 2654435769u) >> 30u)) & 3;
  int pick = slot + 4 * int(seed % 6u) + (header ? 0 : 24);
  if (float(seed >> 16u) < 65535. * (.018 + .2 * damp))
    pick = 48 + slot + int((seed >> 8u) & 4u) + (header ? 0 : 8);
  vec4 cut = depotCuts[pick];
  float flip = (seed & 4096u) == 0u ? 1. : -1.;

  // Trim the broad beds to the measured joint. Flip addresses in Y from
  // the source image. Derivatives come from the unbroken wall, with the
  // same transform as each crop, so a cut doesn't select a distant mip.
  vec2 scale = (cut.zw - vec2(1.2, 3.)) * vec2(flip, 1.) / vec2(2048., 1024.);
  vec2 centre = vec2(0., 1.) + (cut.xy + .5 * cut.zw) / vec2(2048., -1024.);
  vec2 piece = centre + (local - .5) * scale;
  vec2 dx = dFdx(vMapUv), dy = dFdy(vMapUv);
  // Use an explicit mip. Some anisotropic drivers derive a footprint
  // from neighbouring addresses even for an explicit-gradient sample.
  // Weight the long axis less to keep courses distinct at a grazing angle.
  vec2 sourceSize = vec2(textureSize(map, 0));
  vec2 density = scale * sourceSize / unit;
  vec2 gx = dx * density, gy = dy * density;
  float a = dot(gx, gx), b = dot(gy, gy);
  float level = .5 * log2(max(1e-8, mix(min(a, b), max(a, b), .21)));
  vec3 clay = textureLod(map, piece, level).rgb;
  // Keep a continuous mortar centre despite differences between scanned
  // edges. At distance the mip already includes both halves of a joint.
  vec2 rim = min(local, 1. - local) * unit;
  float join = (1. - smoothstep(0., .0036, min(rim.x, rim.y))) *
    (1. - smoothstep(.002, .011, max(length(dx), length(dy))));
  float lime = saturate(1. - 14. * (clay.r - clay.g)) * smoothstep(.094, .185, clay.g);
  float fired = .9 + .2 * float((seed >> 3u) & 65535u) / 65535.;
  clay *= (1. - .48 * lime) * mix(fired, 1., lime);
  clay = mix(clay, vec3(.177, .156, .119), join);
  // Near two pixels per course, blend towards the measured linear
  // average of the dry faces. Retain the larger humidity and grime fields.
  vec2 span = max(abs(dx), abs(dy));
  float fade = smoothstep(.24, .72, max(span.x * 10., span.y / pitch));
  clay = mix(clay, vec3(.171, .095, .059), fade);
  diffuseColor.rgb *= (1.30 - .17 * damp) * clay;
#endif
`;

const ROUGHNESS = /* glsl */ `
float roughnessFactor = roughness;
#if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
  float bias = log2(float(textureSize(roughnessMap, 0).x) / sourceSize.x);
  float jointRoughness = textureLod(roughnessMap, piece, level + bias).g;
  roughnessFactor *= mix(mix(jointRoughness, .72, join), .61, fade);
#endif
`;
const RELIEF = /* glsl */ `
#if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
  vec3 relief = textureLod(normalMap, piece, level).xyz * 2. - 1.;
  relief.xy *= normalScale * vec2(flip, 1.) * (1. - .9 * join) * (1. - fade);
  normal = normalize(tbn * relief);
#endif
`;

export function depotMasonry(mats) {
  const base = mats.get('brick');
  const wall = new MeshStandardMaterial({
    map: base.map, roughnessMap: base.roughnessMap, normalMap: base.normalMap,
    color: base.color, roughness: base.roughness, normalScale: base.normalScale,
  });
  wall.name = 'depotBond';
  wall.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>' + WALL);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + BRICKS)
      .replace('#include <map_fragment>', BOND)
      .replace('#include <roughnessmap_fragment>', ROUGHNESS)
      .replace('#include <normal_fragment_maps>', RELIEF);
  };
  wall.customProgramCacheKey = () => 'depotBond';
  mats.applyUnify(wall, base.userData.unify);
  mats.surfaceOf.set(wall, mats.surface(base));
  return wall;
}
