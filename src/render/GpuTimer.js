/**
 * GPU time per pass via EXT_disjoint_timer_query_webgl2 (render owner). TIME_ELAPSED queries can't nest, so labels
 * form a stack: push() ends the running query and starts one for the new label, pop() resumes the outer label.
 * Results arrive a few frames later (poll() never blocks: it stops at the first unavailable query).
 *
 *   timer.enabled = true;   // off by default: zero overhead
 *   timer.window()          // { frames, ms: { label: avg ms/frame }, total }
 */
export class GpuTimer {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.available = !!this.ext;
    this.enabled = false;
    this.stack = [];
    this.cur = null;
    this.passes = [];
    this.pending = [];
    this.pool = [];
    this.reset();
  }

  reset() {
    this._end();
    this.stack.length = 0;
    this._discardPending();
    this.sum = {};
    this.framesDone = 0;
    this.disjoint = 0;
  }

  // A new beginQuery replaces the old result. Recycle even queries that haven't landed yet.
  _discardPending() {
    for (const frame of this.pending) for (const pass of frame) this.pool.push(pass.q);
    for (const pass of this.passes) this.pool.push(pass.q);
    this.pending.length = this.passes.length = 0;
  }

  get on() { return this.enabled && this.available; }

  push(label) {
    if (!this.on) return;
    this._end();
    this.stack.push(label);
    this._begin(label);
  }

  pop() {
    if (!this.on) return;
    this._end();
    this.stack.pop();
    if (this.stack.length) this._begin(this.stack[this.stack.length - 1]);
  }

  _begin(label) {
    const gl = this.gl, q = this.pool.pop() || gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.cur = { q, label };
  }

  _end() {
    if (!this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.passes.push(this.cur);
    this.cur = null;
  }

  /** Call once per frame after all rendering. */
  endFrame() {
    if (!this.available) return;
    if (this.cur) { this._end(); this.stack.length = 0; }
    if (this.passes.length) { this.pending.push(this.passes); this.passes = []; }
    this.poll();
  }

  poll() {
    const gl = this.gl;
    if (!this.pending.length) return;
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      this.disjoint++;
      this._discardPending();
      return;
    }
    let i = 0;
    for (; i < this.pending.length; i++) {
      // A partially available frame would bias both the denominator and the pass breakdown.
      const frame = this.pending[i];
      if (frame.some((p) => !gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE))) break;
      for (const p of frame) {
        const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6;
        this.sum[p.label] = (this.sum[p.label] || 0) + ms;
        this.pool.push(p.q);
      }
      this.framesDone++;
    }
    if (i) this.pending.splice(0, i);
  }

  /** Average GPU ms per frame for each label since reset(). */
  window() {
    const n = Math.max(1, this.framesDone), ms = {};
    let total = 0;
    for (const [k, v] of Object.entries(this.sum)) { ms[k] = +(v / n).toFixed(3); total += v / n; }
    return { frames: this.framesDone, ms, total: +total.toFixed(3), disjoint: this.disjoint };
  }
}
