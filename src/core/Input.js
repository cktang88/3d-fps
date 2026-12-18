// Keyboard / mouse input with pointer lock, rebindable actions and per-frame edge detection.

export const DEFAULT_BINDINGS = {
  forward: ['KeyW'],
  back: ['KeyS'],
  left: ['KeyA'],
  right: ['KeyD'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  crouch: ['KeyC', 'ControlLeft', 'ControlRight'],
  prone: ['KeyZ'],
  reload: ['KeyR'],
  interact: ['KeyF'],
  fireMode: ['KeyB'],
  melee: ['KeyV'],
  grenade: ['KeyG'],
  smoke: ['KeyH'],
  leanLeft: ['KeyQ'],
  leanRight: ['KeyE'],
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  inspect: ['KeyI'],
  map: ['KeyM'],
  scoreboard: ['Tab'],
  gunsmith: ['KeyT'],
  laser: ['KeyL'],
  fire: ['Mouse0'],
  aim: ['Mouse2'],
};

export class Input {
  constructor(element) {
    this.element = element;
    this.bindings = structuredClone(DEFAULT_BINDINGS);
    this.down = new Set();
    this.pressed = new Set();
    this.released = new Set();
    // Every press since the last frame, even several clicks of one button
    // inside a single long frame. Consumed once each by presses().
    this.pressCounts = new Map();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.resetSprintTaps();
    this.sprintTap = false;
    this.returnAction = null;
    this.inspectWeapon = null;
    this.wasCleared = false;
    this.locked = false;
    this.enabled = true;
    this.onLockChange = null;

    const active = () => this.enabled && document.pointerLockElement === element && !document.hidden;
    addEventListener('keydown', (e) => {
      // Let the menu own keyboard focus and keep its shortcuts out of the next frame of play.
      if (!active()) return;
      // Ctrl is also crouch and left Alt is walk. Keep a bound chord such as
      // Ctrl+S from opening a browser dialog while those controls are held.
      const modifier = (e.ctrlKey && (this.down.has('ControlLeft') || this.down.has('ControlRight')))
        || (e.altKey && this.down.has('AltLeft'));
      if (e.code === 'Tab' || e.code === 'Space' || e.code === 'AltLeft' ||
          (modifier && !e.metaKey && Object.values(this.bindings).some((codes) => codes.includes(e.code)))) {
        e.preventDefault();
      }
      if (!e.repeat) this._press(e.code, e.timeStamp);
    });
    addEventListener('keyup', (e) => this._release(e.code));
    element.addEventListener('mousedown', (e) => {
      if (!active()) return;
      // A mousedown is always a new press, unlike a repeating key. If the
      // matching mouseup was lost (released over browser UI or during the lock
      // prompt), still latch this click instead of ignoring it as held.
      this._press('Mouse' + e.button, e.timeStamp, true);
    });
    addEventListener('mouseup', (e) => {
      this._release('Mouse' + e.button);
      // Chrome reports the remaining buttons. Drop any whose release was missed.
      if (typeof e.buttons === 'number') this._syncButtons(e.buttons);
    });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => {
      if (!active()) return;
      if (e.ctrlKey) e.preventDefault(); // Keep Ctrl + wheel from resizing the game via browser zoom.
      this.wheel += Math.sign(e.deltaY);
    }, { passive: false });
    // The browser sends both events for a mouse. Only PointerEvent exposes the
    // individual samples behind a large movement coalesced during a slow frame.
    const coalesced = typeof globalThis.PointerEvent?.prototype?.getCoalescedEvents === 'function';
    const addMotion = ({ movementX: x, movementY: y }) => {
      // One invalid axis can permanently contaminate the camera springs
      // and make the Web Audio listener reject every subsequent frame.
      if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 600 || Math.abs(y) > 600) return false;
      this.mouseDX += x;
      this.mouseDY += y;
      return true;
    };
    addEventListener(coalesced ? 'pointermove' : 'mousemove', (e) => {
      if (!active() || (e.pointerType && e.pointerType !== 'mouse')) return;
      if (addMotion(e)) return;
      // Keep rejecting isolated lock spikes. Recover only valid constituent deltas.
      const samples = e.getCoalescedEvents?.();
      if (samples?.length > 1) for (const sample of samples) addMotion(sample);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === element;
      // A cancelled prompt can still grant the lock after the menu is usable again.
      if (this.locked && this._discardLock) {
        this.locked = false;
        this.unlock();
        return;
      }
      if (!this.locked) this.clear();
      this.onLockChange?.(this.locked);
    });
    addEventListener('blur', () => this.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clear(); });
  }

  async lock() {
    if (!this.element.requestPointerLock || document.hidden) return false;
    this._discardLock = false;
    try {
      await this._requestLock({ unadjustedMovement: true });
    } catch {
      // Fall back when raw input isn't supported. A denied retry leaves the menu usable.
      try { await this._requestLock(); } catch { /* Check the actual lock below. */ }
    }
    const locked = document.pointerLockElement === this.element;
    this._discardLock ||= document.hidden || !locked;
    if (locked && this._discardLock) this.unlock();
    return locked && !this._discardLock;
  }

  _requestLock(options) {
    const request = this.element.requestPointerLock(options);
    if (!request && document.pointerLockElement === this.element) return;
    // A lost reply must not leave the menu inert or keep recovery suspended.
    return new Promise((resolve, reject) => {
      const controller = new AbortController(), { signal } = controller;
      const finish = (settle) => {
        if (signal.aborted) return;
        controller.abort();
        clearTimeout(timer);
        settle();
      };
      const cancel = () => finish(() => { this._discardLock = true; resolve(); });
      const timer = setTimeout(cancel, 10000);
      addEventListener('pagehide', cancel, { signal });
      document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); }, { signal });
      const done = () => finish(resolve), failed = () => finish(reject);
      // A raw-input error event can arrive during the ordinary retry. Only
      // event-only browsers need these listeners. Prefer the specific promise.
      if (request?.then) request.then(done, failed);
      else {
        document.addEventListener('pointerlockchange', () => {
          if (document.pointerLockElement === this.element) done();
        }, { signal });
        document.addEventListener('pointerlockerror', failed, { signal });
      }
    });
  }

  unlock() { document.exitPointerLock?.(); }

  resetSprintTaps() {
    this._lastSprintPress = -Infinity;
    this.sprintDoubleTap = false;
  }

  _press(code, timeStamp, always = false) {
    if (this.down.has(code) && !always) return;
    this.pressCounts.set(code, (this.pressCounts.get(code) ?? 0) + 1);
    // Preserve the interval between distinct presses even if a slow frame
    // receives both, or the game clock advances less than wall time.
    if (this.bindings.sprint?.includes(code) && !this.is('sprint')) {
      const interval = timeStamp - this._lastSprintPress;
      this.sprintDoubleTap = interval >= 0 && interval < 300;
      this._lastSprintPress = timeStamp;
    }
    // A second tap within this frame must move the key to the end of the press order.
    this.pressed.delete(code);
    this.pressed.add(code);
    this.down.add(code);
  }

  _release(code) {
    if (this.down.has(code)) this.released.add(code);
    this.down.delete(code);
  }

  // MouseEvent.buttons bits: 1 left, 2 right, 4 middle, 8 back, 16 forward.
  _syncButtons(buttons) {
    for (const [button, bit] of [[0, 1], [2, 2], [1, 4], [3, 8], [4, 16]]) {
      if (!(buttons & bit) && this.down.has('Mouse' + button)) this._release('Mouse' + button);
    }
  }

  clear() {
    this.wasCleared = true;
    this.resetSprintTaps();
    this.sprintTap = false;
    this.returnAction = null;
    this.inspectWeapon = null;
    for (const c of this.down) this.released.add(c);
    this.down.clear();
    this.pressed.clear();
    this.pressCounts.clear();
    this.mouseDX = this.mouseDY = this.wheel = 0;
  }

  _matches(action, keys) {
    return this.bindings[action]?.some(code => {
      if (!keys.has(code)) return false;
      // H was unassigned before smoke was added. Respect any older binding
      // that already claimed it, including custom fire and movement keys.
      if (action === 'smoke' && code === 'KeyH') {
        for (const other in this.bindings) {
          if (other !== action && this.bindings[other]?.includes(code)) return false;
        }
      }
      return true;
    }) ?? false;
  }

  is(action) { return this._matches(action, this.down); }
  justPressed(action) { return this._matches(action, this.pressed); }
  justReleased(action) { return this._matches(action, this.released); }

  /** Number of distinct presses of an action since the last frame (0 if none). */
  presses(action) {
    if (!this.justPressed(action)) return 0;
    let n = 0;
    for (const code of this.bindings[action] ?? []) if (this.pressed.has(code)) n += this.pressCounts.get(code) ?? 1;
    return Math.max(1, n);
  }

  lastPressedIndex(actions) {
    let last = -1;
    for (const code of this.pressed) {
      for (let i = 0; i < actions.length; i++) {
        if (this.bindings[actions[i]]?.includes(code)) last = i;
      }
    }
    return last;
  }

  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY, wheel: this.wheel };
    this.mouseDX = this.mouseDY = this.wheel = 0;
    return d;
  }

  endFrame() {
    this.wasCleared = false;
    this.sprintDoubleTap = false;
    this.pressed.clear();
    this.pressCounts.clear();
    this.released.clear();
  }
}
