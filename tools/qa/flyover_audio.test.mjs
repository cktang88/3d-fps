import assert from 'node:assert/strict';
import test from 'node:test';
import { LineCurve3, Vector3 } from 'three';
import { Flyover } from '../../src/world/ambience/Flyover.js';

test('a flyover recovers its voice once and stops it even if audio suspends again', () => {
  let state = 'interrupted', starts = 0, updates = 0, stops = 0;
  const audio = {
    vehicle(kind) {
      assert.equal(kind, 'jet');
      if (state !== 'running') return null;
      starts++;
      return { set() { updates++; }, stop() { stops++; } };
    },
  };
  const flight = Object.assign(Object.create(Flyover.prototype), {
    amb: { audio }, time: 0, jets: [], heli: { group: {} },
    _path: () => new LineCurve3(new Vector3(), new Vector3(230, 0, 0)),
  });
  flight.start('jet');
  assert.equal(flight.active.voice, null);
  state = 'running';
  flight.update(0.1);
  flight.update(0.1);
  assert.equal(starts, 1);
  assert.equal(updates, 2);
  assert.equal(stops, 0);

  state = 'suspended';
  flight.update(1);
  assert.equal(flight.active, null);
  assert.equal(stops, 1);
});
