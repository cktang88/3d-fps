// A shorter interval fits the facades and cliff strips of ordinary
// batches. Bound the number of tests on very large merged LOD streams.
export const MIN_CLUSTER_INDICES = 6000;
export const clusterStep = (count, wire) => (wire || count <= 300000 ? 48 : 96) * 3;

// Only the level's fixed builders call this. User shaders which change
// position opt out, as do writable panes, wind and ordinary blended
// geometry. The wire path accounts for the shader's pixel expansion.
export function markClusters(mesh) {
  const {geometry:g, material:m, userData:data} = mesh;
  if (!g.index || g.index.count < MIN_CLUSTER_INDICES || Array.isArray(m) || m.isShaderMaterial ||
      g.isInstancedBufferGeometry || m.userData.glass || m.userData.glassAttach ||
      m.wireframe || m.displacementMap || m.userData.vertexMotion || m.userData.windMargin ||
      g.morphAttributes.position ||
      mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.isBatchedMesh) return;
  if (m.userData.wireMinPx) {
    if (!data.drawRuns) data.clusterRun = [0,g.index.count];
    return;
  }
  if (m.transparent) return;
  data.rigidDetail = true;
  if (!data.drawRuns) data.clusterRun = [0,g.index.count];
}

// Exact extrema of the float32 inputs. Expand by the culling margin
// after reading, to avoid rounding inward at an edge of the frustum.
export function clusterBoxes(indices, positions, step) {
  const boxes = new Float32Array(Math.ceil(indices.length / step) * 6);
  for (let from = 0, i = 0; from < indices.length; from += step, i += 6) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity;
    let x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    const end = Math.min(from + step, indices.length);
    for (let j = from; j < end; j++) {
      const k = 3 * indices[j];
      const x = positions[k], y = positions[k+1], z = positions[k+2];
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z);
      x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    boxes[i] = x0; boxes[i+1] = y0; boxes[i+2] = z0;
    boxes[i+3] = x1; boxes[i+4] = y1; boxes[i+5] = z1;
  }
  return boxes;
}
