// node tools/qa/spatial_audit.mjs [--listen]
// Real Web Audio at the final stereo destination. No server or graphics runner.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { chromium } from 'playwright';
import { SquadCalls } from '../../src/game/SquadCalls.js';

// Use the game's actual sample names and files. Preserve load order
// across asynchronous decodes so each comparison uses the same step.
globalThis.window = {};
const hooks = registerHooks({ load: (url, ctx, next) => url.endsWith('.css')
  ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx) });
const { Game } = await import('../../src/game/Game.js');
hooks.deregister();
const bank = [];
const audio = { load: (name, url) => bank.push({ name, url }), has: () => false };
await Game.prototype.loadSounds.call({ audio });
await new SquadCalls({ audio }).load();
const calls = bank.filter(s => s.name.startsWith('call_')).map(s => s.name);
assert(new Set(calls).size >= 20);

async function audit({ samples, calls, listen }) {
  const { PerspectiveCamera, Vector3 } = await import('three');
  const { Audio } = await import('/src/core/Audio.js');
  const { Physics } = await import('/src/core/Physics.js');
  const { WEAPONS, computeStats } = await import('/src/game/weapons/WeaponDefs.js');
  const decoded = new Audio();
  await Promise.all(samples.map(({ url }) => decoded.load(url, url)));
  const buffers = new Map();
  for (const { name, url } of samples) {
    if (!decoded.has(url)) throw Error('Did not decode ' + url);
    if (!buffers.has(name)) buffers.set(name, []);
    buffers.get(name).push(decoded.buffers.get(url)[0]);
  }
  const open = await Physics.create(), wall = await Physics.create();
  wall.addStaticBox(new Vector3(18, 1.5, -18), new Vector3(.1, 1.5, 3));
  wall.step(1/60);
  const rate = 48000, lead = .5;
  const results = [], clips = [];
  function excerpt(buffer, seconds) {
    const pcm = new Int16Array(2 * rate * seconds);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < pcm.length / 2; i++) {
        const fade = Math.min(1, (pcm.length / 2 - i) / (.04 * rate));
        pcm[2*i + c] = Math.round(data[lead * rate + i] * fade * 32767);
      }
    }
    const bytes = new Uint8Array(pcm.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    clips.push(btoa(binary));
  }

  function measure(buffer, from, seconds) {
    const begin = Math.round(from * rate), n = Math.round(seconds * rate);
    let power = 0, delta = 0, peak = 0;
    const db = value => 10 * Math.log10(value);
    const [left, right] = [0, 1].map(c => {
      const data = buffer.getChannelData(c);
      let sum = 0;
      for (let i = begin; i < begin + n; i++) {
        const value = data[i];
        peak = Math.max(peak, Math.abs(value));
        delta += (value - data[i-1]) ** 2;
        sum += value * value;
      }
      power += sum;
      return db(sum / n);
    });
    return { left, right, rms: db(power / (2 * n)), peak: db(peak * peak), brightness: db(delta / power) };
  }

  // Schedule before rendering so there is no race between graph construction
  // and the offline render thread. Only the game sees this scheduling clock.
  // The actual compressor processes half a second of silence before each cue.
  async function render({ kind, angle = 90, metres = 4, blocked = false, id, motion, clip }) {
    let seed = 9546;
    Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
    const seconds = kind === 'voice' ? 2 : 1;
    const ctx = new OfflineAudioContext(2, (lead + seconds) * rate, rate);
    window.AudioContext = function() { return ctx; };
    const audio = new Audio(.8);
    Object.defineProperty(audio, 'running', { value: true });
    audio.ambient = () => {}; // isolate this event from wind
    audio.init();
    audio.buffers = new Map(buffers);
    const physics = blocked ? wall : open;
    audio.lineOfSight = (a, b) => physics.lineOfSight(a, b);
    const camera = new PerspectiveCamera();
    camera.position.set(12, 1.6, -18);
    const theta = angle * Math.PI / 180;
    const pos = new Vector3(metres * Math.sin(theta), kind === 'step' ? -1.5 : 0, -metres * Math.cos(theta)).add(camera.position);
    audio.updateListener(camera);
    Object.defineProperty(ctx, 'currentTime', { value: lead, configurable: true });
    if (kind === 'step') {
      audio.buffers.set('step_concrete', [buffers.get('step_concrete')[0]]);
      audio.footstep(pos, id ?? 'concrete', .9);
    } else if (kind === 'shot') {
      audio.gunshot(computeStats(id ?? 'm4').sound, pos);
    } else {
      audio.play(id ?? 'call_good-work', { pos, kind: 'voice', volume: .78, pitchVar: 0, follow: () => pos });
    }
    delete ctx.currentTime;
    const changes = [];
    if (motion) {
      for (let i = 1; i <= 12; i++) {
        changes.push(ctx.suspend(lead + .27 + i * .025).then(() => {
          const yaw = Math.PI * i / 12;
          if (motion === 'turn') camera.rotation.y = yaw;
          else pos.set(4 * Math.cos(yaw), 0, -4 * Math.sin(yaw)).add(camera.position);
          audio.updateListener(camera);
          return ctx.resume();
        }));
      }
    }
    const buffer = await ctx.startRendering();
    await Promise.all(changes);
    if (listen && clip) excerpt(buffer, clip);
    const key = { kind, angle, metres, test: id ? id + (blocked ? ' wall' : '') : blocked ? 'wall' : 'open' };
    if (motion) {
      results.push({ ...key, test: motion + ' start', ...measure(buffer, lead + .04, .22) });
      results.push({ ...key, test: motion + ' end', ...measure(buffer, lead + .72, .3) });
    } else results.push({ ...key, ...measure(buffer, lead, seconds) });
  }
  for (const kind of ['step', 'shot', 'voice']) {
    const clip = kind === 'step' ? .5 : kind === 'shot' ? 1 : 0;
    for (const angle of [-135, -90, 0, 180, 135, 90]) await render({ kind, angle, clip });
    await render({ kind, metres: 12, clip });
    await render({ kind, metres: 12, blocked: true, clip });
    await render({ kind, metres: kind === 'voice' ? 18 : 24 });
  }
  await render({ kind: 'voice', motion: 'turn', clip: 2 });
  await render({ kind: 'voice', motion: 'cross' });
  for (const blocked of [false, true]) await render({ kind: 'voice', id: 'call_attack', metres: 12, blocked, clip: 2 });
  for (const id of Object.keys(WEAPONS)) {
    for (const angle of [45, 90]) await render({ kind: 'shot', id, metres: 2, angle });
  }
  for (const id of ['metal', 'wood', 'dirt']) await render({ kind: 'step', id });
  for (const id of calls) await render({ kind: 'voice', id, metres: 2 });
  open.world.free();
  wall.world.free();
  return { results, clips };
}

function verify(results) {
  const side = r => r.right - r.left;
  for (const r of results) {
    const tag = JSON.stringify(r);
    assert(Number.isFinite(r.left) && Number.isFinite(r.right) && r.rms > -75, 'Silent ' + tag);
    assert(r.peak < 0, 'Clipped ' + tag);
    if (r.angle > 0 && r.angle < 180) {
      assert(side(r) * (r.test.endsWith(' end') ? -1 : 1) > 2, 'Incorrect side ' + tag);
    }
  }
  for (const kind of ['step', 'shot', 'voice']) {
    const sample = (angle, metres = 4, test = 'open') =>
      results.find(r => r.kind === kind && r.angle === angle && r.metres === metres && r.test === test);
    for (const angle of [90, 135]) {
      const left = sample(-angle), right = sample(angle);
      assert(side(left) < -2 && side(right) > 2, kind + ' ear contrast');
      assert(Math.abs(left.right - right.left) < 1 && Math.abs(left.left - right.right) < 1, kind + ' mirror');
    }
    const front = sample(0), behind = sample(180);
    assert(Math.abs(side(front)) < .5 && Math.abs(side(behind)) < .5, kind + ' centre balance');
    // First-difference energy relative to total energy gives a level-independent
    // check for a change in colour even when both ears hear a centred source.
    assert(front.brightness - behind.brightness > .1, kind + ' rear colour');
    const near = sample(90), mid = sample(90, 12), far = sample(90, kind === 'voice' ? 18 : 24);
    assert(near.rms > mid.rms + 2 && mid.rms > far.rms + 1, kind + ' distance');
    assert(mid.rms > sample(90, 12, 'wall').rms + 3, kind + ' wall attenuation');
  }
}

const executablePath = process.env.QA_CHROMIUM || ['/opt/pw-browsers/chromium', '/usr/bin/chromium'].find(existsSync);
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage();
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') {
      const imports = { three: '/node_modules/three/build/three.module.js', '@dimforge/rapier3d-compat': '/rapier.mjs' };
      return route.fulfill({ contentType: 'text/html', body: '<script type="importmap">' + JSON.stringify({ imports }) + '</script>' });
    }
    if (path === '/rapier.mjs') return route.fulfill({ path: 'node_modules/@dimforge/rapier3d-compat/dist/rapier.mjs', contentType: 'text/javascript' });
    if (/^\/(src|node_modules\/three\/build)\/[\w/]+(?:\.\w+)*\.js$/.test(path))
      return route.fulfill({ path: '.' + path, contentType: 'text/javascript' });
    if (/^\/assets\/audio\/[\w/-]+\.ogg$/.test(path)) return route.fulfill({ path: 'public' + path, contentType: 'audio/ogg' });
    return route.abort();
  });
  await page.goto('http://ironline.test/');
  const samples = bank.filter(s => /\/(steps|calls)\//.test(s.url));
  const { results, clips } = await page.evaluate(audit, { samples, calls, listen: process.argv.includes('--listen') });
  console.log('Chromium', browser.version(), results.length, 'windows');
  console.table(JSON.parse(JSON.stringify(results, (_, v) => typeof v === 'number' ? +v.toFixed(2) : v)));
  verify(results);
  if (clips.length) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', 'pipe:0',
      '-c:a', 'libmp3lame', '-b:a', '128k', '-metadata', 'title=Ironline spatial audio comparison',
      '-metadata', 'artist=Ironline with voice by VoiceBosch (SoundBiter)',
      '-metadata', 'comment=Edited stereo excerpts from Announcer Pack – Radio Soldier, https://freesound.org/people/SoundBiterSFX/sounds/730464/ under https://creativecommons.org/licenses/by/4.0/',
      'docs/spatial.mp3'], { input: Buffer.concat(clips.map(c => Buffer.from(c, 'base64'))) });
  }
} finally { await browser.close(); }
