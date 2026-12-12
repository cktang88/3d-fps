import { ExtrudeGeometry, Mesh, Shape, Vector2 } from 'three';
import { M } from './GunModels.js';

// The two rectangular cutouts in the AWM artwork show the sky through the
// prop at rest. Recess a dark panel behind both and dip its middle to keep
// the original silhouette readable when the player turns it for inspection.
let trimGeometry;

export function awmTrim() {
  if (!trimGeometry) {
    const outline = [
      [0.082, 0.093], [0.393, 0.093], [0.393, 0.167], [0.348, 0.167],
      [0.302, 0.118], [0.173, 0.118], [0.127, 0.167], [0.082, 0.167],
    ];
    const shape = new Shape(outline.map(([z, y]) => new Vector2(z, y)));
    trimGeometry = new ExtrudeGeometry(shape, {
      depth: 0.046, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1,
    }).translate(0, 0, -0.023).rotateY(-Math.PI / 2);
  }
  const trim = new Mesh(trimGeometry, M('darkSteel'));
  trim.name = 'AwmTrim';
  return trim;
}
