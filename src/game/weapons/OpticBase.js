import { ExtrudeGeometry, Mesh, Shape, Vector2 } from 'three';
import { M } from './GunModels.js';

// The lowest vertices of the optional GLBs sit off to the side, leaving
// daylight under the centre. Share one bevelled insert between all rigs.
const outline = [
  [-47, -24], [47, -24], [47, -12], [38, -5], [38, 5], [47, 12],
  [47, 24], [-47, 24], [-47, 12], [-38, 5], [-38, -5], [-47, -12],
];
const profile = new Shape(outline.map(([x, y]) => new Vector2(x, y)));
const geometry = new ExtrudeGeometry(profile, {
  depth: 30, bevelSegments: 1, bevelSize: 2, bevelThickness: 2,
}).translate(0, 0, -15).rotateY(Math.PI / 2).scale(0.001, 0.001, 0.001);

export function opticBase(id, contact) {
  const base = new Mesh(geometry, M('darkSteel'));
  base.name = 'OpticBase';
  // Offset along the model to follow each mesh's asymmetric footprint.
  base.position.set(0, -contact, id === 'acog' ? -0.052 : id === 'holo' ? -0.016 : 0);
  return base;
}
