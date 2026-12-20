// Static transport inputs, in the same world coordinates as the material shader.
// Keep the primary triangles only. Far LOD indices can reference the same mesh twice.
import { Color, Matrix4, Vector3 } from 'three';
import { loadMap } from '../qa/depot_fixture.mjs';

const PI = Math.PI;
// The HDRI is reoriented to this azimuth within half a panorama texel.
// Solar elevations and turns follow matchConditions in world/Conditions.js.
export function sunPaths(id) {
  return [[14, .14], [51, 1.39], [10, 3.02]].flatMap(([angle, turn]) => {
    const a = Math.atan2(.89, -.45) - turn;
    const el = (angle - (id === 'keel' ? 4 : 0)) * PI / 180;
    return [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)];
  });
}

// Diffuse reflectance over a broad patch. A covered metal panel contributes
// much less diffuse light than its specular highlight would suggest.
function reflectance(m) {
  const paint = m.userData.unify?.paint;
  const c = paint != null ? new Color(paint) : m.color.clone();
  if (m.vertexColors || paint != null) return c;
  const scale = {
    snow: .84, glacier: .78, ground: .31, asphalt: .2, paving: .48,
    plaster: .66, plasterGreen: .66, plasterWhite: .66, chalk: .67, limestone: .64,
    brick: .32, depotBond: .32, corrugated: .47, concreteFloor: .48, concreteWall: .54, wood: .39, woodDark: .32,
  }[m.name] ?? (m.map ? .44 : .86);
  return c.multiplyScalar(scale);
}

export async function extractScene(id, inspect, options) {
  const { level, physics } = await loadMap(id);
  level.group.updateWorldMatrix(true, true);
  const data = extractFaces(level.group, options);
  inspect?.(level, data);
  physics.world.free();
  if (!data.length || !data.every(Number.isFinite)) throw Error('Bad lighting geometry on ' + id);
  return data;
}

export function extractFaces(root,{ fine=false }={}) {
  const cutoff=fine ? 4e-12 : 4e-8;
  const meshes = [];
  let size = 0;
  root.traverseVisible(o => {
    if (!o.isMesh || o.isSkinnedMesh) return;
    const m = o.material;
    if (m.transparent || m.alphaTest || m.alphaMap || !m.depthWrite || !m.color ||
        m.polygonOffset || m.isMeshBasicMaterial || m.name === 'detail-light') return;
    const g = o.geometry;
    if (o.isBatchedMesh) {
      // PropLod stores several resolutions in one index buffer. The initial
      // instance table references the near level, with individual transforms.
      for (let n=0; n<o.instanceCount; n++) {
        if (!o.getVisibleAt(n)) continue;
        const { start, count } = o.getGeometryRangeAt(o.getGeometryIdAt(n));
        meshes.push({ o,m,g,n,start,count,order:o.name });
        size += count;
      }
    } else {
      const count = o.userData.mainCount ?? (g.index ?? g.attributes.position).count;
      const instances = o.isInstancedMesh ? o.count : 1;
      for (let n=0; n<instances; n++) meshes.push({ o,m,g,n,start:0,count,order:'' });
      size += count * instances;
    }
  });
  // The prop catalogue is filled by parallel GLB loads. Preserve the
  // deterministic instance order of each prop, independent of I/O timing.
  meshes.sort((a,b) => a.order<b.order ? -1 : a.order>b.order ? 1 : 0);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), cross = new Vector3(), edge = new Vector3();
  const matrix = new Matrix4(), instance = new Matrix4(), color = new Color(), face = new Color();
  const data = new Float32Array(size * 4);
  let cursor = 0;
  for (const { o, m, g, n, start, count } of meshes) {
    const p = g.attributes.position, vc = m.vertexColors && g.attributes.color;
    const base = reflectance(m).multiplyScalar(1 - .78 * (m.metalness ?? 0));
    matrix.copy(o.matrixWorld);
    color.copy(base);
    if (o.isInstancedMesh || o.isBatchedMesh) {
      o.getMatrixAt(n, instance);
      matrix.multiply(instance);
      if (o.instanceColor) {
        o.getColorAt(n, face);
        color.multiply(face);
      }
    }
    for (let i = start; i < start+count; i += 3) {
      const u = g.index ? g.index.getX(i) : i;
      const v = g.index ? g.index.getX(i+1) : i+1;
      const w = g.index ? g.index.getX(i+2) : i+2;
      a.fromBufferAttribute(p, u).applyMatrix4(matrix);
      b.fromBufferAttribute(p, v).applyMatrix4(matrix);
      c.fromBufferAttribute(p, w).applyMatrix4(matrix);
      // Cables and curved furniture feet subtend a large angle just
      // above the surface but have little influence on room probes.
      if (cross.subVectors(b,a).cross(edge.subVectors(c,a)).lengthSq() < cutoff) continue;
      face.copy(color);
      if (vc) {
        face.r *= (vc.getX(u) + vc.getX(v) + vc.getX(w)) / 3;
        face.g *= (vc.getY(u) + vc.getY(v) + vc.getY(w)) / 3;
        face.b *= (vc.getZ(u) + vc.getZ(v) + vc.getZ(w)) / 3;
      }
      a.toArray(data, cursor); b.toArray(data, cursor+3); c.toArray(data, cursor+6);
      data[cursor+9] = Math.min(.88, .028 + face.r);
      data[cursor+10] = Math.min(.88, .028 + face.g);
      data[cursor+11] = Math.min(.88, .028 + face.b);
      cursor += 12;
    }
  }
  return data.subarray(0,cursor);
}
