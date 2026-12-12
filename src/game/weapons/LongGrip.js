import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { FP_K } from './FPRig.js';
import { phase } from './ReloadChoreo.js';

// Both variants of this model share the same glove and support surface. Fit the
// rest pose once, before caching the controls used by reload and sprint layers.
// Wrist position is in mm, followed by XYZ degrees around the palm basis.
// Each row of curl is the flexion at the three joints of a finger, in degrees.
const LEFT = {
  wrist: [-77.5, -69.6, -387.4, 8.6, 26.9, 11.2],
  curl: [[32.9, 25, 24.8], [47.9, 26.3, 15], [59.9, 23, 8.5], [64.1, 21.7, 17.4]],
  thumb: [[-85.7, 49.1, -72.2], [-99.1, 47.8, -49.5], [-77.5, 47.4, -79.6]],
};
const LEFT_LASER = {
  wrist: [-68.8, -71.1, -381.4, 2.8, 26.5, 10.9],
  curl: [[47.4, 19.5, 16.9], [29.5, 35.1, 30.3], [36.7, 39.9, 26.8], [73.4, 28.3, 8.8]],
  thumb: [[-101.5, 40.5, -63.3], [-111.3, 72, -43.9], [-90.1, 55, -74.2]],
};
const ANGLED = {
  wrist: [-81.2, -71.8, -415, 18.2, 23.1, 8],
  curl: [[33.3, 36.2, 18.6], [48.3, 32.6, 15.7], [58.3, 28.8, 12.7], [63.4, 23.3, 19.9]],
  thumb: [[-82.7, 57.9, -101.2], [-130.1, 68.4, -42.5], [-103.1, 57.3, -60.7]],
};
const ANGLED_LASER = {
  wrist: [-69, -73.3, -395.7, 8, 33.2, 5.2],
  curl: [[40.8, 24, 14.2], [48.9, 30.1, 17.6], [37.3, 35.9, 28.1], [45.3, 34, 29.1]],
  thumb: [[-108.5, 50.2, -84.5], [-127.5, 59.4, -52], [-96.5, 61.7, -78.2]],
};
const VERTICAL = {
  wrist: [-70.2, -82.5, -386.1, 7.7, -21.5, 2.8],
  curl: [[49.5, 35.7, 26.4], [52, 41.8, 31.7], [50.1, 46.2, 37.1], [59.7, 67.7, 43.4]],
  thumb: [[-98.9, 42.3, -73.9], [109.7, 60.7, 186.7], [126.2, 62.2, 151]],
};
// The M24 donor clip starts and ends on this support-hand pose. Keep the
// palm below the long mesh, with the thumb and fingertips on opposite sides.
const M24 = {
  wrist: [-73.3, -65.9, -23.9, 1.6, 27.2, 6.1],
  curl: [[45.5, 19.7, 24.4], [53.7, 33.4, 16], [67.2, 28.8, 9.2], [67.4, 41.1, 15.8]],
  thumb: [[-90.8, 51.1, -79.0], [-102.4, 54.3, -26.6], [-64.5, 38.1, -58.3]],
};
const RIGHT = {
  wrist: [39.1, -104.1, -2.8, 10.5, 2.5, 13.8],
  curl: [[9, 8.7, 21.3], [33.3, 37.5, 42], [52.4, 39.2, 36.9], [53.8, 42.6, 29.3]],
  thumb: [[-156, -68.8, 65.2], [-172.7, -70.4, -197.8], [-169.8, -70.4, -174.4]],
};
const arch = [[-15.6, 1, -9.2], [-4, -2, -6], [7, -4, -3], [19, -8, 2]];
const spread = [[-4, 5], [-1, 1], [1, 0], [4, -4]];
const RAD = Math.PI / 180;
const rotate = (x, y, z, order = 'ZYX') =>
  new Quaternion().setFromEuler(new Euler(x * RAD, y * RAD, z * RAD, order));

function setJoint(joint, parent, orientation) {
  joint.q.copy(parent).invert().multiply(orientation);
  joint.b.quaternion.copy(joint.q);
  return orientation;
}

export function poseHand(fp, side, { wrist, curl, thumb }, cuffRoll = 0) {
  const ik = fp.ik[side], fingers = fp.fingers[side];
  const left = side === 'L', sign = left ? 1 : -1;
  const basis = left && !fp.variant
    ? new Matrix4().makeRotationZ(-Math.PI / 2)
    : new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, -1, 0));
  const rotation = rotate(wrist[3], wrist[4], wrist[5], 'XYZ')
    .multiply(new Quaternion().setFromRotationMatrix(basis)).multiply(ik.hand.quaternion.clone().invert());
  ik.solve(new Vector3().fromArray(wrist).multiplyScalar(FP_K / 1000), rotation);
  for (const { b, p, q } of ik.rest) { p.copy(b.position); q.copy(b.quaternion); }

  const joints = [...fingers.index, ...fingers.others];
  for (let i = 0; i < 4; i++) {
    const [x, y, z] = arch[i];
    const tuck = left && fp.variant && i === 3;
    let parent = rotate(tuck ? 16 : x, sign * y, sign * z);
    joints[i * 3].b.parent.quaternion.copy(parent);
    // On the shorter vertical variant the little finger curls under the end.
    const tilt = tuck ? -8 : spread[i][0];
    let bend = 0;
    for (let j = 0; j < 3; j++) {
      bend += curl[i][j];
      parent = setJoint(joints[i * 3 + j], parent, rotate(tilt, sign * spread[i][1], sign * bend));
    }
  }
  let parent = new Quaternion();
  for (let i = 0; i < 3; i++) parent = setJoint(fingers.thumb[i], parent, rotate(...thumb[i]));

  // The outer palm shares skin weights with the sleeve. Unroll that seam
  // around the metacarpal and counter-rotate the knuckle to keep every
  // fingertip in place, including when the animation returns to rest.
  if (cuffRoll) {
    const pinky = fingers.others[6];
    const roll = new Quaternion().setFromAxisAngle(pinky.b.position.clone().normalize(), cuffRoll * RAD);
    pinky.b.parent.quaternion.multiply(roll);
    pinky.b.quaternion.copy(pinky.q.premultiply(roll.invert()));
  }
}

// These three joints lie on local Y. Turning fabric about the arm's axis
// preserves the wrist position and keeps the knuckles on their fitted arc.
function fitSleeveRoll(fp, lower, middle, upper) {
  const cuff = fp.ik.L.end.parent;
  cuff.rotateY(lower * RAD);
  cuff.parent.rotateY(middle * RAD);
  cuff.parent.parent.rotateY(upper * RAD);
}

export function fitM24Grip(fp) {
  fitSleeveRoll(fp, 2, 2, 2);
  poseHand(fp, 'L', M24, 59);
  // Tilt the right cuff along the heel of the palm. Counter both changes
  // at its tip so the arm solver still reaches the same wrist position.
  const end = fp.ik.R.end, cuff = end.parent;
  const offset = new Vector3(-7.5, -4.5, 4).multiplyScalar(FP_K / 1000);
  const tilt = rotate(-8, -1.5, -7, 'XYZ');
  cuff.position.add(offset.clone().applyQuaternion(cuff.quaternion));
  cuff.quaternion.multiply(tilt);
  end.position.sub(offset).applyQuaternion(tilt.invert());
}

export function fitLongGrip(fp, att) {
  let support = att.laser ? LEFT_LASER : LEFT;
  if (fp.variant) {
    // The GLB's corrective morph was baked for the original finger positions.
    const old = fp.mesh.morphTargetDictionary?.vgrip_fix;
    if (old !== undefined) fp.mesh.morphTargetInfluences[old] = 0;
    support = VERTICAL;
  } else if (att.underbarrel === 'agrip') {
    support = att.laser ? ANGLED_LASER : ANGLED;
    // Rolling the outer palm buries its heel in this variant. Turn the
    // sleeve instead, tapering the twist from the cuff towards the elbow.
    fitSleeveRoll(fp, -23, -10, -4);
  }
  const cuffRoll = fp.variant ? 64 : att.underbarrel === 'agrip' ? 0 : 98;
  poseHand(fp, 'L', support, cuffRoll);
  poseHand(fp, 'R', RIGHT);
}

// Let the sleeve follow the raised palm. Each joint turns about the
// forearm axis, leaving the wrist position and hand control independent.
// Rebuild from the bind rotations even if the return was interrupted.
export function followRaisedPalm(fp, contact) {
  if (!fp.cuffPose && contact <= cuffInterval[0]) return;
  turnSleeve(fp, phase(contact, cuffInterval));
}

// Extra cuff rotation in degrees, applied only to the two joints nearest the hand.
export function turnSleeve(fp, k, cuffDegrees = 0) {
  if (!fp.cuffPose && !k && !cuffDegrees) return;
  if (!fp.cuffPose) {
    const cuff = fp.ik.L.end.parent;
    fp.cuffPose = [cuff, cuff.parent, cuff.parent.parent].map((bone, i) => ({
      bone, rest: bone.quaternion.clone(), angle: [21, 29, 35][i] * RAD,
    }));
  }
  if (k === fp.cuffWeight && cuffDegrees === fp.cuffDegrees) return;
  fp.cuffWeight = k;
  fp.cuffDegrees = cuffDegrees;
  for (let i = 0; i < fp.cuffPose.length; i++) {
    const { bone, rest, angle } = fp.cuffPose[i];
    bone.quaternion.copy(rest);
    const turn = angle * k + (i < 2 ? cuffDegrees * RAD : 0);
    if (turn) bone.rotateY(turn);
  }
}
const cuffInterval = [0.57, 1];

// Drop away from the resting fingers before sweeping around the carried mesh.
// alignCarry blends this starting point towards the moving palm by t, so the
// offsets in mm receive the other (1 - t) factor of the arc there.
export function prepareLongTransfer(rig, p, q, t) {
  const { homeL, variant } = rig.fp;
  const k = 4 * t * 0.001 / rig.scale;
  p.copy(homeL.p);
  q.copy(homeL.q);
  p.x -= k * (155 * t - (variant ? 15 : 0) * (1 - t));
  p.y -= k * ((variant ? 150 : 140) * (1 - t) + 20 * t);
  p.z -= k * (65 - 100 * t);
}

const thumbAxis = new Vector3(-0.38, -0.32, 0.87).normalize();
const thumbTurn = new Quaternion();
const thumbOpen = [0.38, 0.70], mp5ThumbOpen = [0.65, 0.95];
export function openLongThumb(rig, t, weight) {
  // Wait until the MP5 palm has turned before opening the thumb. This
  // reduces compression at the base. The angled variant turns earlier.
  const interval = rig.stats.id === 'mp5' && rig.stats.att.underbarrel !== 'agrip' ? mp5ThumbOpen : thumbOpen;
  // The wrist already eases quadratically into contact. Undo that easing
  // for the thumb so its last few degrees of travel span multiple frames.
  const spread = 0.48 * phase(t, interval) * Math.min(1, Math.sqrt((1 - t) / 0.05));
  rig.fp.fingers.L.thumb[0].b.quaternion.premultiply(thumbTurn.setFromAxisAngle(thumbAxis, spread * weight));
}
