import { Euler, Matrix4, Quaternion, Vector3 } from 'three';

// Support-hand animation keys fitted offline to the skinned glove and carried mesh.
// Wrist is relative to the animated prop pivot (mm, XYZ degrees). Each finger
// flexes at three joints. Thumb opposition needs three independent orientations
// in palm space (ZYX Euler angles) rather than curling around a single axis.
const KEYS = {
  m4Vertical: {
    wrist: [-57.3, -123.1, 81.1, 18.4, -8, 13.4], curl: [41.3, 24.9, 15.8, 40.2, 39, 41.7, 50.2, 28.7, 38.5, 35.6, 38.4, 41.9],
    thumb: [-152.5, 59.4, -40.9, 125.7, 62.5, 182.5, 126.6, 83.2, 135.8],
    grow: { wrist: [-1.5, 0.75, 3.75], thumb: [6, 6, 6], curl: [-6, 6, 0, 0] },
  },
  m4: {
    wrist: [-55.9, -119.7, 88.8, 19.5, -6.5, 2.5], curl: [30.1, 20.6, 42, 40.2, 30.2, 39.2, 46.2, 28.5, 34.7, 33.1, 34, 43.7],
    thumb: [-149.2, 17.5, -45.8, 120.3, 78.7, 182.8, 137.7, 65.1, 136.2],
    grow: { wrist: [7, 3, 3], thumb: [8, 0, 0], curl: [16, -8, 0, 0] },
  },
  ak: {
    wrist: [-51, -140.8, 60.2, 30.5, -4.9, 6.3], curl: [34.3, 22.6, 32.8, 38.1, 30.2, 38.8, 41.7, 23.3, 36, 27.2, 23.1, 52.1],
    thumb: [-131.1, 15.8, -55.9, 117.2, 67.4, 182, 133.8, 72.1, 133.6],
    grow: { wrist: [-3, -6.5, -4], thumb: [-21, 0, 0] },
  },
  rpk: {
    wrist: [-92.9, -91.7, 64.1, 13.1, -16.9, -4.1], curl: [51.5, 25.2, 27.6, 51.1, 18.2, 31.9, 32.3, 86.8, 47.6, 19.4, 9.8, 30.1],
    thumb: [-151.4, 31.5, -38.6, 181.2, 31.9, 255.3, 73.3, 64.8, 147.5],
    grow: { wrist: [-12, -2, 3], thumb: [-12, 0, 0], curl: [-6, 0, 0, -6] },
  },
  scar: {
    wrist: [-52.4, -131.5, 94, 14.7, 1, -6.4], curl: [43.8, 18.1, 23.4, 44.6, 69.9, 57.7, 47.3, 22.9, 34.6, 47.3, 68.5, 50.7],
    thumb: [-118.4, 4.4, -56.3, 118.3, 87.3, 204.5, 125.2, 79.4, 135.7],
    grow: { wrist: [6, 12, 0], thumb: [0, 12, 0], curl: [12, 0, 0, 0] },
  },
  mp5: {
    wrist: [-46.6, -132.7, 97.7, 21.9, -0.2, -6.6], curl: [43.8, 28.6, 36.9, 48.4, 35, 37.3, 30.7, 84.8, 68.6, 49.1, 27.2, 38.5],
    thumb: [-136.1, 34.2, -67.3, 129.6, 73.9, 178.7, 128.9, 68.8, 138.6],
    grow: { wrist: [3, 0, 0], thumb: [0, 0, 0], curl: [-6, -6, 6, 0] },
  },
  vss: {
    wrist: [-53.3, -100.4, 91.8, 13.3, -9.6, 5.7], curl: [28.4, 23.9, 33.9, 22.4, 33.9, 43.8, 66, 59.1, 40.3, 79.7, 36.6, 30.4],
    thumb: [-136.2, 29.4, -63.8, 129.5, 75.2, 174.3, 134.2, 86.6, 133.1],
    grow: { wrist: [8, 11, -6.5], thumb: [16, 0, 0], curl: [0, 0, -16, -16] },
  },
  awm: {
    wrist: [-52.1, -124.8, 105.1, 6.7, -0.2, 3.6], curl: [29.3, 14.1, 30, 13.5, 33.3, 56.5, 33.7, 99.6, 21.9, 106.2, 51.9, 29.2],
    thumb: [-157, 17.1, -48.7, 198, 23.9, 251.8, 133.3, 59.7, 129.7],
    grow: { wrist: [3, 0, 0], thumb: [0, 0, 0] },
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

// Extended meshes need a different wrist position and finger wrap.
const EXTENDED = {
  ak: {
    wrist: [-52.6, -140.9, 58.1, 31.2, -3.3, 5.6], curl: [32, 26.1, 37, 39.5, 27.9, 37.8, 43.7, 23.7, 36, 36, 19.6, 44.8],
    thumb: [-135.8, 22.5, -57.5, 116.5, 64.7, 182.6, 132.7, 70.6, 132.5],
    grow: { wrist: [-3, -3.5, -7], thumb: [-27, 0, 0] },
  },
  mp5: {
    wrist: [-46.9, -134.9, 97.9, 22.6, -1.8, -7.2], curl: [40.3, 27.9, 37.6, 46.4, 33.2, 38.3, 32.4, 89.1, 66.6, 49.9, 25.7, 37.9],
    thumb: [-132, 29.8, -69.5, 124.4, 70.1, 175.3, 131.5, 72.5, 134.8],
    grow: { wrist: [0, 0, 0], thumb: [-12, 6, 6], curl: [-6, -6, 6, 0] },
  },
  vss: {
    wrist: [-34.4, -129.1, 107, 17, 2.2, 15], curl: [20.8, 31.9, 40.3, 19.1, 18.6, 44.2, 98.9, 28.6, -4.3, 72.9, 48.9, 39.2],
    thumb: [-118.1, 50.2, -69, 116.5, 97.3, 192.5, 137.4, 71.1, 129.9],
    grow: { wrist: [-8, -8, 8], thumb: [0, -16, -16], curl: [0, -16, 16, 0] },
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
const thumbAxis = new Vector3(-0.38, -0.32, 0.87).normalize();

export function buildHandPose(rig, key) {
  const { wrist, curl, thumb } = key;
  const fp = rig.fp, left = fp.fingers.L;
  const fingers = [...left.index, ...left.others];
  const offset = new Vector3().fromArray(wrist).multiplyScalar(0.001 / rig.scale);
  // grow: refit for the magazine drawn gunScale x larger (wrist in gun mm, thumb base and per-finger curl in degrees,
  // all at 1.2x and scaled with gunScale), fitted against grip_motion (seated depth, carry gaps) and long_grip_motion.
  const grow = key.grow && ((rig.gunScale ?? 1) - 1) / 0.2;
  if (grow) offset.add(new Vector3().fromArray(key.grow.wrist).multiplyScalar(grow * 0.001 * rig.gunScale / rig.scale));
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
      bend += curl[k] + (grow && key.grow.curl ? key.grow.curl[i] * grow : 0);
      const next = rotate(...spread[i], bend);
      joints.push({ bone: fingers[k].b, target: parent.clone().invert().multiply(next) });
      parent = next;
    }
  }
  let parent = new Quaternion();
  for (let i = 0; i < 3; i++) {
    const t = i === 0 && grow ? key.grow.thumb.map(v => v * grow) : [0, 0, 0];
    const next = rotate(thumb[i * 3] + t[0], thumb[i * 3 + 1] + t[1], thumb[i * 3 + 2] + t[2]);
    joints.push({ bone: left.thumb[i].b, target: parent.invert().multiply(next) });
    parent = next;
  }
  return { offset, rotation, joints, arch, active: false };
}

// Track the moving prop in the same coordinates as the wrist IK. Compute the
// local bone targets once per rig. No runtime collision solver or mesh sampling.
export function alignCarry(rig, p, q, pivot, turn, positionWeight, rotationWeight) {
  const extended = rig.weapon.loadout.magazine === 'extmag' && EXTENDED[rig.stats.id];
  const key = extended || KEYS[rig.vgripCarry ? 'm4Vertical' : rig.stats.id];
  if (!key || !(positionWeight || rotationWeight)) return;
  const grip = rig.carryPose ??= buildHandPose(rig, key);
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
export function poseCarryFingers(rig, weight, contact = 0) {
  const grip = rig.carryPose;
  const arch = weight + contact * (1 - weight);
  if (!grip || (!arch && !grip.active)) return;
  for (const { base, rest, target } of grip.arch) base.quaternion.copy(rest).slerp(target, arch);
  grip.active = arch > 0;
  if (!grip.active) return;
  for (const { bone, target } of grip.joints) bone.quaternion.slerp(target, weight);
  const left = rig.fp.fingers.L;
  if (contact) {
    for (const { bone, target } of rig.contactPose.joints) bone.quaternion.slerp(target, contact);
    if (rig.contactPose.spread) left.thumb[0].b.quaternion.premultiply(orientation.setFromAxisAngle(thumbAxis, rig.contactPose.spread));
  }
  left.i = left.t = left.c = null;
}
