import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTTextureWebP } from '@gltf-transform/extensions';
import sharp from 'sharp';

test('Depot shutter keeps its clearance, plain enamel laths and striped moving edge', async () => {
  const file = new URL('../../public/assets/models/props/bay_shutter/bay_shutter.glb', import.meta.url);
  const doc = await new NodeIO().registerExtensions([EXTTextureWebP]).read(fileURLToPath(file));
  const [mesh] = doc.getRoot().listMeshes();
  const [part] = mesh.listPrimitives();
  const pos = part.getAttribute('POSITION');
  assert.equal(part.getIndices().getCount(), 790 * 3);
  const bounds = [...pos.getMin([]), ...pos.getMax([])].map(m => Math.round(1000 * m));
  assert.deepEqual(bounds, [-3200, 0, 0, 3200, 2070, 545]);

  // The generator addresses its 1024×512 atlas from the lower left.
  const base = part.getMaterial().getBaseColorTexture().getImage();
  const { data, info } = await sharp(base).removeAlpha().flip().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [1024, 512, 3]);
  function sample(y0, y1) {
    let sum = [0, 0, 0], cream = 0, yellow = 0, dark = 0;
    for (let y = y0; y < y1; y++) for (let x = 24; x < 1000; x++) {
      const i = (y * info.width + x) * 3;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      sum[0] += r;
      sum[1] += g;
      sum[2] += b;
      if (r > 120 && g > 116 && r > b + 14) cream++;
      if (r > 128 && g > 94 && b < 80 && r > b + 80) yellow++;
      if (Math.max(r, g, b) < 64) dark++;
    }
    const n = (y1 - y0) * (1000 - 24);
    return { mean: sum.map(x => x / n), cream: cream / n, yellow: yellow / n, dark: dark / n };
  }
  const laths = sample(14, 234), foot = sample(382, 402);
  assert.ok(laths.cream < .001, 'no pale bay numbers or stripes on the curtain');
  // Handing linear values to Blender's byte image turned the enamel nearly black.
  assert.ok(laths.mean.every((v, i) => Math.abs(v - [64, 92, 100][i]) < 8), 'sRGB coat under dirt and rust');
  assert.ok(foot.yellow > .35 && foot.dark > .35, 'contrast at the descending edge');
});
