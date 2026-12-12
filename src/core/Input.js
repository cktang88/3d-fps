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
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.sprintTap = false;
    this.returnAction = null;
    this.wasCleared = false;
    this.locked = false;
    this.enabled = true;
    this.onLockChange = null;

    addEventListener('keydown', (e) => {
      // Let the menu own keyboard focus and keep its shortcuts out of the next frame of play.
      if (!this.locked) return;
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!this.enabled || e.repeat) return;
      this._press(e.code);
    });
    addEventListener('keyup', (e) => this._release(e.code));
    element.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      this._press('Mouse' + e.button);
    });
    addEventListener('mouseup', (e) => this._release('Mouse' + e.button));
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    // The browser sends both events for a mouse. Only PointerEvent exposes the
    // individual samples behind a large movement coalesced during a slow frame.
    const coalesced = typeof globalThis.PointerEvent?.prototype?.getCoalescedEvents === 'function';
    const addMotion = ({ movementX: x, movementY: y }) => {
      if (Math.abs(x) > 600 || Math.abs(y) > 600) return false;
      this.mouseDX += x;
      this.mouseDY += y;
      return true;
    };
    addEventListener(coalesced ? 'pointermove' : 'mousemove', (e) => {
      if (!this.locked || (e.pointerType && e.pointerType !== 'mouse')) return;
      if (addMotion(e)) return;
      // Keep rejecting isolated lock spikes. Recover only valid constituent deltas.
      const samples = e.getCoalescedEvents?.();
      if (samples?.length > 1) for (const sample of samples) addMotion(sample);
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === element;
      if (!this.locked) this.clear();
      this.onLockChange?.(this.locked);
    });
    addEventListener('blur', () => this.clear());
  }

  async lock() {
    if (!this.element.requestPointerLock) return false;
    try {
      await this._requestLock({ unadjustedMovement: true });
    } catch {
      // Fall back when raw input isn't supported. A denied retry leaves the menu usable.
      try { await this._requestLock(); } catch { return false; }
    }
    return document.pointerLockElement === this.element;
  }

  _requestLock(options) {
    const request = this.element.requestPointerLock(options);
    if (request || document.pointerLockElement === this.element) return request;
    // Older browsers return void and report the outcome only through events.
    return new Promise((resolve) => {
      const done = () => {
        document.removeEventListener('pointerlockchange', done);
        document.removeEventListener('pointerlockerror', done);
        resolve();
      };
      document.addEventListener('pointerlockchange', done);
      document.addEventListener('pointerlockerror', done);
    });
  }

  unlock() { document.exitPointerLock?.(); }

  _press(code) {
    if (this.down.has(code)) return;
    // A second tap within this frame must move the key to the end of the press order.
    this.pressed.delete(code);
    this.pressed.add(code);
    this.down.add(code);
  }

  _release(code) {
    if (this.down.has(code)) this.released.add(code);
    this.down.delete(code);
  }

  clear() {
    this.wasCleared = true;
    this.sprintTap = false;
    this.returnAction = null;
    for (const c of this.down) this.released.add(c);
    this.down.clear();
    this.pressed.clear();
    this.mouseDX = this.mouseDY = this.wheel = 0;
  }

  is(action) { return this.bindings[action]?.some((c) => this.down.has(c)) ?? false; }
  justPressed(action) { return this.bindings[action]?.some((c) => this.pressed.has(c)) ?? false; }
  justReleased(action) { return this.bindings[action]?.some((c) => this.released.has(c)) ?? false; }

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
    this.pressed.clear();
    this.released.clear();
  }
}
