import * as THREE from 'three';
import { IMPACT_SYNTH, impactVariants, brownNoise, bake, THUMP_BANK } from './AudioBake.js';

// Inverse distance reference and rolloff, distance where the air filter
// reaches half its top cutoff, cutoff through geometry (Hz), maximum reverb
// send and the distance at which the send reaches it (defaults to air).
// Gunfire keeps its highs much further than footfalls or voices: real air
// absorption takes only a few dB off 8 kHz over 100 m. The far recordings
// already carry the dull, rolling character of distant shots.
const spatial = {
  shot: { ref: 3, rolloff: .5, air: 70, wall: 2000, reverb: .5, wetAt: 60, localReverb: .5 },
  step: { ref: 1.6, rolloff: .65, air: 13, wall: 1300, reverb: .12, localReverb: .1 },
  voice: { ref: 2.5, rolloff: .7, air: 18, wall: 2300, reverb: .16 },
  // Bullet impacts are loud within a few metres and fall away fast: about
  // -3 dB at 2 m, -13 dB at 6 m and -24 dB at 20 m against 1.5 m.
  impact: { ref: 1.5, rolloff: 1.25, air: 24, wall: 1600, reverb: .22, wetAt: 25 },
};

function place(pan, p, time) {
  if (!finite3(p)) return;
  if (!pan.positionX) return pan.setPosition(p.x, p.y, p.z);
  if (time === undefined) {
    pan.positionX.value = p.x; pan.positionY.value = p.y; pan.positionZ.value = p.z;
  } else {
    pan.positionX.setTargetAtTime(p.x, time, .012);
    pan.positionY.setTargetAtTime(p.y, time, .012);
    pan.positionZ.setTargetAtTime(p.z, time, .012);
  }
}

// Linear up to 0.7, then a tanh knee that reaches 0.98 at full scale.
function softClipCurve(n = 2048) {
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1, a = Math.abs(x);
    curve[i] = Math.sign(x) * (a < .7 ? a : .7 + .28 * Math.tanh((a - .7) / .28));
  }
  return curve;
}

// Eight compass directions and straight up. Each is probed at these ranges
// until the first blocked one, which gives a rough distance to the nearest
// surface. A full sweep takes about a second of listener updates.
const SPACE_DIRS = [...Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.cos(i * Math.PI / 4), 0, Math.sin(i * Math.PI / 4))), new THREE.Vector3(0, 1, 0)];
const SPACE_RANGES = [2.5, 6, 14, 30];
// Space levels: the room at full enclosure, the outdoor roll on open ground
// and its rise between walls, and the nearest slap at 6 m.
export const SPACE_MIX = { room: .55, field: .12, street: .28, slap: .32 };
const _probe = new THREE.Vector3();
const _impactAt = new THREE.Vector3(), _ricoDir = new THREE.Vector3();
const _lp = new THREE.Vector3(), _lf = new THREE.Vector3(), _lu = new THREE.Vector3();

// Gun sample layers: key suffix and file name.
const GUN_LAYERS = { near: 'player_near', world: 'world', far: 'enemy_distant', sup: 'suppressed' };

// Bullet impact sample banks, played as `imp_<bank>`: [file stem, count].
// The first set of each bank loads with the game (loadImpacts). The rest,
// and the rarer banks, load on the first impact that asks for them.
const IMPACT_BANKS = {
  concrete: [['impact_generic_light', 5]],
  metal_light: [['impact_metal_light', 5], ['impact_metal_sheet', 4]],
  metal: [['impact_metal_medium', 5], ['impact_metal_hit', 4]],
  metal_heavy: [['impact_metal_heavy', 3], ['impact_metal_bong', 2]],
  ping: [['impact_metal_ping', 4]],
  wood: [['impact_wood_light', 5], ['impact_wood_hit', 3]],
  splinter: [['impact_wood_crack', 4]],
  dirt: [['impact_soft_medium', 5]],
  flesh: [['impact_punch_medium', 5]],
  glass: [['impact_glass_light', 5]],
};
const CORE_IMPACTS = ['concrete', 'metal_light', 'metal', 'wood', 'dirt', 'flesh', 'glass'];

// How each collider surface sounds when a round lands on it. bank: the
// sample body (metal picks light, medium or heavy by collider size);
// pitch: its playback-rate range; then the procedural layers baked at
// first use (crack: the snap of the strike, grit: chips and dust pattering
// down, puff: a soft thud and spray of soil, plop: water) and the sampled
// sweeteners (splinter, ping), each a gain. rico: ricochet propensity.
const IMPACT_SURFACES = {
  concrete: { bank: 'concrete', gain: .55, pitch: [.95, 1.25], crack: 1, grit: .8, rico: .45 },
  metal: { bank: 'metal', gain: .65, pitch: [.9, 1.12], crack: .55, ping: .45, rico: 1 },
  wood: { bank: 'wood', gain: .8, pitch: [.88, 1.15], crack: .4, splinter: .55, rico: .06 },
  dirt: { bank: 'dirt', gain: .55, pitch: [.85, 1.15], crack: .12, puff: 1 },
  ice: { bank: 'concrete', gain: .38, pitch: [1.2, 1.45], crack: 1, grit: .48 },
  glass: { bank: 'glass', gain: .6, pitch: [.95, 1.15], crack: .3 },
  water: { plop: 1, puff: .25 },
  flesh: { bank: 'flesh', gain: .55, pitch: [.9, 1.1] },
  soft: { bank: 'dirt', gain: .45, pitch: [1.05, 1.3], puff: .45 },
};
// Other tags, from materials or older maps, onto the profiles above.
const SURFACE_ALIAS = {
  brick: 'concrete', plaster: 'concrete', stone: 'concrete', tile: 'concrete', tiles: 'concrete', asphalt: 'concrete',
  gravel: 'dirt', sand: 'dirt', mud: 'dirt', ground: 'dirt', grass: 'dirt', sandbag: 'dirt',
  fabric: 'soft', foliage: 'soft', snow: 'soft', rubber: 'soft', plastic: 'soft',
};
const METAL_BANKS = { light: 'metal_light', medium: 'metal', heavy: 'metal_heavy' };

// Voice limits for impacts: per frame (one audio quantum or so), per spot,
// and in all. Ricochets have their own allowance.
export const IMPACT_LIMITS = { perFrame: 4, frame: .012, perArea: 2, area: 1.5, areaWindow: .06, voices: 10, ricochets: 2, ricochetGap: .2 };

/**
 * Chance that a round ricochets audibly: the surface's propensity, mostly
 * at grazing angles (dn: the cosine between the round's path and the
 * surface normal), half as often for the player's own rounds.
 */
export function ricochetChance(propensity, dn, own = false) {
  const graze = 1 - THREE.MathUtils.smoothstep(Math.abs(dn), .15, .65);
  return propensity * (.04 + .5 * graze) * (own ? .5 : 1);
}

/** A collider tag's ricochet propensity (for ricochetChance), shared with the visuals. */
export function ricochetPropensity(surface) {
  return IMPACT_SURFACES[SURFACE_ALIAS[surface] ?? surface]?.rico ?? 0;
}

/**
 * How heavy a metal surface sounds, from a box collider's half extents
 * (null for other shapes: medium). Thin plates and slim rails ring light;
 * big hollow panels (container sides) and bulky bodies (vehicles,
 * machinery) are heavy; posts, beams and the rest are medium.
 */
export function metalWeight(h) {
  if (!h) return 'medium';
  const [a, b, c] = [h.x, h.y, h.z].sort((p, q) => p - q);
  if (a < .05) return b >= 1 && c >= 2.5 ? 'heavy' : 'light';
  if (a < .12) return 'light';
  return a >= .6 ? 'heavy' : 'medium';
}

// The voice budget. Every sound is one voice: its output chain and the
// sources feeding it. When the budget is full a new sound takes the place
// of the least important one, which fades out over `fade` seconds instead
// of being cut; a sound that ranks below everything playing is not built.
// `tail` keeps a finished chain connected a little longer (HRTF latency,
// filter ring) before it is disconnected.
export const VOICE_LIMITS = { voices: 48, fade: .012, tail: .12 };

// Who keeps sounding when the budget is full, highest last. Within a tier
// the quieter voice (farther, softer, further into its decay) gives way.
export const TIER = {
  ambience: 0, // distant battle, thunder
  far: 1,      // distant impacts, gunfire beyond ~80 m
  mid: 2,      // impacts and ricochets nearby, gunfire at 25-80 m
  near: 3,     // footsteps, hits, voices, whizzes, foley in the world
  local: 4,    // the player's foley, reloads, UI, explosions, enemy fire within 25 m
  own: 5,      // the player's own shots
};

const finite3 = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

// Bake order: the layers of the commonest impacts first, the spaces next.
const BAKE_JOBS = [
  { type: 'impact', kind: 'crack' }, { type: 'impact', kind: 'grit' },
  { type: 'space', kind: 'room' }, { type: 'space', kind: 'open' },
  { type: 'impact', kind: 'puff' }, { type: 'impact', kind: 'ricochet' }, { type: 'impact', kind: 'plop' },
  { type: 'brown', seconds: 9 },
  ...THUMP_BANK.map(kind => ({ type: 'thump', kind })),
];

// The baked body under the player's own shot (see thump() in AudioBake.js):
// its level against the near take at body 1, how it grows with a gun's
// `body` (to at most `most`), its lag behind the take (s), and how much of
// it a suppressor leaves. Measured on the bus: +6 to +10 dB at 80-150 Hz
// for the rifles, the crack within 0.3 dB, full auto within 0.7 dB.
export const THUMP = { gain: .3, weight: .6, most: 1.2, lag: .006, suppressed: .3, integral: .45 };

// Voicing of the player's own near take, by how heavy the gun is (0 for an
// SMG or a light pistol, 1 for an LMG, a sniper rifle or a shotgun): a lift
// of its own low-mid chest (dB at f Hz) and a gentle dip in the upper-mid
// fizz, so the shot sounds deeper, and a trim (dB) that keeps the take,
// now with its body, about as loud as before and the limiter out of it.
export const VOICING = { chest: { f: 230, q: .8, gain: 5 }, fizz: { f: 3600, q: .6, gain: -1.5 }, trim: -1, from: .9, span: .5 };

/**
 * WebAudio engine. Supports loaded samples (with random pitch/variants) and a layered
 * procedural synthesiser used for foley, and for guns until their samples load. Guns play
 * mastered recordings (see shot()): a first-person take, a nearby and a distant take
 * crossfaded by distance, and a suppressed take. Every send lands in a listener-following
 * space (room, wall slaps, outdoor roll). The bus ends in a limiter and a soft clipper.
 *
 * Robustness: every sound is a voice in a prioritised budget (VOICE_LIMITS, TIER),
 * disconnected once it has played; procedural buffers are baked at load, off the main
 * thread where possible; the context resumes itself after an interruption; non-finite
 * positions and gains are dropped before they reach an AudioParam; and an exception in
 * any entry point is contained (see GUARDED below) so it can never stop the game loop.
 */
export class Audio {
  constructor(volume = 0.8) {
    this.ctx = null;
    this._resumePending = 0;
    this.buffers = new Map();
    this._rings = new Map();
    this._pendingActions = new Map();
    this._heldActions = [];
    this._actionEnded = e => this._pendingActions.delete(e.currentTarget);
    this._moving = new Map();
    this._motionEnded = e => this._moving.delete(e.currentTarget);
    this._hrtf = Array.from({ length: 12 }, () => ({ until: 0, pos: new THREE.Vector3() }));
    this._right = new THREE.Vector3(1, 0, 0);
    this._offset = new THREE.Vector3();
    this.listener = { pos: new THREE.Vector3(), fwd: new THREE.Vector3(0, 0, -1), up: new THREE.Vector3(0, 1, 0) };
    this.volume = volume;
    this._noise = null;
    this.gunDir = './assets/audio/guns/';
    this._gunRequests = new Map();
    this.impactDir = './assets/audio/impacts/';
    this._impactRequests = new Map();
    this._lastImpact = new Map();
    this._impactSynths = new Map();
    this._thumps = new Map();
    this._impacts = [];
    this._ricochets = [];
    this._lastRicochet = -Infinity;
    this._voices = new Set();
    this._baking = null;
    this._brown = null;
    this._warmAt = 0;
    // Counters for tests and the console: voices stolen from or refused by
    // the budget, chains disconnected, sounds dropped for non-finite input,
    // contained exceptions, impact layers baked on the hot path (should
    // stay 0 once the bake has run) or skipped while it was still running.
    this.stats = { stolen: 0, refused: 0, reaped: 0, dropped: 0, faults: 0, hotBakes: 0, bakeMisses: 0, resumes: 0 };
    this._faultsLogged = new Set();
  }

  init() {
    if (this.ctx) return;
    const AC = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
    if (!AC) return;
    // 'interactive' is the default, spelled out: the smallest output buffer
    // the device offers, for the lowest latency from trigger to ear.
    let ctx;
    try { ctx = new AC({ latencyHint: 'interactive' }); } catch { ctx = new AC(); }
    this.ctx = ctx;
    this._decoder = null; // In-flight decodes keep their own reference.
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    // Bus limiter rather than a compressor: fast and hard above -6 dBFS with
    // about +3.4 dB of automatic make-up below it, so the bed sits within a
    // dB of where it was while gunfire is held near -2 dBFS instead of being
    // squashed towards the ambience. The Chrome limiter looks ahead 6 ms.
    // Sources are gain-staged so that no single event drives it far past
    // the threshold: see BLAST and explosion().
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -6; this.comp.knee.value = 2; this.comp.ratio.value = 20;
    this.comp.attack.value = 0.001; this.comp.release.value = 0.1;
    // The ring bypasses the low-pass filter, but every source must respect master volume.
    this.muffleLP = ctx.createBiquadFilter();
    this.muffleLP.type = 'lowpass'; this.muffleLP.frequency.value = 20000; this.muffleLP.Q.value = 0.5;
    let out = this.muffleLP.connect(this.master).connect(this.comp);
    // A soft clipper catches what the limiter's release lets through on
    // sustained fire, rounding it off instead of wrapping or hard clipping.
    if (ctx.createWaveShaper) {
      this.clip = ctx.createWaveShaper();
      this.clip.curve = softClipCurve();
      this.clip.oversample = '2x';
      out = out.connect(this.clip);
    }
    out.connect(ctx.destination);
    this._muffle = 0;
    this.sfx = ctx.createGain(); this.sfx.connect(this.muffleLP);
    this._ownEq = this._buildVoicing();
    this._space = this._buildSpace();
    this._noise = this._noiseBuffer(2);
    this.ambient();
    this._watchState();
    this._startBake();
  }

  // The browser can suspend or interrupt the context at any time: a tab
  // switch on mobile, a call, a change of output device, a sleep. Resume it
  // as soon as the page is visible again and on the next user gesture.
  _watchState() {
    const ctx = this.ctx, doc = globalThis.document;
    const wake = () => {
      if (ctx.state !== 'suspended' && ctx.state !== 'interrupted') return;
      if (doc?.hidden) return;
      this.resume();
    };
    ctx.onstatechange = () => {
      if (ctx.state === 'running') this.stats.resumes++;
    };
    doc?.addEventListener?.('visibilitychange', wake);
    if (typeof globalThis.addEventListener === 'function') {
      for (const type of ['pointerdown', 'keydown', 'touchend']) globalThis.addEventListener(type, wake, { capture: true, passive: true });
    }
  }

  // Bake the procedural buffers in a worker, or failing that in short
  // slices between frames. Installs each as it arrives; ready() settles
  // when all are in.
  _startBake() {
    const ctx = this.ctx, sr = ctx.sampleRate;
    const jobs = BAKE_JOBS.filter(j => j.type !== 'impact' || !this._impactSynths.has(j.kind));
    if (!jobs.length || !ctx.createBuffer) return;
    const done = new Set();
    const install = (job, channels) => {
      const key = job.type + ':' + (job.kind ?? '');
      if (done.has(key)) return;
      done.add(key);
      if (!channels?.length || this.ctx !== ctx) return;
      try {
        if (job.type === 'impact') {
          if (!this._impactSynths.get(job.kind)?.length) this._impactSynths.set(job.kind, channels.map(d => this._buffer([d], sr)));
        } else if (job.type === 'space') {
          const verb = this._space?.verbs?.[job.kind];
          if (verb && !verb.buffer) verb.buffer = this._buffer(channels, sr);
        } else if (job.type === 'brown') this._brown = this._buffer(channels, sr);
        else if (job.type === 'thump') this._thumps.set(job.kind, this._buffer(channels, sr));
      } catch (e) { this._fault('bake', e); }
    };
    const onMain = () => new Promise(resolve => {
      // One variant or one buffer per slice, then yield to the frame.
      const steps = (function* () {
        for (const job of jobs) {
          if (job.type === 'impact') {
            const variants = [];
            for (const d of impactVariants(job.kind, sr)) { variants.push(d); yield; }
            install(job, variants);
          } else { install(job, bake(job, sr)); yield; }
        }
      })();
      const slice = () => {
        const until = performance.now() + 4;
        try {
          while (performance.now() < until) if (steps.next().done) return resolve();
        } catch (e) { this._fault('bake', e); return resolve(); }
        setTimeout(slice, 0);
      };
      setTimeout(slice, 0);
    });
    const inWorker = () => new Promise((resolve, reject) => {
      if (typeof Worker === 'undefined') return reject(new Error('no worker'));
      const worker = new Worker(new URL('./AudioBakeWorker.js', import.meta.url), { type: 'module' });
      let received = 0;
      const stop = error => { clearTimeout(timer); worker.terminate(); error ? reject(error) : resolve(); };
      const timer = setTimeout(() => stop(new Error('bake timed out')), 10000);
      worker.onmessage = ({ data }) => {
        install(data.job, data.channels);
        if (++received === jobs.length) stop();
      };
      worker.onerror = e => { e.preventDefault?.(); stop(new Error('bake worker failed')); };
      worker.onmessageerror = () => stop(new Error('bake message failed'));
      worker.postMessage({ sampleRate: sr, jobs });
    });
    const baking = this._baking = (async () => {
      try { await inWorker(); this.stats.bakedBy = 'worker'; } catch { /* fall back below for whatever has not arrived */ }
      const left = jobs.filter(j => !done.has(j.type + ':' + (j.kind ?? '')));
      if (left.length) { jobs.length = 0; jobs.push(...left); await onMain(); this.stats.bakedBy = 'main'; }
    })().finally(() => { if (this._baking === baking) this._baking = null; });
  }

  /** Settles once the procedural buffers are baked (immediately if nothing is baking). */
  ready() { return this._baking ?? Promise.resolve(); }

  /** The ambience's seamless brown-noise loop, once baked; null while baking. */
  brownNoise() {
    if (this._brown || this._baking || !this.ctx?.createBuffer) return this._brown;
    return (this._brown = this._buffer([brownNoise(9, this.ctx.sampleRate)]));
  }

  // The player's own near takes pass through one shared voicing EQ (see
  // VOICING), retuned per gun as each shot starts. No nodes per shot.
  _buildVoicing() {
    const ctx = this.ctx;
    if (!ctx.createBiquadFilter) return null;
    const chest = ctx.createBiquadFilter(), fizz = ctx.createBiquadFilter();
    if (!chest.gain || !fizz.gain) return null; // a bare test double: no voicing
    chest.type = 'peaking'; chest.frequency.value = VOICING.chest.f; chest.Q.value = VOICING.chest.q; chest.gain.value = 0;
    fizz.type = 'peaking'; fizz.frequency.value = VOICING.fizz.f; fizz.Q.value = VOICING.fizz.q; fizz.gain.value = 0;
    const trim = ctx.createGain();
    chest.connect(fizz).connect(trim).connect(this.sfx);
    return { input: chest, chest, fizz, trim, amount: 0 };
  }

  _voiceFor(sound) {
    const eq = this._ownEq;
    if (!eq) return;
    const body = Number.isFinite(sound.body) ? sound.body : 1;
    const amount = sound.suppressed ? 0 : Math.min(1, Math.max(0, (body - VOICING.from) / VOICING.span));
    if (Math.abs(amount - eq.amount) < .01) return;
    eq.amount = amount;
    const t = this.ctx.currentTime;
    eq.chest.gain.setValueAtTime(VOICING.chest.gain * amount, t);
    eq.fizz.gain.setValueAtTime(VOICING.fizz.gain * amount, t);
    eq.trim.gain.setValueAtTime(10 ** (VOICING.trim * amount / 20), t);
  }

  // Reverb sends land in a space that follows the listener: a short, dense
  // room, slaps off the nearest walls, and a long, darkening outdoor roll.
  // Probes against the level choose the mix (see _probeSpace). The impulse
  // responses arrive from the bake.
  _buildSpace() {
    const ctx = this.ctx;
    this.reverb = ctx.createGain();
    const space = { dist: new Array(SPACE_DIRS.length).fill(Infinity), dir: 0, range: 0, next: 0, tail: 1, taps: [], verbs: {} };
    if (ctx.createDelay && ctx.createStereoPanner) {
      // A facade returns the shot broadband, a little dulled by the air and
      // without the deepest lows. (A band-pass here made every slap nasal,
      // like a shot down a pipe.)
      const low = ctx.createBiquadFilter(), tone = ctx.createBiquadFilter();
      low.type = 'highpass'; low.frequency.value = 160; low.Q.value = .5;
      tone.type = 'lowpass'; tone.frequency.value = 3200; tone.Q.value = .5;
      this.reverb.connect(low).connect(tone);
      for (let i = 0; i < 2; i++) {
        const delay = ctx.createDelay(.25), gain = ctx.createGain(), pan = ctx.createStereoPanner();
        delay.delayTime.value = .05; gain.gain.value = 0;
        tone.connect(delay).connect(gain).connect(pan).connect(this.muffleLP);
        space.taps.push({ delay, gain, pan, dir: null, side: 0 });
      }
    }
    for (const kind of ['room', 'open']) {
      const verb = ctx.createConvolver();
      verb.normalize = false;
      const gain = ctx.createGain();
      gain.gain.value = kind === 'room' ? 0 : .15;
      this.reverb.connect(verb).connect(gain).connect(this.muffleLP);
      space[kind] = gain;
      space.verbs[kind] = verb;
    }
    return space;
  }

  /**
   * Muffle the whole mix (0..1). `hold` keeps a transient muffle (explosions) for that many seconds.
   * Called every frame with the persistent level (low health).
   */
  setMuffle(level, dt = 0) {
    if (!this.ctx) return;
    if (!Number.isFinite(level)) level = 0;
    if (!Number.isFinite(dt)) dt = 0;
    this._muffleHold = Math.max(0, (this._muffleHold || 0) - dt);
    const transient = this._muffleHold > 0 ? this._muffleShock : (this._muffleShock = Math.max(0, (this._muffleShock || 0) - dt * 0.6));
    const m = Math.max(level, transient || 0);
    // Let the effect expire with the simulation even if the audio clock stops.
    if (!this.running || Math.abs(m - this._muffle) < 0.005) return;
    this._muffle = m;
    const f = 20000 * Math.pow(350 / 20000, Math.min(1, m));
    this.muffleLP.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.05);
  }

  /** Concussion: muffle + tinnitus ring, scaled by intensity 0..1. */
  concussion(k) {
    if (!this.running || !(k > 0.05)) return;
    k = Math.min(1, k);
    this._muffleShock = Math.max(this._muffleShock || 0, Math.min(0.95, k));
    this._muffleHold = 0.35 + k * 0.6;
    if (k > 0.35) {
      const ctx = this.ctx, t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 3900 + Math.random() * 400;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 * k, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.5 + k * 1.8);
      this._rings.set(o, g.gain);
      o.onended = () => { this._rings.delete(o); this._disconnect(o); this._disconnect(g); };
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 3.6);
    }
  }

  setVolume(v) {
    v = +v;
    if (!Number.isFinite(v)) return;
    this.volume = Math.min(2, Math.max(0, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  // A stopped audio clock still accepts sources and scheduled parameters.
  // Drop new events before building their graphs so they cannot pile up.
  get running() { return this.ctx?.state === 'running'; }

  async resume() {
    const state = this.ctx?.state;
    if (state !== 'suspended' && state !== 'interrupted') return;
    // A browser may leave resume pending across a system interruption. Give
    // a later gesture one more chance without queueing a request per input.
    if (this._resumePending >= 2 || (this._resumePending && performance.now() < this._retryResumeAt)) return;
    this._resumePending++;
    this._retryResumeAt = performance.now() + 5000;
    try {
      await this.ctx.resume();
    } catch {
      // Keep gameplay available and allow another gesture to retry.
    } finally {
      this._resumePending--;
    }
  }

  _noiseBuffer(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  // A filled AudioBuffer from baked channel data.
  _buffer(channels, sr = this.ctx.sampleRate) {
    const b = this.ctx.createBuffer(channels.length, Math.max(1, channels[0].length), sr);
    for (let i = 0; i < channels.length; i++) {
      if (b.copyToChannel) b.copyToChannel(channels[i], i);
      else b.getChannelData(i).set(channels[i]);
    }
    return b;
  }

  // Fetching is async and decoding runs on the browser's decoder thread;
  // neither blocks a frame.
  async load(name, url) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(res.status);
      const arr = await res.arrayBuffer();
      // Share one decoder before the user gesture. Only its sample rate
      // matters for decodeAudioData, since we never render an offline mix.
      const ctx = this.ctx || (this._decoder ??= new OfflineAudioContext(2, 1, 44100));
      const buf = await ctx.decodeAudioData(arr);
      if (!this.buffers.has(name)) this.buffers.set(name, []);
      this.buffers.get(name).push(buf);
    } catch (e) {
      console.warn('audio load failed', name, url, e);
    }
  }

  has(name) { return this.buffers.has(name); }

  updateListener(camera) {
    if (!this.running) return;
    const L = this.ctx.listener, { pos: p, fwd: f, up } = this.listener;
    const t = this.ctx.currentTime;
    this._reap(t);
    if (t >= this._warmAt) this._warm(t);
    camera.getWorldPosition(_lp);
    // Camera forward is local -Z. Use the same world matrix for up so that
    // lean, roll and steep pitch all give the panner the correct ear axis.
    _lf.setFromMatrixColumn(camera.matrixWorld, 2).normalize().negate();
    _lu.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
    // A degenerate camera (NaN or zero scale) would throw on every
    // AudioParam below. Keep last frame's ears instead.
    if (!finite3(_lp) || !finite3(_lf) || !finite3(_lu) || _lf.lengthSq() < .5 || _lu.lengthSq() < .5) { this.stats.dropped++; return; }
    p.copy(_lp); f.copy(_lf); up.copy(_lu);
    this._right.crossVectors(f, up).normalize();
    if (L.positionX) {
      L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t);
      L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t);
      L.upX.setValueAtTime(up.x, t); L.upY.setValueAtTime(up.y, t); L.upZ.setValueAtTime(up.z, t);
    } else {
      L.setPosition(p.x, p.y, p.z);
      L.setOrientation(f.x, f.y, f.z, up.x, up.y, up.z);
    }
    for (const [src, voice] of this._moving) {
      let next;
      try { next = voice.follow(); } catch { next = null; }
      if (!next) continue;
      if (!finite3(next)) { this._moving.delete(src); continue; }
      if (!voice.slot?.pos.equals(next)) {
        place(voice.pan, next, t);
        voice.slot?.pos.copy(next);
      }
      if (t >= voice.cue.refresh) this._updateAcoustics(voice.cue, next, t);
    }
    for (const slot of this._hrtf) {
      if (!slot.focus) continue;
      if (!(slot.until > t)) slot.focus = null;
      else this._focus(slot, t);
    }
    if (this._space && this.lineOfSight) this._probeSpace(t);
  }

  // Two rays per 50 ms: walk one direction outwards until it is blocked.
  _probeSpace(t) {
    const s = this._space, p = this.listener.pos;
    if (t < s.next) return;
    s.next = t + .05;
    for (let n = 0; n < 2; n++) {
      const range = SPACE_RANGES[s.range];
      let clear;
      try {
        clear = this.lineOfSight(p, _probe.copy(SPACE_DIRS[s.dir]).multiplyScalar(range).add(p));
      } catch {
        // The level can be mid-rebuild between maps. Keep the last space.
        s.next = t + 1;
        return;
      }
      if (!clear || s.range === SPACE_RANGES.length - 1) {
        s.dist[s.dir] = clear ? Infinity : range;
        s.dir = (s.dir + 1) % SPACE_DIRS.length;
        s.range = 0;
        if (s.dir === 0) { this._applySpace(t); break; }
      } else s.range++;
    }
    this._aimTaps(t);
  }

  // Indoors: mostly room. Streets and yards: slaps off the nearest walls and
  // a modest outdoor roll. Open ground: almost dry, as a shot in a field is:
  // the take's own ground bounce and tail, a faint late roll, no room at all.
  _applySpace(t) {
    const s = this._space, d = s.dist, up = d[8];
    let walls = 0, near = 0;
    for (let i = 0; i < 8; i++) { walls += d[i] <= 6; near += d[i] <= 14; }
    walls /= 8; near /= 8;
    const roof = up <= 6 ? 1 : up <= 14 ? .5 : 0;
    const indoor = roof * (.4 + .6 * walls);
    // The recorded takes carry their own outdoor decay; dip it indoors.
    s.tail = 1 - .6 * indoor;
    s.mix = { indoor, walls, near, roof };
    s.room.gain.setTargetAtTime(SPACE_MIX.room * Math.min(1, indoor + .15 * walls * walls), t, .3);
    s.open.gain.setTargetAtTime((1 - .85 * indoor) * (SPACE_MIX.field + SPACE_MIX.street * near), t, .3);
    // The two nearest walls beyond 2.5 m each give one slap. A probe range
    // only bounds the wall (it lies past the previous range): take the
    // geometric middle of the two. Slaps fade with distance and give way to
    // the room under a roof.
    const order = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => d[i] > 2.5 && d[i] <= 30).sort((a, b) => d[a] - d[b]);
    for (const [k, tap] of s.taps.entries()) {
      const i = order[k];
      tap.dir = i === undefined ? null : SPACE_DIRS[i];
      const far = i === undefined ? 30 : d[i], range = Math.sqrt(far * SPACE_RANGES[Math.max(0, SPACE_RANGES.indexOf(far) - 1)]);
      // The second slap a touch later, so two equal walls do not fuse into one comb.
      tap.delay.delayTime.setTargetAtTime(2 * range / 343 * (1 + .11 * k), t, .2);
      tap.gain.gain.setTargetAtTime(i === undefined ? 0 : SPACE_MIX.slap * (1 - .7 * indoor) * 6 / (range + 6), t, .2);
    }
  }

  _aimTaps(t) {
    for (const tap of this._space.taps) {
      if (!tap.dir) continue;
      const side = .8 * tap.dir.dot(this._right);
      if (!Number.isFinite(side) || Math.abs(side - tap.side) < .05) continue;
      tap.side = side;
      tap.pan.pan.setTargetAtTime(side, t, .05);
    }
  }

  // Reserve three slots for footfalls and one for calls during busy exchanges,
  // and keep two of the eight general slots out of reach of bullet impacts.
  // Overflow still gets distance, delay and world-space equal-power panning.
  _hrtfSlot(kind, duration) {
    const t = this.ctx.currentTime;
    const limit = kind === 'voice' ? 12 : kind === 'step' ? 11 : kind === 'impact' ? 6 : 8;
    for (let i = 0; i < limit; i++) {
      const slot = this._hrtf[i];
      if (slot.until > t) continue;
      slot.until = t + duration + .03;
      slot.focus = null;
      return slot;
    }
    return null;
  }

  // A modest left/right bias before the binaural filters helps bass-heavy
  // sounds on speakers. Track the same ear axis as the filters on head turns.
  _focus(slot, t) {
    const offset = this._offset.subVectors(slot.pos, this.listener.pos);
    const side = .27 * offset.dot(this._right) / Math.max(.25, offset.length());
    if (!Number.isFinite(side)) return;
    if (t === undefined) slot.focus.pan.value = side;
    else if (Math.abs(side - slot.side) < .005) return;
    else slot.focus.pan.setTargetAtTime(side, t, .012);
    slot.side = side;
  }

  // One geometry check per transient, or 10 Hz for a moving speaker. The
  // panner continuously handles distance, including while the listener moves.
  _updateAcoustics(cue, pos, t) {
    const { kind, input, volume, lp, send, reverb } = cue;
    const profile = spatial[kind];
    const listener = this.listener.pos;
    const d = pos.distanceTo(listener);
    let blocked = false;
    try { blocked = d > .1 && this.lineOfSight?.(listener, pos) === false; } catch { /* the level is mid-rebuild: assume clear */ }
    const edge = kind === 'step' ? 1 - THREE.MathUtils.smoothstep(d, 17, 30) : 1;
    const gain = volume * edge * (blocked ? .48 : 1);
    const air = 18000 / (1 + (d / profile.air) ** 2);
    const cutoff = Math.max(900, blocked ? Math.min(air, profile.wall) : air);
    const wet = reverb * (.4 + .6 * Math.min(1, d / (profile.wetAt ?? profile.air)));
    if (!Number.isFinite(gain) || !Number.isFinite(cutoff) || !Number.isFinite(wet)) return;
    if (t === undefined) {
      input.gain.value = gain;
      lp.frequency.value = cutoff;
      if (send) send.gain.value = wet;
    } else {
      input.gain.setTargetAtTime(gain, t, .035);
      lp.frequency.setTargetAtTime(cutoff, t, .035);
      if (send) send.gain.setTargetAtTime(wet, t, .035);
    }
    cue.refresh = this.ctx.currentTime + .1;
  }

  // Default tier of a sound: see TIER.
  _tier(kind, pos, d) {
    if (!pos) return TIER.local;
    if (kind === 'shot') return d < 25 ? TIER.local : d < 80 ? TIER.mid : TIER.far;
    if (kind === 'impact') return d < 8 ? TIER.mid : TIER.far;
    return TIER.near;
  }

  // Room for a voice of this score (tier + loudness)? Steals the weakest
  // playing voice if the new one outranks it.
  _admit(score, t) {
    this._reap(t);
    let live = 0, victim = null, low = Infinity;
    for (const v of this._voices) {
      if (v.released || v.hold) continue;
      // A voice made this instant counts before its sources are in, and is
      // not stolen while it is being built.
      const fresh = v.start >= t && !v.sources.length;
      if (v.end <= t && !fresh) continue;
      live++;
      if (fresh) continue;
      // A voice fades as it plays: by its last tenth it ranks as nearly silent.
      const left = Math.max(.1, 1 - (t - v.start) / Math.max(.05, v.end - v.start));
      const s = v.tier + .9 * v.level * left;
      if (s < low) { low = s; victim = v; }
    }
    if (live < VOICE_LIMITS.voices) return true;
    if (!(low < score)) { this.stats.refused++; return false; }
    this._release(victim, t);
    this.stats.stolen++;
    return true;
  }

  // Fade a voice out (no click) and stop its sources; it is disconnected
  // once the fade and any propagation delay have drained.
  _release(v, t = this.ctx.currentTime, fade = VOICE_LIMITS.fade) {
    if (v.released) return;
    v.released = true;
    const g = v.out.gain;
    try {
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
      else { g.cancelScheduledValues?.(t); g.setValueAtTime(g.value, t); }
      g.linearRampToValueAtTime(0, t + fade);
    } catch { /* already silent or torn down */ }
    for (const src of v.sources) {
      this._moving.delete(src);
      if (this._pendingActions.delete(src)) src.removeEventListener?.('ended', this._actionEnded);
      try { src.stop(t + fade + .002); } catch { /* never started */ }
    }
    v.until = t + fade + v.delay + VOICE_LIMITS.tail;
  }

  /** Fade out the voice a source plays in (e.g. a call cut short). Returns false if unknown. */
  fadeOut(src, fade = .03) {
    const v = src?._voice;
    if (!v || !this.ctx) return false;
    this._release(v, this.ctx.currentTime, fade);
    return true;
  }

  // Disconnect finished voices from the bus so their nodes can be
  // collected: the graph stays the size of what is actually sounding.
  _reap(t) {
    for (const v of this._voices) {
      if (v.hold) continue;
      const until = v.released ? v.until : v.end + v.delay + VOICE_LIMITS.tail;
      if (!(t >= until)) continue;
      for (const n of v.sources) {
        // Normally gone on 'ended'; this also covers an event that never came.
        this._moving.delete(n);
        if (this._pendingActions.delete(n)) n.removeEventListener?.('ended', this._actionEnded);
        this._disconnect(n);
      }
      for (const n of v.nodes) this._disconnect(n);
      v.sources.length = 0;
      this._voices.delete(v);
      this.stats.reaped++;
    }
  }

  _disconnect(node) {
    try { node.disconnect?.(); } catch { /* already disconnected */ }
  }

  /** Voices sounding now (for tests and the console). */
  voiceCount(t = this.ctx?.currentTime ?? 0) {
    let n = 0;
    for (const v of this._voices) if (!v.released && !v.hold && (v.end > t || (v.start >= t && !v.sources.length))) n++;
    return n;
  }

  // Register a node with the voice of `out`: a source sounding until
  // `stopAt`, or (without stopAt) an intermediate node to disconnect.
  _track(out, node, stopAt) {
    const v = out?._voice;
    if (!v) return node;
    node._voice = v;
    if (stopAt === undefined) { v.nodes.push(node); return node; }
    v.sources.push(node);
    if (Number.isFinite(stopAt)) v.end = Math.max(v.end, stopAt);
    return node;
  }

  /**
   * Bring a chain built elsewhere (the ambience) under the voice budget.
   * `out` is its first gain, `nodes` the nodes to disconnect when it has
   * played. Returns false if the budget has no room: build nothing then.
   */
  adopt(out, { tier = TIER.ambience, level = .5, delay = 0, nodes = [out] } = {}) {
    if (!this.ctx) return true;
    const t = this.ctx.currentTime;
    if (!Number.isFinite(level) || !Number.isFinite(delay)) return false;
    if (!this._admit(tier + .9 * Math.min(1, Math.max(0, level)), t)) return false;
    const voice = { out, tier, level, start: t, end: t, delay: Math.max(0, delay), nodes, sources: [], released: false, hold: 0, until: 0 };
    out._voice = voice;
    this._voices.add(voice);
    return true;
  }

  /** Register a source of an adopted chain, playing until `stopAt` (context time). */
  track(out, src, stopAt) { return this._track(out, src, stopAt); }

  // Output node chain for a sound at a world position (null => 2D / first person).
  // Null when the budget has no room for it or its input is not finite.
  _out(pos, gain = 1, opts = {}) {
    const ctx = this.ctx;
    if ((pos && !finite3(pos)) || !Number.isFinite(gain)) { this.stats.dropped++; return null; }
    gain = Math.min(16, Math.max(0, gain));
    const profile = spatial[opts.kind];
    const reverb = opts.reverb ?? (pos ? profile?.reverb : profile?.localReverb) ?? .35;
    const dist = pos ? pos.distanceTo(this.listener.pos) : 0;
    if (!Number.isFinite(dist)) { this.stats.dropped++; return null; }
    const ref = opts.ref ?? profile?.ref ?? 4, rolloff = opts.rolloff ?? profile?.rolloff ?? 1.1;
    const tier = opts.tier ?? this._tier(opts.kind, pos, dist);
    const level = Math.min(1, gain * (pos ? ref / (ref + rolloff * Math.max(0, dist - ref)) : 1));
    const t = ctx.currentTime;
    if (!this._admit(tier + .9 * level, t)) return null;
    const g = ctx.createGain();
    const nodes = [g];
    let node = g, lp, send, slot, delay = 0;
    if (pos) {
      // Fold stereo recordings to a point without changing the sample
      // buffers that are shared with first-person sounds.
      g.channelCount = 1;
      g.channelCountMode = 'explicit';
      lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      if (!profile) lp.frequency.value = THREE.MathUtils.clamp(18000 - dist * 160, 900, 18000);
      node = g.connect(lp);
      nodes.push(lp);
      // Pan on arrival. Even a sound already in flight must follow a head turn.
      delay = Math.min(dist / 343, 1.9);
      if (delay > 0.02) {
        // This voice's delay is fixed. Leave a little room for rounding
        // without reserving two seconds of delay line for every sound.
        const d = ctx.createDelay(delay + 0.01);
        d.delayTime.value = delay;
        node = node.connect(d);
        nodes.push(d);
      } else delay = 0;
      slot = opts.hrtf === false ? null : this._hrtfSlot(opts.kind, delay + (opts.duration ?? .45));
      if (profile && slot && ctx.createStereoPanner) {
        slot.focus = ctx.createStereoPanner();
        slot.pos.copy(pos);
        this._focus(slot);
        node = node.connect(slot.focus);
        nodes.push(slot.focus);
      }
      const pan = ctx.createPanner();
      pan.panningModel = slot ? 'HRTF' : 'equalpower';
      pan.distanceModel = 'inverse';
      pan.refDistance = ref;
      pan.rolloffFactor = rolloff;
      pan.maxDistance = 400;
      place(pan, pos);
      // A source in flight (a ricochet) travels in a straight line once it starts.
      const glide = opts.glide;
      if (glide && pan.positionX && finite3(glide.to) && Number.isFinite(glide.duration) && Number.isFinite(glide.delay ?? 0)) {
        const t0 = ctx.currentTime + delay + (glide.delay ?? 0), t1 = t0 + glide.duration;
        for (const axis of ['x', 'y', 'z']) {
          const param = pan['position' + axis.toUpperCase()];
          param.setValueAtTime(pos[axis], t0);
          param.linearRampToValueAtTime(glide.to[axis], t1);
        }
      }
      node = node.connect(pan);
      nodes.push(pan);
    }
    node.connect(opts.voiced && this._ownEq ? this._ownEq.input : this.sfx);
    if (reverb) {
      send = ctx.createGain();
      node.connect(send).connect(this.reverb);
      nodes.push(send);
    }
    if (pos && profile) {
      const cue = { kind: opts.kind, input: g, volume: gain, lp, send, reverb };
      this._updateAcoustics(cue, pos);
      if (opts.moving) Object.assign(opts.moving, { cue, pan: node, slot });
    } else {
      g.gain.value = gain;
      if (send) send.gain.value = reverb;
    }
    const voice = { out: g, tier, level, start: t, end: t, delay, nodes, sources: [], released: false, hold: 0, until: 0 };
    g._voice = voice;
    this._voices.add(voice);
    return g;
  }

  // For a moving voice, follow() returns the current world position or null
  // to hold the last position. One-shots always stay where they began.
  play(name, {
    pos = null, volume = 1, pitch = 1, pitchVar = 0.06, reverb, ref, rolloff,
    when = 0, actionActive = null, kind, follow, tier,
  } = {}) {
    if (!this.running) return null;
    const list = this.buffers.get(name);
    if (!list?.length) return null;
    const buffer = list[(Math.random() * list.length) | 0];
    let rate = pitch * (1 + (Math.random() * 2 - 1) * pitchVar);
    if (!(rate > 0) || !Number.isFinite(rate)) rate = 1;
    if (!Number.isFinite(when) || when < 0) when = 0;
    // A first-person gun take (Game plays the player's shot this way).
    const voiced = tier === undefined && !pos && name.endsWith('_near');
    if (voiced) tier = TIER.own;
    const moving = pos && kind === 'voice' && follow ? { follow } : null;
    const duration = when + buffer.duration / rate;
    const out = this._out(pos, volume, { reverb, ref, rolloff, kind, duration, moving, tier, voiced });
    if (out === null) return null; // refused by the budget or not finite
    const src = this._playSample(buffer, rate, out, when, actionActive);
    // The gun's level (sound.gainDb) is applied by the _ownBody call that follows.
    if (voiced) this._ownNear = { out, volume: Math.min(16, Math.max(0, volume)), t: this.ctx.currentTime };
    if (moving) {
      this._moving.set(src, moving);
      src.addEventListener('ended', this._motionEnded, { once: true });
    }
    return src;
  }

  _playSample(buffer, rate, output, when, actionActive) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(output);
    const start = this.ctx.currentTime + when;
    src.start(start);
    this._track(output, src, start + buffer.duration / rate);
    if (actionActive && when > 0) {
      this._pendingActions.set(src, { start, output, actionActive });
      src.addEventListener('ended', this._actionEnded, { once: true });
    }
    return src;
  }

  // A cue stopped before it started: its voice is done now.
  _ended(src) {
    const v = src._voice;
    if (v) v.end = Math.min(v.end, this.ctx.currentTime);
  }

  // A held cue no longer keeps its voice: let it be reaped.
  _unhold(output) {
    const v = output?._voice;
    if (v && v.hold > 0) v.hold--;
  }

  // Sources are single-use. Keep the selected sample, pitch, output graph and
  // remaining delay, without suspending the context used by the menu.
  pausePendingActions() {
    if (!this._pendingActions.size) return;
    const now = this.ctx.currentTime;
    for (const [src, { start, output, actionActive }] of this._pendingActions) {
      if (start <= now) continue;
      src.removeEventListener('ended', this._actionEnded);
      this._pendingActions.delete(src);
      this._heldActions.push({ buffer: src.buffer, rate: src.playbackRate.value, output, when: start - now, actionActive });
      if (output?._voice) output._voice.hold++;
      src.stop();
    }
  }

  // Run after this tick's input and simulation. A slot change on the
  // resume tick can cancel the old animation before any cue should start.
  updatePendingActions() {
    if (this._pendingActions.size) {
      for (const [src, cue] of this._pendingActions) {
        if (cue.actionActive() || cue.start <= this.ctx.currentTime) continue;
        src.removeEventListener('ended', this._actionEnded);
        this._pendingActions.delete(src);
        src.stop();
        this._ended(src);
      }
    }
    if (!this._heldActions.length) return;
    if (!this.running) {
      // Only cues explicitly paused with the match may survive an interruption.
      // A change of action during the outage still cancels its old cues.
      for (let i = this._heldActions.length - 1; i >= 0; i--) {
        if (!this._heldActions[i].actionActive()) this._unhold(this._heldActions.splice(i, 1)[0].output);
      }
      return;
    }
    for (const { buffer, rate, output, when, actionActive } of this._heldActions) {
      this._unhold(output);
      if (actionActive() && !output?._voice?.released) this._playSample(buffer, rate, output, when, actionActive);
    }
    this._heldActions.length = 0;
  }

  // Web Audio runs independently of the match clock. Cancel future action
  // cues from the old life, letting already audible sounds finish naturally.
  cancelPendingActions() {
    for (const { output } of this._heldActions) this._unhold(output);
    this._heldActions.length = 0;
    for (const [src, { start }] of this._pendingActions) {
      src.removeEventListener('ended', this._actionEnded);
      if (start > this.ctx.currentTime) { src.stop(); this._ended(src); }
    }
    this._pendingActions.clear();

    // A reset can interrupt several overlapping concussion sounds. Fade
    // these briefly to avoid a discontinuity, leaving the rest of the mix alone.
    this._muffleHold = this._muffleShock = 0;
    if (this.muffleLP) this.setMuffle(0);
    for (const [source, gain] of this._rings) {
      const now = this.ctx.currentTime;
      if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
      else gain.cancelScheduledValues(now);
      gain.linearRampToValueAtTime(0, now + 0.01);
      source.stop(now + 0.01);
    }
    this._rings.clear();
  }

  // A noise burst; with `out`, part of that voice. The offset leaves room
  // for the whole burst: past the buffer's end a source simply stops, which
  // used to cut an explosion's 1.8 s tail short at a random point.
  _noiseSrc(t, dur, out) {
    const s = this.ctx.createBufferSource(), b = this._noise;
    s.buffer = b;
    const room = (b?.duration ?? 2) - dur - .05;
    if (room < 0) s.loop = true;
    s.start(t, Math.random() * Math.max(0, Math.min(1.5, room)), dur + 0.05);
    return this._track(out, s, t + dur + .05);
  }

  // Start an oscillator (or any scheduled source) as part of the voice of `out`.
  _run(out, src, t, stopAt) {
    src.start(t);
    src.stop(stopAt);
    return this._track(out, src, stopAt);
  }

  _env(gainNode, t, a, peak, d, curve = 'exp') {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    if (curve === 'exp') g.exponentialRampToValueAtTime(0.0001, t + a + d);
    else g.linearRampToValueAtTime(0, t + a + d);
  }

  /**
   * Load the sample layers for these guns: near (first person), world (a
   * nearby shooter), far (the report and roll from ~100 m) and sup (with a
   * suppressor attachment). Layers that are not preloaded load in the
   * background once the context runs (see _warm), or on first use.
   */
  loadGuns(sets, dir = this.gunDir, layers = Object.keys(GUN_LAYERS)) {
    this.gunDir = dir;
    const jobs = [];
    for (const g of sets) for (const layer of layers) jobs.push(this._loadGun(g, layer, dir));
    return Promise.all(jobs);
  }

  _loadGun(sample, layer, dir = this.gunDir) {
    const key = `${sample}_${layer}`;
    if (this.buffers.has(key) || this._gunRequests.has(key)) return this._gunRequests.get(key);
    if (layer === 'sup' && sample === 'vss') return null; // Integral suppressor: near is already suppressed.
    const job = this.load(key, `${dir}${sample}_${GUN_LAYERS[layer]}.ogg`);
    this._gunRequests.set(key, job);
    return job;
  }

  // Once the context runs (after the first gesture, never during boot),
  // fetch in the background what would otherwise load on first use: the
  // remote takes of every gun whose first-person take is in the bank, and
  // the rarer impact sets. Two requests at a time; checked every few
  // seconds for guns that arrived since.
  _warm(t) {
    this._warmAt = t + 4;
    const todo = [];
    for (const key of this.buffers.keys()) {
      const m = /^(.+)_near$/.exec(key);
      if (!m) continue;
      for (const layer of ['world', 'far', 'sup']) {
        const k = `${m[1]}_${layer}`;
        if (!this.buffers.has(k) && !this._gunRequests.has(k) && !(layer === 'sup' && m[1] === 'vss')) todo.push(() => this._loadGun(m[1], layer));
      }
    }
    if (this._impactRequests.size) {
      for (const [bank, sets] of Object.entries(IMPACT_BANKS)) {
        for (let set = 0; set < sets.length; set++) if (!this._impactRequests.has(`${bank}:${set}`)) todo.push(() => this._loadImpactSet(bank, set));
      }
    }
    if (!todo.length) return;
    const next = async () => { while (todo.length) await todo.shift()(); };
    next(); next();
  }

  _gunBuffer(sample, layer) {
    const list = this.buffers.get(`${sample}_${layer}`);
    if (list) return list[(Math.random() * list.length) | 0];
    if (sample) this._loadGun(sample, layer);
    return null;
  }

  /**
   * One gunshot. sound: a weapon's stats.sound ({ sample, samplePitch,
   * suppressed, integral, punch, crack, body, tail }). pos null is the
   * player's own gun, otherwise another shooter's muzzle.
   */
  shot(sound, pos = null) {
    if (!this.running || !sound) return;
    if (!pos) return this._ownShot(sound);
    if (!finite3(pos)) { this.stats.dropped++; return; }
    const d = pos.distanceTo(this.listener.pos);
    const { sample, suppressed: sup, integral } = sound;
    const attachment = sup && !integral;
    // Nearby perspective: the suppressed or world take, or until that loads,
    // the first-person take (stereo, folded to mono by the panner input).
    let near = attachment ? this._gunBuffer(sample, 'sup') : this._gunBuffer(sample, 'world'), nearGain = 1.8;
    if (!near && (near = this._gunBuffer(sample, 'near'))) nearGain = attachment ? .4 : 1;
    // A suppressed report has no distant roll worth hearing. Otherwise the
    // far take, report and roll, takes over between ~20 and ~90 m.
    const far = attachment ? null : this._gunBuffer(sample, 'far');
    if (!near && !far) return this._synthShot(sound, pos);
    const x = far ? (near ? THREE.MathUtils.smoothstep(d, 20, 90) : 1) : 0;
    // The far take carries its own roll, so it needs less of the space.
    const out = this._out(pos, (sound.volume ?? 1) * (sup ? .5 : 1), {
      kind: 'shot', duration: .5, reverb: (sup ? .3 : spatial.shot.reverb) * (1 - .6 * x), rolloff: attachment ? .9 : undefined,
    });
    if (!out) return;
    const rate = (sound.samplePitch ?? 1) * (1 + (Math.random() * 2 - 1) * .03);
    const t = this.ctx.currentTime;
    // The panner takes ~6 dB per doubling of distance beyond 3 m. Past 25 m
    // give back about 2.7 dB of each doubling so that a fight 100-200 m off
    // stays audible. A single rifle shot lands about 10 LU under the
    // player's own at 12 m, 19 LU under at 50 m and 24 LU under at 100 m.
    // The layers are loudness-matched, so an equal-power crossfade keeps the
    // level smooth.
    const reach = Math.min(3, Math.max(1, d / 25) ** .45);
    if (near && x < 1) this._layer(near, rate, nearGain * Math.sqrt(1 - x) * reach, out, t);
    if (far && x > 0) this._layer(far, rate, 1.6 * Math.sqrt(x) * reach, out, t);
  }

  _layer(buffer, rate, gain, out, t) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    const tail = this._space?.tail ?? 1;
    if (tail < .97 && buffer.duration > .4) {
      g.gain.setValueAtTime(gain, t + .12);
      g.gain.linearRampToValueAtTime(gain * tail, t + .3);
    }
    src.connect(g).connect(out);
    src.start(t);
    this._track(out, g);
    return this._track(out, src, t + buffer.duration / rate);
  }

  // First person: the near take carries the whole shot (crack, thump and
  // action, mastered to -1 dBTP). The send gives it the current space.
  _ownShot(sound) {
    const { sample, suppressed: sup, integral } = sound;
    const attachment = sup && !integral;
    let buffer = attachment ? this._gunBuffer(sample, 'sup') : this._gunBuffer(sample, 'near');
    let rate = (sound.samplePitch ?? 1) * (1 + (Math.random() * 2 - 1) * .035);
    let volume = (sound.volume ?? 1) * (integral ? .8 : attachment ? .5 : 1), reverb = sup ? .25 : .55, lp = 0;
    if (!buffer && attachment) {
      // Until the suppressed take arrives: the open shot, quieter and darker.
      buffer = this._gunBuffer(sample, 'near');
      volume *= .45; rate *= 1.08; lp = 2600;
    }
    if (!buffer) return this._synthShot(sound, null);
    let out = this._out(null, volume, { kind: 'shot', reverb, tier: TIER.own });
    if (!out) return;
    if (lp) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = lp;
      f.connect(out);
      f._voice = out._voice;
      out._voice.nodes.push(f);
      out = f;
    }
    return this._layer(buffer, rate, 1, out, this.ctx.currentTime);
  }

  // The low body under the player's own sampled shot: the baked thump
  // nearest the gun's punch, tuned to it by rate, as heavy as its `body`.
  // Called once per shot beside the near take; nothing is synthesised here.
  _ownBody(sound) {
    this._voiceFor(sound);
    // Per-gun level (WeaponDefs sound.gainDb): guns of a class sit within
    // 1 dB of each other. It scales the near take just played (dry and its
    // reverb send alike, so the room does not grow as the gun gets quieter)
    // and the thump below.
    const level = 10 ** ((Number.isFinite(sound.gainDb) ? sound.gainDb : 0) / 20);
    const near = this._ownNear;
    this._ownNear = null;
    if (near && this.ctx.currentTime - near.t < .05) near.out.gain.value = near.volume * level;
    // Below ~85 Hz a thump adds sub the takes already have, and only costs headroom.
    const punch = Math.min(175, Math.max(85, Number.isFinite(sound.punch) ? sound.punch : 130));
    let base = THUMP_BANK[0];
    for (const f of THUMP_BANK) if (Math.abs(f - punch) < Math.abs(base - punch)) base = f;
    const buffer = this._thumps.get(base);
    if (!buffer) return;
    const rate = punch / base * (sound.samplePitch ?? 1) * (1 + (Math.random() * 2 - 1) * .03);
    const body = Math.min(3, Math.max(.5, Number.isFinite(sound.body) ? sound.body : 1));
    const muffled = sound.suppressed ? (sound.integral ? THUMP.integral : THUMP.suppressed) : 1;
    // Lighter guns (body under 1: SMGs, pistols) fall off fast: tight, and
    // their thinner crack keeps its edge under the limiter.
    const weight = body < 1 ? body ** 3 : Math.min(THUMP.most, 1 + THUMP.weight * (body - 1));
    const volume = THUMP.gain * weight * muffled * level;
    const out = this._out(null, volume, { kind: 'shot', reverb: .15, tier: TIER.own, duration: buffer.duration / rate });
    if (!out) return;
    // 6 ms behind the take: still one blast to the ear, the crack leading
    // as the supersonic crack leads the muzzle blast. The bus limiter looks
    // 6 ms ahead; level with the take, the thump's swell pulled its gain
    // down under the crack (up to 2.5 dB off a sniper's crack).
    return this._layer(buffer, rate, 1, out, this.ctx.currentTime + THUMP.lag);
  }

  /**
   * Gunshot entry point kept for callers that predate shot(). A positioned
   * shot with a sample set goes to shot(). The first-person call that used
   * to sweeten the near sample is no longer needed once that sample is
   * loaded, because the near take is now a complete, mastered shot.
   */
  gunshot(profile, pos = null) {
    if (!this.running || !profile) return;
    if (profile.sample && pos) return this.shot(profile, pos);
    if (profile.sample && this.has(`${profile.sample}_near`)) return this._ownBody(profile);
    this._synthShot(profile, pos);
  }

  /**
   * Procedural gunshot for guns without samples, or before they load.
   * profile: { punch (Hz), crack (Hz), body, tail, mech, suppressed, volume }
   */
  _synthShot(profile, pos = null) {
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const sup = profile.suppressed;
    const volume = (profile.volume ?? 1) * (sup ? .35 : 1);
    // Keep headroom for close sounds and the louder low-frequency profiles.
    const trim = pos ? .8 / Math.sqrt(Math.max(1, profile.body ?? 1)) : 1;
    const out = this._out(pos, volume * trim, {
      kind: 'shot', reverb: sup ? .12 : undefined, rolloff: sup ? 1.6 : undefined, tier: pos ? undefined : TIER.own,
    });
    if (!out) return;
    const v = 1 + (Math.random() - 0.5) * 0.08;

    // 1) Transient snap.
    const n1 = this._noiseSrc(t, 0.03, out);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = sup ? 1800 : 2500;
    const g1 = ctx.createGain(); this._env(g1, t, 0.0005, sup ? 0.5 : 1.4, 0.02);
    n1.connect(hp).connect(g1).connect(out);

    // 2) Low punch: pitch-dropping sine + sub.
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime((profile.punch ?? 140) * 2.2 * v, t);
    o.frequency.exponentialRampToValueAtTime((profile.punch ?? 140) * 0.45, t + 0.12);
    const g2 = ctx.createGain(); this._env(g2, t, 0.002, (profile.body ?? 1) * (sup ? 0.6 : 1.5), 0.16);
    o.connect(g2).connect(out); this._run(out, o, t, t + 0.3);

    // 3) Blast body: a short band of noise, not a long hiss.
    const n3 = this._noiseSrc(t, 0.3, out);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.setValueAtTime((profile.crack ?? 1400) * v, t);
    bp.frequency.exponentialRampToValueAtTime((profile.crack ?? 1400) * 0.4, t + 0.15);
    bp.Q.value = 0.8;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = sup ? 2200 : 9000;
    const g3 = ctx.createGain(); this._env(g3, t, 0.001, sup ? 0.6 : 1.4, (profile.tail ?? 0.25) * (sup ? 0.4 : .6));
    n3.connect(bp).connect(lp).connect(g3).connect(out);

    // 4) Mechanical action clack (bolt / slide), always heard locally.
    if (!pos && profile.mech !== 0) {
      const tm = t + (profile.mechDelay ?? 0.035);
      const n4 = this._noiseSrc(tm, 0.05, out);
      const bp4 = ctx.createBiquadFilter(); bp4.type = 'bandpass'; bp4.frequency.value = 3200 * v; bp4.Q.value = 6;
      const g4 = ctx.createGain(); this._env(g4, tm, 0.001, 0.35 * (profile.mech ?? 1), 0.04);
      n4.connect(bp4).connect(g4).connect(out);
    }
  }

  // Short metallic foley: magazine out/in, bolt, etc.
  click(type = 'mag', pos = null, vol = 1) {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const presets = {
      magOut: [[900, 4, 0.08, 0.5], [2600, 8, 0.03, 0.35]],
      magIn: [[700, 3, 0.06, 0.7], [3400, 10, 0.025, 0.5]],
      bolt: [[1800, 6, 0.05, 0.6], [4200, 12, 0.03, 0.5], [600, 2, 0.08, 0.4, 0.07]],
      empty: [[5200, 14, 0.02, 0.4]],
      switch: [[3800, 10, 0.015, 0.3]],
      shell: [[5200, 20, 0.12, 0.08], [7400, 25, 0.08, 0.05, 0.03]],
      pump: [[1100, 4, 0.07, 0.6], [2200, 6, 0.05, 0.5, 0.12], [900, 4, 0.06, 0.5, 0.14]],
      equip: [[1500, 3, 0.1, 0.25], [3200, 6, 0.04, 0.2, 0.06]],
      cloth: [[700, 0.6, 0.18, 0.12]],
      ads: [[900, 0.8, 0.1, 0.08]],
    };
    const layers = presets[type] || presets.magIn;
    const out = this._out(pos, vol, { reverb: 0.15, ref: 1.5 });
    if (!out) return;
    for (const [f, q, d, a, off = 0] of layers) {
      const tt = t + off;
      const n = this._noiseSrc(tt, d, out);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.95 + Math.random() * 0.1); bp.Q.value = q;
      const g = ctx.createGain(); this._env(g, tt, 0.001, a, d);
      n.connect(bp).connect(g).connect(out);
    }
  }

  footstep(pos, surface = 'concrete', vol = 1) {
    if (!this.running) return;
    if (pos && !(pos.distanceTo(this.listener.pos) < 30)) return;
    // Keep the soft tread of the packed yard while impacts shed powder.
    if (surface === 'snow' && !this.has('step_snow')) surface = 'dirt';
    if (this.has('step_' + surface)) return this.play('step_' + surface, { pos, volume: vol, kind: 'step' });
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const out = this._out(pos, vol * 0.5, { reverb: .08, kind: 'step', duration: .17 });
    if (!out) return;
    const f = { concrete: 900, metal: 2400, wood: 500, dirt: 350, gravel: 1500 }[surface] || 900;
    const n = this._noiseSrc(t, 0.12, out);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f * (0.8 + Math.random() * 0.4); bp.Q.value = surface === 'metal' ? 5 : 1.2;
    const g = ctx.createGain(); this._env(g, t, 0.004, 0.6, surface === 'gravel' ? 0.14 : 0.07);
    n.connect(bp).connect(g).connect(out);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.06);
    const g2 = ctx.createGain(); this._env(g2, t, 0.002, 0.35, 0.07);
    o.connect(g2).connect(out); this._run(out, o, t, t + 0.12);
  }

  impact(pos, surface = 'concrete') {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const out = this._out(pos, 0.7, { reverb: 0.2, ref: 2, rolloff: 1.4, tier: TIER.mid });
    if (!out) return;
    const f = { concrete: 2200, metal: 3800, wood: 900, dirt: 600, flesh: 400, glass: 5000 }[surface] || 2000;
    const n = this._noiseSrc(t, 0.1, out);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = surface === 'metal' ? 9 : 1.5;
    const g = ctx.createGain(); this._env(g, t, 0.001, 0.8, surface === 'metal' ? 0.25 : 0.08);
    n.connect(bp).connect(g).connect(out);
    if (surface === 'metal') {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 2800 + Math.random() * 1500;
      const g2 = ctx.createGain(); this._env(g2, t, 0.001, 0.12, 0.3);
      o.connect(g2).connect(out); this._run(out, o, t, t + 0.35);
    }
  }

  /**
   * Load the first set of each common impact bank, then, in the
   * background, every other set, so that no impact waits on a download
   * or a decode once play starts.
   */
  loadImpacts(dir = this.impactDir) {
    this.impactDir = dir;
    const core = Promise.all(CORE_IMPACTS.map(bank => this._loadImpactSet(bank, 0)));
    return core.then(() => Promise.all(Object.entries(IMPACT_BANKS).flatMap(([bank, sets]) => sets.map((_, set) => this._loadImpactSet(bank, set)))));
  }

  _loadImpactSet(bank, set) {
    const key = `${bank}:${set}`;
    if (!this._impactRequests.has(key)) {
      const [stem, count] = IMPACT_BANKS[bank][set];
      const files = Array.from({ length: count }, (_, i) => this.load('imp_' + bank, `${this.impactDir}${stem}_${String(i).padStart(3, '0')}.ogg`));
      this._impactRequests.set(key, Promise.all(files));
    }
    return this._impactRequests.get(key);
  }

  // A random take from a bank, never the one it gave last. The first use
  // of a bank asks for the sets that are not loaded yet.
  _impactBuffer(bank) {
    const sets = IMPACT_BANKS[bank];
    if (!sets) return null;
    for (let set = 0; set < sets.length; set++) this._loadImpactSet(bank, set);
    const list = this.buffers.get('imp_' + bank);
    if (!list?.length) return null;
    let i = (Math.random() * list.length) | 0;
    if (list.length > 1 && list[i] === this._lastImpact.get(bank)) i = (i + 1 + ((Math.random() * (list.length - 1)) | 0)) % list.length;
    this._lastImpact.set(bank, list[i]);
    return list[i];
  }

  // Procedural layers are baked once per context into a few seeded variants,
  // at load (see _startBake). While that bake is still running a layer is
  // skipped rather than synthesised here, on the frame of a shot. Only a
  // context that never started a bake (a bare test double) bakes inline.
  _impactSynth(kind) {
    let list = this._impactSynths.get(kind);
    if (!list) {
      if (this._baking) { this.stats.bakeMisses++; return null; }
      list = [];
      const ctx = this.ctx;
      if (IMPACT_SYNTH[kind] && ctx.createBuffer) {
        this.stats.hotBakes++;
        for (const d of impactVariants(kind, ctx.sampleRate)) list.push(this._buffer([d]));
      }
      this._impactSynths.set(kind, list);
    }
    return list.length ? list[(Math.random() * list.length) | 0] : null;
  }

  _impactLayer(buffer, rate, gain, out, t) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(out);
    src.start(t);
    this._track(out, g);
    return this._track(out, src, t + buffer.duration / rate);
  }

  // Voice limits: a few impacts per frame, two per spot at a time (a
  // shotgun's pellets or a burst into one wall), and ten sounding at once.
  // When the scene is busy the player's own impacts give way first.
  _impactGate(pos, t, own, length) {
    const L = IMPACT_LIMITS, list = this._impacts;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].end <= t && t - list[i].t >= L.areaWindow) list.splice(i, 1);
    let frame = 0, area = 0, voices = 0;
    for (const v of list) {
      if (t - v.t < L.frame) frame++;
      if (t - v.t < L.areaWindow && v.pos.distanceToSquared(pos) < L.area * L.area) area++;
      if (v.end > t) voices++;
    }
    if (frame >= L.perFrame || area >= L.perArea || voices >= (own ? L.voices - 2 : L.voices)) return false;
    list.push({ t, end: t + length, pos: pos.clone() });
    return true;
  }

  /**
   * A round landing on a surface near the listener. pos is the hit point.
   * opts: normal and dir (unit vectors; their angle sets the ricochet
   * chance), own (the listener fired it: their far impacts stay subtle),
   * weight for metal ('light' sheet and rails, 'medium', 'heavy' bodies),
   * ricochet (true or false to force or forbid one; the limits still hold).
   * Returns the number of layers started.
   */
  bulletImpact(pos, surface = 'concrete', { normal = null, dir = null, own = false, weight = 'medium', ricochet } = {}) {
    if (!this.running) return 0;
    if (!finite3(pos)) { this.stats.dropped++; return 0; }
    if (normal && !finite3(normal)) normal = null;
    if (dir && !finite3(dir)) dir = null;
    const name = SURFACE_ALIAS[surface] ?? (IMPACT_SURFACES[surface] ? surface : 'concrete');
    const s = IMPACT_SURFACES[name], p = spatial.impact;
    const d = pos.distanceTo(this.listener.pos);
    // Rounds fired by others carry the scene. Against those, the player's
    // own hits sit 2 dB lower within 3 m, 8 dB lower at 13 m, 12 dB at 22 m.
    const emphasis = own ? .8 / Math.sqrt(1 + (Math.max(0, d - 3) / 6) ** 2) : 1;
    const heard = emphasis * p.ref / (p.ref + p.rolloff * Math.max(0, d - p.ref));
    if (d > (own ? 30 : 45) || heard < .01) return 0;
    const t = this.ctx.currentTime;
    // Close detail (the strike's snap, chips, splinters, pings) is gone by 16 m.
    const near = 1 - THREE.MathUtils.smoothstep(d, 4, 16);
    const rnd = (a, b) => a + (b - a) * Math.random();
    const layers = [];
    const add = (buffer, gain, rate, delay = 0) => { if (buffer && gain > .002) layers.push([buffer, gain, rate, delay]); };
    const metal = name === 'metal' ? weight : null;
    if (s.bank) {
      const bank = metal ? METAL_BANKS[metal] ?? s.bank : s.bank;
      // Until the heavy bank loads, the medium one played lower stands in.
      const body = this._impactBuffer(bank) ?? (bank !== s.bank ? this._impactBuffer(s.bank) : null);
      const tone = metal === 'heavy' ? .85 : metal === 'light' ? 1.06 : 1;
      add(body, s.gain * (metal === 'heavy' ? 1.15 : 1), tone * rnd(...s.pitch));
    }
    if (s.crack) add(this._impactSynth('crack'), s.crack * .45 * (.4 + .6 * near), rnd(.85, 1.2));
    if (s.grit) add(this._impactSynth('grit'), s.grit * .5 * near * rnd(.7, 1.2), rnd(.9, 1.15), .003);
    if (s.puff) add(this._impactSynth('puff'), s.puff * .6 * (.5 + .5 * near), rnd(.85, 1.15));
    if (s.plop) add(this._impactSynth('plop'), s.plop * .6, rnd(.9, 1.2));
    if (s.splinter && near > 0) add(this._impactBuffer('splinter'), s.splinter * near, rnd(.9, 1.2), .002);
    // A thin or medium plate sometimes rings on: the twang of a hit on metal.
    if (s.ping && near > 0 && metal !== 'heavy' && Math.random() < (metal === 'light' ? .5 : .3)) {
      add(this._impactBuffer('ping'), s.ping * near * rnd(.6, 1), rnd(.85, 1.25) * (metal === 'light' ? 1.15 : .9), .004);
    }
    if (!layers.length) {
      this.impact(pos, surface);
      return 0;
    }
    const length = Math.max(...layers.map(([b, , r, delay]) => delay + b.duration / r));
    if (!this._impactGate(pos, t, own, Math.min(length, .6))) return 0;
    const at = normal ? _impactAt.copy(pos).addScaledVector(normal, .04) : pos;
    const out = this._out(at, emphasis, { kind: 'impact', duration: length, hrtf: d < 12 });
    if (!out) { this._impacts.pop(); return 0; }
    for (const [buffer, gain, rate, delay] of layers) this._impactLayer(buffer, rate, gain, out, t + delay);
    if (normal && dir && ricochet !== false && (s.rico || ricochet)) this._ricochet(at, normal, dir, s.rico ?? 0, own, d, t, ricochet);
    return layers.length;
  }

  // Off hard surfaces at a grazing angle a round may ricochet: a whine
  // that leaves along the reflection. One at a time per 0.2 s, two at most.
  _ricochet(pos, normal, dir, propensity, own, d, t, force = false) {
    const L = IMPACT_LIMITS;
    const dn = dir.dot(normal);
    if (!force && Math.random() >= ricochetChance(propensity, dn, own)) return false;
    if (d > (own ? 18 : 35)) return false;
    this._ricochets = this._ricochets.filter(end => end > t);
    if (this._ricochets.length >= L.ricochets || t - this._lastRicochet < L.ricochetGap) return false;
    const buffer = this._impactSynth('ricochet');
    if (!buffer) return false;
    const rate = .85 + .3 * Math.random(), duration = buffer.duration / rate, delay = .008 + .02 * Math.random();
    const away = _ricoDir.copy(dir).addScaledVector(normal, -2 * dn);
    away.x += (Math.random() - .5) * .7; away.y += Math.random() * .35; away.z += (Math.random() - .5) * .7;
    away.normalize();
    const to = away.multiplyScalar((40 + 30 * Math.random()) * duration).add(pos);
    const out = this._out(pos, own ? .3 : .5, {
      kind: 'impact', duration: delay + duration, ref: 2.5, rolloff: 1, reverb: .3, hrtf: d < 20, tier: TIER.mid,
      glide: { to, duration, delay },
    });
    if (!out) return false;
    this._impactLayer(buffer, rate, 1, out, t + delay);
    this._ricochets.push(t + delay + duration);
    this._lastRicochet = t;
    return true;
  }

  // Supersonic crack + whizz when a round passes near the listener.
  whiz(pos) {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const out = this._out(pos, 1.1, { reverb: 0.05, ref: 1 }); // ~7 dB up so a near miss reads over the impacts around it
    if (!out) return;
    const n = this._noiseSrc(t, 0.15, out);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(5000, t); bp.frequency.exponentialRampToValueAtTime(1200, t + 0.14);
    const g = ctx.createGain(); this._env(g, t, 0.01, 0.7, 0.13);
    n.connect(bp).connect(g).connect(out);
  }

  ui(type) {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const out = this._out(null, 1, { reverb: 0 });
    if (!out) return;
    const tone = (f, at, d, a, wave = 'sine') => {
      const o = ctx.createOscillator(); o.type = wave; o.frequency.value = f;
      const g = ctx.createGain(); this._env(g, t + at, 0.001, a, d);
      o.connect(g).connect(out); this._run(out, o, t + at, t + at + d + 0.05);
    };
    const smp = (name, volume, pitch = 1, pitchVar = 0.03, when = 0) => this.play(name, { volume, pitch, pitchVar, reverb: 0, when });
    // Hit confirms: a crisp sampled tick + a short synthetic "plink" body so it cuts through gunfire.
    if (type === 'hit') {
      if (!smp('ui_tick', 0.6, 1.15, 0.05)) tone(2600, 0, 0.05, 0.18, 'square');
      tone(1750, 0, 0.035, 0.07, 'triangle');
    } else if (type === 'headshot') {
      smp('ui_tick', 0.7, 1.35, 0.03);
      tone(4100, 0, 0.16, 0.09, 'sine'); tone(6150, 0.004, 0.12, 0.04, 'sine');
    } else if (type === 'kill') {
      // Heavy confirm: sub thud + metallic double chime (CoD-style "kill" tick).
      smp('kill_thud', 0.55, 0.85, 0.05);
      smp('ui_tick', 0.7, 0.9, 0.02);
      tone(1320, 0.0, 0.11, 0.12, 'triangle'); tone(1980, 0.055, 0.22, 0.1, 'triangle');
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
      const g = ctx.createGain(); this._env(g, t, 0.002, 0.45, 0.16); o.connect(g).connect(out); this._run(out, o, t, t + 0.25);
    } else if (type === 'headkill') {
      this.ui('kill');
      tone(4100, 0.0, 0.2, 0.08, 'sine'); tone(6150, 0.01, 0.16, 0.035, 'sine');
    } else if (type === 'shield') {
      // A hit on a spawn-protected enemy: a dull, damped knock, nothing like a confirm.
      tone(520, 0, 0.09, 0.1, 'triangle'); tone(780, 0.008, 0.07, 0.04, 'sine');
    } else if (type === 'medal') { if (!smp('ui_medal', 0.28, 1, 0.01)) tone(1600, 0, 0.12, 0.12, 'triangle'); }
    else if (type === 'streak') { if (!smp('ui_streak', 0.4, 1, 0)) tone(900, 0, 0.3, 0.15, 'triangle'); }
    else if (type === 'click') { if (!smp('ui_click', 0.5, 1, 0.04)) tone(1400, 0, 0.03, 0.1, 'square'); }
    else if (type === 'hover') { if (!smp('ui_hover', 0.18, 1, 0.06)) tone(900, 0, 0.02, 0.05); }
    else if (type === 'deploy') { smp('ui_deploy', 0.5, 1, 0); }
    else if (type === 'hurt') {
      const n = this._noiseSrc(t, 0.2, out);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400;
      const g = ctx.createGain(); this._env(g, t, 0.003, 0.9, 0.18);
      n.connect(lp).connect(g).connect(out);
    }
  }

  /** Low-health heartbeat (lub-dub). */
  heartbeat(vol = 1) {
    if (!this.running) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    const out = this._out(null, 0.5 * vol, { reverb: 0 });
    if (!out) return;
    for (const [off, f, a] of [[0, 62, 1], [0.16, 54, 0.7]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f * 1.6, t + off); o.frequency.exponentialRampToValueAtTime(f, t + off + 0.05);
      const g = ctx.createGain(); this._env(g, t + off, 0.008, a, 0.14);
      o.connect(g).connect(out); this._run(out, o, t + off, t + off + 0.25);
    }
  }

  explosion(pos) {
    if (!this.running) return;
    if (pos && !finite3(pos)) { this.stats.dropped++; return; }
    const ctx = this.ctx, t = ctx.currentTime + 0.001;
    // Sampled crunch + low-frequency boom, with the synth layer as a long tail.
    // Each layer rides a gain stage (BLAST): held down through the first
    // few hundred milliseconds, where the layers sum to some 17 dB over the
    // bus limiter's threshold, then eased back up for the body and tail.
    // The source takes the gain reduction the limiter used to apply.
    // Measured in Chrome (offline render, a blast at 6 m during full-auto
    // fire): the bus limiter's reduction peaked at 15 dB and stayed past
    // 10 dB for 0.76 s, ducking every other sound; staged, it peaks at
    // 10 dB and never stays past it, while the blast itself is within 1 dB
    // over its first 1.5 s.
    const stage = src => src && this._stage(src._voice?.out, t);
    stage(this.play('expl_crunch', { pos, volume: 1.6, pitch: 0.8, pitchVar: 0.08, reverb: 0.7, ref: 12, rolloff: 0.6, tier: TIER.local }));
    stage(this.play('expl_low', { pos, volume: 1.8, pitch: 0.9, pitchVar: 0.05, reverb: 0.5, ref: 14, rolloff: 0.5, tier: TIER.local }));
    const out = this._out(pos, this.has('expl_crunch') ? 1.1 : 2.2, { reverb: 0.8, ref: 10, rolloff: 0.7, duration: 1.85, tier: TIER.local });
    this._stage(out, t);
    if (!out) return;
    const n = this._noiseSrc(t, 1.8, out);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6000, t); lp.frequency.exponentialRampToValueAtTime(120, t + 1.6);
    const g = ctx.createGain(); this._env(g, t, 0.003, 1.8, 1.6);
    n.connect(lp).connect(g).connect(out);
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(25, t + 0.8);
    const g2 = ctx.createGain(); this._env(g2, t, 0.004, 2.0, 0.9);
    o.connect(g2).connect(out); this._run(out, o, t, t + 1);
  }

  // The explosion's gain stage on a voice's output gain (see BLAST).
  _stage(out, t) {
    const g = out?.gain;
    if (!g) return;
    const v = g.value;
    g.setValueAtTime(v * BLAST.peak, t);
    g.setValueAtTime(v * BLAST.peak, t + BLAST.hold);
    g.linearRampToValueAtTime(v * BLAST.body, t + BLAST.hold + BLAST.release);
  }

  // Low ambient bed: distant wind.
  ambient() {
    const ctx = this.ctx;
    const n = ctx.createBufferSource(); n.buffer = this._noise; n.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const g = ctx.createGain(); g.gain.value = 0.05;
    this.windGain = g.gain;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lg = ctx.createGain(); lg.gain.value = 160;
    lfo.connect(lg).connect(lp.frequency);
    n.connect(lp).connect(g).connect(this.muffleLP);
    n.start(); lfo.start();
  }

  // A contained exception: counted, logged once per entry point, never rethrown.
  _fault(where, error, fallback) {
    this.stats.faults++;
    if (!this._faultsLogged.has(where) && this._faultsLogged.size < 16) {
      this._faultsLogged.add(where);
      console.warn(`audio: ${where} failed; the sound was skipped`, error);
    }
    return fallback;
  }
}

// Gain stage of every explosion layer, against the bus limiter (see
// explosion()): peak gain through the transient, held for `hold` seconds,
// then a ramp over `release` seconds to the gain of the body and tail.
export const BLAST = { peak: .45, hold: .25, release: .9, body: 1 };

// Entry points the game calls every frame or on every event. One exception
// inside a sound (a stale node, a browser quirk) must cost that sound and
// nothing else: never the frame, which the game's recovery treats as fatal
// after three in a row. Value: what the call returns when it fails.
const GUARDED = {
  init: undefined, setMuffle: undefined, concussion: undefined, setVolume: undefined, updateListener: undefined,
  play: null, pausePendingActions: undefined, updatePendingActions: undefined, cancelPendingActions: undefined,
  shot: undefined, gunshot: undefined, click: undefined, footstep: undefined, impact: undefined, bulletImpact: 0,
  whiz: undefined, ui: undefined, heartbeat: undefined, explosion: undefined, fadeOut: false, adopt: false, track: undefined,
};
for (const [name, fallback] of Object.entries(GUARDED)) {
  const fn = Audio.prototype[name];
  Object.defineProperty(Audio.prototype, name, {
    configurable: true, writable: true,
    value: { [name](...args) {
      try { return fn.apply(this, args); } catch (e) { return this._fault(name, e, fallback); }
    } }[name],
  });
}
