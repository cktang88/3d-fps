// node tools/lighting/export_camera.mjs [--check] [--action] OUTPUT_DIRECTORY
// Reference tables for external grading and QA. No table is loaded by the game.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cameraProfiles } from '../../src/render/CameraProfiles.js';
import { dayResponse, nightResponse } from '../../src/render/CameraGrade.js';

const clamp = x => Math.min(1, Math.max(0, x));
const luminance = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function smoothstep(low, high, value) {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
}
function tone(x) {
  const n = x * (x * (x + 0.09) + 0.041);
  return n / (n + x * (0.88 * x + 3.55) + 0.95);
}

// CPU mirror of grade() at full health. Input includes the meter exposure.
// tools/qa/camera_lut.test.mjs checks this against measured shader samples.
export function develop(rgb, profile, camera = cameraProfiles.mirrorless) {
  // A spatially varying phone exposure cannot be represented by one LUT.
  if (camera !== cameraProfiles.mirrorless && camera !== cameraProfiles.action)
    throw new RangeError('Camera must have a global curve');
  const setting = profile === nightResponse ? camera.night : camera.day;
  const [slope,bias,low,high] = setting.curve;
  let x = rgb.map(v => Math.max(v, 0) * profile.scale);
  if (slope) {
    const delta = slope * Math.log2(Math.max(1e-5,luminance(x)) / 1.1) + bias;
    const gain = 2 ** Math.max(low,Math.min(high,delta));
    x = x.map(v => v * gain);
  }
  const l = luminance(x);
  const f = x.map(v => tone(l + 0.63 * (v - l)));
  const neutral = tone(l);
  const m = luminance(f);
  const center = clamp((m + 0.45 * (neutral - m)) * profile.white);
  const chroma = 1.10 - 0.70 * smoothstep(0.29, 0.97, neutral);
  const shade = 1 - smoothstep(0.005, 0.16, neutral);
  const gain = (0.316 * chroma + 0.18 * shade) * neutral / Math.max(l, 1e-5);
  const yellow = (l - x[2]) / Math.max(l, 1e-5);
  const weight = 1 + 0.35 * smoothstep(0.33, 0.80, yellow);
  const d = f.map((v, i) => (0.455 * (v - m) + gain * (x[i] - l)) * weight * profile.white);
  const hi = Math.max(...d) / Math.max(1 - center, 1e-6);
  const lo = -Math.min(...d) / Math.max(center, 1e-6);
  const extent = Math.max(hi, lo);
  const excess = Math.max(extent - 0.74, 0);
  const scale = 1 - excess * excess / Math.max(extent * (excess + 0.26), 1e-8);
  return d.map(v => clamp(center + v * scale * setting.chroma));
}

export function cubeText(name, size, camera = cameraProfiles.mirrorless) {
  if (name !== 'day' && name !== 'night') throw new RangeError('Unknown camera profile');
  if (!Number.isInteger(size) || size < 2) throw new RangeError('Invalid camera table size');
  const profile = name === 'night' ? nightResponse : dayResponse;
  const lines = [
    `TITLE "Ironline ${camera === cameraProfiles.action ? 'Action ' : ''}${name} - log-shaped HDR input to linear sRGB"`,
    '# Apply meter before shaper. Input channels u=clamp(log2(1+max(0,x)*64)/13,0,1).',
    `LUT_3D_SIZE ${size}`, 'DOMAIN_MIN 0.0 0.0 0.0', 'DOMAIN_MAX 1.0 1.0 1.0',
  ];
  // Invert the log shaper at each grid point. Iridas .cube files vary red fastest.
  const grid = Array.from({ length: size }, (_, i) => (2 ** (13 * i / (size - 1)) - 1) / 64);
  for (const b of grid) for (const g of grid) for (const r of grid) {
    const rgb = develop([r, g, b], profile, camera);
    if (!rgb.every(Number.isFinite)) throw new Error(`Non-finite camera sample at ${r}, ${g}, ${b}`);
    lines.push(rgb.map(c => c.toFixed(8)).join(' '));
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const check = args[0] === '--check';
  if (check) args.shift();
  const action = args[0] === '--action';
  if (action) args.shift();
  if (args.length !== 1 || !args[0] || args[0].startsWith('-')) {
    throw new Error('Usage: node tools/lighting/export_camera.mjs [--check] [--action] OUTPUT_DIRECTORY');
  }
  const dir = args[0];
  if (!check) mkdirSync(dir, { recursive: true });
  for (const name of ['day', 'night']) for (const size of [33, 65]) {
    const file = join(dir, `ironline-${action ? 'action-' : ''}${name}-${size}.cube`);
    const data = cubeText(name, size, action ? cameraProfiles.action : cameraProfiles.mirrorless);
    if (check) {
      if (readFileSync(file, 'utf8').replace(/\r\n/g, '\n') !== data) throw new Error(`Camera table mismatch in ${file}`);
    } else writeFileSync(file, data);
    console.log(check ? 'Verified' : 'Wrote', file);
  }
}
