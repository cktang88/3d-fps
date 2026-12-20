// node tools/lighting/veneer.mjs <directory with the three 1K JPEGs>
// Oak Veneer 05, Jenelle van Heerden, Poly Haven CC0. The scan is 1 m square.
// https://api.polyhaven.com/files/oak_veneer_05 (Diffuse, nor_gl and Rough)
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const src = process.argv[2];
if (!src) throw Error('Pass the path to the Poly Haven texture directory');
const dst = fileURLToPath(new URL('../../public/assets/textures/Depot/', import.meta.url));
for (const [map, key, quality] of [
  ['diff','oak',92], ['nor_gl','oak_normal',98], ['rough','oak_roughness',86]
]) {
  const input = join(src, 'oak_veneer_05_'+map+'_1k.jpg');
  const im = sharp(input);
  const {width,height} = await im.metadata();
  if (width!==1024 || height!==1024) throw Error('Expected the one-metre 1K scan');
  const result = await im.webp({quality, effort:6}).toFile(join(dst,key+'.webp'));
  console.log(key, result.size);
}
