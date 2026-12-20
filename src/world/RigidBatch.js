import { BufferAttribute } from 'three';

// Several Tideway finishes arrive as an unindexed triangle stream. Reuse
// only bit-identical vertices. Rounding positions as in a tolerance weld
// would also merge the deliberately split normals, tints and atlas edges.
// A hash collision just misses a reuse, without discarding any vertices.
export function indexRigid(g) {
  if (g.index) return;
  const attrs = Object.values(g.attributes), n = g.attributes.position.count;
  if (n < 12000 || Object.keys(g.morphAttributes).length ||
      attrs.some(a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.count !== n)) return;
  const streams = attrs.map(a => new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length));
  const p = g.attributes.position.array;
  const xyz = new Uint32Array(p.buffer,p.byteOffset,p.length);
  const slots = new Int32Array(16384).fill(-1);
  const index = new Uint32Array(n), first = new Uint32Array(n);
  let count = 0;
  for (let i=0; i<n; i++) {
    const j = i*3;
    const slot = (Math.imul(xyz[j],73856093) ^ Math.imul(xyz[j+1],19349663) ^ Math.imul(xyz[j+2],83492791)) >>> 18;
    const other = slots[slot];
    let same = other >= 0;
    for (let a=0; same && a<streams.length; a++) {
      const data = streams[a], size = attrs[a].itemSize;
      for (let k=0; k<size; k++) {
        if (data[i*size+k] !== data[other*size+k]) { same = false; break; }
      }
    }
    if (same) index[i] = index[other];
    else {
      slots[slot] = i;
      first[count] = i;
      index[i] = count++;
    }
  }
  if (count > .9*n) return;
  for (const attr of attrs) {
    const size = attr.itemSize, data = new Float32Array(count*size);
    for (let i=0; i<count; i++) {
      const from = first[i]*size;
      for (let j=0; j<size; j++) data[i*size+j] = attr.array[from+j];
    }
    attr.array = data;
    attr.count = count;
  }
  g.setIndex(new BufferAttribute(count < 65536 ? new Uint16Array(index) : index, 1));
}

// Opt in at construction, before uploading a static, opaque finish. The
// draw wrapper retains the original order and the complete vertex streams.
export function prepareRigid(mesh) {
  const g = mesh.geometry;
  indexRigid(g);
  if (!g.index || g.index.count < 12000) return;
  mesh.userData.rigidDetail = true;
  mesh.userData.clusterRun = [0,g.index.count];
}
