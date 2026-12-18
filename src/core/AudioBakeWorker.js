// Bakes procedural audio off the main thread (see AudioBake.js). Each job is
// posted back as soon as it is ready, its channels transferred, not copied.
import { bake } from './AudioBake.js';

self.onmessage = ({ data }) => {
  const { sampleRate, jobs } = data;
  for (const job of jobs) {
    let channels = [];
    try { channels = bake(job, sampleRate); } catch { /* an empty result keeps the fallback path */ }
    self.postMessage({ job, channels }, channels.map(c => c.buffer));
  }
};
