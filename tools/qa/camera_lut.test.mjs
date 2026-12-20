import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cameraGrade, dayResponse, nightResponse } from '../../src/render/CameraGrade.js';
import { cubeText, develop } from '../lighting/export_camera.mjs';

function near(actual, expected, tolerance) {
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(actual[i] - expected[i]) < tolerance, `${actual} vs ${expected}`);
}

test('the table generator tracks the shader used for the measured camera probes', () => {
  // A shader change must prompt a fresh comparison before exporting. Ignore comments and spacing.
  const source = cameraGrade.replace(/\/\/.*$/gm, '').replace(/\s/g, '');
  const hash = createHash('sha256').update(source).digest('hex');
  assert.equal(hash, 'eae061d8479e03f6e7064552d68cd98ddc46e21b114e61ca10f08949bf6ff0c1',
    'Check the CPU mirror against the updated shader and refresh the probe values');

  // Measured GradeEffect outputs on linear half-float inputs with meter = 1,
  // full health, neutral vignette and a linear float target.
  const probes = [
    [[1/256, 1/128, 1/64], [.00131390, .00280553, .00637745], [.00183675, .00396009, .00905840]],
    [[1, 1, 1], [.81753051, .81753051, .81753051], [.94354433, .94354433, .94354433]],
    [[1.5, 1/64, 1/128], [.95679653, .18630913, .18005659], [.97403419, .28926963, .28316551]],
    [[1/16, 1/8, .75], [.08994243, .17153512, .83694041], [.14774798, .23645972, .91939569]],
    [[.25, .75, .125], [.43732902, .74759042, .33160764], [.55668265, .88015401, .43970627]],
    [[1/512, 0, 16], [.61446106, .61424321, .99516773], [.74451756, .74436611, .99805641]],
  ];
  for (const [input, day, night] of probes) {
    near(develop(input, dayResponse), day, 2e-6);
    near(develop(input, nightResponse), night, 2e-6);
  }
});

test('neutral ramps stay neutral, bounded and monotone in both profiles', () => {
  for (const profile of [dayResponse, nightResponse]) {
    assert.deepEqual(develop([0, 0, 0], profile), [0, 0, 0]);
    let previous = 0;
    for (let stop = -16; stop <= 15; stop += 0.125) {
      const x = 2 ** stop;
      const [r, g, b] = develop([x, x, x], profile);
      assert.ok(previous <= r + Number.EPSILON && r >= 0 && r <= 1);
      near([r, g, b], [r, r, r], 1e-7);
      previous = r;
    }
  }
});

test('camera tables use the inverse log shaper and red-fastest Iridas order', () => {
  const size = 5;
  for (const name of ['day', 'night']) {
    const lines = cubeText(name, size).trim().split('\n');
    assert.equal(lines[2], 'LUT_3D_SIZE 5');
    const pixels = lines.slice(5);
    assert.equal(pixels.length, size ** 3);
    for (let i = 0; i < pixels.length; i++) {
      const rgb = [i % size, Math.floor(i / size) % size, Math.floor(i / size ** 2)];
      const linear = rgb.map(v => (2 ** (13 * v / (size - 1)) - 1) / 64);
      near(pixels[i].split(' ').map(Number), develop(linear, name === 'day' ? dayResponse : nightResponse), 6e-9);
    }
  }
});
