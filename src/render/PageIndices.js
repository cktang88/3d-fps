// PageIndices.c is the source of PageIndices.wasm. See docs/PERF.md
// for the reproducible build. Browsers without SIMD keep the JS path.
export async function loadPageIndices() {
  try {
    const response = await fetch(new URL('./PageIndices.wasm', import.meta.url));
    if (response.ok) return await WebAssembly.compile(await response.arrayBuffer());
  } catch { /* unsupported SIMD, offline or a blocked request */ }
}

export const STREAM_SIZE = 3 * 65536;

// Keep the compiler's stack in the first 8 KiB. The remaining space
// before the output stream holds 16 doubles and 4096 projected points.
// Never grow the arena in play: Three holds views of this same memory.
const RESERVE = 2 * 65536;
export function pageArena(results, module) {
  if (!module || !results.length) return;
  let bytes = RESERVE + STREAM_SIZE * 4;
  for (const {pages} of results) {
    for (const a of [pages.headers,pages.values,pages.spans,pages.local]) {
      bytes += Math.ceil(a.byteLength / 4) * 4;
    }
  }
  const units = Math.ceil(bytes / 65536);
  let memory, commands;
  try {
    memory = new WebAssembly.Memory({initial:units, maximum:units});
    commands = new WebAssembly.Instance(module, {env:{memory}}).exports;
  } catch { return; }
  const output = new Uint32Array(memory.buffer, RESERVE, STREAM_SIZE);
  const matrix = new Float64Array(memory.buffer, 8192, 16);
  const cache = new Uint8Array(memory.buffer, 16384, 4096 * 24);
  let offset = RESERVE + output.byteLength;
  for (const {pages} of results) {
    for (const key of ['headers','values','spans','local']) {
      const source = pages[key];
      const view = new source.constructor(memory.buffer, offset, source.length);
      view.set(source);
      pages[key] = view;
      offset += Math.ceil(view.byteLength / 4) * 4;
    }
  }
  let stamp = 0;
  function filter(pages, count, m, side, width, height) {
    if (++stamp === 0x8000000) {
      cache.fill(0);
      stamp = 1;
    }
    matrix.set(m);
    return commands.filter(output.byteOffset, count, matrix.byteOffset, pages.headers.byteOffset,
      pages.values.byteOffset, cache.byteOffset, side, width, height, stamp);
  }
  return {output, expand:commands.expand, filter, bytes:memory.buffer.byteLength};
}
