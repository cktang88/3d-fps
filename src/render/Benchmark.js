import { QUALITY_PRESETS } from './Renderer.js';

/**
 * Built-in graphics benchmark (render owner). Settings → "Run graphics benchmark".
 *
 * A fixed camera tour (5 standard views, slow pan each, ADS with a magnified optic on the last one so the scope PiP
 * renders) is replayed once per step. Each step changes ONE feature on top of the player's current settings
 * (Renderer.bench overrides), waits for shaders to compile and the frame time to settle, then measures:
 *   - frame ms (rAF wall time, mean, p95, p99 and maximum) and fps,
 *   - main-thread ms inside game.update (simulation + GL submission; a GPU→CPU sync stall shows up here),
 *   - GPU ms per pass via EXT_disjoint_timer_query_webgl2 when available,
 *   - draw calls across the full update, including probe and scope passes, plus shader-program count.
 * Results: an on-screen table with "Copy results" (plain-text table for pasting into a bug report).
 */

const VIEWS = [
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
  { name: 'Low preset features', o: { ...QUALITY_PRESETS[0] } },
  { name: 'Everything above off', o: ALL_OFF },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const size = (s) => `${s?.w}x${s?.h}`;

function overlay() {
  let el = document.getElementById('gfxBench');
  if (!el) {
    el = document.createElement('div');
    el.id = 'gfxBench';
    el.style.cssText = 'position:fixed;inset:auto 16px 16px 16px;max-height:calc(100vh - 32px);overflow:auto;z-index:9999;background:rgba(10,11,12,.92);color:#e8e2d6;font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;padding:14px 16px;border:1px solid rgba(255,255,255,.12);border-radius:6px;box-shadow:0 10px 40px rgba(0,0,0,.5)';
    document.body.appendChild(el);
  }
  return el;
}

function summarize(samples) {
  const n = Math.max(1, samples.length);
  const ms = samples.reduce((a, s) => a + s.ms, 0) / n;
  const times = samples.map((s) => s.ms).sort((a, b) => a - b);
  const pct = (p) => +(times[Math.min(times.length - 1, Math.floor(times.length * p))] ?? 0).toFixed(2);
  return {
    frames: samples.length, ms: +ms.toFixed(2), p95: pct(0.95), p99: pct(0.99), maxMs: pct(1),
    fps: ms ? +(1000 / ms).toFixed(1) : 0,
    cpuMs: +(samples.reduce((a, s) => a + s.cpuMs, 0) / n).toFixed(2),
    calls: Math.round(samples.reduce((a, s) => a + s.calls, 0) / n),
  };
}

/**
 * Settings uses a timed tour ({ stepMs, settleMs, steps }). For comparable QA runs, pass
 * { framesPerView, warmupFramesPerView, steps } instead to visit identical poses at a fixed simulation step.
 */
export async function runBenchmark(g, opts = {}) {
  if (g._benchRunning) return null;
  const fixed = opts.framesPerView != null, framesPerView = opts.framesPerView;
  const fixedDt = window.__qaFixedDt || 1 / 60;
  const warmup = opts.warmupFramesPerView ?? Math.ceil(0.35 / fixedDt);
  if (fixed && (!Number.isSafeInteger(framesPerView) || framesPerView < 1 || !Number.isSafeInteger(warmup) || warmup < 0)) {
    throw new RangeError('Expected a positive integer framesPerView and a nonnegative integer warmupFramesPerView');
  }
  const stride = fixed ? warmup + framesPerView : 0, totalFrames = stride * VIEWS.length;
  g._benchRunning = true;
  const R = g.renderer, rr = R.renderer, s = g.settings, menu = g.menu;
  const timer = R.gpuTimer, wasTiming = timer.enabled, wasSkipping = window.__qaSkipRender;
  const stepMs = opts.stepMs ?? 2500, settleMs = opts.settleMs ?? 700;
  const steps = opts.steps ? BENCH_STEPS.filter((st, i) => opts.steps.includes(i)) : BENCH_STEPS;
  const ui = overlay();
  ui.innerHTML = '<b>Graphics benchmark</b> — preparing…';
  const wasStarted = g.started, wasGod = s.godMode, wasPaused = g.paused;
  const savedLoadout = structuredClone(s.loadout);
  const savedPlayer = g.player ? { pos: g.player.position.clone(), yaw: g.player.yaw, pitch: g.player.pitch } : null;
  menu?.close?.();
  R.benchRunning = true; // holds dynamic resolution at 100% of the mode's scale
  const out = { steps: [], env: {} };
  let restoreUpdate = null, frameError = null, cancelWait = null;
  // A tab can hide and return entirely between two frame callbacks. Invalidate
  // the step on the event itself, without discarding long frames in a visible tab.
  const hiddenError = new Error('The benchmark tab was hidden. Keep it visible and run the benchmark again.');
  const interrupt = () => {
    frameError ??= hiddenError;
    cancelWait?.(); // rAF may be suspended indefinitely.
  };
  const checkFrame = () => {
    if (frameError) throw frameError;
    if (document.hidden) throw hiddenError;
  };
  const raf = async () => {
    checkFrame();
    await new Promise(resolve => {
      const id = requestAnimationFrame(resolve);
      cancelWait = () => { globalThis.cancelAnimationFrame?.(id); resolve(); };
    });
    cancelWait = null;
    checkFrame();
  };
  try {
    document.addEventListener('visibilitychange', interrupt, { once: true });
    checkFrame();
    timer.enabled = false;
    if (wasSkipping) window.__qaSkipRender = false;
    if (!g.started) {
      await g.startMatch('tdm');
      checkFrame();
      // Spawn sets the simulation position. Pose each new model there before the tour freezes bot updates.
      for (const b of g.bots || []) b.model?.update(0, b);
    }
    g.paused = false;
    s.godMode = true;
    g.hud?.show(false);
    // Magnified optic so the PiP is part of the tour (restored afterwards).
    if (s.loadout.primary !== 'scar') {
      s.loadout.primary = 'scar'; g.applyLoadoutChange();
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
      const now = performance.now();
      // This interval belongs to the previous render, even on a view change or after the last sample.
      if (previous) {
        previous.ms = now - previous.start;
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
        const t = ((now - tourT0) % stepMs) / stepMs * VIEWS.length;
        vi = Math.floor(t);
        lt = t - vi;
      }
      const v = VIEWS[vi], p = g.player;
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
          const cpuMs = performance.now() - c0;
          if (fixed) {
            const internal = size(R.internalSize);
            sampledInternal ??= internal;
            if (sampledInternal !== internal || out.env.output !== size(R.outputSize) || out.env.dpr !== devicePixelRatio) {
              frameError = new Error('Resolution changed during the benchmark. Rerun it at a stable window size.');
            }
          }
          previous = { vi, start: now, cpuMs, calls: rr.info.render.calls };
        }
        return result;
      } catch (err) {
        frameError = err;
        throw err;
      } finally {
        timer.enabled = false;
      }
    };
    restoreUpdate = () => { g.update = origUpdate; for (const [b, u] of frozen) b.update = u; g.input.down.delete('Mouse2'); };

    const gl = rr.getContext();
    out.env = {
      gpu: R.gpuInfo?.name, tier: R.gpuInfo?.tier, dpr: devicePixelRatio, ua: navigator.userAgent,
      quality: QUALITY_PRESETS[s.quality]?.name, upscaling: R.upscaling, internal: size(R.internalSize),
      output: size(R.outputSize), timerQuery: timer.available, parallelCompile: !!gl.getExtension('KHR_parallel_shader_compile'),
      adaptiveLevel: s.adaptiveLevel | 0,
    };
    if (fixed) Object.assign(out.env, { framesPerView, warmupFramesPerView: warmup, fixedDt });
    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      const duration = fixed ? `${framesPerView} frames per view.` : `Takes about ${Math.round(steps.length * (stepMs + settleMs + 400) / 1000)} s.`;
      ui.innerHTML = `<b>Graphics benchmark</b> — step ${i + 1}/${steps.length}: ${st.name}<br><span style="opacity:.6">Don't touch the mouse or keyboard. ${duration}</span>`;
      tourFrame = 0;
      R.bench = { ...st.o };
      R.applySettings();
      // Shader-define changes (shadows, fog, light count) recompile: finish that before measuring.
      try { await Promise.all([rr.compileAsync(R.scene, R.camera), rr.compileAsync(R.viewScene, R.viewCamera)]); } catch { /* older drivers */ }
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
      const gpuValid = timer.available && gw.frames && (!fixed || gw.frames === samples.length);
      const internal = sampledInternal ?? size(R.internalSize);
      if (st === BENCH_STEPS[0]) out.env.internal = internal; // Dynamic resolution has settled by now.
      out.steps.push({
        name: st.name, ...summarize(samples),
        ...(fixed && { views: VIEWS.map(({ name }, i) => ({ name, ...summarize(samples.filter((s) => s.vi === i)) })) }),
        gpuMs: gpuValid ? gw.total : null, gpuPasses: gpuValid ? gw.ms : null, gpuFrames: gw.frames, gpuDisjoint: gw.disjoint,
        programs: rr.info.programs?.length ?? 0, newPrograms: (rr.info.programs?.length ?? 0) - prog0,
        internal,
      });
    }
  } catch (e) {
    out.error = String(e?.message || e);
    if (e !== hiddenError) console.error('benchmark', e);
  } finally {
    document.removeEventListener('visibilitychange', interrupt);
    timer.enabled = wasTiming;
    if (wasSkipping) window.__qaSkipRender = wasSkipping;
    restoreUpdate?.();
    R.bench = {};
    R.benchRunning = false;
    R.applySettings();
    s.godMode = wasGod;
    if (JSON.stringify(s.loadout) !== JSON.stringify(savedLoadout)) { s.loadout = savedLoadout; g.applyLoadoutChange(); }
    if (!wasStarted) { g.started = false; g.match.state = 'idle'; g.hud?.show(false); g.paused = true; menu?.open?.(false, 'settings'); } else {
      if (savedPlayer && g.player) { g.player.position.copy(savedPlayer.pos); g.player.velocity.set(0, 0, 0); g.player._syncBody?.(); g.player.yaw = savedPlayer.yaw; g.player.pitch = savedPlayer.pitch; }
      g.hud?.show(true); g.paused = wasPaused; if (wasPaused) menu?.open?.(true, 'settings');
    }
    g._benchRunning = false;
  }
  showResults(ui, out);
  window.__benchResults = out;
  return out;
}

export function benchText(out) {
  const e = out.env, base = out.steps[0];
  const lines = [];
  lines.push('Ironline graphics benchmark');
  if (out.error && !e.output) return lines.concat(out.error).join('\n');
  lines.push(`GPU: ${e.gpu} (tier ${e.tier}) · DPR ${e.dpr} · ${e.quality} · upscaling ${e.upscaling} · internal ${e.internal} → output ${e.output}`);
  lines.push(`GPU timer: ${e.timerQuery ? 'yes' : 'no (frame time only)'} · parallel compile: ${e.parallelCompile ? 'yes' : 'no'} · adaptive level ${e.adaptiveLevel}`);
  if (e.framesPerView) lines.push(`Per view: ${e.warmupFramesPerView} warm-up frames · ${e.framesPerView} timed frames · simulation step ${(e.fixedDt * 1000).toFixed(2)} ms`);
  lines.push(`UA: ${e.ua}`);
  if (out.error) lines.push('ERROR: ' + out.error);
  lines.push('');
  const head = ['step', 'frame ms', 'p95', 'p99', 'max', 'fps', 'Δ ms', 'cpu ms', 'gpu ms', 'calls', 'progs(+new)'];
  const rows = out.steps.map((r) => [
    r.name, r.ms, r.p95, r.p99 ?? '–', r.maxMs ?? '–', r.fps, base ? (r.ms - base.ms).toFixed(1) : '',
    r.cpuMs, r.gpuMs ?? '–', r.calls, `${r.programs}(+${r.newPrograms})`,
  ]);
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map((r) => String(r[i]).length)));
  const fmt = (r) => r.map((c, i) => (i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i]))).join('  ');
  lines.push(fmt(head));
  for (const r of rows) lines.push(fmt(r));
  if (out.steps.some((r) => r.frames > 0 && r.frames <= 100)) {
    lines.push('', 'For steps with 100 or fewer frames, p99 equals the longest frame.');
  }
  if (base?.views) {
    lines.push('');
    lines.push('Baseline frame ms by view: ' + base.views.map((v) => `${v.name} ${v.ms}`).join(' · '));
  }
  if (base?.gpuPasses) {
    lines.push('');
    lines.push('Baseline GPU ms per pass: ' + Object.entries(base.gpuPasses).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '));
  }
  return lines.join('\n');
}

function showResults(ui, out) {
  const text = benchText(out);
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  ui.innerHTML = `<div style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><b style="flex:1">Graphics benchmark results</b>
    <button data-bcopy style="font:inherit;padding:4px 10px;background:#d8b46a;color:#111;border:0;border-radius:3px;cursor:pointer">Copy results</button>
    <button data-bclose style="font:inherit;padding:4px 10px;background:#333;color:#ddd;border:0;border-radius:3px;cursor:pointer">Close</button></div>
    <pre style="margin:0;white-space:pre;overflow:auto">${esc(text)}</pre>`;
  ui.querySelector('[data-bcopy]').onclick = async (ev) => {
    try { await navigator.clipboard.writeText(text); ev.target.textContent = 'Copied'; } catch {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ev.target.textContent = 'Copied'; } catch { /* ignore */ } ta.remove();
    }
  };
  ui.querySelector('[data-bclose]').onclick = () => ui.remove();
}

// QA / console access: await __bench.run(__game, { framesPerView: 30, steps: [0, 3] }); __bench.text(__benchResults)
window.__bench = { run: runBenchmark, text: benchText, steps: BENCH_STEPS };
