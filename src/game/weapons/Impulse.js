// Exact critically damped displacement after a velocity impulse.
// Peak time is 1 / rate. Adding a second impulse preserves the current pose.
export class Impulse {
  constructor(rate) {
    this.rate = rate;
    this.reset();
  }

  reset() { this.x = this.v = 0; }

  add(peak) { this.v += peak * this.rate * Math.E; }

  update(dt) {
    if (!this.x && !this.v) return 0;
    const rate = this.rate, decay = Math.exp(-rate * dt);
    const step = (this.v + rate * this.x) * dt;
    this.x = (this.x + step) * decay;
    this.v = (this.v - rate * step) * decay;
    if (Math.abs(this.x) + Math.abs(this.v) < 1e-6) this.reset();
    return this.x;
  }
}
