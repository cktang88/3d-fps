// node tools/qa/jank_contacts.mjs
// Replay the browser suite with a small, known boot mesh. No game, renderer or assets.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { Float32BufferAttribute, Group, Matrix4, Object3D, Vector3 } from 'three';

const suite = await readFile(new URL('./suites/h_bot_jank.script.js', import.meta.url), 'utf8');
const V = () => new Vector3();
function replay(frames) {
  const bones = Object.fromEntries(['hips', 'lFoot', 'lToe', 'rFoot', 'rToe', 'lHand', 'rHand'].map((k) => [k, new Object3D()]));
  // The middle of a bevel can support a rolling boot even when its bottom and
  // outermost points are both clear. Indices 6 and 8 exercise diagonal and shallow tilt.
  const bind = [...Array(4).fill([0, 0, 0]), [0.3, 0.18, 0], [0, 0.18, 0.3], [0.11, 0.06, 0.11],
    [-0.25, 0.15, 0], [-0.12, 0.025, 0]];
  const root = new Group(), soles = bind.map(V);
  bones.head = new Object3D();
  root.add(bones.head);
  root.add(Object.assign(new Object3D(), {
    isSkinnedMesh: true, bindMatrix: new Matrix4(),
    skeleton: { bones: ['LeftFoot', 'LeftToe', 'RightFoot', 'RightToe'].map((name) => ({ name })) },
    geometry: { attributes: { position: new Float32BufferAttribute(bind.flat(), 3),
      skinIndex: new Float32BufferAttribute(bind.map((_, i) => i < 4 ? i : 0), 1) } },
    getVertexPosition: (i, p) => p.copy(soles[i]),
  }));
  const locks = [0, 1].map(() => ({ anchor: 0, locked: true, w: 1, P: V() }));
  const model = { root, model: root, bones, _fl: locks, _footLockOn: true, mixer: { _actions: [] }, tpl: {} };
  const bot = { model, position: V(), velocity: V(), yaw: 0, update() {} };
  const game = { bots: [bot], charTemplate: model.tpl, mode: {}, player: { position: V(), velocity: V() },
    renderer: { camera: { position: V() } }, physics: {}, onActorKilled() {} };
  const qa = { god() {}, releaseAll() {}, nanScan: () => [], r: (n, d = 2) => typeof n === 'number' ? +n.toFixed(d) : n,
    sim(seconds, dt, sample) {
      for (const [i, f] of frames.entries()) {
        game.time = i * dt;
        bot.alive = !f.dead; root.visible = bot.alive || !!f.hips; bot.jumpY = f.jump || 0;
        if (f.hips) bones.hips.position.set(...f.hips);
        bot.position.x = f.root || 0; bot.velocity.z = f.speed || 0;
        if (f.swap) bot.model = { ...model };
        bot.model.dying = f.dying; bot.model.lastHit = f.lastHit;
        bot.model._lodAcc = f.stale ? dt : 0; bot.model._hidden = !!f.hidden;
        bones.head.rotation.x = f.flip ? Math.PI : 0;
        const left = f.left ?? 0, right = f.right ?? 0, lift = f.lift || 0;
        game.physics.raycast = (p, dir) => dir.y < 0 && !f.missing
          ? { point: new Vector3(p.x, p.x < 0 ? left : right, p.z) } : null;
        Object.assign(locks[0], { anchor: f.anchor || 0, step: f.step, locked: !f.free, w: f.w ?? (f.free ? 0 : 1) });
        const z = f.z || 0, ankle = f.ankle ?? 0.112;
        bones.lFoot.position.set(-0.2, left + lift + ankle, z + (f.heel || 0));
        bones.lToe.position.set(-0.2, left + lift + 0.04, z - 0.15);
        bones.rFoot.position.set(0.2, right + lift + 0.112, 0);
        bones.rToe.position.set(0.2, right + lift + 0.04, -0.15);
        [bones.lFoot, bones.lToe, bones.rFoot, bones.rToe].forEach((b, j) => {
          soles[j].copy(b.position); soles[j].y -= j % 2 ? 0.04 : 0.112;
        });
        for (let j = 4; j < soles.length; j++) soles[j].copy(soles[0]).y += j === f.edge ? -lift : bind[j][1];
        sample();
      }
    } };
  const result = runInNewContext(suite, { window: { __game: game, __qa: qa } });
  return { ...result.bots[0], warn: result.warn, fails: result.fails, summary: result.deathSummary, heads: result.headPoses };
}

const flipped = replay([{ flip: true, dead: true }, { flip: true, hidden: true }, {}, { flip: true }]);
assert.equal(flipped.heads.observed, 2);
assert.equal(flipped.heads.inverted, 1);
assert(flipped.fails.some(m => m.includes('Head inverted')));

const repeat = (n, f = {}) => Array(n).fill(f);
const roll = replay(Array.from({ length: 12 }, () => [
  ...Array.from({ length: 16 }, (_, i) => ({ anchor: 1, ankle: 0.12 + i * 0.002, heel: i * 0.003 })),
  { jump: 0.1 },
]).flat());
assert(roll.stanceSlideP95 > 0.03 && roll.toeN > 60);
assert.equal(roll.planted.n, 24); assert.equal(roll.planted.p95, 0); assert.equal(roll.warn.length, 0);

const slip = replay(Array.from({ length: 12 }, () => [{}, { z: 0.04 }, {}, { step: true }]).flat());
assert.equal(slip.planted.p95, 0.04); // peak drift, not 8 cm out and back
assert.equal(slip.planted.overSpec, 12);
assert(slip.warn.some((m) => m.includes('[observed]')));
assert.equal(slip.planted.worst[0].anchor, 'heel');
assert.equal(slip.planted.worst[0].target[1], 0);
const free = replay([{ free: true }, { free: true, z: 0.05 }, { w: 0.5, z: 0.06 }]);
assert.equal(free.unlockedGrounded.p95, 0.06); assert.equal(free.planted.p95, 0);
for (const gap of [{ step: true }, { jump: 0.1 }, { dead: true }, { stale: true }, { hidden: true },
  { missing: true }, { speed: 3 }, { lift: 0.12 }, { left: 0.12 }]) {
  const r = replay([{}, {}, { ...gap, z: 0.15 }, { z: 0.3 }, { z: 0.3 }]);
  assert.equal(r.planted.p95, 0, JSON.stringify(gap));
}
for (const split of [{ swap: true }, { root: 2 }, { anchor: 1 }]) {
  const r = replay([{}, {}, { ...split, z: 0.3 }, { ...split, swap: false, z: 0.3 }]);
  assert.equal(r.planted.p95, 0); assert(r.planted.n >= 3);
}
const stairs = replay(repeat(60, { left: -0.25, right: 0.2 }));
assert.equal(stairs.floatEvents, 0); assert.equal(stairs.planted.n, 2);
for (const edge of [6, 8]) {
  const tilted = replay([{ lift: 0.06, edge }, { lift: 0.06, edge, z: 0.025 }]);
  assert.equal(tilted.planted.n, 1); assert.equal(tilted.planted.p95, 0.025);
}
const floating = replay([...repeat(45, { lift: 0.18 }), ...repeat(32, { lift: -0.12 })]);
assert.equal(floating.floatEvents, 2); assert.equal(floating.floatFrames, 17);
const missing = replay(repeat(90, { missing: true }));
assert.equal(missing.planted.p95, null); assert.equal(missing.missingGroundFrames, 90);
assert(missing.warn.some((m) => m.includes('[unvalidated]')));
const fall = (disp, n, jitter = 0, lastHit = { type: 'impact' }) => [...Array.from({ length: n }, (_, i) => ({ dead: true,
  lastHit, dying: { mode: 'topple', slid: Math.min(0.18, i * 0.01), slide: 0.25, maxSlide: 0.2 },
  hips: [i < 42 ? 0 : disp, i < 42 ? 1 : 0.2, i >= 180 ? jitter : 0] })), {}];
const settled = replay([...fall(0.45, 240), ...fall(0.451, 239, 0, { weapon: 'fixture' }), ...fall(0.3, 160)]);
assert.equal(settled.summary.dispOver045, 1);
assert.equal(settled.summary.jitterFull, 1);
assert.equal(settled.deaths[0].cause, 'impact'); assert.equal(settled.deaths[0].mode, 'topple');
assert.equal(settled.deaths[1].cause, 'projectile');
assert.equal(settled.deaths[0].rootSlide, 0.18); assert.equal(settled.deaths[0].requestedSlide, 0.25);
assert.equal(settled.deaths[0].slideLimit, 0.2);
assert.equal(settled.deaths[0].jitter, 0); assert.equal(settled.deaths[0].jitterFrames, 60);
assert.equal(settled.deaths[1].jitter, 0); assert.equal(settled.deaths[1].jitterFrames, 59);
assert.equal(settled.deaths[2].jitter, null);
assert(replay(fall(0.2, 240, 0.002)).fails.some((m) => m.includes('corpse jitter')));
console.log('Bot jank replay passed: roll, slip, release, re-step, transitions, stairs, float, sink and settling.');
