// node tools/qa/range_reset_motion.mjs
// Real menu actions, player, presentation and input. Stub the menu DOM and bot renderers.
import assert from 'node:assert/strict';
import { getEventListeners } from 'node:events';
import { Group, PlaneGeometry, Vector3 } from 'three';
import { init } from '@recast-navigation/core';
import { Audio } from '../../src/core/Audio.js';
import { Ballistics } from '../../src/game/Ballistics.js';
import { Match } from '../../src/game/Match.js';
import { PRACTICE_SPAWN } from '../../src/game/PracticeGallery.js';
import { Navigation } from '../../src/game/bots/Navigation.js';
import { foleyFiles, reloadCues, stepCues } from '../../src/game/weapons/ReloadCues.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, camera, lock, key, tap, mouse, move } = await inputFixture(['awm', 'p226']);
const { Menu } = await import('../../src/ui/Menu.js');
const noop = () => {};
let shells = 0, navSteps = 0;
// Use the production source scheduling and a controllable Web Audio clock.
const cues = [];
const audio = g.audio = Object.assign(new Audio(0), g.audio, {
  click: noop, ui: noop, impact: noop, footstep: noop, _out: noop,
  ctx: { state: 'running', currentTime: 0, createBufferSource() {
    const source = Object.assign(new EventTarget(), {
      connect: noop, playbackRate: {}, start(at) { this.at = at; }, stop() { this.stopped = true; },
    });
    cues.push(source);
    return source;
  } },
});
for (const name of ['ui_click', ...foleyFiles().map(([name]) => name)]) {
  audio.buffers.set(name, [name]);
}
let banner;
Object.assign(g.hud, { show: noop, banner: title => { banner = title; }, prompt: noop, hitmarker: noop, score: noop });
Object.assign(g.effects, { tracer: noop, impact: noop, shells: { spawn: () => shells++ } });
delete g._ejectShell; // Use the real simulation timer for delayed effects.
g.inventory.forEach(w => g._wireWeapon(w));
g.settings.botCount = 1;
g.settings.botDifficulty = 'regular';
g.charTemplate = { instance: () => ({ root: new Group(), onSpawn: noop, attachWeapon: noop, update: noop }) };
g.level = {
  spawns: {}, patrolPoints: [new Vector3(3, 0, -20)],
  navGeos: [new PlaneGeometry(110, 110).rotateX(-Math.PI / 2)],
};
await init();
g.nav = new Navigation(g.level);
g.nav.build();
const step = g.nav.update.bind(g.nav);
g.nav.update = dt => { navSteps++; step(dt); };
g.ballistics = new Ballistics(g);
g.match = new Match(g);
const spawn = g.match.pickSpawn.bind(g.match);
g.match.pickSpawn = a => g.mode.range ? spawn(a) : { pos: new Vector3(a.isPlayer ? 0 : 16, 0.05, 4), yaw: 0 };
g.canvas.requestPointerLock = () => lock(true);
document.exitPointerLock = () => lock(false);
let open = true;
const menu = Object.assign(Object.create(Menu.prototype), {
  game: g, open(paused) { open = true; this.paused = paused; },
  el: { classList: { contains: () => open, remove() { open = false; } }, querySelector: () => ({ focus: noop }) },
});
const frame = (n = 1) => {
  for (let i = 0; i < n; i++) {
    g.update(1 / 60);
    audio.ctx.currentTime += 1 / 60;
  }
};
const press = code => { tap(code); frame(); };
const click = () => { mouse(0, true); mouse(0, false); frame(); };
const ready = () => {
  for (let i = 0; i < 60 && g.currentWeapon.state === 'equip'; i++) frame();
  assert.equal(g.currentWeapon.state, 'idle');
};
const leave = () => { lock(false); frame(); menu.action('leave'); frame(); };
lock(false);
g.started = false;
press('KeyF');
assert(!g.match.gallery && !g.started);
g._prepareRigs = () => assert.fail('solo mode waited for a bot roster');
await menu.action('range');
assert.equal(banner, 'SHOOTING RANGE');
ready();
const gallery = g.match.gallery, vm = g.viewmodel, w = g.currentWeapon;
// Action cues of this rifle: its bolt cycle and its empty reload (ReloadCues, timed to the animation).
const boltCues = stepCues(w.stats, 'bolt', w.stats.boltTime).length;
const emptyCues = reloadCues(w.stats, 'empty', w.stats.emptyReload, { sidearm: false, action: vm._emptyAction(vm.rig) });
const N = emptyCues.length;
assert(boltCues >= 2 && N >= 3);
assert(gallery.active && g.started && !g.paused && !g.bots.length);
const reset = () => {
  const old = g.mode.range;
  press('KeyF');
  assert.equal(banner, '');
  assert(g.mode.range !== old && g.mode.range.gallery === gallery && gallery.active);
  assert(!g.matchStats.shots && !g.mode.range.points && !g.mode.range.pending.length);
  assert(!g.ballistics.bullets.length && !g._pendingShells.length && !g.grenadeObjs.length);
  assert(!vm.holstering && !vm.reloading && g.cook == null);
  assert(g.currentWeapon === w && w.ammo === w.stats.mag && g.grenades === 2);
  assert.equal(vm.throwK, 0);
  ready();
};

const ui = audio.play('ui_click', { when: 1 });
click();
assert.equal(g._pendingShells.length, 1);
reset();
assert.equal(shells, 0);
assert.equal(cues.filter(c => c.stopped).length, boltCues);
assert(!ui.stopped && !audio._pendingActions.size, 'reset cut ordinary audio or retained a cue');
click();
assert.equal(g.matchStats.shots, 1, 'previous cooldown swallowed first click after reset');
frame(90);
for (const src of cues.slice(-boltCues)) src.dispatchEvent(new Event('ended'));
assert(!audio._pendingActions.size, 'completed audio sources were retained');
// Pause before all the action cues (the first starts ~0.2 s in). Wall time and menu audio keep going.
w.ammo = 0;
press('KeyR'); frame(4);
const first = cues.slice(-N), stoppedAt = audio.ctx.currentTime, frozen = w.stateTime;
const ordinary = audio.play('ui_click', { when: 1 });
lock(false); frame(300);
assert.equal(w.stateTime, frozen);
assert(!ordinary.stopped && first.every(s => s.stopped && !getEventListeners(s, 'ended').length));
audio.pausePendingActions(); // A second event can arrive while already paused.
const resumedAt = audio.ctx.currentTime, count = cues.length;
await menu.action('resume'); frame(2);
assert.equal(cues.length, count + N);
const replay = cues.slice(-N);
for (const [i, src] of replay.entries()) {
  assert.equal(src.buffer, first[i].buffer);
  assert.equal(src.playbackRate.value, first[i].playbackRate.value);
  assert(Math.abs(src.at - resumedAt - (first[i].at - stoppedAt)) < 1e-8);
}
// Pause again after the first cues. A reset on the resume frame discards only future cues.
frame(Math.floor(w.stateDur * 60 * 0.3));
const pausedAt = audio.ctx.currentTime;
lock(false); frame(300);
assert.deepEqual(replay.map(c => !!c.stopped), replay.map(c => c.at > pausedAt));
assert(replay.some(c => c.stopped) && replay.some(c => !c.stopped));
await menu.action('resume'); reset();
assert.equal(cues.length, count + N);
assert(!audio._pendingActions.size);
// A cancelled action may still own the current slot until the holster finishes.
w.ammo = 0;
press('KeyR'); press('Digit2');
assert(g.currentWeapon === w && vm.holstering);
lock(false); frame(300);
const switched = cues.length;
await menu.action('resume'); frame();
assert.equal(cues.length, switched, 'resumed an interrupted action');
reset();
// Switching on the resume tick must not revive the held sounds. Switching
// one tick later must cancel sources already scheduled with Web Audio.
for (const wait of [0, 1]) {
  w.ammo = 0;
  press('KeyR');
  lock(false); frame(120);
  const count = cues.length;
  await menu.action('resume');
  if (wait) frame();
  press('Digit2');
  assert(vm.holstering);
  assert.equal(cues.length, count + N * wait);
  assert(cues.slice(count).every(c => c.stopped));
  assert(!audio._pendingActions.size && !audio._heldActions.length);
  reset();
}
// A reset between the last two cues of an empty reload keeps the sounds already playing and drops the last one.
w.ammo = 0;
press('KeyR');
frame(Math.floor(60 * (emptyCues[N - 2].at + emptyCues[N - 1].at) / 2));
assert(vm.reloading);
const reload = cues.slice(-N);
assert(reload[N - 2].at < audio.ctx.currentTime && reload[N - 1].at > audio.ctx.currentTime);
reset();
assert.deepEqual(reload.map(c => !!c.stopped), reload.map((c, i) => i === N - 1));
assert(cues.every(c => !getEventListeners(c, 'ended').length));
press('Digit2'); frame(3);
assert(vm.holstering);
reset();
key('KeyG', true); frame(16);
assert(g.cook > 0 && vm.throwK > 0);
reset();
key('KeyG', false);
press('KeyG');
const { mesh } = g.grenadeObjs[0];
reset();
assert(!mesh.parent);
// Use the unzoomed projection at spawn, even after zooming or resizing.
// A resize alone must never move the player.
const startZ = PRACTICE_SPAWN.pos.z, backZ = startZ + 3;
const labels = gallery.targets.map(t => gallery.uv.getX(t.label));
for (const [aspect, fov, z] of [[360 / 800, 100, backZ], [9 / 16, 100, startZ], [9 / 16, 70, backZ],
  [360 / 800, 120, startZ], [16 / 9, 100, startZ]]) {
  const oldZ = p.position.z;
  camera.aspect = g.renderer.viewCamera.aspect = aspect;
  camera.updateProjectionMatrix();
  g.renderer.viewCamera.updateProjectionMatrix();
  g.settings.fov = fov;
  frame();
  assert(Math.abs(p.position.z - oldZ) < 0.01);
  if (aspect === 9 / 16 && fov === 100) {
    mouse(2, true); frame(60); mouse(2, false);
    assert.equal(w.adsT, 1);
  }
  reset();
  assert(Math.abs(p.position.z - z) < 0.01);
  for (const t of gallery.targets) {
    assert.equal(gallery.uv.getX(t.label) === labels[t.id], z === startZ, 'stale lane distance after reset');
  }
  assert.equal(g.settings.fov, fov);
  if (fov === 100) {
    for (let i = 0; i < 60; i++) {
      gallery.update(0.1);
      for (const t of gallery.targets) for (const side of [-1, 1]) {
        const edge = t.center.clone();
        edge.x += side * t.radius;
        assert(Math.abs(edge.project(camera).x) < 1, 'practice disc cropped at spawn');
      }
    }
  }
}
// A rotation mid-session must fit both moving discs without moving the
// player or resetting the gallery. Repeat from the portrait reset position.
const resizeRange = aspect => {
  camera.aspect = g.renderer.viewCamera.aspect = aspect;
  camera.updateProjectionMatrix();
  g.renderer.viewCamera.updateProjectionMatrix();
  frame();
};
for (const fov of [70, 100]) {
  g.settings.fov = fov;
  resizeRange(16 / 9);
  reset();
  const oldTime = gallery.time;
  resizeRange(390 / 844);
  assert(gallery.time > oldTime && Math.abs(p.position.z - startZ) < 0.01);
  for (const z of [startZ, backZ]) {
    if (z === backZ) reset();
    assert(Math.abs(p.position.z - z) < 0.01);
    for (let i = 0; i < 120; i++) {
      gallery.update(0.05);
      for (const t of gallery.targets) {
        if (!t.moving) continue;
        const edge = t.center.clone();
        edge.x += Math.sign(t.home - p.position.x) * t.radius;
        assert(Math.abs(edge.project(camera).x) < 0.99, 'portrait disc left viewport');
      }
    }
  }
  // Check a frozen frame partway through zoom. A resize redraws once.
  mouse(2, true); frame(6);
  const zoom = () => Math.tan(camera.fov * Math.PI / 360) / Math.tan(g.fpcam.hipFov * Math.PI / 360);
  const ratio = zoom(), before = gallery.time;
  assert(ratio < 1 && w.adsT > 0 && w.adsT < 1);
  lock(false);
  let draws = 0;
  g.renderer.renderer.info.reset = noop;
  g.renderer.render = dt => { assert.equal(dt, 0); draws++; };
  g.renderer.internalSize = {};
  window.__qaSkipRender = false;
  resizeRange(320 / 900); frame(3);
  assert.equal(draws, 1);
  assert.equal(gallery.time, before);
  assert(Math.abs(zoom() - ratio) < 1e-6);
  window.__qaSkipRender = true;
  lock(true);
  mouse(2, false); frame(90);
  assert.equal(g.settings.fov, fov);
  resizeRange(16 / 9);
  assert(Math.abs(camera.fov - g.fpcam.vfov(fov, camera.aspect)) < 0.02);
}
// The turn on a reset frame must use the new session's unzoomed sensitivity.
for (const hz of [10, 20, 30, 60, 120, 240]) {
  mouse(2, true); frame(60);
  assert.equal(w.adsT, 1);
  mouse(2, false); tap('KeyF'); move(320, -50);
  g.update(1 / hz);
  const scale = g.settings.sensitivity * 0.022 * Math.PI / 180;
  assert(Math.abs(p.yaw + 320 * scale) < 1e-6 && Math.abs(p.pitch - 50 * scale) < 1e-6, hz + ' Hz stale zoom');
  const forward = camera.getWorldDirection(new Vector3());
  assert(Math.abs(forward.y - Math.sin(p.pitch)) < 1e-6 && Math.abs(Math.atan2(-forward.x, -forward.z) - p.yaw) < 1e-6);
  // The floor under the spawn must accept a command on the reset frame.
  tap('KeyF'); tap('Space'); g.update(1 / hz);
  assert(p.velocity.y > 0 && !p.grounded, hz + ' Hz lost jump on reset');
  tap('KeyF'); tap('KeyZ'); g.update(1 / hz);
  assert(p.prone && p.grounded, hz + ' Hz lost prone on reset');
  ready();
}
assert.equal(navSteps, 0);
// Resume can leave a model download in flight. F still resets the live
// session immediately using the equipped pair.
const loading = Promise.withResolvers();
g.settings.loadout = { primary: 'm24', secondary: 'p226', attachments: {} };
g.gunModels = { ensure: () => loading.promise, has: () => false };
const elapsed = gallery.time;
lock(false); press('KeyF');
assert.equal(gallery.time, elapsed);
const pending = g.applyLoadoutChange();
await menu.action('resume');
click();
reset();
assert(g._loadoutRequest);
const live = g.mode.range;
click();
loading.resolve();
assert.equal(await pending, false);
await new Promise(setImmediate);
assert(g.mode.range === live && g.matchStats.shots === 1, 'download caused a delayed reset');
leave();
assert(cues.slice(-2).every(c => c.stopped) && !audio._pendingActions.size);
assert(!gallery.active && !g.mode.range && !g.started);
press('KeyF');
assert(!gallery.active);
g._rigsReady = true;
await menu.startRound('tdm', 'depot'); // Confirmed map, after leaving practice.
// Keep the regular match deterministic while the player draws.
g.bots[0].update = noop;
ready();
click();
assert.equal(g.matchStats.shots, 1, 'previous cooldown swallowed first click in regular match');
press('KeyF');
assert(!gallery.active && !g.mode.range && navSteps > 0 && g.bots.length === 1);
assert.equal(g.matchStats.shots, 1);
g.match.end();
assert(cues.slice(-2).every(c => c.stopped) && !audio._pendingActions.size);
console.log('Practice reset, pause, leave and first click in regular play passed.');
