import { BufferAttribute, BufferGeometry, StreamDrawUsage } from 'three';
import { expandIndices } from './StaticPages.js';
import { readPages } from './PageShader.js';
import { STREAM_SIZE } from './PageIndices.js';

// The rain shelter pass overrides every world material. It needs the
// original depth shader with the same vertex source as the colour draw.
function override(pages, material) {
  const overrides = pages.overrides ??= new WeakMap();
  let m = overrides.get(material);
  if (!m) {
    m = material.clone();
    readPages(m, pages.textures, pages.format);
    overrides.set(material, m);
    const release = () => {
      material.removeEventListener('dispose', release);
      overrides.delete(material);
      m.dispose();
    };
    material.addEventListener('dispose', release);
  }
  return m;
}

// One 768 KiB element stream per renderer. Only the ranges selected by
// the current camera are expanded. WebGL consumes each update in order.
// Always stop on a triangle boundary, even inside a shared index pattern.
export function pageDraws(direct) {
  let upload;
  function staging(pages) {
    const output = pages?.arena?.output;
    if (!upload || (output && output !== upload.index.array)) {
      const indices = new BufferAttribute(output ?? new Uint32Array(STREAM_SIZE), 1);
      upload = new BufferGeometry().setIndex(indices.setUsage(StreamDrawUsage));
    }
    return upload;
  }

  function draw(eye, world, geometry, material, object, list, join) {
    const {pages, drawRange:range} = geometry;
    const stream = staging(pages).index, original = geometry.index;
    const m = material === object.material ? material : override(pages, material);
    const start = range.start, count = range.count;
    let n = 0;
    try {
      geometry.index = stream;
      range.start = 0;
      const length = list ? list.length : 2;
      for (let k = 0; k < length; k += 2) {
        let from = list ? list[k] : start;
        const end = Math.min(pages.count, from + (list ? list[k + 1] : count));
        while (from < end) {
          const to = Math.min(end, from + stream.count - n);
          if (pages.arena) {
            const {spans, local} = pages;
            pages.arena.expand(spans.byteOffset, spans.length / 3 - 1, local.byteOffset, stream.array.byteOffset + n * 4,
              pages.offset + from, pages.offset + to);
          } else expandIndices(pages, stream.array, n, pages.offset + from, pages.offset + to);
          n += to - from;
          from = to;
          if (n === stream.count || !join || k + 2 === length) {
            stream.clearUpdateRanges();
            stream.addUpdateRange(0, n);
            stream.needsUpdate = true;
            range.count = n;
            direct.call(this, eye, world, geometry, m, object, null);
            n = 0;
          }
        }
      }
    } finally {
      geometry.index = original;
      range.start = start;
      range.count = count;
    }
  }

  return {draw, staging};
}
