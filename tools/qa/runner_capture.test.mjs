// node --test tools/qa/runner_capture.test.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createContext, runInContext } from 'node:vm';

// Loading the entire runner starts the HTTP server and consumes pending jobs.
const runner = await readFile(new URL('./runner.mjs', import.meta.url), 'utf8');
const jobSource = runner.match(/^async function runJob\([\s\S]+?^}/m)[0];
const setup = await readFile(new URL('./suites/lib.js', import.meta.url), 'utf8');

test('screenshots hold the requested frame and restore updates even after a timeout', async () => {
  const draws = [];
  const game = {
    frame: 0, bots: [], settings: {}, input: { down: new Set() },
    renderer: { renderer: { info: { render: {}, memory: {} } } },
    update(dt) {
      this.frame++;
      if (!ctx.__qaSkipRender) draws.push([this.frame, dt]);
    },
  };
  const original = game.update;
  const page = {
    async evaluate(fn, arg) { return typeof fn === 'string' ? runInContext(fn, ctx) : fn(arg); },
    async screenshot({ path }) {
      const frame = game.frame;
      assert.equal(draws.at(-1)[0], frame);
      for (let i = 0; i < 120; i++) game.update(0.05);
      assert.equal(game.frame, frame, 'simulation advanced during compositor readback');
      if (path.endsWith('timeout.png')) throw new Error('simulated timeout');
    },
    async close() {},
  };
  const ctx = createContext({
    __game: game, document: { hidden: false }, getPage: () => page, path, RES: '.', fs: { mkdirSync() {} },
    warm: new Map(), current: new Map(), needsFreshPage: () => false, console, performance,
    // main.js queues its update before the runner's callback on every frame.
    requestAnimationFrame: done => queueMicrotask(() => { game.update(ctx.__qaFixedDt); done(); }),
  });
  ctx.window = ctx;
  const runJob = runInContext('(' + jobSource + ')', ctx);
  const run = views => runJob({ id: 'mock', setup, views, match: false }, { ok: true });
  const result = await run([
    { name: 'logic', frames: 1, shot: false },
    { name: 'ordinary', frames: 3, read: '__game.frame' },
    { name: 'flash', frames: 2, eval: '__qa.freezeAfterNext()' },
    { name: 'next', frames: 1, eval: '__qa.unfreeze()' },
  ]);
  assert.equal(result.error, undefined);
  assert.equal(result.data.ordinary, 4);
  assert.equal(result.shots.length, 3);
  assert.deepEqual(draws, [[4, 0.05], [5, 1e-4], [6, 0.05]]);
  assert.equal(game.update, original);
  const failed = await run([{ name: 'timeout', frames: 1 }]);
  assert.equal(failed.error, 'simulated timeout');
  assert.equal(game.update, original);
});
