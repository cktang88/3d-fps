import * as THREE from 'three';

// Procedurally generated effect textures (canvas based), so effects have no external deps.

const canvas = (w, h = w) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
};

// Value-noise fbm for organic shapes.
function makeNoise(seed = 1) {
  const p = new Uint8Array(512);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (rnd() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const fade = (t) => t * t * (3 - 2 * t);
  const n2 = (x, y) => {
    const xi = Math.floor(x) & 255, yi = Math.floor(y) & 255, xf = x - Math.floor(x), yf = y - Math.floor(y);
    const a = p[p[xi] + yi] / 255, b = p[p[xi + 1] + yi] / 255, c = p[p[xi] + yi + 1] / 255, d = p[p[xi + 1] + yi + 1] / 255;
    const u = fade(xf), v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  return (x, y, oct = 4) => {
    let f = 0, amp = 0.5, fr = 1;
    for (let i = 0; i < oct; i++) { f += amp * n2(x * fr, y * fr); amp *= 0.5; fr *= 2; }
    return f;
  };
}

const tex = (c, srgb = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
};

/** Bake a linear RGBA texture once for both scenes. Split radiance across RGB
 * and alpha to keep the dim fringes smooth after 8-bit quantisation. */
function flashTexture(width, height, sample) {
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const heat = Math.min(1, Math.max(0, sample(x + 0.5, y + 0.5)));
    // Hot white folds fade through straw and amber into a very soft copper veil.
    const k = Math.sqrt(heat);
    pixels[i++] = Math.round(255 * k);
    pixels[i++] = Math.round(k * (29 + 216 * k));
    pixels[i++] = Math.round(k * (4 + 217 * heat * heat));
    pixels[i++] = Math.round(255 * k);
  }
  const t = new THREE.DataTexture(pixels, width, height);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

let flashAtlas, flashSide;

/** Four distinct turbulent plumes. Sample the noise along diverging flow lines so
 * the finer filaments follow the core, with no regular spokes or radial outline. */
export function muzzleFlashAtlas() {
  if (flashAtlas) return flashAtlas;
  const size = 192, noise = makeNoise(41);
  flashAtlas = flashTexture(2 * size, 2 * size, (u, v) => {
    const seed = 23 * (Math.floor(u / size) + 2 * Math.floor(v / size));
    const x = (u % size) * 2 / size - 1, y = (v % size) * 2 / size - 1;
    const r = Math.sqrt(x * x + y * y);
    if (r >= 0.97) return 0;
    const eddy = noise(5 * x + seed, 5 * y + 6.7, 5) - 0.48;
    const flow = 4 / (0.13 + r);
    const jet = noise(x * flow + seed - y * eddy, y * flow + 9 + x * eddy, 4);
    const curl = noise(x * 13 + seed + eddy, y * 13 - eddy, 3);
    const plume = Math.max(0, 1.75 * jet + 0.70 * eddy + curl * 0.5 - 0.54);
    const d = r / (0.115 + 0.30 * plume * plume);
    const core = Math.exp(-r * r * 55) * (0.64 + 1.1 * eddy);
    const tongues = Math.exp(-d * d - r * 1.8) * (0.20 + curl * 0.94);
    const filament = Math.max(0, noise(x * flow * 3, y * flow * 3 + seed, 3) - 0.56);
    const sparks = 7 * filament * filament * Math.exp(-2.8 * r) * (0.08 + plume * plume);
    const halo = 0.065 * Math.exp(-r * 4.3);
    return (core + tongues + sparks + halo) * Math.min(1, (0.97 - r) * 4);
  });
  return flashAtlas;
}

/** Longitudinal billow. The flow broadens and breaks up as it travels. */
export function muzzleSideTex() {
  if (flashSide) return flashSide;
  const noise = makeNoise(28);
  flashSide = flashTexture(256, 128, (u, v) => {
    const x = (u - 0.5) / 255, y = (v - 0.5) * 2 / 127 - 1;
    const eddy = noise(x * 6, y * 3 + 3.5, 5) - 0.48;
    const flow = y / (0.105 + 0.44 * x) + 1.6 * eddy;
    const curl = noise(11 * x + eddy, flow * 5 + 6, 4);
    const d = flow / Math.max(0.1, 0.45 + curl + eddy);
    const hot = Math.exp(-d * d - 4.4 * x) * (0.6 + curl * 1.6);
    const haze = 0.12 * Math.exp(-flow * flow * 0.5 - 2 * x);
    return (hot + haze) * Math.min(1, x * 48, (1 - x) * 3, (1 - Math.abs(y)) * 6);
  });
  return flashSide;
}

/** 4x4 atlas of smoke puffs (alpha). */
export function smokeAtlas() {
  const S = 128, N = 4, [c, g] = canvas(S * N);
  const img = g.createImageData(S * N, S * N);
  for (let k = 0; k < N * N; k++) {
    const noise = makeNoise(k + 3);
    const ox = (k % N) * S, oy = Math.floor(k / N) * S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
      const r = Math.sqrt(dx * dx + dy * dy);
      const n = noise(x / 22 + k * 7, y / 22, 5);
      let a = Math.max(0, 1 - r * (1.05 + (0.6 - n) * 0.9));
      a = Math.pow(a, 1.4) * (0.55 + n * 0.8);
      const shade = 200 + n * 55;
      const i = ((oy + y) * S * N + ox + x) * 4;
      img.data[i] = shade; img.data[i + 1] = shade; img.data[i + 2] = shade;
      img.data[i + 3] = Math.min(255, a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

/** Soft glow dot (sparks, tracers, lights). */
export function glowTex() {
  const S = 64, [c, g] = canvas(S);
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  rg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return tex(c);
}

/** Tracer streak: bright core, soft edges, fading tail (u along length). */
export function tracerTex() {
  const W = 256, H = 32, [c, g] = canvas(W, H);
  const lg = g.createLinearGradient(0, 0, W, 0);
  lg.addColorStop(0, 'rgba(255,255,255,0)');
  lg.addColorStop(0.7, 'rgba(255,255,255,0.6)');
  lg.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = lg; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'destination-in';
  const vg = g.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(0.5, 'rgba(0,0,0,1)'); vg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = vg; g.fillRect(0, 0, W, H);
  return tex(c);
}

/**
 * Bullet strike decal atlas (2x2 variants) + matching normal map, per kind.
 * Each tile is a height field, colour and coverage, normals by central
 * differences. Drawn from photographs of struck surfaces:
 *  - concrete: a dark hole in a shadowed crater, a pale fractured ring of
 *    fresh, lighter material where the face spalled, hairline cracks and a
 *    faint pale dust halo (no soot: rounds do not burn concrete).
 *  - metal: tiles 0-1 dent (heavy plate): a grey lead smear in a bright
 *    bare-metal crater, paint chipped off round it; tiles 2-3 punched hole
 *    (sheet): a dark hole with bright torn petals and flaked paint.
 *  - wood: a dark hole, torn pale fibres along the grain, splinter strips.
 *  - dirt: a small dark divot of damp soil with scattered crumbs.
 */
export function bulletHoleTextures(kind = 'concrete') {
  const S = 128, N = 2, W = S * N;
  const height = new Float32Array(W * W);
  const alpha = new Float32Array(W * W);
  const color = new Float32Array(W * W);
  const seedBase = kind === 'metal' ? 50 : kind === 'wood' ? 90 : kind === 'dirt' ? 130 : 7;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let k = 0; k < 4; k++) {
    const noise = makeNoise(k * 11 + seedBase), fine = makeNoise(k * 17 + seedBase + 3);
    const ox = (k % N) * S, oy = Math.floor(k / N) * S;
    const cracks = [];
    const nc = kind === 'concrete' ? 5 + k : kind === 'wood' ? 3 : 0;
    for (let i = 0; i < nc; i++) cracks.push({ a: Math.random() * Math.PI * 2, len: 0.5 + Math.random() * 0.4, w: 0.02 + Math.random() * 0.025 });
    const hole = kind === 'metal' && k >= 2;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
      const r = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx);
      const n = noise(x / 9, y / 9, 4), f = fine(x / 3.5, y / 3.5, 3);
      // Jagged edges: the radius each zone ends at wanders with angle.
      const jag = noise(Math.cos(ang) * 2.2 + 5, Math.sin(ang) * 2.2 + 5, 3) - 0.5;
      let h = 0, a = 0, col = 1;
      if (kind === 'concrete') {
        const r0 = 0.11 + n * 0.04, r1 = 0.3 + jag * 0.16 + n * 0.05, r2 = r1 + 0.16 + jag * 0.12;
        if (r < r0) { h = -1; a = 1; col = 0.05; }
        else if (r < r1) {
          const t = (r - r0) / (r1 - r0);
          h = -0.85 * (1 - t) + (f - 0.5) * 0.5;
          a = 1; col = 0.32 + 0.45 * t + (f - 0.5) * 0.25;
        } else if (r < r2) {
          // Fractured flakes of the pale fresh face, some still in place.
          const t = (r - r1) / (r2 - r1);
          const flake = f > 0.42 + 0.3 * t ? 1 : 0.35;
          h = -0.25 * (1 - t) * flake + (f - 0.5) * 0.3;
          a = (0.95 - 0.45 * t) * flake; col = 1.32 + (n - 0.5) * 0.2;
        }
        // Faint pale dust halo.
        const halo = Math.max(0, 1 - r / 0.95) * 0.3 * (0.5 + n);
        if (a < halo) { a = halo; col = Math.max(col, 1.1); }
      } else if (kind === 'metal' && !hole) {
        const r0 = 0.1 + n * 0.03, r1 = 0.26 + jag * 0.06, r2 = 0.44 + jag * 0.18;
        if (r < r0) { h = -0.8; a = 1; col = 0.32 + f * 0.12; }
        else if (r < r1) {
          const t = (r - r0) / (r1 - r0);
          h = -0.8 * (1 - t) + 0.6 * Math.exp(-((t - 0.85) ** 2) * 40);
          a = 1; col = 0.75 + 0.3 * t + (f - 0.5) * 0.15;
        } else if (r < r2) {
          const t = (r - r1) / (r2 - r1);
          const fleck = f > 0.35 + 0.45 * t ? 1 : 0;
          a = fleck * (1 - 0.4 * t); col = 1.0; h = 0.05 * fleck;
        }
        const smear = Math.max(0, 1 - r / 0.62) * 0.22 * (0.6 + n * 0.8);
        if (a < smear) { a = smear; col = 0.25; }
      } else if (kind === 'metal') {
        const r0 = 0.15 + jag * 0.04, r1 = 0.26 + jag * 0.1 + Math.max(0, Math.sin(ang * 5 + k) * 0.05), r2 = 0.42 + jag * 0.16;
        if (r < r0) { h = -1; a = 1; col = 0.02; }
        else if (r < r1) {
          // Torn petals pushed out of the sheet, bright where the paint tore off.
          const t = (r - r0) / (r1 - r0);
          h = 0.7 * (1 - t) + (f - 0.5) * 0.3; a = 1; col = 0.95 - 0.25 * t * f;
        } else if (r < r2) {
          const t = (r - r1) / (r2 - r1);
          const fleck = f > 0.4 + 0.4 * t ? 1 : 0;
          a = fleck * (0.9 - 0.4 * t); col = 1.0; h = 0.04 * fleck;
        }
        const wipe = Math.max(0, 1 - r / 0.55) * 0.3 * (0.6 + n * 0.8);
        if (a < wipe) { a = wipe; col = 0.18; }
      } else if (kind === 'wood') {
        // Fibres run along x: stretch the noise across the grain.
        const grain = fine(x / 2.2, y / 11, 3), ex = Math.abs(dx) * 0.7, rr = Math.sqrt(ex * ex + dy * dy);
        const r0 = 0.12 + n * 0.04, r1 = 0.34 + jag * 0.14;
        if (r < r0) { h = -1; a = 1; col = 0.07; }
        else if (rr < r1) {
          const t = Math.min(1, (rr - r0 * 0.7) / (r1 - r0 * 0.7));
          const torn = grain > 0.3 + 0.35 * t ? 1 : 0.4;
          h = (grain - 0.5) * 0.8 - 0.4 * (1 - t); a = torn * (1 - 0.3 * t); col = 0.8 + 0.35 * grain;
        }
        // Splinter strips lifting along the grain.
        const strip = Math.abs(dy) < 0.05 + 0.04 * grain && Math.abs(dx) < 0.55 + 0.3 * n && grain > 0.55;
        if (strip && a < 0.9) { a = 0.9; col = 1.05; h = 0.3; }
        const dust = Math.max(0, 1 - r / 0.7) * 0.25 * (0.5 + n);
        if (a < dust) { a = dust; col = 0.85; }
      } else {
        // Dirt: a soft, damp divot and crumbs thrown round it.
        const r1 = 0.36 + jag * 0.18;
        const core = 1 - smooth(r1 * 0.6, r1 + 0.18, r);
        h = -0.7 * (1 - smooth(0, r1, r)) + (f - 0.5) * 0.4;
        a = core * (0.75 + 0.25 * n); col = 0.42 + 0.25 * f;
        if (r < 0.12 + n * 0.05) { col = 0.22; a = 0.95; }
        const crumb = r < 0.95 && f > 0.78 && n > 0.45;
        if (crumb && a < 0.85) { a = 0.85; col = 0.5; h = 0.3; }
      }
      for (const cr of cracks) {
        let d = Math.abs(((ang - cr.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        d += (n - 0.5) * 0.12;
        if (r < cr.len && d < cr.w * (1 - r / cr.len)) { h = Math.min(h, -0.35); a = Math.max(a, 0.85 * (1 - r / cr.len)); col = Math.min(col, kind === 'wood' ? 0.3 : 0.2); }
      }
      // Fade every tile to nothing at its edge so mips and spins never show a square.
      a *= 1 - smooth(0.88, 1, r);
      const i = (oy + y) * W + ox + x;
      height[i] = h; alpha[i] = a; color[i] = col;
    }
  }
  const [c, g] = canvas(W), [cn, gn] = canvas(W);
  const img = g.createImageData(W, W), imn = gn.createImageData(W, W);
  const tint = { metal: [196, 196, 200], wood: [208, 172, 124], dirt: [108, 86, 64], concrete: [168, 164, 156] }[kind] ?? [168, 164, 156];
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const v = color[i];
    img.data[i * 4] = Math.min(255, tint[0] * v); img.data[i * 4 + 1] = Math.min(255, tint[1] * v); img.data[i * 4 + 2] = Math.min(255, tint[2] * v);
    img.data[i * 4 + 3] = alpha[i] * 255;
    const hx = (height[y * W + Math.min(W - 1, x + 1)] - height[y * W + Math.max(0, x - 1)]) * 2.5;
    const hy = (height[Math.min(W - 1, y + 1) * W + x] - height[Math.max(0, y - 1) * W + x]) * 2.5;
    const len = Math.sqrt(hx * hx + hy * hy + 1);
    imn.data[i * 4] = ((-hx / len) * 0.5 + 0.5) * 255;
    imn.data[i * 4 + 1] = ((hy / len) * 0.5 + 0.5) * 255;
    imn.data[i * 4 + 2] = ((1 / len) * 0.5 + 0.5) * 255;
    imn.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0); gn.putImageData(imn, 0, 0);
  return { map: tex(c), normal: tex(cn, false) };
}

export function bloodTex() {
  const S = 256, [c, g] = canvas(S);
  const noise = makeNoise(42);
  const img = g.createImageData(S, S);
  const blobs = [];
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, d = Math.random() * 0.6;
    blobs.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.04 + Math.random() * (0.25 - d * 0.25) });
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
    let f = 0;
    for (const b of blobs) { const d = Math.hypot(dx - b.x, dy - b.y); f = Math.max(f, 1 - d / b.r); }
    const n = noise(x / 12, y / 12, 4);
    const a = f > 0 ? Math.min(1, f * 3 + n * 0.3) : 0;
    const i = (y * S + x) * 4;
    img.data[i] = 90 + n * 40; img.data[i + 1] = 6; img.data[i + 2] = 8; img.data[i + 3] = a * 235;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

/**
 * Blast scorch: a frag grenade leaves a dark grey soot star rather than a
 * burnt disc: radial streaks thrown out by the gas, an uneven outer edge,
 * a dusty, half-cleared centre and fragment pocks scattered through it.
 */
export function scorchTex() {
  const S = 256, [c, g] = canvas(S);
  const noise = makeNoise(5), fine = makeNoise(23);
  const img = g.createImageData(S, S);
  const pocks = [];
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, d = 0.12 + Math.pow(Math.random(), 0.7) * 0.8;
    pocks.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.006 + Math.random() * 0.014 });
  }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (x - S / 2) / (S / 2), dy = (y - S / 2) / (S / 2);
    const r = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx);
    const n = noise(x / 16, y / 16, 5), f = fine(x / 5, y / 5, 3);
    // Streaks: angular noise sampled on a circle, sharpened.
    const streak = noise(Math.cos(ang) * 6 + 11, Math.sin(ang) * 6 + 11, 3);
    const reach = 0.55 + 0.45 * Math.pow(streak, 1.5) + (n - 0.5) * 0.25;
    let a = Math.max(0, 1 - r / reach);
    a = Math.pow(a, 0.75) * (0.75 + 0.35 * n);
    // The gas scours the middle: a little less soot, more grey dust.
    const centre = Math.max(0, 1 - r / 0.18);
    a *= 1 - 0.3 * centre;
    let shade = 14 + 22 * centre + 14 * f;
    for (const p of pocks) {
      const d = Math.hypot(dx - p.x, dy - p.y);
      if (d < p.r) { a = Math.max(a, 0.92); shade = 8; }
      else if (d < p.r * 2.2) { a = Math.max(a, 0.4); shade = Math.min(shade, 16); }
    }
    a *= 1 - Math.min(1, Math.max(0, (r - 0.86) / 0.14));
    const i = (y * S + x) * 4;
    img.data[i] = shade + 3; img.data[i + 1] = shade + 1; img.data[i + 2] = shade; img.data[i + 3] = Math.min(1, a) * 235;
  }
  g.putImageData(img, 0, 0);
  return tex(c);
}

/** Lens / scope dirt + reticle textures. */
export function reticleTex(type = 'dot', color = '#ff2a1a') {
  const S = 256, [c, g] = canvas(S);
  g.translate(S / 2, S / 2);
  g.fillStyle = color; g.strokeStyle = color;
  g.shadowColor = color; g.shadowBlur = 8;
  if (type === 'dot') {
    g.shadowBlur = 12;
    g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill();
    g.shadowBlur = 3; g.fillStyle = '#ffb099';
    g.beginPath(); g.arc(0, 0, 7, 0, Math.PI * 2); g.fill();
  } else if (type === 'holo') {
    // Two open arcs and a short lower accent frame a compact centre.
    // Keep the strokes wide enough to survive the smallest render scale.
    g.shadowBlur = 5;
    g.lineWidth = 8; g.lineCap = 'round';
    for (const a of [0, Math.PI]) {
      g.beginPath(); g.arc(0, 0, 56, a - 0.93, a + 0.93); g.stroke();
    }
    g.beginPath(); g.arc(0, 0, 56, 1.39, 1.75); g.stroke();
    g.beginPath(); g.arc(0, 0, 8, 0, Math.PI * 2); g.fill();
  } else if (type === 'chevron') {
    g.lineWidth = 6;
    g.beginPath(); g.moveTo(-20, 20); g.lineTo(0, 0); g.lineTo(20, 20); g.stroke();
    g.fillRect(-2, 26, 4, 70);
  }
  return tex(c);
}

/** Generic tileable noise texture for grime / variation. */
export function grimeTex(size = 256, seed = 9) {
  const [c, g] = canvas(size);
  const noise = makeNoise(seed);
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    // Tileable by sampling torus-ish: blend 4 offsets.
    const fx = x / size, fy = y / size;
    const s = (u, v) => noise(u * 8, v * 8, 5);
    const n = s(fx, fy) * (1 - fx) * (1 - fy) + s(fx + 1, fy) * fx * (1 - fy) + s(fx, fy + 1) * (1 - fx) * fy + s(fx + 1, fy + 1) * fx * fy;
    const v = Math.max(0, Math.min(255, n * 255));
    const i = (y * size + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = tex(c, false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export { makeNoise };
