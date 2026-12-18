// Procedural audio buffers, baked once at load: impact layers, the space
// impulse responses and the ambience's brown noise. Pure functions of the
// sample rate (no Web Audio, no three.js), so they run in a worker
// (AudioBakeWorker.js) or, where workers are unavailable, in short slices
// on the main thread. Never on the hot path of a shot or an impact.

// Deterministic noise for the baked layers.
export function seeded(seed) {
  return () => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 1073741823.5 - 1;
}

// RBJ band-pass (constant 0 dB peak) as a per-sample function. tune()
// moves the centre without resetting the filter's state.
function bandPass(f, q, sr) {
  let b0, b2, a1, a2, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const step = x => {
    const y = b0 * x + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
  step.tune = f => {
    const w = 2 * Math.PI * Math.min(f, sr * .45) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    b0 = al / a0; b2 = -al / a0; a1 = -2 * Math.cos(w) / a0; a2 = (1 - al) / a0;
  };
  step.tune(f);
  return step;
}

function normalizePeak(d, peak = .9) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m;
  return d;
}

// Short decaying bursts of band-passed noise: chips, grit, soil.
function grains(d, sr, rnd, { count, mean, end, lo, hi, q = 3, len = [.0004, .0025], decay = .15, amp = 1 }) {
  for (let k = 0; k < count; k++) {
    const at = Math.min(end, .004 + -mean * Math.log(1 - (rnd() + 1) * .4999));
    const f = lo * (hi / lo) ** ((rnd() + 1) / 2), bp = bandPass(f, q, sr);
    const n = Math.round(sr * (len[0] + (len[1] - len[0]) * (rnd() + 1) / 2));
    const a = amp * (.3 + .35 * (rnd() + 1)) * Math.exp(-at / decay);
    const i0 = Math.round(at * sr);
    for (let i = 0; i < n * 3 && i0 + i < d.length; i++) {
      const e = i < n ? Math.sin(Math.PI * i / n) : 0;
      d[i0 + i] += a * bp(rnd() * e) * 3;
    }
  }
}

// The procedural impact layers, one function per kind: (data, sampleRate, rnd).
export const IMPACT_SYNTH = {
  // The strike itself: a bright, very short snap over a small low knock.
  crack: { variants: 6, seconds: .07, make(d, sr, rnd) {
    const knock = 150 + 120 * (rnd() + 1) / 2, mid = bandPass(1100 + 900 * (rnd() + 1) / 2, 1.4, sr);
    const tau = .0008 + .0007 * (rnd() + 1) / 2;
    let prev = 0, ph = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, n = rnd();
      const snap = (n - prev) * Math.exp(-t / tau) * Math.min(1, t / .00015);
      prev = n;
      ph += 2 * Math.PI * knock * (1 + 1.5 * Math.exp(-t / .004)) / sr;
      d[i] = .9 * snap + .55 * mid(n) * Math.exp(-t / .006) + .45 * Math.sin(ph) * Math.exp(-t / .012) * Math.min(1, t / .0008);
    }
  } },
  // Chips and grit off masonry: a dense spray, a few bigger pieces, dust.
  grit: { variants: 6, seconds: .45, make(d, sr, rnd) {
    grains(d, sr, rnd, { count: 22 + Math.round(8 * (rnd() + 1)), mean: .045, end: .38, lo: 1800, hi: 7000, decay: .12 });
    grains(d, sr, rnd, { count: 3 + Math.round(1.5 * (rnd() + 1)), mean: .09, end: .36, lo: 700, hi: 1800, q: 5, len: [.002, .004], decay: .25, amp: .8 });
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      lp += .35 * (rnd() - lp);
      d[i] += .18 * lp * Math.exp(-t / .07) * Math.min(1, t / .004);
    }
  } },
  // Dirt: a dull thump, a puff of soil, a little falling patter.
  puff: { variants: 4, seconds: .5, make(d, sr, rnd) {
    const f0 = 85 + 30 * (rnd() + 1) / 2;
    let ph = 0, a = 0, b = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      ph += 2 * Math.PI * f0 * (.55 + .9 * Math.exp(-t / .03)) / sr;
      a += .12 * (rnd() - a); b += .12 * (a - b);
      d[i] = Math.sin(ph) * Math.exp(-t / .035) * Math.min(1, t / .002) + 2.6 * b * Math.exp(-t / .07) * Math.min(1, t / .004);
    }
    grains(d, sr, rnd, { count: 10 + Math.round(4 * (rnd() + 1)), mean: .12, end: .45, lo: 600, hi: 2600, decay: .25, amp: .25 });
  } },
  // Water: a bubble that rises in pitch, a splash and late droplets.
  plop: { variants: 3, seconds: .45, make(d, sr, rnd) {
    const f0 = 380 + 160 * (rnd() + 1) / 2;
    let ph = 0, lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      ph += 2 * Math.PI * f0 * (1 + 2 * (1 - Math.exp(-t / .02))) / sr;
      lp += .3 * (rnd() - lp);
      d[i] = .8 * Math.sin(ph) * Math.exp(-t / .03) * Math.min(1, t / .002) + .9 * lp * Math.exp(-t / .09) * Math.min(1, t / .006);
    }
    grains(d, sr, rnd, { count: 6, mean: .1, end: .4, lo: 1500, hi: 4500, q: 8, len: [.003, .008], decay: .3, amp: .35 });
  } },
  // Ricochet: a tumbling fragment's whine, falling in pitch as it leaves.
  ricochet: { variants: 8, seconds: .9, make(d, sr, rnd) {
    const u = () => (rnd() + 1) / 2;
    const T = .35 + .5 * u(), f0 = 2600 + 2600 * u(), f1 = f0 * (.3 + .25 * u());
    const tf = T * (.35 + .3 * u()), am = 18 + 40 * u(), depth = .3 + .45 * u(), ratio = 2.05 + .5 * u();
    const amPh = 6.28 * u(), q = 9 + 8 * u(), vib = 9 + 9 * u();
    const n = Math.min(d.length, Math.round(T * sr));
    const bp = bandPass(f0, q, sr);
    let p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, f = f1 + (f0 - f1) * Math.exp(-t / tf);
      // Keep the narrow noise band on the whine as it falls.
      if (i % 32 === 0) bp.tune(f);
      // A slight warble as the fragment spins, on a whistle and its rasp.
      const fv = f * (1 + .012 * Math.sin(2 * Math.PI * vib * t));
      p1 += 2 * Math.PI * fv / sr; p2 += 2 * Math.PI * fv * ratio / sr;
      const tumble = 1 - depth * (.5 + .5 * Math.sin(2 * Math.PI * am * t + amPh));
      const env = Math.min(1, t / .006) * Math.exp(-t / (T * .4)) * Math.min(1, (n - i) / (.15 * n));
      d[i] = env * tumble * (.55 * Math.sin(p1) + .12 * Math.sin(p2) + 2.6 * bp(rnd()));
    }
  } },
};

/**
 * The variants of one impact layer, one at a time so that a main-thread
 * fallback can bake between frames. Each is peak-normalised and trimmed
 * of its silent tail. The seed depends only on the kind, so every bake
 * (worker, main thread, any session) gives the same takes.
 */
export function* impactVariants(kind, sr) {
  const spec = IMPACT_SYNTH[kind];
  if (!spec) return;
  const rnd = seeded(1 + [...kind].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % 99991);
  for (let v = 0; v < spec.variants; v++) {
    const d = new Float32Array(Math.round(spec.seconds * sr));
    spec.make(d, sr, rnd);
    normalizePeak(d);
    let end = d.length;
    while (end > 1 && Math.abs(d[end - 1]) < 1e-4) end--;
    yield end === d.length ? d : d.slice(0, end);
  }
}

/**
 * Impulse response of the listener's space, [left, right]. Seeded so every
 * session hears the same space. Unit energy per channel: the bus gains set
 * the level (the convolver's normalize is off).
 */
export function spaceIR(kind, sr) {
  const room = kind === 'room';
  const len = Math.max(2, Math.round(sr * (room ? .8 : 2.8)));
  const d = new Float32Array(len);
  const rnd = seeded(room ? 1013 : 7919);
  let lp = 0;
  if (room) {
    // Dense reflections from 2 ms, a 0.55 s decay that darkens as it goes.
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      lp += (.2 + .75 * Math.exp(-t / .05)) * (rnd() - lp);
      d[i] = lp * Math.exp(-6.9 * t / .55) * Math.min(1, t / .002);
    }
    for (let n = 0; n < 12; n++) {
      const i = Math.round(sr * (.0025 + .03 * (n / 12) ** 1.5 + .0015 * (rnd() + 1)));
      if (i < len) d[i] += (rnd() < 0 ? -1 : 1) * .8 * (1 - n / 16);
    }
  } else {
    // Outdoors: the ground bounce lives in the dry sound. Then come a
    // few late echoes off far facades and terrain, on a long tail that
    // loses its highs: the roll after a shot in a valley or a street.
    for (let i = 0; i < len; i++) {
      const t = i / sr, u = Math.max(0, t - .035);
      lp += Math.max(.035, .5 * Math.exp(-t / .35)) * (rnd() - lp);
      d[i] = lp * Math.min(1, u / .15) * Math.exp(-6.9 * u / 2.5);
    }
    for (let n = 0; n < 9; n++) {
      const at = .09 + 1.5 * ((n + .5 + .35 * rnd()) / 9) ** 1.6, a = .5 * Math.exp(-at / .9);
      const i0 = Math.round(at * sr), w = Math.round(sr * (.008 + .012 * at));
      let e = 0;
      for (let k = 0; k < w && i0 + k < len; k++) {
        e += (.25 - .2 * Math.min(1, at)) * (rnd() - e);
        d[i0 + k] += a * e * 4 * Math.sin(Math.PI * k / w);
      }
    }
  }
  // The right channel is the left through three all-pass stages: the same
  // spectrum and decay, so a centred source stays centred, yet decorrelated.
  const r = d.slice();
  for (const [ms, g] of [[4.1, .6], [6.7, -.55], [11.3, .5]]) {
    const k = Math.max(1, Math.round(sr * ms / 1000)), x = r.slice();
    for (let i = 0; i < len; i++) r[i] = -g * x[i] + (i >= k ? x[i - k] + g * r[i - k] : 0);
  }
  for (const c of [d, r]) {
    let energy = 0;
    for (let i = 0; i < len; i++) energy += c[i] * c[i];
    const scale = 1 / Math.sqrt(energy || 1);
    for (let i = 0; i < len; i++) c[i] *= scale;
  }
  return [d, r];
}

/**
 * Brown-ish noise (leaky integrated white) for rumbles, made to loop
 * seamlessly: the last 50 ms crossfade into the start, so a looping source
 * has no step (a thump through the low-pass) at its loop point.
 */
export function brownNoise(seconds, sr, seed = 4243) {
  const fade = Math.max(1, Math.round(sr * .05));
  const len = Math.max(fade * 2, Math.round(sr * seconds));
  const raw = new Float32Array(len + fade), rnd = seeded(seed);
  let last = 0;
  for (let i = 0; i < raw.length; i++) { last = (last + 0.02 * rnd()) / 1.02; raw[i] = last * 3.5; }
  const d = raw.slice(0, len);
  // Equal-power blend of the overhang (what would follow the end) into the
  // head, so sample len-1 runs straight on into sample 0.
  for (let i = 0; i < fade; i++) {
    const w = (i + .5) / fade;
    d[i] = raw[i] * Math.sin(w * Math.PI / 2) + raw[len + i] * Math.cos(w * Math.PI / 2);
  }
  return d;
}

/** One bake job: { type: 'impact' | 'space' | 'brown', kind, seconds }. Returns its channels. */
export function bake(job, sr) {
  if (job.type === 'impact') return [...impactVariants(job.kind, sr)];
  if (job.type === 'space') return spaceIR(job.kind, sr);
  if (job.type === 'brown') return [brownNoise(job.seconds ?? 9, sr)];
  return [];
}
