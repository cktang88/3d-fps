// Local finishes and fittings at the gallery and exposed cooling trench.
import { coldPosts, coldPumps, coldUnits, gantryStations } from './CalderaBulkheads.js';
import { service, disconnect, voltageLabel } from './CalderaService.js';
import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';

const sides = [-1,1], iron = 0x414547, zinc = 0xb2b1a6, blue = 0x34717a;
const v = (x,y,z) => new THREE.Vector3(x,y,z);

// Contact and daylight data can finish loading after the material. Keep
// those renderer variants in every local finish's program cache key.
function finishKey(material,suffix) {
  const prior=material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey=()=>prior()+suffix;
}

// The five high windows on each wall are at z = ±14. Reflect the eye
// ray in the concrete, then intersect it with the window plane and roof
// opening. Blur both footprints with the existing floor scan and wear.
const hallLight = /* glsl */`
  if (abs(P.x) < 15.6 && abs(P.z) < 7.5) {
    vec2 ray = (P.xz-cameraPosition.xz) / max(cameraPosition.y-P.y,0.18);
    vec2 scatter = vec2(abrasion,n2.a-0.5)*0.86 + (vec4(normal,0.0)*viewMatrix).xz*0.35;
    vec2 roof = abs(P.xz + 12.4*ray + scatter*1.9);
    float skylight = (1.0-smoothstep(3.1,7.4,roof.x))*(1.0-smoothstep(5.6,10.3,roof.y));
    float height = (14.0-sign(ray.y)*P.z) / max(abs(ray.y),0.05);
    float u = abs(P.x + height*ray.x + scatter.x*1.7);
    float edge = min(min(u,abs(u-10.0))-3.225,abs(u-21.0)-4.0);
    float pane = (1.0-smoothstep(-1.2,1.1,edge))
      * (1.0-smoothstep(0.36,2.6,abs(height-9.315+scatter.y)));
    // Scuffing polishes small islands in the concrete. Break the reflected
    // sky at saw cuts. Solid roofs cover the switch rooms, gallery
    // passage and boiler return, so the highlight stops at the jambs.
    float rubbed = smoothstep(0.21,0.74,0.51*n2.g+0.49*n1.r+abrasion*0.52);
    float openHall = (1.0-smoothstep(13.5,15.6,abs(P.x)))
      *(1.0-smoothstep(6.3,7.5,abs(P.z)));
    float gloss = (0.26+rubbed*0.74)*(1.0-chip)*openHall;
    roughnessFactor *= 1.0-0.35*gloss;
    diffuseColor.rgb *= 1.0-0.22*gloss;
    totalEmissiveRadiance += vec3(0.68,0.83,1.0)*(pane*0.24+skylight*0.19)
      * gloss*(1.0-0.54*uWet);
  }
`;

// Hands polish the crown and expose the steel just below it. Follow the
// tube normal and the original chipped paint map around the grip.
function gripWear(yellow) {
  const compile = yellow.onBeforeCompile;
  finishKey(yellow,'|railPaint');
  yellow.onBeforeCompile = (sh,r) => {
    compile.call(yellow,sh,r);
    // Bring the yellow scan down to a golden enamel in linear light.
    // The polished crown picks up the actual lights through roughness.
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', '$&\n diffuseColor.rgb *= .66;')
      .replace('float wash =', `
      float grip = smoothstep(0.25,0.90,N.y);
      float rub = smoothstep(0.39,0.69,0.55*grain.g+0.45*n2.g);
      float bare = 1.0-smoothstep(0.018,0.18,abs(N.y-0.65+0.17*(grain.r-0.5)));
      bare *= smoothstep(0.28,0.72,rub+0.51*(0.45-lum));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12,0.079,0.038), bare);
      metalnessFactor = mix(metalnessFactor,0.8,bare);
      roughnessFactor *= 1.0-0.68*max(grip,bare);
      float wash =`);
  };
}

// Project the wet floor's reflected ray onto the four suspended diffusers,
// and the openings at either end of the service bore.
// Break up their edges with the concrete normal and the condensate mask.
const trenchLight = /* glsl */`
  if (P.x > -23.15 && P.x < -8.5 && P.z < -20.72) {
    vec2 ray = (P.xz-cameraPosition.xz)/max(cameraPosition.y-P.y,0.18);
    vec2 ripple = vec2(abrasion,n2.a-0.5)*0.46 + (vec4(normal,0.0)*viewMatrix).xz*0.24;
    vec2 lamp = P.xz + ray*4.79 + ripple;
    vec4 dx = abs(lamp.x + vec4(22.95,18.98,13.85,8.70));
    float edge = min(min(dx.x,dx.y),min(dx.z,dx.w));
    float strip = (1.0-smoothstep(0.06,0.49,edge))*(1.0-smoothstep(1.22,1.72,abs(lamp.y+22.83)));
    vec2 roof = P.xz + ray*5.5 + 2.1*ripple;
    float openEnd = smoothstep(6.81,8.54,abs(roof.x+15.825));
    // Account for the wall on the left and the exchanger facing the east exit.
    float atEnd = P.z + ((ray.x>0.0 ? -7.53 : -23.15)-P.x)*ray.y
      *sign(ray.x)/max(0.02,abs(ray.x)) + ripple.y;
    float light = openEnd*smoothstep(-25.8,-24.12,atEnd)
      *(1.0-smoothstep(-23.28,-22.2,atEnd));
    // The broad sky image survives mainly along the saturated channel.
    // Rough patches elsewhere still pick up the brighter fluorescent tubes.
    float gloss = smoothstep(0.52,0.72,pool+0.12*abrasion)*(0.68+0.32*n2.r);
    totalEmissiveRadiance += gloss*vec3(0.57,0.76,1.0)*((0.09+0.29*channel)*light+0.36*strip);
  }
`;

// The west bypass starts at x = -27 with 218 mm sleeves. The main
// aisle starts at x = ±1 with 200 mm sleeves. Both have a 3 m pitch.
// A thin wet edge runs down the paint from the lower half of a gasket.
// Raised steel uses another material and keeps its separate highlights.
function gasketWear(steam) {
  const compile=steam.onBeforeCompile;
  finishKey(steam,'|steamGaskets');
  steam.onBeforeCompile=(sh,r)=>{
    compile.call(steam,sh,r);
    sh.fragmentShader=sh.fragmentShader.replace('patina = broken * uUni2.z;', `$&
      if (abs(P.y-4.51)<0.315 && P.z>16.25) {
        bool bypass = P.z>26.5;
        float collar = bypass ? -0.109 : 1.10;
        float width = bypass ? 0.109 : 0.10;
        float gap = abs(mod(abs(P.x)-collar+1.5,3.0)-1.5)-width;
        float rim = 1.0-smoothstep(0.006,0.061,gap);
        float trail = 1.0-smoothstep(0.006,0.043,abs(gap-0.078+0.046*(grain.r-0.5)));
        float low = 1.0-smoothstep(4.37,4.69,P.y);
        float seep = low * smoothstep(0.37,0.68,n1.g*0.42+n2.a*0.58);
        float damp = min(1.0,0.28*rim+seep*(0.67*rim+0.49*trail));
        diffuseColor.rgb *= mix(vec3(1.0),vec3(0.32,0.38,0.31),damp);
        roughnessFactor *= 1.0-0.51*damp;
      }`);
  };
}

export function plantFinishes(l,steam) {
  gasketWear(steam);
  const basalt = new THREE.MeshStandardMaterial({
    map:l.basaltAtlas, color:l.basaltAtlas ? 0xffffff : 0x565853, roughness:0.89,
  });
  basalt.name = 'basalt';
  l.mats.applyUnify(basalt, {grime:0.18,wet:0.65,rmin:0.48});
  const yellow = new THREE.MeshStandardMaterial({
    map:l.railAtlas, color:l.railAtlas ? 0xffffff : 0xffb719, roughness:0.39, metalness:0.18,
  });
  yellow.name = 'safetyRail';
  l.mats.applyUnify(yellow, {grime:0.17,wet:0.43,rmin:0.18,sat:1,wear:true});
  gripWear(yellow);

  // Condensate sits in shallow patches around the trench even between
  // showers. Reuse the world noise and wet reflection path on Medium+.
  const floor = l.mats.get('concreteFloor');
  const compile = floor.onBeforeCompile;
  finishKey(floor,'|trenchLight|highWindows');
  floor.onBeforeCompile = (sh,r) => {
    compile.call(floor,sh,r);
    sh.fragmentShader = sh.fragmentShader
      .replace('float patina =', 'float abrasion = 0.0; float patina =')
      .replace('float wash =', 'abrasion = grain.g - 0.5; float wash =')
      .replace('float porous =', `
      vec2 footprint = min(fwidth(P.xz), vec2(0.18));
      if (P.z < -14.4 && abs(P.x) < 30.0 && up > 0.5 && uUnifyMode < 0.5) {
        float nearDrain = 1.0 - smoothstep(0.0, 3.0, abs(P.z + 22.11));
        float pool = n2.g * 0.54 + n1.g * 0.24 + n1.r * 0.22 + nearDrain * 0.15 + 0.31*abrasion;
        float channel = 1.0-smoothstep(0.36,0.87,abs(P.z+22.11)+abrasion*0.39);
        pool += 0.11*channel - 0.17*(1.0-nearDrain);
        ${trenchLight}
        wet = max(wet, smoothstep(0.32, 0.66, pool));
        pud = max(pud, 0.79 * smoothstep(0.53, 0.765, pool));
      }
      // Traffic and splash patches cross the saw-cut threshold joints.
      if (up > 0.5 && uUnifyMode < 0.5) {
        vec2 panels = vec2(2.94,2.51);
        vec2 cut = abs(fract(P.xz / panels + 0.5) - 0.5) * panels;
        vec2 width = 0.013 + footprint * 0.67;
        vec2 seam = 0.013 / width * (1.0-smoothstep(vec2(0.0),width,cut));
        float chip = max(seam.x,seam.y) * (0.49 + abrasion*0.46);
        diffuseColor.rgb *= (1.0-chip) * (0.83 + 0.29*n2.g);
        roughnessFactor *= (0.81 + 0.19*n1.r);
        ${hallLight}
      }
      float porous =`);
  };
  l.mats.get('grating').color.setHex(0xcac8be);
  concrete(l);
  return { basalt,yellow };
}

// The ridge is a weak surface reflection over the actual opening. The
// exterior, sky and steel reveals behind it stay visible through both
// faces. Shattering a pane removes the tint and leaves the view intact.
export function clerestory(l) {
  const pane = new THREE.MeshBasicMaterial({
    map:l.ridgeAtlas, color:0xe7edef, transparent:true, opacity:.27,
    side:THREE.DoubleSide, depthWrite:false, forceSinglePass:true,
  });
  pane.name = 'ridgeView';
  // The clerestory lights break when shot (world/GlassBreak.js).
  markGlass(pane, 'plate');
  if (l.ridgeAtlas) pane.onBeforeCompile = sh => {
    const varying = 'varying vec3 vRidgeRay;\n';
    sh.vertexShader = varying + sh.vertexShader.replace('#include <project_vertex>', `
      #include <project_vertex>
      vRidgeRay = (modelMatrix * vec4(transformed,1.0)).xyz - cameraPosition;`);
    sh.fragmentShader = varying + sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 ray = normalize(vRidgeRay);
      vec2 tex = vec2(0.5 - 0.318 * atan(ray.x * sign(ray.z), abs(ray.z)), 0.23 + ray.y * 1.43);
      vec2 edge = min(vMapUv, 1.0-vMapUv);
      float rim = 1.0-smoothstep(0.0,0.056,min(edge.x,edge.y));
      float grazing = pow(1.0-clamp(abs(ray.z),0.0,1.0),3.0);
      vec3 ridge = texture2D(map,tex).rgb;
      diffuseColor.rgb *= mix(vec3(0.10,0.17,0.19),ridge,0.35+0.5*grazing)*(1.0-.51*rim);
      diffuseColor.a += 0.46*grazing+0.19*rim;`);
  };
  return pane;
}

// 75 by 140 mm oval. Share the rim vertices along each semicircle.
// The bottom sits flat on a welded seat and needs no second face.
function galleryFlange() {
  const p=[],n=[],indices=[], steps=4, rim=2*(steps+1);
  for(const end of sides) for(let i=0;i<=steps;i++) {
    const nx=-end*Math.cos(i*Math.PI/steps), nz=end*Math.sin(i*Math.PI/steps);
    const x=.0375*nx, z=.0325*end+.0375*nz;
    // Two vertices on the curved side and one on the flat top.
    const j=p.length/3,k=(j+3)%(3*rim);
    p.push(x,0,z, x,.01,z, x,.01,z);
    n.push(nx,0,nz, nx,0,nz, 0,1,0);
    indices.push(j,k,j+1, j+1,k,k+1);
    if(j && k) indices.push(2,j+2,k+2);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
  return g.setIndex(indices);
}

function gallery(d,mark) {
  const l = d.level, foot=galleryFlange();
  for (const s of sides) {
    const z = -10+s*1.7;
    // The duct wall protects the rear. Only the edge over the turbine
    // aisle needs a freestanding guard and welded flange seats.
    if(s>0) for(let i=0;i<16;i++) {
      const x = 1.5*i-11.25;
      // Both anchors straddle the rail along the direction of loading.
      d.add(foot.clone().translate(x,3.618,z),iron,'metal');
      d.rod([x,3.627,z],[x,3.707,z],.0275,iron,'metal',8);
      for(const k of sides) {
        const bz = z+.051*k;
        d.bolt(x,3.628,bz,.011,zinc,0,1,0);
        l.blob(x,bz,.029,.029,0,3.629);
      }
      // A tee carries the continuous grip. Both set screws are
      // accessible from the deck, clear of the gripping surface.
      d.rod([x-.0275,4.62,z],[x+.0275,4.62,z],.0275,0xe3a32f,'paint',8);
      d.rod([x,4.56,z],[x,4.62,z],.0275,0xe3a32f,'paint',8);
      for(const y of [4.575,4.62]) d.bolt(x,y,z-.026*s,.007,iron,0,0,-s);
      l.blob(x,z-s*.044,.218,.088,0,3.609);
      if(i%3!==0) mark('grease',[x,3.61,z-s*.086],.165,.162,0,0,true);
    }
    // Replace the plain sheet between the removable lids and the cabinets
    // with inset grating. The solid backing remains below the treads.
    for(let i=0;i<5;i++) {
      const x = s*(4.86+1.53*i);
      const g = new THREE.PlaneGeometry(1.48,2.08).rotateX(-Math.PI/2).translate(x,3.605,-10.44);
      // The passage below is in constant use. A 20 texel hole in
      // MetalWalkway013 spans 17.5 mm with this repeat.
      l.mesh('grating',g,{worldUV:.896,cast:false});
    }
    const x = 3*s, panelZ = -10-0.67*s;
    for(const k of sides) {
      const u = panelZ+k*0.802;
      d.box(x+s*1.008,4.71,u,0.081,2.12,0.084,blue);
      for(const y of [3.74,5.59]) d.bolt(x+s*1.049,y,u,0.023,zinc,s,0,0);
      d.box(x,3.744,u,2.018,0.095,0.181,iron,'metal');
    }
    // Cable tails climb from a gland at the foot of the cabinet.
    for(const k of [-1,0,1]) {
      const u = panelZ+k*0.073;
      d.pipe([[x+1.12*s,3.61,u],[x+1.12*s,3.77,u],
        [x+1.099*s,3.83,u],[x+s,3.856,u]],0.012,k===1?zinc:iron,'metal',6,6);
    }
    d.box(x+s*1.116,3.626,panelZ,0.184,0.053,0.304,zinc,'metal');
  }
}

function hall(d,mark) {
  for (const s of sides) {
    // Roof light grid at the opening. Rolled steel flanges catch
    // backlight along both sides of each truss.
    d.box(4.96*s,12.25,0,0.17,0.58,16.12,zinc,'metal');
    d.box(1.76*s,12.4,0,0.097,0.19,16,iron);
    for(let i=1;i<=4;i++) d.box(0,12.44,s*1.91*i,10,0.143,0.088,iron);
    for(const offset of gantryStations) {
      const x=offset*s;
      d.box(x,10.194,0,0.54,0.054,27.33,0x985f3d);
      d.box(x,9.918,0,0.53,0.051,27.33,0x804f30);
      for(const k of sides) {
        d.box(x,9.255,k*13.318,0.37,2.16,0.174,iron);
        d.box(x,9.994,k*13.294,0.69,0.71,0.307,0x79543d);
      }
    }
    // Sunlight used to fill the unframed openings above the two side
    // passages. The slats sit between the top of each vestibule roof
    // and the hall ceiling, with a clear view of sky through the gaps.
    for(const end of sides) {
      const z = end*13;
      const u = 29.87*s;
      for(const j of sides) d.box(u,9.687,z+j*1.498,0.435,4.73,0.251,iron);
      for(const y of [7.49,11.886]) d.box(u,y,z,0.427,0.24,3.08,iron);
      d.box(u-0.114*s,9.687,z,0.102,4.36,0.092,zinc,'metal');
      for(let i=0; i<10; i++) {
        d.box(u,7.811+0.416*i,z,0.438,0.087,2.91,
          i%4?0x868d8c:0x696e71,'paint',0,0,0,s*0.39);
      }
    }
    // Twin steam lines hang from the neighbouring truss on a short
    // crosshead. The clamps sit beyond the elbow into the generator.
    const x = 5*s;
    for (const dz of [6.1,10.1]) {
      const z = dz*s;
      d.box(5.5*s,9.839,z,2.368,.145,.2,iron);
      // The lower collar bears on the crossbar. The upper collar
      // transfers its load to the same rods through two lugs.
      d.box(x,7.352,z,1.36,0.098,0.231,zinc,'metal');
      for(const k of sides) {
        d.box(x+0.563*k,8.575,z,0.047,2.56,0.07,zinc,'metal');
        d.box(x+0.563*k,7.29,z,0.096,0.071,0.099,iron);
        d.box(x+0.485*k,8.66,z,0.228,0.10,0.139,iron);
      }
    }
    // Feed conduit and isolators at each boiler door. They stay on
    // concrete, outside the signs and the existing routes.
    for(const k of sides) for(const column of [11.88,20.01]) {
      const u = k*column;
      for (const j of sides) d.pipe([[u+j*0.081,0.04,13.49*s],[u+j*0.081,4.8,13.49*s],
        [u+j*0.081,5.61,13.49*s],[u+k*0.29+j*0.081,5.968,13.49*s],
        [u+k*0.38+j*0.081,6.28,13.31*s]],0.043,j>0?zinc:iron,'paint',6,9);
      for(const y of [1.38,3.32]) {
        d.box(u,y,s*13.403,0.6,0.817,0.395,0x818689);
        d.box(u,y,s*13.19,0.557,0.779,0.051,0xa4a8a1);
        d.box(u,y,s*13.156,0.206,0.104,0.021,0xf5b438);
        d.box(u+0.195,y,s*13.139,0.048,0.191,0.084,iron,'metal');
      }
      mark('runoff',[u,0.642,s*13.599],0.63,0.735,s>0?Math.PI:0);
    }
  }
}
export function stationFittings(d,mark,sign) {
  vestibules(d,mark,sign);
  gallery(d,mark);
  hall(d,mark);
  coolingTrench(d,mark);
}

// The exposed trench gets its own joints and bleed marks. Reuse the
// concrete's normal, roughness and noise samples at their original scales.
function concrete(l) {
  for(const name of ['concreteWall','concreteDirty']) {
    const m = l.mats.get(name);
    m.color.setHex(name==='concreteWall' ? 0xbac0bc : 0xe1dfd1);
    const compile = m.onBeforeCompile;
    finishKey(m,'|tieHoles');
    m.onBeforeCompile = (sh,r) => {
      compile.call(m,sh,r);
      sh.fragmentShader = sh.fragmentShader.replace('patina = broken * uUni2.z;', `$&
        // Shuttered concrete with a broken lime edge and rain-darkened
        // vertical seams. Narrow streaks align to gravity on both axes.
        // Align form ties to the flat face of each pour. Weathering blends
        // between projections on bends but the formwork has straight edges.
        vec2 formUV = aN.y > .5 ? P.xz : (aN.x > aN.z + .0001 ? P.zy : P.xy);
        vec2 course = abs(fract(formUV / vec2(3.17,1.69) + 0.5) - 0.5) * vec2(3.17,1.69);
        float joint = min(course.x,course.y);
        float mottle = 0.42 * n2.a + grain.g * 0.28 + grain.a * 0.3;
        float bleed = smoothstep(0.54,0.9,mottle + 0.21*contact);
        float lime = smoothstep(0.48,0.78,grain.g * 0.53 + 0.47 * n2.g);
        vec3 crust = mix(vec3(1.12),vec3(0.63,0.53,0.38),bleed);
        crust *= mix(0.73,1.0,smoothstep(0.0,0.018,joint + grain.g*0.006));
        crust += vec3(0.27) * (1.0-smoothstep(0.009,0.03,abs(joint-0.031))) * grain.r;
        // Sheltered concrete retains its shutter joints. Rain wash and
        // efflorescence are weaker away from the cut and its wet plinths.
        float exposed = (1.0-up)*(1.0-0.54*ind);
        patina *= 1.0-0.46*ind;
        diffuseColor.rgb *= mix(vec3(1.0),crust,exposed);
        diffuseColor.rgb += exposed * vec3(0.049,0.041,0.036)*lime;
        // Recesses left by the two pairs of form ties in each pour.
        vec2 tie = course - vec2(0.82,0.42);
        float bore = length(tie)+0.007*(grain.r-0.5);
        float pit = 1.0-smoothstep(0.014,0.035,bore);
        float rim = 1.0-smoothstep(0.005,0.017,abs(bore-0.036));
        diffuseColor.rgb *= 1.0+(1.0-up)*smoothstep(0.95,1.2,P.y+0.9)
          *(rim*0.32-pit*0.82)*(1.0-smoothstep(7.5,14.0,length(cameraPosition-P)));
        if (P.z < -14.4 && P.y < 0.82) {
          float damp = 1.0-smoothstep(0.08,0.47,P.y+0.59*(0.5-mottle)+0.23*(0.5-grain.r));
          diffuseColor.rgb *= mix(vec3(1.0),vec3(0.32,0.39,0.17),damp*(1.0-up));
          roughnessFactor *= 1.0-0.48*damp;
        }
      `);
    };
  }
}

// The exchanger coil sits behind two courses of galvanized guard wire.
// Fold each wire down its centre for a highlight that follows the view.
// Only the two faces towards the aisle survive against the opaque casing.
function coilGuard(d,x,z,k) {
  const pos=[], index=[];
  const wire = (u,y,du,dy,depth) => {
    const j = pos.length/3, width = 0.0045;
    for (const t of [-1,0,1]) {
      const r = x+k*(depth-0.0035*Math.abs(t));
      const h = y+(du ? t*width : 0), w = z+u-(dy ? t*width : 0);
      pos.push(r,h,w, r,h+dy,w+du);
    }
    for(let i=j;i<j+4;i+=2) {
      if(k<0) index.push(i,i+1,i+2, i+2,i+1,i+3);
      else index.push(i,i+2,i+1, i+2,i+3,i+1);
    }
  };
  d.box(x+k*1.414,1.784,z,0.012,1.922,2.439,0x414848,'metal');
  for(let i=-16;i<=16;i++) wire(0.074*i,0.846,0,1.884,1.43);
  for(let i=0;i<22;i++) wire(-1.211,0.897+0.086*i,2.422,0,1.436);
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  mesh.setIndex(index);
  mesh.computeVertexNormals();
  d.add(mesh,0x767669,'metal');
}

// The control box is wired into the fixed rail below the removable door.
// Keep the gasket, rolled corner and latch leaves clear of both labels.
function chillerDoor(d,mark,x,z,k) {
  const p = (u,h,r) => [x+k*u,h,z+k*r];
  const box = (u,h,r,w,height,depth,color,kind) =>
    d.box(...p(u,h,r),w,height,depth,color,kind);
  const rubber = 0x1d292b;
  for (const side of sides) {
    box(side*1.199,2.236,1.757,0.038,2.788,0.019,rubber);
    box(side*1.334,2.236,1.761,0.219,2.79,0.033,0x427e86);
    for(const h of [1.126,2.537,3.473]) {
      const u=side*1.196;
      box(u,h,1.781,.146,.045,.034,side<0?0x49787b:0x715e48,'metal');
      if (side<0) d.rod(p(u,h-.058,1.797),p(u,h+.058,1.797),.016,blue,'paint',7);
      else box(u+.034,h,1.809,.027,.121,.033,0x797867,'metal');
      d.bolt(...p(u-.052*side,h,1.797),.011,iron,0,0,k);
      if(h>2) mark('runoff',p(side*1.256,h-0.242,1.779),0.127,0.395,k<0?Math.PI:0);
    }
    mark('runoff',p(side*1.238,0.448,1.773),0.487,0.769,k<0?Math.PI:0);
    box(side*.235,1.673,1.897,.021,.565,.021,0x747671,'metal');
  }
  box(0,0.882,1.752,2.358,0.083,0.072,rubber);
  box(0,3.64,1.756,2.37,0.041,0.036,0x669094,'metal');
  box(.164,1.359,1.837,.049,.055,.061,iron,'metal');
  box(-1.061,1.035,1.809,.104,.103,.136,iron,'metal');
  d.pipe([p(.164,1.36,1.836),p(.164,1.129,1.838),p(.116,1.068,1.849),
    p(-0.037,1.031,1.854),p(-0.868,1.033,1.838),p(-1.019,1.035,1.827)],
    .014,0x898c83,'metal',7,13);
  for (const h of [1.302,1.322]) d.rod(p(.164,h,1.837),p(.164,h+.013,1.837),
    .021,iron,'metal',7);
  box(-.753,1.032,1.819,.023,.059,.141,zinc,'metal');

  // Condensate outlet below the coil. A water trap and a visible air
  // break discharge into a drain pot, clear of the opening door and
  // the maintenance cable. The drain joins the channel below grade.
  const drain=(u,h)=>p(u,h,1.928);
  d.rod(p(.899,.697,1.75),p(.899,.697,1.807),.078,iron,'metal',8);
  // Keep the drop straight inside the strap and at the end of the
  // outlet. Long interpolated bends poke through the clamp at eye level.
  d.pipe([p(.899,.697,1.797),p(.899,.697,1.861),p(.899,.677,1.908),
    drain(.899,.635),drain(.899,.576),drain(.899,.514),drain(.899,.401),
    drain(.87,.332),drain(.799,.305),drain(.728,.332),drain(.699,.401),
    drain(.699,.429),drain(.676,.484),drain(.619,.507),drain(.562,.507),
    drain(.505,.484),drain(.482,.429),drain(.482,.307),drain(.482,.103)],.031,zinc,'metal',9,32);
  box(.899,.551,1.864,.092,.056,.217,iron,'metal');
  d.rod(drain(.482,.103),drain(.482,.148),.038,iron,'metal',8);
  d.rod(drain(.482,-.002),drain(.482,.014),.121,iron,'metal',12);
  d.rod(drain(.482,.012),drain(.482,.016),.093,rubber,'paint',12);
  for(const u of [-.052,0,.052]) box(.482+u,.018,1.928,.018,.009,.19,zinc,'metal');
}

function intakeBlades(d,x,z) {
  for(let i=0;i<10;i++) {
    const h = 0.58+0.22*i;
    d.box(x,h,z,2.36,0.023,0.224,0x8f918d,'metal',0,0,0.53);
    d.box(x,h-0.067,z+0.091,2.36,0.037,0.019,i===2?0x876b51:zinc,'metal');
  }
  for (const k of sides) {
    d.box(x+k*0.394,1.55,z-0.068,0.043,2.32,0.121,iron);
    for(const h of [0.507,1.526,2.529]) d.bolt(x+0.01+k*1.217,h,z+0.116,0.031,zinc);
  }
}

// Bolted crossbars close the gap between successive 1.48 m drain lids.
// Stop short of the two exchanger plinths that straddle the channel.
function trenchLids(d) {
  for (let i=-19;i<=19;i++) {
    const x=1.48*i;
    if (Math.abs(x+6)<1.56 || Math.abs(x-17)<1.56) continue;
    d.box(x,0.017,-22.11,0.076,0.015,0.643,i%5?0x928c82:0xb4b8b6,'metal');
    for (const k of sides) d.bolt(x,0.024,-22.11+k*0.283,0.025,iron,0,1,0);
  }
}

// Each wide joint on the high-pressure main faces both approaches.
// The most visible fasteners are on the underside, facing the aisle.
function coolingMain(d,s) {
  for(let i=1;i<30;i+=3) {
    // Two collars pass through a riser. Exposed flanges alone need bolts.
    if(i===(s<0?7:16)) continue;
    const x=(i+0.065)*s;
    d.rod([x-0.013,4.95,-25.48],[x+0.013,4.95,-25.48],0.516,iron,'metal',12);
    for(const k of sides) for(let j=-4;j<=1;j++) {
      const a=j*Math.PI/6;
      d.bolt(x+k*0.064,4.95+0.452*Math.sin(a),-25.48+0.452*Math.cos(a),
        0.043,j===-1?0x946543:0xc6b492,k,0,0);
    }
  }
  // Keep the intermediate pipe shoes on concrete. The eastern pump
  // house opens twice onto a cliff walk with no wall to receive them.
  for (const span of [2,8.74,16.38,19.36,24.64]) {
    if (s>0 && (span===8.74 || span===16.38 || span===24.64)) continue;
    const x=s*span;
    d.box(x,4.236,-25.946,0.537,0.832,0.144,iron,'metal');
    d.box(x,4.298,-25.397,0.269,0.117,1.145,blue);
    d.box(x,4.079,-25.53,0.103,0.122,0.866,iron,'metal',0,0,-0.493);
    d.box(x,4.455,-25.48,0.338,0.256,0.427,0x78766b,'metal');
    d.rod([x-0.085,4.95,-25.48],[x+0.085,4.95,-25.48],0.435,blue,'metal',14);
    for (const k of sides) {
      d.bolt(x+k*0.181,4.004,-25.875,0.047,zinc);
      d.bolt(x+k*0.134,4.453,-25.269,0.034,iron);
    }
  }
}

function coolingTrench(d,mark) {
  const l = d.level;
  trenchLids(d);
  // The western cables follow three spans of the wall. Seat each pair
  // in a common cleat with a spacer running back to the concrete.
  for (const [a,b,sag] of [[4.1,12.9,0.84],[13.1,20.9,0.66],[21.1,27.9,0.93]]) {
    for (const t of [0.31,0.69]) {
      const x=-(a+(b-a)*t), y=3.87-4*sag*t*(1-t);
      d.box(x,y,-25.868,0.074,0.098,0.292,iron,'metal');
      d.box(x,y,-25.689,0.064,0.248,0.084,0x8d8e82,'metal');
      d.bolt(x,y,-25.65,0.026,iron);
    }
  }
  for (const s of sides) {
    coolingMain(d,s);
    l.interiorLight(s*26.55,3.16,-19.75,0xc4e5ff,26,7.63);
    // The feed boxes sit over paired bends beneath the wall main.
    for (const i of coldPosts(s)) {
      const x = i*s;
      mark('runoff',[x-0.295,2.07,-25.995],1.16,4.02);
      d.box(x+0.618,3.54,-25.889,0.474,0.616,0.229,0x8f9b99);
      d.box(x+0.618,3.54,-25.755,0.443,0.559,0.046,zinc,'metal');
      for(const k of sides) {
        d.bolt(x+0.618+k*0.166,3.762,-25.731,0.022,iron);
        d.pipe([[x+0.613+k*0.117,3.289,-25.857],[x+0.613+k*0.117,3.12,-25.811],
          [x+0.404,2.98+k*0.07,-25.824],[x,2.927+k*0.07,-25.824]],0.024,iron,'metal',5,6);
      }
      l.blob(x,-25.84,2.8,1.75);
    }
    for(const [j,dz] of coldPumps(s)) {
      const x = j*s;
      intakeBlades(d,x-0.55,dz-25.78);
      d.box(x-0.54,0.346,dz-25.78,2.532,0.11,0.22,0x888781);
      for(const k of sides) d.box(x-0.54+k*1.217,1.514,dz-25.761,0.092,2.316,0.194,0x747a76);
      d.box(x-.55,2.91,dz-25.744,2.554,.082,.249,iron);
      if (s<0) {
        mark('runoff',[x-1.577,0.254,-25.662],0.428,0.292);
        mark('grease',[x-1.493,0.008,-25.617],1.184,0.697,0,0,true);
      }
      l.decalA('leak1',v(x-2.085,2.341,dz-26),v(0,0,1),0.953,4.65);
    }
    for(const {x,z,front,flanks} of coldUnits(s)) {
      d.box(x,0.026,z,3.107,0.053,3.595,0x242627);
      chillerDoor(d,mark,x,z,front);
      for(const k of flanks) {
        coilGuard(d,x,z,k);
        const face = x + k*1.47;
        const yaw = k*Math.PI/2;
        // Carrier frame below the louver, clear of the pipes.
        d.box(face,3.016,z,0.114,0.147,3.048,0x6f787a);
        d.box(face+k*0.069,2.976,z,0.047,0.126,0.089,iron);
        for(const t of sides) {
          const u = z + t*0.81;
          const edge = z + t*1.421;
          d.box(face,2.267,edge,0.151,2.816,0.262,blue);
          d.box(face,2.983,edge,0.25,0.122,0.147,0xb7c3c0);
          d.box(face+k*0.041,0.879,u,0.226,0.093,0.24,0x856a45);
          for(const y of [1.19,2.565]) {
            d.rod([face,y-0.035,u],[face,y+0.035,u],0.126,0x7d7764,'metal',9);
            d.bolt(face+0.109*k,y,u-t*0.079,0.021,zinc,k,0,0);
          }
          for(const y of [1.06,2.757]) d.bolt(face+k*0.075,y,edge,0.029,0xb69058,k,0,0);
          mark('runoff',[x+k*1.527,0.421,u],0.58,0.834,yaw);
          mark('runoff',[x+k*1.527,0.422,edge],0.259,0.829,yaw);
          d.bolt(x+1.524*k,.498,z+1.61*t,.017,zinc,k,0,0);
          l.blob(face+k*0.16,u,1.3,1.84,0,0.016);
        }
        d.box(face,0.822,z,0.152,0.044,3.489,0x94978d);
        mark('grease',[face+0.156*k,0.021,z],1.007,3.937,0,0,true);
        l.interiorLight(x+3.89*k,3.48,z-0.547,0xe2f2ff,26,8.3);
      }
    }
  }
}

// Intake controls and the hot-water return share the same fixing rails
// on opposite sides of the station. Nothing crosses the west/east exits.
function vestibules(d,mark,sign) {
  for(const s of sides) for(const end of sides) {
    const x = s*39.47, yaw = end<0?Math.PI:0;
    const at = (u,h,r) => [x + end*u,h,end*(-8.13+r)];
    const box = (u,h,r,w,height,z,color,round=0) =>
      d.box(...at(u,h,r),w,height,z,color,'paint',round,yaw);
    const panel = (id,u,y,r,w,h,insert) => sign(id,...at(u,y,r),yaw,w,h,insert);
    const enamel = s<0 ? blue : 0x973d24;
    box(0,2.854,.051,1.207,.066,.124,iron,.011);
    d.box(...at(0,2.819,.091),1.155,.026,.032,0xffe2b7,'light');
    // Both runs terminate in the wall box. Follow the inner side of
    // the edge strip so the caution triangle and warning band stay clear.
    const corner = -s*end*1.678;
    for (const j of sides) {
      const u = corner+j*0.043;
      d.rod(at(u,.98,.156),at(u,5.18,.156),.012,zinc,'metal',6);
    }
    for(const y of [1.415,2.37,3.39,4.56]) {
      box(corner,y,.119,.238,.055,.15,0x888b84);
      d.bolt(...at(corner+.095,y,.194),.009,zinc,0,0,end);
    }
    box(corner,0.908,0.092,0.264,0.281,0.179,0x9c9c91,0.015);
    for(const j of sides) d.bolt(...at(corner+j*0.102,1.012,0.181),0.015,zinc,0,0,end);
    // Cable above the switchboard beyond the arch. Follow the crest
    // of the corrugations until the two lines enter the overhead tray.
    const z = 9.51*end;
    for(const j of sides) {
      const side = 30.519*s;
      const z0 = z+0.066*j, z1 = z-4.26*end+0.066*j;
      const h = 4.356+j*0.077;
      d.rod([side,2.616,z0],[side,h-0.157,z0],0.016,iron,'paint',6);
      d.pipe([[side,h-0.201,z0],[side,h-0.101,z0],[side,h,z0-0.101*end],
        [side,h,z0-0.21*end]],0.016,iron,'paint',6,6);
      d.rod([side,h,z0-0.185*end],[side,h,z1+0.19*end],0.016,iron,'paint',6);
      d.pipe([[side,h,z1+0.204*end],[side,h,z1+0.101*end],[side,h+0.101,z1],
        [side,h+0.21,z1]],0.016,iron,'paint',6,6);
      d.rod([side,h+0.185,z1],[side,5.317,z1],0.016,iron,'paint',6);
    }
    d.box(30.526*s,3.555,z,.177,.284,.32,0x657477);
    d.box(30.613*s,3.555,z,.021,.247,.294,0xa5a59c,'powder');
    d.box(30.511*s,5.34,z-4.26*end,0.177,0.259,0.493,iron);
    for(const shift of [1.21,3.4]) d.box(30.5*s,4.36,z-shift*end,.127,.213,.033,zinc,'metal');
    const lamp = at(-0.306,2.915,1.148);
    d.level.interiorLight(...lamp,s<0 ? 0xd4efff:0xffdabb,s<0?11.5:9,5.1);
    if(s<0) {
      d.box(...at(0,1.545,.068),.806,1.423,.15,enamel,'powder',.032,yaw);
      box(0,1.545,.149,.529,.717,.021,iron);
      // The local control and supply isolator are at opposite ends of
      // the same intake room. Only the control has a process display.
      if(end>0) panel(9,0,1.545,.161,.356,.468,1);
      else {
        panel(service.feeder,0,1.44,.161,...disconnect);
        panel(service.caution,0,1.743,.161,...voltageLabel);
      }
      for(const k of sides) {
        box(-.39,1.53+k*.424,.15,.054,.098,.027,zinc);
        d.bolt(...at(.363,1.53+k*.451,.142),.013,zinc,0,0,end);
      }
      for(let i=-2;i<=2;i++) {
        const u = i*0.109;
        // The lowest wire enters the far socket. Reversing socket order
        // keeps the parallel leads apart as they bend up into the box.
        const y = 0.627+end*u*0.47, socket = corner-u*0.47;
        d.pipe([at(u,0.846,0.112),at(u,y+0.083,0.112),at(u+end*0.078,y,0.112),
          at(0.647*end,y,0.112),at(1.27*end,y,0.112),at(socket-end*0.078,y,0.112),
          at(socket,y+0.083,0.112),at(socket,0.846,0.112)],.009,i===2 ? 0x984830:iron,'paint',5,16);
        box(u,.819,.104,.037,.047,.043,zinc);
      }
      for(const offset of [0.524,1.18]) {
        const u = offset*end;
        box(u,.688,.104,.041,.354,.081,zinc);
        for(const k of sides) d.bolt(...at(u,.688+k*.146,.144),.008,iron,0,0,end);
      }
    } else {
      for(const k of sides) {
        const u=0.361*k;
        d.rod(at(u,0.011,0.115),at(u,2.238,0.115),0.086,k<0?enamel:0xb17448,'paint',10);
        for(const y of [0.34,1.21,2.226]) {
          box(u,y,0.116,0.319,0.13,0.239,iron);
          for(const j of sides) d.bolt(...at(u+j*0.114,y,0.236),0.022,zinc,0,0,end);
        }
        d.rod(at(u,2.237,0.115),at(u,2.318,0.115),0.102,0xa68a6a,'metal',10);
        d.pipe([at(u,2.303,.115),at(u,2.375,.103),at(u,2.423,.063),
          at(u,2.445,-.041)],.083,k<0?enamel:0xb17448,'paint',8,6);
        for(const y of [0.534,0.596]) d.rod(at(u,y,0.115),at(u,y+0.052,0.115),0.117,zinc,'metal',10);
        const h = 1.757+0.07*k;
        d.rod(at(u,h,.095),at(u,h,.211),.098,iron,'metal',20);
        d.rod(at(u,h,.202),at(u,h,.236),.094,zinc,'metal',20);
        mark('gauge',at(u,h,.237),.16,.16,yaw);
        d.rod(at(u,h,.244),at(u-.047*k,h+.052,.244),.004,0xb82d13,'paint',5);
        d.bolt(...at(u,h,.235),.011,iron,0,0,end);
        d.pipe([at(u,h-.077,.191),at(u,h-0.289,0.187),at(u-k*0.087,h-0.361,0.171),
          at(u-k*0.166,h-0.39,0.134),at(u-k*0.166,1.087,0.102),at(u,1.049,0.097)],
          0.018,zinc,'metal',5,9);
        d.rod(at(u,h-.135,.19),at(u,h-.088,.19),.025,0xaf8154,'metal',6);
      }
      box(0,.787,.127,.958,.148,.178,iron);
      mark('hot',at(0,.787,.217),.416,.094,yaw);
    }
  }
}
