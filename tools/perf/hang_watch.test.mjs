import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import { FrameStalls } from '../../src/render/FrameStalls.js';

test('a blocked live frame reports its last stage without waiting for another callback', t => {
  let now = 0, check, worker;
  const saved = [];
  const self = { postMessage: record => saved.push(record) };
  const script = readFileSync(new URL('../../src/render/HangWorker.js', import.meta.url), 'utf8');
  // Running synchronously also exercises a browser without storage access.
  runInNewContext(script, { self, performance: { now: () => now }, setInterval: fn => { check = fn; } });
  class FakeWorker {
    constructor() { worker = this; }
    postMessage(data) { self.onmessage({ data }); }
  }
  const browser = { window: new EventTarget(), document: new EventTarget(), Worker: FakeWorker };
  for (const [key, value] of Object.entries(browser)) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, key);
    t.after(() => prev ? Object.defineProperty(globalThis, key, prev) : delete globalThis[key]);
    globalThis[key] = value;
  }
  t.mock.method(performance, 'now', () => now);
  const info = { programs: [1], render: { calls: 110, triangles: 347 }, memory: { textures: 19, geometries: 87 } };
  const game = { frame: 12, started: true, renderer: { internalSize: { w: 400, h: 300 }, renderer: { info } } };
  const timing = new FrameStalls(game);
  const phases = ['simulation', 'worldPhysics', 'cameraAndEffects', 'render', 'waitingForFrame'];
  for (const [i, phase] of phases.entries()) {
    timing.begin(); game.frame++;
    if (i >= 1) timing.stage('navigation');
    if (i >= 2) timing.stage('worldPhysics');
    if (i >= 3) timing.render();
    if (i >= 4) timing.finish();
    now += 4999; check(); assert.equal(saved.length, i);
    now++; check(); now += 20000; check();
    assert.equal(saved.length, i + 1);
    assert.equal(saved[i].phase, phase);
    assert.equal(saved[i].frame, game.frame);
    assert.equal(saved[i].counters.textures, 19);
    assert.equal(saved[i].counters.calls, 110);
    assert(!JSON.stringify(saved[i]).includes('settings'));
    worker.onmessage({ data: saved[i] });
    timing.reset();
    const response = saved.pop();
    assert.equal(response.response, 'reset');
    assert.equal(response.responseAfterMs, 25000);
    assert.equal(response.at, saved[i].at);
    worker.onmessage({ data: response });
  }
  timing.newMatch();
  assert.equal(timing.report().lastUnresponsiveFrame.phase, 'waitingForFrame');
  for (const reset of [() => window.dispatchEvent(new Event('pagehide')),
    () => document.dispatchEvent(new Event('freeze')), () => { game.paused = true; timing.begin(); }]) {
    timing.begin(); timing.render(); reset();
    now += 10000; check();
    assert.equal(saved.length, 5);
  }
});

test('only the original worker can mark its stalled frame responsive, preserving newer reports', () => {
  let record, writes = 0;
  const script = readFileSync(new URL('../../src/render/HangWorker.js', import.meta.url), 'utf8');
  // Synchronous IDB stand-in. One shared store, independent pages and clocks.
  const store = {
    put(value) { writes++; record = structuredClone(value); },
    get() { return { result: record, set onsuccess(f) { f(); } }; },
    delete() { record = undefined; },
  };
  const db = { objectStoreNames: { contains: () => true },
    transaction: () => ({ objectStore: () => store }), close() {} };
  const indexedDB = { open: () => ({ result: db, set onsuccess(f) { f(); } }) };
  function page() {
    let now = 0, check;
    const messages = [], self = { postMessage: data => messages.push(data) };
    runInNewContext(script, { self, indexedDB, performance: { now: () => now },
      setInterval: fn => { check = fn; } });
    return { messages, send(data) { self.onmessage({ data }); }, advance(ms) { now += ms; check(); } };
  }
  const a = page();
  a.send(83); a.advance(5200);
  const first = record;
  assert.equal(first.phase, 'render');
  const b = page();
  assert.equal(b.messages[0].at, first.at);
  b.send(200);
  assert.equal(writes, 1, 'reopening must not count as a response');
  a.advance(1600); a.send({ calls: 2 });
  assert.equal(writes, 1, 'counters alone cannot confirm a response');
  a.send(84); a.send(88);
  assert.equal(writes, 2);
  assert.equal(record.responseAfterMs, 6800);
  assert.equal(record.response, 'progress');
  assert.equal(record.at, first.at);
  assert.equal(record.observedGapMs, 5200);
  assert.equal(a.messages.length, 2);
  a.advance(5300); b.advance(5500);
  assert.equal(record.frame, 25);
  a.send(89);
  assert.equal(record.frame, 25);
  assert.equal(record.response, undefined);
  b.send(-1);
  assert.equal(page().messages[0].response, 'reset');
  assert.equal(writes, 5);
});
