import { Vector3 } from 'three';

export const FFA_MIN_DISTANCE = 12;

// A narrow alcove may protect only part of the normal spawn square.
export const spawnJitter = pad => pad.jitter ?? 0.75;

// Offsetting a spawn within a protected bay can put the player beside a
// partition. Preserve authored yaw when it opens onto a path. Otherwise
// prefer the smallest turn that clears the view and both shoulders.
export function spawnView(physics, pos, yaw) {
  if (!physics?.raycast) return yaw;
  const eye = pos.clone(), dir = new Vector3();
  const depth = (angle, side, height) => {
    const x = Math.sin(angle), z = Math.cos(angle);
    eye.set(pos.x + z * side, pos.y + height, pos.z - x * side);
    return physics.raycast(eye, dir.set(-x, 0, -z), 6)?.distance ?? 6;
  };
  let best = yaw, high = -Infinity;
  for (let i = 0; i < 24; ++i) {
    const delta = Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 12;
    const angle = yaw + delta;
    const center = depth(angle, 0, 1.62);
    const clear = Math.min(center, depth(angle, -0.32, 1.1), depth(angle, 0.32, 1.1));
    if (i === 0 && clear >= 3.5) return yaw;
    const score = 2 * clear + center - 1.8 * Math.abs(delta);
    if (score > high) { high = score; best = angle; }
    if (high >= 18 - 1.8 * Math.abs(delta)) break;
  }
  return best;
}
