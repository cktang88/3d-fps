const LIMIT = 16;
const LONG_FRAME_MS = 50;
const ms = (t) => Math.round(t * 10) / 10;
const WINDOW = 600;
const STAGES = ['playerAndMatch', 'bots', 'navigation', 'worldPhysics',
  'cameraAndVisibility', 'hands', 'effects', 'hudAndSettings'];
const NEXT = Object.fromEntries(STAGES.map((name, i) => [name, STAGES[i + 1] ?? 'render']));

function sendCounters(g, worker) {
  const { programs, memory, render } = g.renderer.renderer.info;
  const { w, h } = g.renderer.internalSize;
  worker.postMessage({
    softwareRendererDetected: g.renderer.gpuInfo?.software ?? null,
    w, h, programs: programs?.length, textures: memory?.textures, geometries: memory?.geometries,
    calls: render.calls, triangles: render.triangles, heapBytes: performance.memory?.usedJSHeapSize,
  });
}

// The last three marker codes are reserved for synchronous menu work.
// Disarm before returning to the browser, even on errors. Paused callbacks
// have no active frame, so reset() alone would leave the worker armed.
const preparation = { loadoutCompile: 5, shaderUniforms: 6, rosterSetup: 7 };
export function watchPreparation(game, phase, work) {
  const timing = game.perf?.timing, worker = timing?.watch;
  if (!worker || timing.start != null || !game.paused || document.hidden ||
      game._benchRunning || window.__qaFixedDt != null || window.__qaSkipRender) return work();
  sendCounters(game, worker);
  worker.postMessage(game.frame * 8 + preparation[phase]);
  try { return work(); } finally { worker.postMessage(-1); }
}

// Close a frame at the next live callback. Its interval belongs to the work
// that preceded the gap, even when the simulation step was clamped.
export class FrameStalls {
  constructor(game) {
    this.game = game;
    this.stages = {};
    // Keep live pacing independent of the 50 ms stall threshold. Reuse
    // these records across matches and sort only on a report request.
    this.samples = Array.from({ length: WINDOW }, () => ({}));
    this.newMatch();
    // Keep the ordinary frame report usable if workers are unavailable.
    if (typeof Worker !== 'undefined') {
      try {
        const worker = new Worker(new URL('./HangWorker.js', import.meta.url), { type: 'module' });
        worker.onmessage = ({ data: { historical, ...data } }) => {
          this.lastHang = data;
          this.game.menu?.refreshTiming?.();
          // The worker can also deliver a previous session's saved report
          // or a later response. Only probe a wait we can still observe.
          if (historical || data.phase !== 'waitingForFrame' || data.response || data.frame === this.probedFrame ||
              !(data.at >= this.watchSince && data.observedGapMs >= 5000)) return;
          const end = this.end ?? this.firstWait;
          const current = () => this.watch === worker && end != null && (this.end ?? this.firstWait) === end
            && performance.now() - end >= 5000
            && data.frame === this.frame && data.frame === game.frame
            && this.lastHang.at === data.at && !this.lastHang.response
            && game.started && !game.paused && !game._benchRunning && !document.hidden
            && window.__qaFixedDt == null && !window.__qaSkipRender;
          if (current()) {
            this.probedFrame = data.frame;
            this.onFrameWait?.(current);
          }
        };
        worker.onerror = () => { worker.terminate(); this.watch = null; };
        this.watch = worker;
        window.addEventListener('pagehide', () => this.reset());
        document.addEventListener('freeze', () => this.reset());
      } catch { /* Worker creation may be blocked by browser policy. */ }
    }
  }

  newMatch() {
    this.watchSince = Date.now();
    this.probedFrame = null;
    // Setup can change the pending mode before a launch is confirmed.
    this.mode = this.game.mode?.key;
    // Keep the boot-time classification without including a device identifier.
    this.softwareRendererDetected = this.game.renderer?.gpuInfo?.software ?? null;
    this.history = [];
    this.next = 0;
    this.worst = null;
    this.frames = this.elapsed = this.peak = this.slow = this.severe = 0;
    this.reset();
  }

  get records() {
    return this.history.slice(this.next).concat(this.history.slice(0, this.next));
  }

  reset() {
    if (this.start != null || this.firstWait != null) this.watch?.postMessage(-1);
    this.nextCounters = 0;
    this.start = this.renderStart = this.end = this.firstWait = null;
  }

  // On Play or wake there is no completed sample to monitor yet.
  // Keep this wait separate so it cannot count as a rendered frame.
  watchFirstFrame() {
    const g = this.game;
    if (!this.watch || this.start != null || this.firstWait != null || !g.started ||
        g.match?.state !== 'live' || g.paused || g._benchRunning || g.recovery?.blocked ||
        document.hidden || window.__qaFixedDt != null || window.__qaSkipRender) return;
    this.frame = g.frame;
    this.probedFrame = null;
    this.firstWait = performance.now();
    this.watchSince = Date.now();
    this.watch.postMessage(g.frame * 8 + 4);
  }

  pacing() {
    const n = Math.min(WINDOW, this.frames);
    if (n < 10) return null;
    const count = Math.ceil(n / 10);
    const slow = this.samples.slice(0, n).sort((a, b) => b.frameMs - a.frameMs).slice(0, count);
    const mean = key => slow.reduce((total, s) => total + s[key], 0) / count;
    const cutoff = slow.at(-1).frameMs;
    const average = mean('frameMs');
    return {
      frames: n, slowFrames: count,
      p10Fps: cutoff > 0 ? ms(1000 / cutoff) : null, p90Ms: ms(cutoff),
      slowest10: {
        fps: average > 0 ? ms(1000 / average) : null, meanMs: ms(average),
        updateMs: ms(mean('updateMs')), renderMs: ms(mean('renderMs')), gapMs: ms(mean('gapMs')),
        updateStagesMs: Object.fromEntries(STAGES.map(key => [key, ms(mean(key))])),
      },
    };
  }

  // Capture game state now, before a later menu change or respawn. Export
  // only timing and rendering counters. Never serialize settings or inputs.
  report() {
    return {
      softwareRendererDetected: this.softwareRendererDetected,
      mode: this.mode, frames: this.frames, elapsedMs: ms(this.elapsed),
      meanMs: this.frames ? ms(this.elapsed / this.frames) : null,
      pacing: this.pacing(),
      peakMs: this.frames ? ms(this.peak) : null,
      atLeast50ms: this.slow, atLeast250ms: this.severe,
      worst: this.worst, recent: this.records,
      lastUnresponsiveFrame: this.lastHang,
    };
  }

  begin() {
    this.phase = 'frame timing';
    const g = this.game;
    if (!g.started || g.paused || document.hidden || g._benchRunning ||
        window.__qaFixedDt != null || window.__qaSkipRender) return this.reset();
    const now = performance.now();
    if (this.end != null) {
      const duration = now - this.start;
      const sample = this.samples[this.frames % WINDOW];
      sample.frameMs = duration;
      sample.updateMs = this.renderStart - this.start;
      sample.renderMs = this.end - this.renderStart;
      sample.gapMs = now - this.end;
      for (let i = 0; i < STAGES.length; i++) sample[STAGES[i]] = this.stages[STAGES[i]] ?? 0;
      this.frames++;
      this.elapsed += duration;
      if (duration >= LONG_FRAME_MS) {
        this.slow++;
        if (duration >= 250) this.severe++;
        const record = {
          frame: this.frame, atMs: ms(this.start), frameMs: ms(duration),
          updateMs: ms(this.renderStart - this.start), renderMs: ms(this.end - this.renderStart),
          gapMs: ms(now - this.end), renderScale: this.scale, resized: this.resized,
          probeReadPending: this.probeReadPending,
          programs: this.programs, programDelta: this.programs - this.beforePrograms,
          size: [this.w, this.h], draws: this.draws, triangles: this.triangles,
          updateStagesMs: { ...this.stages },
        };
        if (duration > this.peak) this.worst = record;
        this.history[this.next] = record;
        this.next = (this.next + 1) % LIMIT;
      }
      this.peak = Math.max(this.peak, duration);
    }
    // Numeric markers keep per-frame messages small. Detailed graphics
    // counters are sampled at most once a second, off the GPU query path.
    if (this.watch) {
      this.marker = (g.frame + 1) * 8;
      this.watch.postMessage(this.marker);
      if (now >= this.nextCounters) {
        this.nextCounters = now + 1000;
        sendCounters(g, this.watch);
      }
    }
    this.firstWait = null;
    this.start = this.stageStart = now;
    this.renderStart = this.end = null;
    this.beforePrograms = g.renderer.renderer.info.programs?.length ?? 0;
    this.width = g.renderer.internalSize.w;
    this.height = g.renderer.internalSize.h;
  }

  // The same sequence runs on every live frame, including spectator frames.
  // Reuse the scratch object until a long interval actually needs a copy.
  stage(name) {
    this.phase = NEXT[name];
    if (this.start == null || this.renderStart != null || this.end != null) return;
    const now = performance.now();
    this.stages[name] = ms(now - this.stageStart);
    this.stageStart = now;
    if (this.watch) {
      if (name === 'navigation') this.watch.postMessage(this.marker + 1);
      if (name === 'worldPhysics') this.watch.postMessage(this.marker + 2);
    }
  }

  render() {
    this.phase = 'render';
    // Manual updates between callbacks must not overwrite a completed sample.
    if (this.start != null && this.end == null) {
      this.stage('hudAndSettings');
      this.renderStart = this.stageStart;
      this.watch?.postMessage(this.marker + 3);
    }
  }

  finish() {
    const g = this.game;
    if (this.renderStart == null || g.paused || !g.started) {
      // A live Range reset can clear the sample in the middle of update.
      this.reset();
      this.watchFirstFrame();
      return;
    }
    this.end = performance.now();
    this.frame = g.frame;
    // The read can finish during the gap before the next callback.
    this.probeReadPending = !!g.viewmodel?._probeBusy;
    const size = g.renderer.internalSize;
    this.w = size.w;
    this.h = size.h;
    this.scale = size.scale;
    this.resized = size.w !== this.width || size.h !== this.height;
    const { programs, render } = g.renderer.renderer.info;
    this.programs = programs?.length ?? 0;
    this.draws = render.calls;
    this.triangles = render.triangles;
    this.watch?.postMessage(this.marker + 4);
  }
}
