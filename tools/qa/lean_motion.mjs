// Replay the held keys through the real input, player, camera and foreground rigs.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { MOVE } from '../../src/game/Player.js';
import { Bot } from '../../src/game/bots/Bot.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, key, tap, mouse, equip, camera, lock } = await inputFixture(['m4', 'p226', 'ak', 'scar']);
// Hold mode first. The Toggle default is covered at the end.
g.settings.leanMode = 'hold';
const close = (a, b, eps = 1e-4) => assert(Math.abs(a - b) < eps, `${a} differs from ${b}`);
const tick = (frames = 1, hz = 60) => { for (let i = 0; i < frames; i++) g.update(1 / hz); };
const ready = (slot = 0, x = 0) => {
  equip(slot);
  p.position.x = x;
  p._syncBody();
  g.fpcam.resetForSpawn();
  tick(60);
};

for (const [i, hz] of [30, 60, 120, 240].entries()) {
  ready(i);
  mouse(2, true);
  tick(hz, hz);
  const rig = g.viewmodel.rig, lens = g.viewmodel.viewCam;
  const start = p.position.clone();
  const side = (code, sign) => {
    key(code, true);
    tick(hz / 5, hz);
    assert(p.lean * sign > (sign === 1 ? 0.88 : 0.93) && p.lean * sign <= 1);
    tick(hz / 2, hz);
    close(p.lean, sign);
    close(camera.position.x, sign * MOVE.leanOffset);
    close(camera.position.y, p.position.y + MOVE.eyeStand - 0.08);
    close(g.fpcam.euler.z, -sign * MOVE.leanAngle);
    close(p.yaw, 0); close(p.pitch, 0);
    close(p.position.x, start.x); close(p.position.z, start.z);
    lens.updateMatrixWorld(true);
    const dot = rig.aim.point.clone().applyMatrix4(rig.root.matrixWorld).project(lens);
    assert(Math.abs(dot.x) * 960 < 1, `${rig.stats.id} sight drifted sideways at ${hz} Hz`);
    key(code, false);
  };
  side('KeyQ', -1);
  side('KeyE', 1);
  tick(Math.round(hz * 0.15), hz);
  assert(p.lean < 0.05 && p.lean >= 0);
}

ready();
key('KeyQ', true);
tick(40);
key('KeyE', true);
tick(35);
assert.equal(p.lean, 0);
key('KeyQ', false);
tap('KeyC');
tick(70);
assert(p.crouching);
close(camera.position.x, MOVE.leanCrouch, 1e-4);
g.settings.reduceMotion = true;
tick();
close(camera.position.x, MOVE.leanCrouch, 1e-4);
close(g.fpcam.euler.z, -0.25 * MOVE.leanAngle);
g.settings.reduceMotion = false;
lock(false); tick(); lock(true); tick(35);
assert.equal(p.lean, 0, 'held lean survived loss of pointer lock');

for (const action of ['sprint', 'jump', 'prone']) {
  ready();
  key('KeyE', true); tick(40);
  if (action === 'sprint') { key('KeyW', true); key('ShiftLeft', true); }
  else tap(action === 'jump' ? 'Space' : 'KeyZ');
  tick(21);
  assert(action === 'sprint' ? p.sprinting : action === 'jump' ? !p.grounded : p.prone);
  assert.equal(p.lean, 0);
}

ready();
let origin;
g.ballistics.fire = (_, point) => { origin = point.clone(); };
key('KeyQ', true); tick(40);
const previous = camera.position.clone();
key('KeyQ', false); key('KeyE', true); mouse(0, true);
tick();
assert(origin && origin.distanceTo(previous) > 0.02, 'used previous render position');
close(origin.distanceTo(p.eyePosition), 0);
close(origin.distanceTo(camera.position), 0, 0.001);
mouse(0, false);
equip();
assert.equal(p.lean, 0);
assert.equal(p.leanShift.lengthSq(), 0);

const box = (x, y, z, w, h, d) => {
  g.physics.addStaticBox(new Vector3(x, y, z), new Vector3(w, h, d));
  g.physics.step(1 / 60);
};
box(0, 0.5, -1.4, 2, 0.5, 0.8);
ready();
key('KeyQ', true); tick(40); tap('Space'); tick();
assert(p.mantle);
assert.equal(p.lean, 0);
tick(12);
assert.equal(p.leanShift.lengthSq(), 0);

// The same corner hid the entire player from perception and hit tests even when
// the render camera had a clear view around it. Reverse the setup for the other key.
const sim = new Ballistics(g);
g.actors = [p];
for (const side of [-1, 1]) {
  const x = 10 * side;
  box(x - 0.75 * side, 1.1, -1, 1, 1.1, 0.1);
  ready(0, x);
  const bot = new Bot(g, 1);
  bot.alive = true;
  bot.yaw = Math.PI;
  bot.position.set(x + 0.35 * side, 0, -7);
  bot.perceive(1 / 30);
  assert(!bot.memory.has(p));
  const code = side === 1 ? 'KeyE' : 'KeyQ';
  key(code, true); tick(40);
  const eye = bot.eye;
  assert(g.physics.lineOfSight(eye, camera.position));
  assert(!g.physics.lineOfSight(eye, p.center));
  bot.perceive(1 / 30);
  assert(bot.memory.get(p)?.visible);
  bot.target = p;
  bot._aimPart = 'chest';
  assert(g.physics.lineOfSight(eye, bot._aimPoint(bot.memory.get(p))));
  const hit = sim._hitActors({ owner: bot }, eye, camera.position.clone().sub(eye).normalize(), 10);
  assert.equal(hit?.hitbox.part, 'head');
  const [head, torso, legs] = p.getHitboxes();
  close((head.a.x + head.b.x) / 2, p.head.x);
  assert((torso.b.x - x) * side > 0 && Math.abs(torso.b.x - x) < Math.abs(head.a.x - x));
  close(legs.a.x, x); close(legs.b.x, x);
  key(code, false); tick(40); bot.perceive(1 / 30);
  assert(!bot.memory.get(p)?.visible);

  // Cross the edge of a 1 cm wall in one tick, while still holding the key.
  const base = side * 20, edge = 0.371;
  box(base + side * (edge + 0.005), 1.5, 0, 0.005, 1.5, 3);
  ready(0, base);
  p.yaw = Math.PI / 2;
  key(code, true); tick(40);
  close(p.lean, side);
  p.yaw = 0;
  for (let frame = 0; frame < 20; frame++) {
    tick();
    const [h, chest] = p.getHitboxes();
    assert(Math.abs(h.a.x - base) + h.r < edge);
    assert(Math.abs(chest.b.x - base) + chest.r < edge);
    close(camera.position.x, p.eyePosition.x);
  }
  assert(p.lean * side > 0.3);
  p.yaw = Math.PI / 2; tick();
  assert(p.lean * side < 0.8, 'lean popped out of cover');
}
// A shelf can intersect the top of the head while the eye sphere is clear.
for (const crouched of [false, true]) {
  const x = crouched ? 35 : 30;
  box(x + 0.475, crouched ? 1.31 : 1.86, 0, 0.1, 0.12, 1);
  ready(0, x);
  if (crouched) { tap('KeyC'); tick(70); }
  key('KeyE', true); tick(45);
  const [head] = p.getHitboxes();
  assert(p.lean > 0.25 && head.b.x + head.r < x + 0.375, 'top of head crossed the shelf');
}

// A fatal landing can happen inside the same movement tick as the lean input.
g.onPlayerDamaged = g.onActorKilled = () => {};
p.spawn(new Vector3(40, 15, 0), 0);
p.health = 1;
for (let frame = 0; frame < 120 && p.alive; frame++) {
  p.update(1 / 60, { moveX: 0, moveY: 0, leanRight: true });
  g.physics.step(1 / 60);
}
assert(!p.alive);
assert.equal(p.lean, 0);

// Toggle mode, the default: a tap latches the lean. The same key returns
// upright, the other key switches sides, and play continues while leaning.
g.settings.leanMode = 'toggle';
const leaning = (side, label) => assert(Math.abs(p.lean - side) < 0.01, `${label}: lean ${p.lean}`);
const upright = (label) => { assert.equal(p.lean, 0, label); assert.equal(g._leanToggle, 0, label); };
ready(0, -40);
tap('KeyQ'); tick(40); leaning(-1, 'tap Q');
tick(120); leaning(-1, 'latched lean released by itself');
key('KeyD', true); mouse(2, true); tick(40);
leaning(-1, 'strafing and aiming');
assert(p.position.x > -39.5, 'did not move while leaning');
mouse(0, true); tick(5); mouse(0, false); mouse(2, false); key('KeyD', false); tick(20);
leaning(-1, 'firing');
tap('KeyC'); tick(70); assert(p.crouching); leaning(-1, 'crouching');
tap('KeyC'); tick(70); assert(!p.crouching);
tap('KeyE'); tick(40); leaning(1, 'E switched sides');
tap('KeyE'); tick(40); upright('E again returned upright');
tap('KeyE'); tap('KeyQ'); tick(40); leaning(-1, 'the later of two taps in one frame');
tap('KeyQ'); tick(40); upright('Q again returned upright');

// Remapped keys keep working.
g.input.bindings.leanLeft = ['KeyX'];
tap('KeyQ'); tick(40); upright('old key after a remap');
tap('KeyX'); tick(40); leaning(-1, 'remapped key');
g.input.bindings.leanLeft = ['KeyQ'];
tap('KeyQ'); tick(40); upright('restored key');

// Hold mode drops a latched lean at once.
tap('KeyE'); tick(40); leaning(1, 'before switching mode');
g.settings.leanMode = 'hold'; tick(40); upright('hold mode kept a latch');
g.settings.leanMode = 'toggle';

// Leaving a planted stance ends the latch; it does not come back afterwards.
for (const action of ['sprint', 'jump', 'prone', 'menu', 'death']) {
  ready(0, -40);
  tap('KeyE'); tick(40); leaning(1, action + ' setup');
  if (action === 'sprint') { key('KeyW', true); key('ShiftLeft', true); tick(20); assert(p.sprinting); key('KeyW', false); key('ShiftLeft', false); }
  else if (action === 'jump') { tap('Space'); tick(); assert(!p.grounded); }
  else if (action === 'prone') { tap('KeyZ'); tick(40); assert(p.prone); tap('KeyZ'); tick(60); assert(!p.prone); }
  else if (action === 'menu') { lock(false); tick(); lock(true); }
  else {
    p.takeDamage(1000, null, {}); tick(); assert(!p.alive);
    p.spawn(new Vector3(-40, 0.03, 0), 0);
  }
  tick(60);
  upright(action + ' kept the lean');
}
// A tap while sprinting is dropped rather than waiting for the sprint to end.
ready(0, -40);
key('KeyW', true); key('ShiftLeft', true); tick(20);
tap('KeyQ'); tick(5); key('KeyW', false); key('ShiftLeft', false); tick(60);
upright('tap during a sprint');
// Vaults and climbs end it too.
ready();
tap('KeyQ'); tick(40); tap('Space'); tick();
assert(p.mantle); upright('mantle');
tick(60); upright('after the mantle');
// A wall limits a latched lean without ending it. Clearing the wall restores the full lean.
ready(0, 20);
tap('KeyE'); tick(40);
assert(p.lean > 0.3 && p.lean < 0.99, `wall did not limit the lean: ${p.lean}`);
assert.equal(g._leanToggle, 1);
p.position.x = 19; p._syncBody(); tick(40);
leaning(1, 'after clearing the wall');

// The setting is offered next to the other input options and persists.
const { Menu, DEFAULT_SETTINGS, loadSettings, saveSettings } = await import('../../src/ui/Menu.js');
assert.equal(DEFAULT_SETTINGS.leanMode, 'toggle');
const menu = Object.assign(Object.create(Menu.prototype), { s: { ...DEFAULT_SETTINGS }, game: g });
const page = menu.settingsHtml();
for (const v of ['toggle', 'hold']) assert.match(page, new RegExp(`data-seg="leanMode" data-v="${v}"`));
assert(page.indexOf('data-seg="leanMode"') > page.indexOf('data-set="holdCrouch"'), 'lean mode not with the other input options');
assert(page.indexOf('data-seg="leanMode"') < page.indexOf('<h3>Conditions'), 'lean mode not in the Mouse card');
assert.match(menu.controlsHtml(), /tap again/);
menu.s.leanMode = 'hold';
assert.match(menu.controlsHtml(), /Hold to lean/);
let stored;
globalThis.localStorage = { setItem: (_, data) => { stored = data; }, getItem: () => stored };
saveSettings({ ...DEFAULT_SETTINGS, leanMode: 'hold' });
assert.equal(loadSettings().leanMode, 'hold');
saveSettings({ ...DEFAULT_SETTINGS, leanMode: 'toggle' });
assert.equal(loadSettings().leanMode, 'toggle');
for (const bad of ['sideways', 1, null]) {
  stored = JSON.stringify({ leanMode: bad });
  assert.equal(loadSettings().leanMode, 'toggle', `bad saved lean mode ${bad}`);
}
console.log('Q/E camera, input, clipping, cover visibility and body alignment passed at 30–240 Hz.');
console.log('Toggle lean latched through movement, aim, fire and crouch, and ended on sprint, jump, prone, menu, death and vault.');
