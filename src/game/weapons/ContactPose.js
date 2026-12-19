import { Vector3 } from 'three';
import { buildHandPose } from './CarryPose.js';
import { phase } from './ReloadChoreo.js';

// Late reload poses, fitted to the skinned glove. Same joint order and palm
// basis as CarryPose. A tracked wrist is relative to the moving mesh pivot
// (root axes in mm). The open-hand poses are relative to the rig itself.
const KEYS = {
  ak: {
    wrist: [-81.5, 92.7, -26.5, 91.3, -105.2, 2],
    curl: [68.2, 15, 11, 66.9, 21.1, 13.5, 71.5, 25.5, 17.1, 58.8, 23.4, 19.9],
    thumb: [-102, 34.9, -62, -98.9, 46.4, -81.3, -102.7, 41.8, -82.4],
    sweep: 135, lift: 81, drop: 86, over: true, spread: 0.48,
    shoulder: [-0.06, 0.155, -0.12], pole: [-0.64, -0.25, -0.39],
  },
  rpk: {
    wrist: [-6.5, 155, -12.6, 92.5, -150.5, -7.4],
    curl: [49.8, 13.1, 8.8, 48.8, 17.3, 12.7, 54.3, 27.3, 17.8, 55.4, 32.5, 20.2],
    thumb: [-58.6, 68.7, -126.8, 139, 65.2, 177.1, 134.9, 68.9, 136.3],
    sweep: 146, lift: 127, drop: 108, over: true, spread: 0.48,
    shoulder: [-0.035, 0.236, -0.167], pole: [-0.85, 0.05, -0.34],
    presentation: new Vector3(-0.045, -0.03, 0.035),
  },
  mp5: {
    wrist: [-59.3, -58.3, 116.5, 18.8, 3.1, -6.1],
    curl: [22.3, 41, 26.7, 26.6, 44.4, 29.4, 18, 41, 24, 19, 43, 24],
    thumb: [-103.5, 66.7, -80.2, -109.9, 74.2, -66.4, -90.3, 74.9, -84.2],
    sweep: 61, lift: 8, drop: 67, spread: 0.4,
  },
  scar: {
    wrist: [-49.4, -45.7, 97.4, 14.4, 5.2, 5.6],
    curl: [25.9, 41.4, 26.5, 26.7, 40.8, 20.9, 18, 41, 24, 19, 43, 24],
    thumb: [-101.5, 71.7, -81.5, -105.4, 76.2, -70.4, -89.3, 76.8, -86.5],
    sweep: 62, lift: 8, drop: 42,
  },
  m4: {
    wrist: [-56.6, -27.7, 146.5, 19.5, -5.3, 16.2],
    curl: [19.2, 21.7, 10.6, 17.9, 17.6, 5.3, 8.6, 14.5, 8.1, 0.4, 9.5, 7.7],
    thumb: [-96, 34.3, -77, -107.4, 45, -62.7, -97.9, 48.6, -78.7],
    sweep: 56, lift: 7, drop: 33,
  },
  awm: {
    wrist: [-63.9, -51, 252.4, 21.6, -4.4, 10.7],
    curl: [27.6, 21.8, 7.5, 12.8, 16.4, 6.9, 2.3, 13.3, 11.9, 3.9, 11.9, 7.4],
    thumb: [-89.6, 30.5, -81.9, -114.1, 51.8, -63.8, -95.1, 52.4, -82],
    sweep: 58, lift: 9, drop: 92,
    shoulder: [-0.06, 0, 0], pole: [-0.62, -0.75, -0.03],
  },
};

const target = new Vector3();
const _pres = new Vector3(), _grow = new Vector3();

// The incoming wrist and orientation are the final pose of the carry clip.
export function alignContact(rig, p, q, reach, pull, back, travel, fade = 0) {
  const optic = rig.aim.type;
  const high = rig.stats.id === 'ak' && optic && optic !== 'irons';
  const key = KEYS[high ? 'rpk' : rig.stats.id];
  if (!key) return null;
  const pose = rig.contactPose ??= buildHandPose(rig, key);
  pose.highReach = !!key.presentation && !back;
  const mm = 0.001 * (rig.gunScale ?? 1) / rig.scale; // gun mm: grows with the drawn gun (gunScale)
  if (travel) {
    // Transform the full animated point. The prop parent can be scaled relative
    // to the root. Keep the wrist at the end of its stroke as the mesh releases.
    target.copy(rig.chargingHome);
    target.z += travel * pull;
    rig.root.worldToLocal(rig.charging.parent.localToWorld(target));
    target.add(pose.offset);
  } else {
    target.copy(pose.offset);
    target.x -= 8 * (1 - pull) * mm;
  }
  // Once the raised glove crosses the optic, a switch needs the curved
  // return even if the motion freezes before the end of the stroke.
  const unwind = (back > 0 || (fade > 0 && pull >= 0.4)) && rig.stats.id === 'rpk' && !rig.fp.variant;
  // Advance the complete return curve. A straight blend cuts through the model.
  if (unwind) back += (1 - back) * fade;
  p.lerp(target, reach).lerp(rig.fp.homeL.p, back);
  q.slerp(pose.rotation, reach);
  const home = rig.fp.homeL.q;
  if (unwind) {
    // The shortest turn to the flat grip winds the glove through the cuff.
    // Choose the opposite midpoint, including when interrupted mid-return.
    if (!pose.returnVia) {
      const a = pose.rotation;
      // q and -q describe the same rotation. Use the farther representative
      // even if an asset is re-exported with the quaternion signs flipped.
      const s = a.dot(home) < 0 ? 1 : -1;
      pose.returnVia = a.clone().set(a.x + s * home.x, a.y + s * home.y,
        a.z + s * home.z, a.w + s * home.w).normalize();
    }
    if (back < 0.5) q.slerp(pose.returnVia, back * 2);
    else q.copy(pose.returnVia).slerp(home, back * 2 - 1);
  } else q.slerp(home, back);
  // Approach and withdraw outside the silhouette. Peak clearance occurs
  // closer to contact than to either resting hand position.
  const k = reach * (1 - back);
  const arc = 4 * k * (1 - k);
  // Unhook the thumb before the wrist pulls away from the carried mesh.
  if (key.spread) pose.spread = key.spread * phase(reach, [0, 0.04]) * (1 - phase(reach, [0.3, 0.65])) * (1 - fade);
  p.x -= mm * key.sweep * arc * (key.over && k > 0.5 ? arc * arc : 1);
  p.y += mm * 1.6875 * arc * (key.lift * k - key.drop * (1 - k) * (back ? 1 : 0.55));
  if (key.over) {
    // Reach past the raised accessories before crossing the centreline.
    if (!back) {
      p.z -= mm * 80 * arc * arc;
      p.x -= mm * 14 * arc * arc;
    } else {
      p.x += mm * 70 * arc * k * k;
      p.y += mm * 40 * arc * arc;
      // Bring the fingers up from underneath on the final approach to the
      // resting grip. The extra drop peaks about 50 mm below the return arc.
      p.y -= mm * 1750 * k * back ** 12;
      if (unwind) {
        // A shortened return needs more clearance above the optic and
        // outside the prop. Both corrections vanish at the resting grip.
        const lift = mm * fade * k ** 3;
        if (optic === 'reddot' || optic === 'acog') p.x += lift * 100 * pull * pull;
        p.y += lift * 150;
        p.x -= mm * 1400 * (1 + 1.5 * fade) * k * k * back ** 5;
      }
    }
    // Move the high reach and its prop together so the sleeve clears
    // the left edge without pulling the fingertips off the mesh.
    // The drawn gun (gunScale) puts the charging handle further from the true-size shoulder. At 1.2x, present it
    // twice as far across and toward the camera (1.5x as far down, so the fingertip stays above the bottom edge),
    // so the high reach does not lengthen the upper sleeve.
    if (key.presentation) {
      const grow = 5 * ((rig.gunScale ?? 1) - 1);
      _pres.copy(key.presentation).multiply(_grow.set(1 + grow, 1 + grow / 2, 1 + grow));
      rig.root.position.addScaledVector(_pres, k * (1 - fade));
    }
    // Give the turning wrist room at wide FOV without stretching the upper sleeve.
    if (unwind) rig.root.position.x -= 0.018 * arc * (1 - fade);
    // Lower the full presentation as the raised glove crosses the top edge.
    rig.root.position.y -= 0.001 * (key.lift * 0.48 * arc + 42 * k) * (1 - fade);
  } else if (rig.vgripCarry && back) {
    // Keep the extended index clear until the fingers are ready to close.
    const clearance = mm * 500 * k * back ** 9;
    p.x -= clearance;
    p.y += clearance;
  } else if (rig.stats.id === 'mp5' && !back) {
    p.x -= mm * 32 * arc;
    p.z += mm * 36 * arc * (1 - k);
  }
  if (key.shoulder) {
    // Move the elbow and shoulder together before the reach fully extends (metres, times gunScale: the reach
    // target sits that much further out on the drawn gun).
    const arm = pose.arm ??= {
      shoulder: new Vector3().fromArray(key.shoulder).multiplyScalar(rig.gunScale ?? 1), pole: new Vector3().fromArray(key.pole),
    };
    arm.unwind = unwind;
    arm.fade = fade;
    arm.weight = phase(k, [0, 0.86]) * (1 - fade);
  }
  return pose;
}
