import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { MAPS, mapIdFrom, mapURL } from '../../src/world/Maps.js';
import { Match } from '../../src/game/Match.js';

globalThis.window = {};
const hook = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Menu, DEFAULT_SETTINGS } = await import('../../src/ui/Menu.js');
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
