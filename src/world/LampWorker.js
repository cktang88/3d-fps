import { runNow } from '../core/TaskBudget.js';
import { lampVolume } from './LampVolume.js';

self.onmessage = ({data}) => {
  const volume = runNow(lampVolume(data));
  self.postMessage(volume, [volume.A.buffer, volume.B.buffer, volume.lumA.buffer]);
};
