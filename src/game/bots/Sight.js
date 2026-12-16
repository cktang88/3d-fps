import { Vector3 } from 'three';

// Smoke changes visibility only. Sound propagation, path clearance,
// solid cover and spawn safety must keep using the permanent geometry.
export function canSee(game, eye, point) {
  return !game.smoke?.blocks(eye, point) && game.physics.lineOfSight(eye, point);
}

// Reports may be read between perception ticks. Test the observer's
// frozen sighting, never the unseen actor's live transform.
const eye = new Vector3(), torso = new Vector3();
export function reportObscured(game, observer, position) {
  if (!game.smoke || !position) return false;
  torso.copy(position).y += 1.3;
  return game.smoke.blocks(observer._eyeAt(eye), torso);
}
