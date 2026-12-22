import { clusterStep } from './ClusterBoxes.js';

// A material owns one pair of integer textures. Pack every user together
// so material sorting, shader callbacks and the surface lookup for hits
// all keep their original identity. A tram's simplified shadow uses the
// same vertex columns as the body but has a different index sequence.
function supports(mesh, level, alias) {
  const g = mesh.geometry, m = mesh.material, {detailEnds:ends} = mesh.userData;
  if (mesh.isInstancedMesh || mesh.isBatchedMesh || mesh.isSkinnedMesh ||
      !g || g.isInstancedBufferGeometry || g.groups.length || Object.keys(g.morphAttributes).length ||
      m.wireframe || m.displacementMap || m.userData.windMargin || m.userData.vertexMotion || m.userData.glassAttach ||
      m.userData.glass || /glass|glaz|manifestation/i.test(m.name) || level.mats?.surfaceOf?.get(m) === 'glass') return false;
  if (alias) return g.index && g.attributes.position === mesh.parent.geometry.attributes.position;
  if (mesh.parent !== level.group || mesh.castShadow) return false;
  const a = g.attributes;
  if (!a.position || !a.normal || (m.vertexColors && !a.color)) return false;
  if (ends) {
    if ((!mesh.userData.rigidDetail && !mesh.userData.clusterRun) || !g.index ||
        g.index.count < 12000 || a.position.count !== ends.at(-1)) return false;
  } else {
    // Only fixed map pieces and the explicitly batched transport meshes.
    // The hall lettering, films and breakable windows can change in play.
    if (level.mapId !== 'tideway' || (m.transparent && mesh.name !== 'tidewayCar-shadow') ||
        !(mesh.userData.chunk || mesh.userData.rigidDetail || mesh.name === 'tramVinyl' ||
          mesh.name === 'tideway-boxes' || mesh.name === 'tidewayCar-shadow')) return false;
  }
  for (const [name, attr] of Object.entries(a)) {
    if (attr.isInterleavedBufferAttribute || attr.count !== a.position.count) return false;
    // three r187+ keeps half floats in a Float32Array where the runtime has no
    // Float16Array. Only the tint and wire radius channels take half floats.
    if (attr.isFloat16BufferAttribute && name !== 'color' && name !== 'wireRadius') return false;
    switch (name) {
      case 'position': case 'uv': case 'aRib':
        if (!(attr.array instanceof Float32Array) ||
            attr.itemSize !== (name === 'position' ? 3 : name === 'uv' ? 2 : 1)) return false;
        break;
      case 'color':
        if ((!attr.isFloat16BufferAttribute && !(attr.array instanceof Float32Array)) || attr.itemSize !== 3) return false;
        break;
      case 'wireRadius':
        if (!attr.isFloat16BufferAttribute || attr.itemSize !== 1 || a.aRib) return false;
        break;
      case 'normal':
        if (!(attr.array instanceof Float32Array || (attr.normalized && attr.array instanceof Int16Array)) ||
            attr.itemSize !== 3) return false;
        break;
      case 'ironContact':
        if (!attr.normalized || !(attr.array instanceof Uint16Array) || attr.itemSize !== 2 || a.wireRadius || a.aRib) return false;
        break;
      default: return false;
    }
  }
  return true;
}

function describe(meshes, level) {
  const parts = [], seen = new Set();
  let offset = 0, source = 0, vertices = 0;
  const first = meshes[0].geometry.attributes;
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const alias = mesh.parent?.userData.shadowProxy === mesh && mesh.parent.material === mesh.material;
    if (!supports(mesh, level, alias)) return;
    const base = alias ? parts.findIndex(p => p.mesh === mesh.parent) : parts.length;
    if (base < 0) return;
    if (!alias) {
      // Extra vertex channels may be absent on a shadow proxy only.
      if (Object.keys(first).length !== Object.keys(g.attributes).length) return;
      for (const [name,a] of Object.entries(g.attributes)) {
        // Half and full float tints can share Float32Array storage (see supports).
        if (a.array.constructor !== first[name]?.array.constructor ||
            !!a.isFloat16BufferAttribute !== !!first[name].isFloat16BufferAttribute) return;
      }
      vertices += g.attributes.position.count;
    }
    for (const a of [...Object.values(g.attributes),g.index]) if (a && !seen.has(a)) {
      seen.add(a);
      source += a.array.byteLength;
    }
    const count = g.index?.count ?? g.attributes.position.count;
    const {detailEnds:ends, rigidDetail, clusterRun} = mesh.userData;
    const step = rigidDetail || clusterRun ? clusterStep(count,mesh.material.userData.wireMinPx) : 0;
    parts.push({mesh, original:g, base, offset, count, step, ends});
    offset += count;
  }
  if (!parts[0].ends && vertices < 900) return;
  return {parts, source};
}

export function pageSources(level) {
  const materials = new Map();
  level.group.traverse(o => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!materials.has(m)) materials.set(m,[]);
      materials.get(m).push(o);
    }
  });
  const groups = [];
  for (const meshes of materials.values()) {
    if (meshes.some(o => Array.isArray(o.material))) continue;
    const group = describe(meshes,level);
    if (group) groups.push(group);
  }
  return groups;
}

// Called on the worker. Concatenate only for materials with multiple
// meshes. Keep the elements of each draw in a separate contiguous range.
export function joinSources(sources) {
  const first = sources[0].attributes;
  const unique = sources.filter(s => s.attributes);
  const attributes = unique.length === 1 ? first : {};
  if (unique.length > 1) {
    for (const [name, a] of Object.entries(first)) {
      const all = new a.constructor(unique.reduce((n,s)=>n+s.attributes[name].length,0));
      let next = 0;
      for (const s of unique) {
        all.set(s.attributes[name], next);
        next += s.attributes[name].length;
      }
      attributes[name] = all;
    }
  }
  const single = sources.length === 1 && sources[0].index;
  const index = single || new Uint32Array(sources.reduce((n,s)=>n+s.count,0));
  const ends = [], start = [];
  let offset = 0, vertices = 0;
  for (const s of sources) {
    if (s.attributes) {
      start.push(vertices);
      const n = s.attributes.position.length / 3;
      if (s.ends) {
        for (const end of s.ends) ends.push(vertices + end);
      } else {
        // A box uses 24 split corners, a non-indexed face uses six.
        // Keep repeated planar profiles together and let longer indexed
        // strips use a sliding window across page boundaries.
        const step = s.count === n * 1.5 ? 24 : s.count === n ? 120 : n;
        for (let i=step; i<n; i+=step) ends.push(vertices + i);
        ends.push(vertices + n);
      }
      vertices += n;
    } else start.push(start[s.base]);
    if (!single) {
      const base = start[s.base];
      for (let j=0; j<s.count; j++) index[offset++] = base + (s.index ? s.index[j] : j);
    }
  }
  return {attributes, index, ends};
}
