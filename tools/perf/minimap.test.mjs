// node --test tools/perf/minimap.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ load(url, ctx, next) {
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  return next(url, ctx);
} });
const { HUD } = await import('../../src/ui/HUD.js');
const { DepotMap } = await import('../../src/ui/DepotMap.js');
const { MAPS } = await import('../../src/world/Maps.js');

function canvas() {
  const ctx = {
    clears: 0, colors: [], rotations: [], arcs: [],
    clearRect() { this.clears++; this.colors.length = this.rotations.length = this.arcs.length = 0; },
    fill() { this.colors.push(this.fillStyle); },
    fillRect() { this.fill(); },
    rotate(angle) { this.rotations.push(angle); },
    arc(...args) { this.arcs.push(args); },
    createRadialGradient: () => ({ addColorStop() {} }),
    translate() {}, beginPath() {}, closePath() {}, stroke() {}, save() {}, restore() {}, moveTo() {}, lineTo() {},
  };
  return ctx.canvas = { style: {}, getContext: (kind, opts) => {
    assert.equal(kind, '2d');
    assert.equal(opts.willReadFrequently, true);
    return ctx;
  }, ctx };
}

function fixture() {
  const player = { team: 0, alive: true, yaw: 0, position: { x: 0, z: 0 } };
  const friend = { team: 0, alive: true, yaw: 0.8, position: { x: 4, z: -5 } };
  const enemy = { team: 1, alive: true, position: { x: -6, z: 8 }, weapon: { stats: {} } };
  const level = { bounds: 58, minimapShapes: [{ x: 5, z: 1, w: 3, d: 6, rot: 0.2, fill: '#abc' }] };
  const game = { player, level, actors: [player, friend, enemy], mode: { teams: true },
    time: 0, uavTime: 0, renderer: { camera: { fov: 65, aspect: 16 / 9 } } };
  const el = { floor: canvas(), marks: canvas(), north: { style: {} }, ground: { style: {} }, sweep: { style: {} } };
  const hud = Object.assign(Object.create(HUD.prototype), { game, el, mm: canvas().ctx, _cache: {} });
  return { hud, el, game, player, friend, enemy, floor: el.floor.ctx, marks: el.marks.ctx };
}

test('turns and movement track north every frame while only live marks redraw at 30 Hz', () => {
  for (const hz of [30, 60, 120, 144, 240]) {
    const { hud, el, game, player, floor, marks } = fixture();
    for (let i = 0; i < hz; i++) {
      game.time = i / hz;
      player.yaw = 4 * Math.PI * (game.time - 0.5);
      player.position.x = 55 * Math.cos(player.yaw);
      player.position.z = 55 * Math.sin(player.yaw);
      hud.drawMinimap();
      const [, angle, x, z] = el.ground.style.transform.match(/^rotate\((.+)rad\) translate\((.+)%,(.+)%\)$/);
      assert.equal(el.north.style.transform, `rotate(${angle}rad)`);
      assert.ok(Math.abs(angle - player.yaw) < 0.000006);
      assert.ok(Math.abs(x * 0.9 + player.position.x) < 0.0001);
      assert.ok(Math.abs(z * 0.9 + player.position.z) < 0.0001);
    }
    assert.deepEqual(floor.colors, ['#abc']);
    assert.deepEqual(floor.rotations, [-0.2]);
    assert.equal(marks.clears, 30);
    assert.deepEqual(marks.rotations, [-0.8]);
    assert.equal(hud.mm.clears, 1);
    assert.equal(hud.mm.colors.at(-1), '#ffc83d');
    assert.equal(el.floor.width, 832);
    assert.equal(el.marks.width, 504);
  }
});

test('reveal, expiry, suppression, team changes and death apply between marker ticks', () => {
  const { hud, el, game, friend, enemy, marks } = fixture();
  const before = () => { hud.drawMinimap(); return marks.colors; };
  const blue = '#4cb5ff', red = '#ff4d5a';
  game.time = 9;
  assert.deepEqual(before(), [blue]);
  enemy.lastFiredTime = 7.501;
  assert.deepEqual(before(), [blue, red]);
  assert.deepEqual(marks.arcs[0].slice(0, 3), [-24, 32, 7]);
  game.time += 0.002;
  assert.deepEqual(before(), [blue]);
  enemy.lastFiredTime = 9;
  enemy.weapon.stats.suppressed = true;
  game.mode.teams = false;
  assert.deepEqual(before(), []);
  game.uavTime = 1;
  assert.deepEqual(before(), [red, red]);
  assert.equal(el.sweep.hidden, false);
  const angle = el.sweep.style.transform;
  game.time += 0.005;
  friend.alive = false;
  assert.deepEqual(before(), [red]);
  assert.notEqual(angle, el.sweep.style.transform);
  assert.equal(hud.mm.clears, 1);
  game.uavTime = 0;
  assert.deepEqual(before(), []);
  assert.equal(el.sweep.hidden, true);
  game.time += 1;
  const clears = marks.clears;
  assert.deepEqual(before(), []);
  assert.equal(marks.clears, clears);
});

test('the floor, objective and view invalidate independently', () => {
  const { hud, game, marks, floor } = fixture();
  game.mode.control = { center: { x: 0, z: 4 }, radius: 7, color: '#abc' };
  hud.drawMinimap();
  assert.deepEqual(marks.arcs[0].slice(0, 3), [0, 16, 28]);
  game.mode.control.color = '#def';
  hud.drawMinimap();
  assert.equal(marks.colors[0], '#def');
  assert.equal(marks.clears, 2);
  game.renderer.camera.aspect = 1;
  hud.drawMinimap();
  assert.equal(hud.mm.clears, 2);
  assert.equal(marks.clears, 2);
  const shape = game.level.minimapShapes[0];
  game.level.minimapShapes = [{ ...shape, fill: '#def' }];
  hud.drawMinimap();
  game.level.minimapShapes.push(shape);
  hud.drawMinimap();
  assert.deepEqual(floor.colors, ['#abc', '#def', '#def', '#abc']);
});

test('Explore keeps the minimap and held route map live on every map and restores the HUD on exit', () => {
  function element() {
    const classes = new Set();
    return { style: {}, classList: {
      contains: key => classes.has(key), remove: key => classes.delete(key),
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
    } };
  }
  for (const mapId of Object.keys(MAPS)) {
    const { hud, game, player, el } = fixture();
    const held = new Set(['scoreboard']);
    Object.assign(game, {
      mapId, currentWeapon: null, actors: [player], mode: { key: 'explore' },
      match: { state: 'live' }, started: true, input: { is: key => held.has(key) },
    });
    const root = element();
    const depotMap = Object.assign(new DepotMap(root), {
      root: { hidden: true }, heading: element(), player: element(),
      control: element(), zone: element(), upstairs: mapId === 'depot' ? element() : null,
    });
    Object.assign(hud, { root, depotMap, _cwOk: true, compassW: 440, compassPxPerDeg: 3.2 });
    Object.assign(el, { compass: element(), hdg: element(), inspect: element(), sb: element(), mmWrap: element() });
    el.mmWrap.classList.toggle('uavon', true);
    hud.show(true);
    hud.scoreboard(true);
    hud.update(0);
    assert(root.classList.contains('explore'));
    assert(!el.mmWrap.classList.contains('uavon'));
    assert(!el.sb.classList.contains('on'));
    const initial = el.ground.style.transform;
    player.position.x = 6;
    player.yaw = -Math.PI / 2;
    held.add('map');
    hud.update(1 / 60);
    assert.notEqual(el.ground.style.transform, initial);
    assert.equal(el.hdg.textContent, '090');
    assert.equal(depotMap.root.hidden, false);
    assert.equal(depotMap.heading.textContent, 'E  090°');
    assert(parseFloat(depotMap.player.style.left) > 50);
    held.delete('map');
    hud.update(0);
    assert(depotMap.root.hidden);
    held.add('map');
    hud.update(0);
    hud.show(false);
    assert(depotMap.root.hidden);
    game.mode = { key: 'tdm' };
    hud.show(true);
    assert(!root.classList.contains('explore'));
    depotMap.update(game);
    assert(depotMap.root.hidden, 'Tab takes priority again in a round');
  }
});

test('the damage trail follows player time and freezes during pause', () => {
  const { hud, game, player } = fixture();
  const dummy = { style: {}, classList: { contains: () => false, toggle() {} } };
  hud.el = new Proxy(hud.el, { get: (el, key) => el[key] ?? dummy });
  Object.assign(hud, { root: dummy, _cwOk: true, ghostHp: 100, depotMap: { update() {} },
    wedges: new Map(), feedRows: [], medalQueue: [] });
  Object.assign(game.mode, { score: [0, 0], scoreLimit: 45, timeLeft: 60 });
  Object.assign(player, { health: 60, maxHealth: 100, time: 6, lastDamageTime: 5.75 });
  game.time = 300;
  hud.update(0.1);
  assert.equal(hud.ghostHp, 100);
  player.time += 0.5;
  hud.update(0.1);
  assert.equal(hud.ghostHp, 94);
  hud.update(0);
  assert.equal(hud.ghostHp, 94);
  player.health = 100;
  hud.update(0.1);
  assert.equal(hud.ghostHp, 100);
});
