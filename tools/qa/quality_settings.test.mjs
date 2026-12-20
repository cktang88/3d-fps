// node --test tools/qa/quality_settings.test.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

globalThis.window = {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { source: '', format: 'module', shortCircuit: true } : next(url, ctx) });
const { Menu, DEFAULT_SETTINGS, loadSettings } = await import('../../src/ui/Menu.js');
const { Assets } = await import('../../src/core/Assets.js');
hooks.deregister();

// Bind the real settings handlers to just the quality, scaling and adaptation controls.
function panel(tier, preferences = {}) {
  const s = { ...DEFAULT_SETTINGS, quality: tier, ...preferences };
  let saved;
  globalThis.localStorage = { getItem: () => saved, setItem: (_, data) => { saved = data; } };
  const renderer = {
    fastRender: { enabled: s.fastRender, triangles: s.fastRenderTriangles },
    gpuInfo: { tier }, capabilities: { getMaxAnisotropy: () => 1 },
    applySettings() {
      this.upscaling = s.upscaling;
      this.outputSize = { w: 1600, h: 900 };
      this.internalSize = s.upscaling === 'off' ? this.outputSize : { w: 800, h: 450 };
    },
  };
  const assets = new Assets(renderer, s);
  const menu = Object.assign(Object.create(Menu.prototype), { s, game: { renderer, assets, audio: { ui() {} } } });
  const adaptive = Object.assign(new EventTarget(), { type: 'checkbox', dataset: { set: 'adaptiveQuality' } });
  const dynamic = Object.assign(new EventTarget(), { type: 'checkbox', dataset: { set: 'dynamicRes' } });
  const batching = Object.assign(new EventTarget(), { type: 'checkbox', dataset: { set: 'fastRender' } });
  const filter = Object.assign(new EventTarget(), { type: 'checkbox', dataset: { set: 'fastRenderTriangles' } });
  const shutter = Object.assign(new EventTarget(), { type:'checkbox', dataset:{ set:'cameraShutter' } });
  const reduce = Object.assign(new EventTarget(), { type:'checkbox', dataset:{ set:'reduceMotion' } });
  const scale = {}, resolution = {}, note = {}, groups = { quality: [], upscaling: [], cameraProfile: [] };
  const buttons = menu.settingsHtml().matchAll(/<button class="(on|)" data-seg="(quality|upscaling|cameraProfile)" data-v="([^"]+)">([^<]+)<\/button>/g);
  for (const [, selected, seg, v, textContent] of buttons) {
    let active = !!selected;
    groups[seg].push(Object.assign(new EventTarget(), {
      dataset: { seg, v }, textContent, setAttribute(k, value) { this[k] = String(value); },
      classList: { contains: () => active, toggle: (_, on) => { active = on; } },
      parentElement: { querySelectorAll: () => groups[seg] },
    }));
  }
  const controls = {
    '[data-texture-notice]': note, '[data-set="adaptiveQuality"]': adaptive, '[data-resinfo]': resolution,
    '[data-set="dynamicRes"]': dynamic, '[data-set="renderScale"]': scale,
    '[data-set="fastRender"]': batching, '[data-set="fastRenderTriangles"]': filter,
    '[data-set="cameraShutter"]': shutter, '[data-seg="cameraProfile"]': groups.cameraProfile,
    'input[data-set]': [adaptive, dynamic, batching, filter, shutter, reduce], '[data-seg]': [...groups.quality, ...groups.upscaling, ...groups.cameraProfile],
    '[data-seg="quality"]': groups.quality, '[data-seg="upscaling"]': groups.upscaling,
  };
  menu.main = { querySelector: key => controls[key], querySelectorAll: key => controls[key] ?? [] };
  menu.bindPage();
  const select = (value, key = 'quality') => groups[key].find(b => b.dataset.v === value).dispatchEvent(new Event('click'));
  const active = key => groups[key].filter(b => b.classList.contains('on')).map(b => b.textContent);
  return { s, shutter, reduce, adaptive, dynamic, batching, filter, scale, menu, resolution, note, select, active };
}

test('returning to Auto uses the detected tier, updates resolution and preserves explicit scaling', () => {
  for (const [tier, preset, scaling] of [[0, 'Low', 'Performance'], [1, 'Medium', 'Balanced'], [2, 'High', 'Quality']]) {
    const { s, select, active, resolution, note } = panel(tier, { qualityAuto: false, quality: 3 });
    select('auto');
    assert.deepEqual(active('quality'), [`Auto (${preset})`]);
    assert.deepEqual(active('upscaling'), [scaling]);
    assert.equal(resolution.textContent, `800×450 → 1600×900 · FSR ${scaling}`);
    assert.equal(note.hidden, tier === 2);
    select('dynamic', 'upscaling');
    select('3');
    assert.equal(note.hidden, true);
    select('auto');
    assert.deepEqual(active('upscaling'), ['Dynamic']);
    assert.deepEqual([s.quality, s.qualityAuto, s.upscalingAuto, s.upscaling], [tier, true, false, 'dynamic']);
    assert.deepEqual(loadSettings(), s);
  }
});

test('manual Medium and Auto Medium differ in texture budget and adaptation eligibility', () => {
  for (const adaptiveQuality of [false, true]) {
    const { s, select, adaptive, note } = panel(1, { adaptiveQuality, adaptiveLevel: 2 });
    select('auto');
    assert.equal(s.adaptiveLevel, 2, 'selecting the same preset should keep its active adjustments');
    select('1');
    assert.deepEqual([adaptive.disabled, adaptive.checked, note.hidden, s.adaptiveLevel], [true, false, false, 0]);
    assert.equal(loadSettings().adaptiveQuality, adaptiveQuality);
    select('auto');
    assert.deepEqual([adaptive.disabled, adaptive.checked, note.hidden], [false, adaptiveQuality, true]);
  }
});

test('Render scale is available only with FSR off and keeps its saved value through preset changes', () => {
  const { select, scale } = panel(2, { renderScale: 0.75, upscaling: 'quality' });
  assert.equal(scale.disabled, true);
  select('3'); // Ultra defaults to Off.
  assert.equal(scale.disabled, false);
  select('auto');
  assert.equal(scale.disabled, true);
  for (const mode of ['off', 'quality', 'balanced', 'performance', 'dynamic', 'off']) {
    select(mode, 'upscaling');
    assert.equal(scale.disabled, mode !== 'off');
    assert.equal(loadSettings().renderScale, 0.75);
  }
});

test('Dynamic locks the switch on without replacing the saved fixed-mode preference', () => {
  for (const dynamicRes of [false, true]) {
    const { dynamic, menu, select } = panel(2, { upscaling: 'dynamic', upscalingAuto: false, dynamicRes });
    assert.deepEqual([dynamic.disabled, dynamic.checked], [true, true]);
    select('off', 'upscaling');
    assert.deepEqual([dynamic.disabled, dynamic.checked], [false, dynamicRes]);
    assert.equal(menu.resInfo(), '1600×900 · FSR off');
    Object.assign(menu.game.renderer, { internalSize: { w: 880, h: 495 }, dynScale: dynamicRes ? 0.55 : 1 });
    assert.equal(menu.resInfo(), '880×495 → 1600×900 · ' + (dynamicRes ? 'Dynamic resolution' : 'Upscaled'));
    select('dynamic', 'upscaling');
    assert.deepEqual([dynamic.disabled, dynamic.checked], [true, true]);
    assert.equal(loadSettings().dynamicRes, dynamicRes);
  }
});

test('FastRender is on by default and stays off across preset changes until re-enabled', () => {
  for (const tier of [0, 1, 2, 3]) {
    const { menu, batching, filter, select } = panel(tier);
    const toggle = el => { el.checked = !el.checked; el.dispatchEvent(new Event('input')); };
    const fast = menu.game.renderer.fastRender;
    assert.deepEqual([batching.checked, filter.checked, filter.disabled], [true, false, false]);
    toggle(filter);
    assert.equal(fast.triangles, true);
    toggle(batching);
    assert.deepEqual([fast.enabled, filter.checked, filter.disabled], [false, false, true]);
    for (const preset of ['2', '3', 'auto']) {
      select(preset);
      const saved = loadSettings();
      assert.deepEqual([saved.fastRender, saved.fastRenderTriangles], [false, true]);
      assert.deepEqual([batching.checked, filter.disabled], [false, true]);
    }
    toggle(batching);
    assert.deepEqual([fast.enabled, filter.checked, filter.disabled], [true, true, false]);
    assert.equal(loadSettings().fastRender, true);
  }
});

test('camera selection persists and remembers the shutter preference when motion is reduced', () => {
  const { s, select, active, shutter, reduce } = panel(1);
  assert.deepEqual(active('cameraProfile'),['Action']);
  assert.ok(shutter.checked && !shutter.disabled);
  select('phone','cameraProfile');
  assert.deepEqual(active('cameraProfile'),['Phone']);
  assert.equal(loadSettings().cameraProfile,'phone');
  assert.ok(!shutter.checked && shutter.disabled);
  select('mirrorless','cameraProfile');
  assert.equal(loadSettings().cameraProfile,'mirrorless');
  select('action','cameraProfile');
  reduce.checked=true;
  reduce.dispatchEvent(new Event('input'));
  assert.ok(shutter.disabled && !shutter.checked && s.cameraShutter);
  reduce.checked=false;
  reduce.dispatchEvent(new Event('input'));
  assert.ok(shutter.checked && !shutter.disabled);
  shutter.checked=false;
  shutter.dispatchEvent(new Event('input'));
  select('mirrorless','cameraProfile');
  select('action','cameraProfile');
  assert.equal(loadSettings().cameraShutter,false);
  assert.ok(!shutter.checked && !shutter.disabled);
});

test('unknown camera or malformed motion settings fall back to a valid choice', () => {
  for (const k of ['__proto__','toString',null,['phone']]) {
    globalThis.localStorage={getItem:()=>JSON.stringify({cameraProfile:k,cameraShutter:'false',reduceMotion:23})};
    const saved=loadSettings();
    assert.equal(saved.cameraProfile,DEFAULT_SETTINGS.cameraProfile);
    assert.equal(saved.cameraShutter,DEFAULT_SETTINGS.cameraShutter);
    assert.equal(saved.reduceMotion,DEFAULT_SETTINGS.reduceMotion);
  }
});
