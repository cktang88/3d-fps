import { runSliced } from '../core/TaskBudget.js';
import { startTextureBake } from '../core/TextureBake.js';
import { effectShapes, effectPixels } from './EffectPixels.js';

function createWorker() {
  return new Worker(new URL('./EffectWorker.js', import.meta.url), {type: 'module'});
}

function valid(sheets) {
  const linear = (a, w, h = w) => a instanceof Uint8Array && a.length === w * h * 4;
  const canvas = (a, w = 256) => a instanceof Uint8ClampedArray && a.length === w * w * 4;
  return linear(sheets?.front, 384) && linear(sheets.side, 256, 128) && linear(sheets.blast, 192) &&
    canvas(sheets.smoke, 512) && canvas(sheets.blood) && canvas(sheets.scorch) &&
    ['concrete', 'metal', 'wood', 'dirt'].every(k => canvas(sheets[k]) && canvas(sheets[k + 'Normal']));
}

export function startEffectBake(factory = createWorker, shapes = effectShapes()) {
  const take = startTextureBake(factory, valid, shapes);
  return async () => take() ?? runSliced(effectPixels(shapes));
}
