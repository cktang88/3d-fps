// Exercise real input, the simulation, and the shipped first-person rigs without GPU rendering.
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

export async function inputFixture(ids) {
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
  g.inventory = ids.map((id) => new Weapon(id, WEAPONS[id].defaults, p));
  for (const w of g.inventory) {
    const id = w.stats.model;
    models.fp[id] = parseFP(await load('fp/' + id), id);
    models.src[id] = models.fp[id].gun;
  }
  g.viewmodel = new ViewModel(g, models);
  const events = { actions: 0, scoreboard: false };
  const loop = { update: noop };
  Object.assign(g, {
    started: true, paused: false, level: {}, match: loop, nav: loop, botOcclusion: loop,
    hud: { update: noop, scoreboard: (show) => { events.scoreboard = show; } },
    ballistics: { update: noop, fire: () => events.actions++ }, _ejectShell: noop,
    effects: { update: noop, flashLight: noop, smoke: { spawn: noop } },
    audio: { click: noop, impact: noop, updateListener: noop, setMuffle: noop, has: () => false, gunshot: noop, shot: noop },
  });
  input.onLockChange = (locked) => { g.paused = !locked; };
  function lock(locked) {
    document.pointerLockElement = locked ? canvas : null;
    document.dispatchEvent(new Event('pointerlockchange'));
  }
  lock(true);
  const key = (code, down, timeStamp = g.time * 1000) => {
    // Use the simulated clock, independent of how fast CI replays the match.
    const event = Object.assign(new Event(down ? 'keydown' : 'keyup'), { code });
    Object.defineProperty(event, 'timeStamp', { value: timeStamp });
    return keyboard.dispatchEvent(event);
  };
  const mouse = (button, down) => (down ? canvas : keyboard).dispatchEvent(
    Object.assign(new Event(down ? 'mousedown' : 'mouseup'), { button }));
  function tap(code) { key(code, true); key(code, false); }
  const move = (movementX, movementY = 0) => keyboard.dispatchEvent(
    Object.assign(new Event('mousemove'), { movementX, movementY }));
  const blur = () => keyboard.dispatchEvent(new Event('blur'));
  function equip(slot = 0) {
    input.clear();
    p.spawn(new THREE.Vector3(0, 0.03, 0), 0);
    g.slot = slot;
    const w = g.currentWeapon = g.inventory[slot];
    g.viewmodel.setWeapon(w);
    w.refill(); w.equip();
    return w;
  }
  return { g, input, p, camera, events, equip, key, tap, mouse, move, blur, lock };
}
