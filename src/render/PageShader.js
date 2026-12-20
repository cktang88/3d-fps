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
void readPage(uint id, out vec3 point, out vec3 n, out vec3 tint,
              out vec2 tex, out vec2 contact, out float radius) {
  uint first = (id >> 7u) * 2u, vertex = id & 127u;
  uvec4 a = pageHeader(first), b = pageHeader(first + 1u);
  uint address = (a.x >> 28u) | ((a.y >> 28u) << 4u) | ((a.z >> 28u) << 8u)
    | ((a.w >> 28u) << 12u) | ((b.x >> 28u) << 16u);
  uint key = pageWord(address + vertex);
  point = uintBitsToFloat(uvec3(pageScalar(a.x, key, vertex), pageScalar(a.y, key, vertex), pageScalar(a.z, key, vertex)));
  uint ni = (a.w & 1048575u) + pageSlot(a.w, key, vertex) * 2u;
  uint ci = (b.x & 1048575u) + pageSlot(b.x, key, vertex) * 2u;
  n = vec3(unpackSnorm2x16(pageWord(ni)), unpackSnorm2x16(pageWord(ni + 1u)).x);
  tint = vec3(unpackHalf2x16(pageWord(ci)), unpackHalf2x16(pageWord(ci + 1u)).x);
  tex = uintBitsToFloat(uvec2(pageScalar(b.y, key, vertex), pageScalar(b.z, key, vertex)));
  uint extra = pageScalar(b.w, key, vertex);
  contact = unpackUnorm2x16(extra);
  radius = unpackHalf2x16(extra).x;
}
`;

// Local variables shadow Three's attribute declarations. The normal,
// contact, cable and PBR chunks still see their original inputs.
const setup = `
  vec3 position, normal, color;
  vec2 uv, ironContact;
  float wireRadius;
  readPage(uint(gl_VertexID), position, normal, color, uv, ironContact, wireRadius);
`;

export function readPages(material, textures) {
  const previous = material.onBeforeCompile;
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = function (shader, renderer) {
    previous.call(this, shader, renderer);
    Object.assign(shader.uniforms, textures);
    shader.vertexShader = reader + shader.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/, s => s + setup);
  };
  material.customProgramCacheKey = () => key() + '|static-pages';
  material.needsUpdate = true;
}
