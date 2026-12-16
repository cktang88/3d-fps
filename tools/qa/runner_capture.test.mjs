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

test('a shader failure invalidates the capture and evicts the page, with context loss taking priority', async () => {
  const shader = '[error] THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false\nFragment shader is not compiled.';
  for (const kind of ['warning', 'shader', 'lost']) {
    let closed = false;
    const page = { async evaluate() {}, async close() { closed = true; } };
    const warm = new Map([[0, { page }]]), current = new Map([[0, page]]);
    const ctx = createContext({
      path, RES: '.', fs: { mkdirSync() {} }, warm, current, needsFreshPage: () => false,
      getPage(worker, job, build, result) {
        result.logs.push(kind === 'warning' ? '[warning] THREE.WebGLProgram: shader info' : shader);
        if (kind === 'lost') result.contextLost = 'mock driver reset';
        return page;
      },
    });
    const run = runInContext('(' + jobSource + ')', ctx);
    const result = await run({ id: 'mock', match: false, views: [] }, { ok: true });
    if (kind === 'lost') assert.match(result.error, /^WEBGL CONTEXT LOST/);
    else assert.equal(result.error, kind === 'warning' ? undefined : shader);
    assert.equal(closed, kind !== 'warning');
    assert.equal(warm.has(0), !closed);
    assert.equal(current.has(0), !closed);
  }
});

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

test('menu views wait for Play before posing, simulating or capturing the first live frame', async () => {
  for (const name of ['ab_boot_tdm', 'core', 'g_hud_ui', 'failed']) {
    const suite = name === 'failed' ? 'core' : name;
    const job = JSON.parse(await readFile(new URL('./suites/' + suite + '.json', import.meta.url)));
    const view = job.views.find(v => v.name === (suite === 'g_hud_ui' ? 'g06_hud_live' : 'b1_spawn'));
    const calls = [];
    const game = {
      paused: true, frame: 0, menu: { close() {} }, input: { down: new Set() },
      renderer: { renderer: { info: { render: {}, memory: {} } } },
      async startMatch(mode) {
        calls.push(mode);
        await new Promise(setImmediate);
        if (name === 'failed') throw Error('launch failed');
        calls.push(this.paused ? 'ready' : 'unpaused');
      },
      update() { this.frame++; if (!ctx.__qaSkipRender) calls.push('draw'); },
    };
    const page = {
      evaluate: async (fn, arg) => fn(arg),
      async screenshot() { calls.push('shot'); },
      async close() {},
    };
    const ctx = createContext({
      __game: game, document: { hidden: false }, getPage: () => page, path, RES: '.', fs: { mkdirSync() {} },
      warm: new Map(), current: new Map(), needsFreshPage: () => false, console, performance,
      __qa: { god() {}, place() { calls.push('place'); }, sim() { calls.push('sim'); } },
      requestAnimationFrame: done => queueMicrotask(() => { game.update(); done(); }),
    });
    ctx.window = ctx;
    const run = runInContext('(' + jobSource + ')', ctx);
    const result = await run({ id: 'mock', match: job.match, views: [{ ...view, read: '__game.paused' }] }, { ok: true });
    if (name === 'failed') {
      assert.equal(result.error, 'launch failed');
      assert.deepEqual(calls, ['tdm']);
    } else {
      assert.equal(result.error, undefined);
      assert.equal(result.data[view.name], false);
      assert.deepEqual(calls, ['tdm', 'ready', ...(suite === 'g_hud_ui' ? ['place', 'sim'] : []), 'draw', 'shot']);
    }
  }
});

test('retakes rebuild immediately after a source edit and never reuse failed builds', async () => {
  const source = runner.match(/^async function freshBuild\([\s\S]+?^}/m)[0];
  let clock = 1000, editedAt = 0, fail = false, builds = 0;
  const ctx = createContext({
    Date: { now: () => clock }, log() {},
    sourcesChangedSince: stamp => editedAt > stamp,
    build() {
      builds++;
      const stamp = String(clock);
      clock += 500;
      return { stamp, ok: !fail, ms: 500 };
    },
  });
  const fresh = runInContext('let buildInfo=null, buildAt=0, building=null; (' + source + ')', ctx);
  const [a,b] = await Promise.all([fresh(),fresh()]);
  assert.equal(a,b);
  assert.equal(builds,1);
  editedAt = clock - 200;
  const c = await fresh();
  assert.notEqual(a,c);
  assert.equal(c,await fresh());
  clock += 1000;
  editedAt = clock;
  fail = true;
  assert.equal((await fresh()).ok,false);
  fail = false;
  assert.equal((await fresh()).ok,true);
  assert.equal(builds,4);
  clock += 300001;
  await fresh();
  assert.equal(builds,5);
});
