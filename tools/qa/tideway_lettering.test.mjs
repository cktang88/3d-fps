import test from 'node:test';
import assert from 'node:assert/strict';
import { strokeMesh } from '../../src/world/maps/TidewayLettering.js';

const cross = ([x, y], [u, v]) => x * v - y * u;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);

// The boundary's signed area must agree with the painted face, including
// holes. Perimeter catches internal return walls that cancel in signed area.
function check(lines, width, area, perimeter, squareCaps = true) {
  const { points, indices, edges } = strokeMesh(lines, width, { outline: true, squareCaps });
  let surface = 0, boundary = 0, length = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(j => points[j]);
    const signed = (cross(a, b) + cross(b, c) + cross(c, a)) / 2;
    assert.ok(signed > 0);
    surface += signed;
  }
  for (const [a, b] of edges) {
    boundary += cross(a, b) / 2;
    length += Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
  near(surface, area);
  near(boundary, area);
  near(length, perimeter);
}

test('a square-ended T joins once, regardless of pen direction or repeated strokes', () => {
  const bar = [[0, 4], [4, 4]], stem = [[2, 4], [2, 0]];
  check([bar, stem], 1, 9, 20);
  check([stem, bar, [...bar].reverse(), stem], 1, 9, 20);
});

test('a mitred loop retains its hole and ignores duplicate arc endpoints', () => {
  const loop = [[0, 0], [0, 4], [0, 4], [4, 4], [4, 0], [0, 0]];
  check([loop], 1, 16, 32);
  check([[...loop].reverse()], 1, 16, 32);
});

test('angled X arms cross between pen vertices, with no hidden sidewalls', () => {
  const x = [[[0, 0], [4, 4]], [[4, 0], [0, 4]]];
  check(x, 1, 8 * Math.SQRT2 - 1, 16 * Math.SQRT2, false);
});

test('a figure eight keeps two counters and a single waist', () => {
  const low = [[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]];
  const high = [[0, 4], [4, 4], [4, 8], [0, 8], [0, 4]];
  check([low, high], 1, 27, 52);
});

test('a flush-ended H has two exposed ledges at each junction', () => {
  check([[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]], 1, 15, 32, false);
});

test('a pen reversing on the same line never pinches the stem', () => {
  check([[[0, 0], [0, 6], [0, 0]]], 1, 7, 16);
  check([[[0, 0], [0, 6], [0, 0]]], 1, 6, 14, false);
  check([[[0, 0], [0, 6], [0, 3], [4, 3]]], 1, 11, 24);
});

test('adjoining and disjoint bars and zero-length paths', () => {
  check([[[0, 0], [2, 0]], [[3, 0], [5, 0]]], 1, 6, 14);
  check([[[0, 0], [2, 0]], [[0, 2], [2, 2]]], 1, 6, 16);
  assert.deepEqual(strokeMesh([[], [[1, 2], [1, 2]]], 1), { points: [], indices: [], edges: [] });
});
