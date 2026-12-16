import * as THREE from 'three';

// Each fruit has four vertices spanning its bounding box. The normal
// attribute stores the signed offset from the centre in metres, the UV
// selects a swatch. Keep the true bounds for both PVS and CPU culling.
const corners = [[-1,-1],[1,-1],[-1,1],[1,1]];
export function berry(pos, offsets, uv, indices, x, y, z, radius, tile) {
  const start=pos.length/3;
  for(const [s,t] of corners) {
    pos.push(x+s*radius,y+t*radius,z+s*radius);
    offsets.push(s*radius,t*radius,s*radius);
    uv.push((tile%4+.5)*.25,((tile>>2)+.5)*.25);
  }
  indices.push(start,start+1,start+2, start+1,start+3,start+2);
}

// Solve the near surface on the eye ray. The shader writes sphere depth
// so a stem or neighbouring grape can emerge part way through the outline.
export function fruitMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({map,roughness:.39});
  mat.name='berry';
  mat.customProgramCacheKey = () => 'orchard-fruit';
  mat.onBeforeCompile = shader => {
    const varying = 'varying vec4 vFruit; varying vec2 vDepthTerms;\n';
    shader.vertexShader = varying + shader.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * vec4(position-normal,1.);
      float radius = abs(normal.x);
      vFruit = vec4(mvPosition.xyz,radius);
      vDepthTerms = vec2(projectionMatrix[2].z,projectionMatrix[3].z);
      // Orient the footprint perpendicular to the ray even at wide FOV.
      vec3 towardEye = normalize(-mvPosition.xyz);
      vec3 right = normalize(vec3(towardEye.z,0.,-towardEye.x));
      vec3 up = cross(towardEye,right);
      float distance2 = dot(mvPosition.xyz,mvPosition.xyz);
      float pad = inversesqrt(max(.25,1.-radius*radius/distance2));
      mvPosition.xyz += pad*(right*normal.x+up*normal.y);
      gl_Position = projectionMatrix * mvPosition;
    `);
    shader.fragmentShader = varying + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 ray = normalize(-vViewPosition);
        vec3 toRay = dot(vFruit.xyz,ray)*ray-vFruit.xyz;
        float chord2 = vFruit.w*vFruit.w-dot(toRay,toRay);
        if(chord2<=0.) discard;
        vec3 surface = toRay-sqrt(chord2)*ray;
        float viewZ = vFruit.z+surface.z;
        gl_FragDepth = .5-.5*(vDepthTerms.x+vDepthTerms.y/viewZ);
        vec3 fruitNormal = normalize(surface);
        #ifdef USE_MAP
        vec3 worldN = transformDirectionByInverseViewMatrix(fruitNormal,viewMatrix);
        // Blend two meridians. A single swatch projection degenerates
        // to horizontal stripes when looking along its tangent.
        vec4 front = texture2D(map,vMapUv+.107*worldN.xy);
        vec4 side = texture2D(map,vMapUv+.107*worldN.zy);
        float weight = worldN.x*worldN.x / max(dot(worldN.xz,worldN.xz),.001);
        diffuseColor *= mix(front,side,weight);
        diffuseColor.rgb *= .91+.17*worldN.y;
        #endif
      `)
      .replace('#include <normal_fragment_maps>', 'normal = fruitNormal; nonPerturbedNormal = fruitNormal;');
  };
  return mat;
}
