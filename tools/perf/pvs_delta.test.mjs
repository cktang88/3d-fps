import assert from 'node:assert/strict';
import test from 'node:test';
import { Pvs } from '../../src/render/Pvs.js';

test('visibility updates touch only changed targets across bytes, gaps and re-enable', () => {
  const position = { x: 0, y: 0, z: 0 };
  const pvs = new Pvs({ renderer: { camera: { position } } });
  const seen = [], chunk = {};
  const part = { setVisibleAt(i, visible) { seen.push([i, visible]); } };
  const targets = Array.from({ length: 10 }, (_, index) => ({ kind: 'prop', index, parts: [part] }));
  targets[7] = { kind: 'chunk', mesh: chunk };
  Object.assign(pvs, {
    grid: { x0: 0, z0: 0, size: 1, nx: 4, nz: 1, ny: 1, storey: 3 },
    cellRow: [0, 1, 2, -1], rows: Uint8Array.of(0x7e, 0, 0xfe, 2, 0xff, 0xfe), rowBytes: 2, targets,
  });
  function step(x, chunks, props) {
    seen.length = 0;
    position.x = x;
    pvs.update();
    assert.equal(chunk.visible, !chunks);
    assert.equal(pvs.stats.hiddenChunks, chunks);
    assert.equal(pvs.stats.hiddenProps, props);
    return seen;
  }
  pvs.enable();
  assert.equal(step(0, 1, 3).length, 9);
  assert.deepEqual(step(1, 0, 2), [[9, true]]);
  assert.deepEqual(step(2, 0, 1), [[0, true]]);
  assert.deepEqual(step(3, 0, 0), [[8, true]]);
  assert.deepEqual(step(0, 1, 3), [[0, false], [8, false], [9, false]]);
  assert.deepEqual(step(-1, 0, 0), [[0, true], [8, true], [9, true]]);
  pvs.disable();
  pvs.enable();
  assert.equal(step(1, 0, 2).length, 9);

  // On returning to the original cell, undo even a partially applied change.
  const write = part.setVisibleAt;
  part.setVisibleAt = () => { throw new Error('interrupted'); };
  position.x = 0;
  assert.throws(() => pvs.update(), /interrupted/);
  assert.equal(chunk.visible, false);
  part.setVisibleAt = write;
  assert.equal(step(1, 0, 2).length, 9);
});
