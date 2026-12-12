import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

// Exercise the actual queue loop without starting a server or taking work from another runner.
const source = (await readFile(new URL('./runner.mjs', import.meta.url), 'utf8'))
  .match(/^async function worker\([\s\S]+?^}/m)[0];

for (const failure of ['blocked session', 'late liveness', 'late capture']) {
  test('QA timeout protects later jobs after ' + failure, async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const first = Promise.withResolvers(), pending = Promise.withResolvers();
    const current = new Map(), warm = new Map(), results = [], closed = [];
    let count = 0;
    const worker = runInNewContext('(' + source + ')', {
      path, current, warm, setTimeout, clearTimeout, backend: 'mock', paced: true,
      REQ: 'queue', RUN: 'running', RES: 'results', shuttingDown: false,
      log() {}, freshBuild: async () => ({}),
      claim: () => ++count + '.json',
      fs: {
        readFileSync: () => JSON.stringify({ id: String(count), timeoutS: count === 1 ? 1 : 300, noExtend: true }),
        mkdirSync() {}, unlinkSync() {},
        writeFileSync(file, text) { if (file.endsWith('result.json')) results.push(JSON.parse(text)); },
      },
      runJob(job, build, n) {
        const page = {
          context: () => ({ newCDPSession: () => pending.promise }),
          async close() { closed.push(job.id); },
        };
        current.set(n, page);
        warm.set(n, { page, sink: { result: { id: job.id } } });
        return job.id === '1' ? first.promise : new Promise(() => {});
      },
      probeLiveness: async () => failure === 'late liveness' ? pending.promise : { alive: false },
    });
    void worker(1);
    await flush();
    t.mock.timers.tick(1000);
    await flush();
    if (failure === 'blocked session') {
      t.mock.timers.tick(30000);
      await flush();
      assert.deepEqual(closed, ['1']);
      assert.match(results[0].hangStack, /CDP diagnostics exceeded/);
    } else {
      first.resolve({ id: '1' });
      await flush();
      pending.resolve({ alive: false, async detach() {} });
      await flush();
      t.mock.timers.tick(75000);
      await flush();
      assert.deepEqual(closed, []);
    }
    assert.deepEqual(results.map(r => r.id), ['1']);
    assert.equal(warm.get(1).sink.result.id, '2');
    assert.equal(current.get(1), warm.get(1).page);
  });
}

test('a circular scene reference fails one job and the next still finishes', async () => {
  const scene = { children: [] };
  scene.children.push({ parent: scene });
  const results = [], completed = [], stop = new Error('queue empty');
  const jobs = ['cycle', 'next'];
  const worker = runInNewContext('(' + source + ')', {
    path, setTimeout, clearTimeout, backend: 'mock', paced: true,
    REQ: 'queue', RUN: 'running', RES: 'results', shuttingDown: false,
    log() {}, freshBuild: async () => ({}),
    claim() { if (!jobs.length) throw stop; return jobs.shift(); },
    fs: {
      readFileSync: file => JSON.stringify({ id: path.basename(file) }),
      mkdirSync() {}, unlinkSync: file => completed.push(path.basename(file)),
      writeFileSync(file, text) { if (file.endsWith('result.json')) results.push(JSON.parse(text)); },
    },
    runJob: async ({ id }) => ({ id, loadMs: 10, data: id === 'cycle' ? scene : { draws: 33 } }),
  });
  await assert.rejects(worker(1), err => err === stop);
  assert.deepEqual(completed, ['cycle', 'next']);
  assert.equal(results[0].id, 'cycle');
  assert.match(results[0].error, /Cannot serialize QA result.*circular/);
  assert.deepEqual(results[1].data, { draws: 33 });
});
