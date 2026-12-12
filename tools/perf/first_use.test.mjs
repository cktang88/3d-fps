import test from 'node:test';
import assert from 'node:assert/strict';
import { compareFirstUse } from './first_use.mjs';

function replay(timed) {
  const frames = Array.from({ length: 48 }, (_, i) => ({
    i, hidden: false, setupMs: 1, updateMs: 2, gapMs: timed ? 999 : i, pose: { yaw: i },
    draws: 2, passCounts: { world: { calls: 2, tris: 8 } }, gpuTotalMs: timed ? 6 : undefined,
    gpuMs: timed ? { world: 5, viewmodel: 1 } : undefined,
  }));
  const windows = [0, 24].map(first => ({ first, last: first + 13,
    status: timed ? 'ok' : 'disabled', frames: 14, pending: 0, disjoint: 0 }));
  return { browser: { paced: true }, device: { visible: true }, data: { script: {
    frames, launchMs: 111, launch: { hidden: false, roster: ['a'] }, bots: 1, seed: 7, moveAt: 7, gpu: { available: true, windows },
  } } };
}

test('use the wait after each submission and keep GPU queries out of callback timing', () => {
  const a = replay(false), b = replay(true);
  b.data.script.frames[2].draws++;
  b.data.script.frames[2].passCounts.world.calls++;
  b.data.script.frames[3].passCounts.world.tris++;
  const { windows, peakGapMs, peakCallback } = compareFirstUse(a, b);
  assert.equal(peakGapMs, 47);
  assert.equal(peakCallback, 47);
  a.data.script.frames[0].gapMs = 101;
  assert.equal(compareFirstUse(a, b).peakCallback, 0);
  assert.deepEqual(windows[0], { first: 0, last: 6, callbackSpanMs: 49, updateMs: 14,
    longestGapMs: 7, gpuPassMs: { world: 35, viewmodel: 7 }, changedDraws: [2], changedTrianglesOnly: [3] });
  assert.deepEqual(windows.map(w => w.longestGapMs), [7, 14, 31, 38]);
});

test('reject interrupted, unmatched and incomplete replay pairs', () => {
  for (const alter of [
    s => s.frames[40].hidden = true,
    s => s.frames[4].draws++,
    s => s.frames[24].gpuTotalMs++,
    s => s.frames[0].objects = {},
    s => s.frames[0].particlePools = {},
    s => s.frames[10].bufferSubData = {},
    s => s.launch.roster[0] = 'b',
    s => s.frames[31].pose.yaw++,
    s => s.gpu.windows[1].disjoint++,
    s => s.gpu.windows[1].pending++,
    s => s.gpu.windows[0].status = 'unavailable',
    s => delete s.frames[0].gpuMs.world,
  ]) {
    const b = replay(true);
    alter(b.data.script);
    assert.throws(() => compareFirstUse(replay(false), b));
  }
  assert.throws(() => compareFirstUse(replay(true), replay(false)));
});

test('reject known snapshot mismatches and label legacy results', () => {
  const a = replay(false), b = replay(true);
  a.build = { stamp: 'abc' };
  assert.equal(compareFirstUse(a, b).snapshot, 'unverified');
  b.build = { stamp: 'abc' };
  assert.equal(compareFirstUse(a, b).snapshot, 'abc');
  b.build.stamp = 'xyz';
  assert.throws(() => compareFirstUse(a, b), /snapshots/);
});
