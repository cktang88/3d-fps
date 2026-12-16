/** Tileable 4-channel noise (R macro fbm, G detail fbm, B very low-freq puddle field, A streak noise). */
export function surfaceNoise() {
  const size = 512, seed = 7;
  const rnd = (() => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); })();
  const P = 256, lat = new Float32Array(P * P);
  for (let i = 0; i < lat.length; i++) lat[i] = rnd();
  // Hoist the horizontal lattice lookups out of the row loop. Accumulate
  // one channel at a time, keeping the original evaluation order and double
  // precision until quantization so the weather masks stay byte-identical.
  const data = new Uint8Array(size * size * 4);
  const sums = new Float64Array(size * size);
  const left = new Uint16Array(size), right = new Uint16Array(size), tx = new Float64Array(size);
  const fade = t => t*t*(3-2*t);
  function channel(k, fx, fy, octaves, offset, contrast) {
    sums.fill(0);
    let weight = 0;
    for (let o = 0; o < octaves; o++) {
      const nx = fx << o, ny = fy << o, off = offset + 17*o;
      const amp = 0.5 ** (o+1);
      weight += amp;
      for (let x = 0; x < size; x++) {
        const u = x / size * nx, i = Math.floor(u);
        left[x] = (i + off*3) % P;
        right[x] = ((i+1) % nx + off*3) % P;
        tx[x] = fade(u-i);
      }
      for (let y = 0; y < size; y++) {
        const v = y / size * ny, i = Math.floor(v), t = fade(v-i);
        const row = ((i+off) % P) * P, next = (((i+1) % ny + off) % P) * P;
        for (let x = 0; x < size; x++) {
          const a = lat[row+left[x]], b = lat[row+right[x]];
          const c = lat[next+left[x]], d = lat[next+right[x]];
          sums[y*size+x] += amp * (a + (b-a)*tx[x] + (c-a)*t + (a-b-c+d)*tx[x]*t);
        }
      }
    }
    for (let i = 0; i < sums.length; i++) {
      const value = 0.5 + (sums[i]/weight - 0.5)*contrast;
      data[4*i+k] = Math.min(255, Math.max(0, Math.round(255*value)));
    }
  }
  channel(0, 4, 4, 5, 1, 1.9);
  channel(1, 16, 16, 4, 40, 1.9);
  channel(2, 2, 2, 5, 90, 2.1);
  channel(3, 48, 3, 3, 140, 2.2);
  return data;
}
