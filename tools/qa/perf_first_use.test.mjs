import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('./suites/perf_first_use.script.js', import.meta.url), 'utf8');

test('first-use measures page timers in callback gaps and cleans up after failure', async () => {
  for (const scenario of ['suspended', 'visible', 'initially hidden', 'rejected', 'lost']) {
    const lost = scenario === 'lost', suspended = scenario === 'suspended';
    let now = 0, i = 0, timer, visibility;
    const warnings = [], image = { width: 1024, height: 512 };
    const upload = () => { now += 12; };
    const gl = { isContextLost: () => lost && i === 3, texSubImage2D: upload };
    const root = {}, map = { isTexture: true, image };
    const prop = { traverse(fn) { fn({ isMesh: true, material: [{ map, aoMap: map }] }); } };
    const update = () => { now += 10; };
    const g = Object.assign(Object.create({ update }), {
      renderer: { features: {}, renderer: { info: { programs: [], memory: {}, render: {} }, getContext: () => gl } },
      assets: { textureBudget: { bot: 512 } },
      inventory: [], settings: { godMode: false, qualityAuto: true }, player: {}, currentWeapon: {}, perf: {},
      gunModels: { src: { fallback: root } },
      bots: [{ model: { _propSource: root, weaponObj: prop }, weapon: { id: 'selection' } }],
      menu: { close() {} }, async startMatch() {
        now += 25;
        timer();
        if (suspended) {
          // The tab hides and comes back before even the first measured rAF.
          visibility?.();
          await Promise.resolve();
          now += 10000;
          visibility?.();
        }
        if (scenario === 'rejected') throw Error('launch rejected');
        gl.texSubImage2D(image);
        gl.texSubImage2D(new Uint8Array(8)); // not a browser image
      },
    });
    if (lost) g.update = update;
    const window = { __game: g, __qaSkipRender: true, __qa: {
      god(on = true) { g.settings.godMode = on; }, sim() { gl.texSubImage2D(image); }, tap() {}, place() {}, releaseAll() {}, down() {},
    } };
    const run = runInNewContext(script, {
      window, performance: { now: () => now }, console: { warn: s => warnings.push(s) },
      document: {
        hidden: scenario === 'initially hidden',
        addEventListener(name, f) { assert.equal(name, 'visibilitychange'); visibility = f; },
        removeEventListener(name, f) { assert.equal(f, visibility); visibility = null; },
      },
      setInterval(fn, ms) { assert.equal(ms, 25); assert(!timer); timer = fn; return 1; },
      clearInterval(id) { assert.equal(id, 1); timer = null; },
      requestAnimationFrame(next) {
        // Same wait on two frames, with and without progress on the page thread.
        if (i === 0) for (let j = 0; j < 204; j++) { now += 25; timer(); }
        else if (i === 1) now += 5100;
        else { now += 25; timer(); if (i === 2) visibility(); }
        i++;
        next(now);
      },
    });
    if (lost) await assert.rejects(run, /Lost context/);
    else if (scenario === 'rejected') await assert.rejects(run, /launch rejected/);
    else {
      const { frames, heartbeatMs, launch, launchMs, calls } = await run;
      assert.equal(launch.hidden, suspended || scenario === 'initially hidden');
      assert.equal(frames[0].hidden, scenario === 'initially hidden');
      assert.equal(launchMs, suspended ? 10049 : 49);
      assert.equal(launch.qualityAuto, true);
      assert.equal(launch.botTextureLimit, 512);
      assert.equal(launch.timerTicks, 1);
      assert.equal(launch.maxTimerGapMs, suspended ? 10024 : 25);
      assert.equal(launch.roster[0], 'selection');
      assert.deepEqual(JSON.parse(JSON.stringify(launch.uploads)), [
        { model: 'fallback', slot: 'map', w: 1024, h: 512, ms: 12 },
      ]);
      assert.equal(calls.map(c => c.phase).join(','), 'launch,launch,leadIn');
      assert.equal(heartbeatMs, 25);
      assert.equal(frames.length, 48);
      assert.deepEqual([frames[0].gapMs, frames[1].gapMs], [5100, 5100]);
      assert.deepEqual([frames[0].heartbeatTicks, frames[1].heartbeatTicks], [204, 0]);
      assert.deepEqual([frames[2].hidden, frames[3].hidden], [true, scenario === 'initially hidden']);
      assert.equal(frames[24].gapMs, 25, 'settling excluded');
      assert.equal(frames[24].heartbeatTicks, 1);
    }
    assert.equal(warnings.length, scenario === 'rejected' ? 0 : 1);
    if (warnings.length) assert.match(warnings[0], /callback 0/);
    assert.equal(timer, null);
    assert.equal(visibility, null);
    assert.equal(g.update, update);
    assert.equal(Object.hasOwn(g, 'update'), lost);
    assert.equal(window.__qaSkipRender, true);
    assert.equal(g.settings.godMode, false);
    assert.equal(gl.texSubImage2D, upload);
    assert.deepEqual(Object.keys(gl), ['isContextLost', 'texSubImage2D']);
  }
});
