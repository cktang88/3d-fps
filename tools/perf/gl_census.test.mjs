import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('the WebGL census counts partial instance uploads in bytes', async () => {
  const script = await readFile(new URL('../qa/suites/gl_census.script.js', import.meta.url), 'utf8');
  const noop = () => {};
  const gl = { bufferData: noop, bufferSubData: noop, getExtension: () => null };
  const renderer = { getContext: () => gl, info: { programs: [] } };
  const scene = { traverse: noop };
  const window = {
    __game: { renderer: { renderer, scene, viewScene: scene } },
    __qa: { god: noop, releaseAll: noop, place: noop, down: noop, loadout: noop, sim: noop },
  };
  const src = new Float32Array(128).subarray(10, 30);
  const requestAnimationFrame = callback => {
    gl.bufferData(1, 200, 2);
    gl.bufferData(1, src, 2, 2, 4);
    gl.bufferSubData(1, 32, src, 2, 6);
    gl.bufferSubData(1, 8, src, 15, 0);
    gl.bufferSubData(1, 0, new DataView(src.buffer, 4, 8), 1);
    gl.bufferSubData(1, 0, src);
    callback();
  };
  const report = await vm.runInNewContext(script, { window, requestAnimationFrame });
  for (const { perFrame } of Object.values(report.phases)) {
    assert.equal(perFrame.bufferData_bytes, 200 + 16);
    assert.equal(perFrame.bufferSubData_bytes, 24 + 20 + 7 + 80);
  }
  assert.equal(gl.bufferSubData, noop);
});
