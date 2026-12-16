import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { Match, MODES } from '../../src/game/Match.js';
import { ROTATION_SECONDS, rotationSites } from '../../src/game/Rotation.js';
import { MAPS } from '../../src/world/Maps.js';

const pos = (x, z) => new Vector3(x, 0, z);
const pad = (x, z) => ({ pos: pos(x, z), yaw: 0, lastUsed: -Infinity });
const strip = x => [-28, -21, -13, -5, 5, 13, 21, 28].map(z => pad(x, z));
function fixture(mapId = 'orchard') {
  const g = {
    time: 0, mapId, renderer: { scene: new Scene() }, physics: { lineOfSight: () => false },
    level: { spawns: { 0: strip(-38), 1: strip(38), ffa: [pad(-20, 0)] } },
    bots: [], actors: [], player: { team: 0, isPlayer: true }, hud: { banner() {} },
    mode: { ...MODES.rotation, timeLeft: MODES.rotation.time, score: [0, 0] },
  };
  const m = g.match = new Match(g);
  m.state = 'live';
  const c = g.mode.control = m.beginControl(true);
  return { g, m, c };
}

for (const id of Object.keys(MAPS)) test(id + ' moves its only scoring ring and switches protected start groups', () => {
  const { g, m, c } = fixture(id);
  assert.equal(rotationSites(id).length, 3);
  assert.equal(c.site.toLowerCase(), MAPS[id].zone.toLowerCase());
  const ring = m.controlRing, groups = new Set();
  for (let i = 0; i < 3; i++) {
    const site = c.sites[i];
    assert.equal(c.index, i);
    assert.equal(c.site, site.name);
    assert.equal(c.nextSite, c.sites[(i + 1) % 3].name);
    assert(c.contains(site.center));
    assert(!c.contains(site.center.clone().add(new Vector3(0, 2.5, 0))));
    assert(!c.contains(site.center.clone().add(pos(site.radius + 0.01, 0))));
    assert.equal(ring.position.y, site.center.y + 0.06);
    assert.equal(ring.position.z, site.center.z);
    assert.equal(ring.position.x, site.center.x);
    assert(Math.abs(ring.geometry.parameters.outerRadius * ring.scale.x - site.radius) < 1e-8);
    for (const team of [0, 1]) {
      const preferred = c.preferred[team];
      assert.equal(preferred.length, 4);
      assert(preferred.every(pad => g.level.spawns[team].includes(pad)));
      const start = m.pickSpawn({ team, isPlayer: true });
      assert(preferred.some(pad => pad.pos.distanceTo(start.pos) < 1.1));
    }
    groups.add(c.preferred[0].map(p => p.pos.z).sort().join());
    const p = { team: 0, position: site.center.clone(), alive: true };
    g.actors = [p, { team: 1, alive: true, position: p.position }];
    m.update(1);
    assert.equal(c.status, 'contested');
    assert.equal(g.mode.score[0], i);
    g.actors.pop();
    m.update(1);
    assert.equal(g.mode.score[0], i + 1);
    p.alive = false;
    m.update(ROTATION_SECONDS - 2);
    assert.equal(c.enteredTeams, 0);
    assert.equal(c.status, 'open');
    assert.equal(c.remaining, ROTATION_SECONDS);
  }
  assert.equal(groups.size, 3);
  assert.equal(c.index, 0);
  assert.equal(g.renderer.scene.children.length, 1);
  m.update(ROTATION_SECONDS);
  const fixed = g.mode.control = m.beginControl();
  assert.equal(m.controlRing, ring);
  assert.equal(ring.scale.x, 1);
  m.update(ROTATION_SECONDS + 1);
  assert.equal(fixed.sites, undefined);
  assert(ring.position.z === fixed.center.z);
});

test('a late frame splits time at the move and clears stale bot routes', () => {
  const { g, m, c } = fixture();
  const bot = { alive: true, goal: 'control', controlRole: 'capture', team: 0,
    position: c.center.clone(), holdUntil: 120, thinkTimer: 0.5, moveTarget: c.center.clone() };
  g.bots.push(bot);
  g.actors.push(bot, { alive: true, team: 1, position: c.sites[1].center.clone() });
  m.update(ROTATION_SECONDS + 0.25);
  assert.deepEqual(c.time, [45, 0.25]);
  assert.equal(c.enteredTeams, 2);
  assert.equal(c.status, 'enemy');
  assert(!bot.moveTarget && !bot.thinkTimer && !bot.holdUntil);
  m.updateControl(0);
  assert.deepEqual(c.time, [45, 0.25]);
  assert.equal(c.remaining, ROTATION_SECONDS - 0.25);
  m.update(0.75);
  assert.deepEqual(g.mode.score, [45, 1]);
});

test('an exposed preferred pad loses to a safe home pad before any fallback', () => {
  const { g, m } = fixture();
  m.update(ROTATION_SECONDS);
  g.actors.push({ alive: true, team: 1, position: pos(36, 0), eye: pos(36, 0) });
  g.physics.lineOfSight = (_, to) => to.z < 0;
  const safe = m.pickSpawn(g.player);
  assert(safe.pos.z > 0 && safe.pos.x < -37);
  g.physics.lineOfSight = (_, to) => to.x < -30;
  assert(m.pickSpawn(g.player).pos.x > -21);
  g.physics.lineOfSight = () => true;
  assert(m.pickSpawn(g.player).pos.x < -37);
});

test('rotation ends exactly at the limit or timeout, without a final move', () => {
  for (const timeout of [false, true]) {
    const { g, m, c } = fixture();
    c.time[0] = 99;
    c.remaining = 1;
    g.actors = [{ team: 0, alive: true, position: c.center.clone() }];
    if (timeout) g.mode.timeLeft = 0.5;
    m.update(1.5);
    assert.equal(m.state, 'ended');
    assert.equal(m.controlRing.visible, false);
    assert.equal(c.time[0], timeout ? 99.5 : 100);
    assert.equal(c.index, 0);
  }
});
