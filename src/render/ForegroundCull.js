// Rigid foreground parts can be completely outside the frame during equip.
// Test against each camera separately. A part behind the eye can still cast
// a visible shadow, and the same rig is drawn at more than one projection.
function intersectsPart(frustum) {
  const box = this.geometry.boundingBox;
  if (!box || !frustum.planes || frustum.isFrustumArray) return true;
  const { min, max } = box, m = this.matrixWorld.elements;
  for (const { normal, constant } of frustum.planes) {
    // Project the plane normal onto the local axes. The farthest corner
    // along that direction bounds the whole part, even under a mirrored
    // or nonuniform parent transform. Three's planes use world units.
    const { x, y, z } = normal;
    const a = m[0] * x + m[1] * y + m[2] * z;
    const b = m[4] * x + m[5] * y + m[6] * z;
    const c = m[8] * x + m[9] * y + m[10] * z;
    const far = a * (a < 0 ? min.x : max.x) + b * (b < 0 ? min.y : max.y) +
      c * (c < 0 ? min.z : max.z) + m[12] * x + m[13] * y + m[14] * z + constant;
    if (far < -0.001) return false;
  }
  return true;
}

// Apply to the assembled clone only. The authored full and reduced index
// buffers share local vertex bounds. Moving vertices need their own bounds.
export function cullRigidParts(root) {
  root.traverse(o => {
    if (!o.isMesh || o.frustumCulled || o.isSkinnedMesh || o.isInstancedMesh || o.isBatchedMesh ||
        o.morphTargetInfluences?.length || o.geometry.morphAttributes.position?.length ||
        !o.material?.isMeshStandardMaterial || o.material.transparent || o.material.displacementMap ||
        o.customDepthMaterial || !o.geometry.boundingBox || o.geometry.boundingBox.isEmpty()) return;
    o.intersectsFrustum = intersectsPart;
    o.frustumCulled = true;
  });
}
