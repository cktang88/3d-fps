import assert from 'node:assert/strict';
import test from 'node:test';
import { AimRecoil } from '../../src/game/weapons/Recoil.js';
import { BLOOM, Weapon } from '../../src/game/weapons/Weapon.js';
import { WEAPONS } from '../../src/game/weapons/WeaponDefs.js';
import { inputFixture } from './input_fixture.mjs';

const close = (a, b, label) => assert(Math.abs(a - b) < 1e-8, `${label}: ${a} vs ${b}`);

test('only continuous fire carries time across a frame boundary', () => {
  for (const [id, def] of Object.entries(WEAPONS)) {
    if (!def.modes.includes('auto')) continue;
    const w = new Weapon(id, def.defaults);
    while (w.mode !== 'auto') w.cycleMode();
    const held = { fire: true, firePressed: true }; // bots repeat this on each tick
    const interval = 60 / def.rpm;
    let n = 0;
    const tick = dt => {
      for (const shot of w.update(dt, held)) {
        close(w.time - shot.age, 0.1 + interval * n++, id);
        assert(shot.age >= 0 && shot.age <= dt);
        assert.equal(w.lastShotTime, w.time);
      }
    };
    tick(0.1);
    assert.equal(n, 1, id + ' banked time on initial press');
    for (const dt of [0.087, 0.023, 0.1, 0.1]) tick(dt);
    assert.equal(n, 1 + Math.floor(0.31 / interval), id);
    for (const input of [{ ...held, fireReleased: true }, { firePressed: true }]) {
      const shots = w.update(0.1, input);
      assert.equal(shots.length, 1, id + ' replayed a fresh click');
      close(shots[0].age, 0, id + ' backdated a fresh click');
      close(w.cooldown, interval, id);
    }
  }
});

test('follow-ups inherit exactly the aim motion between shots, including two in one frame', async t => {
  const { g, p, equip, mouse } = await inputFixture(['mp5', 'scar']);
  t.after(() => g.physics.world.free());
  t.mock.method(Math, 'random', () => 0.5);
  const samples = [];
  const fire = g._playerFire.bind(g);
  g._playerFire = shot => {
    samples.push({ pitch: p.pitch, yaw: p.yaw, shot });
    fire(shot);
  };
  for (const slot of [0, 1]) for (const hz of [30, 60, 144, 10]) {
    const w = equip(slot);
    g.aimRecoil.reset();
    g.fpcam.resetForSpawn();
    mouse(2, true);
    for (let i = 0; i < hz * 2; i++) g.update(1 / hz);
    assert.equal(w.adsT, 1);
    const burst = w.mode === 'burst', count = burst ? w.stats.burst : 6;
    const interval = 60 / (burst ? w.stats.burstRpm : w.stats.rpm);
    const label = `${w.id} ${hz} Hz`;
    samples.length = 0;
    let pitch = p.pitch, yaw = p.yaw;
    const before = g.fpcam.euler.x;
    mouse(0, true);
    g.update(1 / hz);
    assert.equal(samples.length, 1, label);
    assert(g.fpcam.euler.x > before, label + ' delayed visible response');
    if (burst) mouse(0, false);
    for (let i = 0; i < hz && samples.length < count; i++) g.update(1 / hz);
    assert(samples.length >= count, label);
    const exact = new AimRecoil();
    for (const sample of samples) {
      close(sample.pitch, pitch, label + ' pitch');
      close(sample.yaw, yaw, label + ' yaw');
      exact.add(sample.shot.pitch, sample.shot.yaw);
      const { dp, dy } = exact.update(interval, w, interval);
      assert(dp > 0, label + ' missing follow-up motion');
      pitch += dp;
      yaw += dy;
    }
    mouse(0, false);
    // Recovery starts from the final scheduled shot, including the part
    // of the last frame that already elapsed before releasing the button.
    const pause = 0.35, spread = w.spread;
    for (let rest = pause - samples.at(-1).shot.age; rest > 1e-10; rest -= 1 / hz) g.update(Math.min(rest, 1 / hz));
    const tail = exact.update(pause - interval, w, pause);
    close(p.pitch, pitch + tail.dp, label + ' pitch during recovery');
    close(p.yaw, yaw + tail.dy, label + ' yaw during recovery');
    // Both profiles recover two steps after 100 ms beyond their 250 ms delay.
    assert.equal(w.shotIndex, count - 2, label + ' resumed on a different step');
    const elapsed = pause - BLOOM.DELAY - 60 / w.stats.rpm;
    close(w.spread, Math.max(0, spread - w.stats.spreadRecovery * elapsed), label + ' spread recovery');
    mouse(2, false);
  }
});
