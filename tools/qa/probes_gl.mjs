import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const out = await renderStage('tools/qa/probes_stage.js', () => stage.examine());
console.log(JSON.stringify(out));
assert.deepEqual(out.errors, [], 'every probe program compiles');
assert.equal(out.capture.passes, 2, 'both capture passes ran');
assert(out.capture.draws > 0, 'the room drew into the probe');
assert(out.atlasLit > 100, 'the prefiltered probe filled its atlas cell');
const warm = (c) => c[0] + c[1] - 2 * c[2];
// Before the capture the floor mirrors the blue sky; afterwards the red and green walls.
assert(warm(out.before.floor) < 0, 'the floor reflects the sky without probes');
assert(warm(out.after.floor) > warm(out.before.floor) + 40, 'the floor reflects the room through its probe');
assert(warm(out.after.pane) > warm(out.before.pane) + 10, 'probe glass reflects the room');
