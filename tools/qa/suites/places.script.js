// Test the shipped assets, player gesture and audio graph, including the
// transition under the pier. The runner holds the game clock between frames.
(async () => {
  const { audio, ambience: { places } } = __game;
  audio.init();
  await audio.resume();
  if (!audio.running) throw Error('Audio did not start');
  const keys = [...new Set(places.sources.map(s => 'place_' + s.sample))];
  const until = performance.now() + 15000;
  while (!keys.every(k => audio.has(k)) && performance.now() < until)
    await new Promise(resolve => setTimeout(resolve, 50));
  if (keys.length !== 5 || !keys.every(k => audio.buffers.get(k)?.length === 1))
    throw Error('Expected one decoded buffer per Tideway recording');
  const ferry = places.sources.find(s => s.sample === 'ferry');
  audio.listener.fwd.set(1, 0, 0);
  audio.listener.pos.set(-8, 4.67, -18.9);
  places.update(.2);
  const open = ferry.gain, voice = ferry.voice;
  if (!(open > 0 && voice && !places.sheltered && !ferry.blocked && ferry.pan < 0))
    throw Error('Ferry should be clear and to the left on the promenade');
  const meter = audio.ctx.createAnalyser();
  voice.pan.connect(meter);
  await new Promise(resolve => setTimeout(resolve, 400));
  const samples = new Float32Array(meter.fftSize);
  meter.getFloatTimeDomainData(samples);
  voice.pan.disconnect(meter);
  if (!samples.some(v => Math.abs(v) > .00001)) throw Error('Ferry loop is silent');
  audio.listener.pos.set(-7, 1.67, -19.9);
  places.update(.2);
  if (!(places.sheltered && ferry.blocked && ferry.gain < open * .3 && ferry.cutoff < 1000))
    throw Error('Expected cover and a muffled ferry under the pier');
  await audio.ctx.suspend();
  places.update(.2);
  await audio.resume();
  places.update(.2);
  if (!audio.running || ferry.voice !== voice) throw Error('Voice lost on resume');
  return { keys, open, covered: ferry.gain, lowpass: ferry.cutoff, rate: voice.loop.buffer.sampleRate };
})()
