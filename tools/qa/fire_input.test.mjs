// node --test tools/qa/fire_input.test.mjs
// Trigger responsiveness through real Input events, Game.update and Weapon:
// every click fires on the next update, latched taps keep the fire-rate cap,
// automatic cadence is exact at any frame rate and the sprint-out buffers.
import assert from 'node:assert/strict';
import test from 'node:test';
import { TAP_BUFFER, Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = ['m4', 'scar', 'mp5', 'vss', 'rpk', 'm870', 'm24', 'p226', 'm1911'];
const fx = await inputFixture(ids);
const { g, p, equip, mouse, key, tap } = fx;
test.after(() => g.physics.world.free());

// Shot times on the simulation clock, including the sub-frame age of each shot.
const shots = [];
const fire = g._playerFire.bind(g);
g._playerFire = shot => { shots.push(g.time - (shot.age ?? 0)); fire(shot); };

function ready(id, mode, hz) {
  const w = equip(ids.indexOf(id));
  while (mode && w.mode !== mode) w.cycleMode();
  for (let i = 0; i < hz; i++) g.update(1 / hz);
  assert.equal(w.state, 'idle', id);
  w.ammo = 999;
  shots.length = 0;
  return w;
}
const click = () => { mouse(0, true); mouse(0, false); };
const cycle = w => 60 / w.stats.rpm;
let seed = 0x5eed;
const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;

test('a click between two frames fires on the very next update in every mode', () => {
  for (const hz of [30, 60, 144]) {
    for (const [id, mode] of [['m4', 'semi'], ['m4', 'auto'], ['scar', 'burst'], ['m870'], ['m24'], ['p226']]) {
      const w = ready(id, mode, hz);
      for (let n = 0; n < 5; n++) {
        // A random number of idle frames puts the click at a different phase each time.
        for (let i = Math.ceil(cycle(w) * hz) + 2 + Math.floor(rand() * 5); i > 0; i--) g.update(1 / hz);
        while (w.state !== 'idle' || w.burstLeft || w.cooldown > 0) g.update(1 / hz);
        const before = shots.length, t = g.time;
        click();
        g.update(1 / hz);
        const label = `${id} ${w.mode} ${hz} Hz click ${n}`;
        assert.equal(shots.length, before + 1, label + ' did not fire on the next update');
        assert(Math.abs(shots.at(-1) - (t + 1 / hz)) < 1e-9, label + ' fired at the wrong time');
      }
    }
  }
});

test('a click is latched even if the release of the previous one was lost', () => {
  const w = ready('p226', null, 60);
  mouse(0, true); g.update(1 / 60); // the mouseup never arrives (released over browser UI)
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  mouse(0, true); g.update(1 / 60);
  assert.equal(shots.length, 2, 'the second mousedown was ignored as already held');
  mouse(0, false);
  assert(!fx.input.is('fire'));
  w.ammo = 999;
});

test('20 rapid taps give 20 shots, and spamming never breaks the fire-rate cap', () => {
  for (const hz of [30, 60, 144]) {
    for (const [id, mode] of [['p226'], ['m1911'], ['m4', 'semi'], ['scar', 'semi'], ['vss', 'semi']]) {
      for (const [lo, hi, label] of [[0.8, 1.3, 'human'], [0.25, 0.4, 'spam']]) {
        const w = ready(id, mode, hz), interval = cycle(w), dt = 1 / hz;
        const presses = [];
        let t = 0, next = 0;
        while (presses.length < 20 || t < next + 1) {
          // Dispatch every tap that falls inside the next frame, possibly several.
          while (presses.length < 20 && next < t + dt) { presses.push(g.time); click(); next += interval * (lo + rand() * (hi - lo)); }
          g.update(dt); t += dt;
        }
        const name = `${id} ${hz} Hz ${label} taps`;
        for (let i = 1; i < shots.length; i++) {
          assert(shots[i] - shots[i - 1] > interval - 1e-9, `${name} broke the ${(interval * 1000).toFixed(0)} ms cap`);
        }
        if (label === 'human') {
          assert.equal(shots.length, 20, `${name} dropped ${20 - shots.length} of 20`);
          // A latched tap waits only for the cycle, never longer than the buffer.
          shots.forEach((s, i) => assert(s - presses[i] <= TAP_BUFFER + dt + 1e-9, `${name} shot ${i} fired late`));
        } else {
          const span = presses.at(-1) - presses[0];
          assert(shots.length >= Math.floor(span / interval), `${name} did not fire at the cap (${shots.length})`);
          assert(shots.at(-1) <= presses.at(-1) + TAP_BUFFER + dt + 1e-9, `${name} fired long after the last press`);
        }
      }
    }
  }
});

test('two complete clicks inside one long frame are two shots', () => {
  for (const [id, mode] of [['p226'], ['m4', 'semi'], ['m4', 'auto']]) {
    const w = ready(id, mode, 60);
    click(); click();
    g.update(0.1);
    for (let i = 0; i < 30; i++) g.update(1 / 60);
    assert.equal(shots.length, 2, `${id} ${w.mode}`);
    assert(Math.abs(shots[1] - shots[0] - cycle(w)) < 1e-9, `${id} ${w.mode} second shot was not one cycle later`);
  }
});

test('full-auto cadence stays within 1% at 30, 60 and 144 fps and on an uneven clock', () => {
  for (const [id, def] of Object.entries(WEAPONS)) {
    if (!def.modes.includes('auto') || !ids.includes(id)) continue;
    for (const hz of [30, 60, 144, 'uneven']) {
      const w = ready(id, 'auto', 60), interval = 60 / w.stats.rpm;
      mouse(0, true);
      let t = 0;
      while (t < 3) { const dt = hz === 'uneven' ? 1 / (30 + rand() * 114) : 1 / hz; g.update(dt); t += dt; }
      mouse(0, false); g.update(1 / 60);
      const gaps = shots.slice(1).map((s, i) => s - shots[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const label = `${id} ${hz}`;
      assert(Math.abs(mean / interval - 1) < 0.01, `${label} mean ${mean} vs ${interval}`);
      for (const gap of gaps) assert(Math.abs(gap - interval) < 1e-6, `${label} uneven gap ${gap}`);
      assert(Math.abs(shots.length - (1 + Math.floor((t - 1e-9) / interval))) <= 1, `${label} fired ${shots.length}`);
    }
  }
});

test('a click during the sprint-out is buffered and fires when the weapon is ready', () => {
  // Sprint-to-fire in MW2019 / Battlefield / Sandstorm: ~100-250 ms for pistols, SMGs and rifles,
  // longer only for LMGs and bolt rifles.
  for (const [id, def] of Object.entries(WEAPONS)) {
    const max = /m24|awm|rpk/.test(id) ? 0.4 : 0.25;
    assert(def.sprintToFire >= 0.1 && def.sprintToFire <= max, `${id} sprint-to-fire ${def.sprintToFire}`);
  }
  for (const hz of [30, 60, 144]) {
    for (const id of ['m4', 'mp5', 'm24', 'p226']) {
      const w = ready(id, null, hz);
      key('KeyW', true); key('ShiftLeft', true);
      for (let i = 0; i < hz / 2; i++) g.update(1 / hz);
      assert(p.sprinting, id);
      key('ShiftLeft', false); g.update(1 / hz);
      const released = g.time - 1 / hz;
      g.update(1 / hz);
      click(); // well inside the sprint-out, with Shift released
      let frames = 0;
      while (!shots.length && frames++ < hz) g.update(1 / hz);
      key('KeyW', false);
      const label = `${id} ${hz} Hz`;
      assert.equal(shots.length, 1, label + ' dropped the click');
      const waited = shots[0] - released;
      assert(waited >= w.stats.sprintToFire - 1e-9 && waited <= w.stats.sprintToFire + 1 / hz + 1e-9,
        `${label} fired ${(waited * 1000).toFixed(0)} ms after the sprint, not when ready`);
      g.update(1 / hz);
    }
  }
});

test('burst, pump and bolt actions latch a press made just before they are ready', () => {
  const w = ready('scar', 'burst', 60);
  click(); g.update(1 / 60);
  for (let i = 0; i < 6; i++) g.update(1 / 60); // still inside the burst and its delay
  click();
  for (let i = 0; i < 60; i++) g.update(1 / 60);
  assert.equal(shots.length, 6, 'scar burst dropped a click made during its burst');
  const gap = shots[3] - shots[2];
  assert(Math.abs(gap - (60 / w.stats.burstRpm + w.stats.burstDelay)) < 1e-9, 'second burst did not start on time');
  for (const id of ['m870', 'm24']) {
    const a = ready(id, null, 60);
    click(); g.update(1 / 60);
    while (a.state !== 'idle' && a.stateDur - a.stateTime > TAP_BUFFER / 2) g.update(1 / 60);
    click();
    for (let i = 0; i < 60; i++) g.update(1 / 60);
    assert.equal(shots.length, 2, id + ' dropped a click made at the end of its action');
  }
});

test('stale presses never fire late: reloads, dry clicks, held automatic bots', () => {
  // A click early in a reload is not replayed seconds later.
  const w = ready('m4', 'semi', 60);
  w.ammo = 5;
  tap('KeyR'); g.update(1 / 60);
  assert.equal(w.state, 'reload');
  click(); g.update(1 / 60);
  while (w.state === 'reload') g.update(1 / 60);
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  assert.equal(shots.length, 0, 'a click from the start of the reload fired afterwards');
  // A dry click starts the reload and is answered by the click sound only.
  w.ammo = 0; w.reserve = 30;
  click(); g.update(1 / 60);
  assert.equal(w.state, 'reload');
  while (w.state === 'reload') g.update(1 / 60);
  for (let i = 0; i < 30; i++) g.update(1 / 60);
  assert.equal(shots.length, 0, 'the dry click fired after the reload');
  // Bots report a press on every held frame. Releasing must stop at once.
  const bot = new Weapon('m4', WEAPONS.m4.defaults);
  let n = 0;
  for (let i = 0; i < 60; i++) n += bot.update(1 / 144, { fire: true, firePressed: true }).length;
  let after = 0;
  for (let i = 0; i < 60; i++) after += bot.update(1 / 144, {}).length;
  assert(n > 3 && after === 0, `bot fired ${after} shots after releasing`);
});
