// Keep the same simplifier and transform order in the game, offline
// builds and fallback. Only positions, indices and matrices cross threads.
import { BufferAttribute, BufferGeometry, Float16BufferAttribute, Matrix4 } from 'three';
import { lodReady, solidShadowGeometry } from './Lod.js';

const parts = [];
self.onmessage = async ({ data }) => {
  try {
    if (data.parts) {
      for (const { pos, size, norm, half, index, matrix } of data.parts) {
        const geometry = new BufferGeometry();
        const position = half ? new Float16BufferAttribute(pos, size, norm) : new BufferAttribute(pos, size, norm);
        geometry.setAttribute('position', position);
        if (index) geometry.setIndex(new BufferAttribute(index, 1));
        parts.push({ geometry, matrixWorld: new Matrix4().fromArray(matrix) });
      }
      return;
    }
    await lodReady;
    const g = solidShadowGeometry(parts, new Matrix4().fromArray(data.inverse));
    parts.length = 0;
    const pos = g.attributes.position.array,
      index = g.index.array;
    self.postMessage({ pos, index, sphere: g.boundingSphere, name: g.name }, [pos.buffer, index.buffer]);
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
