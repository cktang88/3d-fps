// node --test tools/qa/input_bindings.test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { Input } from '../../src/core/Input.js';

function controls() {
  const canvas = new EventTarget(), events = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.addEventListener = events.addEventListener.bind(events);
  const input = new Input(canvas);
  const emit = (type, data = {}, target = events) => {
    const event = Object.assign(new Event(type, { cancelable: true }), data);
    target.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const key = (code, options) => emit('keydown', { code, ...options });
  const wheel = () => emit('wheel', { ctrlKey: true, deltaY: -120 });
  document.pointerLockElement = canvas;
  document.dispatchEvent(new Event('pointerlockchange'));
  return { canvas, emit, input, key, wheel };
}

test('bound crouch and walk chords cancel browser defaults only in active gameplay', () => {
  const { input, key, wheel } = controls();
  const ctrl = { ctrlKey: true };
  key('ControlRight', ctrl);
  for (const code of ['KeyD', 'KeyS', 'KeyF', 'KeyR', 'Digit1']) assert(key(code, ctrl), code);
  assert(input.is('crouch') && input.is('back') && input.is('right'));
  assert(key('KeyS', { ...ctrl, repeat: true }));
  assert(!key('KeyX', ctrl), 'unbound shortcut');
  input.bindings.left = ['KeyH'];
  assert(key('KeyH', ctrl) && input.is('left'));
  assert(!key('KeyA', ctrl), 'old binding');
  assert(wheel());
  assert.equal(input.consumeMouse().wheel, -1);
  key('AltLeft', { altKey: true });
  assert(key('KeyD', { altKey: true }));
  input.enabled = false;
  assert(!key('KeyS', ctrl) && !wheel());
  input.enabled = true;
  document.pointerLockElement = null; // The change callback can run after the next event.
  assert(!key('KeyS', ctrl) && !key('Tab') && !wheel());
  assert.equal(input.consumeMouse().wheel, 0);
});

test('hiding a locked document drops queued input, even without a blur or unlock', () => {
  const { canvas, emit, input, key, wheel } = controls();
  key('KeyW'); key('ShiftLeft'); wheel();
  emit('mousemove', { movementX: 510, movementY: -29 });
  for (const hidden of [true, false]) {
    document.hidden = hidden;
    document.dispatchEvent(new Event('visibilitychange'));
    if (!hidden) break;
    key('KeyD');
    emit('mousedown', { button: 2 }, canvas);
    emit('mousemove', { movementX: 210, movementY: 40 });
    assert(!wheel());
  }
  assert(input.wasCleared && input.justReleased('forward'));
  assert.equal(input.down.size, 0);
  assert.equal(input.pressed.size, 0);
  assert.deepEqual(input.consumeMouse(), { x: 0, y: 0, wheel: 0 });
  key('ShiftLeft'); key('ShiftRight');
  assert(input.is('sprint') && !input.sprintDoubleTap, 'overlapping modifiers are one press');
});
