import { Quaternion, Vector3 } from 'three';
import { phase } from './ReloadChoreo.js';

// Local rotation vectors in radians, fitted to the skinned fingertips and the short
// prop. Each row runs from knuckle to tip, starting with the thumb, then index to pinky.
const grip = [
  [-0.011, 0.118, 0.224], [0.022, 0.045, 0.581], [-0.291, 0.003, -0.278],
  [-0.020, -1.218, 0.510], [-0.213, -0.092, 0.543], [-0.197, 0.032, -0.319],
  [-0.782, -0.808, -0.182], [-0.587, -0.094, 0.720], [-0.067, -0.059, 0.478],
  [-0.174, -0.140, -0.224], [-0.168, 0.011, 0.273], [-0.052, -0.009, 0.550],
  [-0.305, -0.146, 0.039], [-0.139, -0.138, -0.246], [0.171, -0.050, 0.064],
].map((v) => {
  const axis = new Vector3(...v);
  const angle = axis.length();
  return new Quaternion().setFromAxisAngle(axis.normalize(), angle);
});
const delta = new Quaternion();

function pose(chain, offset, weight) {
  for (let i = 0; i < chain.length; i++) {
    const { b, q } = chain[i];
    b.quaternion.copy(q).multiply(delta.identity().slerp(grip[offset + i], weight));
  }
}

export function applyShellGrip(rig, w) {
  const u = w.state === 'reload' ? w.stateTime / w.stateDur : 0;
  const hold = phase(u, [0.08, 0.22]) * (1 - phase(u, [0.74, 0.93]));
  // Restore the authored grip on interruption too, even if the cached curl is unchanged.
  if (!hold && !rig.shellGripActive) return;
  const f = rig.fp.fingers.L;
  pose(f.thumb, 0, hold);
  pose(f.index, 3, hold);
  pose(f.others, 6, hold);
  rig.shellGripActive = hold > 0;
}
