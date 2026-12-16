// Keel's cold-weather finishes use the same mip-filtered channels as the
// shared weather pass. No per-frame updates, new textures or reflection pass.
function finish(mat, key, code) {
  const compile = mat.onBeforeCompile;
  const base = mat.customProgramCacheKey();
  mat.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      'if (uUnifyMode < 0.5) {\n' + code + '\n}\n#include <emissivemap_fragment>');
  };
  mat.customProgramCacheKey = () => base + '|keel-' + key;
}

// The chipped margin of a rust patch catches more light than its centre.
// Deposits cling to exposed caps and the lowest few centimetres of steel.
export function saltFinish(mat) {
  finish(mat, 'salt', /* glsl */`
    vec3 p = vUWP;
    vec3 n = abs(vUWN);
    vec2 uv = n.y > 0.65 ? p.xz : vec2(n.x > n.z ? p.z : p.x, p.y);
    vec4 wash = texture2D(uNoise, uv * vec2(0.31, 0.16));
    vec4 grit = texture2D(uNoise, uv * 2.35 + wash.rg * 0.07);
    float edge = wash.a * 0.24 + wash.g * 0.25 + grit.g * 0.51;
    float chip = smoothstep(0.682, 0.764, edge);
    float pit = smoothstep(0.714, 0.798, edge);
    float bank = 1.0 - smoothstep(0.0, 0.32, p.z < -17.0 && p.y > 3.35 ? p.y-3.4 : p.y);
    float salt = smoothstep(0.80, 0.94, 0.43*grit.g + 0.54*wash.g + 0.18*bank + 0.21*max(0.0,vUWN.y));
    salt *= 1.0 - uIndoorK;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.31,0.265,0.22), vec3(0.09,0.023,0.008),pit), chip);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.63,0.72,0.76), salt);
    metalnessFactor = mix(metalnessFactor, 0.08, max(salt,pit));
    roughnessFactor = mix(roughnessFactor, 0.76, max(salt,pit));
  `);
}

// The deck and the shipway both thaw unevenly. Dark steel and concrete
// show through sanded snow. Flatten the scanned relief only in the pools.
const thaw = /* glsl */`
  vec2 uv = vUWP.xz;
  vec2 spread = vec2(.065,.102);
  vec4 patches = textureGrad(uNoise, uv * spread, iceDx.xz*spread, iceDy.xz*spread);
  vec4 grit = textureGrad(uNoise, uv*.56+patches.rg*.046, iceDx.xz*.56, iceDy.xz*.56);
  float crown = patches.g*0.46 + patches.r*0.21 + grit.g*0.33;
  float rim = deck ? smoothstep(2.5,3.8,abs(uv.y+21.0)) : smoothstep(6.0,8.0,abs(uv.y));
  float bank = smoothstep(0.635,0.71,crown + rim*0.27 + (deck ? 0.062 : -0.08));
  float pool = 1.0 - smoothstep(0.38,0.44,crown + rim*0.21);
  float line = abs(abs(uv.y + (deck ? 21.0 : 0.0)) - (deck ? 2.52 : 6.96));
  float stripe = (1.0-smoothstep(0.037,0.061,line)) * smoothstep(0.37,0.68,grit.r);
  vec3 base = deck ? vec3(0.073,0.092,0.105) : diffuseColor.rgb * vec3(0.74,0.83,0.97);
  base = mix(base, vec3(0.69,0.32,0.03), stripe);
  base *= (0.68+0.61*grit.g)*(1.0-0.57*pool);
  diffuseColor.rgb = mix(base, vec3(0.51,0.62,0.70)*(0.58+grit.r*0.67), bank);
  roughnessFactor = mix(mix(0.58,0.073,pool),0.87,bank);
  metalnessFactor = (deck ? 0.43 : 0.14) * (1.0 - max(pool,bank));
  vec3 waterNormal = normalize((viewMatrix * vec4(0.,1.,0.,0.)).xyz);
  normal = normalize(mix(normal, waterNormal, pool*0.943));
`;

export function shipwayFinish(level) {
  // This slab is global. Leave the shared concrete, used on other maps
  // and also on the distant cliffs, entirely unchanged.
  const source = level.mats.get('concreteDirty');
  const mat = source.clone();
  mat.onBeforeCompile = source.onBeforeCompile;
  mat.customProgramCacheKey = source.customProgramCacheKey;
  finish(mat,'slipway','vec3 iceDx=dFdx(vUWP), iceDy=dFdy(vUWP); bool deck = false;\n' + thaw);
  return mat;
}

export function frostFinish(mat, deck = false) {
  finish(mat, deck ? 'snow' : 'frost', /* glsl */`
    vec3 p = vUWP;
    vec3 n = normalize(vUWN);
    vec2 st = p.xz + p.y * vec2(0.37, 0.91);
    if (abs(p.z) > 31.5 && p.y > 2.66) st = vec2(p.x + p.z*0.26, p.y + p.z*0.08);
    vec4 drift = texture2D(uNoise, st * vec2(0.044, 0.111));
    vec4 crust = texture2D(uNoise, st * 0.43 + 0.09 * drift.rg);
    // At the glacier's side walls and overhangs, a front projection
    // stretches into long scratches. Blend the three physical planes here.
    // Evaluate screen derivatives for the whole quad before branching
    // into glacier and deck samples. Both can straddle a material edge.
    vec3 iceDx=dFdx(p), iceDy=dFdy(p);
    vec2 driftDx=.09*dFdx(drift.rg), driftDy=.09*dFdy(drift.rg);
    if (abs(p.z)>31.5 && p.y>2.68 && p.y<12.5) {
      vec3 w = n*n;
      w *= w;
      w /= dot(w, vec3(1.0));
      vec4 across = textureGrad(uNoise, p.zy*.43+.09*drift.rg, iceDx.zy*.43+driftDx, iceDy.zy*.43+driftDy);
      vec4 above = textureGrad(uNoise, p.xz*.43+.09*drift.rg, iceDx.xz*.43+driftDx, iceDy.xz*.43+driftDy);
      crust = w.x*across + w.y*above + w.z*crust;
    }
    float hollow = smoothstep(0.36, 0.72, 0.46 * drift.g + 0.26 * crust.g + 0.28 * drift.r);
    float iceTop = smoothstep(0.28, 0.92, n.y + 0.34 * drift.r);
    vec3 cold = mix(vec3(0.26,0.6,0.77), vec3(1.0), iceTop);
    diffuseColor.rgb *= cold * (1.15 - hollow * 0.39);
    float dryFrost = mix(0.22 + 0.4 * drift.g, 0.91 - hollow * 0.33, iceTop);
    roughnessFactor = mix(roughnessFactor, dryFrost, 0.7);
    // Fold two sets of stress lines across the wall. Filter each line
    // against its pixel footprint before it can alias in the distance.
    vec2 stress = vec2(.72*p.x+.45*p.z-.34*p.y, .36*p.x-.27*p.z+.86*p.y)
      + drift.rg*.74 + crust.rb*.078;
    vec2 footprint = max(fwidth(stress),vec2(.001));
    float mountain = max(smoothstep(11.7,13.4,p.y),smoothstep(35.,40.,abs(p.z)));
    if (abs(p.x)>47.) mountain = 1.;
    vec2 strata = vec2(p.y+.23*p.x+.16*p.z, .39*p.x-.35*p.z-.16*p.y)
      + .21*drift.rg + .49*mountain*crust.rg;
    vec2 striaDx=dFdx(strata), striaDy=dFdy(strata);
    if ((abs(p.z)>31.5 || abs(p.x)>47.) && p.y>2.68) {
      // Compress the grain across the bedding planes. The streak channel
      // follows the tilted strata and the finer green channel breaks the snow.
      vec2 scale = mix(vec2(.56,.98),vec2(.145,.23),mountain);
      vec4 flakes = textureGrad(uNoise, strata*scale, striaDx*scale, striaDy*scale);
      float seam = flakes.a-.5;
      float powder = smoothstep(.56,.83,.33*drift.g+.27*crust.g+.4*flakes.g+.36*n.y+.16*seam);
      vec2 lineDist = abs(fract(stress)-.5);
      vec2 width = vec2(.009,.006)*(.21+1.18*crust.gr);
      vec2 lines = (1.-smoothstep(width*.24,width+footprint*.63,lineDist)) * width/(width+.37*footprint);
      float fissure = dot(lines,smoothstep(vec2(.41),vec2(.77),crust.bg+.26*seam));
      float channel = smoothstep(32.04,33.38,abs(p.z))*(1.-iceTop);
      vec3 blueIce = diffuseColor.rgb*vec3(.89,1.17,1.32) + vec3(.005,.047,.075)*(1.-iceTop);
      blueIce = mix(blueIce,vec3(.009,.229,.35),.55*channel);
      blueIce *= .86+.31*seam+.59*(flakes.g-.5)+.25*crust.r;
      blueIce = mix(blueIce,vec3(.79,.92,.99),clamp(powder*.92+fissure*.82,0.,1.));
      // A small diffuse return keeps light in the blue walls of the deep
      // splits even on their shaded side. Snow and exposed rock stay opaque.
      totalEmissiveRadiance += (1.-mountain)*(vec3(.001,.048,.069)*channel*(1.-powder)
        + vec3(.16,.25,.29)*fissure);
      float slope = smoothstep(.46,.99,n.y+.29*drift.r+.54*crust.g+.14*seam+.49*(flakes.g-.5));
      vec3 rock = mix(vec3(.11,.15,.194),vec3(.69,.77,.84),slope);
      rock *= .77+.34*flakes.r+.18*seam;
      diffuseColor.rgb = mix(blueIce,rock,mountain);
      normal = normalize(mix(normal,mat3(viewMatrix)*n,.71*mountain));
      roughnessFactor = mix(roughnessFactor,.84,max(mountain,powder));
    }
    ${deck ? 'if (abs(p.y-3.409)<0.002 && n.y>0.9) { bool deck = true;\n'+thaw+'\n}' : ''}
  `);
}
