import * as THREE from 'three';

/**
 * Static light emitters of a built level: every emissive surface (merged
 * detail lights, emissive level materials) clustered into virtual point
 * lights, plus the level's own point lights. Used by the lamp bake
 * (LampBake.js) and for lamp halos and lit rain (`level.lamps`).
 *
 * A surface cluster carries rgb = Σ radiance × area: its intensity along its
 * mean normal n, falling off as max(n·ω, 0) for a Lambertian emitter. A cluster
 * whose normals cancel (a closed lamp glass) is omnidirectional (n null).
 */
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _e1 = new THREE.Vector3(), _e2 = new THREE.Vector3(), _n = new THREE.Vector3();
const _m = new THREE.Matrix4(), _w = new THREE.Matrix4();
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

// Mean radiance of a textured emitter (posters, screens): most of a print is far below its peak.
const MAP_MEAN = 0.35;

function radianceOf(mesh, m) {
  if (!m || m.visible === false || m.userData?.noBake) return null;
  if (mesh.name === 'detail-light' && m.isMeshBasicMaterial) return { vertex: true, k: [m.color.r, m.color.g, m.color.b] };
  if (!m.emissive || !(m.emissiveIntensity > 0)) return null;
  const s = m.emissiveIntensity * (m.emissiveMap ? MAP_MEAN : 1);
  const k = [m.emissive.r * s, m.emissive.g * s, m.emissive.b * s];
  return lum(...k) > 1e-3 ? { vertex: false, k } : null;
}

function visibleChain(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }

/**
 * @param level built Level (its group in world space)
 * @param opts.cell cluster size in metres
 * @param opts.lampMin radiance luminance above which a surface counts as a lamp (halos)
 */
export function extractEmitters(level, { cell = 0.6, lampMin = 1.5, lampCell = 0.9, detailGain = 1 } = {}) {
  const bins = new Map(), lampBins = new Map();
  const add = (map, key, p, n, rgb, size) => {
    let b = map.get(key);
    if (!b) map.set(key, b = { rgb: [0, 0, 0], p: new THREE.Vector3(), n: new THREE.Vector3(), w: 0, min: p.clone(), max: p.clone() });
    const l = lum(...rgb);
    b.rgb[0] += rgb[0]; b.rgb[1] += rgb[1]; b.rgb[2] += rgb[2];
    b.p.addScaledVector(p, l); if (n) b.n.addScaledVector(n, l); b.w += l;
    b.min.min(_e1.copy(p).subScalar(size)); b.max.max(_e1.copy(p).addScalar(size));
  };
  level.group.updateMatrixWorld(true);
  level.group.traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh) || o.isSkinnedMesh || !visibleChain(o)) return;
    const g = o.geometry, pos = g?.attributes?.position;
    if (!pos) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = Array.isArray(o.material) && g.groups.length ? g.groups : [{ start: 0, count: Infinity, materialIndex: 0 }];
    const col = g.attributes.color, idx = g.index;
    const instances = o.isInstancedMesh ? o.count : 1;
    // detailGain weights the merged detail layers' glass (DetailLayer names them detail-*).
    const weight = o.name.startsWith('detail-') ? detailGain : 1;
    for (const grp of groups) {
      const rad = radianceOf(o, mats[grp.materialIndex ?? 0]);
      if (!rad) continue;
      // Merged detail batches append far-LOD index copies after the main
      // region (StaticBatch addFarLod): count each surface once.
      const total = idx ? Math.min(idx.count, o.userData.mainCount ?? idx.count) : pos.count;
      const start = Math.max(0, grp.start), end = Math.min(total, grp.start + grp.count);
      for (let inst = 0; inst < instances; inst++) {
        _w.copy(o.matrixWorld);
        if (o.isInstancedMesh) { o.getMatrixAt(inst, _m); _w.multiply(_m); }
        for (let t = start; t + 2 < end; t += 3) {
          const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
          _a.fromBufferAttribute(pos, i0).applyMatrix4(_w);
          _b.fromBufferAttribute(pos, i1).applyMatrix4(_w);
          _c.fromBufferAttribute(pos, i2).applyMatrix4(_w);
          _e1.subVectors(_b, _a); _e2.subVectors(_c, _a);
          _n.crossVectors(_e1, _e2);
          const area = _n.length() * 0.5;
          if (!(area > 1e-6)) continue;
          _n.normalize();
          let r = rad.k[0], gg = rad.k[1], bb = rad.k[2];
          if (rad.vertex && col) {
            const cr = (col.getX(i0) + col.getX(i1) + col.getX(i2)) / 3;
            const cg = (col.getY(i0) + col.getY(i1) + col.getY(i2)) / 3;
            const cb = (col.getZ(i0) + col.getZ(i1) + col.getZ(i2)) / 3;
            r *= cr; gg *= cg; bb *= cb;
          }
          if (!(Number.isFinite(r) && Number.isFinite(gg) && Number.isFinite(bb))) continue;
          const L = lum(r, gg, bb);
          if (L <= 1e-3) continue;
          const p = _a.add(_b).add(_c).multiplyScalar(1 / 3);
          const ax = Math.abs(_n.x) > Math.abs(_n.y) ? (Math.abs(_n.x) > Math.abs(_n.z) ? (_n.x > 0 ? 0 : 1) : (_n.z > 0 ? 4 : 5))
            : (Math.abs(_n.y) > Math.abs(_n.z) ? (_n.y > 0 ? 2 : 3) : (_n.z > 0 ? 4 : 5));
          const key = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)},${Math.floor(p.z / cell)},${ax}`;
          const size = Math.sqrt(area) * 0.5;
          const w = area * weight;
          add(bins, key, p, _n, [r * w, gg * w, bb * w], size);
          if (L >= lampMin) add(lampBins, `${Math.floor(p.x / lampCell)},${Math.floor(p.y / lampCell)},${Math.floor(p.z / lampCell)}`, p, _n, [r * w, gg * w, bb * w], size);
        }
      }
    }
  });
  const indoorOf = (p) => level.indoorVolumes.findIndex(b => b.containsPoint(p));
  const vpls = [];
  for (const b of bins.values()) {
    const p = b.p.divideScalar(b.w);
    const spread = b.n.length() / b.w;   // 1: one facing; 0: cancelling normals
    const n = spread > 0.35 ? b.n.normalize() : null;
    const scale = n ? 1 : 0.5;            // an omni cluster spreads its flux over the sphere
    vpls.push({ kind: 'surface', p, n, rgb: b.rgb.map(v => v * scale), r: Math.max(0.15, b.min.distanceTo(b.max) * 0.5), indoor: indoorOf(p) });
  }
  for (const l of level.interiorLights ?? []) collectPoint(l, vpls, indoorOf);
  level.group.traverse((o) => { if (o.isPointLight && !(level.interiorLights ?? []).includes(o)) collectPoint(o, vpls, indoorOf); });
  const lamps = [];
  for (const b of lampBins.values()) {
    const p = b.p.divideScalar(b.w);
    const L = lum(...b.rgb);
    // The glass's mean facing, luminance-weighted (unnormalised): which way
    // the lamp throws its light. Near zero for a closed lantern (omni).
    lamps.push({ pos: p, color: new THREE.Color(b.rgb[0] / L, b.rgb[1] / L, b.rgb[2] / L), power: L, size: b.min.distanceTo(b.max), indoor: indoorOf(p) >= 0, facing: b.n.clone().divideScalar(b.w) });
  }
  return { vpls, lamps };
}

function collectPoint(l, out, indoorOf) {
  if (!(l.intensity > 0) || l.userData?.transient || l.userData?.lightPool) return;
  if (out.some(v => v.light === l)) return;
  const p = l.getWorldPosition(new THREE.Vector3());
  const c = l.color;
  out.push({ kind: 'point', light: l, p, n: null, rgb: [c.r * l.intensity, c.g * l.intensity, c.b * l.intensity], r: 0.1,
    distance: l.distance, decay: l.decay, indoor: indoorOf(p) });
}
