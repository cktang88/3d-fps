import { poseHand } from './LongGrip.js';

// Left glove keys measured against the skinned mesh. Same wrist (mm, XYZ
// degrees) and local finger angles as LongGrip. Each accessory changes the
// available space on the far side of the palm.
const POSES = {
  mp5: {
    plain: {
      wrist: [-73.5, -21.6, -200.1, 6.8, 29.4, 2.9],
      curl: [[38.8, 24.5, 22.3], [49.7, 32.2, 11.7], [64.2, 26.4, 7], [70.4, 24.9, 19.8]],
      thumb: [[-88.5, 41.2, -84.1], [-133.3, 72.6, -46.4], [-92.7, 45.3, -102.4]],
    },
    laser: {
      wrist: [-68.9, -33, -210.1, 7.7, 27.1, 2.6],
      curl: [[52.5, 18.8, 20.1], [35.4, 33.1, 20.7], [45.5, 27.3, 20.4], [77.5, 20.9, 18.9]],
      thumb: [[-91.5, 37.8, -66.8], [-134.1, 75.9, -37], [-93.8, 46.5, -87.5]],
    },
    angled: {
      wrist: [-74.9, -53.9, -202.9, 4.7, 25.5, 14.9],
      curl: [[34.2, 22.7, 21.8], [44, 25.6, 13.3], [53.1, 23.7, 10.9], [91.9, -23.8, 2.4]],
      thumb: [[-88.1, 52.9, -94.3], [-118.2, 66.6, -47.5], [-97, 43.7, -66.1]],
    },
    angledLaser: {
      wrist: [-77.9, -38.4, -209, 11, 27.6, -0.2],
      curl: [[51, 12.8, 18.3], [32.6, 32.2, 21.7], [37.3, 32.9, 18.1], [59.7, 29.7, 20.5]],
      thumb: [[-90, 51.3, -94.2], [-127.7, 65.3, -37.1], [-95.5, 43, -66.7]],
    },
    vertical: {
      wrist: [-77.2, -66.3, -185.2, 12.9, -27, 12],
      curl: [[53.6, 23.3, 20.7], [51.8, 37.4, 31.1], [51.1, 47.1, 33], [61.2, 78.6, 45.2]],
      thumb: [[-98.2, 43.7, -75.2], [113.9, 77.2, 183.2], [126.5, 78.2, 159.4]],
    },
  },
  vss: {
    plain: {
      wrist: [-79.5, -50.9, -51.7, 9.5, 28, -0.7],
      curl: [[44, 22.1, 16.4], [48.1, 27.8, 21.7], [60.4, 27.8, 10.6], [67.9, 25.8, 14.7]],
      thumb: [[-87.5, 52.3, -94.3], [-117.4, 65.5, -35.2], [-89.7, 41.2, -76.4]],
    },
    laser: {
      wrist: [-70.3, -62.2, -46.3, 4.1, 29.5, -0.5],
      curl: [[47.1, 23.2, 10.2], [32.7, 29.9, 21], [47.1, 23.1, 28], [82.6, 21.4, 9.2]],
      thumb: [[-104.3, 41.2, -65.6], [-126.7, 72.7, -46.6], [-82.8, 45.5, -84.5]],
    },
    angled: {
      wrist: [-76.7, -85.3, -53.2, 13.5, 30.6, 5.6],
      curl: [[49.9, 0.8, 14.7], [46.8, 24.4, 12.9], [60.3, 20.6, 7.1], [66.9, 19.7, 12.5]],
      thumb: [[-93.1, 57.2, -88.1], [-117.9, 68.5, -44.9], [-88.1, 40.3, -73.8]],
    },
    angledLaser: {
      wrist: [-78.4, -78.7, -55.6, 12.1, 27.3, 0.9],
      curl: [[42.7, 16, 22.5], [34, 19.4, 19.9], [38.7, 28.7, 16.6], [83.9, -0.8, 11]],
      thumb: [[-95, 50.5, -85.9], [-123.3, 70.1, -41.6], [-90.2, 37.9, -77.5]],
    },
    vertical: {
      wrist: [-76.1, -94.2, -34.3, 13.5, -26.1, 6.3],
      curl: [[52, 25.1, 27.2], [50.6, 41.4, 32.7], [48.9, 50.1, 33.2], [61.7, 74.9, 48.1]],
      thumb: [[-93.9, 38.7, -75.3], [114.4, 78.7, 180.8], [119.2, 71.4, 156.2]],
    },
  },
};

// The angled laser pose turns the palm farther. Keep the thumb close
// a little longer so the web doesn't fold as the hand rolls back.
const mp5ThumbOpen = [0.65, 0.95], angledLaserThumbOpen = [0.75, 1];

export function fitSMGGrip(rig, att) {
  const { fp } = rig;
  const keys = POSES[rig.stats.id];
  let pose = att.laser ? keys.laser : keys.plain;
  if (fp.variant) {
    const old = fp.mesh.morphTargetDictionary?.vgrip_fix;
    if (old !== undefined) fp.mesh.morphTargetInfluences[old] = 0;
    pose = keys.vertical;
  } else if (att.underbarrel === 'agrip') pose = att.laser ? keys.angledLaser : keys.angled;
  // Only the angled MP5 without the laser needs the earlier thumb turn
  // and a flat cuff. Its lower palm would otherwise clip the model.
  const lateThumb = rig.stats.id === 'mp5' && pose !== keys.angled;
  rig.thumbOpenWindow = lateThumb ? (pose === keys.angledLaser ? angledLaserThumbOpen : mp5ThumbOpen) : null;
  let cuffRoll = 0;
  if (rig.stats.id === 'vss') cuffRoll = fp.variant ? 66 : 90;
  else if (lateThumb && !fp.variant) cuffRoll = 80;
  poseHand(fp, 'L', pose, cuffRoll);
}

// Move down before turning the palm. alignCarry then blends towards the
// moving destination by t, giving the offsets their remaining (1 - t) factor.
export function prepareSMGTransfer(rig, p, q, t) {
  const { homeL, variant } = rig.fp;
  const mp5 = rig.stats.id === 'mp5';
  const k = 4 * t * 0.001 * (rig.gunScale ?? 1) / rig.scale; // gun mm (gunScale)
  const drop = variant ? (mp5 ? 160 : 155) : 125;
  const outward = variant ? (mp5 ? 18 : 11) : 0;
  const forward = (mp5 ? 45 : 35) - (variant ? 5 : 0);
  p.copy(homeL.p);
  q.copy(homeL.q);
  p.x -= k * ((mp5 ? 150 : 120) * t - outward * (1 - t));
  p.y -= k * (drop * (1 - t) + (mp5 ? 48 : 30) * t);
  p.z -= k * (forward * (1 - t) - (mp5 ? 35 : 18) * t);
}

// On the empty clip, bring the index up from below the vertical grip.
export function returnToVerticalGrip(rig, p, back) {
  const arc = 4 * back * back * (1 - back) * 0.001 * (rig.gunScale ?? 1) / rig.scale;
  p.x += 35 * arc;
  p.y -= 34 * arc;
  p.z -= 27 * arc;
}
