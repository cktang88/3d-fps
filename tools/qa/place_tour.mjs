// Rebuild the stereo examples with Chromium's OfflineAudioContext and FFmpeg.
// Three four-second listening positions per map, no global wind or game effects.
// node tools/qa/place_tour.mjs [--audit] [mapId ...]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Vector3, Euler } from 'three';
import { createPlaceMix } from '../../src/world/ambience/PlaceAudio.js';
import { cameraPose } from '../../src/world/MapViews.js';
import { MOVE } from '../../src/game/Player.js';
import { listeningPositions } from './place_views.mjs';
import { loadMap } from './depot_fixture.mjs';

const tours = {
  depot: ['warehouse', 'officedesk', 'southeast'],
  caldera: ['drum', 'ravine', 'boiler'],
  tideway: ['walk', 'underpass', 'tramdoors'],
  keel: ['ice', 'westPower', 'winch'],
  orchard: ['eastloft', 'pressfront', 'arbourend'],
  saffron: ['stalls', 'westShop', 'northback'],
};

// Replay the real physics queries at each stop. The node fixture loads the
// actual colliders without asking the graphics runner to draw another map.
async function stops(mapId) {
  const { level, physics } = await loadMap(mapId);
  const sources = createPlaceMix(mapId);
  try {
    const cameras = listeningPositions(mapId);
    const tour = audit ? cameras : tours[mapId].map(name => cameras.find(c => c[0] === name));
    return tour.map(pose => {
      const { name, pos, pitch, yaw } = cameraPose(pose);
      const eye = new Vector3(...pos);
      eye.y += MOVE.eyeStand;
      return {
        name, eye: eye.toArray(),
        fwd: new Vector3(0,0,-1).applyEuler(new Euler(pitch,yaw,0,'YXZ')).toArray(),
        inside: level.isIndoors(eye),
        rooms: sources.map(s => level.isIndoors(s.pos)),
        clear: sources.map(s => physics.lineOfSight(eye,s.pos)),
      };
    });
  } finally { physics.world.free(); }
}

async function render({ mapId, stops, audit }) {
  const { Audio } = await import('/src/core/Audio.js');
  const { PlaceAudio } = await import('/src/world/ambience/PlaceAudio.js');
  const audio = new Audio();
  Object.defineProperty(audio, 'running', { value: true });
  let at;
  const level = {
    mapId, rainShelters: [], conditions: { time:'day', weather:'clear' },
    isIndoors: p => p === audio.listener.pos ? at.inside : at.rooms[indices.get(p)],
  };
  const physics = { lineOfSight: (_, p) => at.clear[indices.get(p)] };
  // Reuse decoded mono buffers but start each audition with fresh voices.
  const bank = new PlaceAudio({ level, audio, physics });
  await bank.load();
  if (bank.sources.some(s => audio.buffers.get('place_' + s.sample)?.[0]?.numberOfChannels !== 1))
    throw Error('Expected a mono recording on ' + mapId);
  let indices;
  function mixer(seconds, sampleRate) {
    const ctx = audio.ctx = new OfflineAudioContext(2, seconds * sampleRate, sampleRate);
    audio.sfx = ctx.createGain();
    audio.sfx.connect(ctx.destination);
    const places = new PlaceAudio({ level, audio, physics });
    indices = new Map(places.sources.map((s,i) => [s.pos,i]));
    return { ctx, places };
  }
  if (audit) {
    const db = power => power ? 10 * Math.log10(power) : -180;
    const rate = 44100;
    async function measure(reverse) {
      const { ctx, places } = mixer(8.5, rate);
      audio.listener.pos.fromArray(at.eye);
      const fwd = audio.listener.fwd.fromArray(at.fwd);
      if (reverse) fwd.set(-fwd.x, fwd.y, -fwd.z);
      places.update(.1);
      const out = await ctx.startRendering();
      const a = out.getChannelData(0), b = out.getChannelData(1);
      let left = 0, right = 0, peak = 0;
      for (let i = rate / 2; i < a.length; i++) {
        left += a[i]**2;
        right += b[i]**2;
        peak = Math.max(peak, Math.abs(a[i]), Math.abs(b[i]));
      }
      if (!(peak < 1) || (!peak && places.sources.some(s => s.gain > 0)))
        throw Error('Invalid audio peak at ' + at.name);
      return { left: db(left/(8*rate)), right: db(right/(8*rate)),
        level: db((left+right)/(16*rate)), peak: db(peak**2) };
    }
    const results = [];
    for (at of stops) {
      const a = await measure(false), b = await measure(true);
      const swap = Math.max(Math.abs(a.left - b.right), Math.abs(a.right - b.left));
      if (swap > .001) throw Error('Incorrect stereo reversal at ' + at.name);
      results.push({ name: at.name, ...a, swap });
    }
    return results;
  }
  const sampleRate = 32000;
  const { ctx, places } = mixer(12, sampleRate);
  function install(i) {
    at = stops[i];
    audio.listener.pos.fromArray(at.eye);
    audio.listener.fwd.fromArray(at.fwd);
    places.update(.1);
    if (!places.sources.some(s => s.gain > .01)) throw Error('Quiet stop ' + at.name);
  }
  install(0);
  const changes = [1,2].map(i => ctx.suspend(4*i).then(() => { install(i); return ctx.resume(); }));
  const output = await ctx.startRendering();
  await Promise.all(changes);
  const pcm = new Int16Array(output.length*2);
  const levels = [];
  for (let channel = 0; channel < 2; channel++) {
    const data = output.getChannelData(channel);
    for (let i = 0; i < data.length; i++) {
      const value = data[i] * 6; // constant audition gain across all examples
      if (!Number.isFinite(value) || Math.abs(value) >= 1) throw Error('Invalid PCM on ' + mapId);
      pcm[2*i+channel] = Math.round(value * 32767);
      const k = 2 * Math.floor(i/(4*sampleRate)) + channel;
      levels[k] = (levels[k] || 0) + value * value;
    }
  }
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i,i+16384));
  return { data: btoa(binary), rms: levels.map(x => 10 * Math.log10(x / (4*sampleRate))) };
}

const audit = process.argv.includes('--audit');
const ids = process.argv.slice(2).filter(arg => arg !== '--audit');
const executablePath = process.env.QA_CHROMIUM || ['/opt/pw-browsers/chromium','/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage();
  // Only serve this test page, local modules and place recordings.
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType:'text/html',
      body:'<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>' });
    if (/^\/(src|node_modules\/three\/build)\/[\w/]+(?:\.\w+)*\.js$/.test(path))
      return route.fulfill({ path:'.' + path, contentType:'text/javascript' });
    if (/^\/assets\/audio\/places\/\w+\.ogg$/.test(path))
      return route.fulfill({ path:'public' + path, contentType:'audio/ogg' });
    return route.abort();
  });
  await page.goto('http://ironline.test/');
  await mkdir('docs/maps/life', { recursive:true });
  for (const mapId of ids.length ? ids : Object.keys(tours)) {
    assert(Object.hasOwn(tours,mapId));
    const poses = await stops(mapId);
    const result = await page.evaluate(render, { mapId, stops: poses, audit });
    if (audit) {
      assert.equal(result.length, poses.length);
      for (const r of result) console.log(mapId, r.name, 'level', r.level.toFixed(1), 'peak', r.peak.toFixed(1), 'swap', r.swap);
      continue;
    }
    const { data, rms } = result;
    assert(rms.length === 6 && rms.every(x => Number.isFinite(x) && x > -60));
    execFileSync('ffmpeg',['-loglevel','error','-y','-f','s16le','-ar','32000','-ac','2','-i','pipe:0',
      '-af','afade=t=out:st=11.75:d=0.25','-c:a','libmp3lame','-b:a','96k','docs/maps/life/'+mapId+'.mp3'],
    { input: Buffer.from(data,'base64') });
    console.log(mapId, poses.map(p=>p.name), rms.map(x=>x.toFixed(1)));
  }
} finally { await browser.close(); }
