// Reuse the estate's stone scan under the limewash. The same patch drives
// colour and relief, so mortar joints stop at the broken edge of the render.
// The weather pass already has world-scale runoff, contact and fine grain.
const limewash = /* glsl */`
  #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
    vec2 courseUv = vMapUv * vec2(1.04, 0.78);
    vec3 block = texture2D(estateBlock, courseUv).rgb;
    vec3 relief = texture2D(estateRelief, courseUv).rgb * 2.0 - 1.0;
    float pits = clamp(0.57 - sampledDiffuseColor.g + 0.46 * (grain.g - 0.5), -0.5, 0.5);
    float scar = 0.48 * grain.r + 0.28 * n2.g + 0.16 * grain.g + 0.08 * n1.r
      + 0.14 * pits + 0.055 * contact - estateCoat;
    float exposed = smoothstep(-0.012, 0.018, scar) * (1.0 - up);
    float rim = (1.0 - smoothstep(0.008, 0.055, abs(scar))) * (1.0 - up);
    vec3 lime = diffuseColor.rgb * mix(vec3(0.65,0.54,0.41), vec3(1.15,1.11,1.04), grain.r);
    float sandstone = dot(block, vec3(0.52,0.42,0.06));
    vec3 stone = vec3(0.92,0.73,0.56) * (sandstone + 0.025) * (0.69 + 0.43 * n2.r);
    diffuseColor.rgb = mix(lime, stone, exposed * 0.91) * (1.0 - 0.32 * rim - 0.22 * contact);
    normal = normalize(mix(normal, tbn * relief, exposed));
    roughnessFactor += 0.09 * rim + 0.06 * exposed;

    // Splash-back at the foot of the wall and narrow damp seams under
    // the coping gather olive growth. Dry lime flecks survive above it.
    float runoff = grain.a * 0.31 + n2.a * 0.25 + grain.g * 0.26 + grain.r * 0.18;
    float foot = 1.0 - smoothstep(0.11, 0.57, P.y + 0.32 * (grain.r - 0.5));
    float moss = smoothstep(0.64, 0.98, runoff + 0.43 * foot + 0.19 * pits) * (1.0 - up);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.25,0.36,0.15), moss);
    float salt = smoothstep(0.78, 0.95, 0.69 * grain.g + 0.34 * block.r + 0.24 * n2.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72,0.60,0.43), salt * 0.42 * smoothstep(0.48, 0.85, sampledDiffuseColor.g));
  #endif
`;

export function masonry(l) {
  const paving = l.mats.get('paving');
  // Keep the PBR sets aligned. Tints also carry the palette on Low, which
  // skips the chipped finish and both of its extra texture reads.
  paving.color.setHex(0xb6ad9e);
  l.mats.get('ground').color.setHex(0xd3bcaa);
  for (const [key, tint, coat] of [
    ['plaster', 0xd9bf9f, 0.74],
    ['plasterWhite', 0xeed7b3, 0.65],
    ['concreteDirty', 0xfce5cc, 0.74],
    ['concreteWall', 0xd6bc94, 0.46],
    ['chalk', 0xffe7c0, 0.84],
  ]) {
    const mat = l.mats.get(key);
    mat.color.setHex(tint);
    if (!paving.map || !paving.normalMap || !mat.map || !mat.normalMap) continue;
    const compile = mat.onBeforeCompile;
    const cache = mat.customProgramCacheKey() + '|estateStone';
    mat.customProgramCacheKey = () => cache;
    mat.onBeforeCompile = (shader, renderer) => {
      compile.call(mat, shader, renderer);
      shader.uniforms.estateBlock = { value: paving.map };
      shader.uniforms.estateRelief = { value: paving.normalMap };
      shader.uniforms.estateCoat = { value: coat };
      const uniforms = 'uniform sampler2D estateBlock, estateRelief; uniform float estateCoat;\n';
      shader.fragmentShader = uniforms + shader.fragmentShader.replace('patina = broken * uUni2.z;', '$&' + limewash);
    };
  }
}
