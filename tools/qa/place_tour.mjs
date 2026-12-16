// Rebuild the stereo examples with Chromium's OfflineAudioContext and FFmpeg.
// Three four-second listening positions per map, no global wind or game effects.
// node tools/qa/place_tour.mjs [mapId ...]
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Vector3, Euler } from 'three';
import { createPlaceMix } from '../../src/world/ambience/PlaceAudio.js';
import { views, cameraPose } from '../../src/world/MapViews.js';
import { MOVE } from '../../src/game/Player.js';
import { inspection } from './map_inspection.mjs';
import { loadMap } from './depot_fixture.mjs';

const tours = {
  depot: ['warehouse', 'officedesk', 'southeast'],
  caldera: ['drum', 'ravine', 'boiler'],
  tideway: ['walk', 'underpass', 'tramdoors'],
  keel: ['ice', ['westPower',-14,0,4,-13,2,7], 'winch'],
  orchard: ['eastloft', 'pressfront', 'arbourend'],
  saffron: ['stalls', ['westShop',-19,0,12,-16,2,11], 'northback'],
};

// Replay the real physics queries at each stop. The node fixture loads the
// actual colliders without asking the graphics runner to draw another map.
async function stops(mapId) {
  const { level, physics } = await loadMap(mapId);
  const sources = createPlaceMix(mapId);
  try {
    const cameras = [...(views[mapId] ?? []), ...inspection[mapId]];
    return tours[mapId].map(view => {
      const pose = Array.isArray(view) ? view : cameras.find(c => c[0] === view);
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

async function render({ mapId, stops }) {
  const { Audio } = await import('/src/core/Audio.js');
  const { PlaceAudio } = await import('/src/world/ambience/PlaceAudio.js');
  const sampleRate = 32000;
  const audio = new Audio();
  const ctx = audio.ctx = new OfflineAudioContext(2, 12 * sampleRate, sampleRate);
  // Offline rendering pauses its clock while the next listener is installed.
  Object.defineProperty(audio, 'running', { value: true });
  audio.sfx = ctx.createGain();
  audio.sfx.connect(ctx.destination);
  let at;
  const level = {
    mapId, rainShelters: [], conditions: { time:'day', weather:'clear' },
    isIndoors: p => p === audio.listener.pos ? at.inside : at.rooms[indices.get(p)],
  };
  const physics = { lineOfSight: (_, p) => at.clear[indices.get(p)] };
  const places = new PlaceAudio({ level, audio, physics });
  const indices = new Map(places.sources.map((s,i) => [s.pos,i]));
  await places.load();
  if (places.sources.some(s => !audio.has('place_' + s.sample))) throw Error('Missing recording on ' + mapId);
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

const ids = process.argv.slice(2);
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
    const { data, rms } = await page.evaluate(render, { mapId, stops: poses });
    assert(rms.length === 6 && rms.every(x => Number.isFinite(x) && x > -60));
    execFileSync('ffmpeg',['-loglevel','error','-y','-f','s16le','-ar','32000','-ac','2','-i','pipe:0',
      '-af','afade=t=out:st=11.75:d=0.25','-c:a','libmp3lame','-b:a','96k','docs/maps/life/'+mapId+'.mp3'],
    { input: Buffer.from(data,'base64') });
    console.log(mapId, poses.map(p=>p.name), rms.map(x=>x.toFixed(1)));
  }
} finally { await browser.close(); }
