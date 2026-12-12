import { reloadLow } from '../core/GraphicsRetry.js';

// Preserve the first error in a streak. A later error during cleanup or
// resume can be a consequence of the original, with a different stack.
function describe(error, phase, frame) {
  let message = 'Unknown error', stack;
  try {
    message = String(error?.message ?? error);
    stack = String(error?.stack || error);
  } catch { /* Even throwing a non-stringifiable object must allow recovery. */ }
  const trace = (stack || message).slice(0, 3000)
    .replace(/(?:https?|file|chrome-extension|moz-extension):\/\/[^\s)]+/g,
      url => url.split(/[?#]/)[0].split('/').pop())
    .split('\n').slice(0, 9).join('\n');
  return { frame, phase, trace, message };
}

function repairFrame(g, phases) {
  const p = g.player, cam = g.renderer?.camera;
  // A non-finite camera can keep failing Web Audio writes even with
  // the mouse released. Reset only the damaged motion, not the match.
  if (p && cam && ![p.yaw, p.pitch, p.velocity.lengthSq(), cam.position.lengthSq(),
      cam.quaternion.lengthSq(), cam.fov].every(Number.isFinite)) {
    p.repairViewMotion();
    g.aimRecoil.reset();
    g.fpcam.resetForSpawn(g.mode.range?.minHalfWidth);
    for (const spring of [g.viewmodel.swayRot, g.viewmodel.swayPos]) {
      spring.x.setScalar(0);
      spring.v.setScalar(0);
      spring.target.setScalar(0);
    }
  }
  if (phases.has('render') || phases.has('hands')) {
    // An interrupted pass may have left a temporary framebuffer bound.
    const r = g.renderer?.renderer;
    r?.resetState?.();
    r?.setRenderTarget?.(null);
    if (g.viewmodel) g.viewmodel._scopeFresh = false;
  }
  if (phases.has('effects')) g.effects?.reset?.();
}

// Keep the recovery UI independent of the renderer, the HUD and the pause menu.
export class FrameRecovery {
  constructor(game, resetClock) {
    this.game = game;
    this.profile = game.settings; // A benchmark may temporarily replace game.settings.
    this.resetClock = resetClock;
    this.failures = 0;
    this.logged = new Set();
    this.failedPhases = new Set();
    this.panel = null;
    this.retrying = false;
    game.canvas.addEventListener?.('webglcontextlost', event => {
      event.preventDefault();
      // Three can recreate its context, but this game also installs custom
      // shadow passes and keeps render targets from the original context.
      game.cancelLoadoutChange?.();
      this.stop('context');
    });
  }

  get blocked() { return this.panel !== null; }

  succeeded() { this.failures = 0; }

  record(error, phase) {
    const detail = this.lastError = describe(error, phase ?? 'game update', this.game.frame);
    if (!this.failures) {
      this.firstError = detail;
      this.failedPhases.clear();
    }
    this.failedPhases.add(detail.phase);
    const key = detail.message;
    if (!this.logged.has(key) && this.logged.size < 16) {
      this.logged.add(key);
      console.error(error);
    }
  }

  failed(error) {
    if (this.blocked) return;
    this.record(error, this.game.perf?.timing?.phase);
    if (++this.failures >= 3) return this.stop();
    // Discard the failed sample and input edges. Its successor is already
    // scheduled, so monitor that wait without requesting another frame.
    const timing = this.game.perf?.timing;
    timing?.reset();
    try { this.game.input.endFrame(); }
    catch (cleanup) { this.record(cleanup, 'input cleanup'); return this.stop(); }
    timing?.watchFirstFrame?.();
  }

  shaderTimeout() {
    // A startup deadline can expire after the context-loss event.
    if (!this.blocked) this.stop('shader');
  }

  stop(reason) {
    const g = this.game;
    // Context loss supersedes any pending retry, including an open dialog.
    this.panel?.remove();
    const panel = this.panel = document.createElement('dialog');
    g.paused = true;
    g.audio?.pausePendingActions?.();
    this.resetClock();
    g.input?.clear();
    if (document.pointerLockElement === g.canvas) g.input?.unlock();

    const live = g.started && g.match?.state === 'live';
    const reloadOnly = reason === 'context' || reason === 'shader';
    const title = reason === 'context' ? 'Graphics connection lost' :
      reason === 'shader' ? 'Graphics startup timed out' : 'Game interrupted';
    const detail = reason === 'context' ? 'The browser lost its WebGL context.' :
      reason === 'shader' ? 'The browser took too long to prepare the graphics shaders.' :
        'Several frames failed in a row. Retry to continue.';
    panel.id = 'frame-recovery';
    panel.setAttribute('aria-labelledby', 'recovery-title');
    panel.setAttribute('aria-describedby', 'recovery-detail');
    panel.innerHTML = `
      <style>
        #frame-recovery { width: min(420px, 94vw); max-height: 95vh; padding: clamp(12px, 4vw, 26px);
          color: var(--fg); background: #10161c; border: 1px solid var(--line); border-top: 3px solid var(--gold); }
        #frame-recovery::backdrop { background: rgba(4, 7, 10, .78); }
        #frame-recovery h2 { margin: 0; font: 600 26px/1 var(--font2); }
        #frame-recovery p { margin: 10px 0 16px; font: 500 16px/1.3 var(--font); }
        #frame-recovery details { margin-bottom: 16px; }
        #frame-recovery summary { cursor: pointer; color: var(--gold); overflow-wrap: anywhere; }
        #frame-recovery pre { user-select: text; white-space: pre-wrap; overflow-wrap: anywhere;
          font: 12px/1.4 monospace; max-height: 30vh; overflow: auto; }
        #frame-recovery button { padding: 8px 14px; border: 1px solid var(--faint); color: inherit;
          font: 700 15px var(--font); background: transparent; cursor: pointer; }
        #frame-recovery button:first-of-type { background: var(--gold); color: #111820; }
        #frame-recovery button + button { margin: 5px 0 0 5px; }
        #frame-recovery button:is(:hover,:focus-visible) { outline: 2px solid var(--gold2); outline-offset: 2px; }
        @media (max-height: 235px) {
          #frame-recovery { padding: 10px 14px; }
          #frame-recovery h2 { font-size: 22px; }
          #frame-recovery p { margin: 6px 0 10px; font-size: 14px; }
        }
      </style>
      <h2 id="recovery-title" tabindex="-1" autofocus>${title}</h2>
      <p id="recovery-detail">${detail}${reloadOnly ? ' Try Low for one session or reload with your usual settings.' : ''}${live ? ' Reloading ends this match.' : ''}</p>
      ${!reloadOnly && this.firstError ? '<details><summary class="cause"></summary><pre class="trace"></pre></details>' : ''}
      ${reloadOnly ? '<button class="low">Reload on Low</button>' : '<button class="retry">Retry</button>'}
      <button class="reload">Reload game</button>`;
    if (!reloadOnly && this.firstError) {
      const first = this.firstError, last = this.lastError;
      const cause = panel.querySelector('.cause');
      cause.textContent = 'Error details · ' + first.phase;
      const format = e => `Frame ${e.frame} · ${e.phase}\n${e.trace}`;
      panel.querySelector('.trace').textContent = format(first) +
        (last.trace !== first.trace || last.phase !== first.phase ? '\n\n' + format(last) : '');
    }
    panel.addEventListener('cancel', event => event.preventDefault());
    if (reloadOnly) panel.querySelector('.low').onclick = () => {
      if (panel !== this.panel) return;
      try { reloadLow(this.profile); }
      catch {
        panel.querySelector('.low').disabled = true;
        panel.querySelector('#recovery-detail').textContent = 'A temporary Low retry is unavailable here. Reload with your usual settings.' +
          (live ? ' Reloading ends this match.' : '');
      }
    };
    panel.querySelector('.reload').onclick = () => { if (panel === this.panel) window.location.reload(); };
    const retry = panel.querySelector('.retry');
    if (retry) retry.onclick = () => this.retry(panel);
    document.body.appendChild(panel);
    panel.showModal();
  }

  async retry(panel) {
    if (document.hidden || panel !== this.panel) return;
    const g = this.game;
    panel.close();
    panel.remove();
    this.panel = null;
    this.retrying = true;
    try {
      repairFrame(g, this.failedPhases);
      if (g.started && g.match.state === 'live') {
        // Use the click gesture for pointer lock. A denial leaves the normal
        // pause menu available with Resume, Settings and Leave Match.
        g.menu.open(true);
        await g.menu.play('resume');
        if (this.blocked || document.hidden) {
          g.paused = true;
          g.input.unlock();
          if (!this.blocked) g.menu.open(true);
        }
      }
    } catch (error) {
      this.record(error, 'retry');
      if (!this.blocked) this.stop();
    } finally {
      if (!this.blocked) this.failures = 0;
      this.retrying = false;
      this.resetClock();
      g.perf?.timing?.watchFirstFrame?.();
    }
  }
}
