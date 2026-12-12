// From repo root: node --import ./tools/perf/player_counts.mjs tools/qa/building_traversal.mjs 30 60 120 240
// Also works with tools/qa/stance_clearance.mjs or tools/qa/eye_clearance.mjs.
// Count calls in this process only. These probes are unsuitable for timings.
import { createHash } from 'node:crypto';
import { Player } from '../../src/game/Player.js';
import { FPCamera } from '../../src/game/FPCamera.js';

const counts = { updates: 0, untargetedMoves: 0, cameras: 0 };
const hash = createHash('sha256'), state = new Float64Array(20);
const bytes = new Uint8Array(state.buffer);
const update = Player.prototype.update;
const seen = new WeakSet();
Player.prototype.update = function (...args) {
  const k = this.kcc;
  if (!seen.has(k)) {
    seen.add(k);
    for (const name of ['computeColliderMovement', 'computedMovement', 'computedGrounded',
      'numComputedCollisions', 'computedCollision']) {
      const original = k[name];
      counts[name] ??= 0;
      k[name] = function (...args) {
        counts[name]++;
        const result = original.apply(this, args);
        if (name === 'computedMovement' && result !== args[0]) counts.untargetedMoves++;
        return result;
      };
    }
  }
  counts.updates++;
  return update.apply(this, args);
};

// The shipped traversal fixtures draw the camera after Physics.step.
const camera = FPCamera.prototype.update;
FPCamera.prototype.update = function (dt, p, ...args) {
  const result = camera.call(this, dt, p, ...args);
  state.set([...p.position, ...p.velocity, p.stepOffset, p.noise, p.stepCycle, p.height,
    p.eyeHeight.x, p.eyeHeight.v, p.grounded, p.wasGrounded, ...this.camera.position, p.lean, p.time, p.airTime]);
  hash.update(bytes).update(JSON.stringify(p.phys._trace.at(-1).kcc));
  counts.cameras++;
  return result;
};
process.on('exit', code => {
  if (!code) console.log(JSON.stringify({ ...counts, sha256: counts.cameras ? hash.digest('hex') : null }));
});
