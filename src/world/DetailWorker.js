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
    const ends = data.keepParts ? new Uint32Array(parts.length) : null;
    const mesh = { geometry:combineDetail(parts, data.kind, ends), material:data.material, userData:{} };
    prepareStaticBatch(mesh, parts, {lod:true});
    const {payload, transfer} = packBatch(mesh);
    if (ends) {
      payload.ends = ends;
      transfer.push(ends.buffer);
    }
    parts = [];
    self.postMessage({payload, lodMs:lodStats.ms-start}, transfer);
  } catch (error) {
    self.postMessage({error:String(error)});
  }
};
