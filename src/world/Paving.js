import { ShaderChunk } from 'three';

// PavingStones138 covers 125 × 250 cm. Materials sets the 1:2 aspect
// ratio on all three maps. worldUV supplies metres along the short edge.
export const PAVING_WIDTH = 1.25;

// The masonry chips in the colour scan can be smaller than a pixel in
// the distance. Keep their contrast in hand while preserving the seams.
// At short range the camera sees into the gaps between stones. Height,
// roughness and cavity visibility occupy the three channels of one map.
const courses = /* glsl */`
  vec2 paverUV = vMapUv;
  vec2 paverDx = dFdx(paverUV), paverDy = dFdy(paverUV);
  if (uUnifyMode < .5 && vUWN.y > .9) {
    // Courses wander over metres, never jump at a mesh boundary. Each
    // transverse offset is shared by colour, surface slope and depth.
    vec2 street = vUWP.xz;
    vec2 drift = .047 * sin(street.yx * vec2(1.21,1.44) + street * vec2(.54,-.38))
               + .021 * sin(street.yx * vec2(-2.08,1.93) + street * vec2(.83,.72));
    const vec2 perMetre = vec2(.8,.4);
    paverUV += drift * perMetre;
    vec3 eye = cameraPosition - vUWP;
    float reach = (1. - smoothstep(4.,11.,length(eye))) *
                  smoothstep(.09,.32,eye.y/max(length(eye),.001));
    if (reach > 0.) {
      // The displacement range follows the slopes of the normal scan.
      // One correction to the first intersection keeps the foreground
      // lips in front as the viewing direction reverses.
      vec2 ray = (.022 * reach / max(eye.y,.1)) * eye.xz * perMetre;
      float h = textureGrad(roughnessMap,paverUV,paverDx,paverDy).r - .72;
      float nextH = textureGrad(roughnessMap,paverUV+h*ray,paverDx,paverDy).r - .72;
      paverUV += ray * mix(h,nextH,.58);
    }
  }
  vec4 paverData = textureGrad(roughnessMap,paverUV,paverDx,paverDy);
  vec4 sampledDiffuseColor = textureGrad(map,paverUV,1.28*paverDx,1.28*paverDy);
  sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,vec3(.33,.303,.232),.17);
  if (uUnifyMode < .5) sampledDiffuseColor.rgb *= mix(1.,paverData.b,.63);
  diffuseColor *= sampledDiffuseColor;
`;

export function laidPaving(material) {
  if (!material.map || !material.normalMap || !material.roughnessMap) return;
  const prepare=material.onBeforeCompile, key=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>key()+'|laidPaving';
  material.onBeforeCompile=(shader,renderer)=>{
    prepare.call(material,shader,renderer);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',courses)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * paverData.g;')
      .replace('#include <normal_fragment_maps>',ShaderChunk.normal_fragment_maps.replace(
        'texture2D( normalMap, vNormalMapUv )','textureGrad(normalMap,paverUV,paverDx,paverDy)'));
  };
}
