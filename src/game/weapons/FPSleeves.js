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

function fitSleeve(mesh, ik, camera, inspect) {
  const patch = sleeves.get(ik) || sleevePatch(mesh, ik);
  const shoulder = ik.up.parent;
  ik.up.updateWorldMatrix(true, false);
  armView.multiplyMatrices(camera.matrixWorldInverse, ik.up.matrixWorld);
  shoulderView.multiplyMatrices(camera.matrixWorldInverse, shoulder.matrixWorld);

  // The bottom edge is y = z tan(fov / 2) in camera space. Keep a small
  // margin for subpixel coverage, even partway through zoom or a slot switch.
  const slope = 1 / camera.projectionMatrix.elements[5];
  let drop = 0, seam = 0;
  for (const p of patch) {
    point.copy(p.arm).applyMatrix4(armView);
    if (p.weight) point.lerp(other.copy(p.shoulder).applyMatrix4(shoulderView), p.weight);
    const height = point.y - slope * point.z + 0.004;
    if (height <= 0) continue;
    // The open edge is cut on a bias. During an inspection take up slack
    // in the shoulder-weighted fabric before moving the arm itself.
    const tuck = inspect && p.weight ? inspect * Math.min(0.18, height / Math.max(0.1, p.weight)) : 0;
    seam = Math.max(seam, tuck);
    drop = Math.max(drop, height - tuck * p.weight);
  }
  if (!drop && !seam) return;

  // Translate the shoulder vertically in view space, countering the same
  // displacement at the elbow. Skin weights blend the cloth between them.
  // This preserves the wrist and finger pose and never changes vertex depth.
  inverse.multiplyMatrices(camera.matrixWorldInverse, shoulder.parent.matrixWorld).invert();
  shoulder.position.addScaledVector(point.setFromMatrixColumn(inverse, 1), -drop - seam);
  if (seam) ik.up.position.addScaledVector(point.setFromMatrixColumn(shoulderView.invert(), 1), seam);
  if (drop) ik.fo.position.addScaledVector(point.setFromMatrixColumn(armView.invert(), 1), drop);
}

const pivot = new THREE.Vector3(), shift = new THREE.Vector3(), angles = new THREE.Euler();
const undo = new THREE.Quaternion(), upperSwing = new THREE.Quaternion(), foreSwing = new THREE.Quaternion();
const basis = new THREE.Quaternion(), local = new THREE.Quaternion(), rotation = new THREE.Matrix4();
const socket = new THREE.Vector3(), shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3();
const upper = new THREE.Vector3(), fore = new THREE.Vector3(), anchor = new THREE.Vector3();
const axis = new THREE.Vector3(), pole = new THREE.Vector3(), reach = new THREE.Vector3(), direction = new THREE.Vector3();
const palm = new THREE.Vector3(), across = new THREE.Vector3(), normal = new THREE.Vector3();
const preferred = new THREE.Vector3(), delta = new THREE.Vector3();

// The hand is independently animated. Use the base of the three fingers
// to separate side bend from flexion. A single cone would still let the
// forearm fold sideways all the way across the back of a glove.
function constrainWrist(fp, side, view) {
  const fingers = fp.fingers[side];
  const middle = fingers.others[0].b, pinky = fingers.others[6].b, index = fingers.index[0].b;
  middle.updateWorldMatrix(true, false);
  pinky.updateWorldMatrix(true, false);
  index.updateWorldMatrix(true, false);
  palm.setFromMatrixPosition(middle.matrixWorld).applyMatrix4(view).sub(wrist).normalize().negate();
  across.setFromMatrixPosition(index.matrixWorld).sub(other.setFromMatrixPosition(pinky.matrixWorld)).transformDirection(view);
  normal.crossVectors(palm, across).normalize();
  across.crossVectors(normal, palm);
  const bend = THREE.MathUtils.clamp(direction.dot(normal), -0.65, 0.65);
  const lateral = THREE.MathUtils.clamp(direction.dot(across), -0.36, 0.36);
  direction.copy(palm).multiplyScalar(Math.sqrt(1 - bend * bend - lateral * lateral))
    .addScaledVector(normal, bend).addScaledVector(across, lateral);
}

// The gloves are independently animated. Solve from each fixed wrist back
// towards the shoulder, leaving the hand controls and finger poses intact.
function poseArm(fp, side, camera, weight) {
  const ik = fp.ik[side], top = ik.up.parent, view = camera.matrixWorldInverse;
  top.updateWorldMatrix(true, true);
  socket.setFromMatrixPosition(top.matrixWorld).applyMatrix4(view);
  shoulder.setFromMatrixPosition(ik.up.matrixWorld).applyMatrix4(view);
  elbow.setFromMatrixPosition(ik.fo.matrixWorld).applyMatrix4(view);
  wrist.setFromMatrixPosition(ik.end.matrixWorld).applyMatrix4(view);
  const a = shoulder.distanceTo(elbow), b = elbow.distanceTo(wrist);
  upper.subVectors(shoulder, elbow).normalize();
  fore.subVectors(elbow, wrist).normalize();

  if (weight > 0) {
    // Undo just the inspection pivot. Locomotion and camera sway still carry
    // the shoulders. A wide view needs more room below the support sleeve.
    const wide = side === 'L' ? Math.max(0, 1 / camera.projectionMatrix.elements[5] - 0.43) : 0;
    anchor.copy(shoulder).sub(pivot).applyQuaternion(undo).add(pivot).sub(shift);
    anchor.y -= (0.035 + 0.158 * wide) * weight;
    anchor.z += (0.008 + 0.07 * wide) * weight;

    // Transport the authored bend plane to the new reach. Limit the initial
    // two-bone solution to about 25–134 degrees, clear of full extension.
    axis.subVectors(shoulder, wrist).normalize();
    pole.copy(fore).addScaledVector(axis, -axis.dot(fore)).normalize();
    reach.subVectors(anchor, wrist);
    const sum = a * a + b * b;
    const distance = THREE.MathUtils.clamp(reach.length(), Math.sqrt(sum - 1.4 * a * b), Math.sqrt(sum + 1.82 * a * b));
    reach.normalize();
    pole.applyQuaternion(local.setFromUnitVectors(axis, reach));
    const cos = (distance * distance + b * b - a * a) / (2 * distance * b);
    direction.copy(reach).multiplyScalar(cos).addScaledVector(pole, Math.sqrt(Math.max(0, 1 - cos * cos)));
    direction.y -= (0.14 + 0.34 * wide) * weight;
    direction.normalize();
    direction.lerp(fore, 1 - weight);
  } else {
    anchor.copy(shoulder);
    direction.copy(fore);
  }

  // Start from the authored reach, bias the elbow down and back. This
  // also keeps the sleeve below the palm as the camera looks across it.
  preferred.set(side === 'L' ? -0.36 : 0.28, -0.6, 0.86).normalize();
  direction.lerp(preferred, 0.52 * (1 - weight)).normalize();
  constrainWrist(fp, side, view);
  foreSwing.setFromUnitVectors(fore, direction);
  delta.copy(wrist).addScaledVector(direction, b);
  // Move the shoulder with the elbow when the upper arm would fold.
  reach.subVectors(anchor, delta).normalize();
  const cosFlex = reach.dot(direction);
  const limited = THREE.MathUtils.clamp(cosFlex, -0.58, 0.94);
  if (limited !== cosFlex) {
    reach.addScaledVector(direction, -cosFlex).normalize()
      .multiplyScalar(Math.sqrt(1 - limited * limited)).addScaledVector(direction, limited);
  }
  upperSwing.setFromUnitVectors(upper, reach);

  // Reassemble the chain from the wrist using rotations only. Swing the
  // shoulder and sleeve together, then remove that inherited swing at the elbow.
  inverse.multiplyMatrices(view, top.parent.matrixWorld).invert();
  basis.setFromRotationMatrix(rotation.extractRotation(inverse));
  top.position.copy(socket).sub(elbow).applyQuaternion(upperSwing)
    .add(elbow.sub(wrist).applyQuaternion(foreSwing)).add(wrist).applyMatrix4(inverse);
  top.quaternion.premultiply(local.copy(basis).multiply(upperSwing).multiply(basis.invert()));
  armView.multiplyMatrices(view, ik.up.matrixWorld);
  basis.setFromRotationMatrix(rotation.extractRotation(armView));
  ik.fo.quaternion.premultiply(local.copy(basis).invert().multiply(upperSwing.invert()).multiply(foreSwing).multiply(basis));
}

export function fitSleeves(rig, camera, pose, weight) {
  const fp = rig.fp;
  // Support IK already resets the left arm each frame. The right arm rides
  // the presentation pose directly, so restore its authored transform here.
  fp.ik.R.reset();
  if (weight > 0) {
    const rad = THREE.MathUtils.DEG2RAD;
    undo.setFromEuler(angles.set(pose[3] * rad, pose[4] * rad, pose[5] * rad, 'YXZ')).invert();
    shift.fromArray(pose).multiplyScalar(0.01);
    if (rig.sidearm) pivot.fromArray(rig.pose.primary);
    else pivot.copy(rig.aim.point);
    rig.root.updateWorldMatrix(true, false);
    pivot.applyMatrix4(rig.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  }
  poseArm(fp, 'L', camera, weight);
  poseArm(fp, 'R', camera, weight);
  fitSleeve(fp.mesh, fp.ik.L, camera, weight);
  fitSleeve(fp.mesh, fp.ik.R, camera, weight);
}
