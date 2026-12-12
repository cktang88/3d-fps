// node tools/perf/actor_matrices.mjs [--low|--medium] [--smoke] [--verify|--pacing]
// By default only actor matrix propagation is timed. --pacing skips the
// reference traversal and times the game update. No WebGL or FPS estimates.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { parseArgs } from 'node:util';

const { values: { smoke, low, medium, verify, pacing } } = parseArgs({ options: {
  smoke: { type: 'boolean' }, low: { type: 'boolean' }, verify: { type: 'boolean' },
  medium: { type: 'boolean' }, pacing: { type: 'boolean' },
} });
assert(!(low && medium), 'Select only one preset');
assert(!(verify && pacing), 'Time a separate run without the forced reference traversal');
const hz = 60, warm = smoke ? 180 : 900, frames = smoke ? 180 : 1200;
const seeds = { imports: 7577, depot: 4449, match: 11245 };
function seedJS(seed) {
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// MathUtil shuffles camera shake noise at module evaluation. Even tiny camera changes can
// move an actor across the threshold for sampling a new pose. Keep game imports dynamic.
seedJS(seeds.imports);
const { inputFixture } = await import('../qa/input_fixture.mjs');
const { loadDepot } = await import('../qa/depot_fixture.mjs');
const { CharacterTemplate } = await import('../../src/game/bots/Character.js');
const { Bot } = await import('../../src/game/bots/Bot.js');
const { Player } = await import('../../src/game/Player.js');
const { BotOcclusion } = await import('../../src/render/Occlusion.js');
const { GunModels } = await import('../../src/game/weapons/GunModels.js');
const { Ballistics } = await import('../../src/game/Ballistics.js');
const { Match } = await import('../../src/game/Match.js');
const { setRandomSeed } = await import('@recast-navigation/core');
const THREE = await import('three');

seedJS(seeds.depot);
const { level, nav, physics, assets, materials, renderer } = await loadDepot();
// A fixed light enables the probe scheduler in the headless Depot fixture, which omits the sky.
level.sun = new THREE.DirectionalLight(new THREE.Color(1, 0.68, 0.42), 3.8);
level.sunDir = new THREE.Vector3(-0.55, 0.42, 0.6).normalize();
const body = id => assets.gltf.loadAsync('assets/models/characters/' + id + '.glb');
const a = await body('soldier'), b = await body('soldier_tac');
const { g, key, mouse, move } = await inputFixture(['vss', 'p226', 'm4', 'ak', 'm24', 'mp5', 'scar', 'm870']);
Object.assign(g, { level, nav, physics, assets, materials, _rigsReady: true });
const models = g.gunModels = g.viewmodel.models;
for (const id of Bot.modelKeys) {
  assert(models.src[id], 'Missing bot model ' + id);
  GunModels.prototype._prepGun.call(models, id, models.src[id]);
}
g.inventory.length = 2;
g.renderer.scene = renderer.scene;
g.charTemplate = new CharacterTemplate(a, models, b);
g.charTemplate.camera = g.renderer.camera;
await g.charTemplate.prepareBotModels(Bot.modelKeys);
const noop = () => {};
g.renderer.setDamage = noop;
Object.assign(g.audio, { footstep: noop, click: noop, whiz: noop, play: noop, impact: noop, explosion: noop, concussion: noop, ui: noop });
Object.assign(g.hud, { banner: noop, prompt: noop, killfeed: noop, damageFrom: noop, flash: noop });
Object.assign(g.effects, { impact: noop, explosion: noop, tracer: noop, muzzleFlash: noop, decals: { blood: { add: noop } } });
g.player = new Player(g);
for (const w of g.inventory) w.owner = g.player;
g.match = new Match(g);
g.ballistics = new Ballistics(g);
g.botOcclusion = new BotOcclusion(g);
g.currentWeapon = g.inventory[0];
g.slot = 0;
Object.assign(g.settings, { botCount: 8, botDifficulty: 'regular', godMode: true });
setRandomSeed(seeds.match);
seedJS(seeds.match);
g.match.start('control');
assert.equal(g.bots.length, 15);
g.paused = false;
g.time = g.frame = 0;
g.player.spawn(new THREE.Vector3(3.7, 0.06, -8.3), 2.7);

const r = g.renderer.renderer, scene = g.renderer.scene;
const features = low ? { pip: 256, pipEvery: 2, probe: 0 } :
  medium ? { pip: 384, pipEvery: 2, probe: 4 } : { pip: 512, pipEvery: 1, probe: 2 };
g.renderer.features = features;
g.viewmodel.applyFeatures(features);
window.__qaSkipRender = false;

// Use the production game, camera and visibility sequence. Instead of submitting the
// world, visit only direct actor roots, including a second body while a corpse settles.
const each = fn => {
  for (const bot of g.bots) {
    fn(bot.model);
    if (bot.corpse) fn(bot.corpse);
  }
};
const normal = m => m.root.updateMatrixWorld(true);
// Bypass the bot root's early return, leaving both draw markers untouched. A third
// camera in the same frame can still reuse the original pose after this reference pass.
const forced = m => THREE.Group.prototype.updateMatrixWorld.call(m.root, true);
const cpu = () => {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
};
const pass = () => ({ normal: [], forced: [], actualMs: 0, forcedMs: 0, checked: 0 });
const first = pass(), extra = pass();
let lastFrame = -1, compositions = 0;
const updateMatrix = THREE.Object3D.prototype.updateMatrix;
const firstCompositions = { normal: 0, forced: 0 };
const counts = { main: 0, scope: 0, probe: 0, triple: 0, extra: 0, reused: 0, reveals: 0 };
if (verify) {
  // Count local compositions during traversal only. Verification is not a timing run.
  THREE.Object3D.prototype.updateMatrix = function () {
    compositions++;
    return updateMatrix.call(this);
  };
  // Count actual track samples outside the timed matrix passes. Both bodies
  // keep their actions through respawns. Leave unrelated mixers untouched.
  counts.botTrackEvaluations = 0;
  for (const bot of g.bots) for (const { mixer } of [bot.model, bot.spareModel]) {
    for (const action of mixer._actions) for (const track of action._interpolants) {
      const evaluate = track.evaluate;
      track.evaluate = function (time) {
        if (g.frame > warm) counts.botTrackEvaluations++;
        return evaluate.call(this, time);
      };
    }
  }
}
const hidden = new WeakSet();
const hash = verify && createHash('sha256');
let matrices = new Float64Array(4096), offset = 0;
const local = new THREE.Matrix4();
function save(node) {
  if (!node.matrixAutoUpdate && !local.compose(node.position, node.quaternion, node.scale).equals(node.matrix)) {
    throw Error('Stale local ' + node.name + ' on frame ' + g.frame);
  }
  if (offset === matrices.length) {
    const bigger = new Float64Array(offset * 2);
    bigger.set(matrices);
    matrices = bigger;
  }
  matrices.set(node.matrixWorld.elements, offset);
  offset += 16;
}
function check(node) {
  for (const value of node.matrixWorld.elements) {
    if (value !== matrices[offset++]) throw Error('Stale ' + node.name + ' matrix on frame ' + g.frame);
  }
}
function draw(camera) {
  const measured = g.frame > warm, repeat = g.frame === lastFrame;
  lastFrame = g.frame;
  if (measured) {
    if (camera) counts[camera === g.viewmodel.scopeCam ? 'scope' : 'probe']++;
    else counts.main++;
    if (camera && repeat) counts.triple++;
    if (repeat) {
      counts.extra++;
      each(m => {
        if (m.root._drawFrame === g.frame) counts.reused++;
        if (hidden.has(m) && !m._occHidden) counts.reveals++;
      });
    }
    each(m => m._occHidden ? hidden.add(m) : hidden.delete(m));
  }
  if (pacing) return each(normal);
  const stats = repeat ? extra : first;
  compositions = 0;
  const t0 = cpu(), w0 = performance.now();
  each(normal);
  const w1 = performance.now(), t1 = cpu();
  if (verify) {
    if (measured && !repeat) firstCompositions.normal += compositions;
    offset = 0;
    each(m => m.root.traverse(save));
    if (!camera) hash.update(matrices.subarray(0, offset));
  }
  // A first pass may be a probe or the scope. Check its result before a
  // full traversal can mask stale body or prop transforms on a later draw.
  compositions = 0;
  const t2 = cpu(), w2 = performance.now();
  each(forced);
  const w3 = performance.now(), t3 = cpu();
  if (measured) {
    stats.actualMs += t1 - t0;
    stats.forcedMs += t3 - t2;
    stats.normal.push(w1 - w0);
    stats.forced.push(w3 - w2);
    if (verify && !repeat) firstCompositions.forced += compositions;
  }
  if (verify) {
    const size = offset;
    offset = 0;
    each(m => m.root.traverse(check));
    assert.equal(offset, size);
    stats.checked++;
  }
}
r.info.reset = noop;
Object.assign(r, {
  getRenderTarget: () => null, setRenderTarget: noop, shadowMap: { autoUpdate: false },
  readRenderTargetPixelsAsync: async () => {},
  render(s, camera) { if (s === scene) draw(camera); },
});
g.renderer.render = () => { r.info.render.frame++; draw(null); };
const samples = [];
let botStart, botMs;
if (pacing) g.perf = { timing: {
  stage(name) {
    if (name === 'playerAndMatch') botStart = performance.now();
    if (name === 'bots') botMs = performance.now() - botStart;
  },
  render: noop,
} };
for (let i = 0; i < warm + frames; i++) {
  const step = i % (hz * 3);
  if (!step || step === hz * 1.5) {
    key('KeyA', !step);
    key('KeyD', !!step);
  }
  if (step === hz || step === hz * 2) mouse(2, step === hz);
  move(Math.cos(step / hz * 2.094) * 9, Math.sin(step / hz * 2.094) * 0.5);
  const start = pacing && performance.now();
  g.update(1 / hz);
  if (pacing && i >= warm) samples.push({ ms: performance.now() - start, botMs });
  // Complete a simulated asynchronous readback before the next tick.
  if (g.viewmodel._probeBusy) await new Promise(resolve => setImmediate(resolve));
}
if (verify) {
  THREE.Object3D.prototype.updateMatrix = updateMatrix;
  assert.equal(first.checked, warm + frames);
  assert(extra.checked >= counts.extra);
  assert(counts.botTrackEvaluations > 0);
}
assert.equal(counts.main, frames);
assert.equal(counts.extra, counts.scope + counts.probe);
assert(counts.reused > 0 && counts.scope > 0, 'No repeated actor draws exercised');
assert.equal(counts.probe === 0, !!low);
const round = x => Number(x.toFixed(5));
const details = { node: process.version, nav: nav.inputHash(), seeds, hz, warm, frames, features, counts, score: g.mode.score };
if (pacing) {
  samples.sort((a, b) => b.ms - a.ms);
  const tail = samples.slice(0, Math.ceil(frames / 10));
  const mean = key => round(tail.reduce((sum, s) => sum + s[key], 0) / tail.length);
  const median = (samples[Math.floor((frames - 1) / 2)].ms + samples[Math.floor(frames / 2)].ms) / 2;
  console.log(JSON.stringify({ ...details, updateMs: {
    median: round(median), p90: round(tail.at(-1).ms),
    slowest10Mean: mean('ms'), botsOnSlowest10: mean('botMs'),
  } }));
} else {
  assert.equal(first.normal.length, frames);
  assert.equal(extra.normal.length, counts.extra);
  const median = a => round(a.sort((x, y) => x - y)[a.length >> 1]);
  const perFrame = ({ actualMs, forcedMs }) => ({
    normal: round(actualMs / frames), forced: round(forcedMs / frames), saved: round((forcedMs - actualMs) / frames),
  });
  const medians = ({ normal, forced }) => ({ normal: median(normal), forced: median(forced) });
  console.log(JSON.stringify({
    ...details,
    firstVisit: {
      cpuMsPerFrame: perFrame(first), medianElapsedMs: medians(first),
      ...(verify && { checkedIncludingWarmup: first.checked, compositions: firstCompositions }),
    },
    cpuMsPerFrame: perFrame(extra),
    medianElapsedMsPerExtraDraw: medians(extra),
    ...(verify && { checkedIncludingWarmup: extra.checked, poseDigest: hash.digest('hex') }),
  }));
}
