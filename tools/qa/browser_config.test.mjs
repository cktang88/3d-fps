import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { browserConfig, needsFreshPage, seedPage } from './browser_config.mjs';

test('native QA keeps desktop graphics defaults and pacing even with Xvfb installed', () => {
  const config = browserConfig({ QA_BACKEND: 'native' }, true);
  assert.equal(config.backend, 'native');
  assert.equal(config.headless, false);
  assert.equal(config.paced, true);
  assert.deepEqual(config.ignoreDefaultArgs, ['--enable-unsafe-swiftshader']);
  assert.doesNotMatch(config.args.join(' '), /angle|gpu|swiftshader|vsync|frame-rate/);
  const mesa = browserConfig({}, true);
  assert.equal(mesa.backend, 'llvmpipe');
  assert.ok(mesa.args.includes('--use-angle=gl') && mesa.args.includes('--disable-gpu-vsync'));
  assert.equal(browserConfig({}, false).backend, 'swiftshader');
  const soft = browserConfig({ QA_BACKEND: 'swiftshader', QA_PACED: '1' }, true);
  assert.ok(soft.headless && soft.paced && soft.args.includes('--use-angle=swiftshader'));
  assert.doesNotMatch(soft.args.join(' '), /vsync|frame-rate/);
});

test('the Low profile owns its context and seeds settings before the game loads', async () => {
  const low = JSON.parse(await readFile(new URL('./suites/perf_first_use_low.json', import.meta.url)));
  assert.equal(needsFreshPage(low), true);
  assert.equal(needsFreshPage({ lofi: true }), true);
  assert.equal(needsFreshPage({ map: "saffron" }), true);
  assert.equal(needsFreshPage({ fresh: true }), true);
  assert.equal(needsFreshPage({}), false);
  const init = async job => {
    const ctx = { window: {}, localStorage: { setItem(k, value) {
      assert.equal(k, 'ironline.settings');
      ctx.settings = JSON.parse(value);
    } } };
    await seedPage({ addInitScript(fn, arg) { runInNewContext('(' + fn + ')(arg)', { ...ctx, arg }); } }, job);
    return ctx;
  };
  const fixture = await init(low);
  assert.deepEqual(fixture.settings, low.bootSettings);
  assert.equal(fixture.settings.upscaling, 'performance');
  assert.equal(fixture.window.__qaSkipRender, true);
  const lofi = await init({ lofi: true });
  assert.equal(lofi.settings.upscaling, 'off');
  assert.equal(lofi.settings.renderScale, 0.5);
  assert.equal(lofi.window.__qaSkipRender, undefined);
  assert.equal((await init({})).settings, undefined);
});

test('a failed concurrent browser launch leaves the next QA job able to retry', async () => {
  const runner = await readFile(new URL('./runner.mjs', import.meta.url), 'utf8');
  const source = runner.match(/^async function ensureBrowser\([\s\S]+?^}/m)[0];
  const mock = { on() {}, isConnected: () => true };
  let attempts = 0;
  const ensure = runInNewContext('(' + source + ')', {
    browser: null, launching: null, warm: new Map(), launchOpts: {},
    chromium: { async launch() { if (!attempts++) throw Error('display unavailable'); return mock; } },
  });
  await Promise.all([ensure(), ensure()].map(p => assert.rejects(p, /display unavailable/)));
  assert.equal(attempts, 1);
  assert.deepEqual(await Promise.all([ensure(), ensure()]), [mock, mock]);
  assert.equal(await ensure(), mock);
  assert.equal(attempts, 2);
});

test('an early navigation or graphics failure releases the isolated page and preserves the reason', async () => {
  const runner = await readFile(new URL('./runner.mjs', import.meta.url), 'utf8');
  const source = runner.slice(runner.indexOf('async function getPage('), runner.indexOf('async function runJob('));
  const warm = new Map(), current = new Map(), closed = [];
  const message = 'Failed to load: renderer unavailable';
  for (const failure of ['navigation', 'startup']) {
    const page = {
      setDefaultTimeout() {}, on() {}, async addInitScript() {},
      async goto() { if (failure === 'navigation') throw Error('navigation failed'); },
      async waitForFunction(fn) { assert.equal(fn(), true); },
      async evaluate(fn) { return fn(); },
      async close() { closed.push(failure); },
    };
    const getPage = runInNewContext(source + '\ngetPage', {
      warm, current, seedPage, needsFreshPage, PORT: 5300, window: {},
      ensureBrowser: async () => ({ newPage: async () => page }),
      document: { querySelector: () => ({ textContent: message }) },
    });
    await assert.rejects(getPage(1, { bootSettings: {} }, {}, {}), { message: failure === 'navigation' ? 'navigation failed' : message });
    assert.equal(warm.size, 0);
    assert.equal(current.size, 0);
  }
  assert.deepEqual(closed, ['navigation', 'startup']);
});

test('late reset, close, creation or boot cannot replace the next worker page', async () => {
  const runner = await readFile(new URL('./runner.mjs', import.meta.url), 'utf8');
  const source = runner.slice(runner.indexOf('async function getPage('), runner.indexOf('async function bootPage('));
  for (const step of ['reset', 'close', 'create', 'boot']) {
    const warm = new Map(), current = new Map(), successor = {}, attempt = {};
    const pending = Promise.withResolvers(), waiting = Promise.withResolvers();
    const wait = () => { waiting.resolve(); return pending.promise; };
    let closed = 0;
    const created = { async close() { closed++; } };
    if (step === 'close' || step === 'reset') {
      const page = { evaluate: wait, close: wait, isClosed: () => false };
      warm.set(1, { W: 960, H: 540, page, sink: { result: { id: 'previous' } } });
      current.set(1, page);
    }
    const acquire = runInNewContext(source + '\ngetPage', {
      warm, current, needsFreshPage, bootPage: wait,
      ensureBrowser: async () => ({ newPage: step === 'create' ? wait : () => created }),
    });
    const late = acquire(1, { fresh: step === 'close' }, {}, {}, attempt);
    await waiting.promise;
    if (step === 'close') assert.equal(warm.get(1).sink.result, null);
    attempt.expired = true;
    warm.set(1, { page: successor });
    current.set(1, successor);
    pending.resolve(step === 'create' ? created : false);
    await assert.rejects(late, /expired/);
    assert.equal(current.get(1), successor);
    assert.equal(warm.get(1).page, successor);
    assert.equal(closed, Number(step === 'create' || step === 'boot'));
  }
});
