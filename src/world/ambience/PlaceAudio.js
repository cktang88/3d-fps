import { Vector3 } from 'three';

// Emit from the open side of each grille or housing. Positions are metres,
// followed by the outer radius, peak gain and recording playback rate.
// Different phase and motor speeds keep paired machines from comb filtering.
const places = {
  caldera: [
    ['West drum', 'fan', -2.78,2.26,-4.22, 18,.125,.93],
    ['West return', 'fan', -7.22,2.26,.22, 17,.105,.87],
    ['East drum', 'fan', 2.78,2.26,4.22, 18,.125,.99],
    ['East return', 'fan', 7.22,2.26,-.22, 17,.105,1.02],
    ['Boiler west', 'fan', -7.76,3.14,17.77, 18,.16,.73],
    ['Boiler east', 'fan', 7.76,3.14,22.23, 18,.16,.79],
    ['Boiler west inner', 'fan', -5.24,3.14,17.77, 13,.124,.76],
    ['Boiler east inner', 'fan', 5.24,3.14,22.23, 13,.124,.78],
    ['Cold run pump west', 'generator', -17.55,1.7,-25.56, 21,.123,1.10],
    ['Cold run pump east', 'generator', 17.81,1.7,-35.06, 21,.123,1.04],
    ['Gallery switchgear', 'fan', 4.12,4.7,-10.67, 11,.067,1.24],
    ['Intake west', 'fan', -35.63,3.8,0, 16,.072,1.15],
    ['Intake east', 'fan', 35.63,3.8,0, 16,.072,1.10],
  ],
  // Project harbour sound onto the inner face of the glass windbreak.
  tideway: [
    ['West mooring', 'water', -22.4,1.4,-25.55, 24,.165,1],
    ['East mooring', 'water', 22.4,1.4,-25.55, 24,.165,.93],
    ['Ferry berth', 'ferry', -7,6,-25.55, 31,.122,1],
    ['Breakwater', 'gulls', 12,9,-25.55, 29,.075,1],
    ['West tram', 'rail', -12.6,1.36,19.86, 18,.134,.94],
    ['East tram', 'rail', 12.6,1.36,19.86, 18,.134,1.04],
    ['Café cooler', 'fan', -8.1,1.5,5.78, 10,.06,1.20],
    // Just under the departures board (TidewayHall BOARD bottom edge at 2.9 m).
    ['Departures', 'fan', 0,2.78,0, 17,.062,1.18],
    ['West gate vent', 'fan', -32.2,4.49,0, 15,.1,1.01],
    ['East gate vent', 'fan', 32.2,4.49,0, 15,.1,1.07],
  ],
  depot: [
    ['Warehouse west', 'fan', -9,6.25,-31.2, 21,.155,.86],
    ['Warehouse east', 'fan', 9,6.25,-31.2, 21,.155,.80],
    ['Warehouse power', 'generator', 13.8,1.45,-45.6, 18,.141,1],
    ['Dispatch AC', 'fan', -4.5,4.5,44.98, 18,.119,1.16],
    ['Dispatch terminal', 'fan', .45,1.38,35.4, 8,.049,1.26],
    ['Pump house', 'generator', 15,1.55,-16, 13,.11,1.06],
    ['Sorting office', 'fan', 3.5,6.28,41.8, 14,.066,1.23],
    ['West freight yard', 'rail', -55,7,-8, 39,.114,.89],
    ['East freight yard', 'rail', 55,7,19, 39,.114,1.05],
  ],
  orchard: [
    ['West cypress', 'birds', -22.8,6,-20.2, 27,.107,.96],
    ['East cypress', 'birds', 22.8,6,-20.2, 27,.112,1.07],
    ['Olive grove', 'birds', 4.77,4.5,-2.78, 22,.088,1],
    ['West trellis', 'insects', -16.78,1.4,19, 24,.095,.94],
    ['East trellis', 'insects', 15.91,1.4,30.21, 24,.095,1.06],
    ['Vines', 'insects', 3,1.8,20, 16,.069,1],
  ],
  saffron: [
    ['Fountain', 'fountain', -2.6,2.92,-1, 21,.182,1],
    ['West air conditioner', 'fan', -24.74,4.18,-8, 11,.086,1.09],
    ['East air conditioner', 'fan', 24.74,4.18,-13.5, 11,.086,1.18],
    ['West shops', 'market', -19,3.1,15.1, 18,.074,.97],
    ['East shops', 'market', 19,3.1,15.1, 18,.074,1.02],
    ['Silk souk', 'market', -.4,2.6,23.8, 18,.094,1],
    ['West garden', 'birds', -22.4,4.6,-26.2, 29,.111,1.08],
    ['East garden', 'birds', 22.4,4.6,-26.2, 29,.109,.96],
  ],
  keel: [
    ['West genset', 'generator', -13.5,1.32,4.93, 17,.14,.92],
    ['East genset', 'generator', 13.5,1.32,-4.93, 17,.14,1.03],
    ['Mill drive west', 'fan', -6,2.48,18.87, 15,.138,.76],
    ['Mill drive east', 'fan', 5.2,2.48,24.95, 15,.132,.83],
    ['West cliffs', 'gulls', -24,9,-28, 37,.09,.95],
    ['East cliffs', 'gulls', 24,8,-25.3, 37,.085,1.03],
  ],
};

export function createPlaceMix(mapId) {
  return places[mapId].map(([name, sample, x, y, z, radius, level, rate]) => ({
    name, sample, pos: new Vector3(x,y,z), radius, level, rate,
    gain: 0, cutoff: 0, pan: 0, blocked: false, voice: null,
  }));
}

// Keep this calculation independent of the audio clock for map inspection.
// Listener right is horizontal even when looking up or down. A small diffuse
// center around each emitter avoids flipping hard left/right while passing it.
export function updatePlaceMix(sources, listener, level, physics) {
  const { pos, fwd } = listener;
  const heading = Math.max(.01, Math.hypot(fwd.x, fwd.z));
  const indoors = level.isIndoors(pos);
  const { time, weather } = level.conditions ?? {};
  for (const s of sources) {
    const d2 = pos.distanceToSquared(s.pos);
    if (d2 >= s.radius * s.radius) {
      s.pan = s.gain = 0;
      s.blocked = false;
      s.cutoff = 1200;
      continue;
    }
    const d = Math.sqrt(d2), x = d / s.radius;
    const side = (s.pos.z - pos.z) * fwd.x - (s.pos.x - pos.x) * fwd.z;
    s.pan = .82 * side / (heading * Math.sqrt(4 + d2));
    s.blocked = !physics.lineOfSight(pos, s.pos);
    const acrossDoor = indoors !== level.isIndoors(s.pos);
    const falloff = (1 - x) ** 2 * (1 + 2*x);
    let gain = s.level * falloff;
    if (s.sample === 'birds' || s.sample === 'insects') {
      if (weather === 'rain') gain *= .32;
      if (s.sample === 'birds' && time === 'dusk') gain *= .32;
      if (s.sample === 'insects' && time !== 'dusk') gain *= .52;
    }
    s.gain = gain * (s.blocked ? .24 : 1) * (acrossDoor ? .64 : 1);
    s.cutoff = s.blocked ? 960 : (acrossDoor ? 4300 : 15000) * (1 - .58*x);
  }
}

// Match the rain particle test for open roofs, including a rotated container.
// A covered walkway muffles rain but need not sound like an enclosed room.
export function underRoof(level, pos) {
  for (const b of level.rainShelters) {
    if (!b.containsPoint(pos)) continue;
    const f = b.footprint;
    if (!f) return true;
    const x = pos.x - (b.min.x + b.max.x) * .5;
    const z = pos.z - (b.min.z + b.max.z) * .5;
    if (Math.abs(x*f.x + z*f.y) <= f.z && Math.abs(z*f.x - x*f.y) <= f.w) return true;
  }
  return false;
}

export class PlaceAudio {
  constructor(game) {
    this.game = game;
    this.sources = createPlaceMix(game.level.mapId);
    this.remaining = 0;
    this.sheltered = false;
  }

  load() {
    const audio = this.game.audio;
    const samples = new Set(this.sources.map(s => s.sample));
    return Promise.all([...samples].map(key => audio.load('place_' + key, './assets/audio/places/' + key + '.ogg')));
  }

  // Create each looping voice once, on first approach after decoding. All
  // occurrences share a single buffer. Resume a frozen graph in place.
  update(dt) {
    const { audio, level, physics } = this.game;
    if (!audio.running || (this.remaining -= dt) > 0) return;
    this.remaining = .08;
    updatePlaceMix(this.sources, audio.listener, level, physics);
    const { ctx } = audio, t = ctx.currentTime;
    const inside = level.isIndoors(audio.listener.pos);
    this.sheltered = inside || underRoof(level, audio.listener.pos);
    const wind = inside ? .012 : this.sheltered ? .032 : level.mapId === 'keel' ? .074 : .05;
    if (wind !== this.wind) {
      this.wind = wind;
      audio.windGain?.setTargetAtTime(wind, t, .22);
    }
    for (let i = 0; i < this.sources.length; i++) {
      const s = this.sources[i];
      if (!s.voice) {
        if (!s.gain) continue;
        const buffer = audio.buffers.get('place_' + s.sample)?.[0];
        if (!buffer) continue;
        const loop = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
        const gain = ctx.createGain(), pan = ctx.createStereoPanner();
        loop.buffer = buffer;
        loop.loop = true;
        loop.playbackRate.value = s.rate;
        filter.type = 'lowpass';
        filter.Q.value = -.5;
        filter.frequency.value = s.cutoff;
        pan.pan.value = s.pan;
        gain.gain.value = 0;
        loop.connect(filter).connect(gain).connect(pan).connect(audio.sfx);
        loop.start(t, (i * .618034 % 1) * buffer.duration);
        s.voice = { loop, filter, gain, pan, lastGain: 0, lastCutoff: s.cutoff, lastPan: s.pan };
      }
      const v = s.voice;
      // An existing automation curve converges on its own. Turning in
      // place should only schedule stereo changes, and resting none.
      if (s.gain !== v.lastGain) {
        v.gain.gain.setTargetAtTime(s.gain, t, .095);
        v.lastGain = s.gain;
      }
      if (!s.gain) continue;
      if (s.cutoff !== v.lastCutoff) {
        v.filter.frequency.setTargetAtTime(s.cutoff, t, .095);
        v.lastCutoff = s.cutoff;
      }
      if (s.pan !== v.lastPan) {
        v.pan.pan.setTargetAtTime(s.pan, t, .04);
        v.lastPan = s.pan;
      }
    }
  }
}
