// Compare skinned glove vertices to visible triangles on a rigid model.
import { Box3, Matrix4, Ray, Triangle, Vector3 } from 'three';

// Keep the millimetre scale of world space but rotate into the model's axes.
function toModel(rig) {
  const mm = rig.scale * 1000;
  return new Matrix4().makeScale(mm, mm, mm).multiply(rig.root.matrixWorld.clone().invert());
}

const cell = x => Math.floor(x / 8);
const keyOf = (y, z) => y * 1000 + z;
export function surface(rig) {
  const grid = new Map(), frame = toModel(rig), box = new Box3();
  rig.gun.traverseVisible(o => {
    if (!o.isMesh || !o.material.visible) return;
    const { index, attributes } = o.geometry;
    const transform = new Matrix4().multiplyMatrices(frame, o.matrixWorld);
    const vertices = Array.from({ length: attributes.position.count }, (_, i) =>
      o.getVertexPosition(i, new Vector3()).applyMatrix4(transform));
    const at = i => vertices[index ? index.getX(i) : i];
    for (let i = 0; i < (index?.count ?? vertices.length); i += 3) {
      const t = new Triangle(at(i), at(i + 1), at(i + 2));
      if (t.getArea() < 1e-8) continue;
      // A bin contains all triangles across the model's width, plus a margin
      // for measuring the actual gap to an edge in the neighbouring bin.
      box.makeEmpty().expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c).expandByScalar(4);
      for (let y = cell(box.min.y); y <= cell(box.max.y); y++) {
        for (let z = cell(box.min.z); z <= cell(box.max.z); z++) {
          const k = keyOf(y, z);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(t);
        }
      }
    }
  });
  return grid;
}

const ray = new Ray(new Vector3(), new Vector3(1, 0, 0)), hit = new Vector3();

export function measureGlove(rig, grid, sides, camera = null) {
  const { mesh } = rig.fp, { skinIndex, skinWeight } = mesh.geometry.attributes;
  mesh.skeleton.update();
  const frame = toModel(rig).multiply(mesh.matrixWorld);
  const tips = sides.flatMap(side => ['007', '011', '015', '019', '022'].map(n => 'Bone_' + side + n));
  const gaps = tips.map(() => Infinity);
  let overlap = 0, above = -Infinity;
  const p = new Vector3();
  for (let i = 0; i < skinIndex.count; i++) {
    let j = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, j)) j = k;
    const bone = mesh.skeleton.bones[skinIndex.getComponent(i, j)].name;
    if (!/^(Hand|Bone)_[LR]/.test(bone) || !sides.includes(bone[5])) continue;
    const tip = tips.indexOf(bone);
    mesh.getVertexPosition(i, p).applyMatrix4(frame);
    const triangles = grid.get(keyOf(cell(p.y), cell(p.z)));
    if (triangles) {
      // A point between two opposing surfaces can be buried in the model.
      // Ignore submillimetre seams and measure the distance to the nearest face.
      let left = false, right = false;
      ray.origin.set(-200, p.y, p.z);
      for (const t of triangles) {
        if (!ray.intersectTriangle(t.a, t.b, t.c, false, hit)) continue;
        if (hit.x < p.x) left = true;
        else right = true;
      }
      if (tip >= 0 || (left && right)) {
        let gap = Infinity;
        for (const t of triangles) gap = Math.min(gap, t.closestPointToPoint(p, hit).distanceToSquared(p));
        if (tip >= 0) gaps[tip] = Math.min(gaps[tip], Math.sqrt(gap));
        if (left && right) overlap = Math.max(overlap, Math.sqrt(gap));
      }
    }
    if (camera && bone.includes('_L')) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).project(camera);
      if (Math.abs(p.z) < 1) above = Math.max(above, p.y);
    }
  }
  return { tips, gaps, overlap, above };
}
