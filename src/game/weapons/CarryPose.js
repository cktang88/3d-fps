import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

// Support-hand animation keys fitted offline to the skinned glove and carried mesh.
// Wrist is relative to the animated prop pivot (mm, XYZ degrees). Each finger
// flexes at three joints. Thumb opposition needs three independent orientations
// in palm space (ZYX Euler angles) rather than curling around a single axis.
const KEYS = {
  m4Vertical: {
    wrist: [-57.5, -124.2, 79.3, 22.5, -8.2, 11.6], curl: [38.2, 24.6, 32.5, 42.6, 33.7, 38.6, 50.6, 30.2, 37.2, 41.4, 37, 39.6],
    thumb: [-150, 65, -44.3, 123.5, 61.5, 178.2, 128.8, 76.6, 137.7],
  },
  m4: {
    wrist: [-53.4, -124.8, 88.3, 23.5, -6, 4.7], curl: [31.1, 19.1, 36.1, 38.6, 29.1, 38.5, 45.7, 27.9, 35.7, 33.8, 35.5, 43.9],
    thumb: [-149, 16.8, -47.5, 120.6, 76.7, 183.7, 137.1, 60.2, 132.8],
  },
  ak: {
    wrist: [-51.5, -139.9, 60.1, 31.8, -4.6, 4.5], curl: [34.2, 23.1, 33.1, 38.5, 30.5, 38.8, 42.7, 24.3, 36, 30.3, 24.4, 52.6],
    thumb: [-131.2, 20.4, -59, 116.3, 65.7, 181.4, 133.8, 71.6, 133],
  },
  rpk: {
    wrist: [-81.5, -74.1, 61.2, 30, -19.1, -6.2], curl: [39.2, 23.1, 30.3, 48, 26.5, 33, 35.4, 76, 66.4, 54.4, 26.6, 31.1],
    thumb: [-142, 41.2, -59, 170.8, 41.1, 224.3, 89.7, 44.5, 145.6],
  },
  scar: {
    wrist: [-52.8, -130.4, 87.5, 18.9, 0.5, -4.2], curl: [41.9, 24.1, 31.1, 45.1, 69.8, 57.7, 48.9, 29.2, 38.3, 47.8, 69.2, 50.9],
    thumb: [-123.6, 4.9, -61.1, 106.8, 84.4, 199.4, 126.8, 67.4, 138.8],
  },
  mp5: {
    wrist: [-47.7, -128.9, 97.2, 23.4, -0.8, -6.8], curl: [43.5, 30.5, 35.9, 48.7, 35.3, 37.4, 30.5, 83.8, 66.5, 51.7, 27.7, 37.6],
    thumb: [-131.5, 32.4, -66.7, 127.1, 75.9, 179.6, 129.3, 72.3, 138],
  },
  vss: {
    wrist: [-53.3, -100.4, 91.8, 13.3, -9.6, 5.7], curl: [28.4, 23.9, 33.9, 22.4, 33.9, 43.8, 66, 59.1, 40.3, 79.7, 36.6, 30.4],
    thumb: [-136.2, 29.4, -63.8, 129.5, 75.2, 174.3, 134.2, 86.6, 133.1],
  },
  awm: {
    wrist: [-52.4, -102.4, 106, 1.8, -1.8, 2.5], curl: [26.8, 15.7, 32.8, 11.3, 31, 56.1, 33.8, 98.1, 22, 99.1, 45.5, 27.9],
    thumb: [-138.8, 6.8, -55.8, 189.7, 14.2, 249.2, 125.7, 65.3, 139.3],
  },
  p226: {
    wrist: [-30.7, -18.8, 94.5, 16.6, 4.8, -1.5], curl: [37.1, 31.8, 39.6, 50.9, 32.5, 35.8, 58, 36.8, 23.8, 54.6, 40.1, 40.4],
    thumb: [-111.9, 53.5, -68.9, 129.3, 81.8, 179.6, 142.2, 73, 128.2],
  },
  m1911: {
    wrist: [-38.8, -98, 97.1, 3.7, -3, -0.9], curl: [40, 36.5, 38.8, 43.9, 51.5, 45.1, 52.2, 50.9, 44.6, 57.3, 55.8, 45.2],
    thumb: [-123.2, 46.1, -61.7, 151.2, 54.9, 178.9, 142.6, 61.2, 131.6],
  },
};

const RAD = Math.PI / 180;
const rotate = (x, y, z, order = 'ZYX') =>
  new Quaternion().setFromEuler(new Euler(x * RAD, y * RAD, z * RAD, order));
const palmBasis = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
  new Vector3(-1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, -1, 0)));
const palmArch = [[-15.6, 1, -9.2], [-2.6, -4.3, -6.1], [8.4, -6.3, -4.7], [22, 45, 18]];
const spread = [[-3, 4], [-1, 1], [1, 0], [4, -8]];
const position = new Vector3(), orientation = new Quaternion();

function build(rig, key) {
  const { wrist, curl, thumb } = key;
  const fp = rig.fp, left = fp.fingers.L;
  const fingers = [...left.index, ...left.others];
  const offset = new Vector3().fromArray(wrist).multiplyScalar(0.001 / rig.scale);
  // The same glove uses different authored wrist controls for each resting pose.
  const rotation = rotate(wrist[3], wrist[4], wrist[5], 'XYZ')
    .multiply(palmBasis).multiply(fp.ik.L.hand.quaternion.clone().invert());
  const joints = [], arch = [];
  for (let i = 0; i < 4; i++) {
    const base = fingers[i * 3].b.parent;
    let parent = rotate(...palmArch[i]);
    arch.push({ base, rest: base.quaternion.clone(), target: parent });
    let bend = 0;
    for (let j = 0; j < 3; j++) {
      const k = i * 3 + j;
      bend += curl[k];
      const next = rotate(...spread[i], bend);
      joints.push({ bone: fingers[k].b, target: parent.clone().invert().multiply(next) });
      parent = next;
    }
  }
  let parent = new Quaternion();
  for (let i = 0; i < 3; i++) {
    const next = rotate(thumb[i * 3], thumb[i * 3 + 1], thumb[i * 3 + 2]);
    joints.push({ bone: left.thumb[i].b, target: parent.invert().multiply(next) });
    parent = next;
  }
  return { offset, rotation, joints, arch, active: false };
}

// Track the moving prop in the same coordinates as the wrist IK. Compute the
// local bone targets once per rig. No runtime collision solver or mesh sampling.
export function alignCarry(rig, p, q, pivot, turn, positionWeight, rotationWeight) {
  const key = KEYS[rig.vgripCarry ? 'm4Vertical' : rig.stats.id];
  if (!key || !(positionWeight || rotationWeight)) return;
  const grip = rig.carryPose ??= build(rig, key);
  position.copy(grip.offset);
  orientation.copy(grip.rotation);
  if (turn) {
    position.applyQuaternion(turn);
    orientation.premultiply(turn);
  }
  p.lerp(position.add(pivot), positionWeight);
  q.slerp(orientation, rotationWeight);
}

// The ordinary finger layer restores the underlying animation each frame.
// Metacarpals are additional joints, so explicitly restore their authored arch.
export function poseCarryFingers(rig, weight) {
  const grip = rig.carryPose;
  if (!grip || (!weight && !grip.active)) return;
  for (const { base, rest, target } of grip.arch) base.quaternion.copy(rest).slerp(target, weight);
  grip.active = weight > 0;
  if (!grip.active) return;
  for (const { bone, target } of grip.joints) bone.quaternion.slerp(target, weight);
  const left = rig.fp.fingers.L;
  left.i = left.t = left.c = null;
}
