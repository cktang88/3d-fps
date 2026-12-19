import * as THREE from 'three';
import { GRIP_FITS } from './GripFitData.js';

// Hand contacts on the larger gun (FP_TUNE gunScale). The gloves and their holds are authored at true size around a
// true-size gun; drawn gunScale x larger, every grip, handguard and foregrip grows around the fingers (3-10 mm into
// the glove at 1.2x). Each hold is refitted once at build time: the hand control moves (mm in the gun's drawn frame)
// and turns (degrees, root axes, about the palm), and each finger opens or closes (degrees over its three joints).
// Fits per model and attachment layout: GripFitData.js, solved offline against the same glove-to-model surface
// measure the QA suite uses (tools/qa/glove_surface.mjs).
//   [dx, dy, dz, rx, ry, rz, index, middle, ring, pinky, thumb]

const DEG = Math.PI / 180, W = [0.8, 1, 0.7];
const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3();

export function gripFitKey(att) {
  return (att.underbarrel || '-') + (att.laser ? '+laser' : '');
}

export function findGripFit(modelKey, att) {
  const fits = globalThis.__vmGripFits?.[modelKey] ?? GRIP_FITS[modelKey]; // __vmGripFits: review overrides
  return fits ? fits[gripFitKey(att)] ?? fits['-'] ?? null : null;
}

/** Apply a hold refit ({ L, R } arrays, see above) to the rest pose of a freshly built FP rig. */
export function applyGripFit(rig, fit) {
  const fp = rig.fp, root = rig.root, unit = 1 / (rig.scale * 1000);
  for (const side of ['L', 'R']) {
    const f = fit?.[side], ik = fp.ik[side];
    if (!f || !ik.ok) continue;
    ik.reset();
    root.updateMatrixWorld(true);
    const toRoot = _m.copy(root.matrixWorld).invert();
    const palm = (name) => fp.object.getObjectByName(name).getWorldPosition(new THREE.Vector3()).applyMatrix4(toRoot);
    const C = palm('Hand_' + side).add(palm(THREE.PropertyBinding.sanitizeNodeName(`Bone_${side}.009`))).multiplyScalar(0.5);
    const P = new THREE.Vector3(), Q = new THREE.Quaternion();
    new THREE.Matrix4().multiplyMatrices(toRoot, ik.ctrl.matrixWorld).decompose(P, Q, _s);
    const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(f[3] * DEG, f[4] * DEG, f[5] * DEG));
    P.sub(C).applyQuaternion(turn).add(C).add(_p.set(f[0], f[1], f[2]).multiplyScalar(unit));
    Q.premultiply(turn);
    root.matrixWorld.decompose(_p, _q, _s);
    ik.solve(P.applyMatrix4(root.matrixWorld), Q.premultiply(_q));
    for (const r of ik.rest) { r.p.copy(r.b.position); r.q.copy(r.b.quaternion); }
    const { index, others, thumb } = fp.fingers[side];
    [index, others.slice(0, 3), others.slice(3, 6), others.slice(6, 9), thumb].forEach((chain, i) => {
      const c = f[6 + i];
      if (!c) return;
      chain.forEach((j, k) => {
        _q.setFromAxisAngle(i === 4 ? X : Z, c * DEG * W[k]);
        j.q.multiply(_q);
        j.b.quaternion.multiply(_q);
      });
    });
  }
}
