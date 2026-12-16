import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { Box3, Vector3, Vector4 } from 'three';
import { Audio } from '../../src/core/Audio.js';
import { PlaceAudio, underRoof } from '../../src/world/ambience/PlaceAudio.js';
import { MAPS } from '../../src/world/Maps.js';

function fixture(mapId) {
  const audio = new Audio();
  let starts = 0, scheduled = 0;
  const parameter = () => ({ setTargetAtTime(value) { this.value = value; scheduled++; } });
  const node = () => ({
    connect(target) { this.output = target; return target; },
    start() { starts++; }, gain: parameter(), pan: parameter(), frequency: parameter(),
    playbackRate: parameter(), Q: parameter(),
  });
  audio.ctx = {
    state: 'running', currentTime: 2, createGain: node, createBufferSource: node,
    createBiquadFilter: node, createStereoPanner: node,
  };
  audio.windGain = parameter();
  audio.sfx = node();
  const level = { mapId, isIndoors: () => false, rainShelters: [] };
  const physics = { lineOfSight: () => true };
  const mix = new PlaceAudio({ audio, level, physics });
  return { audio, level, mix, stats: () => [starts,scheduled] };
}

for (const id of Object.keys(MAPS)) test(id + ' lazily shares one audio buffer per recording across locations and rounds', async () => {
  const { audio, mix, stats } = fixture(id);
  const paths = new Set();
  audio.load = async (key, path) => {
    assert(!paths.has(path), 'duplicate fetch');
    paths.add(path);
    const data = await readFile(new URL('../../public/' + path, import.meta.url));
    assert.equal(data.toString('ascii',0,4), 'OggS');
    audio.buffers.set(key, [{ duration: 8 }]);
  };
  const visit = () => {
    for (const s of mix.sources) {
      audio.listener.pos.copy(s.pos);
      mix.update(.12);
    }
  };
  visit();
  assert.equal(stats()[0], 0, 'missing decodes must not start a loop');
  await mix.load();
  assert.equal(paths.size, new Set(mix.sources.map(s => s.sample)).size);
  visit();
  const idle = stats();
  for (let i = 0; i < 24; i++) mix.update(.12);
  assert.deepEqual(stats(), idle, 'idle voices should not queue more parameter events');
  visit();
  assert.equal(stats()[0], mix.sources.length);
  for (const s of mix.sources) {
    assert.equal(s.voice.loop.buffer, audio.buffers.get('place_' + s.sample)[0]);
    assert.equal(s.voice.pan.output, audio.sfx, 'must respect master mute and muffle');
  }
  for (const state of ['suspended','interrupted']) {
    const before = stats();
    audio.ctx.state = state;
    visit();
    assert.deepEqual(stats(), before, 'automation scheduled on a frozen clock');
  }
  audio.ctx.state = 'running';
  audio.listener.pos.set(200,20,300);
  mix.update(.1);
  assert(mix.sources.every(s => s.voice.gain.gain.value === 0));
  assert.equal(stats()[0], mix.sources.length);
});

test('wind and rain shelter respect the rotated roof footprint and indoor volume', () => {
  const { mix, audio, level } = fixture('keel');
  const roof = new Box3(new Vector3(-4,0,-4),new Vector3(4,3,4));
  const k = Math.SQRT1_2;
  roof.footprint = new Vector4(k,k,4,1);
  level.rainShelters.push(roof);
  const p = audio.listener.pos;
  assert(!underRoof(level,p.set(2,1,-2)));
  mix.update(.1);
  const outside = audio.windGain.value;
  p.set(2,1,2);
  mix.update(.1);
  const covered = audio.windGain.value;
  assert(mix.sheltered && covered < outside);
  assert(!underRoof(level,p.set(2,4,2)));
  level.isIndoors = () => true;
  mix.update(.1);
  assert(mix.sheltered && audio.windGain.value < covered);
});
