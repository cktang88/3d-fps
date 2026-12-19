import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/**
 * Per-weapon first-person rigs authored offline (tools/blender/build_rig.py, docs/FP_FRAMING.md):
 * public/assets/models/fp/<id>.glb = gun (Gun_<id>, canonical contract nodes) + gloved arms skinned to
 * one armature (FPRig) whose rest pose is the authored hold, posed per gun with an automatic
 * intersection solver. Everything is in the gun's frame at FP_K x real scale (muzzle -Z, +Y up).
 *
 * At runtime the right hand rides the gun rigidly; the left arm is re-solved with a two-bone IK when the
 * support hand has to leave its grip (pump, magazine swaps, shell loading).
 */
export const FP_K = 2;
export const FP_IDS = ['m4a1', 'ak47', 'scarl', 'mp5a5', 'vss', 'm24', 'awm', 'shotgun', 'p226', 'm1911'];

// Centers of visible end rings on the shipped meshes, in WeaponRoot space.
// Some exported markers include a neighboring detail in their bounds.
const endRingY = {
  ak47: 0.0045, mp5a5: 0.06863, vss: 0.03623, shotgun: 0.12211,
  p226: 0.10945, m1911: 0.1015,
};

export function alignEffectOrigin(modelKey, point) {
  if (endRingY[modelKey] !== undefined) point.y = endRingY[modelKey];
  if (modelKey === 'mp5a5') point.z = -0.67959;
  return point;
}

// Legacy art uses different transforms and may have no marker at all.
// Measure only visible vertices in the requested frame, once at assembly.
export function measureEffectOrigin(root, model, target, depth = 0.001) {
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  const matrix = new THREE.Matrix4(), p = new THREE.Vector3(), rim = new THREE.Box3();
  let z = Infinity;
  for (let pass = 0; pass < 2; pass++) {
    model.traverseVisible(o => {
      if (!o.isMesh || !o.layers.isEnabled(0) || o.material.visible === false || o.material.transparent) return;
      matrix.multiplyMatrices(inverse, o.matrixWorld);
      const { index, attributes: { position }, drawRange } = o.geometry;
      const end = Math.min((index || position).count, drawRange.start + drawRange.count);
      for (let i = drawRange.start; i < end; i++) {
        p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(matrix);
        if (!pass) z = Math.min(z, p.z);
        else if (p.z <= z + depth) rim.expandByPoint(p);
      }
    });
  }
  return rim.isEmpty() ? target : rim.getCenter(target).setZ(z);
}

/**
 * Presentation tuning for FP rigs (replaces the steel-tide VM_TUNE entries for these models, whose
 * numbers were tied to the old meshes). Coordinates are WeaponRoot-local (gun frame, K-space).
 * ironRear / ironFront: iron sight line (rear notch / aperture centre, front post tip).
 */
export const FP_TUNE = {
  // Reload carry (procedural paths: pistols, shotgun shell loading): DOWN and inboard, muzzle low, 15-25 deg cant
  // so the support hand works in the lower part of the frame (rifles use the reshaped template clip).
  // gunScale: the gun is drawn this much larger than the arms, about the firing grip (ViewModel._buildRig). Gun and
  // glove are both authored at true size (P226 19.6 cm, palm 9.2 cm across the knuckles), but at true size the
  // hands read 1.3-2x too large next to the gun against CoD / BF / Insurgency / Tarkov / Delta Force frames
  // (pistol hands 26% of the screen width vs 18-26%, median 20%; rifle receiver at the bottom edge 16-22% vs 25-40%).
  // The arms keep their size and their place on the grip; the support hand follows its grip on the larger gun.
  // Rifle hip (gunBack / hipAim per model, docs/FP_FRAMING.md): the receiver meets the bottom edge at 24-35% of
  // the width (Tarkov, Sandstorm, Delta Force, Gray Zone, MWIII: 25-40%) with the glass / rear sight at x 58-66%,
  // y 44-57%; the RPK (23%) and the M870's steep carry (12.5%) stay narrower.
  // vgripShift (gun units along the bore): at gunScale the M4 vertical grip, and the support palm on it, sit further
  // forward on the handguard (GripFitData), as the reference rifles are held: the glove reads 10% of the width, not 12%.
  // gunBack: at the hip the sight stays on its authored view ray, this much further out, so the hip framing
  // (glass at 65% / 56%, centreline into the bottom edge at 70-76%) holds: on screen the gun grows 1.2 / 1.1 = 1.09x
  // and the hands shrink 1 / 1.1. Rifle irons / dots keep their ADS eye relief; handgun relief scales with gunScale.
  // The true-size gloves would sink 3-10 mm into the larger grips and handguards: GripFit.js refits every hold.
  default: { gunScale: 1.2, gunBack: 1.1, opticScale: 0.82, reloadPos: [-0.025, -0.05, -0.01], reloadRot: [-0.08, 0.08, -0.3],
    // Sprint carry, turned about the firing hand: cm right / up / back, pitch / yaw / roll deg
    // (ViewModel._updateRig). Low ready: muzzle down and left, canted to show the receiver's
    // right side. ViewModel also draws the gun in toward the chest by its hip depth.
    sprintPose: [-2, -6.5, 0, -23, 21, 40] },
  // Measured on the FP models (tools/blender/measure_sights.py, WeaponRoot-local = gun frame, K-space).
  // rail: the optic rail's top and the reference station the ADS reliefs were tuned at. railZ: where each housing
  // sits along it (optic origin, gun z). Optics ride the receiver, not the handguard: reflex sights over the
  // ejection port / rear half of the receiver, magnified ones further back for eye relief (M4 / SCAR flat-top,
  // AK railed dust cover, MP5 claw rail, M870 receiver rail, pistol slide cut ahead of the rear sight).
  // railSection: [front z, rear z] of a procedural picatinny section for receivers without an authored rail.
  // foldSights: fold the authored flip-up irons flat while an optic is mounted (SCAR).
  // M4A1 (Firewarden model): BUIS aperture centre / front post tip (rear-view renders), flat-top rail ahead of the BUIS.
  m4a1: { vgripShift: -0.15, gunBack: 1.05, ironRear: [0, 0.2498, 0.255], ironFront: [0, 0.2404, -0.505], rail: [0, 0.1786, 0.06], railZ: { reddot: 0.085, holo: 0.085, acog: 0.15 }, gunTint: 0.42, hipPush: 1.12 },
  // AK: notch bottom of the rear leaf / post tip inside the front sight ears (zoomed side renders); the dust
  // cover top sits 1.5 mm (K-space) under this line, as on the real rifle.
  // hipPush: hip pose scaled about the eye (same screen position, smaller / further out; review vs refs, round 2).
  // Empty reloads: 'rack' (charging handle, rackRoll = cant while racking, deg) or 'release' (bolt catch, default).
  ak47: { gunBack: 1.05, inspectBack: 1.18, ironRear: [0, 0.1005, -0.645], ironFront: [0, 0.1005, -1.375], rail: [0, 0.0956, -0.492], railZ: { reddot: -0.39, holo: -0.37, acog: -0.33 }, hipPush: 1.05, emptyAction: 'rack', rackRoll: 18, boltTravel: 0.13, boltHand: [0.05, -0.14, 0.08] },
  scarl: { ironRear: [0, 0.2655, 0.2311], ironFront: [0, 0.2777, -0.514], rail: [0, 0.1879, -0.058], railZ: { reddot: 0.05, holo: 0.05, acog: 0.11 }, foldSights: true, hipPush: 1.15, emptyAction: 'rack', rackRoll: -24, boltTravel: 0.12, boltHand: [-0.06, -0.06, 0.08] },
  // MP5: diopter drum aperture centre / front post tip inside the hood.
  mp5a5: { gunBack: 1.25, inspectBack: 1.15, ironRear: [0, 0.238, 0.0978], ironFront: [0, 0.254, -0.5722], rail: [0, 0.2286, -0.21], railZ: { reddot: -0.09, holo: -0.075, acog: -0.03 }, hipPush: 1.12, emptyAction: 'rack', rackRoll: -24, boltTravel: 0.12, boltHand: [-0.05, -0.06, 0.08] },
  // Remington: ghost ring on the receiver + the authored bead.
  // Shell loading: canted top-right so the loading port (receiver underside) faces the eye, barely lowered; the palm
  // brings each shell up under the port and thumbs it in (ViewModel._supportArmOffset).
  shotgun: { shoulderOffset: [0, -0.22, -0.03], reloadPos: [-0.02, 0.006, -0.01], reloadRot: [0.09, 0.06, -0.48], ironRear: [0, 0.16, 0.0], ironFront: [0, 0.157, -0.984], rail: [0, 0.1314, 0.0], railZ: { reddot: 0.14, holo: 0.13, acog: 0.17 }, railSection: [-0.01, 0.27], pumpStroke: 0.16,
    shellPort: [0.0, 0.0, 0.28], shellBelt: [-0.1, -0.5, 0.3] },
  // Pistols: ADS eye relief (rear sight to eye, m). 0.5 read small next to BF6 / BF2042 / Insurgency handgun
  // ADS at 16:9 (slide 3.0% of screen width vs 4.0-5.0%, median 4.6%; hands 16% vs 18-26%). ViewModel multiplies
  // these by gunScale, which keeps the slide at 4.6% and moves the hands out with the gun: at gunScale 1.2 they
  // shrink from 26% to ~20% of the width (refs 18-26%, median 20%) while the front sight stays on the crosshair.
  // Red dots sit a little further out so the housing doesn't fill the window.
  // Keep the palms together throughout zoom. Lower the support shoulder so
  // the sleeve stays below the hands when the inspect animation turns them.
  p226: { ironRelief: 0.32, dotRelief: 0.4, shoulderOffset: [0, -0.21, -0.02], supportGrip: { off: [-0.004, -0.011, 0], rot: [0, 0, 0] }, hipPush: 1.15, supportFingers: [0.25, 0.25],
    adsHandsDrop: [0, -0.025, 0.010], sprintPose: [5.8, -2.9, 2.2, 14.4, -3.6, -10.8], reloadPos: [-0.02, -0.045, 0.0], reloadRot: [-0.05, 0.06, 0.3], ironRear: [0, 0.1352, 0.1435], ironFront: [0, 0.1359, -0.1692], rail: [0, 0.131, 0.04], railZ: { reddot: 0.11 } },
  m1911: { ironRelief: 0.32, dotRelief: 0.4, shoulderOffset: [0, -0.21, -0.02], supportGrip: { off: [-0.006, -0.052, 0.002], rot: [0, 0, 0] }, hipPush: 1.25, supportFingers: [0.25, 0.25],
    adsHandsDrop: [0, -0.025, 0.016], sprintPose: [5.8, -2.9, 2.2, 14.4, -3.6, -10.8], reloadPos: [-0.02, -0.045, 0.0], reloadRot: [-0.05, 0.06, 0.3], ironRear: [0, 0.1297, 0.1299], ironFront: [0, 0.1287, -0.1954], rail: [0, 0.1281, 0.045], railZ: { reddot: 0.1 } },
  // Fixed-scope precision platforms: the authored scope glass defines the optical axis.
  vss: { inspectBack: 1.02, integratedScope: true, hipPush: 1.52, hipPushWide: 1.2 },
  m24: { gunBack: 1.05, integratedScope: true, hipPush: 1.16, hipPushWide: 1, shoulderOffset: [0, -0.34, -0.1], donorReach: [0, 0.46, 0.52, 0.12],
    donorAdjust: { mid: [-4, 4, 0], late: [0, -3, 0] } },
  awm: { gunBack: 0.9, hipAim: [66, 48], integratedScope: true, hipPush: 1.25, hipPushWide: 1, shoulderOffset: [0, -0.22, -0.03] },
};

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _m = new THREE.Matrix4();
// Scratch transforms for the synchronous arm solve. Keep the requested hand pose independent
// of the vectors used to solve the elbow and wrist.
const _targetP = new THREE.Vector3(), _targetQ = new THREE.Quaternion();
const _shoulder = new THREE.Vector3(), _elbow = new THREE.Vector3(), _wrist = new THREE.Vector3();
const _goal = new THREE.Vector3(), _reach = new THREE.Vector3(), _bend = new THREE.Vector3();
const _indexWeights = [0.9, 0.35, 0.8], _curlWeights = [0.8, 1, 0.7], _thumbWeights = [0.6, 0.8, 0.6];

// Local XYZ corrections in degrees, from the knuckle to the tip. The
// meshes have different joint axes, including a sideways distal thumb.
const gloveRest = {
  m24: {
    R: { thumb: [27.53, 8.25, 1.04], index: [0, 0, -18, 0, 0, -15] },
  },
  p226: {
    R: { thumb: [-5.4, -0.6, 1, -7.9, -0.6, -12.7, -4.4, -0.1, -45.3],
      index: [8.72, -0.39, -5.24, 60.6, 0.2, 15, -3.7, 0, 13.2], others: [6, 0, 0] },
    L: { thumb: [3.5, 3.3, 4.1, 10.4, -0.3, -2.9, 13.2, -1.1, -7],
      // Leave room for the middle knuckle as the palm turns towards the camera.
      index: [0, 2, -7], others: [4, -2, 0, -6, 0, 8] },
  },
  m1911: {
    R: { thumb: [-1, 0, -8.3, -7.3, -0.1, 8.5, -2.1, -0.1, -0.4],
      index: [19.44, -56.4, 22.52, 52.5, 19, 26.4, -8, -7, 40],
      // Unfold the middle finger from under the index and follow its arc
      // with the ring finger. The little finger keeps its authored bend.
      others: [6.6, -5, 38, 77.4, -2.7, 26.4, -14.4, -5.1, 30.6,
        -12, -4, 4, -2, 8, 26, 2, 0, 5] },
    L: { thumb: [5, 0.4, 0, 3.5, -0.9, -6.3, 11.3, -0.3, -2.9] },
  },
};

function poseFingers(chain, value, weights, axis) {
  for (let i = 0; i < chain.length; i++) {
    const { b, q } = chain[i];
    b.quaternion.copy(q).multiply(_q.setFromAxisAngle(axis, value * weights[i % 3]));
  }
}

/** Split a loaded FP glTF into its gun subtree, metadata and markers. */
export function parseFP(gltf, id) {
  const scene = gltf.scene;
  const root = scene.getObjectByName('FP_' + id) || scene;
  let meta = {};
  try { meta = JSON.parse(root.userData.fp || '{}'); } catch { /* keep defaults */ }
  const gun = root.getObjectByName('Gun_' + id);
  scene.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const marker = (n) => { const o = root.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv) : null; };
  return { id, gltf, scene, root, gun, meta, gripR: marker('GripR'), gripL: marker('GripL'), vgripMount: marker('VGripMount') };
}

/** Analytic two-bone arm IK on the FPRig skeleton, preserving the authored elbow bend plane. */
class ArmIK {
  constructor(armRoot, side, shoulderOffset) {
    const g = (n) => armRoot.getObjectByName(n);
    this.up = g(`UpArm_${side}`);
    this.fo = g(`Forearm_${side}`);
    this.end = g(`BoneTwist_01${side}_end`) || g(`BoneTwist_01.${side}_end`);
    this.ctrl = g(`IK_Hand_Cntrl_${side}`);
    this.hand = g(`Hand_${side}`);
    this.ok = !!(this.up && this.fo && this.end && this.ctrl && this.hand);
    if (!this.ok) return;
    // A few authored holds already reach past the end of the sleeve. Close that gap before caching
    // the rest pose so engaging and releasing IK preserves exactly the same wrist position.
    const gap = this.hand.getWorldPosition(_v).sub(this.end.getWorldPosition(_v2));
    if (gap.lengthSq() > 1e-8) {
      const shoulder = this.up.getWorldPosition(_v2).add(gap);
      this.up.position.copy(this.up.parent.worldToLocal(shoulder));
      this.up.updateMatrixWorld(true);
    }
    this.rest = [this.up.parent, this.up, this.fo, this.ctrl].map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }));
    if (shoulderOffset) {
      // Keep the open sleeve below the frame even at rest. Solve once in the unscaled
      // arm root and retain the new elbow bend without moving the authored glove.
      this.solve(this.ctrl.getWorldPosition(_targetP), this.ctrl.getWorldQuaternion(_targetQ),
        null, 0, new THREE.Vector3().fromArray(shoulderOffset));
      for (const { b, p, q } of this.rest) { p.copy(b.position); q.copy(b.quaternion); }
    }
  }

  reset() { if (this.ok) for (const r of this.rest) { r.b.position.copy(r.p); r.b.quaternion.copy(r.q); } }

  _swing(bone, from, to) {
    const delta = _q.setFromUnitVectors(from.normalize(), to.normalize());
    bone.matrixWorld.decompose(_v, _q2, _v2);
    delta.multiply(_q2);
    bone.parent.matrixWorld.decompose(_v, _q2, _v2);
    bone.quaternion.copy(_q2.invert().multiply(delta));
    bone.updateMatrixWorld(true);
  }

  /**
   * Place the hand control at a world transform and re-solve upper arm + forearm so the wrist meets it.
   * pos/quat: world space. Call reset() first each frame (solve() does).
   * pole (optional, world space): point the elbow bends toward, blended over the authored bend plane by poleK
   * (keeps the elbow / upper arm hanging below the frame when the hand travels far from its grip).
   */
  solve(pos, quat, pole = null, poleK = 0, shoulder = null) {
    if (!this.ok) return;
    this.reset();
    const top = this.up.parent;
    // Only the arm branch needs fresh world transforms. Updating the whole rig also walks
    // the other arm, every attachment and the hidden fallback animation skeleton.
    top.updateWorldMatrix(true, false);
    // Move the shoulder anchor too. The sleeve rim is weighted to both Arm_L and UpArm_L.
    if (shoulder) {
      top.position.setFromMatrixPosition(top.matrixWorld).add(shoulder).applyMatrix4(_m.copy(top.parent.matrixWorld).invert());
    }
    top.updateMatrixWorld(true);
    const S = _shoulder.setFromMatrixPosition(this.up.matrixWorld);
    const E0 = _elbow.setFromMatrixPosition(this.fo.matrixWorld);
    const W0 = _wrist.setFromMatrixPosition(this.end.matrixWorld);
    // Hand control to the target.
    if (this.ctrl.parent !== top.parent) this.ctrl.parent.updateWorldMatrix(true, false);
    _m.copy(this.ctrl.parent.matrixWorld).invert();
    this.ctrl.position.copy(pos).applyMatrix4(_m);
    this.ctrl.parent.matrixWorld.decompose(_v, _q, _v2);
    this.ctrl.quaternion.copy(_q.invert().multiply(quat));
    this.ctrl.updateWorldMatrix(false, false);
    this.hand.updateWorldMatrix(false, false);
    // Wrist target = where the hand's root now is (hand bone head coincides with the wrist at rest).
    const W = _goal.setFromMatrixPosition(this.hand.matrixWorld);
    const a = E0.distanceTo(S), b = W0.distanceTo(E0);
    const SW = _reach.subVectors(W, S);
    const length = SW.length();
    const d = THREE.MathUtils.clamp(length, Math.abs(a - b) + 1e-4, a + b - 1e-4);
    const x = SW.normalize();
    // Allow the shoulder to follow a reach beyond the fold or extension limit. Clamping the elbow alone leaves
    // the independently controlled glove detached from the forearm.
    if (length !== d) {
      const delta = _v.copy(x).multiplyScalar(length - d);
      S.add(delta); E0.add(delta); W0.add(delta);
      this.up.position.copy(S).applyMatrix4(_m.copy(top.matrixWorld).invert());
    }
    // Bend direction: authored elbow offset from the shoulder->wrist line, carried to the new line.
    const u0 = _bend.subVectors(E0, S); const x0 = _v.subVectors(W0, S).normalize();
    u0.addScaledVector(x0, -u0.dot(x0));
    const rot = _q.setFromUnitVectors(x0, x);
    const u = u0.applyQuaternion(rot); u.addScaledVector(x, -u.dot(x)).normalize();
    if (pole && poleK > 0) {
      const up = _v.subVectors(pole, S); up.addScaledVector(x, -up.dot(x));
      if (up.lengthSq() > 1e-8) { u.lerp(up.normalize(), poleK); u.addScaledVector(x, -u.dot(x)).normalize(); }
    }
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    // Swing the upper arm directly onto the solved elbow direction.
    const direction = _v.copy(x).multiplyScalar(cosA).addScaledVector(u, sinA);
    this._swing(this.up, E0.sub(S), direction);
    // Forearm: swing current wrist onto the target.
    const E1 = _elbow.setFromMatrixPosition(this.fo.matrixWorld);
    const W1 = _wrist.setFromMatrixPosition(this.end.matrixWorld);
    this._swing(this.fo, W1.sub(E1), W.sub(E1));
  }
}

/** One instance of an FP rig's arms (cloned per weapon rig). */
export class FPArms {
  /** variant: name of an authored one-frame pose clip (e.g. 'grip_vgrip') applied over the rest hold. */
  constructor(fp, variant = null, shoulderOffset = null) {
    const clone = SkeletonUtils.clone(fp.scene);
    const root = clone.getObjectByName(fp.root.name) || clone;
    const gun = root.getObjectByName(fp.gun?.name || '__none__');
    if (gun) gun.parent.remove(gun); // the rig builds its own gun from GunModels.src
    this.object = root;
    root.position.set(0, 0, 0); root.quaternion.identity(); root.scale.setScalar(1);
    this.mesh = null;
    root.traverse((o) => {
      if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false; }
      if (!o.isSkinnedMesh) return;
      this.mesh = o;
      // Three still requests a sort center for uncullable arms. Use the
      // GLB bound so the first draw doesn't skin every vertex on the CPU.
      if (!o.boundingSphere && o.geometry.boundingSphere) {
        o.boundingSphere = o.geometry.boundingSphere.clone();
        o.boundingSphere.radius *= 2; // Leave room for the animated reach.
      }
    });
    const clip = variant && fp.gltf.animations?.find((c) => c.name === variant);
    if (clip) {
      // First keyframe of each track straight onto the bones (no mixer: the pose must persist).
      for (const t of clip.tracks) {
        const dot = t.name.lastIndexOf('.');
        const node = root.getObjectByName(t.name.slice(0, dot)), prop = t.name.slice(dot + 1);
        if (node && node[prop]?.fromArray) node[prop].fromArray(t.values, 0);
      }
      root.updateMatrixWorld(true);
    }
    this.variant = clip ? variant : null;
    // Variant corrective morph (contact fix baked by build_rig.py), e.g. 'vgrip_fix' for 'grip_vgrip'.
    if (this.variant && this.mesh?.morphTargetDictionary) {
      const k = this.mesh.morphTargetDictionary[this.variant.replace('grip_', '') + '_fix'];
      if (k !== undefined) { this.mesh.morphTargetInfluences = this.mesh.morphTargetInfluences.slice(); this.mesh.morphTargetInfluences[k] = 1; }
    }
    if (fp.id === 'm24') {
      // Keep the wrist behind the knuckles and tuck the cuff below the
      // frame. Fit the cloned control before measuring its forearm chain.
      const hand = root.getObjectByName('IK_Hand_Cntrl_R');
      hand.position.set(0.122397, -0.027132, 0.765029);
      hand.quaternion.premultiply(new THREE.Quaternion(0.2260578, -0.0432766, -0.0830117, 0.9696051));
    }
    this.ik = { L: new ArmIK(root, 'L', shoulderOffset), R: new ArmIK(root, 'R') };
    this.homeL = null;
    // WeaponRoot-space shift of the support hand from its authored hold, so it stays on its grip when the gun is
    // drawn larger than the arms (ViewModel gunScale). Folded into homeL; null = authored hold.
    this.bias = null;
    // The arms' resting offset in WeaponRoot space (ViewModel gunScale: scaled down about the firing grip). homeL is
    // stored in WeaponRoot space including it, so only the dynamic part of object.position (adsHandsDrop) is added.
    this.base = new THREE.Vector3();
    // Finger chains (ccransh rig): index .005-.007, middle .009-.011, ring .013-.015, pinky .017-.019, thumb .021-.022.
    // Curl is mostly about each bone's local z (negative = curl in).
    this.fingers = {};
    for (const side of ['L', 'R']) {
      const g = (i) => {
        const name = `Bone_${side}.${String(i).padStart(3, '0')}`;
        // GLTFLoader sanitizes the Blender names for animation binding (Bone_L.005 → Bone_L005).
        return root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)) || root.getObjectByName(name);
      };
      const chain = (a) => [g(a), g(a + 1), g(a + 2)].filter(Boolean).map((b) => ({ b, q: b.quaternion.clone() }));
      this.fingers[side] = { index: chain(5), others: [...chain(9), ...chain(13), ...chain(17)], thumb: chain(20) };
      // Ease the raised index knuckle clear of the model. The first joint
      // bends back in gloveRest to keep the fingertip in its original pose.
      if (side === 'R' && (fp.id === 'p226' || fp.id === 'm1911')) {
        const bend = THREE.MathUtils.degToRad(fp.id === 'p226' ? 1.5 : 2.5);
        g(4).rotateX(bend).rotateZ(bend);
      }
      // Correct the cloned rest rotations once. All finger motion, including
      // releasing the carry pose, then returns to the same fitted silhouette.
      const rest = gloveRest[fp.id]?.[side];
      if (rest) for (const [digit, angles] of Object.entries(rest)) {
        const rad = Math.PI / 180;
        const joints = this.fingers[side][digit];
        for (let k = 0; k < angles.length && k < joints.length * 3; k += 3) {
          const { b, q } = joints[k / 3];
          q.multiply(_q.setFromEuler(new THREE.Euler(angles[k] * rad, angles[k + 1] * rad, angles[k + 2] * rad)));
          b.quaternion.copy(q);
        }
      }
    }
  }

  /**
   * Finger layer over the authored hold (radians): index > 0 lifts the index finger straight (trigger discipline),
   * curl > 0 closes the other fingers (grabbing a magazine), < 0 opens them; thumb > 0 closes the thumb.
   */
  setFingers(side, index = 0, curl = 0, thumb = 0) {
    const f = this.fingers[side]; if (!f) return;
    const i = Math.round(index * 1000), c = Math.round(curl * 1000), t = Math.round(thumb * 1000);
    if (i !== f.i) { poseFingers(f.index, index, _indexWeights, _v.set(0, 0, 1)); f.i = i; }
    if (c !== f.c) { poseFingers(f.others, -curl, _curlWeights, _v.set(0, 0, 1)); f.c = c; }
    // Thumb (.020 metacarpal, .021, .022): it bends about its local x (the fingers curl about z).
    const ax = window.__vmThumbAxis || 'x';
    if (t !== f.t || ax !== f.axis) {
      poseFingers(f.thumb, -thumb, _thumbWeights, _v.set(ax === 'x' ? 1 : 0, 0, ax === 'z' ? 1 : 0));
      f.t = t; f.axis = ax;
    }
  }

  /** Cache the left hand control's authored transform in WeaponRoot space. */
  captureHome(weaponRoot) {
    const ik = this.ik.L; if (!ik.ok) return;
    ik.reset();
    ik.ctrl.updateWorldMatrix(true, false);
    const inv = new THREE.Matrix4().copy(weaponRoot.matrixWorld).invert();
    const m = new THREE.Matrix4().multiplyMatrices(inv, ik.ctrl.matrixWorld);
    this.homeL = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
    m.decompose(this.homeL.p, this.homeL.q, this.homeL.s);
    this.homeL.p.sub(this.object.position).add(this.base); // less the arms' dynamic offset (ViewModel adsHandsDrop)
    if (this.bias) this.homeL.p.add(this.bias);
  }

  /** Left hand at home + offset (WeaponRoot space) with optional extra rotation; null = authored pose. */
  setLeft(weaponRoot, offset, rotQ = null, poleWorld = null, poleK = 0) {
    const ik = this.ik.L; if (!ik.ok) return;
    if (!offset && !rotQ && !(poleWorld && poleK > 0) && !this.bias) { ik.reset(); return; }
    if (!this.homeL) this.captureHome(weaponRoot);
    weaponRoot.updateWorldMatrix(true, false);
    const p = _targetP.copy(this.homeL.p).add(this.object.position).sub(this.base); if (offset) p.add(offset);
    const q = _targetQ.copy(this.homeL.q); if (rotQ) q.premultiply(rotQ);
    p.applyMatrix4(weaponRoot.matrixWorld);
    weaponRoot.matrixWorld.decompose(_v, _q, _v2);
    q.premultiply(_q);
    ik.solve(p, q, poleWorld, poleK);
  }

  /**
   * Left hand control to an absolute WeaponRoot-space transform. poleWorld (optional): world-space point the
   * elbow bends toward, blended over the authored bend plane by poleK.
   */
  setLeftAbs(weaponRoot, p, q, poleWorld = null, poleK = 0, shoulder = null) {
    const ik = this.ik.L; if (!ik.ok) return;
    weaponRoot.updateWorldMatrix(true, false);
    weaponRoot.matrixWorld.decompose(_v, _q, _v2);
    ik.solve(_targetP.copy(p).applyMatrix4(weaponRoot.matrixWorld), _targetQ.copy(q).premultiply(_q), poleWorld, poleK, shoulder);
  }

  get leftHand() { return this.ik.L.hand; }
}
