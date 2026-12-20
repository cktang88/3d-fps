// Use a browser task boundary. Waiting for a resolved promise would keep
// running microtasks before the browser can process input or paint.
export function yieldTask() {
  return globalThis.scheduler?.yield ? globalThis.scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
}

// A monotonic clock also catches time spent inside native calls. Only yield
// between whole operations, never halfway through an update or a GL pass.
export class TaskBudget {
  constructor(ms = 5) {
    this.ms = ms;
    this.until = performance.now() + ms;
  }
  get spent() { return performance.now() >= this.until; }
  async pause() {
    await yieldTask();
    this.until = performance.now() + this.ms;
  }
}
