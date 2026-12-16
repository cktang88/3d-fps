import { Materials } from './Materials.js';

// Both finishes of exterior_aircon_unit have a four-blade fan behind a
// separate mesh grille. Work in the recentered prop space, before batching.
export function spinAircon(material) {
  if (!material.name.endsWith('_01') || material.userData.spinningFan) return;
  material.userData.spinningFan = true;
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey() + '|aircon';
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.fanTime = Materials.unify.uTime;
    shader.vertexShader = 'uniform float fanTime;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        vec2 radius = position.xy - vec2(-.10183,.372);
        vec2 travel = vec2(0.);
        // This shallow cylinder contains just the blades and their hub.
        if (position.z > .014 && position.z < .094 && dot(radius,radius) < .038) {
          float phase = 0.;
          #ifdef USE_BATCHING
            phase = dot(batchingMatrix[3].xz,vec2(.63,.87));
          #endif
          float angle = phase + fanTime*(18. + 1.7*sin(phase));
          vec2 axis = vec2(cos(angle),sin(angle));
          mat2 spin = mat2(axis,vec2(-axis.y,axis.x));
          travel = spin*radius - radius;
          objectNormal.xy = spin*objectNormal.xy;
        }`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.xy += travel;');
  };
}
