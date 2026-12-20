import { preparePanorama } from './Panorama.js';

self.onmessage = ({ data: { buffer, mapId, software } }) => {
  const { hdr, info, lighting } = preparePanorama(buffer, mapId, software);
  self.postMessage({ hdr: hdr.image, info, lighting: lighting.image },
    [hdr.image.data.buffer, lighting.image.data.buffer]);
};
