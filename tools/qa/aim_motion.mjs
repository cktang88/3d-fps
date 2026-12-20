// node tools/qa/aim_motion.mjs
// Replay the same mouse travel at different frame rates and across the full zoom curve.
import assert from 'node:assert/strict';
import { inputFixture } from './input_fixture.mjs';

const { g, p, camera, equip, move, mouse, key, lock, events } = await inputFixture(['m4', 'awm']);
const { settings, viewmodel } = g;
const deg = Math.PI / 180;
const referenceSensitivity = 3.2; // The original hip sway at this sensitivity sets the visual weight.
const close = (actual, expected, eps, label) =>
  assert(Math.abs(actual - expected) <= eps, `${label}: got ${actual}, expected ${expected} ±${eps}`);

// Measure just the turn applied by look, excluding any idle animation added later.
let yaw;
const look = p.look.bind(p);
p.look = (...args) => {
  const before = p.yaw;
  look(...args);
  yaw = (before - p.yaw) / deg;
};

for (const hz of [30, 60, 120, 240]) {
  const dt = 1 / hz, tick = (n = 1) => { for (let i = 0; i < n; i++) g.update(dt); };
  function ready(slot) {
    const w = equip(slot);
    g.fpcam.resetForSpawn();
    tick(hz);
    return w;
  }

  settings.fov = 100;
  camera.aspect = 16 / 9;
  ready(0);
  // 960 small events over one second. At 60 Hz this is 16 counts per frame.
  for (let frame = 0; frame < hz; frame++) {
    for (let i = 0; i < 960 / hz; i++) move(1, i % 2);
    tick();
  }
  close(p.yaw / deg, -960 * 0.022, 1e-6, `${hz} Hz yaw`);
  close(p.pitch / deg, -480 * 0.022, 1e-6, `${hz} Hz pitch`);
  close(viewmodel.swayRot.x.y, -16 / referenceSensitivity * 0.0016 * 0.36, 0.0001, `${hz} Hz yaw sway`);
  close(viewmodel.swayPos.x.y, 8 / referenceSensitivity * 0.0003 * 0.36, 0.00001, `${hz} Hz vertical sway`);

  key('KeyW', true); key('ShiftLeft', true); tick(hz / 2);
  assert(p.sprinting);
  move(12); tick();
  close(yaw, 12 * 0.022, 1e-6, `${hz} Hz sprint sensitivity`);
  move(12); lock(false); tick(); lock(true); tick();
  close(yaw, 0, 1e-9, 'mouse motion replayed on resume');
  g.update(0);
  assert(Number.isFinite(viewmodel.swayRot.x.y) && Number.isFinite(viewmodel.swayPos.x.y));

  let maxError = 0;
  for (const [slot, fov, aspect, mult] of [[0, 100, 16 / 9, 1], [1, 70, 4 / 3, 1], [1, 120, 21 / 9, 0.65]]) {
    settings.fov = fov;
    settings.adsSensMult = mult;
    camera.aspect = aspect;
    const w = ready(slot);
    // The slider describes a reference display. Use the actual horizontal
    // projection after resizing to measure the change in screen response.
    const unzoomed = camera.projectionMatrix.elements[0];
    for (const aim of [true, false]) {
      mouse(2, aim);
      for (let frame = 0; frame < hz; frame++) {
        // A fixed pixel displacement at screen centre scales with the displayed projection.
        const projection = camera.projectionMatrix.elements[0];
        const expected = (1 - w.adsT) + w.adsT * mult;
        move(8); tick();
        const response = yaw / (8 * 0.022) * projection / unzoomed;
        maxError = Math.max(maxError, Math.abs(response - expected));
        close(response, expected, 0.001, `${hz} Hz ${w.id} ${aim ? 'enter' : 'exit'} frame ${frame}`);
      }
      assert.equal(w.adsT, +aim);
      close(yaw / (8 * 0.022), aim ? mult / w.zoom() : 1, 0.001, `${hz} Hz settled sensitivity`);
      // Use the actual turn before scope drift, including zoom and the user's ADS multiplier.
      const turn = yaw / (referenceSensitivity * 0.022) * hz / 60;
      const weight = (slot ? 0.19 : 0.36) * (aim ? 0.06 : 1);
      close(viewmodel.swayRot.target.y, -turn * 0.0016 * weight, 1e-9, `${hz} Hz ${w.id} settled sway`);
    }
  }
  console.log(`${hz} Hz passed mouse accumulation, sway, resume and zoom. Peak screen response error ${maxError.toFixed(6)}.`);
}

// Changing camera settings during a pause must not turn the old projection
// into a temporary zoom, or reinstate an old toggle after switching to hold.
const zoomedSlot = equip(1);
settings.toggleAds = true;
settings.fov = 70;
settings.adsSensMult = 0.3;
camera.aspect = 16 / 9;
const settle = () => { for (let i = 0; i < 60; i++) g.update(1 / 60); };
settle();
mouse(2, true); mouse(2, false); settle();
assert.equal(zoomedSlot.adsT, 1);
for (const [toggle, fov, response] of [[true, 120, 0.3 / zoomedSlot.zoom()], [false, 70, 0.3 / zoomedSlot.zoom()], [true, 120, 1]]) {
  lock(false); settings.toggleAds = toggle; settings.fov = fov; g.update(1 / 60);
  lock(true); move(100); g.update(0.1);
  close(yaw / (100 * 0.022), response, 0.001, 'first turn after changing FOV');
  settle();
}
assert.equal(zoomedSlot.adsT, 0, 'switching back to toggle resumed a stale zoom');
settings.toggleAds = false;

// Uneven frames over one second. Check 8 kHz input and browser-coalesced events.
for (const coalesced of [false, true]) {
  equip();
  g.fpcam.resetForSpawn();
  for (let step = 0; step < 60; step++) g.update(1 / 60);
  for (let cycle = 0; cycle < 10; cycle++) {
    for (const ms of [4, 12, 33, 10, 16, 25]) {
      if (coalesced) move(8 * ms);
      else for (let i = 0; i < 8 * ms; i++) move(1);
      g.update(ms / 1000);
      close(viewmodel.swayRot.target.y, -40 * 0.0016 * 0.36, 1e-8, 'sway limit');
    }
  }
  close(p.yaw / deg, -8000 * 0.022, 1e-6, 'high-rate turn');
}
console.log('8 kHz and coalesced input produced the same turn under uneven frame times.');

// Read the actual UI bounds, exercise both endpoints and preserve saved preferences.
const { Menu, DEFAULT_SETTINGS, loadSettings, saveSettings } = await import('../../src/ui/Menu.js');
const menu = Object.assign(Object.create(Menu.prototype), { s: DEFAULT_SETTINGS, game: g });
const html = menu.settingsHtml();
let saved;
globalThis.localStorage = { setItem: (_, data) => { saved = data; }, getItem: () => saved };
for (const [action, min, max, step] of [
  ['sensitivity', 0.2, 24, 0.05], ['adsSensMult', 0.3, 4, 0.05], ['fov', 70, 120, 1], ['viewmodelFov', 40, 70, 1],
]) {
  const input = html.match(new RegExp(`<input\\b[^>]*\\bdata-set="${action}"[^>]*>`))?.[0];
  assert(input, `missing ${action} slider`);
  assert.match(input, /\saria-label="[^"]+"/);
  for (const [key, value] of Object.entries({ type: 'range', min, max, step })) {
    assert(input.includes(` ${key}="${value}"`), `${action} ${key}`);
  }
  for (const value of [min - 1, min, max, max + 1]) {
    saveSettings({ [action]: value });
    assert.equal(loadSettings()[action], Math.min(max, Math.max(min, value)), action);
  }
}
for (const sensitivity of [0.2, 1.6, 3.2, 6, 12, 24]) {
  saveSettings({ ...DEFAULT_SETTINGS, sensitivity });
  settings.sensitivity = loadSettings().sensitivity;
  assert.equal(settings.sensitivity, sensitivity);
  equip(0);
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  move(100);
  g.update(1 / 60);
  close(yaw, 100 * 0.022 * sensitivity, 1e-5, 'saved sensitivity ' + sensitivity);
}
console.log('Mouse range preserved old settings and reached 52.8 degrees per 100 counts.');

const profile = { ...DEFAULT_SETTINGS, sensitivity: 1.65, adsSensMult: 0.85, fov: 107, viewmodelFov: 61,
  invertY: true, toggleAds: true, holdCrouch: true, career: { ...DEFAULT_SETTINGS.career, xp: 1450 } };
saveSettings(profile);
assert.deepEqual(loadSettings(), profile);
// A JSON exponent can overflow to Infinity. Keep the rest of a damaged profile.
saved = `{"sensitivity":"obsolete","adsSensMult":1e999,"fov":null,"viewmodelFov":[],
  "invertY":"false","toggleAds":1,"holdCrouch":{},"career":{"xp":1450}}`;
const recovered = loadSettings();
assert.deepEqual(recovered, { ...DEFAULT_SETTINGS, career: profile.career });
Object.assign(settings, recovered);
equip(0);
move(10); key('KeyW', true);
for (let i = 0; i < 30; i++) g.update(1 / 60);
assert(Number.isFinite(p.yaw) && p.yaw < 0 && Number.isFinite(p.velocity.z) && p.position.z < -0.5);
console.log('Invalid saved inputs recovered before the first turn and forward movement.');

// Same 0.5 s diagonal turn at both slider limits and at the original calibration.
// Compare a single event with 128 small events per frame, below the sway cap.
for (const [sensitivity, invertY, polls] of [[0.2, false, 128], [3.2, false, 1], [3.2, true, 128], [24, true, 1]]) {
  Object.assign(settings, { sensitivity, invertY });
  equip(0);
  g.fpcam.resetForSpawn();
  settle();
  const scale = referenceSensitivity / sensitivity / polls;
  for (let i = 0; i < 30; i++) {
    for (let j = 0; j < polls; j++) move(16 * scale, (invertY ? -8 : 8) * scale);
    g.update(1 / 60);
  }
  close(p.yaw / deg, -33.792, 1e-6, 'equal yaw');
  close(p.pitch / deg, -16.896, 1e-6, 'equal pitch');
  close(viewmodel.swayRot.x.y, -16 * 0.0016 * 0.36, 0.0001, 'equal yaw sway');
  close(viewmodel.swayPos.x.y, 8 * 0.0003 * 0.36, 0.00001, 'equal vertical sway');
}

Object.assign(settings, { sensitivity: referenceSensitivity, invertY: false });
for (const sign of [-1, 1]) {
  p.pitch = -sign * 88.9 * deg;
  move(0, sign * 16); g.update(1 / 60);
  close(p.pitch / deg, -sign * 89, 1e-6, 'pitch limit');
  const accepted = sign * 0.1 / (referenceSensitivity * 0.022);
  close(viewmodel.swayPos.target.y, accepted * 0.0003 * 0.36, 1e-9, 'partial pitch turn');
  move(0, sign * 16); g.update(1 / 60);
  close(viewmodel.swayPos.target.y, 0, 1e-9, 'pushing past pitch limit');
}

// A shot turns the player's aim. It already has its own spring on the gun.
p.pitch = 0;
const shots = events.actions;
mouse(0, true);
let peakPitch = 0;
for (let i = 0; i < 30; i++) {
  if (i === 1) mouse(0, false);
  g.update(1 / 60);
  peakPitch = Math.max(peakPitch, p.pitch);
  close(viewmodel.swayRot.target.x, 0, 1e-9, 'pitch kick leaked into turn sway');
  close(viewmodel.swayRot.target.y, 0, 1e-9, 'yaw kick leaked into turn sway');
}
assert(events.actions === shots + 1 && peakPitch > 0.1 * deg, 'expected a live shot with recoil');
console.log('Turn sway follows accepted angles through sensitivity, inversion, pitch limits and recoil.');
