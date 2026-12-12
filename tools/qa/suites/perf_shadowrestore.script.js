// Isolate the old transfer pattern and the new one in the same build, frozen scene and sun pass.
// Both arms include bounds collection and identical dynamic draws. This is not a full-frame benchmark.
// node tools/qa/submit.mjs perf tools/qa/suites/perf_shadowrestore.json --nowait
(async () => {
  const g = window.__game, R = g.renderer, r = R.renderer, gl = r.getContext();
  const c = g.shadowCache, original = c._blit, clear = r.clear, sm = r.shadowMap, render = sm.render;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), pixel = new Uint8Array(4);
  g.paused = true;
  let arm, calls, triangles;
  c._blit = function (bake) {
    if (!bake && arm === 'A') {
      clear.call(r);
      this.writes.full = true;
    }
    return original.call(this, bake);
  };
  sm.render = function (...args) {
    const n = r.info.render.calls, t = r.info.render.triangles;
    const result = render.apply(this, args);
    calls = r.info.render.calls - n;
    triangles = r.info.render.triangles - t;
    return result;
  };
  const rows = [], queries = [];
  const drain = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  let bakes;
  try {
    for (arm of 'ABBA') { R.primeShadows(); drain(); }
    bakes = c.bakes;
    // Two samples per block, first ABBA, then BAAB. No simulation runs between the samples.
    for (arm of 'ABBABAAB') {
      for (let i = 0; i < 2; i++) {
        const query = ext && gl.createQuery();
        if (query) gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
        const t = performance.now();
        R.primeShadows();
        if (query) gl.endQuery(ext.TIME_ELAPSED_EXT);
        drain();
        rows.push({ arm, calls, triangles, pixels: c.restoredPixels, wallMs: performance.now()-t });
        if (query) queries.push(query);
      }
    }
  } finally {
    c._blit = original;
    sm.render = render;
  }
  const stable = c.bakes === bakes;
  const size = g.level.sun.shadow.map.width;
  for (let tries = 0; tries < 12 && queries.some(q => !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)); tries++) {
    await new Promise(requestAnimationFrame);
  }
  const valid = ext && !gl.getParameter(ext.GPU_DISJOINT_EXT) && queries.every(q => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE));
  queries.forEach((q, i) => {
    if (valid) rows[i].gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(q);
  });
  function summary(arm) {
    const a = rows.filter(row => row.arm === arm);
    const mean = k => a.reduce((sum, row) => sum + row[k], 0) / a.length;
    return { n:a.length, calls:mean('calls'), triangles:mean('triangles'), pixels:mean('pixels'), ratio:mean('pixels')/(size*size),
      wallMs:mean('wallMs'), gpuMs:valid ? mean('gpuMs') : null };
  }
  const A = summary('A'), B = summary('B'), error = gl.getError();
  const ok = stable && !error && A.ratio === 1 && B.ratio > 0 && B.ratio < 1
    && rows.every(row => row.calls === A.calls && row.triangles === A.triangles);
  return { ok, error, stable, size, backend:R.gpuInfo?.name, bots:g.bots.length, A, B, rows };
})()
