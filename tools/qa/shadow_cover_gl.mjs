import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const rows = await renderStage('tools/qa/shadow_cover_stage.js', () => stage.examine());
console.log(JSON.stringify(rows));
assert(rows.length);
for (const { side, grid, ms, ...checks } of rows) {
  assert.equal(grid, Math.min(512, side / 4));
  assert.deepEqual(checks, {
    error: 0,
    behind: true,
    front: false,
    same: false,
    gap: false,
    below: true,
    edge: false,
    outside: false,
    invalid: false,
    target: true,
  });
}
