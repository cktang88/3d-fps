import { runNow } from '../core/TaskBudget.js';
import { blastPixels } from './EffectPixels.js';
import { linearAtlas } from './ProcTex.js';

let atlas;
export function blastTexture(bytes) {
  return atlas ??= linearAtlas(bytes ?? runNow(blastPixels()), 192);
}
