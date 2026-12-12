// For pools that fully rewrite slots [0, count) on each update. Three clears
// updateRanges after an upload. Reuse one descriptor per attribute and let a
// later update replace the pending prefix when simulation outruns drawing.
export function instanceUpdates(...attributes) {
  const ranges = attributes.map(() => ({ start: 0, count: 0 }));
  return count => {
    if (!count) return;
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i], range = ranges[i];
      range.count = count * attr.itemSize;
      attr.updateRanges[0] = range;
      attr.needsUpdate = true;
    }
  };
}
