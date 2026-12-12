// Run from a fresh menu. Require the first Range draw to use a program
// already compiled at boot, without needing the gallery or canvas then.
(async () => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  if (g.started || !g.menu.isOpen || g.match.gallery) throw Error('Expected a fresh menu before Range');
  const programs = new Set(r.info.programs), direct = r.renderBufferDirect;
  const skip = window.__qaSkipRender, dt = window.__qaFixedDt;
  const restore = [], queries = [];
  let drawing = false, program, drawMs, draws = 0;
  try {
    // Log discovery work on this object only. Other passes can legitimately compile.
    for (const key of ['linkProgram', 'getProgramInfoLog', 'getShaderInfoLog', 'getActiveUniform', 'getActiveAttrib']) {
      const desc = Object.getOwnPropertyDescriptor(gl, key), fn = gl[key];
      gl[key] = function () {
        if (drawing) queries.push(key);
        return fn.apply(this, arguments);
      };
      restore.push(() => desc ? Object.defineProperty(gl, key, desc) : delete gl[key]);
    }
    g.menu.close();
    await g.startMatch('range');
    const gallery = g.match.gallery.root;
    r.renderBufferDirect = function (camera, scene, geometry, material, object) {
      if (object !== gallery || camera !== view.camera) return direct.apply(this, arguments);
      if (this.getRenderTarget() !== view.composer.inputBuffer) throw Error('Expected the world HDR target');
      const before = r.info.render.calls, start = performance.now();
      drawing = true;
      try { return direct.apply(this, arguments); }
      finally {
        drawing = false;
        drawMs = performance.now() - start;
        program = r.properties.get(material).currentProgram;
        draws += r.info.render.calls - before;
      }
    };
    g.paused = false;
    window.__qaFixedDt = 1 / 60;
    window.__qaSkipRender = false;
    const frame = g.frame;
    await new Promise(requestAnimationFrame);
    if (document.hidden || g.frame !== frame + 1 || gl.isContextLost() || gl.getError() || draws !== 1) {
      throw Error('Missing or invalid first gallery submission');
    }
    if (!programs.has(program) || queries.length) throw Error('Cold gallery program, discovery calls ' + queries.length);
    return { checked: true, draws, drawMs, program: program.id, queries, preset: view.features.name };
  } finally {
    r.renderBufferDirect = direct;
    while (restore.length) restore.pop()();
    window.__qaSkipRender = skip;
    window.__qaFixedDt = dt;
  }
})()
