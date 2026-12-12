// Compare the same pose with and without the two depth-tested cards. A bright
// shader uniform alone can't tell us whether any light cleared the foreground.
(async () => {
  const g = window.__game, qa = window.__qa;
  await qa.ready();
  const vm = g.viewmodel, gl = g.renderer.renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const pixels = () => {
    g.renderer.render(0);
    const rgba = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    if (gl.getError() || gl.isContextLost()) throw Error('Flash readback failed');
    return rgba;
  };
  const results = [];
  qa.releaseAll();
  qa.sim(4);
  // Face the wooden divider, away from the moving targets and score effects.
  g.player.yaw = 0.56;
  g.player.pitch = 0.025;
  try {
    for (const zoom of [false, true]) {
      qa.down('Mouse2', zoom);
      for (const roll of [0.193, 0.626]) {
        qa.sim(1);
        if (Math.abs(g.currentWeapon.adsT - Number(zoom)) > 0.001) throw Error('Unexpected zoom');
        const random = Math.random;
        const samples = [roll, 0.5, 0.5, 0.55];
        Math.random = () => samples.shift() ?? random();
        try { vm.onFire(); } finally { Math.random = random; }
        g.update(1 / 30);
        if (!vm.flash.visible) throw Error('Missing first frame');
        const lit = pixels();
        vm.flash.visible = false;
        const dark = pixels();
        let hot = 0, center = 0, litPixels = 0, colored = 0, red = 0;
        for (let i = 0; i < lit.length; i += 4) {
          const r = lit[i], green = lit[i + 1], b = lit[i + 2];
          const delta = r + green + b - dark[i] - dark[i + 1] - dark[i + 2];
          // Measure the fringe separately. Including the white core would
          // hide a red halo. Amber and yellow have more green than red hues.
          if (r - dark[i] > 45 && delta > 100) {
            litPixels++;
            if (r - b >= 35) {
              colored++;
              if (green - b < 0.4 * (r - b)) red++;
            }
          }
          if (delta < 180 || r < 235 || green < 200 || b < 150) continue;
          hot++;
          const x = i / 4 % w - w / 2, y = Math.floor(i / 4 / w) - h / 2;
          if (Math.hypot(x, y) < h * 0.01) center++;
        }
        const fraction = hot / (w * h);
        const coverage = litPixels / (w * h);
        const row = { zoom, roll, hot, center, fraction, coverage, colored, red };
        if (fraction < 0.0008 || fraction > 0.025 || center ||
            coverage > (zoom ? 0.018 : 0.009) || red > 0.2 * colored) throw Error(JSON.stringify(row));
        results.push(row);
      }
    }
    return results;
  } finally {
    qa.releaseAll();
    vm.flash.reset();
  }
})()
