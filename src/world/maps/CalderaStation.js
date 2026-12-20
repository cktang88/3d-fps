// Local finishes and fittings at the gallery and exposed cooling trench.
import { coldPumps } from './CalderaBulkheads.js';
import * as THREE from 'three';
import { markGlass } from '../GlassBreak.js';

const sides = [-1,1], iron = 0x414547, zinc = 0xb2b1a6, blue = 0x34717a;
const v = (x,y,z) => new THREE.Vector3(x,y,z);

// The five high windows on each wall are at z = ±13.44. Reflect the eye
// ray in the concrete, then intersect it with the window plane and roof
// opening. Blur both footprints with the existing floor scan and wear.
const hallLight = /* glsl */`
  if (abs(P.x) < 29.5 && abs(P.z) < 13.4) {
    vec2 ray = (P.xz-cameraPosition.xz) / max(cameraPosition.y-P.y,0.18);
    vec2 scatter = vec2(abrasion,n2.a-0.5)*0.86 + (vec4(normal,0.0)*viewMatrix).xz*0.35;
    vec2 roof = abs(P.xz + 12.4*ray + scatter*1.9);
    float skylight = (1.0-smoothstep(3.1,7.4,roof.x))*(1.0-smoothstep(5.6,10.3,roof.y));
    float height = (13.44-sign(ray.y)*P.z) / max(abs(ray.y),0.05);
    float u = abs(P.x + height*ray.x + scatter.x*1.7);
    float edge = min(min(u,abs(u-10.0))-3.225,abs(u-21.0)-4.0);
    float pane = (1.0-smoothstep(-1.2,1.1,edge))
      * (1.0-smoothstep(0.36,2.6,abs(height-9.315+scatter.y)));
    // Scuffing polishes small islands in the concrete. Break the reflected
    // sky at saw cuts and fade under the deck on the north wall.
    float rubbed = smoothstep(0.21,0.74,0.51*n2.g+0.49*n1.r+abrasion*0.52);
    float gloss = (0.26+rubbed*0.74)*(1.0-chip)*smoothstep(-8.7,-7.1,P.z);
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
  const key = yellow.customProgramCacheKey() + '|grip';
  yellow.customProgramCacheKey = () => key;
  yellow.onBeforeCompile = (sh,r) => {
    compile.call(yellow,sh,r);
    sh.fragmentShader = sh.fragmentShader.replace('float wash =', `
      float grip = smoothstep(0.25,0.90,N.y);
      float rub = smoothstep(0.39,0.69,0.55*grain.g+0.45*n2.g);
      float bare = 1.0-smoothstep(0.018,0.18,abs(N.y-0.65+0.17*(grain.r-0.5)));
      bare *= smoothstep(0.28,0.72,rub+0.51*(0.45-lum));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12,0.079,0.038), bare);
      metalnessFactor = mix(metalnessFactor,0.8,bare);
      roughnessFactor *= 1.0-0.68*max(grip,bare);
      vec3 eye = normalize(cameraPosition-P);
      float glint = max(0.0,dot(N,normalize(eye+vec3(0.0,1.02,0.0))));
      float crown = smoothstep(0.88,1.0,N.y);
      totalEmissiveRadiance += (0.46+0.54*rub)*(1.0-bare)*
        (vec3(0.41,0.23,0.048)*grip + vec3(0.53,0.42,0.22)*(crown+pow(glint,32.0)));
      float wash =`);
  };
}

export function plantFinishes(l) {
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
  const key = floor.customProgramCacheKey() + '|condensate|highWindows';
  floor.customProgramCacheKey = () => key;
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

// The window frames stay on the wall. The distant peaks move behind
// their mullions with the view ray, independent of pane width.
export function clerestory(l) {
  const pane = new THREE.MeshBasicMaterial({map:l.ridgeAtlas, color:0xe7edef});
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
      float shade = smoothstep(0.0,0.09,min(edge.x,edge.y));
      diffuseColor.rgb *= (texture2D(map,tex).rgb * 1.18 + 0.069) * (0.76 + 0.24 * shade);`);
  };
  return pane;
}

function gallery(d,mark) {
  const l = d.level;
  for (const s of sides) {
    const z = -10+s*1.7;
    for(let i=0;i<16;i++) {
      const x = 1.5*i-11.25;
      d.box(x,3.648,z,0.212,0.034,0.192,iron,'metal');
      d.box(x,3.691,z,0.117,0.066,0.114,0x826244);
      d.box(x,4.58,z,0.149,0.064,0.093,0xe3a32f);
      for(const k of sides) {
        const bx = x+0.075*k, bz = z-0.058*s;
        d.bolt(bx,3.665,bz,0.019,0x95958c,0,1,0);
        l.blob(bx,bz,0.062,0.073,0,3.666);
      }
      l.blob(x,z-s*0.065,0.63,0.29,0,3.638);
      if(i%3!==0) mark('grease',[x,3.61,z-s*0.113],0.293,0.275,0,0,true);
    }
    // Replace the plain sheet between the removable lids and the cabinets
    // with inset grating. The solid backing remains below the treads.
    for(let i=0;i<5;i++) {
      const x = s*(4.86+1.53*i);
      const g = new THREE.PlaneGeometry(1.48,2.08).rotateX(-Math.PI/2).translate(x,3.605,-10.44);
      l.mesh('grating',g,{worldUV:1.51,cast:false});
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
        [x+1.099*s,3.83,u],[x+s,3.856,u]],0.025,k===1?zinc:iron,'metal',6,6);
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
    for(const x of [5.9*s,14*s,26.5*s]) {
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
      d.box(5.25*s,9.816,z,1.88,0.121,0.2,iron);
      d.box(x,7.29,z,1.36,0.098,0.231,zinc,'metal');
      for(const k of sides) {
        d.box(x+0.563*k,8.575,z,0.047,2.56,0.07,zinc,'metal');
        d.box(x+0.563*k,7.228,z,0.096,0.071,0.099,iron);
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
    const key = m.customProgramCacheKey() + '|mineral';
    m.customProgramCacheKey = () => key;
    m.onBeforeCompile = (sh,r) => {
      compile.call(m,sh,r);
      sh.fragmentShader = sh.fragmentShader.replace('patina = broken * uUni2.z;', `$&
        // Shuttered concrete with a broken lime edge and rain-darkened
        // vertical seams. Narrow streaks align to gravity on both axes.
        vec2 course = abs(fract(tp / vec2(3.17,1.69) + 0.5) - 0.5) * vec2(3.17,1.69);
        float joint = min(course.x,course.y);
        float mottle = 0.42 * n2.a + grain.g * 0.28 + grain.a * 0.3;
        float bleed = smoothstep(0.54,0.9,mottle + 0.21*contact);
        float lime = smoothstep(0.48,0.78,grain.g * 0.53 + 0.47 * n2.g);
        vec3 crust = mix(vec3(1.12),vec3(0.63,0.53,0.38),bleed);
        crust *= mix(0.73,1.0,smoothstep(0.0,0.018,joint + grain.g*0.006));
        crust += vec3(0.27) * (1.0-smoothstep(0.009,0.03,abs(joint-0.031))) * grain.r;
        diffuseColor.rgb *= mix(vec3(1.0),crust,1.0-up);
        diffuseColor.rgb += (1.0-up) * vec3(0.049,0.041,0.036)*lime;
      `);
    };
  }
}

function coolingTrench(d,mark) {
  const l = d.level;
  for (const s of sides) {
    l.interiorLight(s*26.55,3.16,-19.75,0xc4e5ff,26,7.63);
    // The feed boxes sit over paired bends beneath the wall main.
    for (const i of [5,13,21,28]) {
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
      d.box(x-0.54,0.346,dz-25.78,2.532,0.11,0.22,0x888781);
      for(const k of sides) d.box(x-0.54+k*1.217,1.514,dz-25.761,0.092,2.316,0.194,0x747a76);
      for(const k of sides) d.box(x-0.55+k*0.913,2.91,dz-25.744,0.079,0.126,0.123,iron);
      l.decalA('leak1',v(x-2.085,2.341,dz-26),v(0,0,1),0.953,4.65);
    }
    for(const [x,z] of [[6*s,-19.2+2*s],[17*s,-21-2*s]]) {
      d.box(x,0.026,z,3.107,0.053,3.595,0x242627);
      for(const k of sides) {
        const face = x + k*1.47;
        const yaw = k*Math.PI/2;
        // Rigid lamp frame hung below the louver, clear of the pipes.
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
          d.bolt(x+1.541*k,0.498,z+1.61*t,0.033,zinc,k,0,0);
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
    const panel = (id,u,y,r,w,h) => sign(id,...at(u,y,r),yaw,w,h,1);
    const enamel = s<0 ? blue : 0x973d24;
    box(0,2.854,0.096,1.44,0.112,0.222,iron,0.018);
    d.box(...at(0,2.82,0.186),1.274,0.037,0.051,0xffe2b7,'light');
    box(0,2.524,0.031,1.415,0.388,0.083,iron);
    panel(s<0?6:7,0,2.524,0.074,1.387,0.361);
    // Both runs terminate in the wall box. Follow the inner side of
    // the edge strip so the caution triangle and warning band stay clear.
    const corner = -s*end*1.678;
    for (const j of sides) {
      const u = corner+j*0.043;
      d.rod(at(u,0.98,0.084),at(u,5.18,0.084),0.028,zinc,'metal',6);
    }
    for(const y of [1.415,2.37,3.39,4.56]) {
      box(corner,y,0.081,0.238,0.055,0.122,0x888b84);
      d.bolt(...at(corner+0.095,y,0.142),0.018,zinc,0,0,end);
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
      d.rod([side,3.305,z0],[side,h-0.157,z0],0.039,iron,'paint',6);
      d.pipe([[side,h-0.201,z0],[side,h-0.101,z0],[side,h,z0-0.101*end],
        [side,h,z0-0.21*end]],0.039,iron,'paint',6,6);
      d.rod([side,h,z0-0.185*end],[side,h,z1+0.19*end],0.039,iron,'paint',6);
      d.pipe([[side,h,z1+0.204*end],[side,h,z1+0.101*end],[side,h+0.101,z1],
        [side,h+0.21,z1]],0.039,iron,'paint',6,6);
      d.rod([side,h+0.185,z1],[side,5.317,z1],0.039,iron,'paint',6);
    }
    d.box(30.526*s,3.555,z,0.213,0.416,0.49,0x657477);
    d.box(30.626*s,3.575,z,0.042,0.326,0.418,0xa5a59c);
    d.box(30.511*s,5.34,z-4.26*end,0.177,0.259,0.493,iron);
    for(const shift of [1.21,3.4]) d.box(30.5*s,4.36,z-shift*end,0.13,0.333,0.108,zinc,'metal');
    const lamp = at(-0.306,2.915,1.148);
    d.level.interiorLight(...lamp,s<0 ? 0xd4efff:0xffdabb,s<0?11.5:9,5.1);
    if(s<0) {
      box(0,1.545,0.068,1.139,1.423,0.15,enamel,0.032);
      box(0,1.545,0.149,1.016,1.312,0.021,iron);
      panel(9,0,1.545,0.161,0.983,1.27);
      for(const k of sides) {
        box(-0.541,1.53+k*0.424,0.15,0.107,0.157,0.054,zinc);
        d.bolt(...at(0.543,1.53+k*0.451,0.141),0.026,zinc,0,0,end);
      }
      for(let i=-2;i<=2;i++) {
        const u = i*0.109;
        // The lowest wire enters the far socket. Reversing socket order
        // keeps the parallel leads apart as they bend up into the box.
        const y = 0.627+end*u*0.47, socket = corner-u*0.47;
        d.pipe([at(u,0.846,0.112),at(u,y+0.083,0.112),at(u+end*0.078,y,0.112),
          at(0.647*end,y,0.112),at(1.27*end,y,0.112),at(socket-end*0.078,y,0.112),
          at(socket,y+0.083,0.112),at(socket,0.846,0.112)],0.022,i===2 ? 0x984830:iron,'paint',5,16);
        box(u,0.808,0.104,0.085,0.09,0.095,zinc);
      }
      for(const offset of [0.524,1.18]) {
        const u = offset*end;
        box(u,0.688,0.104,0.076,0.322,0.121,zinc);
        for(const k of sides) d.bolt(...at(u,0.688+k*0.134,0.163),0.015,iron,0,0,end);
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
        for(const y of [0.534,0.596]) d.rod(at(u,y,0.115),at(u,y+0.052,0.115),0.117,zinc,'metal',10);
        const h = 1.757+0.07*k;
        d.rod(at(u,h,0.095),at(u,h,0.211),0.229,iron,'metal',20);
        d.rod(at(u,h,0.202),at(u,h,0.236),0.221,zinc,'metal',20);
        mark('gauge',at(u,h,0.237),0.393,0.393,yaw);
        d.rod(at(u,h,0.244),at(u-0.11*k,h+0.115,0.244),0.009,0xb82d13,'paint',5);
        d.bolt(...at(u,h,0.241),0.022,iron,0,0,end);
        d.pipe([at(u,h-0.18,0.176),at(u,h-0.289,0.187),at(u-k*0.087,h-0.361,0.171),
          at(u-k*0.166,h-0.39,0.134),at(u-k*0.166,1.087,0.102),at(u,1.049,0.097)],
          0.018,zinc,'metal',5,9);
        d.rod(at(u,h-0.286,0.185),at(u,h-0.204,0.185),0.043,0xaf8154,'metal',6);
      }
      box(0,0.787,0.127,1.193,0.287,0.178,iron);
      mark('hot',at(0,0.787,0.217),1.08,0.241,yaw);
    }
  }
}
