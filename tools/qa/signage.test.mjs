import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasDocument } from './depot_fixture.mjs';
import { calderaPrint } from '../../src/world/maps/CalderaPrint.js';
import { signPanel } from '../../src/world/maps/Signage.js';

test('Caldera signs have separate atlas cells and projecting controls align with the artwork', t => {
  globalThis.document = canvasDocument();
  t.after(() => { delete globalThis.document; });
  const { canvas, cells, instruments } = calderaPrint();
  const rectangles = [...cells.filter(Boolean), ...instruments.map(panel => panel.cell)];
  for (const [i, [x, y, w, h]] of rectangles.entries()) {
    assert(w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= canvas.width && y + h <= canvas.height);
    for (const [u, v, a, b] of rectangles.slice(i + 1)) {
      assert(x + w <= u || u + a <= x || y + h <= v || v + b <= y, 'Overlapping sign at ' + [x, y]);
    }
  }

  assert.equal(instruments.length, 4);
  for (const { reliefs } of instruments) {
    assert(reliefs.length >= 18, 'Missing switch bank');
    for (const [width, height] of [[0.64, 0.73], [1.25, 1.14], [1.17, 1.81]]) {
      const { position, normal, uv } = signPanel(width, height, reliefs).attributes;
      assert(uv.array.every(n => n >= 0 && n <= 1));
      for (let i = 0; i < position.count; i++) {
        assert(Math.abs(position.getX(i) - (uv.getX(i) - 0.5) * width) < 1e-6);
        assert(Math.abs(position.getY(i) - (uv.getY(i) - 0.5) * height) < 1e-6);
        assert(normal.getZ(i) >= 0 && Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-6);
      }
    }
  }
});
