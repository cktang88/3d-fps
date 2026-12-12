import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { Perf } from '../../src/render/Perf.js';
import { GpuTimer } from '../../src/render/GpuTimer.js';

const job = JSON.parse(readFileSync(new URL('./suites/perf_first_use_gpu_low.json', import.meta.url)));
const script = readFileSync(new URL('../../' + job.scriptFile, import.meta.url), 'utf8');

test('cold GPU samples count only complete windows, restore hooks and reject overlap', async () => {
  for (const scenario of ['ok', 'timeline', 'delayed', 'turn', 'nested', 'installed', 'control', 'hidden', 'absent', 'disjoint', 'slow', 'pending',
    'busy', 'waiter', 'lost', 'throw', 'uncaptured']) {
    let frame = -1, active, visibility, draws = 0, seeded, leadIn, nested;
    const sampled = [], zoom = [], cuts = [], math = Object.create(Math);
    function sub() { assert.equal(this, gl); }
    const gl = {
      bufferSubData: sub,
      getExtension: () => scenario === 'absent' ? null : {},
      isContextLost: () => scenario === 'lost' && frame === 1,
      createQuery: () => ({}), beginQuery(_, q) { assert(!active); active = q; q.frame = frame; },
      endQuery() { assert(active); active = null; },
      getParameter: () => scenario === 'disjoint' && frame === 1,
      QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
      getQueryParameter(q, flag) {
        if (flag === 1) return frame >= q.frame + 4 && !(scenario === 'slow' && frame < 24);
        assert(frame >= q.frame + 4);
        return q.frame < 24 ? 1e6 : 3e6;
      },
    };
    const timer = new GpuTimer(gl), count = { calls: 0, triangles: 0 };
    const world = {}, camera = {}, viewScene = {}, scopeCam = {};
    const r = {
      getContext: () => gl, getRenderTarget: () => null,
      info: { programs: [], memory: {}, render: count },
      shadowMap: { enabled: true, needsUpdate: true, render() {
        timer.push('shadow_map'); count.calls++; count.triangles += 40; timer.pop();
      } },
      renderBufferDirect() { count.calls++; count.triangles += 30; },
      render(scene, cam) {
        if (cam === scopeCam) { timer.push('pip_scope'); count.calls++; count.triangles += 20; timer.pop(); return; }
        timer.push(scene === world ? 'world' : 'viewmodel');
        if (scene === world) this.shadowMap.render([{}], scene, camera);
        this.renderBufferDirect(cam, scene, null, null, { name: 'body', userData: { perfOwner: 'actor' } });
        timer.pop();
      },
    };
    const g = {
      viewmodel: { scopeCam }, renderer: { features: {}, scene: world, camera, viewScene, renderer: r, gpuTimer: timer },
      inventory: [], bots: [], settings: {}, player: {}, currentWeapon: {}, menu: { close() {} },
      match: { start() { seeded = math.random(); } }, async startMatch() {
        this.match.start();
        await Promise.resolve();
        for (let i = 0; i < 24; i++) math.random(); // offscreen pre-draw UUIDs
      },
      pvs: { stats: { row: 7 } }, shadowCache: { bakes: 1, restoredPixels: 12 },
      update() {
        gl.bufferSubData(1, 0, new Uint8Array(7)); // settling updates must not count
        if (window.__qaSkipRender) return; // the eight settling updates
        const src = new Float32Array(new ArrayBuffer(64), 4, 8);
        gl.bufferSubData(1, 32, src, 1, 3);
        gl.bufferSubData(1, 0, src, 2, 0);
        gl.bufferSubData(1, 0, new DataView(src.buffer, 4, 7), 1);
        count.calls = count.triangles = 0;
        draws++;
        if (timer.on) sampled.push(frame);
        if (frame % 24 === 3) r.render(world, scopeCam);
        r.render(world, camera);
        if (scenario === 'throw' && frame === 1) { timer.push('viewmodel'); throw Error('draw failed'); }
        r.render(viewScene, {});
        timer.endFrame();
      },
    };
    const perf = g.perf = new Perf(g);
    if (scenario === 'installed') perf.install();
    if (scenario === 'uncaptured') r.__perfWrapped = true; // stale wrapper must not leave a waiter
    if (scenario === 'waiter') perf.capture();
    if (scenario === 'busy') timer.enabled = true;
    if (scenario === 'pending') timer.pending.push([]);
    timer.sum = { earlier: 3 }; timer.framesDone = 1;
    const prior = [g.update, g.match.start, r.render, r.renderBufferDirect, r.shadowMap.render, r.__perfWrapped,
      perf.lastFrame, perf._waiters[0], timer.enabled, timer.pending.length, timer.sum];
    const window = { __game: g, __qaSkipRender: true, __qa: {
      god() {}, sim() { leadIn = math.random(); }, tap() {}, releaseAll() {},
      down(code, held = true) { if (held && code === 'Mouse2') zoom.push(frame); },
      place([x, y, z], yaw, pitch) {
        Object.assign(g.player, { position: { x, y, z }, yaw, pitch });
        if (x === 7) cuts.push(frame);
      },
    } };
    const context = {
      window, Math: math, performance, document: { hidden: false, addEventListener(_, fn) { visibility = fn; },
        removeEventListener() { visibility = null; } },
      setInterval: () => 1, clearInterval() {}, requestAnimationFrame(fn) {
        frame++;
        if (scenario === 'hidden' && frame === 1) visibility();
        if ((scenario === 'nested' || scenario === 'control') && frame === 12) {
          assert(!timer.enabled && !timer.pending.length);
          nested = assert.rejects(runInNewContext(script, context), /already active/);
        }
        fn();
      },
    };
    runInNewContext(job.setup, context);
    if (scenario === 'control') window.__qa.firstUse.gpuPasses = false;
    const delayed = scenario === 'delayed', turn = scenario === 'turn';
    const timeline = scenario === 'timeline' || delayed || turn;
    const samples = turn ? 14 : timeline ? 8 : 3;
    if (scenario === 'ok') {
      for (const value of [3, 5.5, 8]) {
        window.__qa.firstUse.moveAt = value;
        await assert.rejects(runInNewContext(script, context), /moveAt/);
      }
      delete window.__qa.firstUse.moveAt;
    }
    if (scenario === 'throw' || scenario === 'control') window.__qa.firstUse.buffers = true;
    if (delayed) window.__qa.firstUse.moveAt = 6;
    if (timeline) window.__qa.firstUse.timeline = turn ? 'turn' : true;
    const run = runInNewContext(script, context);
    if (['busy', 'pending', 'waiter'].includes(scenario)) await assert.rejects(run, /already active/);
    else if (scenario === 'lost') await assert.rejects(run, /Lost context/);
    else if (scenario === 'throw') await assert.rejects(run, /draw failed/);
    else if (scenario === 'uncaptured') await assert.rejects(run, /No frame/);
    else {
      const { frames, gpu, seed, moveAt } = await run;
      if (scenario === 'nested' || scenario === 'control') await nested;
      assert.deepEqual(zoom, [3, 27]);
      assert.equal(moveAt, delayed ? 6 : 4);
      assert.deepEqual(cuts, [moveAt, moveAt + 24]);
      if (timeline) for (const start of [0, 24]) {
        assert.equal(frames[start + 4].pose.x, delayed ? 31.5 : 7);
        assert.equal(frames[start + 6].pose.x, 7);
        assert(Math.abs(frames[start + 6].pose.yaw - 3.12) < 1e-6);
      }
      assert.equal(draws, 48); assert.equal(seed, 11245);
      assert.equal(seeded, ((Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      assert.equal(leadIn, ((Math.imul(seeded * 4294967296, 1664525) + 1013904223) >>> 0) / 4294967296);
      const expected = [0, 24].flatMap(first => Array.from({ length: samples }, (_, i) => first + i));
      assert.deepEqual(sampled, ['control', 'absent'].includes(scenario) ? [] : expected);
      if (scenario === 'control') assert.equal(gpu, undefined);
      else {
        assert.deepEqual(Array.from(frames.filter(f => f.passCounts), f => f.i), expected);
        assert.equal(frames[0].passCounts.world.tris, 30);
        assert.equal(frames[0].passCounts.shadow.tris, 40);
        assert.equal(frames[0].visibility.row, 7);
        const [a, b] = gpu.windows;
        const invalid = { absent: 'unavailable', disjoint: 'disjoint', slow: 'incomplete', hidden: 'hidden' }[scenario];
        assert.equal(a.status, invalid || 'ok');
        const mean = 4 + (timeline ? 1 / samples : 0);
        assert.equal(a.meanTotalMs, invalid ? null : +mean.toFixed(3));
        assert.equal(b.meanTotalMs, scenario === 'absent' ? null : +(mean * 3).toFixed(3));
        if (!invalid) {
          assert.equal(a.meanPassMs.world, 2);
          for (const i of expected) {
            const f = frames[i], unit = i < 24 ? 1 : 3;
            assert.equal(f.gpuMs.world, 2 * unit);
            assert.equal(f.gpuMs.shadow_map, unit);
            assert.equal(f.gpuMs.viewmodel, unit);
            assert.equal(f.gpuMs.pip_scope, i % 24 === 3 ? unit : undefined);
            assert.equal(f.gpuTotalMs, (i % 24 === 3 ? 5 : 4) * unit);
            assert.equal(f.gpuObservedBy, i + 4);
          }
        } else assert(!frames[0].gpuMs);
        if (turn) {
          // Run the same turn again with the extension present, leaving timer queries off.
          window.__qa.firstUse.gpuTimers = false;
          window.__qa.firstUse.detail = true;
          window.__qa.firstUse.buffers = true;
          timer.pending.push([]);
          await assert.rejects(runInNewContext(script, context), /already active/);
          timer.pending.pop();
          frame = -1;
          sampled.length = 0;
          const trace = rows => JSON.stringify(rows.map(f => [f.i, f.draws, f.passCounts, f.pose, f.visibility]));
          const control = await runInNewContext(script, context);
          assert.equal(trace(control.frames), trace(frames));
          assert(!frames.some(f => f.bufferSubData));
          const bytes = 7 + 12 + 24 + 6;
          assert(control.frames.every(f => f.bufferSubData.calls === 4 && f.bufferSubData.bytes === bytes));
          assert.deepEqual({ ...control.bufferSubData }, { calls: 4 * 48, bytes: bytes * 48 });
          assert.deepEqual(sampled, []);
          assert(!frames.some(f => f.objects));
          assert.equal(control.frames[10].objects['world | actor | body'].tris, 30);
          assert.equal(control.frames[34].objects['viewmodel | actor | body'].calls, 1);
          assert.equal(control.frames[14].objects, undefined);
          assert(!Object.hasOwn(perf, '_botRoots'));
          assert.equal(control.gpu.available, true);
          assert.equal(control.gpu.timers, false);
          assert.deepEqual(Array.from(control.gpu.windows, w => w.status), ['disabled', 'disabled']);
          assert(control.gpu.windows.every(w => w.meanPassMs === null && w.meanTotalMs === null));
          assert(control.frames.every(f => !('gpuReadyThrough' in f || 'gpuMs' in f || 'gpuTotalMs' in f)));
        }
      }
    }
    assert.equal(gl.bufferSubData, sub);
    assert(!active && !visibility && !timer.cur && !timer.stack.length && !timer.passes.length);
    assert(!Object.hasOwn(timer, 'push'));
    assert(!Object.hasOwn(math, 'random'));
    assert(!Object.hasOwn(window.__qa, '_firstUseRunning'));
    assert.equal(timer.framesDone, 1);
    const after = [g.update, g.match.start, r.render, r.renderBufferDirect, r.shadowMap.render, r.__perfWrapped,
      perf.lastFrame, perf._waiters[0], timer.enabled, timer.pending.length, timer.sum];
    assert(after.every((v, i) => v === prior[i]), scenario);
  }
});
