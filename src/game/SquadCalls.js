import { CALL_BANK } from './CallBank.js';

const lines = Object.values(CALL_BANK).flat();
const cast = [...new Set(lines.map(line => line.voice))];

// Events are sampled off the match clock. Only a new event can produce a
// line. Never queue chatter behind another call, menu, download or death.
export class SquadCalls {
  constructor(game, random = Math.random) {
    this.game = game;
    this.random = random;
    this.history = new Map();
  }

  // Two short decode jobs at a time, independent of the level load barrier.
  async load() {
    const { audio } = this.game;
    let index = 0;
    const worker = async () => {
      while (index < lines.length) {
        const { id } = lines[index++];
        if (!audio.has('call_' + id)) await audio.load('call_' + id, './assets/audio/calls/' + id + '.ogg');
      }
    };
    await Promise.all([worker(), worker()]);
  }

  start() {
    this.stop();
    const { bots, player, mode, time, settings } = this.game;
    this.roster = [];
    if (!mode.teams || this.game._benchRunning) return;
    // Keep a consistent performer over a bot's lives. Mix the voices on
    // each team, even if the opposing roster starts halfway through a cycle.
    const seats = [0,0];
    for (const bot of bots) {
      const voice = cast[seats[bot.team]++ % cast.length];
      this.roster.push({ bot, voice, ready:0, kills:bot.stats.kills });
    }
    if (!this.roster.length) return;
    if (settings.squadCalls !== false && !this.loading) this.loading = this.load();
    this.status = mode.control?.status;
    this.owned = this.status === 'friendly';
    this.kills = player.stats.kills;
    this.sampleAt = time;
    this.ready = time + 5;
    this.recent = null;
  }

  stop() {
    // A short fade, not a cut mid-word (which clicks).
    const source = this.active?.source;
    if (source && !this.game.audio?.fadeOut?.(source)) source.stop();
    this.active = null;
  }

  update() {
    const { player, time, match, settings, mode, audio } = this.game;
    if (!this.roster?.length) return;
    const enabled = match.state === 'live' && settings.squadCalls !== false && player.alive && audio.running;
    if (this.active && (!enabled || !this.active.bot.alive)) this.stop();
    if (time < this.sampleAt) return;
    this.sampleAt = time + .16;
    if (enabled && !this.loading) this.loading = this.load();
    const control = mode.control, status = control?.status;
    const secured = status === 'friendly' && status !== this.status;
    const lost = status === 'enemy' && this.status !== status && this.owned;
    if (status === 'friendly' || status === 'enemy' || status === 'open') this.owned = status === 'friendly';
    this.status = status;
    const praise = player.stats.kills > this.kills;
    this.kills = player.stats.kills;
    const canTalk = enabled && !this.active && time >= this.ready;
    let best = 0, speaker, event;
    for (const seat of this.roster) {
      const b = seat.bot;
      const hit = time - b.lastHitTime < .4 || b.suppression > .46;
      const reload = b.weapon?.state === 'reload';
      const seen = b.target?.alive && b.memory.get(b.target);
      const visible = !!(seen?.spotted && seen.visible);
      const cue = b.attention;
      const heard = cue?.kind === 'sound' && cue.until > time && cue.at <= time;
      const inZone = control?.contains(b.position);
      const ally = b.team === player.team;
      let kind;
      if (hit && !seat.hit) kind = 'pressure';
      else if (ally && praise) kind = 'praise';
      else if (ally && secured && inZone) kind = 'secure';
      else if (ally && lost) kind = 'loss';
      else if (b.stats.kills > seat.kills) kind = 'down';
      else if (visible && !seat.visible) kind = 'spot';
      else if (reload && !seat.reload) kind = 'reload';
      else if (ally && inZone && !seat.inZone) kind = status === 'friendly' ? 'hold' : 'push';
      else if (ally && b.goal === 'assist' && !seat.assisting) kind = 'push';
      else if (heard && !visible && cue.at !== seat.heardAt) kind = 'heard';
      seat.hit = hit;
      seat.reload = reload;
      seat.visible = visible;
      seat.inZone = inZone;
      seat.assisting = b.goal === 'assist';
      seat.kills = b.stats.kills;
      if (heard) seat.heardAt = cue.at;

      if (!kind || !canTalk || !b.alive || b.spawnProtect > 0 || seat.ready > time) continue;
      // Only let nearby opponents give away things the listener could
      // already hear. No praise, objectives or enemy reports through walls.
      if (!ally && kind !== 'pressure' && kind !== 'reload') continue;
      const d2 = b.position.distanceToSquared(player.position);
      if (d2 > (ally ? 19 ** 2 : 10 ** 2)) continue;
      if (!ally && !this.game.physics.lineOfSight(audio.listener.pos,b.head)) continue;
      const score = (kind === 'pressure' || kind === 'praise' ? 2 : 1) / (1 + d2 / 100);
      if (score > best && this.line(seat.voice,kind)) {
        best = score;
        speaker = seat;
        event = kind;
      }
    }
    if (!speaker || this.random() > .42) return;
    const line = this.line(speaker.voice,event);
    const bot = speaker.bot;
    const source = audio.play('call_' + line.id, {
      kind:'voice', pos:bot.head, follow:() => bot.alive ? bot.head : null,
      volume:.78, pitchVar:0,
    });
    if (!source) return;
    this.active = { source, bot };
    source.onended = () => {
      if (this.active?.source === source) this.active = null;
    };
    // Budget across both teams and every simultaneous event. Never play
    // the same phrase twice in succession, even across a fast rematch.
    this.history.set(line.text, time);
    this.recent = event;
    this.lastText = line.text;
    this.ready = time + 19 + 11*this.random();
    speaker.ready = time + 46;
  }

  line(voice, event) {
    if (event === this.recent && this.game.time < this.ready + 14) return;
    let bestTime = Infinity, chosen;
    for (const line of CALL_BANK[event] ?? []) {
      if (line.voice !== voice || line.text === this.lastText || !this.game.audio.has('call_' + line.id)) continue;
      const last = this.history.get(line.text) ?? -Infinity;
      if (last < bestTime && this.game.time - last > 105) {
        bestTime = last;
        chosen = line;
      }
    }
    return chosen;
  }
}
