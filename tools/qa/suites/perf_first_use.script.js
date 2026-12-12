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
  // Only opt-in jobs measure GPU passes. Keep the ordinary replay
  // usable as a seeded control by setting firstUse.seed without gpuPasses.
  const { seed, gpuPasses, moveAt = 4, detail = false, particlePools = false } = qa.firstUse ?? {};
  if (particlePools && !gpuPasses) throw Error('Particle attribution requires gpuPasses');
  if (!Number.isInteger(moveAt) || moveAt < 4 || moveAt > 7) throw Error('Expected a moveAt tick from 4 to 7');
  // gpuPasses + gpuTimers:false keeps identical Perf captures without WebGL timer queries.
  const noTimers = qa.firstUse?.gpuTimers === false;
  const deviceTimer = gpuPasses && g.renderer.gpuTimer?.available ? g.renderer.gpuTimer : null;
  const timer = noTimers ? null : deviceTimer;
  const gpu = gpuPasses ? { available: !!deviceTimer, ...(noTimers && { timers: false }), windows: [] } : undefined;
  const perf = g.perf;
  const busy = () => deviceTimer && (deviceTimer.enabled || deviceTimer.cur || deviceTimer.stack.length ||
    deviceTimer.passes.length || deviceTimer.pending.length);
  let waiter;
  if (qa._firstUseRunning || g._benchRunning || perf?._profiling || perf?._frame || perf?._waiters?.length || busy()) {
    throw Error('GPU pass capture already active');
  }
  const preserve = (object, key) => {
    const original = Object.getOwnPropertyDescriptor(object, key);
    restore.push(() => {
      if (original) Object.defineProperty(object, key, original);
      else delete object[key];
    });
  };
  // The longer timeline also covers full zoom and the move on release.
  // Leave at least 10 ordinary frames to drain queries without a forced readback.
  const samples = qa.firstUse?.timeline === 'turn' ? 14 : qa.firstUse?.timeline ? 8 : 3;
  const finishWindow = first => {
    const data = timer?.window(), pending = timer?.pending.length;
    const batch = frames.slice(first, first + samples);
    const totals = {}, rows = new Map(batch.map(f => [f.i, {}]));
    if (timer) for (const [tag, duration] of Object.entries(timer.sum)) {
      const [i, label] = tag.split('/');
      const row = rows.get(+i);
      if (row && label) {
        row[label] = +duration.toFixed(3);
        totals[label] = (totals[label] ?? 0) + duration;
      }
    }
    const status = !timer && !noTimers ? 'unavailable' : data?.disjoint ? 'disjoint' :
      frames.slice(first).some(f => f.hidden) || launch.hidden ? 'hidden' :
      batch.some(f => Object.values(f.passCounts).reduce((n, p) => n + p.calls, 0) !== f.draws) ? 'incomplete' :
      noTimers ? 'disabled' :
      pending || data.frames !== samples || !(data.total > 0) || !Number.isFinite(data.total) ||
      batch.some(f => {
        const row = rows.get(f.i);
        return !(row.world > 0) || !(row.viewmodel > 0) ||
          (!!f.passCounts?.pip_scope !== ('pip_scope' in row));
      }) ? 'incomplete' : 'ok';
    if (status === 'ok') for (const f of batch) {
      f.gpuMs = rows.get(f.i);
      f.gpuTotalMs = +Object.values(f.gpuMs).reduce((a, b) => a + b, 0).toFixed(3);
      // Polling reports that earlier results are now available. This is
      // not a presentation timestamp or an exact command completion time.
      f.gpuObservedBy = frames.slice(first).find(row => row.gpuReadyThrough != null && row.gpuReadyThrough >= f.i)?.i;
    }
    const means = Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, +(value / samples).toFixed(3)]));
    gpu.windows.push({ first, last: first + samples - 1, status, frames: data?.frames, pending, disjoint: data?.disjoint,
      meanPassMs: status === 'ok' ? means : null, meanTotalMs: status === 'ok' ? data.total : null });
    timer?.reset();
  };
  // This timer shares the page thread but does not depend on animation callbacks.
  // Timers can be throttled or coalesced. Zero ticks alone cannot prove a hang.
  const heartbeatMs = 25;
  let heartbeat, ticks, hidden;
  const markHidden = () => { hidden = true; };
  let phase = 'launch', launchTimer;
  // Track the images that actually crossed WebGL, including the fast calls.
  // Texture wrappers sharing a Three Source need not cause another upload.
  const uploads = [], imageUploads = new WeakMap();
  const launch = { uploads, timerTicks: 0, maxTimerGapMs: 0,
    qualityAuto: g.settings?.qualityAuto, botTextureLimit: g.assets?.textureBudget?.bot ?? null };
  const noteImage = (image, elapsed) => {
    if (!image?.width || !image.height) return;
    const sample = { w: image.width, h: image.height, ms: +elapsed.toFixed(2), model: null, slot: null };
    uploads.push(sample);
    if (!imageUploads.has(image)) imageUploads.set(image, []);
    imageUploads.get(image).push(sample);
  };
  for (const key of ['getProgramInfoLog', 'getShaderInfoLog', 'getProgramParameter',
    'getActiveUniform', 'getUniformLocation', 'texImage2D', 'texSubImage2D', 'getBufferSubData']) {
    const fn = gl[key];
    preserve(gl, key);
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
    let replayRandom;
    if (Number.isInteger(seed)) {
      // Start the sequence at roster assembly, independent of streaming delays.
      preserve(Math, 'random');
      preserve(g.match, 'start');
      const startMatch = g.match.start, random = Math.random;
      g.match.start = function (...args) {
        let state = seed;
        Math.random = replayRandom = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
        // Let the renderer allocate UUIDs without advancing the replay.
        try { return startMatch.apply(this, args); }
        finally { Math.random = random; }
      };
    }
    // Control runs also replace game.update and may wrap buffer uploads.
    preserve(qa, '_firstUseRunning');
    qa._firstUseRunning = true;
    if (gpu) {
      // Perf.install also wraps game.update. Save the wrapped function before
      // suppressing automatic updates, and restore renderer hooks together.
      for (const key of ['render', 'renderBufferDirect', '__perfWrapped']) preserve(r, key);
      preserve(r.shadowMap, 'render');
      for (const key of ['lastFrame', '_pass', '_inShadow', '_botRoots']) preserve(perf, key);
      perf.install();
      restore.push(() => {
        const index = perf._waiters.indexOf(waiter);
        if (index >= 0) perf._waiters.splice(index, 1);
      });
      if (timer) {
        // Tag the existing non-overlapping GPU pass queries by submission.
        // pop() resumes the outer pass under the same tag, so the nested
        // shadow query remains excluded from world. No new waits or flushes.
        const push = timer.push;
        preserve(timer, 'push');
        timer.push = function (label) {
          return push.call(this, this.on ? phase + '/' + label : label);
        };
        const { framesDone, disjoint, sum } = timer;
        restore.push(() => {
          timer.enabled = false;
          timer.reset();
          Object.assign(timer, { framesDone, disjoint, sum });
        });
        timer.reset();
      }
    }
    const step = g.update;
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
    if (replayRandom) Math.random = replayRandom;
    g.paused = false;
    qa.god();
    qa.place([31.5, 0.06, 3.5], 1.57, 0.25);
    qa.sim(1.1);
    // Suppress automatic game updates while awaiting each browser callback.
    g.update = () => {};
    // Give the eight AmbParticles meshes unique names for Perf's pass | owner | name keys.
    // Their emitted calls can differ by camera even when every pool is populated.
    const poolNames = particlePools && new Map();
    if (particlePools) {
      const pools = { fires: ['smoke', 'embers', 'flameP'], battle: ['flashes', 'tracers', 'fireballs', 'blasts', 'smoke'] };
      for (const [owner, keys] of Object.entries(pools)) for (const key of keys) {
        const mesh = g.ambience?.[owner]?.[key]?.mesh;
        const name = '__qaParticle.' + mesh?.id;
        if (!mesh || poolNames.has(name)) throw Error('Missing or duplicate particle mesh ' + owner + '.' + key);
        preserve(mesh, 'name');
        mesh.name = name;
        poolNames.set(name, owner + '.' + key);
      }
    }
    // Opt-in count of submitted buffer updates. Ignore work between steps,
    // including the extra settling updates before the second trip.
    const buffers = qa.firstUse?.buffers ? { calls: 0, bytes: 0 } : null;
    let writes;
    if (buffers) {
      const sub = gl.bufferSubData;
      preserve(gl, 'bufferSubData');
      gl.bufferSubData = function (target, dst, source, start = 0, count = 0) {
        if (writes) {
          // WebGL2 offsets and lengths are source elements, zero means the remainder.
          const stride = source.BYTES_PER_ELEMENT ?? 1;
          writes.calls++;
          writes.bytes += count ? count * stride : source.byteLength - start * stride;
        }
        return sub.apply(this, arguments);
      };
    }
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
        for (let j = 0; j < 8; j++) step.call(g, 1 / 15);
        end = performance.now();
      }
      ticks = 0;
      hidden = document.hidden;
      await new Promise(requestAnimationFrame);
      const now = performance.now(), tick = i % 24;
      if (tick === 0) { qa.place([31.5, 0.06, 3.5], 1.57, 0.25); qa.releaseAll(); }
      if (tick === 3) qa.down('Mouse2');
      // Delay the first camera cut independently of zoom. At the destination
      // the camera should face the same direction on any shared tick.
      if (tick === moveAt) qa.place([7, 0.08, -23.5], 2.84 + 0.14 * (moveAt - 4), 0.23);
      if (tick > moveAt && tick <= 11) g.player.yaw += 0.14;
      if (tick === 12) { qa.down('Mouse2', false); qa.place([3.7, 0.06, -8.3], 2.7, 0.14); }
      if (tick === 14) qa.tap('Digit2');
      if (tick === 17) qa.place([-5, 0.08, 31.5], -0.22, 0.25);
      if (tick === 20) qa.tap('Digit1');
      if (tick === 21) qa.place([-27.5, 0.07, -4.4], -1.93, 0.25);
      phase = i;
      const programs = info.programs.length, textures = info.memory.textures;
      if (noTimers && busy()) throw Error('GPU pass capture overlap');
      const sample = gpu && tick < samples;
      let capture;
      if (sample) {
        if (perf._waiters.length || timer?.enabled) throw Error('GPU pass capture overlap');
        capture = perf.capture({ detail: detail || particlePools });
        waiter = perf._waiters.at(-1);
        if (timer) timer.enabled = true;
      }
      window.__qaSkipRender = false;
      if (buffers) writes = { calls: 0, bytes: 0 };
      const before = performance.now();
      try { step.call(g, 1 / 15); }
      catch (error) { capture?.catch(() => {}); throw error; }
      window.__qaSkipRender = true;
      const gap = now - end;
      end = performance.now();
      frames.push({ i, gapMs: +gap.toFixed(2), heartbeatTicks: ticks, hidden,
        setupMs: +(before - now).toFixed(2),
        updateMs: +(end - before).toFixed(2),
        programsAdded: info.programs.length - programs, textureDelta: info.memory.textures - textures,
        draws: info.render.calls, slot: g.slot, state: g.currentWeapon.state, adsT: g.currentWeapon.adsT });
      if (buffers) {
        frames.at(-1).bufferSubData = writes;
        buffers.calls += writes.calls;
        buffers.bytes += writes.bytes;
        writes = null;
      }
      if (sample) {
        if (timer) timer.enabled = false;
        // The wrapped update completes capture synchronously, even on error.
        if (perf._waiters.length) throw Error('No frame for GPU pass capture');
        waiter = null;
        const { passes, shadow, objects } = await capture;
        if (detail) frames.at(-1).objects = objects;
        frames.at(-1).passCounts = Object.fromEntries(Object.entries({ ...passes, shadow })
          .map(([name, { calls, tris }]) => [name, { calls, tris }]));
        if (particlePools) {
          const byPass = Object.fromEntries(Object.keys(frames.at(-1).passCounts).map(pass => [pass, {}]));
          for (const [tag, draw] of Object.entries(objects)) {
            const [pass, , name] = tag.split(' | ');
            const id = poolNames.get(name);
            if (id && draw.calls > 0) byPass[pass][id] = draw;
          }
          frames.at(-1).particlePools = byPass;
        }
        if (qa.firstUse.timeline) {
          const { position: { x, y, z }, yaw, pitch } = g.player;
          frames.at(-1).pose = { x, y, z, yaw, pitch, fov: g.renderer.camera.fov };
        }
        frames.at(-1).visibility = { ...g.pvs?.stats, shadowBakes: g.shadowCache?.bakes,
          restoredPixels: g.shadowCache?.restoredPixels };
      }
      if (timer) {
        const row = frames.at(-1);
        row.gpuReadyThrough = timer.framesDone ? i - tick + timer.framesDone - 1 : null;
        row.gpuPending = timer.pending.length;
      }
      if (gpu && tick === 23) finishWindow(i - 23);
      if (gl.isContextLost()) throw Error('Lost context in first-use replay at ' + i);
    }
    return { launchMs, launch, moveAt, heartbeatMs, quality: g.renderer.features.name, size: g.renderer.internalSize,
      bots: g.bots.length, slots: g.inventory.map(w => w.id),
      marks: g.perf.marks, frames, calls, ...(buffers && { bufferSubData: buffers }), ...(seed != null && { seed }), ...(gpu && { gpu }) };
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
