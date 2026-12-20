import * as THREE from 'three';

const boundaries = new WeakMap();
const armView = new THREE.Matrix4(), shoulderView = new THREE.Matrix4(), inverse = new THREE.Matrix4();
const point = new THREE.Vector3(), other = new THREE.Vector3();

// The sleeve is open at its shoulder. Weld the UV duplicates only in this
// small patch, then keep edges with one incident face. Moving all cloth
// weighted to the upper arm out of view would drag the elbow with it.
function openRims(geometry, arms, shoulders) {
  let rims = boundaries.get(geometry);
  if (rims) return rims;
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const vertices = new Uint32Array(position.count), weld = new Map(), edges = new Map();
  for (let i = 0; i < position.count; i++) {
    const arm = skinIndex.getX(i);
    if ((arm !== arms[0] && arm !== arms[1]) || skinWeight.getZ(i)) continue;
    if (skinWeight.getY(i) && skinIndex.getY(i) !== shoulders[arm === arms[0] ? 0 : 1]) continue;
    point.fromBufferAttribute(position, i).multiplyScalar(1e5).round();
    const key = arm + ',' + point.x + ',' + point.y + ',' + point.z;
    if (!weld.has(key)) weld.set(key, i + 1);
    vertices[i] = weld.get(key);
  }
  const index = geometry.index.array, stride = position.count + 1;
  const add = (a, b) => {
    if (!a || !b || skinIndex.getX(a - 1) !== skinIndex.getX(b - 1)) return;
    const key = Math.min(a, b) * stride + Math.max(a, b);
    edges.set(key, (edges.get(key) ?? 0) + 1);
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = vertices[index[i]], b = vertices[index[i + 1]], c = vertices[index[i + 2]];
    if (a || b || c) { add(a, b); add(b, c); add(c, a); }
  }
  rims = new Map(arms.map(arm => [arm, new Set()]));
  for (const [key, count] of edges) if (count === 1) {
    const i = Math.floor(key / stride) - 1;
    const rim = rims.get(skinIndex.getX(i));
    rim.add(i);
    rim.add(key % stride - 1);
  }
  boundaries.set(geometry, rims);
  return rims;
}

// Cloned rigs share geometry but have their own bind transforms.
function sleevePatch(mesh, arm, shoulder, rim) {
  const { boneInverses } = mesh.skeleton;
  const { position, skinWeight } = mesh.geometry.attributes;
  const patch = [];
  for (const i of rim) {
    point.fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix);
    patch.push({
      arm: point.clone().applyMatrix4(boneInverses[arm]),
      shoulder: point.clone().applyMatrix4(boneInverses[shoulder]),
      weight: skinWeight.getY(i),
    });
  }
  return patch;
}

// Scan both sleeve ends once per shared geometry at loadout time. Keep that
// work off the first live frame, first slot change and paused resizes.
export function prepareSleeves(fp) {
  const { bones } = fp.mesh.skeleton;
  const sides = [fp.ik.L, fp.ik.R];
  // Older rigs without the forearm twist weights keep the ordinary sleeve solve.
  const cuff = bones.findIndex(b => /^BoneTwist_03\.?L$/.test(b.name));
  const { boneInverses } = fp.mesh.skeleton;
  fp.ik.L.cuff = bones[cuff];
  fp.ik.L.cuffBind = boneInverses[cuff];
  const arms = sides.map(ik => bones.indexOf(ik.up));
  fp.ik.L.upperBind = boneInverses[arms[0]];
  const shoulders = sides.map(ik => bones.indexOf(ik.up.parent));
  const rims = openRims(fp.mesh.geometry, arms, shoulders);
  for (let i = 0; i < sides.length; i++) {
    sides[i].sleeve = sleevePatch(fp.mesh, arms[i], shoulders[i], rims.get(arms[i]));
  }
}

const slide = new THREE.Vector3();
function fitSleeve(ik, camera, side) {
  const shoulder = ik.up.parent;
  // poseArm has just turned the shoulder. Its parent is still current.
  shoulder.updateWorldMatrix(false, false);
  ik.up.updateWorldMatrix(false, false);
  armView.multiplyMatrices(camera.matrixWorldInverse, ik.up.matrixWorld);
  shoulderView.multiplyMatrices(camera.matrixWorldInverse, shoulder.matrixWorld);
  const sy = 1 / camera.projectionMatrix.elements[5], sx = 1 / camera.projectionMatrix.elements[0];
  const left = side === 'L' ? 1 : -1;
  // Project the boundary toward the camera and the lower corner. The
  // shortest correction that hides the whole ring past either plane
  // keeps the shoulder from dropping a full screen on high reaches.
  const dx = 0.62, dy = 0.35;
  let drop = 0, edge = 0, seam = 0;
  for (const p of ik.sleeve) {
    point.copy(p.arm).applyMatrix4(armView);
    if (p.weight) point.lerp(other.copy(p.shoulder).applyMatrix4(shoulderView), p.weight);
    const y = point.y - sy * point.z + 0.004;
    const x = left * point.x - sx * point.z + 0.004;
    const tuck = p.weight && y > 0 ? Math.min(0.18, y / Math.max(0.1, p.weight)) : 0;
    seam = Math.max(seam, tuck);
    drop = Math.max(drop, (y - p.weight * tuck) / (dy + sy));
    edge = Math.max(edge, x / (dx + sx));
  }
  const amount = Math.min(drop, edge);
  if (!amount && !seam) return;
  slide.set(-left * dx, -dy, 1).multiplyScalar(amount);
  inverse.multiplyMatrices(camera.matrixWorldInverse, shoulder.parent.matrixWorld).invert();
  shoulder.position.add(point.copy(slide).applyMatrix3(linear.setFromMatrix4(inverse)));
  ik.fo.position.sub(point.copy(slide).applyMatrix3(linear.setFromMatrix4(armView.invert())));
  if (seam) {
    shoulder.position.addScaledVector(point.setFromMatrixColumn(inverse, 1), -seam);
    ik.up.position.addScaledVector(point.setFromMatrixColumn(shoulderView.invert(), 1), seam);
  }
}
const linear = new THREE.Matrix3();
const pivot = new THREE.Vector3(), shift = new THREE.Vector3(), angles = new THREE.Euler();
const undo = new THREE.Quaternion(), upperSwing = new THREE.Quaternion(), foreSwing = new THREE.Quaternion();
const basis = new THREE.Quaternion(), local = new THREE.Quaternion(), rotation = new THREE.Matrix4();
const socket = new THREE.Vector3(), shoulder = new THREE.Vector3(), elbow = new THREE.Vector3(), wrist = new THREE.Vector3();
const upper = new THREE.Vector3(), fore = new THREE.Vector3(), anchor = new THREE.Vector3();
const axis = new THREE.Vector3(), pole = new THREE.Vector3(), reach = new THREE.Vector3(), direction = new THREE.Vector3();
const palm = new THREE.Vector3(), across = new THREE.Vector3(), normal = new THREE.Vector3();
const preferred = new THREE.Vector3(), delta = new THREE.Vector3();

// The ancestor's world matrix is already current. Recompute only the
// path to the sampled joint, leaving unrelated finger branches alone.
function updateFrom(ancestor, joint) {
  if (joint.parent && joint.parent !== ancestor) updateFrom(ancestor, joint.parent);
  joint.updateWorldMatrix(false, false);
}

// The hand is independently animated. Use the base of the three fingers
// to separate side bend from flexion. A single cone would still let the
// forearm fold sideways all the way across the back of a glove.
function constrainWrist(fp, side, view, sy) {
  const fingers = fp.fingers[side];
  const middle = fingers.others[0].b, pinky = fingers.others[6].b, index = fingers.index[0].b;
  const ik = fp.ik[side];
  updateFrom(ik.up.parent.parent, ik.hand);
  updateFrom(ik.hand, middle);
  updateFrom(ik.hand, pinky);
  updateFrom(ik.hand, index);
  palm.setFromMatrixPosition(middle.matrixWorld).applyMatrix4(view).sub(wrist).normalize().negate();
  across.setFromMatrixPosition(index.matrixWorld).sub(other.setFromMatrixPosition(pinky.matrixWorld)).transformDirection(view);
  normal.crossVectors(palm, across).normalize();
  across.crossVectors(normal, palm);
  // Keep the forearm close to the palm axis at rest. The old 48° outer
  // limit looked like a 60° kink from the camera. Ease the support hand
  // toward that outer range only on a high reach above the lower frustum.
  const relax = side === 'L' ? THREE.MathUtils.smoothstep((wrist.y - sy * wrist.z) / Math.sqrt(1 + sy * sy), 0.18, 0.37) : 0.25;
  const flexLimit = THREE.MathUtils.lerp(0.24, 0.65, relax);
  const sideLimit = THREE.MathUtils.lerp(0.14, 0.36, relax);
  const bend = THREE.MathUtils.clamp(direction.dot(normal), -flexLimit, flexLimit);
  const lateral = THREE.MathUtils.clamp(direction.dot(across), -sideLimit, sideLimit);
  aimForearm(bend, lateral);
}

function aimForearm(bend, lateral) {
  direction.copy(palm).multiplyScalar(Math.sqrt(1 - bend * bend - lateral * lateral))
    .addScaledVector(normal, bend).addScaledVector(across, lateral);
}

// During the raised RPK return, an ultrawide camera can show the shoulder
// opening. Move the elbow toward the nearer edge before tucking the rim.
// The wrist stays fixed. Use the same bend axes as the main wrist solve.
function guideElbow(sx, sy, length, wideReach, wide) {
  delta.copy(wrist).addScaledVector(direction, length);
  axis.set(-1, 0, sx).normalize();
  const edge = -delta.dot(axis);
  const floor = (delta.y - sy * delta.z) / Math.sqrt(1 + sy * sy);
  const down = THREE.MathUtils.smoothstep(edge - floor, -0.05, 0.08) * 0.91 * wide;
  axis.lerp(preferred.set(0, -1, sy).normalize(), down * 0.27).normalize();
  // Keep about 6 cm between the elbow and the frame edge. On very
  // wide screens the shoulder has more room below the hand.
  const exposure = edge + down * 0.5 * (floor - edge);
  const amount = THREE.MathUtils.clamp((exposure - 0.059) / length, 0, 0.7)
    * THREE.MathUtils.smoothstep(wideReach, 0.08, 0.76);
  const bend = THREE.MathUtils.clamp(direction.dot(normal) + normal.dot(axis) * amount, -0.64, 0.64);
  const lateral = THREE.MathUtils.clamp(direction.dot(across) + across.dot(axis) * amount, -0.36, 0.36);
  aimForearm(bend, lateral);
  return down;
}

// The cloth crosses from the upper arm to the first forearm twist bone.
// Sample their rotations relative to the bind pose after the proposed swing.
function clothRotation(out, view, bone, bind, swing) {
  armView.multiplyMatrices(view, bone.matrixWorld).multiply(bind);
  return out.setFromRotationMatrix(rotation.extractRotation(armView)).premultiply(swing);
}

// The gloves are independently animated. Solve from each fixed wrist back
// towards the shoulder, leaving the hand controls and finger poses intact.
function poseArm(fp, side, camera, weight, wideReach = 0, unwind = false, fade = 0) {
  const ik = fp.ik[side], top = ik.up.parent, view = camera.matrixWorldInverse;
  top.updateWorldMatrix(top.parent !== fp.ik.L.up.parent.parent, true);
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
  const sy = 1 / camera.projectionMatrix.elements[5];
  constrainWrist(fp, side, view, sy);
  const sx = wideReach ? 1 / camera.projectionMatrix.elements[0] : 0;
  const wide = THREE.MathUtils.smoothstep(sx, 1.7, 2.48);
  const down = wideReach ? guideElbow(sx, sy, b, wideReach, wide) : 0;
  foreSwing.setFromUnitVectors(fore, direction);
  delta.copy(wrist).addScaledVector(direction, b);
  // Move the shoulder with the elbow when the upper arm would fold.
  reach.subVectors(anchor, delta).normalize();
  // Gently carry the shortened upper arm towards the camera when the
  // elbow would otherwise rise beyond the open shoulder's reach.
  const height = (delta.y - sy * delta.z) / Math.sqrt(1 + sy * sy);
  const support = side === 'L';
  const lift = THREE.MathUtils.smoothstep(height, -0.08, support ? 0.09 : 0.18);
  if (support) {
    preferred.set(-0.76, -1, 1);
    // On an ultrawide, carry the shoulder back towards the eye so the
    // final rim correction doesn't have to lengthen the upper arm.
    if (wideReach) {
      preferred.lerp(axis.set(-0.40, -down, 1), wideReach);
      // An interrupted approach can leave the hand high as contact fades.
      // Keep the shoulder towards the side until the elbow drops. The
      // opposite return arc already brings the shoulder down with it.
      if (!unwind) preferred.lerp(axis.set(-0.40, 0, 1), wide * lift * 4 * wideReach * (1 - wideReach));
    }
  } else preferred.set(0.55, -0.32, 1);
  reach.lerp(preferred.normalize(), lift * (support ? 0.94 : 0.84)).normalize();
  if (wideReach) reach.lerp(direction, wideReach * (0.42 - 0.34 * wide)).normalize();
  const cosFlex = reach.dot(direction);
  const limited = THREE.MathUtils.clamp(cosFlex, -0.58, 0.94);
  if (limited !== cosFlex) {
    reach.addScaledVector(direction, -cosFlex).normalize()
      .multiplyScalar(Math.sqrt(1 - limited * limited)).addScaledVector(direction, limited);
  }
  upperSwing.setFromUnitVectors(upper, reach);
  if (wideReach) {
    // Let the upper sleeve follow the raised glove around its own axis.
    // Match the residual twist at the elbow during the high part of the
    // reach. A reversal can turn the cuff back in the opposite direction.
    // An interrupted return (fade) unwinds less of it: the shoulder follows the larger gun's reach (gunScale).
    const roll = (fp.variant ? 65 : 125 - 40 * THREE.MathUtils.smoothstep(fade, 0, 1)) * THREE.MathUtils.DEG2RAD;
    upperSwing.premultiply(local.setFromAxisAngle(reach, -wideReach * roll));
    const gain = 0.83 * THREE.MathUtils.smoothstep(wideReach, 0.37, 1);
    if (gain && ik.upperBind && ik.cuffBind) {
      clothRotation(basis, view, ik.up, ik.upperBind, upperSwing);
      clothRotation(local, view, ik.cuff, ik.cuffBind, foreSwing);
      local.multiply(basis.invert());
      const twist = local.x * reach.x + local.y * reach.y + local.z * reach.z;
      const angle = 2 * Math.atan2(twist * Math.sign(local.w), Math.abs(local.w));
      upperSwing.premultiply(local.setFromAxisAngle(reach, THREE.MathUtils.clamp(angle, -1, 1) * gain));
    }
  }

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

export function fitSleeves(rig, camera, pose, weight, contact = 0) {
  const fp = rig.fp;
  // Support IK already resets the left arm each frame. The right arm rides
  // the presentation pose directly, so restore its authored transform here.
  fp.ik.R.reset();
  // Refresh the shared arm root and all its ancestors (including rig.root)
  // once before reading the pivot and both independent arm branches.
  fp.ik.L.up.parent.parent.updateWorldMatrix(true, false);
  if (weight > 0) {
    const rad = THREE.MathUtils.DEG2RAD;
    undo.setFromEuler(angles.set(pose[3] * rad, pose[4] * rad, pose[5] * rad, 'YXZ')).invert();
    shift.fromArray(pose).multiplyScalar(0.01);
    if (rig.sidearm) pivot.fromArray(rig.pose.primary);
    else pivot.copy(rig.aim.point);
    pivot.applyMatrix4(rig.root.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  }
  const wideReach = contact > 0 && rig.stats.id === 'rpk'
    ? THREE.MathUtils.smoothstep(1 / camera.projectionMatrix.elements[0], 1.25, 1.42) *
      THREE.MathUtils.smoothstep(contact, 0, 0.80) : 0;
  poseArm(fp, 'L', camera, weight, wideReach, rig.contactPose?.arm?.unwind, rig.contactPose?.arm?.fade);
  poseArm(fp, 'R', camera, weight);
  fitSleeve(fp.ik.L, camera, 'L');
  fitSleeve(fp.ik.R, camera, 'R');
}

// A frozen landscape pose can expose an open sleeve on rotation. Retuck only
// the fabric for the redraw, then restore the exact pose, even on draw errors.
export function withPausedSleeves(rig, camera, draw) {
  const fp = rig?.fp;
  if (!fp || !rig.root.visible) return draw();
  const { L, R } = fp.ik;
  const bones = [L.up.parent, L.up, L.fo, R.up.parent, R.up, R.fo];
  const saved = bones.map(b => b.position.clone());
  try {
    L.up.parent.parent.updateWorldMatrix(true, false);
    fitSleeve(L, camera, 'L');
    fitSleeve(R, camera, 'R');
    return draw();
  } finally {
    bones.forEach((b, i) => b.position.copy(saved[i]));
    L.up.parent.updateWorldMatrix(false, true);
    R.up.parent.updateWorldMatrix(false, true);
    fp.mesh.skeleton.update();
  }
}
