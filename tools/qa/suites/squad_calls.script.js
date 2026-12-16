// The isolated page runs a live match. Meter the spatial voice before the muted master.
(async () => {
  const g = __game, { audio, player, squadCalls: calls } = g;
  const check = (ok, message) => { if (!ok) throw Error(message); };
  check(g.mode.key === 'tdm' && g.match.state === 'live' && !g.paused && calls.loading, 'Missing live TDM roster');
  const seat = calls.roster.find(s => s.bot.team === player.team && s.voice === 'lead');
  check(seat?.bot.alive, 'Expected a living teammate');
  const tick = g.update.bind(g), bot = seat.bot;
  // Hold AI and the frame loop during real-time audio measurements. Advance
  // only to the next eligible sample on the match clock, through Game.update.
  g.update = () => {};
  for (const b of g.bots) b.update = () => {};
  calls.random = () => 0;
  const step = () => {
    if (!g.paused) g.time = Math.max(g.time, calls.sampleAt, calls.ready, seat.ready);
    tick(1 / 60);
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  audio.init();
  await Promise.race([Promise.all([audio.resume(), calls.loading]), wait(15000)]);
  check(audio.running, 'Audio did not start');
  const clips = [...audio.buffers].filter(([key]) => key.startsWith('call_'));
  check(clips.length === 27, 'Decoded ' + clips.length + ' of 27 lines');
  for (const [id, buffers] of clips) {
    check(buffers.length === 1 && buffers[0] instanceof AudioBuffer &&
      buffers[0].getChannelData(0).some(v => Math.abs(v) > .001), 'Missing or silent recording ' + id);
  }

  bot.position.copy(player.position).addScaledVector(player.right(), 2);
  bot.spawnProtect = 0;
  audio.updateListener(g.renderer.camera);
  const voice = key => {
    const source = calls.active?.source;
    check(calls.active?.bot === bot && source instanceof AudioBufferSourceNode &&
      source.buffer === audio.buffers.get(key)?.[0], 'Expected teammate recording ' + key);
    const moving = audio._moving.get(source);
    check(moving?.cue.kind === 'voice' && moving.follow().equals(bot.head), 'Missing positional voice');
    return { source, pan: moving.pan };
  };
  const stop = async (source, reason) => {
    const ended = new Promise(resolve => source.addEventListener('ended', resolve, { once: true }));
    step();
    check(!calls.active, reason + ' retained the active call');
    await Promise.race([ended, wait(1500)]);
    check(!audio._moving.has(source), reason + ' left a live source');
  };

  player.stats.kills++;
  step();
  const first = voice('call_good-work');
  const meter = audio.ctx.createAnalyser(), samples = new Float32Array(meter.fftSize);
  first.pan.connect(meter);
  let peak = 0;
  for (let i = 0; i < 12 && peak < .0001; i++) {
    await wait(25);
    meter.getFloatTimeDomainData(samples);
    for (const v of samples) peak = Math.max(peak, Math.abs(v));
  }
  first.pan.disconnect(meter);
  check(peak > .0001, 'Silent spatial output');
  g.paused = true;
  await stop(first.source, 'Pause');
  g.paused = false;
  g.settings.squadCalls = false;
  bot.stats.kills++;
  step();
  check(!calls.active, 'Spoke while disabled');
  g.settings.squadCalls = true;
  step();
  check(!calls.active, 'Replayed a muted event');
  bot.lastHitTime = g.time;
  step();
  const second = voice('call_attack');
  g.settings.squadCalls = false;
  await stop(second.source, 'Mute');
  return { decoded: clips.length, peak, pauseStopped: true, mutedEventSkipped: true, reenabled: true, muteStopped: true };
})()
