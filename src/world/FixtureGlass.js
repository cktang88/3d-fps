import { BoxGeometry, MeshStandardMaterial } from 'three';

// The original UV set would repeat the same metre of surface along a
// luminaire. Reuse those two values for position across the diffuser, then
// merge the fixture into its normal material batch. The unit box preserves
// the corner order of Level.box and Level.beam even after their rotations.
const corners = new BoxGeometry().attributes.position;

export function fixtureUV(g) {
  const uv = g.attributes.uv;
  const p = g.parameters;
  if (g.type === 'BoxGeometry' && uv.count === corners.count) {
    const extent = [p.width, p.height, p.depth];
    const [a,b] = [0,1,2].sort((i,j) => extent[j]-extent[i]);
    for (let i=0; i<uv.count; i++)
      uv.setXY(i, 2*corners.getComponent(i,a), 2*corners.getComponent(i,b));
  } else if (g.type === 'CylinderGeometry') {
    // Row zero is the head, then the side rows, then the two sets of
    // end-cap triangles. The caps sit behind the brass or steel rim.
    const rows = p.heightSegments + 1, cols = p.radialSegments + 1;
    for (let i=0; i<uv.count; i++) {
      const v = i<rows*cols ? 1-2*Math.floor(i/cols)/p.heightSegments : 1;
      uv.setXY(i, 3, v);
    }
  } else {
    // A future custom lens gets an even, softly lit face.
    for (let i=0; i<uv.count; i++) uv.setXY(i, 5, 0);
  }
}

// A glass envelope carries less radiance near the housing. Only the
// projected bulb or tube centre has enough energy for intense bloom.
// The same distribution lights reflections and the main view, independent
// of the camera meter. Actual illumination is still from the placed lights.
const envelope = /* glsl */`
  vec2 cell = abs(vFixture);
  float transmission = 0.94;
  if (cell.x < 2.0) {
    float end = 1.0 - smoothstep(0.79, 1.0, cell.x);
    float face = 1.0 - smoothstep(0.55, 1.0, cell.y);
    float tube = 1.0 - smoothstep(0.05, 0.43, cell.y);
    transmission = 0.25 + end * (0.20 + 0.54 * face + 1.83 * tube);
  } else if (cell.x < 4.0) {
    float front = max(0.0, dot(normal, normalize(vViewPosition)));
    float lens = 1.0 - smoothstep(0.46, 1.0, cell.y);
    float bulb = smoothstep(0.86, 1.0, front) * (1.0 - smoothstep(0.04, 0.51, cell.y));
    transmission = 0.18 + lens * (0.24 + 0.60 * front) + 2.36 * bulb;
  }
  totalEmissiveRadiance *= transmission;
`;

export function fixtureGlass(cool=false) {
  const m = new MeshStandardMaterial({
    name: cool ? 'lightCool' : 'light', color: 0x000000,
    emissive: cool ? 0xdff0ff : 0xffc58a, emissiveIntensity: cool ? .84 : 1.04,
    roughness: .4,
  });
  m.userData.noUnify = m.userData.fixtureGlass = true;
  m.onBeforeCompile = shader => {
    const declaration = 'varying vec2 vFixture;\n';
    shader.vertexShader = declaration + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vFixture = uv;');
    shader.fragmentShader = declaration + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + envelope);
  };
  m.customProgramCacheKey = () => 'ironline-fixture-glass-1';
  return m;
}
