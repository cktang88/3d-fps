import * as THREE from 'three';
import { Materials } from '../Materials.js';

// Orchard and Saffron keep their foliage and textiles in the original
// material batches. The shared wind vector is updated in place by Ambience.
export function windMaterial(level, material, name, motion) {
  // Conservative displacement in metres at Ambience's peak 1.65 gust.
  // The largest palm bend is 0.21 m horizontally and 0.18 m vertically.
  material.userData.windMargin = {
    palmFronds: .30, vineCanopy: .21, marketFabric: .68, estateFlags: 1.5,
  }[name];
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + '|' + name;
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.breezeTime = Materials.unify.uTime;
    shader.uniforms.breezeWind = { value: level.game.ambience?.wind ?? new THREE.Vector3(2.2, 0, 0.9) };
    shader.vertexShader = 'uniform float breezeTime; uniform vec3 breezeWind;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 bend = vec3(0.);
        {
          vec2 wind = breezeWind.xz;
          float strength = clamp(length(wind) / 3., 0., 1.3);
          ${motion}
        }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += bend;');
  };
}
