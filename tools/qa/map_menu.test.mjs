import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { MAPS, mapIdFrom, mapURL } from '../../src/world/Maps.js';
import { Match } from '../../src/game/Match.js';

globalThis.window = {};
const hook = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Menu, DEFAULT_SETTINGS, loadSettings } = await import('../../src/ui/Menu.js');
hook.deregister();

test('map links round-trip from a subdirectory, preserving unrelated route and launch options', () => {
  const start = 'https://example.org/game/build/?lang=en&map=tideway#play';
  for (const id of Object.keys(MAPS)) {
    const url = new URL(mapURL(id, start));
    assert.equal(mapIdFrom(url.search), id);
    assert.equal(url.pathname, '/game/build/');
    assert.equal(url.searchParams.get('lang'), 'en');
    assert.equal(url.hash, '#play');
    assert.equal(url.searchParams.has('map'), id !== 'depot');
  }
  for (const bad of ['__proto__', 'constructor', 'x', '../../', '']) assert.equal(mapIdFrom('?map=' + bad), 'depot');
});

test('competitive modes and Explore wait for map confirmation on first play and replay', () => {
  let picker;
  const launches = [];
  const menu = Object.assign(Object.create(Menu.prototype), {
    game: { mapId: 'keel' },
    el: { querySelector: () => picker },
    chooseMap(mode) {
      picker = { dataset: { mode }, close() { picker = null; }, querySelector: () => ({ value: this.game.mapId }) };
    },
    play: mode => launches.push(mode),
  });
  for (const page of ['home', 'end']) for (const mode of ['tdm', 'control', 'rotation', 'ffa', 'explore']) {
    menu.page = page;
    menu.game.mapId = mode === 'ffa' ? 'depot' : 'keel';
    menu.action(mode);
    assert.equal(picker.dataset.mode, mode);
    menu.action('back');
    assert.equal(picker, null);
    assert.equal(menu.page, page);
    assert.deepEqual(launches, []);
    menu.action(mode);
    menu.action('start-round');
    menu.action('start-round'); // A second submit can't start another match.
    assert.deepEqual(launches.splice(0), [mode]);
  }
  menu.game.mapId = 'keel';
  menu.startRound('ffa', 'keel');
  assert.deepEqual(launches, []);
  menu.game.level = { isDepot: true };
  for (const action of ['range', 'resume', 'inspect']) menu.action(action);
  assert.equal(picker, null);
  assert.deepEqual(launches, ['range', 'resume', 'inspect']);
});

function menuFixture(game) {
  const classes = new Set(), nodes = new Map();
  const el = {
    classList: {
      add: key => classes.add(key), remove: key => classes.delete(key), contains: key => classes.has(key),
      toggle: (key, on) => on ? classes.add(key) : classes.delete(key),
    },
    querySelector(key) {
      if (!nodes.has(key)) nodes.set(key, { style: {} });
      return nodes.get(key);
    },
    querySelectorAll: () => [],
  };
  return Object.assign(Object.create(Menu.prototype), {
    game, s: structuredClone(DEFAULT_SETTINGS), el, inspectButton: el.querySelector('[data-act=inspect]'),
    main: { dataset: {}, classList: el.classList }, bindPage() {}, _enter() {},
  });
}

test('Explore map changes preserve the mode only until leaving Explore', t => {
  t.after(() => { delete globalThis.location; });
  const base = 'https://example.org/game/build/?lang=en#play';
  const targets = [];
  for (const mapId of Object.keys(MAPS)) {
    globalThis.location = { href: mapURL(mapId, base), assign: url => targets.push(url.href) };
    const game = { mapId, hud: { show() {} } };
    const menu = menuFixture(game);
    menu.play = () => assert.fail('started the old scene');
    const others = Object.keys(MAPS).filter(id => id !== mapId);
    const urls = others.map(id => {
      const url = new URL(mapURL(id, base));
      url.searchParams.set('round', 'explore');
      return url.href;
    });
    for (const id of others) menu.startRound('explore', id);
    assert.deepEqual(targets.splice(0), urls);

    game.started = true;
    game.mode = { key: 'explore', name: 'EXPLORE' };
    game.match = new Match(game);
    game.match.state = 'live';
    menu.open(true);
    assert(menu.el.classList.contains('exploring'));
    assert.equal(menu.el.querySelector('[data-act=leave] .lbl').textContent, 'Leave Explore');
    assert.doesNotMatch(menu.main.innerHTML, /data-act="gunsmith"/);
    const links = () => [...menu.main.innerHTML.matchAll(/href="([^"]+)"/g)].map(m => m[1].replaceAll('&amp;', '&'));
    assert.deepEqual(links(), urls);
    menu.action('gunsmith');
    assert.equal(menu.page, 'home');
    menu.action('leave');
    assert.equal(game.started, false);
    assert.equal(game.match.state, 'idle');
    assert(!menu.paused && !menu.el.classList.contains('exploring'));
    assert.equal(menu.el.querySelector('[data-act=leave] .lbl').textContent, 'Leave Match');
    assert.match(menu.main.innerHTML, /data-act="gunsmith"/);
    assert.deepEqual(links(), others.map(id => mapURL(id, base)));
    assert.deepEqual(menu.s.career, DEFAULT_SETTINGS.career);
  }
});

for (const delay of [0, 900]) test(`leaving results after ${delay}ms cancels delayed level-up effects`, t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const player = { stats: { score: 1000, kills: 0, deaths: 0, assists: 0 } };
  const menu = menuFixture({
    player, actors: [player], mode: { name: 'FFA' }, matchStats: { medals: {} }, renderer: {},
    hud: { scoreboard() {}, show() {} }, audio: { ui: () => assert.fail('late level-up sound') },
  });
  const gain = { style: {}, isConnected: true };
  menu.main.querySelector = key => key === '.xpbar .gain' ? gain : null;
  menu.showEnd('VICTORY');
  t.mock.timers.tick(delay);
  menu.close();
  if (delay) {
    gain.isConnected = false;
    menu.game.mode = { key: 'explore', name: 'EXPLORE' };
    menu.open(true);
  }
  t.mock.timers.tick(2000);
  assert.equal(gain.style.width, delay ? '100%' : undefined);
  assert.equal(menu.s.career.matches, 1);
  assert.equal(menu.s.career.xp, 1500);
});

test('changing maps carries the mode and saves the current setup without starting the old scene', t => {
  const saved = new Map(), targets = [];
  t.after(() => { delete globalThis.localStorage; delete globalThis.location; });
  globalThis.localStorage = { setItem: (key, value) => saved.set(key, value), getItem: key => saved.get(key) };
  globalThis.location = { href: 'https://example.org/game/?lang=en&map=keel#play', assign: url => targets.push(url) };
  const s = structuredClone(DEFAULT_SETTINGS);
  s.loadout.primary = 'ak';
  s.botCount = 4;
  s.weather = 'mist';
  s.career.matches = 3;
  const menu = Object.assign(Object.create(Menu.prototype), {
    s, game: { mapId: 'keel' }, play: () => assert.fail('started before loading the new map'),
  });
  for (const id of ['depot', 'orchard']) {
    menu.startRound('rotation', id);
    const [target] = targets.splice(0);
    assert.equal(mapIdFrom(target.search), id);
    assert.equal(target.searchParams.get('round'), 'rotation');
    assert.equal(target.searchParams.get('lang'), 'en');
    assert.equal(target.hash, '#play');
    assert.deepEqual(loadSettings(), s);
  }
  for (const action of ['range', 'resume', 'constructor', 'settings']) {
    assert.equal(menu.chooseMap(action, true), false);
    menu.startRound(action, 'depot');
  }
  menu.startRound('tdm', '__proto__');
  menu.paused = true;
  assert.equal(menu.chooseMap('ffa'), false);
  menu.startRound('ffa', 'depot');
  assert.deepEqual(targets, []);
});

for (const [mapId, map] of Object.entries(MAPS)) test(map.name + ' home selection, preview and control ring', async () => {
  const game = { mapId, renderer: { scene: { add() {} } } };
  const menu = Object.assign(Object.create(Menu.prototype), { game, s: structuredClone(DEFAULT_SETTINGS) });
  const html = menu.homeHtml();
  assert.equal(html.match(/aria-current="page"/g)?.length, 1);
  assert.equal(html.match(/<a class="location"/g)?.length, Object.keys(MAPS).length);
  assert(html.includes(map.description));
  assert(html.split('aria-current="page"')[1].split('</a>')[0].includes(map.name));
  const preview = await readFile(new URL('../../public/assets/maps/' + mapId + '.webp', import.meta.url));
  assert.equal(preview.toString('ascii', 8, 12), 'WEBP');
  menu.paused = true;
  assert(!menu.mapCards());
  const match = new Match(game);
  const control = match.beginControl();
  const depot = mapId === 'depot';
  assert.deepEqual(control.center.toArray(), [0, 0, depot ? 4 : 0]);
  assert.equal(control.radius, depot ? 7 : 6);
  assert.equal(match.controlRing.geometry.parameters.outerRadius, control.radius);
  assert(control.contains(control.center));
  assert(!control.contains(control.center.clone().setY(2)));
});
