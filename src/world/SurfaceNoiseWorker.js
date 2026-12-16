import { surfaceNoise } from './SurfaceNoise.js';

const data = surfaceNoise();
self.postMessage(data, [data.buffer]);
