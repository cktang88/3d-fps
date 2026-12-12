import { Quaternion, Vector3 } from 'three';
import { phase } from './ReloadChoreo.js';

// Local rotation vectors in radians, one row per digit from knuckle to tip.
// The thumb comes first, then index to pinky.
function rotation(v) {
  const axis = new Vector3(...v);
  const angle = axis.length();
  return new Quaternion().setFromAxisAngle(axis.normalize(), angle);
}

// Fit only the open thumb, index and middle fingers on the moving mesh.
// The other fingers and the palm keep their original contacts.
const rest = [
  [-0.0444, 0.0230, -0.0651], [0.7373, -0.6157, -0.0710], [0.7464, -0.0705, 0.9614],
  [0, 0, 0], [0.6165, -0.1483, 0.3247], [-0.1986, -0.1531, 0.0153],
  [0, 0, 0], [-0.4535, 0.0028, 0.6594], [-0.5819, -0.1221, 0.3467],
].map(rotation);

// The carried prop uses the original, independent pose.
const grip = [
  [-0.011, 0.118, 0.224], [0.022, 0.045, 0.581], [-0.291, 0.003, -0.278],
  [-0.020, -1.218, 0.510], [-0.213, -0.092, 0.543], [-0.197, 0.032, -0.319],
  [-0.782, -0.808, -0.182], [-0.587, -0.094, 0.720], [-0.067, -0.059, 0.478],
  [-0.174, -0.140, -0.224], [-0.168, 0.011, 0.273], [-0.052, -0.009, 0.550],
  [-0.305, -0.146, 0.039], [-0.139, -0.138, -0.246], [0.171, -0.050, 0.064],
].map(rotation);
const identity = new Quaternion();
const delta = new Quaternion();

function pose(chain, offset, weight) {
  for (let i = 0; i < chain.length; i++) {
    const { b, q } = chain[i];
    delta.copy(rest[offset + i] ?? identity).slerp(grip[offset + i], weight);
    b.quaternion.copy(q).multiply(delta);
  }
}

export function applyShellGrip(rig, w) {
  const u = w.state === 'reload' ? w.stateTime / w.stateDur : 0;
  const hold = phase(u, [0.08, 0.22]) * (1 - phase(u, [0.74, 0.93]));
  const f = rig.fp.fingers.L;
  // On a slot change setFingers can still be clearing the previous curl.
  // Cache the pose only once that layer settles, including on interruption.
  const settled = !(f.i || f.c || f.t);
  if (settled && rig.shellHold === hold) return;
  pose(f.thumb, 0, hold);
  pose(f.index, 3, hold);
  pose(f.others, 6, hold);
  rig.shellHold = settled ? hold : undefined;
}
