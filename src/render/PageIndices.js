// Source and reproducible build command for PageIndices.wasm are in
// PageIndices.wat. Browsers without SIMD keep the scalar decoder.
export async function loadPageIndices() {
  try {
    const response = await fetch(new URL('./PageIndices.wasm', import.meta.url));
    if (response.ok) return await WebAssembly.compile(await response.arrayBuffer());
  } catch { /* unsupported SIMD, offline or a blocked request */ }
}

export const STREAM_SIZE = 3 * 65536;

// A single fixed arena for this level. Put the draw stream first, then
// the read-only topology. Neither growth nor copying is needed in play.
export function pageArena(results, module) {
  if (!module || !results.length) return;
  let bytes = STREAM_SIZE * 4;
  for (const {pages} of results) {
    bytes += pages.spans.byteLength + Math.ceil(pages.local.byteLength / 4) * 4;
  }
  const units = Math.ceil(bytes / 65536);
  let memory, expand;
  try {
    memory = new WebAssembly.Memory({initial:units, maximum:units});
    expand = new WebAssembly.Instance(module, {env:{memory}}).exports.expand;
  } catch { return; }
  const output = new Uint32Array(memory.buffer, 0, STREAM_SIZE);
  let offset = output.byteLength;
  for (const {pages} of results) {
    const spans = new Uint32Array(memory.buffer, offset, pages.spans.length);
    offset += spans.byteLength;
    const local = new Uint8Array(memory.buffer, offset, pages.local.length);
    offset += Math.ceil(local.byteLength / 4) * 4;
    spans.set(pages.spans);
    local.set(pages.local);
    pages.spans = spans;
    pages.local = local;
  }
  return {output, expand, bytes:memory.buffer.byteLength};
}
