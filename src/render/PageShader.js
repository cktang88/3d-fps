import { DataTexture, RedIntegerFormat, RGBAIntegerFormat, UnsignedIntType } from 'three';

// StaticPages stores two RGBA32UI texels per header, followed logically
// by a pool of single R32UI words. Both rows are 4 KiB. No filtering,
// mipmaps, colour conversion or float texture extension is involved.
export function pageTextures({headers, values}) {
  function texture(data, width, format) {
    const t = new DataTexture(data, width, data.length / 1024, format, UnsignedIntType);
    t.needsUpdate = true;
    return { value:t };
  }
  return { pageHeaders:texture(headers, 256, RGBAIntegerFormat),
    pageValues:texture(values, 1024, RedIntegerFormat) };
}

export function pageFormat(a) {
  const flags = [];
  if (a.normal.array instanceof Float32Array) flags.push('FULL_NORMAL');
  if (!a.color) flags.push('NO_TINT');
  // A half-float tint is packed as half bits, whatever three stores it in.
  else if (!a.color.isFloat16BufferAttribute && a.color.array instanceof Float32Array) flags.push('FULL_TINT');
  if (!a.uv) flags.push('NO_UV');
  if (a.aRib) flags.push('RIB');
  if (a.wireRadius) flags.push('CABLE');
  if (a.ironContact) flags.push('CONTACT');
  return flags.map(k => '#define PAGE_' + k + '\n').join('');
}

const reader = `
uniform highp usampler2D pageHeaders;
uniform highp usampler2D pageValues;
uvec4 pageHeader(uint i) {
  return texelFetch(pageHeaders, ivec2(i & 255u, i >> 8u), 0);
}
uint pageWord(uint i) {
  return texelFetch(pageValues, ivec2(i & 1023u, i >> 10u), 0).r;
}
uint pageSlot(uint field, uint key, uint vertex) {
  uint bits = (field >> 20u) & 7u, shift = (field >> 23u) & 31u;
  return bits == 0u ? shift * vertex : ((key >> shift) & ((1u << bits) - 1u));
}
uint pageScalar(uint field, uint key, uint vertex) {
  return pageWord((field & 1048575u) + pageSlot(field, key, vertex));
}
vec3 pageTriple(uint field, uint key, uint vertex) {
  uint i = (field & 1048575u) + pageSlot(field, key, vertex) * 3u;
  return uintBitsToFloat(uvec3(pageWord(i), pageWord(i+1u), pageWord(i+2u)));
}
void readPage(uint id, out vec3 point, out vec3 n, out vec3 tint,
              out vec2 tex, out vec2 contact, out float radius, out float rib) {
  uint first = (id >> 7u) * 2u, vertex = id & 127u;
  uvec4 a = pageHeader(first), b = pageHeader(first + 1u);
  uint address = (a.x >> 28u) | ((a.y >> 28u) << 4u) | ((a.z >> 28u) << 8u)
    | ((a.w >> 28u) << 12u) | ((b.x >> 28u) << 16u);
  uint key = pageWord(address + vertex);
  point = uintBitsToFloat(uvec3(pageScalar(a.x, key, vertex), pageScalar(a.y, key, vertex), pageScalar(a.z, key, vertex)));
  #ifdef PAGE_FULL_NORMAL
  n = pageTriple(a.w, key, vertex);
  #else
  uint ni = (a.w & 1048575u) + pageSlot(a.w, key, vertex) * 2u;
  n = vec3(unpackSnorm2x16(pageWord(ni)), unpackSnorm2x16(pageWord(ni + 1u)).x);
  #endif
  #ifdef PAGE_NO_TINT
  tint = vec3(1.0);
  #elif defined(PAGE_FULL_TINT)
  tint = pageTriple(b.x, key, vertex);
  #else
  uint ci = (b.x & 1048575u) + pageSlot(b.x, key, vertex) * 2u;
  tint = vec3(unpackHalf2x16(pageWord(ci)), unpackHalf2x16(pageWord(ci + 1u)).x);
  #endif
  #ifdef PAGE_NO_UV
  tex = vec2(0.0);
  #else
  tex = uintBitsToFloat(uvec2(pageScalar(b.y, key, vertex), pageScalar(b.z, key, vertex)));
  #endif
  contact = vec2(0.0);
  radius = rib = 0.0;
  #ifdef PAGE_CONTACT
  contact = unpackUnorm2x16(pageScalar(b.w, key, vertex));
  #elif defined(PAGE_CABLE)
  radius = unpackHalf2x16(pageScalar(b.w, key, vertex)).x;
  #elif defined(PAGE_RIB)
  rib = uintBitsToFloat(pageScalar(b.w, key, vertex));
  #endif
}
`;

// Local variables shadow Three's attribute declarations. The normal,
// contact, cable and PBR chunks still see their original inputs.
const setup = `
  vec3 position, normal, color;
  vec2 uv, ironContact;
  float wireRadius, aRib;
  readPage(uint(gl_VertexID), position, normal, color, uv, ironContact, wireRadius, aRib);
`;

export function readPages(material, textures, format = '') {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  // Derived finishes can delegate to this hook at compile time (the
  // promenade deck delegates to steel). Three passes the drawing
  // material's own defines by reference. Only that material owns the
  // vertex source. A delegated hook must keep the ordinary appearance
  // edits without substituting a different mesh's coordinates.
  material.defines = {...material.defines};
  material.onBeforeCompile = function (shader, renderer) {
    const owned = shader.defines === material.defines;
    previous.call(this, shader, renderer);
    if (!owned) return;
    Object.assign(shader.uniforms, textures);
    shader.vertexShader = format + reader + shader.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/, s => s + setup);
  };
  material.customProgramCacheKey = () => key() + '|static-pages|' + format;
  material.needsUpdate = true;
}
