import { Box3, Vector3, AttachedBindMode } from 'three';

// A vertex is a weighted average of positions transformed by its bones.
// With nonnegative normalized weights it stays inside the union's enclosing
// box. Build in bone space once, then transform only the small boxes per pose.
function influenceBoxes(mesh) {
  if (mesh.bindMode !== AttachedBindMode) return;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  if (!skinIndex || !skinWeight || skinIndex.itemSize !== 4 || skinWeight.itemSize !== 4) return;
  const { bones, boneInverses } = mesh.skeleton, boxes = [];
  const point = new Vector3(), local = new Vector3();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      const w = skinWeight.getComponent(i, j);
      if (w === 0) continue;
      const index = skinIndex.getComponent(i, j);
      if (!(w > 0) || !bones[index] || !boneInverses[index]) return;
      sum += w;
      const box = boxes[index] ??= new Box3();
      box.expandByPoint(local.copy(point).applyMatrix4(boneInverses[index]));
    }
    if (Math.abs(1 - sum) > 1e-6) return;
  }
  return boxes.map((box, i) => ({ box, bone: bones[i] })).filter(Boolean);
}

// The body color material discards everything above clipY. Intersect its
// conservative pose bounds with that half-space before the frustum test.
// The full, separate shadow proxy must keep rendering in every pose.
export function cullBodyPart(mesh, clipY) {
  const geo = mesh.geometry, mat = mesh.material;
  if (mesh.castShadow || mesh.layers.mask !== 1 || mesh.isInstancedMesh || mesh.isBatchedMesh ||
      mesh.morphTargetInfluences?.length || mesh.customDepthMaterial || !geo.attributes.position?.count ||
      Array.isArray(mat) || !mat.isMeshStandardMaterial || mat.displacementMap) return;
  const parts = mesh.isSkinnedMesh ? influenceBoxes(mesh) : null;
  if (mesh.isSkinnedMesh && !parts?.length) return;
  const position = geo.attributes.position;
  const local = parts ? null : new Box3().setFromBufferAttribute(position);
  const bounds = new Box3(), tmp = new Box3();
  mesh.frustumCulled = true;
  mesh.intersectsFrustum = function (frustum) {
    // A detached preview used during match preparation draws the full rig.
    if (this.castShadow || clipY.value === 1e9 || this.material !== mat ||
        this.geometry.attributes.position !== position) return true;
    if (parts) {
      bounds.makeEmpty();
      for (const part of parts) bounds.union(tmp.copy(part.box).applyMatrix4(part.bone.matrixWorld));
    } else {
      bounds.copy(local).applyMatrix4(this.matrixWorld);
    }
    // Allow for skinning and plane precision near the clip edges.
    bounds.expandByScalar(0.005);
    bounds.max.y = Math.min(bounds.max.y, clipY.value + 0.005);
    return !bounds.isEmpty() && frustum.intersectsBox(bounds);
  };
}
