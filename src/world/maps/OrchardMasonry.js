import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';

// Render fails where water works on it, in the splash-back at the foot of
// the wall. Higher up the coat holds, with only the odd spall, so the stone
// does not read as an even camouflage of patches.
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
      + 0.14 * pits + 0.24 * contact - estateCoat;
    float exposed = smoothstep(-0.012, 0.018, scar) * (1.0 - up);
    float rim = (1.0 - smoothstep(0.008, 0.055, abs(scar))) * (1.0 - up);
    // Old limewash mottles gently. A wide swing on this half-metre noise
    // printed a dark-and-light camouflage over every facade.
    vec3 lime = diffuseColor.rgb * mix(vec3(0.83,0.77,0.69), vec3(1.07,1.04,1.0), grain.r);
    float sandstone = dot(block, vec3(0.52,0.42,0.06));
    vec3 stone = vec3(1.03,0.91,0.79) * (sandstone + 0.041) * (0.69 + 0.43 * n2.r);
    diffuseColor.rgb = mix(lime, stone, exposed * 0.91) * (1.0 - 0.23 * rim - 0.22 * contact);
    // Flaking lime lets the stone relief show through before the whole
    // coat falls away. Streak the porous wash with the filtered stone
    // grain, preserving the scale of the larger joints under the surface.
    float thin = smoothstep(-.07, .012, scar) * (1.0 - up);
    float stain = smoothstep(.52,.86, .46*grain.g + .28*n2.g + .26*grain.r + .16*pits);
    diffuseColor.rgb *= mix(vec3(1.), vec3(.67,.64,.61),
      max(thin*.42,stain) * (1. - up));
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
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72,0.60,0.43), salt * 0.24 * smoothstep(0.48, 0.85, sampledDiffuseColor.g));
  #endif
`;

export function masonry(l) {
  const paving = l.mats.get('paving');
  // Keep the PBR sets aligned. Tints also carry the palette on Low, which
  // skips the chipped finish and both of its extra texture reads.
  paving.color.setHex(0xb6ad9e);
  l.mats.get('ground').color.setHex(0xd3bcaa);
  for (const [key, tint, coat] of [
    ['plaster', 0xe9d2b4, 0.92],
    ['plasterWhite', 0xffe7c9, 0.802],
    ['concreteDirty', 0xfce5cc, 0.95],
    ['concreteWall', 0xd6bc94, 0.635],
    ['chalk', 0xffe7c0, 0.95],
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

// The two courts have solid walls at eye level. Intersect reflected rays
// with their actual spans, so the shaded returns, open gates, rafters and
// sky move at different speeds when the player walks past the glass.
// Use the existing sky and hill radiance. No extra render or texture read.
const courtyardReflection = /* glsl */`
  vec4 courtyardLight(vec3 p, vec3 ray) {
    bool team = abs(p.x) > 26.9 && abs(p.z) < 8.9;
    bool press = abs(p.x) < 6.7 && p.z > -5.5 && p.z < 8.5;
    if (!team && !press) return vec4(0.,0.,0.,1.);
    // Fold the team rooms onto the same side. Their carriage gates
    // face the centre of the estate at x = 27.
    if (team && p.x < 0.) { p.x = -p.x; ray.x = -ray.x; }
    vec2 lo = team ? vec2(27.,-8.79) : vec2(-6.71,-5.53);
    vec2 hi = team ? vec2(33., 8.79) : vec2( 6.71, 8.50);
    vec2 forward = step(vec2(0.),ray.xz);
    vec2 dt = abs(mix(lo,hi,forward)-p.xz) / max(abs(ray.xz),vec2(.001));
    bool side = dt.x < dt.y;
    float t = min(dt.x,dt.y);
    vec3 wall = p + ray*t;
    float u = side ? wall.z : wall.x;
    float eave = team ? 4.19 : (side ? 4.72 : (ray.z < 0. ? 3.78 : 3.57));
    float y = wall.y;
    float opening = 0.;
    // Lime render reflects the warmth of the court. The plinth, oak
    // and painted joinery return much less light than the stone.
    vec3 stone = vec3(.154,.109,.074);
    vec3 timber = vec3(.037,.022,.014);
    vec3 returnLight = stone*mix(.4,1.,smoothstep(.18,.52,y));
    float beyond = smoothstep(eave-.54,eave+.59,y);
    if (team) {
      float centre = side ? (ray.x < 0. ? 0. : 5.27*clamp(floor(u/5.27+.5),-1.,1.)) : 30.1;
      vec2 edge = abs(vec2(u-centre,y-2.06));
      float sash = 1.-smoothstep(-.26,.26,max(edge.x-1.31,edge.y-.97));
      returnLight = mix(returnLight,vec3(.021,.036,.024),sash);
      if (side && ray.x < 0.) {
        float gate = 1.-smoothstep(-.09,.09,max(abs(abs(u)-5.41)-1.71,y-3.26));
        returnLight = mix(returnLight,stone*1.4,gate);
      }
      // The timber canopy ends 1.53 metres short of the entrance wall.
      float span = (4.15-p.y)/max(.001,ray.y);
      vec2 roof = p.xz+ray.xz*span;
      if (span < t && roof.x > 28.53) {
        float joist = abs(fract(roof.y/2.01+.5)-.5);
        returnLight = timber*(.52+.71*smoothstep(.036,.089,joist));
        beyond = 0.;
      }
    } else if (side) {
      // Through the side gaps the route continues past the vine arbour.
      float endZ = wall.x < 0. ? 4.77 : 3.54;
      float passage = smoothstep(wall.x < 0. ? -.81 : -2.05,0.,u)*(1.-smoothstep(endZ-.23,endZ+.23,u));
      opening = .73*passage;
    } else {
      // The north cellar opening is lower and flatter than the south
      // carriage arch. Their opposing silhouettes share a centre line.
      bool cellar = ray.z < 0.;
      float halfSpan = cellar ? 2. : 1.84;
      float rise = (cellar ? .88 : 1.89)*sqrt(max(0.,1.-u*u/(halfSpan*halfSpan)));
      float arch = max(abs(u)-halfSpan,y-(cellar ? 2.11 : 2.68)-rise);
      returnLight = mix(timber,returnLight,smoothstep(-.08,.07,arch));
      if (!cellar) eave += 1.80*(1.-smoothstep(2.36,2.55,abs(u)));
      else {
        // At the loft the open gallery sits above the cellar vault.
        float pier = abs(fract(u/5.+.5)-.5);
        float gap = smoothstep(3.91,4.08,y)*(1.-smoothstep(.36,.43,pier));
        opening = gap*.67;
        eave += 3.18;
      }
      beyond = smoothstep(eave-.61,eave+.53,y);
    }
    vec3 paving = vec3(.103,.085,.066);
    vec3 bounce = mix(paving,returnLight,smoothstep(-.12,.09,y));
    // Alpha is the visible fraction of the horizon through the opening.
    return vec4(bounce*estateSun,max(beyond,opening*smoothstep(0.,.36,y)));
  }
`;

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
    const paneUV='varying vec2 vPane;\n';
    shader.vertexShader=paneUV+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vPane=uv;
    `);
    if(!bottle) shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      vec2 tileIndex = floor(vPane / vec2(.60,.52));
      roughnessFactor += .043*sin(dot(tileIndex,vec2(5.6,2.39)));
    `);
    shader.fragmentShader=paneUV+'uniform sampler2D estateValley; uniform vec3 estateSun;\n'+
      (bottle?'':courtyardReflection)+shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 eyeDir = normalize(vViewPosition);
        vec3 glint = transformDirectionByInverseViewMatrix(reflect(-eyeDir,normal),viewMatrix);
        // A narrow bead of putty divides the eight lights. Reflections
        // break across the bars and curve slightly at the perimeter.
        vec2 grid = vPane / vec2(.60,.52);
        vec2 local = fract(grid) - .5;
        float pane = dot(floor(grid),vec2(12.31,3.916));
        if (!${bottle?'true':'false'}) {
          glint.xy += .032*vec2(cos(pane),sin(2.7*pane)) + local*local*local*.09;
        }
        float horizontal = length(glint.xz);
        float elev = glint.y / max(horizontal,.22);
        float uvHeight = clamp(.25+.64*elev,.015,.99);
        vec4 valley = texture2D(estateValley,vec2(.5+.5*glint.z/max(horizontal,1e-6),uvHeight),.8);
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
          // The lower panes face the shaded walls. Higher up, the
          // reflected view clears the roofline and catches the open sky.
          vec2 edge = abs(local);
          float putty = smoothstep(.402,.487,max(edge.x,edge.y));
          float sky = smoothstep(.085,.39,elev);
          float reflection = .23+.45*fresnel+.059*sin(pane)+.08*sky;
          vec3 reflected = mix(mirrored,estateSun*vec3(.24,.31,.43),sky*.69);
          vec3 panelPoint = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
          vec3 distant = mix(outgoingLight,reflected,reflection*max(valley.a*fade,sky));
          ${bottle?'':`
          vec4 nearField = courtyardLight(panelPoint,glint);
          // Keep a soft varying skylight contribution on the masonry.
          // Only the distant atlas uses the horizon and elevation masks.
          float shade = .69 + .58*dot(valley.rgb,vec3(.21,.72,.07));
          vec3 nearby = mix(outgoingLight,nearField.rgb*shade,reflection*(.92-.28*roughnessFactor));
          distant = mix(nearby,distant,nearField.a);`}
          outgoingLight = distant*(1.-.48*putty);
        }
        #include <opaque_fragment>
      `);
  };
  return pane;
}
