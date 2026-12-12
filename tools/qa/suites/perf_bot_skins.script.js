// Count real texture transfers separately from palette calculations. The
// independent CPU checks and buffer copies make this unsuitable for timing.
(async () => {
  const g = window.__game, q = window.__qa, R = g.renderer, r = R.renderer, gl = r.getContext();
  const restore = [], skins = new Set(), matrix = R.camera.matrixWorld.clone();
  const check = (ok, why) => { if (!ok) throw Error('Bot skins: ' + why); };
  function patch(obj, key, wrap) {
    const old = Object.getOwnPropertyDescriptor(obj, key);
    obj[key] = wrap(obj[key]);
    restore.push(() => old ? Object.defineProperty(obj, key, old) : delete obj[key]);
  }
  const skip = window.__qaSkipRender, god = g.settings.godMode;
  const ring = window.__uploadRing, oldRing = ring.enabled;
  const total = {}, rows = [], uploaded = new WeakMap();
  const bits = a => new Uint32Array(a.buffer, a.byteOffset, a.length);
  const identical = (a, b) => a?.length === b.length && b.every((x, i) => x === a[i]);
  let pass, seen, images, main, flatten;
  function stats() {
    return total[pass] ??= { updates: 0, calculations: 0, repeated: 0, uploads: 0, bytes: 0, duplicateBytes: 0, draws: 0 };
  }
  const wrapPass = (which, fn) => function (...args) {
    const previous = pass;
    pass = which(...args);
    try { return fn.apply(this, args); } finally { pass = previous; }
  };
  function verify(skin) {
    const out = new Float32Array(skin.bones.length * 16);
    skin.bones.forEach((b, i) => matrix.multiplyMatrices(b.matrixWorld, skin.boneInverses[i]).toArray(out, 16 * i));
    check(out.every((n, i) => Number.isFinite(n) && n === skin.boneMatrices[i]), 'stale palette in ' + pass);
  }
  try {
    g.menu.close();
    await g.startMatch('control');
    g.paused = false;
    q.god(); q.releaseAll(); q.place([37.5, 0.05, -32], 0, -0.075);
    const step = g.update.bind(g);
    patch(g, 'update', () => () => {});
    patch(g.nav, 'update', () => () => {});
    // Hold positions in the loading bay while animation and visibility run normally.
    for (const [i, bot] of g.bots.entries()) {
      const row = Math.floor(i / 5);
      bot.position.set(37.5 + (i % 5 - 2) * 1.18 + 0.18 * (row - 1), 0.05, -38.2 - row * 1.45);
      bot.velocity.set(0, 0, 0); bot.yaw = Math.PI; bot.pitch = 0;
      patch(bot, 'update', () => dt => bot.model.update(dt, bot));
      bot.model.model.traverse(o => { if (o.isSkinnedMesh) skins.add(o.skeleton); });
    }
    check(g.bots.length === 15 && skins.size === 15, 'expected one independent skin per actor');
    window.__qaSkipRender = true;
    for (let i = 0; i < 28; i++) step(1 / 30);
    if (q.ring != null) ring.enabled = !!q.ring;
    patch(r, 'render', fn => wrapPass((s, c) => s !== R.scene ? 'other' :
      c === g.viewmodel.scopeCam ? 'scope' : c === R.camera ? 'main' : 'aux', fn));
    patch(r.shadowMap, 'render', fn => wrapPass(() => 'shadow', fn));

    // Skeleton.update writes each result to boneMatrices via Matrix4.toArray.
    patch(matrix.constructor.prototype, 'toArray', fn => function (dst, offset) {
      if (flatten && dst === flatten.boneMatrices && offset === 0) {
        stats().calculations++;
        if (seen.has(flatten)) stats().repeated++;
      }
      return fn.apply(this, arguments);
    });
    for (const skin of skins) patch(skin, 'update', fn => function () {
      stats().updates++;
      flatten = skin;
      try { fn.apply(this, arguments); } finally { flatten = null; }
      verify(skin);
      seen.add(skin);
    });
    patch(r, 'renderBufferDirect', fn => function (cam, scene, geometry, material, mesh) {
      const s = mesh?.skeleton;
      if (skins.has(s)) {
        check(seen.has(s), 'missing update');
        verify(s);
        if (mesh.bindMode === 'attached') check(matrix.copy(mesh.matrixWorld).invert().equals(mesh.bindMatrixInverse), 'bind');
      }
      const before = r.info.render.calls;
      const result = fn.apply(this, arguments);
      if (skins.has(s) && r.info.render.calls > before) {
        check(identical(uploaded.get(s.boneTexture), bits(s.boneMatrices)), 'stale texture in ' + pass);
        stats().draws++;
        if (pass === 'main') main.add(s);
      }
      return result;
    });
    for (const key of ['texImage2D', 'texSubImage2D']) patch(gl, key, fn => function (...args) {
      const data = args.find(a => a instanceof Float32Array);
      if (data) for (const s of skins) if (s.boneMatrices === data) {
        const words = bits(data).slice(), p = stats();
        p.uploads++; p.bytes += data.byteLength;
        if (identical(images.get(s), words)) p.duplicateBytes += data.byteLength;
        images.set(s, words);
        uploaded.set(s.boneTexture, words);
        break;
      }
      return fn.apply(this, args);
    });
    for (let i = 0; i < 6; i++) {
      if (i === 1) { q.down('Mouse2'); for (let j = 0; j < 18; j++) step(1 / 30); }
      await new Promise(requestAnimationFrame);
      check(!document.hidden && !gl.isContextLost(), 'hidden or lost');
      pass = 'outside'; seen = new Set(); images = new Map(); main = new Set();
      window.__qaSkipRender = false;
      step(1 / 60);
      window.__qaSkipRender = true;
      check(main.size === 15, 'incomplete main draw');
      rows.push({ frame: g.frame, main: main.size, skins: seen.size });
    }
    const sum = key => Object.values(total).reduce((n, p) => n + p[key], 0);
    check(!gl.getError() && total.scope?.draws && total.shadow?.draws, 'missing passes or GL error');
    check(sum('uploads') && sum('calculations'), 'no observed work');
    return { ring: ring.enabled, rows, total, updates: sum('updates'), calculations: sum('calculations'),
      repeated: sum('repeated'), uploads: sum('uploads'), bytes: sum('bytes'), duplicateBytes: sum('duplicateBytes') };
  } finally {
    while (restore.length) restore.pop()();
    q.releaseAll(); ring.enabled = oldRing; g.settings.godMode = god; window.__qaSkipRender = skip;
  }
})()
