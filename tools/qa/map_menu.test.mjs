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

test('every competitive mode waits for map confirmation on first play and replay', () => {
  let picker;
  const launches = [];
  const menu = Object.assign(Object.create(Menu.prototype), {
    game: { mapId: 'keel' },
    el: { querySelector: () => picker },
    chooseMap(mode) {
      picker = { dataset: { mode }, close() { picker = null; }, querySelector: () => ({ value: 'keel' }) };
    },
    play: mode => launches.push(mode),
  });
  for (const page of ['home', 'end']) for (const mode of ['tdm', 'control', 'rotation', 'ffa']) {
    menu.page = page;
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
  menu.game.level = { isDepot: true };
  for (const action of ['range', 'resume', 'inspect']) menu.action(action);
  assert.equal(picker, null);
  assert.deepEqual(launches, ['range', 'resume', 'inspect']);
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
