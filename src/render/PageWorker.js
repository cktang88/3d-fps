import { BufferAttribute, BufferGeometry } from 'three';
import { packPages } from './StaticPages.js';
import { joinSources } from './PageSources.js';
import { clusterBoxes } from './ClusterBoxes.js';

// Keep the LOD tail out of the sphere calculation. Cluster bounds use
// the original elements of this draw only, including any LOD tail.
function measure(sources, s) {
  const positions = sources[s.base].attributes.position;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.computeBoundingSphere();
  const boxes = s.step ? clusterBoxes(s.index, positions, s.step) : new Float32Array();
  return {boxes, sphere:g.boundingSphere};
}

self.onmessage = ({data}) => {
  try {
    const {attributes, index, ends} = joinSources(data);
    const pages = packPages(attributes, index, ends);
    const bounds = data.map(s => measure(data, s));
    const transfer = Object.values(pages).map(a => a.buffer);
    self.postMessage({pages,bounds}, [...transfer, ...bounds.map(b=>b.boxes.buffer)]);
  } catch (error) {
    self.postMessage({error:String(error)});
  }
};
