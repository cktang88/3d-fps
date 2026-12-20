import { compactVertices } from '../render/CompactVertices.js';

// Several Tideway finishes arrive as an unindexed triangle stream.
export function indexRigid(g) {
  if (!g.index && g.attributes.position.count >= 12000) compactVertices(g);
}

// Opt in at construction, before uploading a static, opaque finish. The
// draw wrapper retains the original order and the complete vertex streams.
export function prepareRigid(mesh) {
  const g = mesh.geometry;
  indexRigid(g);
  if (!g.index || g.index.count < 12000) return;
  mesh.userData.rigidDetail = true;
  mesh.userData.clusterRun = [0,g.index.count];
}
