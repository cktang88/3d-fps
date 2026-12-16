import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Bot } from '../../src/game/bots/Bot.js';

function fixture() {
  const events = [], heard = [];
  const game = {
    player: { position: new Vector3() },
    audio: {
      footstep: (...args) => events.push(args),
      gunshot: (...args) => events.push(args),
    },
    effects: { muzzleFlash() {} }, ballistics: { fire() {} },
    level: { surfaceAt: () => 'metal' },
    alertBots: (...args) => heard.push(args),
  };
  const bot = new Bot(game, 1);
  bot._step = 0;
  bot._stepSide = 1;
  return { bot, events, heard };
}

test('remote footsteps alternate at ground level and follow travel independent of frame rate', () => {
  for (const hz of [30,60,144]) {
    const { bot, events, heard } = fixture();
    bot.position.set(4,2,8);
    for (let i=0; i<5*hz; i++) {
      bot.position.z -= 3 / hz;
      bot._footfalls(1/hz,0,-3/hz);
    }
    assert.equal(events.length,15);
    assert.equal(heard.length,events.length);
    for (const [i,[pos,surface,volume]] of events.entries()) {
      assert.equal(pos.y,2.1);
      assert.equal(pos.x,4 + (i%2 ? .09 : -.09));
      assert.equal(surface,'metal');
      assert(volume > .5 && volume < .9);
    }
  }
});

test('no footsteps in the air, on teleport, or from stale speed while stopped', () => {
  const { bot, events, heard } = fixture();
  bot.velocity.set(5,0,0);
  for (let i=0;i<90;i++) {
    bot._footfalls(1/60,0,0);
    bot._footfalls(1/60,2,0);
  }
  bot.jumpY = .4;
  for (let i=0;i<90;i++) bot._footfalls(1/60,.08,0);
  assert.equal(events.length,0);
  bot.jumpY = 0;
  bot.crouch = 1;
  for (let i=0;i<60;i++) bot._footfalls(1/60,.02,0);
  assert.equal(events.length,1);
  assert(events[0][2] < .3);
  assert.equal(heard.length,0);
  bot.crouch = 0;
  bot.position.x = 32;
  for (let i=0;i<60;i++) bot._footfalls(1/60,.08,0);
  assert.equal(events.length,1);
  assert(heard.length > 0);
});

test('a remote shot uses the visible source position and plays once per event', () => {
  const { bot, events } = fixture();
  const source = new Vector3(-4,1.5,2);
  bot.model = { muzzleWorld: () => source, onFire() {} };
  bot._recoilComp = () => [0,0];
  bot._shoot({ pellets:6, spread:0 });
  assert.equal(events.length,1);
  assert.deepEqual(events[0],[bot.weapon.stats.sound, source]);
});
