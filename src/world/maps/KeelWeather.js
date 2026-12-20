import { screenDepth, screenZ } from './KeelLanes.js';

// Keel's cold-weather finishes use the same mip-filtered channels as the
// shared weather pass. No per-frame updates, new textures or reflection pass.
function finish(mat, key, code, { ice = false, lite = '', common = '' } = {}) {
  const compile = mat.onBeforeCompile;
  const base = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = function(shader, renderer) {
    compile.call(this, shader, renderer);
    // MeshStandardMaterial uses the scene's filtered sky and a GGX lobe.
    // Derive the normal-incidence reflectance from the same IOR as the ray.
    const patch = ice ? `float keelFilm = 0.;
      bool keelIce = uUnifyMode < 1.5 && (${ice});
      if (uUnifyMode < 1.5) { ${glacier} }`
      : `if (uUnifyMode < .5) { ${code} }` +
        (lite ? ` else if (uUnifyMode < 1.5) { ${lite} }` : '') +
        (common ? ` if (uUnifyMode < 1.5) { ${common} }` : '');
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      patch + '\n#include <emissivemap_fragment>');
    if (ice) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        if (keelIce) {
          material.specularColor = vec3(mix(.018,.0204,keelFilm));
          material.specularColorBlended = material.specularColor;
        }`);
      // The PMREM source clamps the bright sky for indoor lighting.
      // Recover contrast on polished patches using the same filtered
      // reflection. Keep the directional highlight in the shadow pass.
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (keelIce) {
          float facing = clamp(dot(normal,normalize(vViewPosition)),0.,1.);
          reflectedLight.indirectSpecular *= 1. + 2.35 * keelFilm * smoothstep(.03,.49,facing);
        }`);
    }
  };
  mat.customProgramCacheKey = () => base() + '|keel-' + key;
}

// Painted plate (rust = true): the shared wear pass leaves bare, polished
// steel in its chips, which mirror the bright overcast as white flecks.
// Out here they flash-rust: dull them to oxide before the salt goes on.
const flashRust = /* glsl */`
    float bare = smoothstep(0.42, 0.8, metalnessFactor);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.105,0.046,0.022), bare * 0.85);
    metalnessFactor = mix(metalnessFactor, 0.15, bare);
    roughnessFactor = mix(roughnessFactor, 0.62, bare);
`;
// Paint chips open onto flash rust and dark pitting, not bare bright steel:
// salt air oxidises a fresh chip within days, so it reads darker than the
// paint round it. Deposits cling to exposed caps and the lowest few
// centimetres of steel.
export function saltFinish(mat, rust = false) {
  finish(mat, rust ? 'salt-rust' : 'salt', (rust ? flashRust : '') + /* glsl */`
    vec3 p = vUWP;
    vec3 n = abs(vUWN);
    vec2 uv = n.y > 0.65 ? p.xz : vec2(n.x > n.z ? p.z : p.x, p.y);
    // Vary the patch on parallel plates. The long rain streaks in
    // wash.a can mark the salt but do not cut holes through the paint.
    float sheet = n.y > .65 ? p.y : (n.x > n.z ? p.x : p.z);
    vec4 wash = texture2D(uNoise, uv*vec2(.29,.19) + sheet*vec2(.137,.313));
    vec2 specks = mat2(3.76,2.71,-2.71,3.76)*uv + sheet*vec2(.73,.29);
    vec4 grit = texture2D(uNoise, specks + wash.rb*.24);
    float bank = 1.0 - smoothstep(0.0, 0.32, p.z < -17.0 && p.y > 3.35 ? p.y-3.4 : p.y);
    float cap = smoothstep(.33,.89,vUWN.y);
    float footing = bank * (1.-cap);
    float edge = .12*wash.r + .25*wash.g + .63*grit.g + .06*cap + .095*footing;
    float chip = smoothstep(.811,.94,edge);
    float pit = smoothstep(.879,.957,edge);
    float salt = smoothstep(.74,.95,.39*grit.g+.38*wash.g+.16*wash.a+.13*footing+.21*cap);
    // Spray dries on lips and wicks into paint at the snow line.
    salt *= (1.0-uIndoorK) * (.12+.65*cap+.26*footing);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.118,0.05,0.024), vec3(0.05,0.016,0.007),pit), chip);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.63,0.72,0.76), salt);
    metalnessFactor = mix(metalnessFactor, 0.08, max(salt,pit));
    metalnessFactor = mix(metalnessFactor, 0.12, chip * (1.0 - salt));
    roughnessFactor = mix(roughnessFactor, 0.76, max(salt,max(pit,chip)));
  `);
}

const deckPath = /* glsl */`
  // The gritted path bends behind the western drive and in front of
  // the eastern one. Snow gathers on the lee side of their steel sills.
  float turn = smoothstep(.12,3.65,abs(uv.x))*(1.-smoothstep(3.65,10.72,abs(uv.x)));
  float bend = 1.66*sign(uv.x)*turn;
  float cleared = 1.-smoothstep(.35,1.46,abs(uv.y+21.-bend+.47*(patches.g-.5)));
  vec2 housing = abs(vec2(abs(uv.x)-3.6,uv.y+21.+.96*sign(uv.x)));
  float lee = 1.-smoothstep(.01,.76,length(max(housing-vec2(1.225,1.29),vec2(0.))));
`;

// The deck and the shipway both thaw unevenly. Dark steel and concrete
// show through sanded snow. Flatten the scanned relief only in the pools.
const thaw = /* glsl */`
  vec2 uv = vUWP.xz;
  vec2 spread = vec2(.065,.102);
  vec4 patches = textureGrad(uNoise, uv * spread, iceDx.xz*spread, iceDy.xz*spread);
  vec4 grit = textureGrad(uNoise, uv*.56+patches.rg*.046, iceDx.xz*.56, iceDy.xz*.56);
  float crown = patches.g*0.46 + patches.r*0.21 + grit.g*0.33;
  float rim = deck ? smoothstep(2.5,3.8,abs(uv.y+21.0)) : smoothstep(6.0,8.0,abs(uv.y));
  ${deckPath}
  float cover = crown + rim*.25 + (deck ? .038+.158*lee-.221*cleared : -.086);
  // Keep the waterline stable at a grazing angle. A derivative of a
  // sample in this branch would be undefined at the edge of the deck.
  float blur = min(.077,.17*(length(iceDx.xz)+length(iceDy.xz)));
  float bank = smoothstep(.584-blur,.751+blur,cover);
  float pool = 1.-smoothstep(.357-blur,.526+blur,crown+rim*.18-(deck ? .051*cleared : 0.));
  float slush = 4.*bank*(1.-bank);
  float line = abs(abs(uv.y + (deck ? 21.0 : 0.0)) - (deck ? 2.52 : 6.96));
  float stripe = (1.0-smoothstep(0.037,0.061,line)) * smoothstep(0.37,0.68,grit.r);
  vec3 base = deck ? vec3(0.073,0.092,0.105) : diffuseColor.rgb * vec3(0.74,0.83,0.97);
  base = mix(base, vec3(0.69,0.32,0.03), stripe);
  base *= (.81+.35*grit.g)*(1.-.44*pool);
  vec3 powder = vec3(.54,.623,.68)*(.72+grit.r*.46);
  diffuseColor.rgb = mix(mix(base,powder,bank),vec3(.205,.216,.221),.42*slush);
  roughnessFactor = mix(mix(.58,.146,pool),.87,bank)-.082*slush;
  metalnessFactor = (deck ? 0.43 : 0.14) * (1.0 - max(pool,bank));
  vec3 waterNormal = normalize((viewMatrix * vec4(0.,1.,0.,0.)).xyz);
  normal = normalize(mix(normal, waterNormal, .18+.71*pool+.088*slush));
`;

// Melting at the four open thresholds continues under the blast screens.
// The slabs and the snow share a waterline in world space. Mud carried
// inside dries out toward the back wall and collects along the skirting.
const threshold = /* glsl */`
  vec2 slab = vUWP.xz;
  float gate = abs(abs(slab.y)-6.4);
  float edge = abs(slab.x)-36.88;
  float track = (1.-smoothstep(.58,2.34,gate))*(1.-smoothstep(.45,5.8,abs(edge)));
  float toe = (1.-smoothstep(.3,1.36,edge))*(1.-smoothstep(1.,2.8,-edge));
  // Broad pools with small ripples. Keep grit out of the waterline so
  // the aggregate stays visible through a continuous film of meltwater.
  vec2 scale = vec2(.047,.068);
  vec4 wash = textureGrad(uNoise,slab*scale,iceDx.xz*scale,iceDy.xz*scale);
  vec4 grit = textureGrad(uNoise,slab*.37+.046*wash.gr,iceDx.xz*.37,iceDy.xz*.37);
  float puddle = .58*wash.g+.35*wash.r+.07*grit.g;
  float pool = smoothstep(.47,.79,puddle+.24*track+.085*toe-.12*smoothstep(2.,5.,edge));
  float crustEdge = smoothstep(.63,.93,.4*puddle+.6*grit.g+.12*toe-.21*track) * toe;
  float damp = smoothstep(.25,.76,puddle+.18*track+.11*toe-.17*smoothstep(2.,6.,edge));
  vec3 ground = outdoor ? vec3(.176,.193,.206) : diffuseColor.rgb;
  ground *= (.84+.19*grit.r)*(1.-.33*damp-.16*pool);
  ground = mix(ground,vec3(.36,.39,.43)*(.46+.5*grit.g),crustEdge);
  float scuff = outdoor ? smoothstep(.33,.98,.71*puddle+.29*grit.g+.51*track+.41*toe-.34) : 1.;
  diffuseColor.rgb = mix(diffuseColor.rgb,ground,scuff);
  roughnessFactor = mix(roughnessFactor,mix(.78-.37*damp,.128,pool)+.11*crustEdge,scuff);
  vec3 waterUp = normalize(mat3(viewMatrix)*vec3(0.,1.,0.));
  normal = normalize(mix(normal,waterUp,(.47*damp+.48*pool)*scuff));
`;

// Rebind the material hook to the copy. The source scan can be used on
// other meshes with different contact-atlas coverage in this same level.
function surfaceCopy(level,key) {
  const source = level.mats.get(key);
  const mat = source.clone();
  delete mat.userData.unify;
  level.mats.applyUnify(mat,source.userData.unify);
  return mat;
}

export function crewFinish(level) {
  const mat = surfaceCopy(level,'concreteFloor');
  finish(mat,'berth',`
    vec3 iceDx=dFdx(vUWP), iceDy=dFdy(vUWP);
    bool outdoor = false;
    ${threshold}
    // The shared sky probe cannot locate the open gates. Project the
    // reflected eye ray onto the jamb and ceiling planes to estimate the
    // broad cool return from the snow and the warm strip-light highlights.
    vec3 ray = reflect(normalize(vUWP-cameraPosition),vec3(0.,1.,0.));
    float toward = -sign(slab.x)*ray.x;
    float t = edge/max(.01,toward);
    float blur = .36+roughnessFactor*1.26;
    float gap = abs(abs(slab.y+t*ray.z+.37*(grit.r-.5))-6.4);
    float door = (1.-smoothstep(1.8-blur,1.8+blur,gap))*smoothstep(.04,.25,toward)
      * (1.-smoothstep(.3,4.2,t*ray.y));
    vec2 ceiling = slab+ray.xz*(4.64/max(ray.y,.01))+.43*(grit.gr-.5);
    float lamp = abs(mod(ceiling.y+2.415,4.83)-2.415);
    float strip = (1.-smoothstep(.02,blur,lamp))*(1.-smoothstep(.36,.83,abs(abs(ceiling.x)-40.79)))
      * (1.-smoothstep(9.9,10.6,abs(ceiling.y)));
    // Grit breaks up the return. The dark blast screen above the narrow
    // band of outside snow limits the part of the gate that reflects.
    float film = (.08*damp+.92*pool)*(1.-crustEdge)*(.61+.59*grit.g);
    // An oblique ray can leave the doorway past the end of the screen.
    // Locate the hit at its inner face, 3.08 m beyond the jamb plane.
    float screenT = (abs(slab.x)-33.8)/max(.01,toward);
    float dz = abs(abs(slab.y+screenT*ray.z)-${screenZ(1)});
    float blocked = 1.-smoothstep(${screenDepth/2}-blur,${screenDepth/2}+blur,dz);
    door *= 1.-.65*blocked*smoothstep(.12,1.48,t*ray.y);
    totalEmissiveRadiance += film*(door*vec3(.041,.066,.102)+strip*vec3(.077,.062,.047));
  `);
  return mat;
}

// At the edge of the 42 × 16 m shipway, windblown snow covers the
// 7 mm step between the apron and the slipway. Give both surfaces the
// same grain, slope and gloss at the joint, then expose the scans again.
const shipwayMargin = /* glsl */`
    vec2 uv = vUWP.xz;
    vec2 distanceToEdge = abs(uv)-vec2(21.,8.);
    float edge = max(distanceToEdge.x,distanceToEdge.y);
    vec2 dx=dFdx(uv), dy=dFdy(uv);
    if (abs(vUWP.y)<.008 && abs(edge)<1.1) {
      vec4 grit = textureGrad(uNoise,uv*.31,dx*.31,dy*.31);
      float pile = .42*grit.g+.31*grit.a+.27*grit.b;
      float cover = smoothstep(-.39,.43,edge+1.65*(pile-.5));
      float strip = 1.-smoothstep(.09,.85+.23*grit.r,abs(edge));
      vec3 slush = mix(vec3(.113,.13,.137),vec3(.524,.596,.658),cover);
      diffuseColor.rgb = mix(diffuseColor.rgb,slush*(.78+.41*grit.r),strip);
      roughnessFactor = mix(roughnessFactor,.49+.37*cover,strip);
      metalnessFactor *= 1.-strip;
      normal = normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,0.),strip));
    }
`;

export function shipwayFinish(level) {
  // This slab is global. Leave the shared concrete, used on other maps
  // and also on the distant cliffs, entirely unchanged.
  const mat = surfaceCopy(level,'concreteDirty');
  finish(mat,'slipway','vec3 iceDx=dFdx(vUWP), iceDy=dFdy(vUWP); bool deck = false;\n' + thaw,
    {common:shipwayMargin});
  return mat;
}

const railSnow = /* glsl */`
    // A fine, broken margin ties the larger pockets to their rail.
    // The narrow return stair behind the ribs is more sheltered.
    bool mainStair = abs(vUWP.x)>10.99;
    float across = mainStair ? vUWP.z+21. : vUWP.x+9.12;
    float margin = (mainStair ? 2.9 : 1.5)-abs(across);
    float fall = .29*wind.r+.21*wind.b+.33*granules.g+.17*granules.a;
    float lee = mainStair ? (across<0. ? .31 : .16) : .073;
    float reach = lee+.93*(fall-.53)-margin;
    // The same stamped plate caps the two raised crate stands in
    // the rib yard, where there is no stair edge to catch snow.
    float frostBand = smoothstep(-.117,.064,reach)*smoothstep(.88,.99,vUWN.y)
      *(1.-smoothstep(-10.,-9.,vUWP.z));
    roughnessFactor = mix(roughnessFactor,.84,frostBand);
    metalnessFactor = mix(metalnessFactor,.02,frostBand);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.65,.74,.82)*(.65+.53*granules.g),frostBand);
`;

// A shallow raised lozenge rolls into alternate directions in the
// steel. Filter the relief by screen footprint before the first repeat
// can shimmer. Leave the risers and the original footstep surface alone.
export function treadFinish(level) {
  if(level.mats.mats.keelTread) return 'keelTread';
  const mat = surfaceCopy(level,'metalPainted');
  mat.name = 'keelTread';
  level.mats.mats[mat.name] = mat;
  level.mats.surfaceOf.set(mat,level.mats.surface(level.mats.get('metalPainted')));
  finish(mat,'tread', /* glsl */`
    vec2 cell = (vUWP.xz+vec2(.34,.51)*vUWP.y)/.037;
    float pixel = max(length(dFdx(cell)),length(dFdy(cell)));
    float visible = (1.-smoothstep(.095,.341,pixel))*smoothstep(.9,.99,vUWN.y);
    vec2 center = fract(cell)-.5;
    float slant = mod(floor(cell.x)+floor(cell.y),2.)*2.-1.;
    mat2 frame = mat2(1.,-slant,slant,1.)*.70710678;
    vec2 stamp = frame*center;
    float inset = .115-.65*stamp.x*stamp.x-abs(stamp.y);
    float aa = max(.019,pixel*.52);
    float top = smoothstep(-aa,.047+aa,inset)*visible;
    float roll = smoothstep(-aa,.023,inset)*(1.-smoothstep(.03,.091+aa,inset));
    vec2 tilt = vec2(1.3*stamp.x,sign(stamp.y))*frame*roll*visible;
    normal = normalize(normal+mat3(viewMatrix)*vec3(tilt.x,0.,tilt.y)*.29);
    diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.104,.119,.133),.37*top);
    roughnessFactor = mix(roughnessFactor,.371,top);
    metalnessFactor = mix(metalnessFactor,.69,top);
    vec2 uv = vUWP.xz+vec2(.173,.1)*vUWP.y;
    vec4 wind = texture2D(uNoise,uv*.51);
    vec4 granules = texture2D(uNoise,uv*4.62+.17*wind.rb);
    ${railSnow}
  `, { lite: /* glsl */`
    // The rail has physical pockets of snow on Low too. Connect their
    // edges to the stringer with one sample, omitting the rolled tread.
    vec4 wind = texture2D(uNoise,(vUWP.xz+vec2(.173,.1)*vUWP.y)*1.13);
    vec4 granules = wind;
    ${railSnow}
  ` });
  return mat.name;
}

// The heated plant is behind translucent industrial glazing. The cold
// frame freezes first. Runoff remains liquid towards the middle. The
// panes share the scene reflection and stay opaque to the depth buffer.
export function clerestoryFinish(mat,pitch) {
  finish(mat,'clerestory', /* glsl */`
    vec2 p = vUWP.zy;
    float bay = floor(p.x/${pitch}+.5);
    vec2 q = vec2(p.x-bay*${pitch}, p.y-7.16);
    vec2 size = vec2(1.08,.68);
    vec2 gap = abs(mod(q+.5*size,size)-.5*size);
    vec4 grain = texture2D(uNoise,p*vec2(.73,.31));
    vec4 run = texture2D(uNoise,p*vec2(2.72,.34)+.019*grain.rg);
    float seam = max(0.,min(gap.x,gap.y)-.04-.075*(grain.g-.5));
    float frost = exp(-seam*11.) * (.42+.48*run.g+.11*grain.b);
    float mist = .72*grain.r + .28*run.b;
    float wet = smoothstep(.58,.78,.5*run.g+.41*run.r+.13*grain.g)*(1.-frost);
    float variation = .79+.16*sin(bay*3.17+floor(q.x/1.08)*1.47)+.29*mist;
    diffuseColor.rgb = mix(diffuseColor.rgb*variation,vec3(.32,.41,.473),.72*frost);
    roughnessFactor = clamp(.227+.49*frost+.139*mist-.126*wet,.171,.86);
  `);
}

// Ice remains opaque to the depth buffer. Refract into a pair of internal
// layers rather than sampling objects on the other side of a solid cliff.
// Both the collision shell and the hand-shaped crust share world coordinates.
const glacier = /* glsl */`
    vec3 p = vUWP;
    vec3 n = normalize(vUWN);
    vec3 eye = normalize(cameraPosition - p);
    vec3 dx = dFdx(p), dy = dFdy(p);
    bool fullIce = uUnifyMode < .5;
    // Tilt the bedding across whole blocks. The crossed projections avoid
    // planar streaks along the side walls of the ice passage.
    vec3 bedX = vec3(.72,.16,.59), bedY = vec3(.145,1.,-.18);
    vec3 grainX = vec3(-.69,.084,.81), grainY = vec3(.1,.89,.24);
    vec2 bed = vec2(dot(bedX,p),dot(bedY,p));
    vec2 grain = vec2(dot(grainX,p),dot(grainY,p));
    vec4 mass = texture2D(uNoise, bed*vec2(.064,.095));
    vec4 sheet = texture2D(uNoise, grain*vec2(.105,.072) + .036*mass.rb);
    vec3 foldX = bedX - vec3(0.,.34,0.);
    vec2 fold = vec2(dot(foldX,p), bed.y*.56) + .115*(sheet.bg-.5);
    vec4 cuts = texture2D(uNoise,fold*.28);
    vec4 skin = fullIce ? texture2D(uNoise,grain*.59 + .029*mass.rg + .044*cuts.rg) : sheet;
    // Bubble strings and rough grains interrupt broad clear faces. Sample
    // two oblique planes in metres. Filter from the unperturbed surface so
    // a small kink in the coarse layer cannot erase the finer ice.
    float bankIce = (1.-smoothstep(7.5,9.6,p.y)*smoothstep(31.2,32.1,abs(p.z)))*smoothstep(.28,.68,p.y);
    mat3x2 seams = mat3x2(1.78,.74, -.64,.93, 1.21,-.46);
    mat3x2 dustUV = mat3x2(13.72,-4.13, 4.15,12.53, -10.08,7.18);
    vec4 fracture = textureGrad(uNoise,seams*p+.077*skin.rg,seams*dx,seams*dy);
    vec4 dustIce = fullIce ? textureGrad(uNoise,dustUV*p+.29*fracture.rg+.44*skin.ag+.34*cuts.gr,dustUV*dx,dustUV*dy) : fracture;
    float trapped = .28*fracture.g+.42*fracture.r+.18*dustIce.g+.12*skin.r;
    float eroded = smoothstep(.462,.71,.63*cuts.g+.37*skin.r);
    float splinter = smoothstep(.48,.72,trapped+.17*(fracture.a-.5));
    float chips = .53*(dustIce.g-.5)+.33*(dustIce.r-.5)+.07*(fracture.a-.5)+.07*(fracture.g-.5);
    // Melt smooths the centres of large sheets. Wind and refreezing
    // leave more entrained air along the fractured, weathered edges.
    float clearFace = bankIce*(1.-.70*eroded);
    // A stress fracture has a dark core and a thin aerated lip. Use
    // a signed, non-periodic contour, not a line grid or albedo stamp.
    float band = bed.y + .73*mass.b + .23*sheet.r + .072*cuts.g + 1.32*(sheet.b-.5);
    // Faults radiate through the cut at different inclinations. Keep
    // their axes straight over metres, with small chips at the edges.
    float fault = .224*fold.x+.23*mass.b+.043*sheet.r+.016*cuts.g;
    float crossCut = .319*grain.x+.137*p.y+.146*sheet.r+.019*skin.r;
    vec2 faults = fract(vec2(fault,crossCut)+.023*abs(cuts.rb-.5))-.5;
    bool mainFault = abs(faults.x)<abs(faults.y);
    float side = mainFault ? faults.x : faults.y;
    float split = abs(side);
    float width = max(.0008,fwidth(split));
    float mask = smoothstep(.43,.76,sheet.b+.12*mass.g+.11*(cuts.b-.5));
    mask *= mix(1.,.18+.7*smoothstep(.39,.72,.64*skin.g+.36*fracture.r),bankIce);
    float core = (1.-smoothstep(.00043,.00235+width,split))*mask*(.007/(.007+width));
    float lip = (1.-smoothstep(.001,.006+width,split))*mask
      *smoothstep(-width,width,side)*(.008/(.008+width));
    // Interrupt the silt bands where the ice folds across a broken face.
    vec2 strata = vec2(band*.062,grain.x*.28);
    vec4 silt = fullIce ? texture2D(uNoise,strata) : vec4(0.);
    float layer = smoothstep(.66,.94,silt.a)*smoothstep(.36,.72,sheet.r);
    float pocket = smoothstep(.32,.77,mass.g*.73 + sheet.r*.38);
    float foot = 1.-smoothstep(.0,.07+.29*cuts.g+.15*mass.b,p.y);
    float frost = smoothstep(.38,.962,n.y + .23*mass.r + .091*sheet.g + .57*foot
      + bankIce*(.34*(fracture.r-.5)+.46*chips-.076));
    vec2 cutRelief = vec2(0.);
    // Each condenser aisle exposes compressed snow layers. Measure
    // from the deck at the front corner of the central cut. Continue
    // the grain around the corner by projecting along both faces.
    #ifdef USE_COLOR
      vec3 slot = vec3(abs(p.x),p.y,p.z)-vec3(3.2,5.71,-28.2);
      if (abs(slot.x)<.34 && slot.y>-.23 && slot.z> -3.36 && slot.z<.96) {
        vec3 across = vec3(-sign(p.x),0.,1.);
        mat2 bands = mat2(3.37,0.,.08,1.18);
        float section = p.y+.038*sheet.r+.027*cuts.g+.016*skin.g;
        vec4 pack = textureGrad(uNoise,bands*vec2(section,dot(across,p)),
          bands*vec2(dx.y,dot(across,dx)),bands*vec2(dy.y,dot(across,dy)));
        float ridge = smoothstep(.48,.76,.76*pack.a+.24*pack.g+.22*(skin.g-.5));
        float hem = 1.-smoothstep(.02,.26,slot.y-.072*sheet.g);
        float crown = smoothstep(1.56,2.38,slot.y+.31*(cuts.b-.5));
        float retained = clamp(.018+.34*pack.g+.043*skin.g+.213*ridge+.11*pack.r+.52*hem+.47*crown,0.,1.);
        float cover = 1.-smoothstep(.14,.34,abs(slot.x));
        cover *= smoothstep(-3.36,-2.49,slot.z)*(1.-smoothstep(.4,.96,slot.z));
        cover *= smoothstep(-.23,-.04,slot.y);
        frost = mix(frost,max(frost,retained),cover);
        cutRelief = cover*vec2(.52*(pack.a-.5)+.24*(pack.g-.5),.16*(pack.r-.5));
      }
    #endif
    // Meltwater drains in short, irregular vertical channels. Reflect
    // the sky from the small ripples, even on the otherwise flat faces.
    float runoff = .16*skin.a+.38*skin.g+.28*cuts.g+.18*sheet.r;
    float film = smoothstep(.45,.70,runoff+.115*uWet)*(1.-frost)*(1.-core);
    // Rough breakage on the vertical face fades into finer snow above.
    // A secondary fracture offsets the chipped lip by a few millimetres.
    float plane = .38*cuts.r+.35*sheet.g+.18*skin.r+.09*skin.g;
    float notch = smoothstep(.42,.54,plane);
    // The stress crack is a 9 mm smoothstep groove. Take the slope along
    // the selected fault, softening its shoulder as it goes subpixel.
    vec3 axis = mainFault ? .224*foldX : .319*grainX + vec3(0.,.137,0.);
    float t = clamp((split-.005)/.019,0.,1.);
    float slope = (6.*.009/.019)*t*(1.-t)*mask*sign(side)*(.016/(.016+width));
    // Read signed slopes in the same two frames as the ice layers. Screen
    // derivatives of a noisy height shared a slope across 2x2 fragments,
    // so the reflected sky jumped between squares each time the eye moved.
    vec3 relief = foldX*(.37*(cuts.g-.5)+.15*(skin.a-.5)) + bedY*.28*(cuts.r-.5)
      + grainX*(.46*(skin.g-.5)+.35*(sheet.r-.5)) + grainY*(.32*(skin.r-.5)+.27*(sheet.g-.5));
    vec3 grad = slope*axis + relief*(1.-.6*frost)*(1.-.63*clearFace);
    grad.yz += cutRelief;
    vec3 sparkle = vec3(dustIce.r-.5,fracture.g-.5,dustIce.g-.5);
    grad += bankIce*(.124+.16*splinter+.204*eroded)*sparkle;
    grad -= n*dot(n,grad);
    vec3 facet = normalize(n-grad*min(1.,.42/max(.001,length(grad))));
    vec3 iceNormal = normalize(mix(mat3(viewMatrix)*facet,normal,.010+.095*frost));

    // Index of refraction for visible light through ice. The internal
    // layers move at different rates when the observer steps sideways.
    vec3 ray = refract(-eye,facet,1./1.31);
    float thickness = .17 + 1.18*pocket + .49*(1.-mass.b);
    vec4 bubbles = sheet;
    float veil = .5;
    if (fullIce && keelIce) {
      // Use the surface footprint for both layers. Implicit gradients
      // would differentiate a ray that already depends on derivatives.
      mat3x2 deep = mat3x2(.73,.19, .62,0., -.19,1.)*.134;
      vec3 inside = p + ray * thickness;
      bubbles = textureGrad(uNoise,deep*inside.xzy+.026*sheet.rg,deep*dx.xzy,deep*dy.xzy);
      mat3x2 ribs = mat3x2(.145*.13,.4*.06, .13,0., -.18*.13,.7*.06);
      vec3 shallow = p + .085*ray;
      veil = textureGrad(uNoise,ribs*shallow+.012*sheet.rb,ribs*dx,ribs*dy).a;
    }
    float milk = .53*bubbles.r+.16*sheet.b+.31*mass.r+.095*(veil-.5);
    float scatter = smoothstep(.14,.83,milk+.14*lip);
    scatter = mix(scatter,.44,.76*clearFace);
    float density = mix(.78,1.48,1.-scatter);
    // Selective absorption through the blue interior, followed by broad
    // scattering from air inclusions and the soft chalk-white outer crust.
    // Approximate absorption at 650, 550 and 450 nm (Warren & Brandt,
    // 2008), with extra extinction from sediment. Multiple scattering
    // extends the optical path beyond the sampled slab thickness.
    vec3 absorption = vec3(.276,.0523,.00258);
    vec3 attenuation = exp(-(absorption*4.8+vec3(.18))*thickness*density);
    vec3 mineral = mix(vec3(.016,.108,.165), vec3(.61,.93,.96), attenuation);
    vec3 baseIce = mix(mineral,vec3(.83,.95,.98),.58*scatter);
    // Surviving light can continue into the ice. More returns from
    // aerated fragments than from dense, transparent sections. Apply
    // this to the body alone so the rough lip and snow retain their whites.
    float backscatter = mix(.32,.81,scatter)*(.92+.14*notch);
    baseIce *= backscatter;
    float cavity = 1.;
    #ifdef USE_COLOR
      // The sculpted faces store crevasse depth in the vertex tint.
      cavity = .22+.78*smoothstep(.025,.743,vColor.r);
    #endif
    baseIce *= cavity*mix(.764+.18*sheet.g+.098*skin.g+.07*notch,.938,.77*clearFace);
    baseIce *= mix(vec3(.39,.66,.87),vec3(1.),smoothstep(.14,.86,cavity));
    baseIce = mix(baseIce,vec3(.78,.91,.96),.28*lip);
    baseIce *= (1.-.73*core)*(1.-.24*layer);
    vec3 snow = vec3(.79,.878,.941)*(.74+.26*skin.r+.083*skin.g)*mix(.54,1.,cavity);
    // Mottled blue ice reflects less light than fresh windblown snow.
    // Keep aerated lips and flecks bright against denser, deeper ice.
    float lightness = .95+.13*(skin.g-.5)+(.49+.21*eroded)*chips+.17*splinter-.13*eroded;
    vec3 body = vec3(.207,.473,.591)*lightness;
    baseIce *= mix(vec3(1.),body,bankIce);
    snow *= mix(vec3(1.),vec3(.47,.528,.59)*(.90+.52*chips+.19*splinter),bankIce);
    // Finish all derivatives and implicit mip choices before selecting
    // the surface. A single fragment quad can straddle the snow line.
    if (keelIce) {
      keelFilm = film;
      diffuseColor.rgb = mix(baseIce*(1.-(.24-.172*clearFace)*film),snow,frost);
      metalnessFactor = 0.;
      float polish = .107+.084*skin.r+min(.09,2.*max(length(dx),length(dy)));
      roughnessFactor = mix(mix(.21+.23*cuts.r,polish,film),.81,frost);
      normal = iceNormal;
      // Approximate single scattering through the irregular lip. The sun
      // direction, intensity, sky fill and weather all follow the round.
      float sky = .29;
      #ifdef USE_ENVMAP
        sky = envMapIntensity;
      #endif
      // Projected fraction of the upper hemisphere. An overhanging
      // face receives much less sky through the skin than a ledge.
      float skyView = clamp(.5+.5*facet.y,0.,1.);
      vec3 lightIn = vec3(.27,.39,.48)*sky*skyView;
      #if NUM_DIR_LIGHTS > 0
        vec3 sun = directionalLights[0].direction;
        float wrap = max(.0,(dot(iceNormal,sun)+.57)/1.57);
        float forward = pow(max(0.,dot(mat3(viewMatrix)*ray,sun)),5.);
        lightIn += directionalLights[0].color*(.032*wrap+.116*forward);
      #endif
      float rim = pow(1.-clamp(dot(eye,facet),0.,1.),3.);
      // The high cut exposes beds of dark stone. Snow follows the
      // shoulders and the chutes where runoff freezes below the rock.
      // Only the vertex-coloured bank reaches this part of the yard.
      float highCut = 0.;
      #ifdef USE_COLOR
        if (p.y>7.5 && abs(p.z)>31.5) {
          float runoffLine = p.y + 4.6*(mass.r-.5) + 2.4*(sheet.b-.5)
            + 1.52*(cuts.g-.5) + .54*(skin.g-.5);
          highCut = smoothstep(7.5,9.4,p.y)*smoothstep(8.72,10.08,runoffLine);
          float bedding = p.y - .064*p.x + .21*(abs(p.z)-33.)
            + .77*(mass.r-.5) + .31*(sheet.g-.5) + .16*(skin.r-.5);
          float edge = min(abs(bedding-10.95),1.74*abs(bedding-13.49));
          float ledge = 1.-smoothstep(.04,.57,edge);
          float deposit = .36*mass.g+.31*sheet.g+.21*skin.g+.12*cuts.r;
          // The cut crosses dark sedimentary beds. Exposed seams
          // shed snow in strips. The mineral face stays cooler than
          // the refrozen cap over it.
          mat2 grainBed = mat2(-.065,.794,.96,.08);
          vec4 strata = textureGrad(uNoise,grainBed*p.xy+.031*skin.rg,grainBed*dx.xy,grainBed*dy.xy);
          float iceBreak = .39*strata.a+.46*strata.g+.15*skin.g;
          float dust = smoothstep(.371,.669,deposit+.48*n.y-.335*ledge+.27*(cuts.b-.5)+.19*(skin.r-.5)+.32*(iceBreak-.5));
          vec3 rock = vec3(.102,.119,.142)*(.19+.31*cuts.b+.46*skin.r+.66*iceBreak+.36*layer)*cavity;
          vec3 capSnow = snow*vec3(.76,.83,.92)*(.62+.57*iceBreak+.18*skin.g);
          diffuseColor.rgb = mix(diffuseColor.rgb,mix(rock,capSnow,dust),highCut);
          roughnessFactor = mix(roughnessFactor,.84,highCut);
          keelFilm *= 1.-highCut;
        }
      #endif
      totalEmissiveRadiance += lightIn*attenuation*(.31+.39*scatter+.28*rim)
        *(1.-frost)*cavity*(1.-core)*(1.-highCut)*mix(vec3(1.),body,bankIce);
    } else if (abs(p.z)>34. || abs(p.x)>45. || p.y>12.4) {
      float cap = smoothstep(.48,1.06,n.y+.28*mass.r+.48*skin.g);
      diffuseColor.rgb = mix(vec3(.11,.15,.19),vec3(.69,.77,.84),cap)*(.72+.51*sheet.r);
      roughnessFactor = .84;
      normal = normalize(mix(normal,mat3(viewMatrix)*n,.71));
    }
`;

// Wind can carry the first metre of slush under the 22 × 7.8 m
// overhang. A trodden strip crosses underneath between the columns.
const shelteredFloor = /* glsl */`
      vec2 room = vec2(11.,3.9)-abs(vec2(p.x,p.z+21.));
      float shelter = smoothstep(-.71,1.93,min(room.x,room.y)+.91*(crust.r-.5));
      float walk = (1.-smoothstep(.66,2.45,abs(p.x+.39*(drift.g-.5))))
        *(1.-smoothstep(3.95,5.42,abs(p.z+21.)));
      float sweep = .39*crust.g+.33*drift.r+.28*drift.b+.43*shelter+.27*walk;
      float grit = smoothstep(.676,.97,sweep)*max(shelter,walk);
      float seep = smoothstep(.49,.85,.59*crust.g+.41*drift.g+.18*walk);
      vec3 slab = mix(vec3(.225,.229,.219),vec3(.078,.092,.104),seep)*(.74+.46*crust.r);
      diffuseColor.rgb = mix(diffuseColor.rgb,slab,grit);
      roughnessFactor = mix(roughnessFactor,.74-.5*seep,grit);
      normal = normalize(mix(normal,mat3(viewMatrix)*n,.72*seep*grit));
`;

// The distant ridge receives the same atmospheric scatter as the yard.
// Keep bare stone dark under that veil and leave level shelves snow-white.
const fjordBed = 'vec3(.021,.043,.092)';

// On Low retain broad breaks in the distant snowline with one filtered
// sample. The deck keeps its gritted surface without the water film.
const liteSnow = /* glsl */`
    vec3 p = vUWP;
    vec3 n = normalize(vUWN);
    // The shore starts at 91 m. Both projections see a full quad.
    bool shore = dot(p.xz,p.xz)>8100.;
    vec2 uv = p.xz;
    if (shore) uv = abs(p.z)>31.5 && p.y>2.66
      ? vec2(p.x+p.z*.26,p.y+p.z*.08) : p.xz+p.y*vec2(.37,.91);
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    if (shore) {
      vec2 scale = vec2(.044,.111);
      vec4 drift = textureGrad(uNoise,uv*scale,dx*scale,dy*scale);
      float cap = smoothstep(.53,.81,n.y+.35*(drift.r-.5));
      diffuseColor.rgb = mix(${fjordBed},vec3(.69,.77,.84),cap)*(.77+.34*drift.g);
      roughnessFactor = .84;
      normal = normalize(mix(normal,mat3(viewMatrix)*n,.71));
    } else if (abs(p.y)<.001 && n.y>.9 && p.z< -10. && p.z> -27. && abs(p.x)<14.) {
      vec4 crust = textureGrad(uNoise,uv*.34,dx*.34,dy*.34);
      vec4 drift = crust.rabg;
      ${shelteredFloor}
    } else if (abs(p.y-3.409)<.002 && n.y>.9) {
      vec4 patches = textureGrad(uNoise,uv*.21,dx*.21,dy*.21);
      ${deckPath}
      float rim = smoothstep(2.5,3.8,abs(uv.y+21.));
      float cover = .53*patches.g+.25*patches.r+.22*patches.a;
      float bank = smoothstep(.53,.77,cover+.27*rim+.154*lee-.221*cleared);
      vec3 steel = vec3(.073,.092,.105)*(.69+.47*patches.r);
      diffuseColor.rgb = mix(steel,diffuseColor.rgb,bank);
      roughnessFactor = mix(.58,.87,bank);
      metalnessFactor = .43*(1.-bank);
    }
`;

export function frostFinish(mat, deck = false) {
  const shell = mat.name === 'glacier';
  const nearIce = shell
    ? 'abs(vUWP.z) < 34.15 && abs(vUWP.x) < 45. && vUWP.y < 12.4'
    : `(abs(vUWP.z) > 31.5 && vUWP.y > 2.6)
      || (vUWP.y > .01 && (vUWP.z < -24.85 ||
         (vUWP.z < -16. && abs(vUWP.x) > 20.2 && abs(vUWP.x) < 33.)))`;
  if (!deck) {
    finish(mat, shell ? 'ice' : 'frost', '', {ice:nearIce});
    return;
  }
  finish(mat, 'snow', /* glsl */`
    vec3 p = vUWP;
    vec3 n = normalize(vUWN);
    vec2 st = p.xz + p.y * vec2(0.37, 0.91);
    bool cliff = abs(p.z) > 31.5 && p.y > 2.66;
    if (cliff) st = vec2(p.x + p.z*0.26, p.y + p.z*0.08);
    vec4 drift = texture2D(uNoise, st * vec2(0.044, 0.111));
    vec4 crust = texture2D(uNoise, st * 0.43 + 0.09 * drift.rg);
    // At the glacier's side walls and overhangs, a front projection
    // stretches into long scratches. Blend the three physical planes here.
    // Evaluate screen derivatives for the whole quad before branching
    // into glacier and deck samples. Both can straddle a material edge.
    vec3 iceDx=dFdx(p), iceDy=dFdy(p);
    vec2 driftDx=.09*dFdx(drift.rg), driftDy=.09*dFdy(drift.rg);
    if (cliff && p.y<12.5) {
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
    if (cliff || (abs(p.x)>47. && p.y>2.68)) {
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
      // The exposed bands continue across adjacent gullies.
      float bed = p.y+.051*p.x+.057*p.z+1.94*(drift.g-.5)+.71*(crust.r-.5);
      float scarp = 1.-smoothstep(.13,1.82,min(abs(bed-66.8),.8*abs(bed-79.7)));
      // Let wind and slope define continuous patches. Fine crust only
      // breaks their edges, so white flecks do not fill distant faces.
      float slope = smoothstep(.53,.81,n.y+.35*(drift.r-.5)+.14*(crust.g-.5)
        +.18*seam+.22*(flakes.g-.5)-.36*scarp);
      vec3 rock = mix(${fjordBed},vec3(.69,.77,.84),slope);
      rock *= .77+.34*flakes.r+.18*seam;
      diffuseColor.rgb = mix(blueIce,rock,mountain);
      normal = normalize(mix(normal,mat3(viewMatrix)*n,.71*mountain));
      roughnessFactor = mix(roughnessFactor,.84,max(mountain,powder));
    }
    if (abs(p.x)>33.7 && abs(p.x)<37. && abs(p.z)<12.2 && abs(p.y)<.001 && n.y>.9) {
      bool outdoor = true;
      ${threshold}
    }
    if (abs(p.y)<.001 && n.y>.9 && p.z< -10. && p.z> -27. && abs(p.x)<14.) {
      ${shelteredFloor}
    }
    if (abs(p.y-3.409)<0.002 && n.y>0.9) {
      bool deck = true;
      ${thaw}
    }
  `, {lite:liteSnow, common:shipwayMargin});
}
