// A painted stroke or acrylic letter has a single face where the pen crosses
// itself. Work in glyph coordinates before projecting onto a curved surface.
// Each glyph has at most a few dozen segments. Cache repeated glyphs at the
// font if their dimensions and pen width are fixed.
const EPS = 1e-8;
const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < EPS;

// Two sides of a mitred stroke. Limit the mitre at sharp turns such as W.
function trace(line, half, squareCaps, edge, allowLoop = true) {
  const path = [];
  for (const p of line) if (!path.length || !same(p, path.at(-1))) path.push(p);
  const closed = allowLoop && path.length > 2 && same(path[0], path.at(-1));
  if (closed) path.pop();
  const n = path.length;
  if (n < 2) return;
  const dir = (p, q) => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  };
  const left = [], right = [];
  for (let i = 0; i < n; i++) {
    const p = path[i];
    const prev = closed || i ? dir(path[(i + n - 1) % n], p) : null;
    const next = closed || i + 1 < n ? dir(p, path[(i + 1) % n]) : null;
    const [ax, ay] = prev ?? next, [bx, by] = next ?? prev;
    const length = Math.hypot(ax + bx, ay + by);
    if (length < EPS) {
      // A pen doubling back has no bisector. Cap both runs at the turn,
      // then let the winding pass merge the retraced portion.
      if (closed) trace([...path.slice(i), ...path.slice(0, i + 1)], half, squareCaps, edge, false);
      else {
        trace(path.slice(0, i + 1), half, squareCaps, edge, false);
        trace(path.slice(i), half, squareCaps, edge, false);
      }
      return;
    }
    const nx = -(ay + by) / length, ny = (ax + bx) / length;
    const scale = half / Math.max(0.5, -ay * nx + ax * ny);
    const cap = !squareCaps ? 0 : !prev ? -half : !next ? half : 0;
    const x = p[0] + ax * cap, y = p[1] + ay * cap;
    left.push([x + nx * scale, y + ny * scale]);
    right.push([x - nx * scale, y - ny * scale]);
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    edge(right[i], right[j]);
    edge(left[j], left[i]);
  }
  if (!closed) {
    edge(left[0], right[0]);
    edge(right.at(-1), left.at(-1));
  }
}

// Emit only the horizontal runs exposed across a change in the cross-section.
// Keep the painted side to the left, including on the inside of a counter.
function ledges(edges, spans, adjoining, y, top) {
  for (let [x, end] of spans) {
    const emit = to => {
      if (to - x > EPS) edges.push(top ? [[to, y], [x, y]] : [[x, y], [to, y]]);
    };
    for (const [a, b] of adjoining) {
      if (a >= end) break;
      if (b <= x) continue;
      emit(a);
      x = b;
    }
    emit(end);
  }
}

// lines is one glyph's polylines of [x, y] pen positions. Width is the full
// stroke in the same units. Returns CCW faces and optionally the exposed
// [point, point] pairs needed for extruding channel-letter returns.
export function strokeMesh(lines, width, { squareCaps = true, outline = false } = {}) {
  const sides = [], cuts = [], points = [], indices = [], edges = [];
  function edge([x, y], [u, v]) {
    if (Math.abs(y - v) < EPS) return;
    const slope = (u - x) / (v - y);
    sides.push({ lo: Math.min(y, v), hi: Math.max(y, v), step: y > v ? 1 : -1, at: h => x + slope * (h - y) });
    cuts.push(y, v);
  }
  for (const line of lines) trace(line, width * 0.5, squareCaps, edge);
  // Between consecutive endpoints and crossings the edges stay in x order.
  for (let i = 0; i < sides.length; i++) for (let j = 0; j < i; j++) {
    const a = sides[i], b = sides[j];
    const lo = Math.max(a.lo, b.lo), hi = Math.min(a.hi, b.hi);
    if (hi - lo < EPS) continue;
    const bot = a.at(lo) - b.at(lo), top = a.at(hi) - b.at(hi);
    if (bot * top < 0) cuts.push(lo + (hi - lo) * bot / (bot - top));
  }
  cuts.sort((a, b) => a - b);
  // Share vertices between rows so a curved substrate keeps smooth normals.
  const point = (row, x, y) => {
    for (const i of row) if (Math.abs(points[i][0] - x) < EPS) return i;
    row.push(points.length);
    return points.push([x, y]) - 1;
  };
  let y = cuts[0], previous = [], row = [];
  for (const h of cuts) {
    if (h - y < EPS) continue;
    const mid = (y + h) / 2, lower = [], upper = [], next = [];
    const active = sides.filter(e => e.lo < mid && mid < e.hi);
    active.sort((a, b) => a.at(mid) - b.at(mid) || b.step - a.step);
    // Winding counts layers of paint. Fill a span once even at a junction.
    let count = 0, left;
    for (const right of active) {
      if (count === 0) left = right;
      count += right.step;
      if (count !== 0) continue;
      const a = left.at(y), b = right.at(y), c = right.at(h), d = left.at(h);
      if (b - a < EPS && c - d < EPS) continue;
      const l = point(row, a, y), r = point(row, b, y);
      const u = point(next, c, h), v = point(next, d, h);
      if (l !== r) indices.push(l, r, u);
      if (u !== v) indices.push(l, u, v);
      if (outline) {
        edges.push([points[v], points[l]], [points[r], points[u]]);
        lower.push([a, b]);
        upper.push([d, c]);
      }
    }
    if (outline) {
      ledges(edges, lower, previous, y, false);
      ledges(edges, previous, lower, y, true);
      previous = upper;
    }
    row = next;
    y = h;
  }
  if (outline) ledges(edges, previous, [], y, true);
  return { points, indices, edges };
}

// Each row is a five-bit mask, most significant bit on the left.
// The mesh inside the car and the two exterior display sizes share
// the same lettering and one blank column between letters.
const rows = {
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30],
  C: [15,16,16,16,16,16,15], D: [30,17,17,17,17,17,30],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16],
  G: [15,16,16,23,17,17,15], H: [17,17,17,31,17,17,17],
  I: [14,4,4,4,4,4,14], J: [7,2,2,2,2,18,12],
  K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,21,19,17,17,17],
  O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16],
  Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17],
  S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4],
  U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4],
  W: [17,17,17,21,21,21,10], X: [17,17,10,4,10,17,17],
  Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31],
  0: [14,17,19,21,25,17,14], 1: [4,12,4,4,4,4,14],
  2: [14,17,1,2,4,8,31], 3: [30,1,1,14,1,1,30],
  4: [2,6,10,18,31,2,2], 5: [31,16,16,30,1,1,30],
  6: [6,8,16,30,17,17,14], 7: [31,1,2,4,8,8,8],
  8: [14,17,17,14,17,17,14], 9: [14,17,17,15,1,2,12],
  '·': [0,0,0,4,0,0,0],
};

export function matrixDots(text, plot) {
  for (let i = 0; i < text.length; i++) {
    const glyph = rows[text[i]];
    if (!glyph) continue;
    for (let y = 0; y < glyph.length; y++) for (let x = 0; x < 5; x++)
      if (glyph[y] & (16 >> x)) plot(i * 6 + x, y);
  }
}
