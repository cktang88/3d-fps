// node tools/qa/stair_contact_motion.mjs
// Run the shipped character over the Depot's actual navigation and rendered triangles.
import assert from 'node:assert/strict';
import { Ray, Triangle, Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';
import { CharacterTemplate } from '../../src/game/bots/Character.js';
import { loadDepot } from './depot_fixture.mjs';

const game = await loadDepot();
const { assets, level, nav, renderer } = game;
Object.assign(game, { time: 0, player: { position: new Vector3() }, actors: [], mode: { teams: true }, audio: { footstep() {} } });
const template = new CharacterTemplate(await assets.model('soldier', 'models/characters/soldier.glb'),
  { src: {} }, await assets.model('soldierTac', 'models/characters/soldier_tac.glb'));

// Find the original top faces before material batching. The collider is a
// continuous incline and cannot tell us whether the boot crosses a step.
function faces(s) {
  const out = [], c = new Vector3();
  const treads = new Set();
  for (const { geos } of level.batches.values()) for (const { g } of geos) {
    const box = g.boundingBox;
    if (!box) continue;
    box.getCenter(c);
    const dx = c.x - s.x, dz = c.z - s.z;
    const distance = dx * s.dx + dz * s.dz;
    if (Math.abs(dx * s.dz - dz * s.dx) > 0.001 || distance < 0 || distance > s.run) continue;
    // The last open tread stops short of the landing. Its bounding-box
    // centre shifts, but the front lip and the step height stay fixed.
    const step = Math.ceil(distance * s.steps / s.run);
    if (s.steps) {
      const length = Math.abs(s.dx) * (box.max.x - box.min.x) + Math.abs(s.dz) * (box.max.z - box.min.z);
      const front = distance - length / 2 + s.lip;
      if (step < 1 || Math.abs(front - (step - 1) * s.run / s.steps) > 0.001
        || Math.abs(box.max.y - s.y - step * s.rise / s.steps) > 0.001) continue;
    } else if (Math.abs(c.y - s.y - s.rise * distance / s.run) > 0.1 || box.max.x - box.min.x < 2) continue;
    const count = out.length;
    const read = i => new Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(i));
    for (let i = 0; i < g.index.count; i += 3) {
      const tri = new Triangle(read(i), read(i + 1), read(i + 2));
      if (tri.getNormal(c).y > 0.7) out.push(tri);
    }
    if (s.steps && out.length - count >= 2) treads.add(step);
  }
  assert.equal(treads.size, s.steps, 'missing tread at ' + [s.x, s.z]);
  assert(out.length >= 2 * (s.steps || 1), 'missing rendered faces');
  return out;
}

function boots(ch) {
  const sides = [[], []];
  ch.model.traverseVisible(o => {
    if (!o.isSkinnedMesh || o.layers.mask !== 1) return;
    const indices = o.geometry.attributes.skinIndex;
    for (let i = 0; i < indices.count; i++) {
      const name = o.skeleton.bones[indices.getX(i)].name;
      if (/Foot|Toe/.test(name)) sides[/Left/.test(name) ? 0 : 1].push([o, i]);
    }
  });
  assert(sides.every(side => side.length > 100));
  return sides;
}

const ray = new Ray(new Vector3(), new Vector3(0, -1, 0)), point = new Vector3(), hit = new Vector3();
function penetration(side, triangles) {
  let depth = -Infinity;
  for (const [mesh, i] of side) {
    mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
    ray.origin.set(point.x, 10, point.z);
    for (const t of triangles) {
      if (ray.intersectTriangle(t.a, t.b, t.c, true, hit)) depth = Math.max(depth, hit.y - point.y);
    }
  }
  return depth;
}

function play(label, start, end, s, triangles, hz = 60) {
  let seed = 42;
  Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const bot = new Bot(game, 0), ch = bot.model = template.instance(0);
  const a = nav.closest(start), b = nav.closest(end), p = bot.position;
  ch.gaitPhase = 0.2;
  ch.stanceYaw = -0.42;
  const sides = boots(ch);
  bot.agent = nav.addAgent(a);
  bot.spawn(a, Math.atan2(a.x - b.x, a.z - b.z));
  bot.thinkTimer = bot.perceiveTimer = Infinity;
  bot.goal = 'investigate';
  const depths = [], dt = 1 / hz;
  let air = 0, maxAir = 0, maxGap = 0;
  for (let frame = 0; frame < 10 * hz && p.distanceTo(b) > 0.35; frame++) {
    renderer.camera.position.set(p.x + 2.5, p.y + 1.6, p.z + 2.5);
    renderer.camera.lookAt(p);
    bot.moveTarget = b;
    game.time += dt;
    bot.update(dt);
    nav.update(dt);
    const d = (p.x - s.x) * s.dx + (p.z - s.z) * s.dz;
    if (d < 0.25 || d > s.run - 0.25) continue;
    assert(ch._footLockOn);
    ch.root.updateMatrixWorld(true);
    ch.model.traverseVisible(o => { if (o.isSkinnedMesh) o.skeleton.update(); });
    const feet = sides.map(side => penetration(side, triangles));
    depths.push(...feet.filter(Number.isFinite));
    air = Math.max(...feet) < -0.05 ? air + dt : 0;
    maxAir = Math.max(maxAir, air);
    if (feet.every(Number.isFinite)) maxGap = Math.max(maxGap, -Math.max(...feet));
  }
  nav.removeAgent(bot.agent);
  assert(p.distanceTo(b) <= 0.35 && depths.length > 25, label + ' failed to cross');
  depths.sort((a, b) => a - b);
  const p95 = depths[Math.floor(depths.length * 0.95)];
  assert(p95 < 0.05, label + ' boots passed through the surface');
  assert(maxAir < 0.24, label + ' floated above the surface');
  return { p95, maxAir, maxGap };
}

const landings = new Map([[4, [-16.4, 4, -46.1]], [3.4, [8, 3.4, 41.5]], [4.2, [-48, 4.2, -39.8]], [1.2, [14.65, 1.2, -24.5]]]);
assert.equal(level.footSurfaces.length, 6);
let worst = 0;
for (const [i, s] of level.footSurfaces.entries()) {
  const { name, start, landing, top } = level.stairsAudit[i];
  const a = new Vector3(...start), b = new Vector3(...(landing ?? landings.get(top))), tris = faces(s);
  worst = Math.max(worst, play(name + ' up', a, b, s, tris).p95, play(name + ' down', b, a, s, tris).p95);
}

// Start across the yard so the bot descends the second ramp at full stride.
// The sole above the plate is measured against the actual rendered triangles.
const ramps = level.footSurfaces.filter(s => !s.steps);
assert.equal(ramps.length, 2, "expected both bridge ramps");
const approach = s => new Vector3(s.x - 1.25 * s.dx, s.y + 0.012, s.z - 1.25 * s.dz);
for (const [i, ramp] of ramps.entries()) {
  nav.resetCrowd();
  const run = play('Bridge descent', approach(ramps[1 - i]), approach(ramp), ramp, faces(ramp), 120);
  assert(run.maxGap < 0.12, 'both boots too high over the ramp: ' + Math.round(run.maxGap * 1000) + ' mm');
  assert(run.maxAir < 0.16, 'both boots floated too long: ' + Math.round(run.maxAir * 1000) + ' ms');
}

// Turn and shuffle across the pitch. Even an apparently planted boot can
// drift from its anchor when the pelvis is too high for the leg to reach.
const bot = new Bot(game, 0), ch = bot.model = template.instance(0), sides = boots(ch);
ch.stanceYaw = -0.42;
function pose(dt = 1 / 60) {
  renderer.camera.position.copy(bot.position).y += 1.6;
  ch.update(dt, bot);
  ch.root.updateMatrixWorld(true);
  assert(ch._footLockOn);
}
for (const s of level.footSurfaces) for (const mode of ['idle', 'turn', 'cross']) {
  const last = [null, null], yaw = Math.atan2(-s.dx, -s.dz) + (mode === 'cross' ? Math.PI / 2 : 0);
  const p = bot.position;
  ch.gaitPhase = 0.2;
  bot.spawn(p, yaw);
  let planted = 0;
  for (let i = -60; i < 132; i++) {
    const t = Math.max(0, i / 60), across = mode === 'cross' && i >= 0;
    const d = s.run / 2 + (across ? 0.34 * Math.sin(2.4 * t) : 0);
    p.set(s.x + s.dx * d, s.y + s.rise * d / s.run + 0.05, s.z + s.dz * d);
    bot.yaw = yaw + (mode === 'turn' ? 1.58 * Math.sin(3.8 * t) : 0);
    bot.velocity.set(s.dx, 0, s.dz).multiplyScalar(across ? 0.816 * Math.cos(2.4 * t) : 0);
    pose();
    if (i < 0) continue;
    for (const [j, side] of ['l', 'r'].entries()) {
      const leg = ch._fl[j], y = ch.bones[side + 'Foot'].matrixWorld.elements[13];
      if (last[j] != null) assert(Math.abs(y - last[j]) < (mode === 'idle' ? 0.003 : 0.04), mode + ' ankle popped');
      last[j] = y;
      if (leg.locked && leg.w > 0.99 && !leg.step) {
        const e = ch.bones[side + (leg.anchor ? 'Toe' : 'Foot')].matrixWorld.elements;
        assert(Math.hypot(e[12] - leg.P.x, e[14] - leg.P.z) < 0.04, mode + ' planted foot drifted');
        planted++;
      }
    }
  }
  assert(planted > 20);
}

// Measure the smaller of two opposite movements on adjacent frames.
// A long running stride is fine, but a sudden reversal reads as a pop.
for (const hz of [30, 60, 120]) {
  let peak = 0;
  for (const [id, speed, strafe] of [[0, 4.4, false], [2, 3.2, false], [4, 4.4, false], [1, 4.4, true], [2, 3.2, true]]) {
    const s = level.footSurfaces[id], p = bot.position, radius = s.width / 2 - 0.32;
    const last = [null, null], delta = [0, 0];
    const duration = strafe ? 2.2 : (s.run + 1.5) / speed;
    for (let i = -hz; i < hz * duration; i++) {
      const t = Math.max(0, i / hz), phase = t * speed / radius;
      const d = strafe ? s.run / 2 : speed * t - 0.65;
      const side = strafe ? radius * Math.sin(phase) : 0;
      const y = s.y + s.rise * Math.max(0, Math.min(1, d / s.run));
      p.set(s.x + s.dx * d + s.dz * side, y + 0.05, s.z + s.dz * d - s.dx * side);
      if (i === -hz) {
        ch.gaitPhase = 0.2;
        ch.stanceYaw = -0.42;
        bot.spawn(p, Math.atan2(-s.dx, -s.dz));
      }
      if (strafe) bot.velocity.set(s.dz, 0, -s.dx).multiplyScalar(speed * Math.cos(phase));
      else bot.velocity.set(s.dx, 0, s.dz).multiplyScalar(speed);
      if (i < 0) bot.velocity.setScalar(0);
      pose(1 / hz);
      if (i < 0) continue;
      for (const [j, foot] of [ch.bones.lFoot, ch.bones.rFoot].entries()) {
        const h = foot.matrixWorld.elements[13];
        assert(Number.isFinite(h));
        if (last[j] != null) {
          const dy = h - last[j];
          if (dy * delta[j] < 0) peak = Math.max(peak, Math.min(Math.abs(delta[j]), Math.abs(dy)));
          delta[j] = dy;
        }
        last[j] = h;
      }
    }
  }
  assert(peak < Math.max(0.015, 1.2 / hz), hz + ' Hz ankle reversed by ' + Math.round(peak * 1000) + ' mm');
  console.log(hz, 'Hz peak immediate ankle reversal', Math.round(peak * 1000), 'mm.');
}

// Spawn on the upper landing, below open flights and on render-only tile.
for (const [x, y, z] of [[-16.4, 4, -46.1], [-16.4, 0.04, -43.3], [-48, 0, -36.6], [34.5, 0.028, -6.7], [-10, 0.06, 40]]) {
  bot.spawn(nav.closest(new Vector3(x, y, z)), 0);
  for (let i = 0; i < 60; i++) pose();
  for (const side of sides) {
    let sole = Infinity;
    for (const [mesh, i] of side) sole = Math.min(sole, mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y);
    assert(Math.abs(sole - y) < 0.018, 'wrong floor at ' + x + ', ' + z);
  }
}
// A stationary bot on the bridge or stairs must not pop as the camera crosses
// 25 m or the far fade. Both are analytic surfaces, even at the closer range.
{
  const cam = renderer.camera, { physics } = game, raycast = physics.raycast;
  const p = bot.position, prevFov = cam.fov;
  let peak = 0, at25 = 0, rays = 0;
  physics.raycast = function (...args) { rays++; return raycast.apply(this, args); };
  for (const s of [ramps[1], level.footSurfaces[0]]) for (const crouch of [0, 1]) {
    const d = s.run / 2;
    bot.spawn(nav.closest(new Vector3(s.x + s.dx * d, s.y + s.rise / 2, s.z + s.dz * d)), Math.atan2(-s.dx, -s.dz));
    bot.crouch = crouch;
    ch.stanceYaw = -0.42;
    cam.fov = 18;
    const points = [ch.bones.head, ch.bones.lFoot, ch.bones.rFoot];
    let last;
    for (let i = -60; i <= 480; i++) {
      const range = 21 + Math.min(Math.max(0, i), 480 - i) / 15;
      cam.position.set(p.x + 0.28 * range, p.y + 0.3, p.z + 0.96 * range);
      cam.lookAt(p);
      ch.update(1 / 60, bot);
      ch.root.updateMatrixWorld(true);
      if (i < 0) continue;
      const y = points.map(o => o.matrixWorld.elements[13]);
      if (last) for (let j = 0; j < y.length; j++) {
        peak = Math.max(peak, Math.abs(y[j] - last[j]));
        if (Math.abs(range - 25) < 0.2) at25 = Math.max(at25, Math.abs(y[j] - last[j]));
      }
      last = y;
      if (range > 36.5) assert(!ch._footLockOn);
    }
  }
  physics.raycast = raycast;
  cam.fov = prevFov;
  console.log('Peak stationary pose change across distance thresholds', Math.round(peak * 1000), 'mm.');
  assert.equal(rays, 0);
  assert(peak < 0.025 && at25 < 0.006, 'stationary bot popped at a camera distance boundary');
}

console.log('Depot stair and ramp crossings, turns, planted feet and lower floors passed. Worst P95 depth', Math.round(worst * 1000), 'mm.');
