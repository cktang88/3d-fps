import assert from 'node:assert/strict';
import test from 'node:test';
import { Bot } from '../../src/game/bots/Bot.js';
import { Weapon } from '../../src/game/weapons/Weapon.js';
import { ATTACHMENTS, WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const ids = Object.keys(WEAPONS);
const close = (a, b) => assert(Math.abs(a - b) < 1e-8, a + ' vs ' + b);

test('fresh player and bot shots sample the displayed cone, including independent pellets', async t => {
  const { g, p, equip } = await inputFixture(ids);
  t.after(() => g.physics.world.free());
  let seed = 0x70bc11;
  t.mock.method(Math, 'random', () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  g.viewmodel.onFire = g.aimRecoil.add = g.fpcam.addKick = g.effects.muzzleFlash = () => {};
  g.viewmodel.worldPoint = () => null;
  for (const [slot, id] of ids.entries()) {
    const w = equip(slot);
    p.yaw = p.pitch = 0;
    const bot = { game: g, weapon: w, eye: p.position, aimYaw: 0, aimPitch: 0, _recoilComp: () => [0, 0] };
    for (const ads of [0, 1]) for (const owner of ['player', 'bot']) {
      const angle = ads ? w.stats.adsSpread : w.stats.hipSpread;
      const radius = Math.tan(angle * Math.PI / 180);
      const label = [id, ads, owner].join(' ');
      assert(radius > 0, label);
      let n = 0, x = 0, y = 0, min = 1, max = 0;
      const points = new Set();
      g.ballistics.fire = (_, origin, d) => {
        close(d.length(), 1);
        const dx = d.x / (-d.z * radius), dy = d.y / (-d.z * radius);
        const r = Math.hypot(dx, dy);
        min = Math.min(r, min);
        max = Math.max(r, max);
        x += dx;
        y += dy;
        points.add(dx);
        n++;
      };
      for (let i = 0; i < 512; i++) {
        w.resetForSpawn();
        w.adsT = ads;
        const [shot] = w.update(0, { aim: !!ads, firePressed: true });
        close(shot.spread, angle);
        if (owner === 'player') g._playerFire(shot);
        else Bot.prototype._shoot.call(bot, shot);
      }
      assert.equal(n, 512 * (w.stats.pellets || 1), label);
      assert(points.size > n * 0.99, label);
      assert(min < 0.1 && max > 0.95 && max <= 1 + 1e-8, label);
      assert(Math.hypot(x, y) / n < 0.09, label);
    }
  }
});

test('stance and zoom can tighten every profile without removing base variation', () => {
  for (const id of ids) {
    const opts = WEAPONS[id].attachments.filter(a => ATTACHMENTS[a].slot === 'optic');
    for (const optic of [undefined, ...opts]) {
      const w = new Weapon(id, { optic, barrel: 'longbarrel', underbarrel: 'bipod', laser: 'laser' });
      w.laserOn = false;
      close(w.currentSpread(), WEAPONS[id].hipSpread);
      w.laserOn = true;
      close(w.currentSpread(), w.stats.hipSpread);
      let previous = w.currentSpread();
      for (let i = 1; i <= 100; i++) {
        w.adsT = i / 100;
        const next = w.currentSpread();
        assert(next <= previous + 1e-8 && previous - next < 0.1, id);
        previous = next;
      }
      close(previous, w.stats.adsSpread);
      w.laserOn = false;
      close(w.currentSpread(), previous);
      assert(w.currentSpread(1) > previous && w.currentSpread(0, true) > previous, id);
      const [shot] = w.update(0, { aim: true, crouched: true, firePressed: true });
      assert(shot.spread >= 0.03 && shot.spread < previous, id);
    }
  }
});

test('HUD matches the firing stance through prone, crouch and slide', async t => {
  const { g, p, key, tap, mouse, equip } = await inputFixture(['m4']);
  t.after(() => g.physics.world.free());
  const w = equip();
  const advance = n => { for (let i = 0; i < n; i++) g.update(1 / 60); };
  mouse(2, true);
  advance(100);
  close(g.currentSpread, w.stats.adsSpread);
  for (const code of ['KeyZ', 'KeyC']) {
    tap(code);
    advance(25);
    assert.equal(p.prone, code === 'KeyZ');
    close(g.currentSpread, w.stats.adsSpread * 0.8);
    tap(code);
    advance(25);
    close(g.currentSpread, w.stats.adsSpread);
  }
  mouse(2, false);
  key('KeyW', true);
  key('ShiftLeft', true);
  advance(40);
  tap('KeyC');
  advance(4);
  assert(p.sliding && p.crouching && !w.ctx.crouched);
  close(g.currentSpread, w._fire().spread);
});

test('tap and burst recovery agree across frame rates at the same input times', () => {
  function series(id, mode, hz) {
    const w = new Weapon(id);
    w.modeIndex = w.stats.modes.indexOf(mode);
    w.adsT = 1;
    const samples = [];
    for (let i = 0; i < hz * 2; i++) {
      const shots = w.update(1 / hz, { aim: true, firePressed: i % (hz / 5) === 0 });
      for (const shot of shots) samples.push(shot.spreadBloom);
    }
    return samples;
  }
  for (const [id, mode] of [['m4', 'auto'], ['vss', 'auto'], ['scar', 'burst'], ['mp5', 'burst']]) {
    const reference = series(id, mode, 240);
    assert(reference.length >= 9 && reference[8] > 0);
    for (const hz of [30, 60, 90, 120]) {
      const actual = series(id, mode, hz);
      assert.equal(actual.length, reference.length);
      actual.forEach((value, i) => close(value, reference[i]));
    }
  }
});
