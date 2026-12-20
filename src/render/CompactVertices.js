import { BufferAttribute } from 'three';

// A position hash is just a candidate. Check every bit, including UV
// seams, signed zero and animated joint influences. Keep the bounded
// cache for large triangle streams. For indexed shadow meshes resolve
// collisions too, so hard edges don't stop later simplification.
// Only call during construction on privately owned float streams.
export function compactVertices(g) {
  const attrs = Object.values(g.attributes), n = g.attributes.position.count;
  if (n < 128 || Object.keys(g.morphAttributes).length ||
      attrs.some(a => a.isInterleavedBufferAttribute || !(a.array instanceof Float32Array) || a.count !== n)) return;
  const streams = attrs.map(a => new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length));
  const p = g.attributes.position.array;
  const xyz = new Uint32Array(p.buffer,p.byteOffset,p.length);
  const size = g.index ? 2 ** Math.ceil(Math.log2(n * 2)) : 16384;
  const slots = new Int32Array(size).fill(-1);
  const index = new Uint32Array(n), first = new Uint32Array(n);
  let count = 0;
  for (let i=0; i<n; i++) {
    const j = i*3;
    const hash = Math.imul(xyz[j],73856093) ^ Math.imul(xyz[j+1],19349663) ^ Math.imul(xyz[j+2],83492791);
    let slot = g.index ? (hash ^ (hash >>> 16)) & (size-1) : hash >>> 18;
    let other = slots[slot], same = false;
    while (other >= 0) {
      same = true;
      for (let a=0; same && a<streams.length; a++) {
        const data = streams[a], width = attrs[a].itemSize;
        for (let k=0; k<width; k++) {
          if (data[i*width+k] !== data[other*width+k]) { same = false; break; }
        }
      }
      if (same || !g.index) break;
      slot = (slot + 1) & (size - 1);
      other = slots[slot];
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
  if (g.index) {
    const elements = g.index.array;
    for (let i = 0; i < elements.length; i++) elements[i] = index[elements[i]];
  } else g.setIndex(new BufferAttribute(count < 65536 ? new Uint16Array(index) : index, 1));
}
