export class BootCompileTimeout extends Error {
  constructor() {
    super('Shader compilation did not finish after 60 seconds.');
    this.name = 'BootCompileTimeout';
  }
}

// Submit one synchronous batch with WebGLRenderer.compile. Three r186's
// compileAsync starts a private polling loop which cannot be cancelled.
// Wait for every live program, including both sides of transparent materials
// and variants no longer referenced by a material's currentProgram.
export async function bootCompile(r, submit, current = () => true) {
  const epoch = r.info, gl = r.getContext(), canvas = r.domElement, page = globalThis.document;
  const active = () => r.info === epoch && current() && !gl.isContextLost?.();
  if (!active()) return false;
  submit();
  if (!active()) return false;

  const parallel = r.extensions.has('KHR_parallel_shader_compile');
  let remaining = 60000, start = page?.hidden ? null : performance.now();
  return new Promise((resolve, reject) => {
    let timer, done = false;
    function finish(settle, value) {
      done = true;
      clearTimeout(timer);
      page?.removeEventListener?.('visibilitychange', visibility);
      canvas?.removeEventListener?.('webglcontextlost', lost);
      settle(value);
    }
    function lost() { finish(resolve, false); }
    function poll() {
      if (done) return;
      try {
        if (!active()) return finish(resolve, false);
        // isReady reads only COMPLETION_STATUS_KHR, and caches success.
        // A destroyed program has no handle and must never be queried.
        let ready = true;
        if (parallel) for (const p of epoch.programs) {
          if (p.program && !p.isReady()) ready = false;
        }
        if (ready) return finish(resolve, true);
        // Hidden tabs can still finish loading. Only visible waits count.
        if (start === null) {
          timer = setTimeout(poll, 1000);
          return;
        }
        const left = remaining - (performance.now() - start);
        if (left <= 0) return finish(reject, new BootCompileTimeout());
        timer = setTimeout(poll, Math.min(left, 10));
      } catch (error) {
        finish(reject, error);
      }
    }
    function visibility() {
      clearTimeout(timer);
      const now = performance.now();
      if (start !== null) remaining -= now - start;
      start = page.hidden ? null : now;
      poll();
    }
    if (parallel) page?.addEventListener?.('visibilitychange', visibility);
    canvas?.addEventListener?.('webglcontextlost', lost);
    // Preserve Three's short yield when no nonblocking status query exists.
    if (parallel) poll();
    else timer = setTimeout(poll, 10);
  });
}
