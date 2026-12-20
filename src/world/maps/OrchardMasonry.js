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
      + 0.14 * pits + 0.24 * contact - estateCoat.x;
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

    // At the carriage entrances the eaves keep the upper limewash dry.
    // Let the stain return near the paving and towards the open edge.
    if (estateCoat.y > 0.) {
      float depth = smoothstep(28.54,31.18,abs(P.x));
      float shelter = depth * (1. - smoothstep(8.89,9.08,abs(P.z)))
        * (1. - smoothstep(4.27,4.45,P.y)) * (1. - up);
      // The central carriage screen and the vine return have a newer
      // coat between their corners. Keep runoff under the coping and
      // the worn lower edge at cart height. Rain still wets these faces.
      float screen = (1. - smoothstep(.03,.13,abs(abs(P.x)-26.995)))
        * (1. - smoothstep(2.76,3.64,abs(P.z)));
      float planter = (1. - smoothstep(.03,.13,abs(abs(P.x)-23.785)))
        * (1. - smoothstep(1.57,2.08,abs(abs(P.z)-6.6)));
      float above = smoothstep(.34,1.18,waterline);
      float dry = shelter * above;
      float band = above * (1.-smoothstep(3.03,3.67,waterline)) * (1.-up);
      float coat = max(dry, (.43*screen+.56*planter) * band);
      // A repeated gouge in the scan stays darkest where the render has
      // failed. Fill its colour and relief together. The deeper patches
      // follow the mineral wash and leave splash marks at the foot.
      float binder = smoothstep(.31,.68,.54*n2.r+.46*n1.g);
      float gouge = smoothstep(.035,.169,estateCoat.z-sampledDiffuseColor.g);
      float repair = (.24+.43*binder)*gouge*above*(1.-up);
      float skim = max(repair,max(screen,planter)*band*(.77+.18*binder)) * (1.-thin);
      vec3 fresh = diffuse * estateCoat.yzw * (1. + .11*skim*(grain.r-.58));
      diffuseColor.rgb = mix(diffuseColor.rgb, fresh, max(.56*coat,.91*skim));
      normal = normalize(mix(normal, nonPerturbedNormal, .85*skim));
      patina *= 1. - .69 * coat;
      grain.g = mix(grain.g,.5165,.44 * coat);
      outside *= 1. - .90 * dry;
    }
  #endif
`;

// The paver scan includes bright mineral chips and yellow-green seams.
// On the court floor those chips fall below a pixel at a shallow angle.
// Bias just the colour sample and temper its contrast around the scan
// mean. Relief and roughness still describe the full cobble edge.
const pavingColor = /* glsl */`
  #ifdef USE_MAP
    vec4 sampledDiffuseColor = texture2D(map,vMapUv,.36);
    sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb,vec3(.33,.303,.232),.17);
    diffuseColor *= sampledDiffuseColor;
  #endif
`;

export function masonry(l) {
  const paving = l.mats.get('paving');
  // Keep the PBR sets aligned. Tints also carry the palette on Low, which
  // skips the chipped finish and both of its extra texture reads.
  paving.color.setHex(0xb6b4b2);
  const prepare=paving.onBeforeCompile, pavingKey=paving.customProgramCacheKey.bind(paving);
  paving.customProgramCacheKey=()=>pavingKey()+'|orchardPavers';
  paving.onBeforeCompile=(shader,renderer)=>{
    prepare.call(paving,shader,renderer);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',pavingColor);
  };
  l.mats.get('ground').color.setHex(0xd3bcaa);
  // Mean linear reflectance of the two scans under the carriage roofs.
  // Keep each room's tint and its normal map in the sheltered part.
  for (const [key, tint, coat, wash = [0,0,0]] of [
    ['plaster', 0xe9d2b4, 0.92, [.687,.664,.640]],
    ['plasterWhite', 0xffe7c9, 0.802, [.687,.664,.640]],
    ['concreteDirty', 0xfce5cc, 0.95, [.286,.249,.175]],
    ['concreteWall', 0xd6bc94, 0.635],
    ['chalk', 0xffe7c0, 0.95],
  ]) {
    const mat = l.mats.get(key);
    mat.color.setHex(tint);
    if (!paving.map || !paving.normalMap || !mat.map || !mat.normalMap) continue;
    const compile = mat.onBeforeCompile;
    const cache = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => cache() + '|estateStone3';
    mat.onBeforeCompile = (shader, renderer) => {
      compile.call(mat, shader, renderer);
      shader.uniforms.estateBlock = { value: paving.map };
      shader.uniforms.estateRelief = { value: paving.normalMap };
      shader.uniforms.estateCoat = { value: new THREE.Vector4(coat,...wash) };
      const uniforms = 'uniform sampler2D estateBlock, estateRelief; uniform vec4 estateCoat;\n';
      shader.fragmentShader = uniforms + shader.fragmentShader.replace('patina = broken * uUni2.z;', '$&' + limewash);
    };
  }
}

// The two courts have solid walls at eye level. Intersect reflected rays
// with their actual spans, so the shaded returns, open gates, rafters and
// sky move at different speeds when the player walks past the glass.
// Use the existing sky and hill radiance. No extra render or texture read.
const courtyardReflection = /* glsl */`
  // Match the actual cylindrical backdrop in OrchardDetail.valley.
  // Rays from the four terrace sashes start at different places, even
  // if they leave at the same angle. Keep the two slopes of the hill
  // and the village at the height at which they appear in the world.
  vec2 reflectedValley(vec3 p,vec3 ray) {
    float horizontal=max(length(ray.xz),.001);
    vec2 dir=ray.xz/horizontal;
    float centre=dot(dir,p.xz);
    float r=sqrt(max(0.,94.*94.+centre*centre-dot(p.xz,p.xz)))-centre;
    vec2 horizon=p.xz+dir*r;
    float t=fract(.5+(atan(horizon.y,horizon.x)+.13)/6.2831853);
    float west=smoothstep(.21,.39,abs(t-.5));
    float u=t<.3125 ? .5-1.6*t : (t>.6875 ? .5+1.6*(1.-t) : (t-.3125)/.375);
    float h=clamp((p.y+ray.y*r/horizontal+5.)/(45.5-18.*west),0.,1.);
    return vec2(u,mix(.435*west,.70,h));
  }

  // The gallery looks through three bays. Above the spring line the
  // visible strips of hillside narrow until the arch blocks the view.
  vec4 galleryLight(vec3 p, vec3 ray) {
    vec3 slope=ray/max(.001,ray.z);
    vec3 rim=p+slope*(-16.48-p.z);
    vec3 arch=p+slope*(-9.53-p.z);
    // From the tray, the second window sees the side of the tower.
    // The third catches its face and the fourth clears the slate roof
    // of the reception range. Fold the two sides of the estate onto +X.
    float dx=max(.001,abs(slope.x));
    float origin=p.x*sign(slope.x);
    vec3 tower=p+slope*clamp((13.-origin)/dx,-7.91-p.z,-2.90-p.z);
    float roof=smoothstep(7.96,8.39,tower.y);
    float span=mix(2.59,max(0.,3.-max(0.,tower.y-8.4)*.514),roof);
    float masonry=(1.-smoothstep(span-.17,span+.17,abs(abs(tower.x)-13.)))*(1.-smoothstep(13.19,13.57,tower.y));
    vec3 office=p+slope*((35.95-origin)/dx);
    float slate=(1.-smoothstep(6.01,9.08,abs(office.z)))*(1.-smoothstep(7.22,7.73,office.y));
    // A grazing ray meets the intrados or the outer lip as much as
    // 39 cm before the centre plane. Project that depth onto the radius.
    float bay=arch.x-5.*clamp(floor((arch.x+2.5)/5.),-1.,1.);
    vec2 radial=vec2(bay,max(arch.y-5.67,0.));
    float radius=length(radial);
    float band=.39*abs(dot(radial,slope.xy))/max(.001,radius);
    float edge=smoothstep(1.71,1.97,radius+band)*(1.-smoothstep(2.34,2.55,radius-band));
    float cover=max(edge,1.-smoothstep(3.78,4.07,min(arch.y,rim.y)));
    // Looking through the bays, the lowest lights still pick up the
    // splayed shoulders of the court and the roof of the press gate.
    vec3 wing=p+slope*(-5.81-p.z);
    float width=abs(wing.x);
    float cap=4.49+.98*smoothstep(5.55,6.74,width);
    float wall=(1.-smoothstep(10.31,10.82,width))*smoothstep(2.8,3.62,width)*(1.-smoothstep(cap-.143,cap+.245,wing.y));
    vec3 gate=p+slope*(8.87-p.z);
    float passage=(1.-smoothstep(2.36,2.85,abs(gate.x)))*(1.-smoothstep(5.32,6.01,gate.y));
    float trellis=(1.-smoothstep(.31,.87,abs(arch.y-8.55)))*(1.-smoothstep(8.9,9.4,abs(arch.x)));
    vec3 colour=mix(vec3(.195,.147,.103),vec3(.037,.051,.069),max(masonry*roof,slate)*(1.-cover));
    colour=mix(colour,vec3(.041,.048,.019),trellis);
    float skyline=max(max(masonry,slate),max(wall,passage));
    return vec4(colour*estateSun,1.-max(max(cover,trellis),skyline));
  }

  // At eye level in the cooperage and at the foot of either stair, the
  // lower lights see the opposite building. Above its eaves the existing
  // distant reflection remains visible. Fold the stair runs onto +X.
  vec4 laneLight(vec3 p, vec3 ray) {
    bool stair = p.z < -7.8 && abs(p.x) > 10.5 && p.y<6.6;
    bool loading = p.x > 16.2 && p.z > 11.;
    bool bar = abs(p.x-8.6)<.22 && p.z>15.;
    if (!stair && !loading && !bar) return vec4(0.,0.,0.,1.);
    if (stair && p.x<0.) { p.x=-p.x; ray.x=-ray.x; }
    vec2 lo = stair ? vec2(10.49,-22.99) : (loading ? vec2(16.26,9.29) : vec2(-7.84,9.26));
    vec2 hi = stair ? vec2(23.11,-7.91) : (loading ? vec2(23.11,22.86) : vec2(8.74,22.86));
    vec2 dt = abs(mix(lo,hi,step(vec2(0.),ray.xz))-p.xz)/max(abs(ray.xz),vec2(.001));
    float t = min(dt.x,dt.y);
    vec3 q = p + t*ray;
    bool side = dt.x<dt.y;
    float wall = side ? 3.82 : (ray.z>0. ? 5.62 : 3.62);
    vec3 colour = vec3(.125,.094,.069);
    if (stair) {
      bool tower = !side && ray.z>0. && q.x<15.5;
      wall = tower ? 8.4 : (!side && ray.z<0. ? 5.35 : 4.19);
      if (tower) {
        float edge = max(abs(q.x-13.)-1.23,abs(mod(q.y-.75,3.2)-1.6)-1.);
        colour *= mix(vec3(.17,.33,.25),vec3(1.),smoothstep(-.31,.28,edge));
      }
      // Intersect the pitch of the stone flight before the back wall.
      float r = (p.x-18.+p.y*7./3.)/max(.001,-ray.x-ray.y*7./3.);
      vec3 stepPoint = p+r*ray;
      if (r>0. && r<t && abs(stepPoint.z+13.)<2. && abs(stepPoint.x-14.5)<3.5)
        return vec4(vec3(.19,.145,.098)*estateSun,0.);
    } else if (bar) {
      if (side) colour = vec3(.076,.036,.017);
      else if (ray.z>0.) colour = vec3(.052,.066,.024);
      float span = (3.89-p.y)/max(ray.y,.001);
      vec2 canopy = p.xz+ray.xz*span;
      if (span<t && abs(canopy.x+3.87)<3.13 && canopy.y>17.8)
        return vec4(vec3(.047,.055,.019)*estateSun,.04);
    } else {
      // Reflections of the loggia's three posts slide across the lower
      // lights, while the beams and leaves shade the top ones.
      float span = (20.295-p.x)/max(ray.x,.001);
      vec3 pier = p+ray*span;
      float centre = 15.71+4.47*clamp(floor((pier.z-15.71)/4.47+.5),-1.,1.);
      if (span<t && pier.y<4. && abs(pier.z-centre)<.29)
        return vec4(vec3(.18,.132,.095)*estateSun,0.);
      vec2 roof = p.xz+ray.xz*(4.21-p.y)/max(.001,ray.y);
      if (roof.x<20.62 && abs(roof.y-15.71)<5.59)
        return vec4(vec3(.067,.066,.023)*estateSun,.08);
    }
    vec3 ground = vec3(.082,.069,.047);
    return vec4(mix(ground,colour,smoothstep(-.11,.16,q.y))*estateSun,smoothstep(wall-.56,wall+.54,q.y));
  }

  vec4 courtyardLight(vec3 p, vec3 ray) {
    if (abs(p.x)<5. && abs(p.z+17.84)<.21 && p.y>4.) return galleryLight(p,ray);
    bool team = abs(p.x) > 26.9 && abs(p.z) < 8.9;
    bool press = abs(p.x) < 6.7 && p.z > -5.5 && p.z < 8.5;
    if (!team && !press) return laneLight(p,ray);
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
      if (side && ray.x < 0.) {
        // The inner screen is bare limewash. Only the two carriage
        // openings interrupt it at standing height.
        float gate = 1.-smoothstep(-.09,.09,max(abs(abs(u)-5.41)-1.71,y-3.26));
        returnLight = mix(returnLight,stone*1.4,gate);
      } else {
        float centre = side ? 5.27 : 30.1;
        vec2 edge = abs(vec2(abs(u)-centre,y-(side ? 1.97 : 2.13)));
        float sash = 1.-smoothstep(-.26,.26,max(edge.x-1.26,edge.y-.95));
        returnLight = mix(returnLight,vec3(.021,.036,.024),sash);
        if (side) {
          float door=1.-smoothstep(-.09,.09,max(abs(u)-.53,y-2.25));
          returnLight=mix(returnLight,timber,door);
        }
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
  pane.customProgramCacheKey=()=>bottle?'estate-flint-glass':'estate-panes2';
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
      vec2 tileIndex = floor(vPane / vec2(.60,.468));
      roughnessFactor += .043*sin(dot(tileIndex,vec2(5.6,2.39)));
    `);
    shader.fragmentShader=paneUV+'uniform sampler2D estateValley; uniform vec3 estateSun;\n'+
      (bottle?'':courtyardReflection)+shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 eyeDir = normalize(vViewPosition);
        vec3 glint = transformDirectionByInverseViewMatrix(reflect(-eyeDir,normal),viewMatrix);
        // A narrow bead of putty divides the eight lights. Reflections
        // break across the bars and curve slightly at the perimeter.
        vec2 grid = vPane / vec2(.60,.468);
        vec2 local = fract(grid) - .5;
        float pane = dot(floor(grid),vec2(12.31,3.916));
        if (!${bottle?'true':'false'}) {
          glint.xy += .032*vec2(cos(pane),sin(2.7*pane)) + local*local*local*.09;
        }
        float horizontal = length(glint.xz);
        float elev = glint.y / max(horizontal,.22);
        float uvHeight = clamp(.25+.64*elev,.015,.99);
        vec3 world = cameraPosition - (vec4(vViewPosition,0.) * viewMatrix).xyz;
        vec2 panorama = ${bottle?'vec2(.5+.5*glint.z/max(horizontal,1e-6),uvHeight)':'reflectedValley(world,glint)'};
        vec4 valley = texture2D(estateValley,panorama,.8);
        float fresnel = pow(1.-clamp(dot(normal,eyeDir),0.,1.),4.);
        float fade = smoothstep(-.78,-.29,elev)*(1.-smoothstep(.15,.5,elev));
        vec3 mirrored = valley.rgb*estateSun*vec3(.33,.4,.47);
        if (${bottle?'true':'false'}) {
          // Indoor shelves face the door to the south. Outdoors, look
          // through the open bays between the timber frames above the bar.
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
          vec3 distant = mix(outgoingLight,reflected,reflection*max(valley.a*fade,sky));
          ${bottle?'':`
          vec4 nearField = courtyardLight(world,glint);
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
