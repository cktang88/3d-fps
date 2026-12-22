import { views as mapViews, cameraPose } from '../world/MapViews.js';
import { QUALITY_PRESETS } from './Renderer.js';

/**
 * Built-in graphics benchmark (render owner). Settings → "Run graphics benchmark".
 *
 * A fixed camera tour (5 standard views, slow pan each, ADS with a magnified optic on the last one so the scope PiP
 * renders) is replayed once per step. Each step changes features on top of the player's current settings
 * (Renderer.bench overrides), waits for shaders to compile and the frame time to settle, then measures:
 *   - frame intervals (mean, median, p95, p99, peak), slow frames and fps,
 *   - main-thread ms inside game.update (simulation + GL submission; a GPU→CPU sync stall shows up here),
 *   - GPU ms per pass via EXT_disjoint_timer_query_webgl2 when available,
 *   - draw calls across the full update, including probe and scope passes, plus shader-program count.
 * Results: an on-screen table with "Copy results" (plain-text table for pasting into a bug report).
 */

const DEPOT_VIEWS = [
  { name: 'courtyard', pos: [0, 0, 20], yaw: 0.3, pitch: 0.02 },
  { name: 'sun', pos: [2, 0, -8], yaw: 2.68, pitch: 0.06 },
  { name: 'warehouse', pos: [13, 0, -35], yaw: 1.57, pitch: 0.12 },
  { name: 'containers', pos: [37, 0, 4], yaw: 0.1, pitch: 0.03 },
  { name: 'scope', pos: [0, 0.1, 10], yaw: 0.15, pitch: 0.02, ads: true },
];

const ALL_OFF = {
  ao: null, godRays: 0, bloom: false, lens: false, shadow: 0, probe: 0, vmShadow: 0, lights: 2, pip: 0,
  unify: 'off', fog: false, renderScale: 0.5, smaa: false, particles: false,
};

export const BENCH_STEPS = [
  { name: 'Baseline (current settings)', o: {} },
  { name: 'No N8AO (ambient occlusion)', o: { ao: null } },
  { name: 'No god rays', o: { godRays: 0 } },
  { name: 'No bloom / lens', o: { bloom: false, lens: false } },
  { name: 'Shadows off', o: { shadow: 0 } },
  { name: 'Shadow map 1024', o: { shadow: 1024 } },
  { name: 'Shadow map 1024 + 1-tap PCF', o: { shadow: 1024, pcfLite: true } },
  { name: 'No light probe / viewmodel sun shadow', o: { probe: 0, vmShadow: 0 } },
  { name: 'Light pool 2', o: { lights: 2 } },
  { name: 'No scope PiP', o: { pip: 0 } },
  { name: 'Material cohesion (applyUnify) off', o: { unify: 'off' } },
  { name: 'Material cohesion lite', o: { unify: 'lite' } },
  { name: 'Fog shader off', o: { fog: false } },
  { name: 'Render scale 0.5', o: { renderScale: 0.5 } },
  { name: 'SMAA off', o: { smaa: false } },
  { name: 'Transparent particles off', o: { particles: false } },
  { name: 'Data-texture upload ring ON (A/B)', o: { uploadRing: true } },
  { name: 'N8AO depth mips ON (A/B)', o: { aoDepthMips: true } },
  { name: 'Low preset features', o: { ...QUALITY_PRESETS[0] } },
  { name: 'Everything above off', o: ALL_OFF },
];

const size = s => s ? `${s.w}x${s.h}` : 'unknown';

// Keep the ordinary feature tour unchanged. Compare moving cameras without
// gl.readPixels or a page reload. Repeat the reference to expose timing drift.
const FAST_RENDER_STEPS = [
  { name: 'FastRender off', enabled: false },
  { name: 'Batching only', enabled: true, cullClusters: false },
  { name: 'Batching + group culling (default)', enabled: true },
  { name: 'Default + triangle filtering', enabled: true, triangles: true },
  { name: 'FastRender off (repeat)', enabled: false },
];

function fastRenderOptions({ enabled, batch, cullClusters, triangles }) {
  return { enabled, batch, cullClusters, triangles };
}

function overlay() {
  let el = document.getElementById('gfxBench');
  if (!el) {
    el = document.createElement('div');
    el.id = 'gfxBench';
    el.style.cssText = 'position:fixed;inset:auto 10px 10px;max-width:900px;margin:auto;max-height:calc(100vh - 20px);box-sizing:border-box;overflow:auto;overflow-wrap:anywhere;z-index:9999;background:rgba(10,13,16,.97);color:#eef2f5;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;padding:10px 14px;border:1px solid #414449;border-top:2px solid #ffc83d;box-shadow:0 10px 40px rgba(0,0,0,.5)';
    document.body.appendChild(el);
  }
  return el;
}

const round = x => +x.toFixed(2);

function summarize(samples, tour) {
  const n = samples.length;
  if (!n) return { frames: 0, ms: null, medianMs: null, p10Fps: null, p90: null, p95: null, p99: null, maxMs: null,
    fps: null, cpuMs: null, calls: null, over50: 0, over250: 0, ...(tour && { worstFrames: [] }) };
  const sorted = [...samples].sort((a, b) => a.ms - b.ms);
  const mean = key => samples.reduce((sum, s) => sum + s[key], 0) / n;
  const ms = mean('ms');
  const median = (sorted[Math.floor((n - 1) / 2)].ms + sorted[Math.floor(n / 2)].ms) / 2;
  const p90 = sorted[n - Math.ceil(n / 10)].ms;
  return {
    frames: n, ms: round(ms), medianMs: round(median), p95: round(sorted[Math.floor(n * 0.95)].ms),
    p90: round(p90), p10Fps: p90 > 0 && n >= 10 ? +(1000 / p90).toFixed(1) : null,
    p99: round(sorted[Math.floor(n * 0.99)].ms), maxMs: round(sorted.at(-1).ms),
    fps: ms ? +(1000 / ms).toFixed(1) : null, cpuMs: round(mean('cpuMs')), calls: Math.round(mean('calls')),
    triangles: Math.round(mean('triangles')),
    over50: samples.filter(s => s.ms > 50).length, over250: samples.filter(s => s.ms > 250).length,
    ...(tour && { worstFrames: sorted.slice(-3).reverse().map(s => ({
      frame: s.frame, view: tour[s.vi].name, ms: round(s.ms), cpuMs: round(s.cpuMs), gapMs: round(s.gapMs),
    })) }),
  };
}

// Three chooses program keys synchronously. Restore the active target before
// yielding so the game can keep drawing while compilation is in progress.
function compileTour(view) {
  const r = view.renderer, hdr = view.composer?.inputBuffer;
  const compile = async (scene, camera) => r.compileAsync(scene, camera);
  const submit = () => Promise.all([compile(view.scene, view.camera), compile(view.viewScene, view.viewCamera)]);
  if (!hdr) return submit();
  const target = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
  try {
    r.setRenderTarget(hdr);
    return submit();
  } finally {
    r.setRenderTarget(target, face, mip);
  }
}

/**
 * Settings uses a timed tour ({ stepMs, settleMs, steps }). For comparable QA runs, pass
 * { framesPerView, warmupFramesPerView, steps } instead to visit identical poses at a fixed simulation step.
 */
export async function runBenchmark(g, opts = {}) {
  if (g.match?.state === 'preparing' || g._benchRunning || g.perf?._profiling || g.perf?._waiters?.length) return null;
  const compare = opts.compareFastRender === true;
  const framesPerView = opts.framesPerView ?? (compare ? 24 : null), fixed = framesPerView != null;
  const fixedDt = window.__qaFixedDt || 1 / 60;
  const warmup = opts.warmupFramesPerView ?? Math.ceil(0.35 / fixedDt);
  if (fixed && (!Number.isSafeInteger(framesPerView) || framesPerView < 1 || !Number.isSafeInteger(warmup) || warmup < 0)) {
    throw new RangeError('Expected a positive integer framesPerView and a nonnegative integer warmupFramesPerView');
  }
  const fast = g.renderer.fastRender;
  if (compare && !fast) throw new Error('FastRender is unavailable on this renderer.');
  const originalFast = fast && fastRenderOptions(fast);
  const shots = mapViews[g.mapId];
  const tour = shots ? [
    ...shots.slice(1, 5).map(cameraPose), { ...cameraPose(shots[0]), name: 'scope', ads: true },
  ] : DEPOT_VIEWS;
  const stride = fixed ? warmup + framesPerView : 0, totalFrames = stride * tour.length;
  g._benchRunning = true;
  const R = g.renderer, rr = R.renderer, s = g.settings, menu = g.menu;
  const timer = R.gpuTimer, wasTiming = timer.enabled, wasSkipping = window.__qaSkipRender;
  const stepMs = opts.stepMs ?? 2500, settleMs = opts.settleMs ?? 700;
  const sequence = compare ? FAST_RENDER_STEPS : BENCH_STEPS;
  const steps = opts.steps ? sequence.filter((st, i) => opts.steps.includes(i)) : sequence;
  const ui = overlay();
  ui.innerHTML = '<b>Graphics benchmark</b> — preparing… Press Esc to cancel.';
  const wasStarted = g.started, wasPaused = g.paused;
  const savedPlayer = g.player ? { pos: g.player.position.clone(), yaw: g.player.yaw, pitch: g.player.pitch } : null;
  menu?.close?.();
  const priorScale = R.dynScale;
  R.benchRunning = true; // holds dynamic resolution at 100% of the mode's scale
  const out = { steps: [], env: {} };
  let restoreUpdate = null, frameError = null, cancelWait = null;
  // A tab can hide and return entirely between two frame callbacks. Invalidate
  // the step on the event itself, without discarding long frames in a visible tab.
  const hiddenError = new Error('The benchmark tab was hidden. Keep it visible and run the benchmark again.');
  const lostError = new Error('The graphics context was lost during the benchmark.');
  const cancelledError = new Error('Benchmark cancelled.');
  const interruptedError = new Error('Benchmark interrupted. Run it again in a visible tab.');
  let lost = false;
  const interrupted = () => { frameError ??= interruptedError; cancelWait?.(); };
  const restored = event => { if (event.persisted) interrupted(); };
  const interrupt = event => {
    if (event.type === 'keydown' && event.key !== 'Escape') return;
    if (event.type === 'webglcontextlost') lost = true;
    frameError ??= lost ? lostError : event.type === 'keydown' ? cancelledError : hiddenError;
    cancelWait?.(); // rAF may be suspended indefinitely.
  };
  const checkFrame = () => {
    if (frameError) throw frameError;
    if (document.hidden) throw hiddenError;
  };
  const sleep = ms => new Promise(resolve => {
    const id = setTimeout(resolve, ms);
    cancelWait = () => { clearTimeout(id); resolve(); };
  }).finally(() => { cancelWait = null; });
  // Each sampled callback needs one game update. If either callback
  // disappears, stop the tour without timing out genuinely slow frames.
  let updates = null;
  const raf = async () => {
    checkFrame();
    updates = 0;
    await new Promise(resolve => {
      const id = requestAnimationFrame(resolve);
      cancelWait = () => { globalThis.cancelAnimationFrame?.(id); resolve(); };
    });
    cancelWait = null;
    checkFrame();
    if (updates === 0) throw interruptedError;
    updates = null;
  };
  try {
    document.addEventListener('visibilitychange', interrupt, { once: true });
    document.addEventListener('keydown', interrupt);
    document.addEventListener('resume', interrupted);
    window.addEventListener?.('pageshow', restored);
    g.canvas?.addEventListener?.('webglcontextlost', interrupt, { once: true });
    checkFrame();
    timer.enabled = false;
    if (wasSkipping) window.__qaSkipRender = false;
    if (!g.started) {
      const launch = new AbortController();
      cancelWait = () => launch.abort(frameError);
      try { await g.startMatch('tdm', launch.signal); }
      finally { cancelWait = null; }
      checkFrame();
      // Spawn sets the simulation position. Pose each new model there before the tour freezes bot updates.
      for (const b of g.bots || []) b.model?.update(0, b);
    }
    g.paused = false;
    // The menu and beforeunload save the original profile, even during an interrupted tour.
    g.settings = { ...s, godMode: true, loadout: { ...s.loadout, primary: 'scar' } };
    g.hud?.show(false);
    // Magnified optic so the PiP is part of the tour (restored afterwards).
    if (s.loadout.primary !== 'scar') {
      g.applyLoadoutChange();
      for (let i = 0; i < 600 && g.currentWeapon?.id !== 'scar'; i++) {
        await sleep(50);
        checkFrame();
      }
    }
    // Bots stay visible (their cost is real) but hold still.
    const frozen = [];
    for (const b of g.bots || []) { frozen.push([b, b.update]); b.update = () => {}; }

    // Tour driver: runs before every game.update while the benchmark is active.
    let tourT0 = performance.now(), tourFrame = 0, measuring = false;
    let samples = [], previous = null, sampledInternal = null;
    const origUpdate = g.update;
    g.update = function (dt) {
      if (updates !== null && ++updates > 1) return interrupted();
      const now = performance.now();
      // This interval belongs to the previous render, even on a view change or after the last sample.
      if (previous) {
        previous.ms = now - previous.start;
        previous.gapMs = now - previous.end;
        samples.push(previous);
        previous = null;
      }
      let vi, lt, record = measuring;
      if (fixed) {
        const frame = Math.min(tourFrame, totalFrames - 1);
        vi = Math.floor(frame / stride);
        const index = frame % stride - warmup;
        lt = (Math.max(0, index) + 0.5) / framesPerView;
        record = measuring && tourFrame < totalFrames && index >= 0;
        if (measuring && tourFrame < totalFrames) tourFrame++;
      } else {
        const t = ((now - tourT0) % stepMs) / stepMs * tour.length;
        vi = Math.floor(t);
        lt = t - vi;
      }
      const v = tour[vi], p = g.player;
      if (p) {
        if (!p.alive) g.spawnPlayer();
        p.crouching = p.sliding = false; p.mantle = null;
        p.position.set(v.pos[0], v.pos[1], v.pos[2]); p.velocity.set(0, 0, 0); p._syncBody?.();
        p.yaw = v.yaw + (v.ads ? 0.05 : 0.5) * (lt - 0.5); p.pitch = v.pitch;
      }
      if (v.ads) g.input.down.add('Mouse2'); else g.input.down.delete('Mouse2');
      g.input.down.delete('Mouse0');
      timer.enabled = record;
      const c0 = performance.now();
      try {
        const result = origUpdate.call(this, fixed ? fixedDt : dt);
        if (record) {
          const end = performance.now();
          const internal = size(R.internalSize);
          sampledInternal ??= internal;
          if (sampledInternal !== internal || out.env.output !== size(R.outputSize) || out.env.dpr !== devicePixelRatio) {
            frameError = new Error('Resolution changed during the benchmark. Rerun it at a stable window size.');
          }
          const { calls, triangles = 0 } = rr.info.render;
          previous = { vi, frame: samples.length + 1, start: now, end, cpuMs: end - c0, calls, triangles };
        }
        return result;
      } catch (err) {
        frameError = err;
        cancelWait?.(); // An outstanding shader job might never resolve.
        throw err;
      } finally {
        timer.enabled = false;
      }
    };
    restoreUpdate = () => { g.update = origUpdate; for (const [b, u] of frozen) b.update = u; g.input.down.delete('Mouse2'); };

    const gl = rr.getContext();
    out.env = {
      map: g.mapId ?? 'depot',
      gpu: R.gpuInfo?.name, tier: R.gpuInfo?.tier, dpr: devicePixelRatio, ua: navigator.userAgent,
      quality: QUALITY_PRESETS[s.quality]?.name, upscaling: R.upscaling, internal: size(R.internalSize),
      output: size(R.outputSize), timerQuery: timer.available, parallelCompile: !!gl.getExtension('KHR_parallel_shader_compile'),
      adaptiveLevel: s.adaptiveLevel | 0,
      fastRender: originalFast, compareFastRender: compare,
    };
    if (fixed) Object.assign(out.env, { framesPerView, warmupFramesPerView: warmup, fixedDt });
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const duration = fixed ? `${framesPerView} frames per view.` : `Allow at least ${Math.ceil(steps.length * (stepMs + settleMs) / 1000)} s plus loading.`;
      ui.innerHTML = `<b>Graphics benchmark</b> — step ${i + 1}/${steps.length}: ${st.name}<br><span style="opacity:.6">${duration} Keep this tab visible. Press Esc to cancel.</span>`;
      tourFrame = 0;
      R.bench = { ...st.o };
      R.applySettings();
      if (compare) Object.assign(fast, {
        enabled: st.enabled, batch: true, cullClusters: st.cullClusters ?? true, triangles: st.triangles ?? false,
      });
      // Three can keep polling a shader after the tab hides. Stop waiting
      // immediately and leave late results detached from the tour.
      try {
        const interrupted = new Promise(resolve => { cancelWait = resolve; });
        await Promise.race([interrupted, compileTour(R)]);
      } catch { /* older drivers */ }
      finally { cancelWait = null; }
      checkFrame();
      tourT0 = performance.now();
      if (!fixed) await sleep(settleMs);
      checkFrame();
      const prog0 = rr.info.programs?.length ?? 0;
      samples = [];
      sampledInternal = null;
      timer.reset();
      tourT0 = performance.now();
      measuring = true;
      while (fixed ? tourFrame < totalFrames : performance.now() - tourT0 < stepMs) await raf();
      measuring = false;
      // Finish the final wall interval, then drain GPU work without issuing extra timed queries.
      while (previous) await raf();
      for (let k = 0; k < 6 && timer.pending.length; k++) { await raf(); timer.poll(); }
      if (frameError) throw frameError;
      const gw = timer.window();
      // Never compare all wall intervals with only the GPU queries that finished first.
      const gpuValid = timer.available && !gw.disjoint && !timer.pending.length && gw.frames > 0
        && gw.frames === samples.length && Number.isFinite(gw.total) && gw.total > 0
        && Object.keys(gw.ms).length > 0 && Object.values(gw.ms).every(ms => Number.isFinite(ms) && ms >= 0);
      const internal = sampledInternal ?? size(R.internalSize);
      if (st === BENCH_STEPS[0] || (compare && i === 0)) out.env.internal = internal;
      if (compare && out.env.internal !== internal) throw new Error('Resolution changed between FastRender steps.');
      out.steps.push({
        name: st.name, ...summarize(samples, tour),
        fastRender: fast && fastRenderOptions(fast),
        views: tour.map(({ name }, i) => ({ name, ...summarize(samples.filter(s => s.vi === i)) })),
        gpuValid, gpuPending: timer.pending.length,
        gpuMs: gpuValid ? gw.total : null, gpuPasses: gpuValid ? gw.ms : null, gpuFrames: gw.frames, gpuDisjoint: gw.disjoint,
        programs: rr.info.programs?.length ?? 0, newPrograms: (rr.info.programs?.length ?? 0) - prog0,
        internal,
      });
    }
  } catch (e) {
    out.error = String(e?.message || e);
    if (e !== hiddenError && e !== lostError && e !== cancelledError && e !== interruptedError) console.error('benchmark', e);
  } finally {
    document.removeEventListener('visibilitychange', interrupt);
    document.removeEventListener('keydown', interrupt);
    document.removeEventListener('resume', interrupted);
    window.removeEventListener?.('pageshow', restored);
    g.canvas?.removeEventListener?.('webglcontextlost', interrupt);
    timer.enabled = wasTiming;
    if (wasSkipping) window.__qaSkipRender = wasSkipping;
    restoreUpdate?.();
    const restoreLoadout = g.settings.loadout.primary !== s.loadout.primary;
    g.settings = s;
    if (compare) Object.assign(fast, originalFast);
    R.bench = {};
    R.benchRunning = false;
    R.dynScale = priorScale;
    R.resetFrameTiming?.();
    if (lost) {
      // FrameRecovery owns the reload dialog. Never rebuild a rig or render
      // target, reopen the menu, or resume a turn on a lost context.
      g.paused = true;
      ui.remove?.();
    } else {
      R.applySettings();
      if (restoreLoadout) g.applyLoadoutChange();
    }
    if (!wasStarted) {
      g.started = false; g.match.state = 'idle'; g.hud?.show(false); g.paused = true;
      if (!lost) menu?.open?.(false, 'settings');
    } else if (!lost) {
      if (savedPlayer && g.player) { g.player.position.copy(savedPlayer.pos); g.player.velocity.set(0, 0, 0); g.player._syncBody?.(); g.player.yaw = savedPlayer.yaw; g.player.pitch = savedPlayer.pitch; }
      g.hud?.show(true); g.paused = wasPaused; if (wasPaused) menu?.open?.(true, 'settings');
    }
    g._benchRunning = false;
  }
  if (!lost) showResults(ui, out);
  window.__benchResults = out;
  return out;
}

// Keep the on-screen details and clipboard report in sync. A time-limited step
// can miss entire views on a slow device, so only compare complete tours.
function report(out) {
  const { env: e, steps } = out, base = steps[0];
  const warnings = out.error ? [out.error] : [];
  const info = [];
  if (e.map) info.push('Map · ' + e.map);
  if (e.compareFastRender) info.push('FastRender comparison · fixed camera tour');
  else if (e.fastRender) {
    const { enabled, batch, cullClusters, triangles } = e.fastRender;
    const features = [batch && 'batching', batch && cullClusters && 'group culling', triangles && 'triangle filtering'];
    info.push('FastRender · ' + (enabled ? features.filter(Boolean).join(' + ') || 'no features' : 'off'));
  }
  if (e.output) {
    info.push(`${e.gpu || 'Unknown GPU'} · Tier ${e.tier ?? 'unknown'} · DPR ${e.dpr}`,
      `${e.quality} · Upscaling ${e.upscaling || 'off'} · ${e.internal} → ${e.output} · Adaptive level ${e.adaptiveLevel}`,
      `Parallel compile ${e.parallelCompile ? 'on' : 'off'} · GPU timer ${e.timerQuery ? 'available' : 'unavailable'}`);
    if (e.framesPerView) info.push(`Per view · ${e.warmupFramesPerView} warm-up frames · ${e.framesPerView} timed frames · ${round(e.fixedDt * 1000)} ms simulation step`);
    if (e.ua) info.push(e.ua);
  }
  const complete = r => r.frames > 0 && r.views.every(v => v.frames > 0);
  if (steps.some(r => !complete(r))) warnings.push('Some steps missed views. Their frame times are excluded from comparisons.');
  if (steps.some(r => r.frames > 0 && r.frames <= 100)) {
    warnings.push('With 100 or fewer samples, p99 is the longest frame. With 20 or fewer, p95 is too.');
  }
  if (e.timerQuery && steps.some(r => !r.gpuValid)) warnings.push('GPU times are hidden where queries failed or omitted frames.');
  const rows = steps.map((r, i) => {
    const title = `${i + 1}. ${r.name}${complete(r) ? '' : ' (partial)'}`;
    const notes = [], lines = [];
    if (!r.frames) return { title, summary: ['No samples'], notes, lines };
    const missing = r.views.filter(v => !v.frames);
    if (missing.length) notes.push('Missed ' + missing.map(v => v.name).join(', '));
    const delta = i && complete(base) && complete(r) ? ` · Δ ${(r.ms - base.ms).toFixed(2)} ms` : '';
    const summary = [`${r.fps ?? '–'} fps`, `${r.medianMs} ms median`, `${r.maxMs} ms max`];
    if (r.p10Fps != null) summary.push(`${r.p10Fps} fps P10`);
    lines.push(`${r.frames} frames · ${r.ms} ms mean${delta} · ${r.p90} ms p90 · ${r.p95} ms p95 · ${r.p99} ms p99`,
      `${r.over50} over 50 ms · ${r.over250} over 250 ms`);
    let gpu = 'GPU timing unavailable';
    if (e.timerQuery) {
      const coverage = `${r.gpuFrames}/${r.frames}`;
      if (r.gpuValid) gpu = `GPU ${r.gpuMs} ms (${coverage} samples)`;
      else {
        const reason = r.gpuDisjoint ? 'timer reset' : r.gpuPending ? `${r.gpuPending} pending` : 'invalid or incomplete';
        gpu = `GPU ${coverage} samples`;
        notes.push(`GPU timing omitted (${coverage}, ${reason})`);
      }
    }
    lines.push(`Game update ${r.cpuMs} ms · ${gpu} · ${r.calls} draws · ${r.triangles} triangles · ${r.programs} programs (+${r.newPrograms})`,
      'Mean ms (frames) · ' + r.views.map(v => `${v.name} ${v.ms ?? '–'} (${v.frames})`).join(' · '),
      'Slowest frames · interval / game update / wait for next callback');
    for (const f of r.worstFrames) lines.push(`#${f.frame} ${f.view}   ${f.ms} / ${f.cpuMs} / ${f.gapMs} ms`);
    if (!i && r.gpuPasses) {
      lines.push('GPU time per pass');
      for (const [pass, ms] of Object.entries(r.gpuPasses).sort((a, b) => b[1] - a[1])) lines.push(`${pass}   ${ms.toFixed(2)} ms`);
    }
    return { title, summary, notes, lines };
  });
  return { warnings, info, rows };
}

function formatReport({ warnings, info, rows }) {
  const lines = ['Ironline graphics benchmark', ...warnings, ...info];
  for (const row of rows) {
    lines.push('', row.title, row.summary.join(' · '), ...row.notes, ...row.lines);
  }
  return lines.join('\n');
}

export function benchText(out) {
  return formatReport(report(out));
}

function showResults(ui, out) {
  const details = report(out), text = formatReport(details);
  const esc = t => t.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const lines = items => items.map(esc).join('<br>');
  ui.innerHTML = `<style>
    #gfxBench header { display:flex; align-items:center; flex-wrap:wrap; gap:8px; position:sticky; top:-10px;
      padding:8px 0; background:#0a0d10; border-bottom:1px solid #414449; }
    #gfxBench header b { margin-right:auto; font:700 18px var(--font,sans-serif); }
    #gfxBench header div { display:flex; gap:8px; flex-wrap:wrap; }
    #gfxBench button { cursor:pointer; font:inherit; color:#eef2f5; background:#33383c; border:0; padding:6px 12px; }
    #gfxBench [data-bcopy] { background:#ffc83d; color:#111; }
    #gfxBench section { user-select:text; }
    #gfxBench aside { color:#ffda83; margin:6px 0; }
    #gfxBench details { border-bottom:1px solid #33383c; padding:8px 0; }
    #gfxBench summary { cursor:pointer; color:#eef2f5; }
    #gfxBench summary::marker { color:#ffc83d; }
    #gfxBench summary span { display:inline-flex; width:calc(100% - 20px); flex-wrap:wrap; justify-content:space-between; column-gap:10px; vertical-align:top; }
    #gfxBench summary em { display:flex; flex-wrap:wrap; column-gap:16px; font-style:normal; }
    #gfxBench summary small { font:inherit; }
    #gfxBench summary b { color:#ffda83; }
    #gfxBench article { margin:6px 0 0 16px; color:#ccd3da; text-wrap:pretty; }
  </style>
  <header><b>Graphics benchmark</b>
    <div><button data-bcopy>Copy results</button><button data-bclose>Close</button></div>
  </header>
  <section>
    ${details.warnings.length ? '<aside>' + lines(details.warnings) + '</aside>' : ''}
    ${details.rows.map(({title, summary, notes, lines: content}, i) => `
      <details ${i ? '' : 'open'}>
        <summary><span><b>${esc(title)}</b><em>${summary.map(s => '<small>' + esc(s) + '</small>').join('')}</em></span></summary>
        ${notes.length ? '<aside>' + lines(notes) + '</aside>' : ''}
        <article>${lines(content)}</article>
      </details>`).join('')}
    ${details.info.length ? '<details><summary>Device and settings</summary><article>' + lines(details.info) + '</article></details>' : ''}
  </section>`;
  ui.scrollTop = 0;
  ui.querySelector('[data-bcopy]').onclick = async (ev) => {
    try { await navigator.clipboard.writeText(text); ev.target.textContent = 'Copied'; } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { ev.target.textContent = document.execCommand('copy') ? 'Copied' : 'Copy failed'; } catch { ev.target.textContent = 'Copy failed'; }
      ta.remove();
    }
  };
  ui.querySelector('[data-bclose]').onclick = () => ui.remove();
}

// QA / console access: await __bench.run(__game, { framesPerView: 30, steps: [0, 3] }); __bench.text(__benchResults)
window.__bench = { run: runBenchmark, text: benchText, steps: BENCH_STEPS };
