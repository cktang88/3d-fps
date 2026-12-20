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
  assert.equal(hash, '20381f90d38fa018443c6ae17b9d2c2a9a28439124a299a4ea85b5f4f2a97bee',
    'Check the CPU mirror against the updated shader and refresh the probe values');

  // Measured GradeEffect outputs on linear half-float inputs with meter = 1,
  // full health, neutral vignette and a linear float target.
  const probes = [
    [[1/256, 1/128, 1/64], [.00151237, .00257656, .00479034], [.00222817, .00383533, .00728958]],
    [[1, 1, 1], [.88056862, .88056862, .88056862], [.95430052, .95430052, .95430052]],
    [[1.5, 1/64, 1/128], [.97191560, .27129689, .26561069], [.98402780, .43282008, .42720097]],
    [[1/16, 1/8, .75], [.12417410, .19183816, .75009370], [.23187676, .31700224, .92602336]],
    [[.25, .75, .125], [.54145503, .83293331, .43953854], [.68157965, .93260461, .58985960]],
    [[1/512, 0, 16], [.75621277, .75612170, .99793148], [.86529440, .86525005, .99937439]],
    [[1/64, 1/64, 1/64], [.00572206, .00572206, .00572206], [.00926942, .00926942, .00926942]],
    [[.75, .5, 1/64], [.84836304, .69786537, .27436480], [.95182461, .82201517, .43159235]],
    [[.125, .25, .125], [.24036196, .38467506, .24036196], [.37388468, .55101311, .37388468]],
    [[1/64, 1/32, 1/16], [.00811662, .01502443, .03168193], [.01433343, .02713116, .05816641]],
    [[1/16, 1/32, 1/128], [.03808493, .01624080, .00286572], [.07038120, .02987565, .00518648]],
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

test('saturated light stays in gamut as exposure increases', () => {
  const samples = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 0.74, 0.03], [0.2, 0.9, 0.32]];
  for (const profile of [dayResponse, nightResponse]) for (const color of samples) {
    let previous = 0;
    for (let stop = -14; stop <= 14; stop += 0.25) {
      const rgb = develop(color.map(v => v * 2 ** stop), profile);
      assert.ok(rgb.every(v => v >= 0 && v <= 1));
      const y = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      // Allow the shader's 1e-6 denominator floor near white.
      assert.ok(y >= previous - 1e-6);
      previous = y;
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
