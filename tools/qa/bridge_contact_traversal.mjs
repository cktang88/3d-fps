import assert from 'node:assert/strict';
import { bridgeContact } from './bridge_contact.mjs';

// Arrival alone misses a pass through the player. Check the standing bodies,
// animated eye clearance, free player movement and the return to normal steering.
for (const hz of [30, 60, 120]) {
  for (const stopZ of [-1, 0]) {
    const label = `${hz} Hz, leader stopping at z=${stopZ}`;
    const run = bridgeContact({ hz, stopZ });
    const [leader, follower] = run.arrived;
    assert.ok(follower != null && follower < 5, label + ' parked peer blocked the crossing');
    assert.ok(leader != null && leader < 8, label + ' leader never arrived');
    if (stopZ === 0) assert.ok(run.press != null && leader > run.press, label + ' did not wait for the player to leave');
    assert.ok(run.closestBody.gap >= -0.005 && run.peerGap >= -0.005, label + ' body overlap');
    assert.ok(run.closestEye.gap >= 0.05 && run.flagsRestored, label + ' camera or steering failed');
  }
  // At 1.2 s the leading bot can see the step early enough to brake.
  const crossing = bridgeContact({ hz, stepAt: 1.2 });
  assert(crossing.closestBody.gap >= 0 && crossing.closestEye.gap >= 0.05, hz + ' Hz missed the sidestep');
  assert(crossing.arrived.every(t => t != null && t < 8), hz + ' Hz failed to resume after braking');
  // A step just as the bot reaches the side of the player used to
  // put the animated torso over the camera after the player stopped.
  const close = bridgeContact({ hz, stepAt: 1.42 });
  assert(close.closestBody.gap >= -0.005 && close.closestEye.gap >= 0.05, hz + ' Hz close pass');
  assert(close.release != null && close.finalPlayer[0] - close.initial[0][0] >= 0.3, hz + ' Hz step blocked');
  assert(close.arrived.every(t => t != null && t < 8) && close.flagsRestored, hz + ' Hz close pass stalled');
  // Deliberately walk into a passing bot. Body contact is still possible,
  // but neither actor may get stuck and the step must remain under player control.
  const early = bridgeContact({ hz, stepAt: 1.4 });
  assert(early.release != null && early.finalPlayer[0] - early.initial[0][0] >= 0.3, hz + ' Hz step blocked');
  assert(early.arrived.every(t => t != null && t < 8) && early.flagsRestored, hz + ' Hz sidestep stalled');
  for (const standing of [true, false]) {
    for (const third of [false, true]) {
      const label = `${hz} Hz, ${standing ? 'standing' : 'moving'}, ${third ? 3 : 2} bots`;
      const run = bridgeContact({ hz, standing, third });
      assert.ok(run.arrived.every(t => t != null && t < 8), `${label} late arrival ${JSON.stringify(run.arrived)}`);
      assert.ok(run.closestBody.gap >= -0.005, `${label} player overlap at ${run.closestBody.t}s`);
      assert.ok(run.peerGap >= -0.005, `${label} bots overlapped`);
      assert.ok(run.closestEye.gap >= 0.05, `${label} animated body at camera at ${run.closestEye.t}s`);
      assert.ok(run.flagsRestored, `${label} crowd steering leaked`);
      assert.ok(run.grounded && run.idleDrift < 0.005, `${label} player pushed off position`);
      if (!standing) {
        assert.ok(run.release != null && run.finalPlayer[0] - run.initial[0][0] >= 0.3, `${label} sidestep blocked`);
      }
    }
  }
}

// Sidestep before the pass, just behind the leader and toward a follower after reversing.
for (const direction of [-1, 1]) for (const [stepAt, third] of [[1.55, false], [1.68, false], [2.25, true]]) {
  const challenge = { seed: 2029, direction, x: 34.5 - direction * 0.08, delay: 1.1, stride: 0.31, reverse: third };
  const run = bridgeContact({ hz: 50, third, stepAt, challenge });
  const label = '50 Hz late step ' + direction + ' at ' + stepAt;
  assert(run.closestBody.gap >= -0.005 && run.peerGap >= -0.005, label + ' overlap');
  assert(run.arrived.every(t => t != null && t < 8) && run.flagsRestored, label + ' failed to resume');
  assert(run.grounded && run.closestEye.gap >= 0.05, label + ' camera blocked');
  const shift = (run.finalPlayer[0] - run.initial[0][0]) * direction;
  assert(run.release != null && (third ? shift < 0 : shift >= 0.31), label + ' blocked player');
  assert(run.maxBotStep < 0.16, label + ' displaced bot too far');
}

// Preserve passing room when the player is moving diagonally or from the far rail.
for (const [stepAt, x, forward] of [[1.6, 34.42, -1], [1.54, 33.95, 0]]) {
  const challenge = { seed: 2029, x, forward, delay: 1.1, stride: 0.31 };
  const run = bridgeContact({ hz: 60, stepAt, challenge });
  assert(run.closestBody.gap >= -0.005 && run.peerGap >= -0.005, 'late lane change at ' + stepAt);
  assert(run.release != null && run.arrived.every(t => t != null && t < 8) && run.flagsRestored);
}

// A late sidestep from the far rail used to shove the bot backwards
// at over 11 m/s. Releasing early can leave the player over the centre
// line while the bot is still changing lanes.
for (const [hz, stepAt, x, stride] of [
  [120, 177 / 120, 33.95, 0.31], [240, 356 / 240, 33.95, 0.31],
  [60, 1.53, 34.18, 0.14], [240, 1.47, 33.915, 0.22],
  // A longer step hits the forecast cap before the bot can change lanes.
  [120, 1.47, 33.875, 0.62], [240, 1.47, 33.875, 0.62],
]) {
  const challenge = { seed: 2029, direction: 1, x, delay: 1.1, stride };
  const run = bridgeContact({ hz, stepAt, challenge });
  const label = hz + ' Hz far rail at ' + stepAt + ' from x=' + x;
  assert(run.maxBotStep * hz < 8, label + ' crowd displaced bot too far');
  assert(run.closestBody.gap >= -0.005 && run.peerGap >= -0.005, label + ' overlap');
  assert(run.grounded && run.closestEye.gap >= 0.05, label + ' camera blocked');
  assert(run.release != null && run.finalPlayer[0] - run.initial[0][0] >= stride, label + ' step blocked');
  assert(run.arrived.every(t => t != null && t < 8) && run.flagsRestored, label + ' failed to resume');
}
