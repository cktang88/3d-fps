import { runNow } from '../core/TaskBudget.js';
import { effectPixels } from './EffectPixels.js';

self.onmessage = ({data}) => {
  const sheets = runNow(effectPixels(data));
  self.postMessage(sheets, Object.values(sheets).map(sheet => sheet.buffer));
};
