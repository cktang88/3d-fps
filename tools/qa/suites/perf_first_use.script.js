// One pass through several visibility cells, a zoom and both inventory slots.
// Repeat it on the same page to distinguish first use from steady state.
// Keep the callback gap separate from the time inside the game.
(async () => {
  const g = window.__game, qa = window.__qa;
  const r = g.renderer.renderer, info = r.info;
  const update = g.update, skip = window.__qaSkipRender, god = g.settings.godMode;
  const ownUpdate = Object.hasOwn(g, 'update');
  const gl = r.getContext(), restore = [];
  const frames = [], calls = [];
  // This timer shares the page thread but does not depend on animation callbacks.
  // Timers can be throttled or coalesced. Zero ticks alone cannot prove a hang.
  const heartbeatMs = 25;
  let heartbeat, ticks, hidden;
  const markHidden = () => { hidden = true; };
  let phase = 'launch', launchTimer;
  // Track the images that actually crossed WebGL, including the fast calls.
  // Texture wrappers sharing a Three Source need not cause another upload.
  const uploads = [], imageUploads = new WeakMap();
  const launch = { uploads, timerTicks: 0, maxTimerGapMs: 0 };
  const noteImage = (image, elapsed) => {
    if (!image?.width || !image.height) return;
    const sample = { w: image.width, h: image.height, ms: +elapsed.toFixed(2), model: null, slot: null };
    uploads.push(sample);
    if (!imageUploads.has(image)) imageUploads.set(image, []);
    imageUploads.get(image).push(sample);
  };
  for (const key of ['getProgramInfoLog', 'getShaderInfoLog', 'getProgramParameter',
    'getActiveUniform', 'getUniformLocation', 'texImage2D', 'texSubImage2D', 'getBufferSubData']) {
    const fn = gl[key], descriptor = Object.getOwnPropertyDescriptor(gl, key);
    restore.push(() => {
      if (descriptor) Object.defineProperty(gl, key, descriptor);
      else delete gl[key];
    });
    gl[key] = function (...args) {
      const start = performance.now();
      const result = fn.apply(this, args);
      const elapsed = performance.now() - start;
      if (phase === 'launch' && (key === 'texSubImage2D' || key === 'texImage2D')) noteImage(args.at(-1), elapsed);
      if (elapsed >= 4) calls.push({ phase, key, ms: +elapsed.toFixed(2) });
      return result;
    };
  }
  try {
    hidden = document.hidden;
    document.addEventListener('visibilitychange', markHidden);
    g.menu.close();
    const start = performance.now();
    let last = start;
    const mark = () => {
      const now = performance.now();
      launch.maxTimerGapMs = Math.max(launch.maxTimerGapMs, +(now - last).toFixed(2));
      last = now;
    };
    launchTimer = setInterval(() => { launch.timerTicks++; mark(); }, heartbeatMs);
    await g.startMatch('tdm');
    const launchMs = performance.now() - start;
    mark();
    launch.hidden = hidden || document.hidden;
    clearInterval(launchTimer);
    launchTimer = undefined;
    phase = 'leadIn';
    // Resolve the owners after timing the launch. Mip and material aliases get
    // the first matching binding. An unrecognized image stays unattributed.
    const sources = g.gunModels?.src || {};
    const keys = new Map(Object.entries(sources).map(([k, root]) => [root, k]));
    launch.roster = g.bots.map(bot => bot.weapon?.id);
    for (const bot of g.bots) {
      const model = keys.get(bot.model?._propSource) ?? bot.weapon?.stats?.model;
      bot.model?.weaponObj?.traverse(o => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const [slot, t] of Object.entries(m)) {
            if (!t?.isTexture) continue;
            for (const sample of imageUploads.get(t.image) || []) {
              if (sample.slot === null) Object.assign(sample, { model, slot });
            }
          }
        }
      });
    }
    g.paused = false;
    qa.god();
    qa.place([31.5, 0.06, 3.5], 1.57, 0.25);
    qa.sim(1.1);
    // Suppress automatic game updates while awaiting each browser callback.
    g.update = () => {};
    let end = performance.now();
    heartbeat = setInterval(() => {
      // Runner logs survive even if the callback never returns.
      if (++ticks === 200) console.warn('[first-use] waiting for callback ' + frames.length +
        ' after ' + Math.round(performance.now() - end) + ' ms (200 timer ticks), hidden=' + hidden);
    }, heartbeatMs);
    for (let i = 0; i < 48; i++) {
      if (i === 24) {
        // Finish re-equipping before the second zoom. Exclude this work from the next gap.
        phase = 'settle';
        for (let j = 0; j < 8; j++) update.call(g, 1 / 15);
        end = performance.now();
      }
      ticks = 0;
      hidden = document.hidden;
      await new Promise(requestAnimationFrame);
      const now = performance.now(), tick = i % 24;
      if (tick === 0) { qa.place([31.5, 0.06, 3.5], 1.57, 0.25); qa.releaseAll(); }
      if (tick === 3) qa.down('Mouse2');
      if (tick === 4) qa.place([7, 0.08, -23.5], 2.84, 0.23);
      if (tick >= 5 && tick <= 11) g.player.yaw += 0.14;
      if (tick === 12) { qa.down('Mouse2', false); qa.place([3.7, 0.06, -8.3], 2.7, 0.14); }
      if (tick === 14) qa.tap('Digit2');
      if (tick === 17) qa.place([-5, 0.08, 31.5], -0.22, 0.25);
      if (tick === 20) qa.tap('Digit1');
      if (tick === 21) qa.place([-27.5, 0.07, -4.4], -1.93, 0.25);
      phase = i;
      const programs = info.programs.length, textures = info.memory.textures;
      window.__qaSkipRender = false;
      const before = performance.now();
      update.call(g, 1 / 15);
      window.__qaSkipRender = true;
      const gap = now - end;
      end = performance.now();
      frames.push({ i, gapMs: +gap.toFixed(2), heartbeatTicks: ticks, hidden,
        setupMs: +(before - now).toFixed(2),
        updateMs: +(end - before).toFixed(2),
        programsAdded: info.programs.length - programs, textureDelta: info.memory.textures - textures,
        draws: info.render.calls, slot: g.slot, state: g.currentWeapon.state, adsT: g.currentWeapon.adsT });
      if (gl.isContextLost()) throw Error('Lost context in first-use replay at ' + i);
    }
    return { launchMs, launch, heartbeatMs, quality: g.renderer.features.name, size: g.renderer.internalSize,
      bots: g.bots.length, slots: g.inventory.map(w => w.id),
      marks: g.perf.marks, frames, calls };
  } finally {
    if (launchTimer !== undefined) clearInterval(launchTimer);
    if (heartbeat !== undefined) clearInterval(heartbeat);
    document.removeEventListener('visibilitychange', markHidden);
    if (ownUpdate) g.update = update;
    else delete g.update;
    window.__qaSkipRender = skip;
    qa.releaseAll();
    qa.god(god);
    for (const reset of restore) reset();
  }
})()
