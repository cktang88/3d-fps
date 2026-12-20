/**
 * Thin-wire anti-aliasing (the "phone-wire AA" of Emil Persson, Humus).
 * A wire thinner than a pixel breaks into dashes, since only some of its
 * pixels catch a sample. The vertex shader widens the wire to a minimum
 * width in pixels and the fragment fades its coverage by the same ratio, so
 * a distant wire draws as a continuous faint line.
 *
 * Meant for meshes that hold only wires: smooth tubes whose normals point
 * away from the centre line. Pass null to use the physical radius carried
 * by each vertex of a mixed batch, in metres.
 */
export const wireUniforms = {
  // Height of the world render target in pixels (Renderer.resize).
  uWireH: { value: 720 },
};

export function wireAA(material, radius = 0.005, minPx = 0.8) {
  if (material.userData.wireAA) return material;
  material.userData.wireAA = true;
  material.userData.wireMinPx = minPx;
  material.transparent = true;
  material.depthWrite = true;
  const mixed = radius === null, uWireMin = { value: minPx };
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, wireUniforms, { uWireMin });
    if (!mixed) sh.uniforms.uWireR = { value: radius };
    const source = mixed ? 'attribute float wireRadius;' : 'uniform float uWireR;';
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uWireH; ${source} uniform float uWireMin; varying float vWireCover;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          ${mixed ? 'float uWireR = wireRadius;' : ''}
          // Metres per pixel at this vertex's depth (the projection carries
          // the zoom); never thinner than uWireMin pixels.
          float wireDepth = max(-(modelViewMatrix * vec4(transformed, 1.0)).z, 1e-3);
          float wirePx = 2.0 * wireDepth / (projectionMatrix[1][1] * uWireH);
          float wireR = max(uWireR, 0.5 * uWireMin * wirePx);
          transformed += normalize(objectNormal) * (wireR - uWireR);
          vWireCover = uWireR / wireR;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vWireCover;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.a *= vWireCover;');
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + (mixed ? '|wireAA-mixed' : '|wireAA');
  material.needsUpdate = true;
  return material;
}
