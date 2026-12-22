import { DataUtils } from 'three';
// A repeated extrusion has the same pattern of corners at many different
// sizes. Share the pattern and the individual columns of values separately.
// The element buffer addresses a page and one of its 128 original vertices.
// It never identifies a vertex by rounded position or by position alone.
const PAGE = 128;
const ADDRESS = 0xfffff;

// Hashing is only a shortcut. Compare the entire sequence before sharing
// it, including signs of zero, seams and the half floats of dark colours.
class Dictionary {
  constructor(Type) {
    this.array = new Type(2048);
    this.length = 0;
    this.offsets = new Map();
  }

  store(values, n) {
    let hash = n;
    for (let j = 0; j < n; j++) hash = Math.imul(hash ^ values[j], 16777619);
    const old = this.offsets.get(hash);
    if (old !== undefined && old + n <= this.length) {
      let j = 0;
      while (j < n && values[j] === this.array[old + j]) j++;
      if (j === n) return old;
    }
    const offset = this.length;
    if (offset + n > this.array.length) {
      const next = new this.array.constructor(Math.max(offset + n, this.array.length * 2));
      next.set(this.array);
      this.array = next;
    }
    for (let j = 0; j < n; j++) this.array[offset + j] = values[j];
    this.length += n;
    this.offsets.set(hash, offset);
    return offset;
  }

  finish(row = 1) {
    const result = new this.array.constructor(Math.ceil(this.length / row) * row);
    result.set(this.array.subarray(0, this.length));
    return result;
  }
}

class Column {
  constructor(array, size, component = 0, words = 1) {
    this.shorts = array?.BYTES_PER_ELEMENT === 2;
    this.raw = array && (this.shorts ? array : new Uint32Array(array.buffer, array.byteOffset, array.length));
    this.size = size;
    this.component = component;
    this.words = words;
    this.values = new Uint32Array(PAGE * words);
    this.slots = new Uint8Array(PAGE);
    this.ids = new Map();
  }

  scan(start, count) {
    this.bits = this.shift = this.length = 0;
    const { raw, size, component, words, shorts, values, slots, ids } = this;
    if (!raw) return;
    ids.clear();
    let n = 0;
    for (let j = 0, i = start * size + component; j < count; j++, i += size) {
      // A detail normal or tint fits exactly in a 48-bit JS integer.
      // Ordinary meshes can have three full floats. Compare all 96 bits
      // on a hash hit, including NaN payloads and the sign of zero.
      const a = !shorts ? raw[i] : size === 1 ? raw[i] & 65535 : ((raw[i] & 65535) | raw[i + 1] << 16) >>> 0;
      const b = words === 3 ? raw[i+1] : words === 2 ? raw[i + 2] & 65535 : 0;
      const c = words === 3 ? raw[i+2] : 0;
      const value = words === 3 ? Math.imul(Math.imul(a, 16777619) ^ b, 16777619) ^ c : a + b * 4294967296;
      let id = ids.get(value);
      if (id === undefined || (words === 3 &&
          (values[id*3] !== a || values[id*3+1] !== b || values[id*3+2] !== c))) {
        id = n++;
        ids.set(value, id);
        values[id * words] = a;
        if (words > 1) values[id * words + 1] = b;
        if (words === 3) values[id * words + 2] = c;
      }
      slots[j] = id;
    }
    this.length = n;
    // No key bits needed for a constant (stride 0) or a unique value
    // at every vertex (stride 1).
    if (n === count) this.shift = 1;
    else this.bits = 32 - Math.clz32(n - 1);
  }

  // When a page needs more than 32 key bits, store the cheapest column
  // in vertex order. First-use numbering guarantees slots[j] <= j.
  expand(count) {
    const { values, slots, words } = this;
    for (let j = count - 1; j >= 0; j--) {
      const src = slots[j] * words;
      for (let k=0; k<words; k++) values[j * words + k] = values[src + k];
    }
    this.bits = 0;
    this.shift = 1;
    this.length = count;
  }
}

function storePage(columns, base, n, headers, dst, words, keys) {
  let bits = 0;
  for (const c of columns) {
    c.scan(base, n);
    bits += c.bits;
  }
  while (bits > 32) {
    let best, min = Infinity;
    for (const c of columns) {
      if (!c.bits) continue;
      const cost = (n - c.length) * c.words / c.bits;
      if (cost < min) { min = cost; best = c; }
    }
    bits -= best.bits;
    best.expand(n);
  }

  keys.fill(0, 0, n);
  let shift = 0;
  for (let k = 0; k < columns.length; k++) {
    const c = columns[k];
    if (c.bits) {
      for (let j = 0; j < n; j++) keys[j] |= c.slots[j] << shift;
      c.shift = shift;
      shift += c.bits;
    }
    const address = c.length ? words.store(c.values, c.length * c.words) : 0;
    // Low to high: 20-bit word address, 3-bit width, 5-bit shift or
    // stride. Five spare nibbles hold the address of the shared key list.
    headers[dst + k] = address | c.bits << 20 | c.shift << 23;
  }
  if (bits) {
    const address = words.store(keys, n);
    for (let k = 0; k < 5; k++) headers[dst + k] |= (address >>> (4 * k)) << 28;
  }
}

// Keeping a part contiguous in virtual vertex space lets the common
// 12-triangle boxes, cylinders and other profiles share local indices.
// Long profiles and simplified tiles can use as many spans as needed.
function topology(index, ids, ends) {
  const spans = [], bytes = new Dictionary(Uint8Array), local = new Uint8Array(3072);
  const owner = new Uint32Array(ids.length);
  for (let k = 0; k < ends.length; k++) owner.fill(k, k ? ends[k-1] : 0, ends[k]);
  for (let i = 0; i < index.length;) {
    const part = owner[index[i]];
    let first = part ? ends[part - 1] : 0, limit = ends[part];
    if (limit - first > 256) {
      // A sliding window avoids splitting every triangle that crosses
      // a 256-vertex boundary in a tube or an extruded outline.
      let min = index[i], max = min;
      for (let j = i + 1; j < index.length && j - i < local.length; j++) {
        const v = index[j];
        if (owner[v] !== part || v - min >= 256 || max - v >= 256) break;
        min = Math.min(v, min);
        max = Math.max(v, max);
      }
      first = min;
      limit = Math.min(first + 256, limit);
    }
    let n = 0;
    for (; i < index.length && n < local.length; i++) {
      const v = index[i];
      if (v < first || v >= limit) break;
      local[n++] = v - first;
    }
    if (!n || part === undefined) throw Error('Invalid static mesh index');
    spans.push(i - n, ids[first], bytes.store(local, n));
  }
  spans.push(index.length, 0, 0);
  return { spans:Uint32Array.from(spans), local:bytes.finish() };
}

/**
 * A Float16BufferAttribute's values as raw half-float bits, the form packPages
 * stores. three r186 kept those bits in a Uint16Array; r187+ holds the values
 * in a Float16Array, or a Float32Array where the runtime has none.
 */
export function halfBits(array) {
  if (array instanceof Uint16Array) return array.slice();
  if (array.BYTES_PER_ELEMENT === 2) return new Uint16Array(array.buffer.slice(array.byteOffset, array.byteOffset + array.byteLength));
  const out = new Uint16Array(array.length);
  for (let i = 0; i < array.length; i++) out[i] = DataUtils.toHalfFloat(array[i]);
  return out;
}

export function packPages(attributes, index, ends) {
  const { position, normal, color, uv, ironContact, wireRadius, aRib } = attributes;
  if ((ironContact && wireRadius) || (aRib && (ironContact || wireRadius))) throw Error('Overlapping page channels');
  const columns = [
    new Column(position, 3), new Column(position, 3, 1), new Column(position, 3, 2),
    new Column(normal, 3, 0, normal instanceof Float32Array ? 3 : 2),
    new Column(color, 3, 0, color instanceof Float32Array ? 3 : 2),
    new Column(uv, 2), new Column(uv, 2, 1),
    wireRadius || aRib ? new Column(wireRadius ?? aRib, 1) : new Column(ironContact, 2),
  ];
  let pages = 0, start = 0;
  for (const end of ends) {
    if (end < start || end > position.length / 3) throw Error('Invalid static mesh part');
    pages += Math.ceil((end - start) / PAGE);
    start = end;
  }
  if (!pages || start * 3 !== position.length || pages > 262144) throw Error('Invalid static mesh size');
  const words = new Dictionary(Uint32Array), keys = new Uint32Array(PAGE);
  const headers = new Uint32Array(Math.ceil(pages * 8 / 1024) * 1024);
  const ids = new Uint32Array(start);
  let page = 0;
  start = 0;
  for (const end of ends) {
    while (start < end) {
      const n = Math.min(PAGE, end - start);
      storePage(columns, start, n, headers, page * 8, words, keys);
      for (let j = 0; j < n; j++) ids[start + j] = page * PAGE + j;
      start += n;
      page++;
    }
  }
  // Leave the normal Three path intact on overflow.
  if (words.length > ADDRESS + 1) throw Error('Static mesh exceeds the page dictionary');
  return { headers, values:words.finish(1024), ...topology(index, ids, ends) };
}

// Ranges can start inside any source triangle list. Find its first span,
// then stream forward without allocating a subarray per span or per tile.
export function expandIndices({spans, local}, out, dest, start, end) {
  let lo = 0, hi = spans.length / 3 - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (spans[3 * mid] <= start) lo = mid;
    else hi = mid;
  }
  for (let s = lo * 3; start < end; s += 3) {
    const base = spans[s + 1], next = Math.min(spans[s + 3], end);
    let k = spans[s + 2] + start - spans[s];
    for (; start < next; start++) out[dest++] = base + local[k++];
  }
  return dest;
}

// Optional CPU triangle filtering reads only XYZ, on projection cache
// misses. The normal path never decodes vertex data on the main thread.
export function readPosition({headers, values, floats}, id, target) {
  const h = (id >>> 7) * 8, vertex = id & 127;
  const base = (headers[h] >>> 28) | (headers[h+1] >>> 28) << 4 |
    (headers[h+2] >>> 28) << 8 | (headers[h+3] >>> 28) << 12 | (headers[h+4] >>> 28) << 16;
  const key = values[base + vertex];
  for (let j = 0; j < 3; j++) {
    const field = headers[h+j], width = field >>> 20 & 7, shift = field >>> 23 & 31;
    const slot = width ? (key >>> shift) & ((1 << width) - 1) : vertex * shift;
    target[j] = floats[(field & ADDRESS) + slot];
  }
}
