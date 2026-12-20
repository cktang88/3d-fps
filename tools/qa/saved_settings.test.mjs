// node --test tools/qa/saved_settings.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { Match } from '../../src/game/Match.js';
import { PRIMARY_LIST, SECONDARY_LIST } from '../../src/game/weapons/WeaponDefs.js';

globalThis.window = {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { DEFAULT_SETTINGS, Menu, loadSettings, saveSettings } = await import('../../src/ui/Menu.js');
hooks.deregister();

let stored;
globalThis.localStorage = {
  setItem(key, value) { stored = value; },
  getItem() { return stored; },
};

function spawnedBots(settings, mode) {
  const game = {
    settings, mode: {}, bots: [], actors: [], player: {}, level: { spawns: {} },
    addBot(team) {
      assert.ok(this.bots.length < 15, 'exceeded the largest supported team match');
      this.bots.push({ team });
    },
    spawnBot() {}, spawnPlayer() {}, hud: { banner() {} }, constructor: { freshStats() { return {}; } },
  };
  new Match(game).start(mode);
  return game.bots.length;
}

test('saved team size yields a bounded integer before free-for-all adds an opponent', () => {
  const fallback = DEFAULT_SETTINGS.botCount;
  for (const [botCount, expected] of [
    [1, 1], [8, 8], [0, 1], [999, 8], [3.6, 4], ['8', fallback], [null, fallback], [[8], fallback],
  ]) {
    saveSettings({ botCount });
    const settings = loadSettings();
    assert.equal(settings.botCount, expected);
    assert.equal(spawnedBots(settings, 'ffa'), expected + 1);
  }
});

test('match start bounds both populations even when settings bypass storage', () => {
  for (const [botCount, size] of [['8', 8], [99, 8], [3.6, 4], [-1, 1], [NaN, 1]]) {
    assert.equal(spawnedBots({ botCount }, 'ffa'), size + 1);
    assert.equal(spawnedBots({ botCount }, 'tdm'), size * 2 - 1);
  }
});

test('saved render scale, sharpness and difficulty stay within menu choices', () => {
  for (const [value, scale, sharpness] of [
    [-10, 0.5, 0], [0.75, 0.75, 0.75], [999, 1, 1], ['bad', DEFAULT_SETTINGS.renderScale, DEFAULT_SETTINGS.sharpness],
  ]) {
    saveSettings({ renderScale: value, sharpness: value });
    const s = loadSettings();
    assert.deepEqual([s.renderScale, s.sharpness], [scale, sharpness]);
  }
  for (const botDifficulty of ['recruit', 'regular', 'hardened', 'veteran']) {
    saveSettings({ botDifficulty });
    assert.equal(loadSettings().botDifficulty, botDifficulty);
  }
  for (const botDifficulty of ['unknown', 'constructor', 'toString', ['veteran'], null]) {
    saveSettings({ botDifficulty });
    assert.equal(loadSettings().botDifficulty, DEFAULT_SETTINGS.botDifficulty);
  }
});

test('unknown upscaling modes fall back to Off without changing Auto or saved slider values', () => {
  const valid = ['off', 'quality', 'balanced', 'performance', 'dynamic'];
  const invalid = ['legacy-mode', '', 'constructor', '__proto__', ['quality'], {}, 1, null];
  for (const upscalingAuto of [false, true]) {
    for (const upscaling of [...valid, ...invalid]) {
      saveSettings({ upscaling, upscalingAuto, renderScale: 0.77, sharpness: 0.83 });
      const s = loadSettings();
      assert.equal(s.upscaling, valid.includes(upscaling) ? upscaling : 'off');
      assert.deepEqual([s.upscalingAuto, s.renderScale, s.sharpness], [upscalingAuto, 0.77, 0.83]);
    }
  }
});

test('saved model IDs must belong to their slot without resetting other preferences', () => {
  const attachments = { ak: { optic: null }, m1911: { optic: 'reddot' } };
  const check = (primary, secondary, expectedPrimary, expectedSecondary) => {
    saveSettings({ loadout: { primary, secondary, attachments }, career: { xp: 1425 }, sensitivity: 2.5 });
    const s = loadSettings();
    assert.deepEqual(s.loadout, { primary: expectedPrimary, secondary: expectedSecondary, attachments });
    assert.deepEqual([s.career.xp, s.sensitivity], [1425, 2.5]);
  };
  const defaults = DEFAULT_SETTINGS.loadout;
  for (const primary of PRIMARY_LIST) {
    for (const secondary of SECONDARY_LIST) check(primary, secondary, primary, secondary);
  }
  check('m1911', 'm1911', defaults.primary, 'm1911');
  check('ak', 'ak', 'ak', defaults.secondary);
  check('p226', 'm4', defaults.primary, defaults.secondary);
  for (const invalid of ['constructor', '__proto__', ['ak'], ['m1911'], null, {}]) {
    check(invalid, invalid, defaults.primary, defaults.secondary);
  }
});

test('invalid attachment maps recover without losing the selected loadout or explicit removals', () => {
  for (const attachments of [null, [], false, 'legacy', undefined]) {
    saveSettings({ loadout: { primary: 'ak', attachments }, career: { xp: 1425 } });
    const s = loadSettings();
    assert.equal(s.loadout.primary, 'ak');
    assert.equal(s.career.xp, 1425);
    assert.deepEqual(s.loadout.attachments, {});
    const menu = Object.assign(Object.create(Menu.prototype), { s });
    assert.ok(menu.homeHtml());
    assert.ok(menu.gunsmithHtml());
    s.loadout.attachments.p226 = { optic: null };
    assert.deepEqual(loadSettings().loadout.attachments, {}, 'edits leaked into defaults');
    saveSettings(s);
    assert.deepEqual(loadSettings().loadout.attachments, { p226: { optic: null } });
  }
});

test('older profiles and invalid FastRender preferences keep batching on and filtering off', () => {
  for (const value of [undefined, 'false', 1, null, []]) {
    saveSettings({ quality: 3, fastRender: value, fastRenderTriangles: value });
    const s = loadSettings();
    assert.deepEqual([s.quality, s.fastRender, s.fastRenderTriangles], [3, true, false]);
  }
});
