import { BoxGeometry, ExtrudeGeometry, Mesh, Shape, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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

// Some GLBs bake extra silhouettes into the body mesh. Clear the centre
// of the glass without altering the shared mesh or the camera projection.
// Values are in the optional artwork's unscaled local coordinates.
const clearance = {
  m4a1: { reddot: 0.040, holo: 0.020 },
  scarl: { reddot: 0.020 },
  mp5a5: { reddot: 0.010 },
  shotgun: { reddot: 0.025, holo: 0.01 },
};

export function opticBase(id, contact, model) {
  const lift = clearance[model]?.[id] ?? 0;
  const base = new Mesh(geometry, M('darkSteel'));
  base.name = 'OpticBase';
  // Stretch the bevelled insert down from its top face, keeping the
  // original overlap with both meshes. Its half-height includes the bevel.
  base.scale.y = 1 + lift / 0.052;
  // Offset along the model to follow each mesh's asymmetric footprint.
  base.position.set(0, -contact - lift / 2, id === 'acog' ? -0.052 : id === 'holo' ? -0.016 : 0);
  return { base, lift };
}

// A picatinny section for receivers without an authored rail (gun units, 2x
// real size): a body sunk into the receiver and 10 mm-pitch cross teeth whose
// tops are the optic contact plane. One merged mesh, shared by every rig.
const rails = new Map();
export function railSection([front, rear], top) {
  const key = [front, rear, top].join();
  let geometry = rails.get(key);
  if (!geometry) {
    const length = rear - front, parts = [];
    parts.push(new BoxGeometry(0.042, 0.016, length).translate(0, top - 0.013, front + length / 2));
    for (let z = front + 0.008; z < rear - 0.008; z += 0.02) {
      parts.push(new BoxGeometry(0.042, 0.006, 0.0094).translate(0, top - 0.003, z + 0.0047));
    }
    geometry = mergeGeometries(parts.map(g => g.toNonIndexed()));
    for (const g of parts) g.dispose();
    rails.set(key, geometry);
  }
  const rail = new Mesh(geometry, M('darkSteel'));
  rail.name = 'OpticRailSection';
  return rail;
}
