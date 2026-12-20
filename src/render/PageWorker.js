import { BufferAttribute, BufferGeometry } from 'three';
import { packPages } from './StaticPages.js';
import { clusterBoxes } from './ClusterBoxes.js';

// Use an unmodified stream for both bounds and page construction. In
// particular, keep the LOD tail out of the bounding sphere calculation.
self.onmessage = ({data}) => {
  try {
    const {attributes, index, ends, step} = data;
    const pages = packPages(attributes, index, ends);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(attributes.position, 3));
    g.computeBoundingSphere();
    const boxes = clusterBoxes(index, attributes.position, step);
    const transfer = Object.values(pages).map(a => a.buffer);
    self.postMessage({ pages, boxes, sphere:g.boundingSphere }, [...transfer, boxes.buffer]);
  } catch (error) {
    self.postMessage({error:String(error)});
  }
};
