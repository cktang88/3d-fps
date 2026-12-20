import { runNow } from '../core/TaskBudget.js';
import { roomDepths } from './GlassDepth.js';

const solids = [];
self.onmessage = ({data}) => {
  if (data.solid) {
    solids.push(data.solid);
    return;
  }
  const stops = runNow(roomDepths(data.panes, solids));
  self.postMessage(stops, [stops.buffer]);
};
