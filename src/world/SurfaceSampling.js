import { ShaderChunk, Vector4 } from 'three';

// Linear means of the base-colour scans. Avoid the low-contrast zones
// left by averaging two independent samples of the same surface.
// The last component scales the sampling footprint.
const loose={
  concreteFloor: [.384,.240,.134,1],
  ground: [.108,.091,.071,1.18],
  concrete: [.482,.482,.482,1],
  concreteDirty: [.286,.249,.175,1],
};

// Choose adjoining members of a sequence of translated scans. When
// phase crosses an integer, B from the old pair is A of the next one.
// Weight with a fixed world field. Only the original derivatives reach
// the samplers, including where a new pair is selected.
const aggregate = /* glsl */`
  vec2 plan = vMapUv*.129 + vUWP.y*.013 + vUWP.xz*.019;
  float phase = dot(textureLod(uNoise,plan,4.).rg,vec2(6.7,2.8));
  vec2 pair = vec2(floor(phase),9.);
  shiftA = ironGrainShift(pair);
  shiftB = ironGrainShift(pair+vec2(1.,0.));
  crossfade = smoothstep(.14,.86,fract(phase));
`;

// The ceramic floor has six rows of six tiles per scan. Exchange full
// pieces at the grout centre. At grazing angles the footprint can span
// several pieces, so return gradually to the original, prefiltered grid.
const ceramic = /* glsl */`
  vec2 piece = floor(vMapUv*6.);
  vec2 choice = floor(ironGrainShift(piece+vec2(3.,17.))*6.);
  shiftA = (choice-mod(piece,6.))/6.;
  crossfade = smoothstep(.085,.34,6.*max(length(floorDx),length(floorDy)));
`;

const sampleFloor = /* glsl */`
  vec2 floorDx=dFdx(vMapUv), floorDy=dFdy(vMapUv);
  vec2 shiftA=vec2(0.), shiftB=vec2(0.);
  float crossfade=0.;
  if (uUnifyMode<.5) {
    #ifdef IRON_TILE
      ${ceramic}
    #else
      ${aggregate}
      // The 2K aggregate scan has high-frequency white gravel among
      // dark stones. Limit its sparkle while it recedes down the yard.
      floorDx *= uAggregate.w;
      floorDy *= uAggregate.w;
    #endif
  }
  vec4 sampledDiffuseColor=textureGrad(map,vMapUv+shiftA,floorDx,floorDy);
  vec3 floorSlope=textureGrad(normalMap,vNormalMapUv+shiftA,floorDx,floorDy).xyz;
  float floorRough=textureGrad(roughnessMap,vRoughnessMapUv+shiftA,floorDx,floorDy).g;
  if (crossfade>0.) {
    vec3 b=textureGrad(map,vMapUv+shiftB,floorDx,floorDy).rgb;
    vec3 bn=textureGrad(normalMap,vNormalMapUv+shiftB,floorDx,floorDy).xyz;
    float br=textureGrad(roughnessMap,vRoughnessMapUv+shiftB,floorDx,floorDy).g;
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,b,crossfade);
    floorSlope=mix(floorSlope,bn,crossfade);
    floorRough=mix(floorRough,br,crossfade);
    #ifndef IRON_TILE
      float contrast=inversesqrt(1.-1.83*crossfade*(1.-crossfade));
      sampledDiffuseColor.rgb=clamp(uAggregate.rgb+(sampledDiffuseColor.rgb-uAggregate.rgb)*contrast,0.,1.);
      floorSlope.xy=.5+(floorSlope.xy-.5)*mix(1.,contrast,.55);
    #endif
  }
  diffuseColor *= sampledDiffuseColor;
`;

export function surfaceSampling(material) {
  const tiles=material.name==='tiles', mean=loose[material.name];
  if ((!tiles && !mean) || !material.map || !material.normalMap || !material.roughnessMap) return;
  const key=material.customProgramCacheKey.bind(material), compile=material.onBeforeCompile;
  material.customProgramCacheKey=()=>key()+(tiles?'|ceramic':'|aggregate');
  material.onBeforeCompile=function(shader,renderer) {
    compile.call(this,shader,renderer);
    if (mean) shader.uniforms.uAggregate={value:new Vector4(...mean)};
    const prefix=tiles?'#define IRON_TILE\n':'uniform vec4 uAggregate;\n';
    shader.fragmentShader=prefix+shader.fragmentShader
      .replace('#include <map_fragment>',sampleFloor)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor = roughness * floorRough;')
      .replace('#include <normal_fragment_maps>',ShaderChunk.normal_fragment_maps.replace(
        'texture2D( normalMap, vNormalMapUv ).xyz','floorSlope'));
  };
}
