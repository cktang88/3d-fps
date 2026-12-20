// One static volume per daylight map. The three RGBA8 slabs share a single
// sampler. Y starts a cell below the paving for steps and drainage trenches.
export const daylightGrids = {
  orchard: [120, 20, 120],
  saffron: [148, 21, 112],
  depot: [198, 24, 198],
  caldera: [148, 24, 128],
  keel: [156, 23, 120],
};
export const pitch = 0.625;
export const headerSize = 28; // format, map name (8), 16 bytes of input fingerprint
export const originFor = ([nx,,nz]) => [-nx * pitch / 2, -pitch, -nz * pitch / 2];
export const gridLabel = id => 'DL01' + id.padEnd(8);

// The baker groups channels and takes first differences along X before
// compression. Reconstruct the original z, slab, y, x, rgba memory order.
export function decodeDaylight(id, bytes) {
  if (!Object.hasOwn(daylightGrids, id)) return null;
  const [nx,ny,nz] = daylightGrids[id];
  const cells = nx * ny * nz;
  if (bytes.length !== headerSize + cells * 12 ||
      String.fromCharCode(...bytes.subarray(0,12)) !== gridLabel(id)) return null;
  const out = new Uint8Array(cells * 12);
  let j = headerSize;
  for (let s = 0; s < 3; s++) for (let c = 0; c < 4; c++) {
    for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) {
      let i = (((z * 3 + s) * ny + y) * nx) * 4 + c;
      let value = 0;
      for (let x = 0; x < nx; x++, i += 4) {
        value = (value + bytes[j++]) & 255;
        out[i] = value;
      }
    }
  }
  return out;
}
