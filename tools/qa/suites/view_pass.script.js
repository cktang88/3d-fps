// Exercise both compositor paths and a live switch back to the Low preset.
(async () => {
  const g = window.__game, Q = window.__qa, vm = g.viewmodel;
  const engine = g.renderer, r = engine.renderer, sm = r.shadowMap;
  await Q.ready();
  Q.god();
  Q.freezeBots();
  Q.sim(3);
  let views, maps;
  const draw = r.render, shadows = sm.render, result = [];
  const saved = { ...g.settings };
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  r.render = function (scene, ...args) {
    if (scene === engine.viewScene) views++;
    return draw.call(this, scene, ...args);
  };
  sm.render = function (lights, ...args) {
    if (this.enabled && (this.needsUpdate || this.autoUpdate) && lights.includes(vm.vmSun)) maps++;
    return shadows.call(this, lights, ...args);
  };
  try {
    for (const [quality, upscaling, fsrViewmodel] of [[2, 'off', 'internal'], [2, 'balanced', 'output'], [0, 'balanced', 'internal']]) {
      Object.assign(g.settings, {quality, upscaling, fsrViewmodel, dynamicRes: false, qualityAuto: false, renderScale: 1});
      engine.applySettings();
      const output = fsrViewmodel === 'output';
      assert(!!engine.fsrPass.viewmodel === output && engine.viewPass.enabled !== output, 'Wrong compositor path');
      // Keep the model in direct sunlight even when the random starting bay has a roof.
      vm._sunK = vm._sunTarget = 1;
      vm._lightTimer = 1;
      window.__qaSkipRender = false;
      for (let frame = 0; frame < 2; frame++) {
        views = maps = 0;
        g.update(1 / 60);
        const size = vm.vmSun.shadow.map?.width;
        result.push({quality, upscaling, fsrViewmodel, views, maps, size});
        assert(views === 1 && maps === Number(quality > 0), JSON.stringify(result));
        if (quality) assert(size === engine.features.vmShadow, 'Missing or stale shadow map');
        assert(!r.getContext().getError(), 'WebGL error');
      }
      views = maps = 0;
      engine.render(1 / 60, 0, false);
      assert(views === 0 && maps === 0, 'Hidden scene still rendered');
      assert(!!engine.fsrPass.viewmodel === output && engine.viewPass.enabled !== output, 'Hidden frame changed routing');
      g.update(1 / 60);
      assert(views === 1 && maps === Number(quality > 0), 'Model did not resume correctly');
      assert(!r.getContext().getError(), 'WebGL error on return');
    }
    return result;
  } finally {
    window.__qaSkipRender = true;
    r.render = draw;
    sm.render = shadows;
    Object.assign(g.settings, saved);
    engine.applySettings();
    Q.cleanup();
  }
})()
