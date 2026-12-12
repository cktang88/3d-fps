// node tools/qa/sprint_input.mjs
// Replay sub-frame clicks through Input, Game.update, Rapier movement and the viewmodel.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Input } from '../../src/core/Input.js';
import { Physics } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { parseFP } from '../../src/game/weapons/FPRig.js';
import { ViewModel } from '../../src/game/weapons/ViewModel.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';

// Game imports the browser HUD's stylesheet. No pixels are needed here.
const noop = () => {}, canvas = new EventTarget(), keyboard = new EventTarget();
const gradient = () => ({ addColorStop() {} });
const context = new Proxy({ createRadialGradient: gradient, createLinearGradient: gradient,
  createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
}, { get: (o, key) => o[key] ?? noop });
globalThis.window = globalThis.self = globalThis;
window.__qaSkipRender = true;
globalThis.document = Object.assign(new EventTarget(), { createElement: () => ({ getContext: () => context }) });
globalThis.addEventListener = keyboard.addEventListener.bind(keyboard);
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1 });
registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
const g = new Game(canvas, { fov: 100, viewmodelFov: 52, adsSensMult: 1, sensitivity: 1, quality: 0 });
const input = g.input = new Input(canvas);
const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.05, 1000);
const viewCamera = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 10);
g.renderer = { camera, viewCamera, scene: new THREE.Scene(), viewScene: new THREE.Scene().add(viewCamera),
  renderer: { info: { render: { frame: 1 } } } };
g.fpcam = new FPCamera(camera, viewCamera, g.settings);
g.physics = await Physics.create();
g.physics.addStaticBox(new THREE.Vector3(0, -1, 0), new THREE.Vector3(60, 1, 60));
const p = g.player = new Player(g);
g.physics.step(1 / 60);
const manager = new THREE.LoadingManager().addHandler(/\.webp$/i, { load: (_, done) => done(new THREE.Texture()) });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
async function load(name) {
  const data = await readFile(new URL('../../public/assets/models/' + name + '.glb', import.meta.url));
  return loader.parseAsync(Uint8Array.from(data).buffer, '');
}
const models = { src: { optics: (await load('weapons/optics')).scene }, fp: {} };
g.inventory = ['m4', 'p226'].map((id) => new Weapon(id, WEAPONS[id].defaults, p));
for (const w of g.inventory) {
  const id = w.stats.model;
  models.fp[id] = parseFP(await load('fp/' + id), id);
  models.src[id] = models.fp[id].gun;
}
g.viewmodel = new ViewModel(g, models);
let actions = 0, scoreboard = false;
const loop = { update: noop };
Object.assign(g, {
  started: true, paused: false, level: {}, match: loop, nav: loop, botOcclusion: loop,
  hud: { update: noop, scoreboard: (show) => { scoreboard = show; } },
  ballistics: { update: noop, fire: () => actions++ }, _ejectShell: noop,
  effects: { update: noop, flashLight: noop, smoke: { spawn: noop } },
  audio: { updateListener: noop, setMuffle: noop, has: () => false, gunshot: noop },
});
input.onLockChange = (locked) => { g.paused = !locked; };
function lock(locked) {
  document.pointerLockElement = locked ? canvas : null;
  document.dispatchEvent(new Event('pointerlockchange'));
}
lock(true);
const key = (code, down) => keyboard.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup'), { code }));
const mouse = (button, down) => (down ? canvas : keyboard).dispatchEvent(
  Object.assign(new Event(down ? 'mousedown' : 'mouseup'), { button }));
function tap(code) { key(code, true); key(code, false); }

for (const hz of [30, 60, 120]) {
  const tick = (count = 1) => { for (let i = 0; i < count; i++) g.update(1 / hz); };
  function sprint(slot = 0) {
    input.clear();
    p.spawn(new THREE.Vector3(0, 0.03, 0), 0);
    g.slot = slot;
    const w = g.currentWeapon = g.inventory[slot];
    g.viewmodel.setWeapon(w);
    w.refill(); w.equip();
    tick(hz * 2);
    key('KeyW', true); key('ShiftLeft', true);
    tick(hz / 2);
    assert(p.sprinting && w.sprintLock > 0, `${hz} Hz failed to enter sprint`);
    actions = 0;
    return w;
  }
  for (const mode of ['held', 'tap', 'aim + tap', 'secondary tap']) {
    const label = `${hz} Hz ${mode}`, w = sprint(mode === 'secondary tap' ? 1 : 0);
    const expected = Math.ceil(w.sprintLock * hz - 1e-8);
    if (mode === 'aim + tap') mouse(2, true);
    mouse(0, true);
    if (mode !== 'held') mouse(0, false); // entire click between updates
    let frames = 0;
    do {
      tick();
      assert(++frames <= expected + 1, label + ' never cleared the sprint transition');
      assert(!p.sprinting, label + ' action left sprint active');
      if (w.sprintLock > 0) assert.equal(actions, 0, label + ' skipped the transition');
    } while (w.sprintLock > 0);
    assert(frames >= expected, label + ' shortened the transition');
    assert.equal(actions, 1, label + ' missed the first eligible frame');
    tick(hz / 2);
    if (mode === 'held') assert(actions > 1, label + ' did not continue');
    else assert.equal(actions, 1, label + ' replayed a tap');
    if (mode === 'aim + tap') assert.equal(w.adsT, 1, label + ' interrupted held aim');
  }
  sprint();
  mouse(0, true); mouse(0, false); tick();
  keyboard.dispatchEvent(new Event('blur'));
  tick(hz);
  assert.equal(actions, 0, `${hz} Hz replayed a click after losing focus`);
  sprint();
  mouse(0, true); mouse(0, false); tick();
  tap('Digit2'); tick(hz);
  assert.equal(g.slot, 1);
  assert.equal(actions, 0, `${hz} Hz carried a click across a slot change`);
  sprint();
  mouse(2, true);
  tap('Digit2'); tick(); tap('Digit1'); tick(hz * 2);
  assert.equal(g.slot, 0, `${hz} Hz lost the last slot request during holster`);
  assert.equal(g.currentWeapon.adsT, 1, `${hz} Hz lost held aim during holster`);
  const { fire, aim } = input.bindings;
  input.bindings.fire = ['KeyH']; input.bindings.aim = ['KeyJ'];
  sprint();
  key('KeyJ', true); tap('KeyH'); tick(hz);
  assert.equal(actions, 1, `${hz} Hz missed the rebound action`);
  assert.equal(g.currentWeapon.adsT, 1, `${hz} Hz missed the rebound aim`);
  Object.assign(input.bindings, { fire, aim });
  sprint();
  key('Tab', true); mouse(2, true); tap('Digit2'); tick();
  assert(scoreboard && g.viewmodel.holstering);
  const pausedAt = g.viewmodel.holsterK;
  lock(false); tick(hz / 2);
  assert(!scoreboard && !input.is('aim'), `${hz} Hz held input survived pointer loss`);
  assert.equal(g.viewmodel.holsterK, pausedAt, `${hz} Hz holster advanced during pause`);
  lock(true); tick(hz);
  assert.equal(g.slot, 1);
  assert.equal(g.currentWeapon.adsT, 0, `${hz} Hz resumed with stale held aim`);
  tap('Tab'); tick();
  assert(!scoreboard, `${hz} Hz quick Tab tap left the scoreboard open`);
  console.log(`${hz} Hz passed sprint, held input, taps, aim, focus loss, slot priority, rebinding and paused HUD.`);
}
