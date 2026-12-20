import * as THREE from 'three';

// Shared, linear and mip-filtered. Eight offset loops of mesh in RG (slope)
// and B (opening). Alpha carries the finer six-square ripstop and loose fibres.
let thread;
function threadTile(anisotropy) {
  if (thread) return thread;
  const n = 128, data = new Uint8Array(n * n * 4);
  const cos = x => Math.cos(2 * Math.PI * x), sin = x => Math.sin(2 * Math.PI * x);
  const byte = x => Math.round(255 * THREE.MathUtils.clamp(x, 0, 1));
  let seed = 8675309;
  const fibre = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296 - 0.5;
  const rib = u => (0.5 + 0.5 * cos(u * 6)) ** 16;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n, v = (j + 0.5) / n;
    const x = 8 * u + 0.25 * cos(4 * v), y = 8 * v;
    const a = 0.5 + 0.5 * cos(x), b = 0.5 + 0.5 * cos(y);
    const t = (j * n + i) * 4;
    data[t] = byte(0.5 - 0.36 * sin(x) * b + 0.08 * sin(2 * x - y) + 0.28 * fibre());
    data[t + 1] = byte(0.5 - 0.36 * sin(y) * a + 0.08 * cos(2 * y - x) + 0.28 * fibre());
    data[t + 2] = byte(0.64 - 0.49 * a * b + 0.05 * (cos(2 * x) + cos(y)) + 0.3 * fibre());
    data[t + 3] = byte(0.45 + 0.15 * cos(24 * (u - v)) + 0.19 * (rib(u) + rib(v)) + 0.34 * fibre());
  }
  thread = new THREE.DataTexture(data, n, n);
  thread.wrapS = thread.wrapT = THREE.RepeatWrapping;
  thread.minFilter = THREE.LinearMipmapLinearFilter;
  thread.magFilter = THREE.LinearFilter;
  thread.anisotropy = Math.min(2, anisotropy);
  thread.generateMipmaps = true;
  thread.needsUpdate = true;
  return thread;
}

// Both hands use the same 1K pattern. Follow the long stitched seams in
// atlas pixels. The thumb gusset, palm and finger ends stay synthetic leather.
const panels = /* glsl */`
  vec2 cut = vMapUv * 1024.;
  float side = mix(651.,634.,smoothstep(108.,310.,cut.y));
  float cuff = (cut.x-790.)*.004;
  float inset = min(min(cut.x-side,935.-cut.x),min(cut.y-77.+46.*cuff*cuff,425.-cut.y));
  // The two curved seams on either side of the thumb gusset carry
  // short, raised stitches. Let the existing normal map pick them out.
  vec2 dy = cut.yy - vec2(228.,804.);
  vec2 edge = vec2(596.,836.) + vec2(-.0051,.0064)*dy*dy;
  vec2 gusset = max(abs(cut.xx-edge), abs(dy)-vec2(100.,108.));
  float seam = 1.-smoothstep(1.,6.,min(abs(inset),min(gusset.x,gusset.y)));
  float knit = smoothstep(-1.,2.,inset)*(1.-vSleeve);
  float leather = 1.-vSleeve-knit;
  // 2.71 texels/mm on the glove, 1.84 on the sleeve. The same tile
  // gives a 1.57 mm mesh pitch and 3.08 mm ripstop squares.
  vec4 yarn = texture2D( garmentThread, cut/34. );
  float l = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
  float grain = clamp((l-.034)/(.043+l),-.42,.65);
  vec3 pigment = leather*vec3(.034,.033,.031) + knit*vec3(.022,.024,.025) + vSleeve*vec3(.053,.052,.044);
  // Keep the original lockstitches and broad scuffs. Reduce the highlights
  // painted into every ridge. Real highlights should follow the light.
  pigment *= 1.+grain*(1.46*leather+.48*knit+1.16*vSleeve+.62*seam);
  pigment *= 1.+(yarn.b-.52)*1.5*knit + (yarn.a-.50)*.57*vSleeve;
  diffuseColor.rgb = pigment * (1.+.34*seam*smoothstep(.21,.56,grain));
  // Tiny UV1 islands on the moving thumb sample black atlas padding.
  // Keep the stronger baked occlusion inside the palm, away from the gusset.
  float contact = smoothstep(610.,755.,cut.y) * smoothstep(645.,765.,cut.x) * (1.-smoothstep(850.,930.,cut.x));
`;
const relief = /* glsl */`
  mapN.xy *= normalScale * (.41*leather+.19*knit+.70*vSleeve+.39*seam);
  mapN.xy += normalScale * (yarn.rg-.5) * (.4*knit+.07*vSleeve+.063*leather);
  mapN.z = max(.78,mapN.z);
`;

// These channels and the UV layout are specific to the skinned FP rigs.
// Leave other packs and the legacy static poses on their existing path.
export function applyGloveSurface(mesh, m, anisotropy) {
  if (m.userData.gloveSurface) return true;
  if (!mesh.isSkinnedMesh || m.name !== 'arms' || !m.isMeshStandardMaterial ||
      !m.map || !m.normalMap || !m.roughnessMap || m.aoMap?.channel !== 1) return false;
  // In the authored skeleton both sleeve chains precede the first hand.
  const firstHand = mesh.skeleton.bones.findIndex(b => b.name === 'Hand_L');
  if (firstHand < 1) return false;
  const tile = threadTile(anisotropy);
  m.userData.gloveSurface = true;
  m.metalness = 0;
  m.metalnessMap = null; // the packed image stays bound for roughness and AO
  m.map.anisotropy = m.normalMap.anisotropy = anisotropy;
  m.aoMapIntensity = 0.44;
  const previous = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = function (sh, renderer) {
    previous.call(this, sh, renderer);
    sh.uniforms.garmentThread = { value: tile };
    sh.uniforms.firstHand = { value: firstHand };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSleeve; uniform float firstHand;')
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
        #ifdef USE_SKINNING
          vSleeve = clamp(dot(skinWeight,1.-step(vec4(firstHand),skinIndex)),0.,1.);
        #else
          vSleeve = 0.;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSleeve; uniform sampler2D garmentThread;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + panels)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = clamp(.727+.09*knit+.09*vSleeve+.29*(roughnessFactor-.56)-.044*seam,.65,.94);`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', relief))
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.specularColor *= .8*leather+.56*knit+.64*vSleeve+.14*seam;
        material.specularColorBlended = material.specularColor;`)
      .replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('aoMapIntensity',
        '(aoMapIntensity * mix(.04,1.,contact))'));
  };
  m.customProgramCacheKey = () => key() + '|fp-glove-2';
  m.needsUpdate = true;
  return true;
}
