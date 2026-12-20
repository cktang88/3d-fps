// Used by tools/qa/readme_views.mjs tideway --fast-render. The runner
// serializes this function into the game. Compare *all* passes of a
// fixed native frame, including an A/A control. Readback stalls rule out
// using this as a frame-rate benchmark.
function compareFrame(checkSun) {
  const g = window.__game, R = g.renderer, r = R.renderer, f = R.fastRender;
  const gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const pixels = new Uint8Array(w * h * 4), saved = {
    enabled:f.enabled, batch:f.batch, triangles:f.triangles, cullClusters:f.cullClusters,
  };
  const direct = r.renderBufferDirect, paused = g.paused;
  const sun = g.level.sun, cast = sun.castShadow, dark = R.darkSun;
  const shadowAllocated = !!sun.shadow.map;
  let reference, groups;
  const rows = [];
  try {
    g.paused = true;
    r.renderBufferDirect = function (cam, world, geometry, material, object, group) {
      const counts = r.info.render, calls = counts.calls, tris = counts.triangles;
      const result = direct.apply(this, arguments);
      const name = (cam === R.camera ? 'world/' : 'other/') +
        (object.name || material.name || object.type + '-' + material.type);
      const bucket = groups.get(name) || { name, calls:0, triangles:0 };
      bucket.calls += counts.calls - calls;
      bucket.triangles += counts.triangles - tris;
      groups.set(name, bucket);
      return result;
    };
    const modes = ['warm','off','repeat','batch','default','combined'];
    if (checkSun) modes.push('legacySun');
    for (const mode of modes) {
      if (mode === 'legacySun') { sun.castShadow = true; R.darkSun = false; }
      f.enabled = ['batch','default','combined'].includes(mode);
      f.batch = true;
      f.cullClusters = mode !== 'batch';
      f.triangles = mode === 'combined';
      const before = { ...f };
      groups = new Map();
      r.info.reset();
      R.render(0, 0, false);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const error = gl.getError();
      if (error || gl.isContextLost()) throw Error('WebGL error in ' + mode + ' ' + error);
      if (mode === 'warm') continue;
      if (mode === 'off') reference = pixels.slice();
      let changed = 0, max = 0, sum = 0;
      for (let i = 0; i < pixels.length; i++) {
        const diff = Math.abs(reference[i] - pixels[i]);
        if (diff) { changed++; sum += diff; max = Math.max(max, diff); }
      }
      rows.push({ mode, calls:r.info.render.calls, triangles:r.info.render.triangles,
        clustered:f.culledTriangles - before.culledTriangles,
        tested:f.tested - before.tested, removed:f.removed - before.removed,
        packs:f.batchPacks - before.batchPacks, reused:f.batchReuses - before.batchReuses,
        changed, max, mean:sum/pixels.length,
        largest:[...groups.values()].sort((a,b)=>b.triangles-a.triangles).slice(0,16) });
    }
    return { w,h, saved, eye:R.camera.position.toArray(), cast, dark, shadowAllocated, rows };
  } finally {
    Object.assign(f, saved);
    sun.castShadow = cast;
    R.darkSun = dark;
    r.renderBufferDirect = direct;
    g.paused = paused;
  }
}

export function addFastRenderCheck(job) {
  const views = job.views.filter(v=>['hall','tram','walk'].includes(v.name));
  for (const v of views)
    job.views.push({ ...v, name:v.name+'-fast', shot:false, read:'('+compareFrame.toString()+')('+(v===views.at(-1))+')' });
  job.timeoutS += views.length * 600;
}
