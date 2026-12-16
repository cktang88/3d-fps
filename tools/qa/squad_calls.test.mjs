import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { CALL_BANK } from '../../src/game/CallBank.js';
import { SquadCalls } from '../../src/game/SquadCalls.js';

function setup({ teams = true, enabled = true } = {}) {
  const events = [], files = new Set();
  const bots = Array.from({ length:6 }, (_,i) => ({
    team: i<3 ? 0 : 1, stats:{kills:0}, memory:new Map(), alive:true,
    head:new Vector3(3+i,1.7,0), position:new Vector3(3+i,0,0), weapon:{state:'idle'},
  }));
  const game = {
    bots, time:0, settings:{squadCalls:enabled}, mode:{teams}, match:{state:'live'},
    player:{ alive:true, stats:{kills:0}, team:0, position:new Vector3() },
    physics:{ lineOfSight:() => true },
    audio:{
      running:true, listener:{pos:new Vector3()}, has:key=>files.has(key),
      load:async (key,url)=>{
        const clip = readFileSync(url.replace('./assets/','public/assets/'));
        assert.equal(clip.toString('ascii',0,4),'OggS');
        files.add(key);
      },
      play:(key,options)=>{
        const src = { stop(){ this.stopped = true; } };
        events.push({ time:game.time, key, options, src });
        return src;
      },
    },
  };
  const calls = new SquadCalls(game,()=>0);
  calls.start();
  const tick = time => { game.time = time; calls.update(); };
  return {calls,game,bots,events,tick,files};
}

test('the bank loads on demand for team play and all 27 clips are distinct', async () => {
  const lines = Object.values(CALL_BANK).flat();
  assert.equal(new Set(lines.map(line=>line.text)).size,27);
  assert.equal(setup({teams:false}).files.size,0);
  const {game,files,tick,calls} = setup({enabled:false});
  assert.equal(files.size,0);
  game.settings.squadCalls = true;
  tick(1);
  await calls.loading;
  assert.equal(files.size,27);
  for (const line of lines) assert(files.has('call_'+line.id));
});

test('fresh pressure follows a living speaker, cuts out on death and cannot end a later call', async () => {
  const {bots,game,calls,events,tick} = setup();
  await calls.loading;
  bots[0].lastHitTime = 1;
  tick(1);
  assert.equal(events.length,0);
  tick(3);
  bots[0].lastHitTime = 6;
  tick(6);
  assert.equal(events[0].options.kind,'voice');
  assert.equal(events[0].options.follow(),bots[0].head);
  bots[0].alive = false;
  tick(6.01);
  assert(events[0].src.stopped);
  assert.equal(events[0].options.follow(),null);
  bots[1].attention = {kind:'sound',at:28,until:30};
  tick(27);
  assert.equal(events.length,1);
  tick(28);
  assert.equal(events[1].key,'call_what-was-that');
  events[0].src.onended();
  assert.equal(calls.active.source,events[1].src);
  game.settings.squadCalls = false;
  tick(28.03);
  assert(events[1].src.stopped);
});

test('opponents cannot give a report or make a call through walls or beyond earshot', async () => {
  const {game,bots,events,tick,calls} = setup();
  await calls.loading;
  const enemy = bots[5];
  enemy.target = game.player;
  enemy.memory.set(game.player,{visible:true,spotted:true});
  tick(6);
  enemy.position.x = 11;
  enemy.lastHitTime = 8;
  tick(8);
  tick(10);
  enemy.position.x = 8;
  game.physics.lineOfSight = () => false;
  enemy.weapon.state = 'reload';
  tick(11);
  game.physics.lineOfSight = () => true;
  tick(13);
  assert.equal(events.length,0);
  enemy.weapon.state = 'idle';
  tick(14);
  enemy.weapon.state = 'reload';
  tick(15);
  assert.equal(events[0].key,'call_reloading');
});

test('rounds reset ownership and stale events never resume after the cooldown', async () => {
  const {game,calls,tick,events} = setup();
  await calls.loading;
  const point = game.mode.control = {status:'open',contains:()=>true};
  tick(1);
  point.status = 'friendly';
  tick(7);
  assert.equal(events[0].key,'call_secured');
  point.status = 'contested';
  calls.start();
  assert(events[0].src.stopped);
  tick(8);
  point.status = 'enemy';
  tick(15);
  assert.equal(events.length,1);
  game.player.stats.kills++;
  tick(16);
  assert.equal(events[1].key,'call_good-work');
  events[1].src.onended();
  game.player.stats.kills++;
  tick(17);
  tick(162);
  assert.equal(events.length,2);
});

test('a ten-minute stress match respects global, per-soldier and phrase limits', async () => {
  const {bots,events,tick,calls,game} = setup();
  await calls.loading;
  for (let t=0; t<600; t++) {
    for (const b of bots) {
      b.suppression = t%2;
      b.weapon.state = t%3 ? 'idle':'reload';
      if (t%5===0) b.stats.kills++;
    }
    if (t%7===0) game.player.stats.kills++;
    tick(t);
    calls.active?.source.onended();
  }
  assert(events.length>=10 && events.length<=32);
  const last = new Map();
  events.forEach(({time,key,options},i)=>{
    if (i) {
      assert(time-events[i-1].time>=19);
      assert.notEqual(key,events[i-1].key);
    }
    assert(time-(last.get(key)??-Infinity)>105);
    assert(time-(last.get(options.pos)??-Infinity)>=46);
    last.set(key,time);
    last.set(options.pos,time);
  });
});
