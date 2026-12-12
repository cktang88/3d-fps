import * as THREE from 'three';

const sleeves = new WeakMap();
const armView = new THREE.Matrix4(), shoulderView = new THREE.Matrix4(), inverse = new THREE.Matrix4();
const point = new THREE.Vector3(), other = new THREE.Vector3();

// The open end is part of the fabric weighted entirely to the upper arm and
// shoulder. Cache that small patch in bone space once, including the UV seams.
function sleevePatch(mesh, ik) {
  const { bones, boneInverses } = mesh.skeleton;
  const arm = bones.indexOf(ik.up), shoulder = bones.indexOf(ik.up.parent);
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const patch = [];
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== arm || skinWeight.getZ(i)) continue;
    const weight = skinWeight.getY(i);
    if (weight && skinIndex.getY(i) !== shoulder) continue;
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    patch.push({
      arm: point.clone().applyMatrix4(boneInverses[arm]),
      shoulder: point.clone().applyMatrix4(boneInverses[shoulder]),
      weight,
    });
  }
  sleeves.set(ik, patch);
  return patch;
}

function fitSleeve(mesh, ik, camera) {
  const patch = sleeves.get(ik) || sleevePatch(mesh, ik);
  const shoulder = ik.up.parent;
  ik.up.updateWorldMatrix(true, false);
  armView.multiplyMatrices(camera.matrixWorldInverse, ik.up.matrixWorld);
  shoulderView.multiplyMatrices(camera.matrixWorldInverse, shoulder.matrixWorld);

  // The bottom edge is y = z tan(fov / 2) in camera space. Keep a small
  // margin for subpixel coverage, even partway through zoom or a slot switch.
  const slope = 1 / camera.projectionMatrix.elements[5];
  let drop = 0;
  for (const p of patch) {
    point.copy(p.arm).applyMatrix4(armView);
    if (p.weight) point.lerp(other.copy(p.shoulder).applyMatrix4(shoulderView), p.weight);
    drop = Math.max(drop, point.y - slope * point.z + 0.004);
  }
  if (!drop) return;

  // Translate the shoulder vertically in view space, countering the same
  // displacement at the elbow. Skin weights blend the cloth between them.
  // This preserves the wrist and finger pose and never changes vertex depth.
  inverse.multiplyMatrices(camera.matrixWorldInverse, shoulder.parent.matrixWorld).invert();
  shoulder.position.addScaledVector(point.setFromMatrixColumn(inverse, 1), -drop);
  ik.fo.position.addScaledVector(point.setFromMatrixColumn(armView.invert(), 1), drop);
}

export function fitSleeves(fp, camera) {
  // Support IK already resets the left arm each frame. The right arm rides
  // the presentation pose directly, so restore its authored transform here.
  fp.ik.R.reset();
  fitSleeve(fp.mesh, fp.ik.L, camera);
  fitSleeve(fp.mesh, fp.ik.R, camera);
}
