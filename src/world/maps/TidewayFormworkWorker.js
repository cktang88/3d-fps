import { runNow } from '../../core/TaskBudget.js';
import { formworkSteps } from './TidewayFormwork.js';

const pixels = runNow(formworkSteps());
self.postMessage(pixels, [pixels.map.buffer, pixels.normalMap.buffer]);
