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

// A picked bunch on a dish and fruit on a living cane use the same
// radii, skin projection and visibility bounds. Pack both in one batch.
export function fruitGeometry(pos,offsets,uv,indices) {
  const bunch=new THREE.BufferGeometry();
  bunch.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  bunch.setAttribute('normal',new THREE.Float32BufferAttribute(offsets,3));
  bunch.setAttribute('uv',new THREE.Uint16BufferAttribute(uv.map(t=>Math.round(t*65535)),2,true));
  bunch.setIndex(indices);
  return bunch;
}

// Solve the near surface on the eye ray. The shader writes sphere depth
// so a stem or neighbouring grape can emerge part way through the outline.
export function fruitMaterial(map) {
  const mat = new THREE.MeshStandardMaterial({map,roughness:.275,envMapIntensity:1.75});
  mat.name='berry';
  // The camera-facing footprint differs from the packed source quad.
  mat.userData.vertexMotion = true;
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
        // A 2×2 derivative group may straddle the silhouette. Give its
        // outside samples finite normals for the swatch lookup and the
        // roughness derivatives, or the neighbouring skin can turn black.
        vec3 surface = toRay-sqrt(max(chord2,0.))*ray;
        vec3 fruitNormal = normalize(surface);
        #ifdef USE_MAP
        vec3 worldN = transformDirectionByInverseViewMatrix(fruitNormal,viewMatrix);
        // Blend two meridians. A single swatch projection degenerates
        // to horizontal stripes when looking along its tangent.
        vec4 front = texture2D(map,vMapUv+.107*worldN.xy);
        vec4 side = texture2D(map,vMapUv+.107*worldN.zy);
        float weight = worldN.x*worldN.x / max(dot(worldN.xz,worldN.xz),.001);
        vec4 skin = mix(front,side,weight);
        diffuseColor.rgb *= skin.rgb * (.91+.17*worldN.y);
        float bloom = skin.a;
        // Blue-grey bloom is strongest on the unhandled black grapes.
        // Different coverage from berry to berry breaks the uniform plum
        // colour even across a bunch turned away from the sun.
        float white = step(.75,vMapUv.y);
        float waxCover = .67 + .32*fract(3.47*vMapUv.x+2.65*vMapUv.y);
        float waxDepth = waxCover * mix(bloom,bloom*bloom,.39);
        // The wax partly hides the red in the dark cultivars. Give its
        // blue side a broad diffuse response even out of direct sun.
        vec3 coat = mix(vec3(.189,.279,.403),diffuseColor.rgb+vec3(.091,.088,.047),white);
        diffuseColor.rgb = mix(diffuseColor.rgb,coat,waxDepth);
        #endif
      `)
      .replace('#include <normal_fragment_maps>', `
        normal = fruitNormal;
        nonPerturbedNormal = fruitNormal;
        // Bloom is rougher than the polished flesh beneath. Let the
        // swatch and highlights follow the same world-space meridian.
        #ifdef USE_MAP
        roughnessFactor = .21+.36*bloom;
        #endif
      `)
      .replace('#include <opaque_fragment>', `
        // Derivatives are complete. Clip to the true sphere before
        // writing depth so the transparent gaps and stalks still show.
        if(chord2<=0.) discard;
        float viewZ = vFruit.z+surface.z;
        gl_FragDepth = .5-.5*(vDepthTerms.x+vDepthTerms.y/viewZ);
        // Small berries catch a broad upper-sky reflection. Bend it
        // around the true surface so it moves as the observer walks by.
        vec3 reflection = transformDirectionByInverseViewMatrix(reflect(ray,fruitNormal),viewMatrix);
        float sheen = smoothstep(.28,.92,reflection.y);
        float facing = clamp(-dot(fruitNormal,ray),0.,1.);
        float fill = clamp(3.*reflectedLight.indirectDiffuse.b/max(.001,diffuseColor.b),0.,1.);
        float wax = (.064 + .063*(1.-facing)*(1.-facing))*fill;
        // A thin skin returns diffuse skylight from the flesh. Drive the
        // response with the same occluded irradiance as the neighbouring
        // leaves. Rubbing away the bloom leaves a darker polished patch.
        #ifdef USE_MAP
        outgoingLight += reflectedLight.indirectDiffuse * mix(vec3(.21,.32,.42),vec3(.24,.25,.14),white)
          * (.67 + .72*waxDepth);
        #endif
        outgoingLight += vec3(.56,.77,1.) * sheen * wax * (1. - .77*roughnessFactor);
        #include <opaque_fragment>
      `);
  };
  return mat;
}
