import { runNow } from '../core/TaskBudget.js';
import { makeNoise, smokePixels, flashFrontPixels, flashSidePixels,
  bloodPixels, scorchPixels, impactPixels } from './EffectPixels.js';
import * as THREE from 'three';

// Procedurally generated effect textures (canvas based), so effects have no external deps.

const canvas = (w, h = w) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
};

const tex = (c, srgb = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  t.needsUpdate = true;
  return t;
};

function paint(bytes, width, srgb = true) {
  const [c, g] = canvas(width);
  const img = g.createImageData(width, width);
  img.data.set(bytes);
  g.putImageData(img, 0, 0);
  return tex(c, srgb);
}

export function linearAtlas(bytes, width, height = width) {
  const t = new THREE.DataTexture(bytes, width, height);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// One immutable texture per sheet. Depot's background fires, distant
// battle and combat effects all sample the same smoke.
let flashAtlas, flashSide, smoke;

export function muzzleFlashAtlas(bytes) {
  return flashAtlas ??= linearAtlas(bytes ?? runNow(flashFrontPixels()), 384);
}

export function muzzleSideTex(bytes) {
  return flashSide ??= linearAtlas(bytes ?? runNow(flashSidePixels()), 256, 128);
}

export function smokeAtlas(bytes) {
  return smoke ??= paint(bytes ?? runNow(smokePixels()), 512);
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

export function bulletHoleTextures(kind = 'concrete', sheets) {
  const {map, normal} = sheets
    ? {map: sheets[kind], normal: sheets[kind + 'Normal']}
    : runNow(impactPixels(kind));
  return { map: paint(map, 256), normal: paint(normal, 256, false) };
}

export function bloodTex(bytes) {
  return paint(bytes ?? runNow(bloodPixels()), 256);
}

export function scorchTex(bytes) {
  return paint(bytes ?? runNow(scorchPixels()), 256);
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
