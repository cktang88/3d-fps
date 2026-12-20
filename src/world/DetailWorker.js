import { lodReady, lodStats } from '../render/Lod.js';
import { combineDetail } from './DetailLayer.js';
import { unpackPart, packBatch } from './DetailBuffers.js';
import { prepareStaticBatch } from './StaticBatch.js';

let parts = [];
self.onmessage = async ({data}) => {
  try {
    if (data.parts) {
      for (const p of data.parts) parts.push(unpackPart(p));
      return;
    }
    await lodReady;
    const start = lodStats.ms;
    const mesh = { geometry:combineDetail(parts, data.kind), material:data.material, userData:{} };
    prepareStaticBatch(mesh, parts, {lod:true});
    const {payload, transfer} = packBatch(mesh);
    parts = [];
    self.postMessage({payload, lodMs:lodStats.ms-start}, transfer);
  } catch (error) {
    self.postMessage({error:String(error)});
  }
};
