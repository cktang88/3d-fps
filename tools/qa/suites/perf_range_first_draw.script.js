// Run from a fresh menu. Require the first Range draw to use a program
// already compiled at boot, without needing the gallery or canvas then.
(async () => {
  const g = window.__game, view = g.renderer, r = view.renderer, gl = r.getContext();
  if (g.started || !g.menu.isOpen || g.match.gallery) throw Error('Expected a fresh menu before Range');
  const programs = new Set(r.info.programs), direct = r.renderBufferDirect;
  const skip = window.__qaSkipRender, dt = window.__qaFixedDt;
  const restore = [], queries = [];
  const expectShadows = window.__qaRangePreset === 'Medium';
  if (view.features.name !== window.__qaRangePreset || g.viewmodel.vmShadowOn !== expectShadows) {
    throw Error('Wrong graphics preset or shadow setting');
  }
  const shadows = { rigid: 0, skinned: 0 };
  let drawing = false, program, drawMs, draws = 0;
  try {
    // Log discovery work on the gallery and foreground shadows only. Other passes can legitimately compile.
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
      const panel = object === gallery && camera === view.camera;
      if (!panel) {
        if (!material.isMeshDepthMaterial) return direct.apply(this, arguments);
        let root = object;
        while (root && root !== view.viewCamera) root = root.parent;
        if (!root) return direct.apply(this, arguments);
      } else if (this.getRenderTarget() !== view.composer.inputBuffer) throw Error('Expected the world HDR target');
      const before = r.info.render.calls, start = performance.now();
      drawing = true;
      try { return direct.apply(this, arguments); }
      finally {
        drawing = false;
        const p = r.properties.get(material).currentProgram, count = r.info.render.calls - before;
        if (panel) {
          drawMs = performance.now() - start;
          program = p;
          draws += count;
        } else {
          if (!programs.has(p)) throw Error('Cold foreground shadow on ' + object.name);
          if (camera !== g.viewmodel.vmSun.shadow.camera) throw Error('Unexpected shadow camera');
          if (object === g.viewmodel.rig.fp.mesh) shadows.skinned += count;
          else if (!object.isSkinnedMesh) shadows.rigid += count;
        }
      }
    };
    g.paused = false;
    window.__qaFixedDt = 1 / 60;
    window.__qaSkipRender = false;
    const frame = g.frame;
    await new Promise(requestAnimationFrame);
    if (g.recovery.failures || g.recovery.blocked) throw Error('Game caught a failed frame during Range startup');
    if (document.hidden || g.frame !== frame + 1 || gl.isContextLost() || gl.getError() || draws !== 1) {
      throw Error('Missing or invalid first gallery submission');
    }
    if (!programs.has(program) || queries.length) throw Error('Unexpected shader discovery on first draw');
    if (expectShadows ? !(shadows.rigid && shadows.skinned) : shadows.rigid || shadows.skinned) {
      throw Error('Unexpected foreground shadow coverage');
    }
    return { checked: true, draws, drawMs, program: program.id, queries, shadows, preset: view.features.name };
  } finally {
    r.renderBufferDirect = direct;
    while (restore.length) restore.pop()();
    window.__qaSkipRender = skip;
    window.__qaFixedDt = dt;
  }
})()
