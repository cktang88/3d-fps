const LIMIT = 16;
const LONG_FRAME_MS = 50;
const ms = (t) => Math.round(t * 10) / 10;

// Close a frame at the next live callback. Its interval belongs to the work
// that preceded the gap, even when the simulation step was clamped.
export class FrameStalls {
  constructor(game) {
    this.game = game;
    this.stages = {};
    this.newMatch();
  }

  newMatch() {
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
    this.start = this.renderStart = this.end = null;
  }

  // Capture game state now, before a later menu change or respawn. Export
  // only timing and rendering counters. Never serialize settings or inputs.
  report() {
    return {
      mode: this.game.mode?.key, frames: this.frames, elapsedMs: ms(this.elapsed),
      meanMs: this.frames ? ms(this.elapsed / this.frames) : null,
      peakMs: this.frames ? ms(this.peak) : null,
      atLeast50ms: this.slow, atLeast250ms: this.severe,
      worst: this.worst, recent: this.records,
    };
  }

  begin() {
    const g = this.game;
    if (!g.started || g.paused || document.hidden || g._benchRunning ||
        window.__qaFixedDt != null || window.__qaSkipRender) return this.reset();
    const now = performance.now();
    if (this.end != null) {
      const duration = now - this.start;
      this.frames++;
      this.elapsed += duration;
      if (duration >= LONG_FRAME_MS) {
        this.slow++;
        if (duration >= 250) this.severe++;
        const record = {
          frame: this.frame, atMs: ms(this.start), frameMs: ms(duration),
          updateMs: ms(this.renderStart - this.start), renderMs: ms(this.end - this.renderStart),
          gapMs: ms(now - this.end), renderScale: this.scale, resized: this.resized,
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
    this.start = this.stageStart = now;
    this.renderStart = this.end = null;
    this.beforePrograms = g.renderer.renderer.info.programs?.length ?? 0;
    this.width = g.renderer.internalSize.w;
    this.height = g.renderer.internalSize.h;
  }

  // The same sequence runs on every live frame, including spectator frames.
  // Reuse the scratch object until a long interval actually needs a copy.
  stage(name) {
    if (this.start == null || this.renderStart != null || this.end != null) return;
    const now = performance.now();
    this.stages[name] = ms(now - this.stageStart);
    this.stageStart = now;
  }

  render() {
    // Manual updates between callbacks must not overwrite a completed sample.
    if (this.start != null && this.end == null) {
      this.stage('hudAndSettings');
      this.renderStart = this.stageStart;
    }
  }

  finish() {
    const g = this.game;
    if (this.renderStart == null || g.paused || !g.started) return this.reset();
    this.end = performance.now();
    this.frame = g.frame;
    const size = g.renderer.internalSize;
    this.w = size.w;
    this.h = size.h;
    this.scale = size.scale;
    this.resized = size.w !== this.width || size.h !== this.height;
    const { programs, render } = g.renderer.renderer.info;
    this.programs = programs?.length ?? 0;
    this.draws = render.calls;
    this.triangles = render.triangles;
  }
}
