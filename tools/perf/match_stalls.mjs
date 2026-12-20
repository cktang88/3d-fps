// npm run build && node tools/perf/match_stalls.mjs
// Compare the same route on two production builds. A fresh WebGL context
// always loads the level, prepares its shaders and launches a real roster.
// Simulation measures game updates. --draw also measures callback intervals.
import assert from 'node:assert/strict';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { preview } from 'vite';

const { values } = parseArgs({ options: {
  map: { type: 'string', default: 'tideway' }, quality: { type: 'string', default: '0' },
  frames: { type: 'string' }, draw: { type: 'boolean' }, strict: { type: 'boolean' },
  dist: { type: 'string', default: 'dist' }, stock: { type: 'boolean' },
} });
const draw = !!values.draw, frames = Number(values.frames ?? (draw ? 600 : 10860));
const quality = Number(values.quality);
assert(Number.isInteger(frames) && frames > 0 && frames <= 36000);
assert([0,1,2,3].includes(quality));
const server = await preview({ build: { outDir: values.dist }, preview: { host: '127.0.0.1', port: 5198 } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'],
  });
  const page = await browser.newPage({ viewport: { width: 512, height: 288 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(({ quality, stock }) => {
    window.__qaSkipRender = true;
    localStorage.setItem('ironline.settings', JSON.stringify({
      quality, botCount: 8, qualityAuto: false, adaptiveQuality: false, upscalingAuto: false,
      upscaling: 'off', renderScale: 1, dynamicRes: false, fastRender: !stock, fastRenderTriangles: false,
    }));
    if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
      const tasks = window.routeTasks = [];
      new PerformanceObserver(list => {
        for (const t of list.getEntries()) tasks.push({ at: t.startTime, ms: t.duration });
      }).observe({ type: 'longtask', buffered: true });
    }
  }, { quality, stock: values.stock });
  const url = new URL(server.resolvedUrls.local[0]);
  url.searchParams.set('map', values.map);
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__game?.menu, null, { timeout: 900000 });
  const report = await page.evaluate(async ({ draw, frames }) => {
    const g = window.__game, now = () => performance.now(), menu = now();
    g.menu.close();
    g.settings.godMode = true;
    await g.startMatch('tdm', new AbortController().signal, now() + 150000);
    // A fast bot team can reach 50 before the trace ends. Extend only
    // this throwaway match's limit so all builds run the same tick count.
    g.mode.scoreLimit = 10000;
    g.paused = false;
    const step = g.update, timing = g.perf.timing, stage = timing.stage, render = timing.render;
    const slow = [], updates = [], intervals = [], stages = {}, stagesMax = {};
    const round = n => +n.toFixed(2);
    const message = new MessageChannel();
    const yieldTask = () => new Promise(resolve => {
      message.port1.onmessage = () => resolve();
      message.port2.postMessage(0);
    });
    const last = g.player.position.clone(), info = g.renderer.renderer.info;
    const programs = info.programs.length;
    let travel = 0, tick = 0, previous, start, taskStart;
    function mark(name) {
      const time = now(), ms = round(time - previous);
      previous = time;
      stages[name] = ms;
      stagesMax[name] = Math.max(stagesMax[name] ?? 0, ms);
    }
    // Only this loop advances the isolated test match.
    g.update = () => {};
    g.input.down = new Set();
    window.__qaSkipRender = !draw;
    window.__qaFixedDt = 1 / 60;
    timing.stage = mark;
    timing.render = () => mark('hudAndSettings');
    const begin = now();
    taskStart = begin;
    try {
      for (; tick < frames && g.match.state === 'live'; tick++) {
        if (draw) await new Promise(requestAnimationFrame);
        const held = g.input.down;
        held.clear();
        held.add('KeyW');
        if (tick % 390 < 150) held.add('ShiftLeft');
        if (tick % 640 > 510) held.add('KeyD');
        if (tick % 240 > 175) held.add('Mouse2');
        if (tick % 240 > 216) held.add('Mouse0');
        if (tick % 320 === 1) g.input.pressed.add('Space');
        if (tick % 333 === 2) g.input.pressed.add('KeyR');
        if (tick % 360 === 128) g.input.pressed.add('Digit2');
        if (tick % 360 === 193) g.input.pressed.add('Digit1');
        g.player.yaw += .014 + .009 * Math.sin(tick / 60 * .79);
        g.player.pitch = .14 * Math.sin(tick / 60 * .75);
        previous = now();
        if (draw && tick) intervals.push(previous - start);
        start = previous;
        step.call(g, 1 / 60);
        mark(draw ? 'render' : 'finish');
        const ms = previous - start;
        updates.push(ms);
        if (ms >= 50) slow.push({ tick, seconds: round(tick / 60), ms: round(ms), stages: { ...stages } });
        travel += last.distanceTo(g.player.position);
        last.copy(g.player.position);
        if (!draw && (previous - taskStart >= 4 || tick % 12 === 11)) {
          await yieldTask();
          taskStart = now();
        }
      }
    } finally {
      g.paused = true;
      g.update = step;
      timing.stage = stage;
      timing.render = render;
      message.port1.close(); message.port2.close();
    }
    const end = now();
    // Deliver the PerformanceObserver entries for the last callback.
    await new Promise(resolve => setTimeout(resolve, 50));
    function summary(times) {
      const sorted = [...times].sort((a,b) => a-b);
      const percentile = p => round(sorted[Math.floor(p * sorted.length)] ?? 0);
      return { count: sorted.length, atLeast50: sorted.filter(ms => ms >= 50).length,
        median: percentile(.5), p95: percentile(.95), p99: percentile(.99), max: round(sorted.at(-1) ?? 0) };
    }
    function tasks(from, to) {
      if (!window.routeTasks) return null;
      const entries = window.routeTasks.filter(e => e.at >= from && e.at < to);
      return { count: entries.length, max: Math.max(0, ...entries.map(e => e.ms)),
        total: entries.reduce((n, e) => n + e.ms, 0) };
    }
    return {
      map: g.mapId, quality: g.settings.quality, software: g.renderer.gpuInfo?.software,
      fastRender: g.renderer.fastRender.enabled, size: g.renderer.internalSize, bots: g.bots.length,
      mode: draw ? 'draw' : 'simulation', meters: round(travel), seconds: round(tick / 60),
      elapsedMs: round(end - begin), programsBefore: programs, programsAfter: info.programs.length,
      boot: g.perf.marks, longTasks: { loading: tasks(0,menu), launch: tasks(menu,begin), play: tasks(begin,end) },
      updateMs: summary(updates), firstTenSeconds: summary(updates.slice(0,600)),
      intervalsMs: draw ? summary(intervals) : undefined, stagesMax,
      worst: slow.sort((a,b) => b.ms-a.ms).slice(0,8),
    };
  }, { draw, frames });
  console.log(JSON.stringify(report, null, 2));
  assert.deepEqual(errors, []);
  assert.equal(report.map, values.map);
  assert.equal(report.quality, quality);
  assert.equal(report.fastRender, !values.stock);
  assert.equal(report.updateMs.count, frames, 'match ended before the route finished');
  assert(report.bots > 0);
  if (frames >= 60) assert(report.meters > 0, 'player did not move');
  if (values.strict) {
    assert.equal(report.updateMs.atLeast50, 0);
    assert.equal(report.longTasks.play?.count, 0);
    if (draw) assert.equal(report.intervalsMs.atLeast50, 0);
  }
} finally {
  await browser?.close();
  await server.close();
}
