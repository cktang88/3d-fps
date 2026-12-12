const LIMIT = 16;
const LONG_FRAME_MS = 50;
const ms = (t) => Math.round(t * 10) / 10;

// Close a frame at the next live callback. Its interval belongs to the work
// that preceded the gap, even when the simulation step was clamped.
export class FrameStalls {
  constructor(game) {
    this.game = game;
    this.history = [];
    this.next = 0;
    this.reset();
  }

  get records() {
    return this.history.slice(this.next).concat(this.history.slice(0, this.next));
  }

  reset() {
    this.start = this.renderStart = this.end = null;
  }

  begin() {
    const g = this.game;
    if (!g.started || g.paused || document.hidden || g._benchRunning ||
        window.__qaFixedDt != null || window.__qaSkipRender) return this.reset();
    const now = performance.now();
    if (this.end != null && now - this.start >= LONG_FRAME_MS) {
      this.history[this.next] = {
        frame: this.frame, atMs: ms(this.start), frameMs: ms(now - this.start),
        updateMs: ms(this.renderStart - this.start), renderMs: ms(this.end - this.renderStart),
        gapMs: ms(now - this.end), renderScale: this.scale, resized: this.resized,
        programs: this.programs, programDelta: this.programs - this.beforePrograms,
      };
      this.next = (this.next + 1) % LIMIT;
    }
    this.start = now;
    this.renderStart = this.end = null;
    this.beforePrograms = g.renderer.renderer.info.programs?.length ?? 0;
    this.width = g.renderer.internalSize.w;
    this.height = g.renderer.internalSize.h;
  }

  render() {
    // Manual updates between callbacks must not overwrite a completed sample.
    if (this.start != null && this.end == null) this.renderStart = performance.now();
  }

  finish() {
    const g = this.game;
    if (this.renderStart == null || g.paused || !g.started) return this.reset();
    this.end = performance.now();
    this.frame = g.frame;
    const size = g.renderer.internalSize;
    this.scale = size.scale;
    this.resized = size.w !== this.width || size.h !== this.height;
    this.programs = g.renderer.renderer.info.programs?.length ?? 0;
  }
}
