// Put the light beside the B2 jamb, clear of the middle of the approach.
// The collision body, electrical cutout and concrete pad share this centre.
export const receivingLight = [56.96, 3.36];

// [left edge, right edge, z, which end is open, bay]. Stagger the returns so the
// back aisle remains continuous without exposing a straight shot down the strip.
export const depotReturns = [
  [-57.85, -52, -17.25, 1, 0], [-55.5, -50, 16.75, -1, 2],
  [53.8, 57.85, -17.25, -1, 0], [51.5, 55.6, 16.75, 1, 2],
  [-54.65, -50, -22.95, -1, 0], [-54.65, -50, -2.25, -1, 1],
  [-54.65, -50, 2.25, -1, 1], [-54.65, -50, 27.4, -1, 2],
];

export function buildSpawnBays(level) {
  const trim = { nav: false, collide: false, map: false, cast: false };
  for (const [left, right, z] of depotReturns) {
    const x = (left + right) / 2, w = right - left;
    level.box('concreteDirty', x, 1.8, z, w, 3.6, 0.34, { uv: 2.5 });
    level.box('concrete', x, 3.61, z, w + 0.08, 0.08, 0.42, trim);
  }
}
