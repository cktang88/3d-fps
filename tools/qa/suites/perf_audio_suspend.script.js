// Exercise a real, muted Web Audio graph without starting a match or advancing the game.
(async () => {
  const g = window.__game, audio = g.audio, ambient = g.ambience.audio;
  if (g.started || !g.menu.isOpen || g.renderer.features.name !== 'Low' || audio.ctx) {
    throw Error('Expected a fresh Low menu before audio activation');
  }
  const frame = g.frame, sample = Symbol('short sample'), restore = [];
  const replace = (object, key, value) => {
    const prior = Object.getOwnPropertyDescriptor(object, key);
    object[key] = value;
    restore.push(() => prior ? Object.defineProperty(object, key, prior) : delete object[key]);
  };
  const bounded = async (promise, label) => {
    let timer;
    try {
      await Promise.race([promise, new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(label + ' timed out')), 5000);
      })]);
    } finally { clearTimeout(timer); }
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  try {
    replace(g, 'update', () => {});
    audio.init();
    const ctx = audio.ctx;
    await bounded(audio.resume(), 'Initial unlock');
    if (ctx.state !== 'running') throw Error('Audio did not unlock');
    // Start the normal looping beds first. Exercise the already initialized
    // ambience path, which must still check the clock on every effect.
    ambient.update(0);
    if (!ambient.ready) throw Error('Ambient audio did not initialize');
    audio.buffers.set(sample, [ctx.createBuffer(1, Math.ceil(ctx.sampleRate / 20), ctx.sampleRate)]);

    const counts = () => ({ buffers: 0, oscillators: 0 });
    const suspended = counts(), resumed = counts(), fresh = counts();
    let phase = suspended;
    for (const [node, key] of [[AudioBufferSourceNode, 'buffers'], [OscillatorNode, 'oscillators']]) {
      const start = node.prototype.start;
      replace(node.prototype, 'start', function (...args) {
        const result = start.apply(this, args);
        if (this.context === ctx) phase[key]++;
        return result;
      });
    }
    const emit = () => {
      const source = audio.play(sample, { pitchVar: 0, reverb: 0 });
      audio.heartbeat();
      ambient.crackle(audio.listener.pos, 2, 30);
      return source;
    };
    await bounded(ctx.suspend(), 'Suspend');
    const frozen = ctx.currentTime;
    const rounds = 4;
    for (let i = 0; i < rounds; i++) {
      emit();
      await wait(20);
    }
    if (ctx.state !== 'suspended' || ctx.currentTime !== frozen) throw Error('Audio clock did not freeze');
    phase = resumed;
    await bounded(audio.resume(), 'Resume');
    await wait(120);
    if (ctx.state !== 'running') throw Error('Audio clock did not resume');
    phase = fresh;
    const source = emit();
    if (!source) throw Error('New sample was dropped after resume');
    await bounded(new Promise(resolve => source.addEventListener('ended', resolve, { once: true })), 'Sample playback');
    if (ctx.currentTime <= frozen) throw Error('Audio clock stayed frozen during playback');
    const report = { rounds, suspended, resumed, fresh, audioSeconds: ctx.currentTime - frozen };
    if (suspended.buffers || suspended.oscillators || resumed.buffers || resumed.oscillators ||
        fresh.buffers !== 3 || fresh.oscillators !== 2 || g.frame !== frame) {
      throw Error('Unexpected source starts or game tick ' + JSON.stringify(report));
    }
    return report;
  } finally {
    for (const undo of restore.reverse()) undo();
    audio.buffers.delete(sample);
    if (audio.ctx?.state === 'suspended') audio.resume();
  }
})();
