import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// A close shot can pass inside a rim or through a shelf. Reuse those
// surfaces at their drawn positions, with one collider per material in
// a fixture. Textures, wood grain and vertex colors stay on the draw mesh.
export function solidParts(level,surface,parts) {
  const geometry=parts.length===1?parts[0]:mergeGeometries(parts.map(g=>{
    const shape=new THREE.BufferGeometry();
    shape.setAttribute('position',g.attributes.position);
    shape.setIndex(g.index??Array.from({length:g.attributes.position.count},(_,i)=>i));
    return shape;
  }));
  level.game.physics.addTrimesh(new THREE.Mesh(geometry),{surface});
}
