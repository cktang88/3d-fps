import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';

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
    // Flaking lime lets the stone relief show through before the whole
    // coat falls away. Streak the porous wash with the filtered stone
    // grain, preserving the scale of the larger joints under the surface.
    float thin = smoothstep(-.13, .01, scar) * (1.0 - up);
    float stain = smoothstep(.44,.75, .46*grain.g + .28*n2.g + .26*grain.r + .16*pits);
    diffuseColor.rgb *= mix(vec3(1.), vec3(.49,.47,.45),
      max(thin*.61,stain) * (1. - up));
    vec3 rockNormal = normalize(tbn * vec3(relief.xy * 1.38, relief.z));
    normal = normalize(mix(normal, rockNormal, max(exposed,thin*.62)));
    roughnessFactor += 0.09 * rim + 0.06 * exposed;

    // Splash-back at the foot of the wall and narrow damp seams under
    // the coping gather olive growth. Dry lime flecks survive above it.
    float runoff = grain.a * 0.31 + n2.a * 0.25 + grain.g * 0.26 + grain.r * 0.18;
    float waterline = P.y + .51*(grain.r-.5) + .38*(n2.g-.5) - .25*(n1.a-.5);
    float foot = 1.0 - smoothstep(.02, .83, waterline);
    float moss = smoothstep(0.64, 0.98, runoff + 0.32 * foot + 0.19 * pits) * max(foot, .14) * (1.0 - up);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.39,0.47,0.24), moss);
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

// The reflection travels across the panes as the eye moves. Reuse the
// existing distant hills, including their live cloud and time-of-day tint.
// Leave the sky to the environment probe where the silhouette runs out.
export function glazing(level,bottle=false) {
  const pane=new THREE.MeshStandardMaterial({color:0x243443,roughness:.138,metalness:.54});
  pane.name='mat';
  if(bottle) {
    pane.color.setHex(0x173619);
    pane.roughness=.079;
    pane.metalness=.24;
  }
  pane.envMapIntensity=bottle?1.4:1.8;
  // The leaded lights break when shot (world/GlassBreak.js); bottles are props.
  markGlass(pane,bottle?null:'plate');
  if(!level.valleyAtlas) return pane;
  pane.customProgramCacheKey=()=>bottle?'estate-flint-glass':'estate-panes';
  pane.onBeforeCompile=shader=>{
    shader.uniforms.estateValley={value:level.valleyAtlas};
    shader.uniforms.estateSun={value:level.valleyLight};
    shader.fragmentShader='uniform sampler2D estateValley; uniform vec3 estateSun;\n'+
      shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 eyeDir = normalize(vViewPosition);
        vec3 glint = transformDirectionByInverseViewMatrix(reflect(-eyeDir,normal),viewMatrix);
        float azimuth = atan(glint.z,glint.x);
        float elev = glint.y / max(length(glint.xz),.22);
        float uvHeight = clamp(.25+.64*elev,.015,.99);
        vec4 valley = texture2D(estateValley,vec2(.5+.5*sin(azimuth),uvHeight),.8);
        float fresnel = pow(1.-clamp(dot(normal,eyeDir),0.,1.),4.);
        float fade = smoothstep(-.78,-.29,elev)*(1.-smoothstep(.15,.5,elev));
        vec3 mirrored = valley.rgb*estateSun*vec3(.33,.4,.47);
        if (${bottle?'true':'false'}) {
          // Indoor shelves face the door to the south. Outdoors, look
          // through the open bays between the timber frames above the bar.
          vec3 world = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
          vec2 opening = world.xz + glint.xz * (3.84-world.y)/max(glint.y,.08);
          float bay = abs(fract((opening.x+.95)/2.92)-.5);
          float highSky = smoothstep(.025,.37,glint.y);
          float gap = (1.-smoothstep(.23,.48,bay))*smoothstep(.18,.61,glint.y);
          float skyline = smoothstep(.53,.8,glint.z)*(1.-smoothstep(.02,.38,glint.y));
          float access = world.z<0. ? .035+.41*skyline : .14+.74*gap;
          vec3 sky = mix(mirrored,estateSun*vec3(.40,.56,.72),highSky);
          outgoingLight += sky*(.11+.29*fresnel)*access*smoothstep(-.2,.06,glint.y);
        } else {
          outgoingLight = mix(outgoingLight,mirrored,(.48+.28*fresnel)*valley.a*fade);
        }
        #include <opaque_fragment>
      `);
  };
  return pane;
}
