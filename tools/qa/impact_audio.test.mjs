import assert from 'node:assert/strict';
import test from 'node:test';
import { Vector3 } from 'three';
import { Audio, IMPACT_LIMITS, metalWeight, ricochetChance } from '../../src/core/Audio.js';

// Records the graph each bullet impact builds: its output gain, panner and
// the buffer sources that feed it. Browser renders check the actual sound.
class Node extends EventTarget {
  outputs = [];
  constructor(...names) {
    super();
    for (const name of names) this[name] = {
      ramps: [],
      setValueAtTime(value) { this.value = value; },
      setTargetAtTime(value) { this.value = value; },
      linearRampToValueAtTime(value, t) { this.ramps.push([value, t]); },
      exponentialRampToValueAtTime() {},
    };
  }
  connect(output) { this.outputs.push(output); return output; }
  start() {}
  stop() {}
}

// Seeded, so the chance-driven layers (pings, ricochets) give the same run every time.
let seed = 99;
Math.random = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;

const take = (name, duration = .3) => ({ name, duration });

function fixture({ banks = true } = {}) {
  const audio = new Audio();
  const panners = [], sources = [], urls = [];
  const position = ['positionX', 'positionY', 'positionZ'];
  const ctx = audio.ctx = {
    state: 'running', currentTime: 5, sampleRate: 8000,
    listener: new Node(...position, 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ'),
    createGain: () => new Node('gain'),
    createDelay: () => new Node('delayTime'),
    createBiquadFilter: () => new Node('Q', 'frequency'),
    createPanner() { const pan = new Node(...position); panners.push(pan); return pan; },
    createStereoPanner: () => new Node('pan'),
    createBufferSource() {
      const src = new Node('playbackRate');
      src.start = t => { src.at = t; };
      sources.push(src);
      return src;
    },
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { synth: true, length, duration: length / sampleRate, getChannelData: () => data };
    },
  };
  audio.sfx = new Node();
  audio.reverb = new Node();
  audio.lineOfSight = () => true;
  // Loads only record their URL; the banks below stand in for the samples.
  audio.load = (name, url) => { urls.push(url); return Promise.resolve(); };
  if (banks) {
    for (const bank of ['concrete', 'metal_light', 'metal', 'metal_heavy', 'ping', 'wood', 'splinter', 'dirt', 'flesh', 'glass']) {
      audio.buffers.set('imp_' + bank, [take(bank + '0'), take(bank + '1'), take(bank + '2')]);
    }
  }
  const played = () => sources.map(s => s.buffer);
  return { audio, ctx, panners, sources, urls, played };
}

const at = (x, z, y = 1.6) => new Vector3(x, y, z);
const wall = new Vector3(0, 0, 1), head = new Vector3(0, 0, -1);
const bank = buffers => buffers.filter(b => !b.synth).map(b => b.name.replace(/\d$/, ''));
const synths = (audio, buffers) => buffers.filter(b => b.synth).map(b => [...audio._impactSynths].find(([, list]) => list.includes(b))[0]);

test('each surface plays its bank and layers; close detail fades out with distance', () => {
  const cases = [
    ['concrete', {}, ['concrete'], ['crack', 'grit']],
    ['brick', {}, ['concrete'], ['crack', 'grit']],
    ['ice', {}, ['concrete'], ['crack', 'grit']],
    ['snow', {}, ['dirt'], ['puff']],
    ['dirt', {}, ['dirt'], ['crack', 'puff']],
    ['gravel', {}, ['dirt'], ['crack', 'puff']],
    ['wood', {}, ['wood', 'splinter'], ['crack']],
    ['glass', {}, ['glass'], ['crack']],
    ['water', {}, [], ['puff', 'plop']],
    ['fabric', {}, ['dirt'], ['puff']],
    ['metal', { weight: 'heavy' }, ['metal_heavy'], ['crack']],
    ['nonsense', {}, ['concrete'], ['crack', 'grit']],
  ];
  for (const [surface, opts, banks, layers] of cases) {
    const { audio, played } = fixture();
    audio.bulletImpact(at(0, -2), surface, { normal: wall, dir: head, ricochet: false, ...opts });
    assert.deepEqual(bank(played()), banks, surface);
    assert.deepEqual(synths(audio, played()).sort(), layers.sort(), surface);
  }
  const { audio, played } = fixture();
  audio.bulletImpact(at(0, -20), 'concrete', { normal: wall, dir: head, ricochet: false });
  assert.deepEqual(synths(audio, played()), ['crack'], 'no grit at 20 m');
});

test('metal picks light, medium or heavy takes, and thin metal may ring on', () => {
  for (const [weight, expected] of [['light', 'metal_light'], ['medium', 'metal'], ['heavy', 'metal_heavy']]) {
    const { audio, played } = fixture();
    audio.bulletImpact(at(0, -2), 'metal', { normal: wall, dir: head, weight, ricochet: false });
    assert.equal(bank(played())[0], expected);
  }
  let pings = 0;
  for (let i = 0; i < 60; i++) {
    const { audio, played } = fixture();
    audio.bulletImpact(at(0, -2), 'metal', { normal: wall, dir: head, weight: 'light', ricochet: false });
    pings += bank(played()).includes('ping');
  }
  assert(pings > 15 && pings < 50, `light metal pinged ${pings} of 60`);
  // Until the heavy bank arrives, the medium bank stands in, lower.
  const { audio, played, sources } = fixture();
  audio.buffers.delete('imp_metal_heavy');
  audio.bulletImpact(at(0, -2), 'metal', { normal: wall, dir: head, weight: 'heavy', ricochet: false });
  assert.equal(bank(played())[0], 'metal');
  assert(sources[0].playbackRate.value < 1);
});

test('collider shape sets the weight of metal', () => {
  const box = (x, y, z) => ({ x, y, z });
  assert.equal(metalWeight(null), 'medium');                    // trimesh
  assert.equal(metalWeight(box(2.93, 1.195, .03)), 'heavy');     // container side
  assert.equal(metalWeight(box(16.45, .55, .03)), 'light');      // railing
  assert.equal(metalWeight(box(1.9, .0375, .0375)), 'light');    // pipe
  assert.equal(metalWeight(box(.25, 3, .25)), 'medium');         // lamp post
  assert.equal(metalWeight(box(2.19, .7, .89)), 'heavy');        // parked car
});

test('impacts are loud close by, fall away fast, and the player\'s own stay subtle at range', () => {
  const gainAt = (d, own) => {
    const { audio, panners, sources } = fixture();
    if (!audio.bulletImpact(at(0, -d), 'concrete', { normal: wall, dir: head, own, ricochet: false })) return 0;
    // The voice gain times the panner's inverse distance law.
    const [pan] = panners, input = sources[0].outputs[0].outputs[0];
    const law = pan.refDistance / (pan.refDistance + pan.rolloffFactor * (Math.max(d, pan.refDistance) - pan.refDistance));
    return law * input.gain.value;
  };
  const db = g => 20 * Math.log10(g);
  const incoming = [2, 6, 20].map(d => db(gainAt(d, false)));
  assert(incoming[0] > -4 && incoming[0] < -2, `2 m: ${incoming[0]}`);
  assert(incoming[1] > -15 && incoming[1] < -11, `6 m: ${incoming[1]}`);
  assert(incoming[2] > -27 && incoming[2] < -22, `20 m: ${incoming[2]}`);
  assert(Math.abs(db(gainAt(2, true)) - (incoming[0] + db(.8))) < 1e-9, 'own close hits nearly full');
  const own20 = db(gainAt(20, true));
  assert(own20 < incoming[2] - 9, `own 20 m: ${own20}`);
  assert.equal(gainAt(35, true), 0, 'own impacts beyond 30 m are silent');
  assert.equal(gainAt(50, false), 0, 'nothing beyond 45 m');
  assert(gainAt(40, false) > 0, 'incoming at 40 m still heard');
});

test('close impacts get binaural panning, far ones a cheap panner', () => {
  const { audio, panners } = fixture();
  audio.bulletImpact(at(-2, -1), 'concrete', { ricochet: false });
  audio.ctx.currentTime += 1;
  audio.bulletImpact(at(-20, -1), 'concrete', { ricochet: false });
  assert.deepEqual(panners.map(p => p.panningModel), ['HRTF', 'equalpower']);
});

test('voice limits: per spot, per frame and in all, with own fire giving way first', () => {
  const L = IMPACT_LIMITS;
  // Nine shotgun pellets into one spot in one frame.
  let f = fixture();
  let played = 0;
  for (let i = 0; i < 9; i++) played += f.audio.bulletImpact(at(.1 * i, -3), 'concrete', { ricochet: false }) > 0;
  assert.equal(played, L.perArea);
  // Spread hits in one frame.
  f = fixture();
  played = 0;
  for (let i = 0; i < 9; i++) played += f.audio.bulletImpact(at(3 * i - 12, -3), 'concrete', { ricochet: false }) > 0;
  assert.equal(played, L.perFrame);
  // A sustained stream across frames reaches the overall cap.
  f = fixture();
  played = 0;
  for (let i = 0; i < 30; i++) {
    f.ctx.currentTime += .016;
    played += f.audio.bulletImpact(at(3 * (i % 10) - 12, -3 - (i % 3)), 'concrete', { ricochet: false }) > 0;
  }
  const sounding = f.audio._impacts.filter(v => v.end > f.ctx.currentTime).length;
  assert(sounding <= L.voices, `${sounding} voices`);
  assert(played <= L.voices + 3);
  // With the scene busy, the player's own hit is dropped but an incoming one plays.
  f = fixture();
  for (let i = 0; i < L.voices - 2; i++) { f.ctx.currentTime += .02; f.audio.bulletImpact(at(3 * i - 12, -3), 'concrete', { ricochet: false }); }
  f.ctx.currentTime += .02;
  assert.equal(f.audio.bulletImpact(at(20, -3), 'concrete', { own: true, ricochet: false }), 0);
  assert(f.audio.bulletImpact(at(20, -3), 'concrete', { ricochet: false }) > 0);
});

test('takes vary in sample and pitch and never repeat back to back', () => {
  const { audio, ctx, played, sources } = fixture();
  for (let i = 0; i < 12; i++) { ctx.currentTime += .1; audio.bulletImpact(at(0, -2), 'wood', { ricochet: false }); }
  const bodies = played().filter(b => !b.synth && b.name.startsWith('wood'));
  for (let i = 1; i < bodies.length; i++) assert.notEqual(bodies[i], bodies[i - 1]);
  const rates = new Set(sources.map(s => s.playbackRate.value.toFixed(3)));
  assert(rates.size > 10);
});

test('ricochets favour grazing hits on hard surfaces, travel away and are rationed', () => {
  assert(ricochetChance(1, -.05) > .45, 'grazing off metal');
  assert(ricochetChance(1, -1) < .05, 'square on');
  assert(ricochetChance(.45, -.05) < ricochetChance(1, -.05));
  assert.equal(ricochetChance(1, -.05, true), ricochetChance(1, -.05) / 2);
  const { audio, ctx, panners } = fixture();
  const graze = new Vector3(1, 0, -.1).normalize();
  assert(audio.bulletImpact(at(0, -4), 'metal', { normal: wall, dir: graze, ricochet: true }));
  assert.equal(audio._ricochets.length, 1);
  const pan = panners.at(-1);
  const [[toX]] = pan.positionX.ramps;
  assert(toX > 3, `glides away along the reflection (x ${toX})`);
  // A second inside the gap is refused; two at most at once.
  assert(audio.bulletImpact(at(3, -4), 'metal', { normal: wall, dir: graze, ricochet: true }));
  assert.equal(audio._ricochets.length, 1);
  ctx.currentTime += .25;
  audio.bulletImpact(at(-3, -4), 'metal', { normal: wall, dir: graze, ricochet: true });
  ctx.currentTime += .25;
  audio.bulletImpact(at(6, -4), 'metal', { normal: wall, dir: graze, ricochet: true });
  assert.equal(audio._ricochets.length, IMPACT_LIMITS.ricochets);
  // Soft surfaces and forbidden ricochets never whine.
  const f = fixture();
  for (let i = 0; i < 40; i++) { f.ctx.currentTime += 1; f.audio.bulletImpact(at(0, -4), 'dirt', { normal: wall, dir: graze }); }
  f.audio.bulletImpact(at(0, -4), 'metal', { normal: wall, dir: graze, ricochet: false });
  assert.equal(f.audio._ricochets.length + (f.audio._impactSynths.get('ricochet')?.length ?? 0), 0);
});

test('common banks load first, the rest on first use, each once', () => {
  const { audio, urls } = fixture({ banks: false });
  audio.loadImpacts('/a/');
  assert.equal(urls.length, 5 * 7);
  assert(urls.every(u => /^\/a\/impact_(generic_light|metal_light|metal_medium|wood_light|soft_medium|punch_medium|glass_light)_00\d\.ogg$/.test(u)));
  urls.length = 0;
  audio.bulletImpact(at(0, -2), 'metal', { weight: 'heavy', ricochet: false });
  assert(urls.some(u => u.includes('impact_metal_heavy_')));
  assert(urls.some(u => u.includes('impact_metal_bong_')));
  assert(urls.some(u => u.includes('impact_metal_hit_')), 'medium extras for the stand-in');
  const n = urls.length;
  audio.ctx.currentTime += 1;
  audio.bulletImpact(at(0, -2), 'metal', { weight: 'heavy', ricochet: false });
  assert.equal(urls.length, n);
  // Nothing loaded yet: the synthesised layers still sound.
  assert(audio._impacts.length > 0);
});

test('baked layers are deterministic, finite and trimmed', () => {
  const a = fixture().audio, b = fixture().audio;
  for (const kind of ['crack', 'grit', 'puff', 'plop', 'ricochet']) {
    a._impactSynth(kind); b._impactSynth(kind);
    const [x, y] = [a._impactSynths.get(kind), b._impactSynths.get(kind)];
    assert(x.length >= 3, kind);
    for (let i = 0; i < x.length; i++) {
      const d = x[i].getChannelData(0);
      assert.deepEqual(d, y[i].getChannelData(0));
      let peak = 0;
      for (const v of d) { assert(Number.isFinite(v)); peak = Math.max(peak, Math.abs(v)); }
      assert(Math.abs(peak - .9) < 1e-3, `${kind} peak ${peak}`);
      assert(Math.abs(d[d.length - 1]) >= 1e-4, `${kind} trimmed`);
    }
  }
});

test('a stopped context builds nothing', () => {
  const { audio, ctx, sources } = fixture();
  ctx.state = 'suspended';
  assert.equal(audio.bulletImpact(at(0, -2), 'concrete'), 0);
  assert.equal(sources.length, 0);
});
