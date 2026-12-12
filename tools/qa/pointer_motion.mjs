// node tools/qa/pointer_motion.mjs
// Desktop browsers may emit both pointermove and mousemove for the same physical motion.
import assert from 'node:assert/strict';
import { Input } from '../../src/core/Input.js';

for (const supported of [false, true]) {
  const canvas = new EventTarget(), events = new EventTarget();
  globalThis.document = new EventTarget();
  globalThis.addEventListener = events.addEventListener.bind(events);
  let reads = 0;
  class Pointer extends Event {
    constructor(x, y, samples, type) {
      super('pointermove');
      Object.assign(this, { movementX: x, movementY: y, samples, pointerType: type });
    }
    getCoalescedEvents() {
      reads++;
      return this.samples.map(([movementX, movementY]) => ({ movementX, movementY }));
    }
  }
  globalThis.PointerEvent = supported ? Pointer : undefined;
  const input = new Input(canvas);
  function lock(on) {
    document.pointerLockElement = on ? canvas : null;
    document.dispatchEvent(new Event('pointerlockchange'));
  }
  function move(x, y, samples = [], type = 'mouse') {
    if (supported) events.dispatchEvent(new Pointer(x, y, samples, type));
    if (type === 'mouse') events.dispatchEvent(Object.assign(new Event('mousemove'), { movementX: x, movementY: y }));
  }
  const expect = (x, y) => assert.deepEqual(input.consumeMouse(), { x, y, wheel: 0 });
  move(10, -14);
  lock(true);
  move(600, -600);
  move(-6, 8);
  move(25, 25, [], 'touch');
  expect(594, -592);
  assert.equal(reads, 0, 'normal motion should not request individual samples');

  move(800, 40, Array(40).fill([20, 1]));
  move(-40, -800, Array(5).fill([-8, -160]));
  if (supported) expect(760, -760);
  else expect(0, 0);

  move(601, 10, [[601, 10]]); // isolated spike
  move(750, 12); // empty sample list
  expect(0, 0);
  move(712, 9, [[4, 1], [700, 6], [8, 2]]);
  if (supported) expect(12, 3);
  else expect(0, 0);

  move(11, -3);
  move(undefined, 40);
  move(5, NaN);
  move(NaN, 0, [[NaN, 42], [7, -2], [5, undefined]]);
  move(3, 1);
  if (supported) expect(21, -4);
  else expect(14, -2);

  canvas.dispatchEvent(Object.assign(new Event('mousedown'), { button: 2 }));
  assert(input.is('aim'));
  move(70, 55);
  lock(false);
  move(880, 40, Array(40).fill([22, 1]));
  lock(true);
  assert(!input.is('aim'));
  move(12, -4);
  expect(12, -4);
  expect(0, 0);
  console.log(`${supported ? 'PointerEvent' : 'MouseEvent'} passed accumulation, spike rejection and relock.`);
}
