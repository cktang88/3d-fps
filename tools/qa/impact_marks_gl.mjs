import assert from 'node:assert/strict';
import { renderStage } from './render_stage.mjs';

const out = await renderStage('tools/qa/impact_marks_stage.js', () => stage.examine());
console.log(JSON.stringify(out));
assert.equal(out.error, 0);
for (const family of ['metal', 'concrete']) {
  const { blank, dry, shadow, room, sky, probe, wet, lite, wrap, empty, resumed } = out[family];
  for (const key of ['rim', 'wall']) {
    assert(shadow[key] < dry[key] * 0.8, family + ' responds to the cast shadow');
    assert(room[key] < shadow[key] * 0.8, family + ' follows the wall into ambient shade');
    assert(sky[key] > shadow[key], family + ' receives transported daylight');
    assert(probe[key] > room[key], family + ' receives local reflections');
    assert(Math.abs(wet[key] - dry[key]) > 1e-6, family + ' responds to wetting');
  }
  assert(dry.hole < dry.wall * 0.6 && lite.hole < lite.wall * 0.6, family + ' has a dark opening at both tiers');
  assert(Math.abs(blank.dent - wrap.dent) < 1e-6, family + ' oldest mark was retired');
  assert(Math.abs(blank.hole - empty.hole) < 1e-6, family + ' no stale mark after reset');
  assert(resumed.hole < empty.hole * 0.6, family + ' reactivated after reset');
}
assert(out.metal.dry.hole < out.metal.dry.dent * 0.72, 'a through mark is darker than a compressed dent');
