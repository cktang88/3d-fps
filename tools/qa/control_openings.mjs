// node tools/qa/control_openings.mjs          # 48 paired seeds, 96 openings
// node tools/qa/control_openings.mjs --smoke  # first two pairs only
// node tools/qa/control_openings.mjs --full --seeds 4  # four pairs to the final score or time limit
// node tools/qa/control_openings.mjs --full --seeds 4 --offset 4  # the next four pairs
// --full also works with --smoke. Add --details for one JSON record per run.
// Descriptive only, no balance gate.
import { registerHooks } from 'node:module';
import { parseArgs } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { setRandomSeed } from '@recast-navigation/core';
import { PerspectiveCamera } from 'three';
import { Ballistics } from '../../src/game/Ballistics.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { FPCamera } from '../../src/game/FPCamera.js';
import { Match } from '../../src/game/Match.js';
import { Player } from '../../src/game/Player.js';
import { loadDepot } from './depot_fixture.mjs';

const { values } = parseArgs({ options: {
  smoke: { type: 'boolean' }, details: { type: 'boolean' }, full: { type: 'boolean' }, seeds: { type: 'string' },
  offset: { type: 'string' },
} });
const count = Number(values.seeds ?? 48);
const offset = Number(values.offset ?? 0);
if (!Number.isSafeInteger(count) || count < 1) throw Error('--seeds expects a positive integer');
if (!Number.isSafeInteger(offset) || offset < 0) throw Error('--offset expects a non-negative integer');
const seeds = Array.from({ length: values.smoke ? Math.min(count, 2) : count }, (_, i) => 39478 + 97 * (offset + i));
const seconds = 35, hz = 30, dt = 1 / hz;

if (isMainThread) {
  // A fresh world per side keeps the crowd, animation caches and RNG state independent.
  const rows = [];
  for (const west of [0, 1]) {
    await new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { west, seeds, full: values.full } });
      worker.on('message', (row) => {
        rows.push(row);
        if (values.details) console.log(JSON.stringify(row));
      });
      worker.on('error', reject);
      worker.on('exit', (code) => code ? reject(Error('Opening simulation exited with code ' + code)) : resolve());
    });
  }
  console.log(`${rows.length} ${values.full ? 'matches' : 'openings'}, ${seeds.length} paired seeds. Regular 6v6 at ${hz} Hz.`);
  if (values.full) {
    const draws = rows.filter(r => r.winner === 'draw').length;
    const timedOut = rows.filter(r => r.endBy === 'time').length;
    const average = rows.reduce((n, r) => n + r.duration, 0) / rows.length;
    const first = rows.filter(r => r.west.entry !== r.east.entry);
    const wins = first.filter(r => {
      const westFirst = (r.west.entry ?? Infinity) < (r.east.entry ?? Infinity);
      return r.winner === (westFirst ? 'west' : 'east');
    }).length;
    console.log(`${draws} draws, ${timedOut} reached the time limit. Mean duration ${average.toFixed(2)}s.`);
    console.log(`The side that entered first won ${wins} of ${first.length} matches with a clear first entry.`);
    const contested = rows.reduce((n, r) => n + r.contested, 0) / rows.length;
    const large = rows.filter(r => r.margin > 35).length;
    const scores = (loser) => rows.filter(r =>
      Math.max(r.west.score, r.east.score) === 45 && Math.min(r.west.score, r.east.score) === loser).length;
    console.log(`Mean time contested ${contested.toFixed(2)}s (${(100 * contested / average).toFixed(1)}% of total play).`);
    console.log(`${large} of ${rows.length} matches (${(100 * large / rows.length).toFixed(1)}%) ended by more than 35 points. ` +
      `${scores(0)} ended 45–0 and ${scores(1)} ended 45–1.`);
  }
  console.log(`Entry times capped at ${values.full ? 'match end' : seconds + 's'}. Ties and missing events credit neither side with first.`);
  console.table([summarize(rows, 'west', 'east'), summarize(rows, 'east', 'west')]);
  if (values.full) {
    console.log('Absences start after first entry and include the final stretch. Loss percentages use losses only.');
    console.table(['west', 'east', 0, 1].map(group => summarizeRecovery(rows, group)));
  }
} else {
  const { west, seeds, full } = workerData;
  const g = await createGame();
  // First use builds the control ring and shared character geometry. Three
  // allocates random UUIDs for both. Keep that work outside every seeded run
  // so a single --offset replay consumes the same sequence as a batch.
  g.match.beginControl();
  g.charTemplate.instance(0);
  const { spawns } = g.level;
  if (west === 1) [spawns[0], spawns[1]] = [spawns[1], spawns[0]];
  console.info(`Team ${west} west. Nav ${g.nav.inputHash()}.`);
  for (const seed of seeds) parentPort.postMessage(await simulate(g, seed, west, full));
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

async function simulate(g, seed, west, full) {
  setRandomSeed(seed); // Recast has its own generator for nearby points.
  let state = seed;
  Math.random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  g.time = g.frame = 0;
  g.ballistics = new Ballistics(g);
  for (const obj of g.grenadeObjs) g.renderer.scene.remove(obj.mesh);
  g.grenadeObjs.length = 0;
  let result, contested = 0;
  g.onMatchEnd = outcome => { result = outcome; };
  await g.startMatch('control');
  const entry = [null, null], point = [null, null];
  const entrants = [new Set(), new Set()], progress = [];
  const lastPresent = [0, 0], longestAbsence = [0, 0];
  // The timer may need one extra tick to cross zero after floating-point subtraction.
  const limit = full ? Math.ceil(g.mode.timeLeft * hz) + 1 : seconds * hz;
  for (let i = 1; i <= limit; i++) {
    g.time += dt;
    g.frame++;
    g.match.update(dt);
    for (const b of g.bots) {
      if (!b.alive || !g.mode.control.contains(b.position)) continue;
      entry[b.team] ??= i / hz;
      entrants[b.team].add(b);
      lastPresent[b.team] = i;
    }
    for (const t of [0, 1]) {
      if (g.mode.score[t]) point[t] ??= i / hz;
      // Update on every empty tick so a team need not return to register its last gap.
      if (full && lastPresent[t]) longestAbsence[t] = Math.max(longestAbsence[t], i - lastPresent[t]);
    }
    if (g.mode.control.status === 'contested') contested++;
    if (full && (i % (30 * hz) === 0 || g.match.state === 'ended')) {
      progress.push({ seconds: i / hz, west: g.mode.score[west], east: g.mode.score[1 - west] });
    }
    for (const b of g.bots) b.update(dt);
    g.nav.update(dt);
    g.ballistics.update(dt);
    g._updateGrenades(dt);
    if (g.match.state === 'live') g.match.updateControl(0);
    g.physics.step(dt);
    if (g.match.state === 'ended') break;
  }
  const side = (t) => ({
    entry: entry[t], point: point[t], score: g.mode.score[t],
    kills: g.bots.reduce((n, b) => n + (b.team === t ? b.stats.kills : 0), 0),
    ...(full && {
      entrants: entrants[t].size, neverEntered: entry[t] === null, heldSeconds: g.mode.control.time[t],
      longestAbsenceSeconds: lastPresent[t] ? longestAbsence[t] / hz : null,
      finalAbsenceSeconds: lastPresent[t] ? (g.frame - lastPresent[t]) / hz : null,
    }),
  });
  const row = { seed, westTeam: west, west: side(west), east: side(1 - west) };
  if (!full) return row;
  if (g.match.state !== 'ended' || !result) throw Error(`Match did not finish for seed ${seed}, team ${west} west`);
  // Match reports victory relative to the human slot, which belongs to team zero.
  const winnerTeam = result === 'DRAW' ? null : result === 'VICTORY' ? g.player.team : 1 - g.player.team;
  const winner = winnerTeam === null ? 'draw' : winnerTeam === west ? 'west' : 'east';
  return {
    ...row, result, winner, winnerTeam, margin: Math.abs(row.west.score - row.east.score),
    endBy: g.mode.timeLeft <= 0 ? 'time' : 'score',
    shutout: winner !== 'draw' && g.mode.score.includes(0),
    duration: g.frame / hz, contested: contested / hz, progress,
  };
}

function summarizeRecovery(rows, group) {
  const byTeam = typeof group === 'number';
  const sides = rows.map(r => r[byTeam ? (r.westTeam === group ? 'west' : 'east') : group]);
  const won = r => (byTeam ? r.winnerTeam : r.winner) === group;
  const losses = rows.filter(r => r.winner !== 'draw' && !won(r));
  const large = losses.filter(r => r.margin > 35).length;
  const gaps = sides.map(s => s.longestAbsenceSeconds).filter(s => s !== null);
  const mean = xs => xs.length ? +(xs.reduce((n, x) => n + x, 0) / xs.length).toFixed(2) : null;
  return {
    group: byTeam ? 'team ' + group : group, wins: rows.filter(won).length, losses: losses.length,
    lossesOver35: large, pctLossesOver35: losses.length ? +(100 * large / losses.length).toFixed(1) : null,
    meanEntrants: mean(sides.map(s => s.entrants)), meanLongestGapS: mean(gaps),
    maxGapS: gaps.length ? +Math.max(...gaps).toFixed(2) : null,
  };
}

function summarize(rows, side, other) {
  const first = (key) => rows.filter(r => (r[side][key] ?? Infinity) < (r[other][key] ?? Infinity)).length;
  const mean = (key) => +(rows.reduce((n, r) => n + r[side][key], 0) / rows.length).toFixed(2);
  const times = rows.map(r => r[side].entry ?? r.duration ?? seconds).sort((a, b) => a - b);
  const mid = times.length / 2;
  return {
    side, firstEntry: first('entry'), firstPoint: first('point'),
    missedEntry: rows.filter(r => r[side].entry === null).length,
    medianSeconds: +((times[mid - 1] + times[mid]) / 2).toFixed(2),
    p90Seconds: +times[Math.ceil(times.length * 0.9) - 1].toFixed(2),
    meanScore: mean('score'), meanKills: mean('kills'),
    ...(values.full && {
      wins: rows.filter(r => r.winner === side).length,
      shutoutWins: rows.filter(r => r.winner === side && r.shutout).length,
    }),
  };
}
