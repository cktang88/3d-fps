// For pools that fully rewrite slots [0, count) on each update. Three clears
// updateRanges after an upload. Reuse one descriptor per attribute and let a
// later update replace the pending prefix when simulation outruns drawing.
export function instanceUpdates(...attributes) {
  const ranges = attributes.map(() => ({ start: 0, count: 0 }));
  return count => {
    if (!count) return;
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i], range = ranges[i];
      range.count = count * (attr.stride ?? attr.itemSize);
      attr.updateRanges[0] = range;
      attr.needsUpdate = true;
    }
  };
}

// A ring only rewrites consecutive slots. Keep the tail and the wrapped head
// until Three consumes them, even if several simulation steps fall between draws.
export function ringUpdates(...attributes) {
  const pending = attributes.map(attr => {
    // Three clears ranges on bufferSubData but not on initial bufferData.
    attr.onUpload(attr.clearUpdateRanges);
    return [{ start: 0, count: 0 }, { start: 0, count: 0 }];
  });
  return (slot, reset) => {
    for (let i = 0; i < attributes.length; i++) {
      const attr = attributes[i], ranges = attr.updateRanges;
      if (reset) attr.clearUpdateRanges();
      const size = attr.itemSize, start = slot * size;
      let last = ranges[ranges.length - 1];
      if (!last || start < last.start) {
        last = pending[i][ranges.length];
        last.start = start;
        last.count = size;
        ranges.push(last);
      } else {
        // Further laps before the next draw cannot enlarge a full range.
        last.count = Math.max(last.count, start + size - last.start);
      }
      attr.needsUpdate = true;
    }
  };
}
