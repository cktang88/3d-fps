export const panelWidth = 512, panelHeight = 1024;
const W = panelWidth, H = panelHeight;

// Small seeded generator (mulberry32) and a smooth 2D value noise on it.
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function valueNoise(r) {
  const table = Float32Array.from({ length: 1024 }, r);
  const at = (x, y) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return table[(h ^ (h >>> 16)) & 1023];
  };
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

// Board-marked concrete, one 1.2 x 2.4 m form panel to the texture:
// twenty straight 120 mm sawn boards, each with its own growth-ring
// figure (arches round a pith off the face), a tone within 3%, a butt
// joint on about half of them and a fine fin where grout ran into each
// joint. Form ties on a 600 mm grid in the middle of a board, left
// with their grey plastic cones. The grain is only a faint imprint in
// the paste, which has its own mottle, pin pores and 2-7 mm bug holes,
// and dark paste lines where grout bled at a few joints. A height field gives
// the normal map, so the grain and fins catch the grazing wall-washers.
// The worker drains this directly. In the fallback, the loader can return
// to the browser after each strip. Both paths keep the same noise sequence.
export function* formworkSteps() {
  const px = 1200 / W, board = 120 / px, r = seeded(8117);
  const boards = Array.from({ length: Math.round(H / board) }, () => ({
    tone: (r() - 0.5) * 0.1, cx: r() * W, cy: board * (0.5 + (r() - 0.5) * 5), stretch: 14 + r() * 30,
    ring: 2.4 + r() * 1.8, phase: r(), wave: r() * 6.28, butt: r() < 0.55 ? 20 + r() * (W - 40) : -99, step: (r() - 0.5) * 0.5,
    knot: r() < 0.3 ? [r() * W, board * (0.25 + r() * 0.5), 2 + r() * 3] : null,
  }));
  const noise = valueNoise(seeded(9021));
  const ties = [];
  for (const u of [300, 900]) for (const v of [60, 660, 1260, 1860]) ties.push([u / px, H - v / px]);
  // Pin pores (1-2.5 mm) everywhere, and bug holes (2-7 mm) gathered in
  // bands, as air rises under the form's upper boards.
  const pits = [
    ...Array.from({ length: 1600 }, () => [r() * W, r() * H, 0.6 + r() * 0.6, 0.74]),
    ...Array.from({ length: 220 }, () => { const y = r() * H; return [r() * W, y, 0.9 + r() * r() * 2.2, 0.42]; }),
  ];
  const bleed = boards.map(() => r() < 0.2 ? 0.05 + r() * 0.05 : 0);
  const height = new Float32Array(W * H), albedo = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    if ((y & 15) === 0) yield;
    const b = Math.min(boards.length - 1, Math.floor(y / board)), B = boards[b], yb = y - b * board;
    const toJoint = Math.min(yb, board - yb);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      // Rings round a pith off the face: long arches along the board.
      const dx = (x - B.cx) / B.stretch, dy = yb - B.cy;
      const d = Math.sqrt(dx * dx + dy * dy) + 1.6 * Math.sin(x * 0.021 + B.wave) + 2.2 * noise(x * 0.03, y * 0.25 + b * 7);
      const f = d / B.ring + B.phase, ring = f - Math.floor(f);
      const late = Math.max(0, 1 - Math.abs(ring - 0.7) / 0.16);
      let h = -0.12 * late + 0.16 * noise(x * 0.5, y * 0.5) + B.step;
      // Paste mottle at three scales, then the faint grain.
      let a = 1 + 0.6 * B.tone - 0.008 * late + 0.08 * (noise(x * 0.006 + 80, y * 0.006) - 0.5) + 0.06 * (noise(x * 0.03 + 40, y * 0.03) - 0.5)
        + 0.06 * (noise(x * 0.4, y * 0.4 + 9) - 0.5) - 0.04 * Math.max(0, 1 - toJoint / 6);
      // Grout bleed: a darker line of paste just under some joints.
      const bl = bleed[Math.min(boards.length - 1, b + (yb > board / 2 ? 1 : 0))];
      if (bl && toJoint < 8 && yb > board / 2) a -= bl * (1 - toJoint / 8) * (0.6 + 0.8 * noise(x * 0.08, b * 3.1));
      if (B.knot) {
        const kx = x - B.knot[0], ky = yb - B.knot[1], kr = Math.hypot(kx / 1.6, ky);
        if (kr < B.knot[2] * 2.2) { h -= 0.3 * Math.max(0, 1 - kr / (B.knot[2] * 2.2)); a -= kr < B.knot[2] ? 0.07 : 0.03 * Math.sin(kr * 2.4) ** 2; }
      }
      // The joint between boards: a fine fin of grout standing proud,
      // a little darker where the paste ran thin along it.
      if (toJoint < 3) { const fin = Math.max(0, 1 - toJoint / 1.4); h = Math.max(h, B.step) + 0.9 * fin; a -= 0.09 * (1 - toJoint / 3) - 0.03 * fin; }
      if (Math.abs(x - B.butt) < 2.2) { const e = Math.abs(x - B.butt); h += 0.6 * Math.max(0, 1 - e / 1.2); a -= 0.06 * (1 - e / 2.2); }
      // The form panels' own joints round the edge of the texture.
      const edge = Math.min(x, W - 1 - x, y, H - 1 - y);
      if (edge < 2) { h += 0.5 * (1 - edge / 2); a -= 0.08 * (1 - edge / 2); }
      height[i] = h; albedo[i] = a;
    }
  }
  yield;
  for (const [x0, y0, rad, dark] of pits) {
    for (let y = Math.floor(y0 - rad - 1); y <= y0 + rad + 1; y++) for (let x = Math.floor(x0 - rad - 1); x <= x0 + rad + 1; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const e = Math.hypot(x + 0.5 - x0, y + 0.5 - y0) / rad;
      if (e < 1) { height[y * W + x] -= 1.4 * (1 - e * e); albedo[y * W + x] *= dark + (1 - dark) * e; }
    }
  }
  yield;
  const map = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < albedo.length; i++) {
    if ((i & 32767) === 0) yield;
    map[i * 4] = 143 * albedo[i];
    map[i * 4 + 1] = 142 * albedo[i];
    map[i * 4 + 2] = 138 * albedo[i];
    map[i * 4 + 3] = 255;
  }

  // The eight tie recesses are disjoint and well inside the panel. Visit
  // only their bounding boxes. Use unrounded albedo under the grey cones.
  const coneR = 11 / px, recessR = 13 / px;
  for (const [tx, ty] of ties) {
    for (let y = Math.floor(ty - recessR); y <= ty + recessR; y++) {
      for (let x = Math.floor(tx - recessR); x <= tx + recessR; x++) {
        const e = Math.hypot(x - tx, y - ty), i = y * W + x;
        if (e < coneR) {
          height[i] = -1.4 - 0.8 * (1 - e / coneR);
          const g = 118 + 16 * (y - ty) / coneR;
          map.set(e < 1.3 ? [52, 52, 54] : [g, g + 2, g + 4], i * 4);
        } else if (e < recessR) {
          height[i] = -1.6;
          map[i * 4] = 143 * albedo[i] * 0.55;
          map[i * 4 + 1] = 142 * albedo[i] * 0.55;
          map[i * 4 + 2] = 138 * albedo[i] * 0.55;
        }
      }
    }
  }

  const normalMap = new Uint8ClampedArray(W * H * 4);
  const h = (xx, yy) => height[Math.min(H - 1, Math.max(0, yy)) * W + Math.min(W - 1, Math.max(0, xx))];
  for (let y = 0; y < H; y++) {
    if ((y & 31) === 0) yield;
    for (let x = 0; x < W; x++) {
      const gx = (h(x + 1, y) - h(x - 1, y)) / (2 * px), gy = (h(x, y + 1) - h(x, y - 1)) / (2 * px);
      const n = 1 / Math.hypot(gx, gy, 1), j = (y * W + x) * 4;
      normalMap[j] = 128 - 127 * gx * n;
      normalMap[j + 1] = 128 + 127 * gy * n;
      normalMap[j + 2] = 128 + 127 * n;
      normalMap[j + 3] = 255;
    }
  }
  return { map, normalMap };
}
