// node tools/qa/control_openings.mjs          # 48 paired seeds, 96 openings
// node tools/qa/control_openings.mjs --smoke  # first two pairs only
// Add --details to print one JSON record per opening. Descriptive only, no balance gate.
import { registerHooks } from 'node:module';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { PerspectiveCamera } from 'three';
import { Ballistics } from '../../src/game/Ballistics.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { Match } from '../../src/game/Match.js';
import { Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const { values } = parseArgs({ options: { smoke: { type: 'boolean' }, details: { type: 'boolean' } } });
const seeds = Array.from({ length: values.smoke ? 2 : 48 }, (_, i) => 39478 + 97 * i);
const seconds = 35, hz = 30, dt = 1 / hz;

if (isMainThread) {
  // A fresh world per side keeps the crowd, animation caches and RNG state independent.
  const rows = [];
  for (const west of [0, 1]) {
    await new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { west, seeds } });
      worker.on('message', (row) => {
        rows.push(row);
        if (values.details) console.log(JSON.stringify(row));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => code ? reject(Error('Opening simulation exited with code ' + code)) : resolve());
    });
  }
  console.log(`${rows.length} openings, ${seeds.length} paired seeds. Regular 6v6 at ${hz} Hz.`);
  console.log(`Entry times capped at ${seconds}s. Ties and missing events credit neither side with first.`);
  console.table([summarize(rows, 'west', 'east'), summarize(rows, 'east', 'west')]);
} else {
  const { west, seeds } = workerData;
  const g = await createGame();
  const { spawns } = g.level;
  if (west === 1) [spawns[0], spawns[1]] = [spawns[1], spawns[0]];
  console.info(`Team ${west} west. Nav ${g.nav.inputHash()}.`);
  for (const seed of seeds) parentPort.postMessage(await opening(g, seed, west));
}

async function createGame() {
  const depot = await loadDepot();
  globalThis.window = {};
  const hook = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
    ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
  const { Game } = await import('../../src/game/Game.js');
  hook.deregister();

  // Retain the shipped character skeletons and hitboxes. Skip rendering, sound and UI.
  const body = (name) => depot.assets.gltf.loadAsync('assets/models/characters/' + name + '.glb');
  const noop = () => {};
  const g = Object.assign(new Game(null, {}), depot, {
    settings: { botCount: 6, botDifficulty: 'regular', fov: 100 }, _rigsReady: true,
    charTemplate: new CharacterTemplate(await body('soldier'), { src: {} }, await body('soldier_tac')),
    audio: { has: () => false, gunshot: noop, footstep: noop, click: noop, impact: noop, explosion: noop },
    effects: { impact: noop, explosion: noop, muzzleFlash: noop, tracer: noop, decals: { blood: { add: noop } } },
    hud: { show: noop, banner: noop, killfeed: noop },
  });
  g.match = new Match(g);
  g.fpcam = new FPCamera(g.renderer.camera, new PerspectiveCamera(), g.settings);
  g.player = new Player(g);
  // Fill the human slot with a sixth regular bot so both sides have equal numbers.
  g.spawnPlayer = () => {
    g.player.alive = false;
    g.player.position.set(0, -50, 0);
    g.addBot(0);
    g.spawnBot(g.bots.at(-1));
  };
  return g;
}

async function opening(g, seed, west) {
  let state = seed;
  Math.random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  g.time = g.frame = 0;
  g.ballistics = new Ballistics(g);
  for (const obj of g.grenadeObjs) g.renderer.scene.remove(obj.mesh);
  g.grenadeObjs.length = 0;
  await g.startMatch('control');
  const entry = [null, null], point = [null, null];
  for (let i = 1; i <= seconds * hz; i++) {
    g.time += dt;
    g.frame++;
    g.match.update(dt);
    for (const b of g.bots) if (b.alive && g.mode.control.contains(b.position)) entry[b.team] ??= i / hz;
    for (const t of [0, 1]) if (g.mode.score[t]) point[t] ??= i / hz;
    for (const b of g.bots) b.update(dt);
    g.nav.update(dt);
    g.ballistics.update(dt);
    g._updateGrenades(dt);
    g.physics.step(dt);
  }
  const side = (t) => ({
    entry: entry[t], point: point[t], score: g.mode.score[t],
    kills: g.bots.reduce((n, b) => n + (b.team === t ? b.stats.kills : 0), 0),
  });
  return { seed, westTeam: west, west: side(west), east: side(1 - west) };
}

function summarize(rows, side, other) {
  const first = (key) => rows.filter(r => (r[side][key] ?? Infinity) < (r[other][key] ?? Infinity)).length;
  const mean = (key) => +(rows.reduce((n, r) => n + r[side][key], 0) / rows.length).toFixed(2);
  const times = rows.map(r => r[side].entry ?? seconds).sort((a, b) => a - b);
  const mid = times.length / 2;
  return {
    side, firstEntry: first('entry'), firstPoint: first('point'),
    missedEntry: rows.filter(r => r[side].entry === null).length,
    medianSeconds: +((times[mid - 1] + times[mid]) / 2).toFixed(2),
    p90Seconds: +times[Math.ceil(times.length * 0.9) - 1].toFixed(2),
    meanScore: mean('score'), meanKills: mean('kills'),
  };
}
