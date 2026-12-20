import { MAPS } from '../world/Maps.js';
import { DEG } from '../core/MathUtil.js';
import { DepotMap } from './DepotMap.js';
import { SPAWN_PROTECT } from '../game/SpawnProtect.js';

const $ = (sel, root = document) => root.querySelector(sel);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const accuracy = ({ hits, shots }) => (shots ? Math.round(hits / shots * 100) : 0) + '%';
// The range is untimed. Keep long sessions inside the strip and show exact totals on Tab.
const rangeTotal = (n) => n >= 1e6 ? Math.floor(n / 1e6) + 'M' : n >= 1e5 ? Math.floor(n / 1e3) + 'K' : String(n);

// Restart feedback without reading layout in the middle of a HUD update.
// Per-keyframe easing matches the previous CSS timing between stops.
const ease = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const hitPulse = [
  { opacity: 1, transform: 'scale(1.35)', easing: ease },
  { opacity: 1, transform: 'scale(1)', offset: 0.55, easing: ease },
  { opacity: 0, transform: 'scale(0.95)' },
];
const killPulse = [
  { opacity: 1, transform: 'scale(1.7)', easing: ease },
  { transform: 'scale(1.05)', offset: 0.3, easing: ease },
  { opacity: 1, offset: 0.75, easing: ease },
  { opacity: 0, transform: 'scale(1)' },
];

// Some browsers omit Web Animations or reject individual keyframes.
// Feedback must still update even when a decorative pulse cannot run.
function pulse(el, frames, timing) {
  try {
    const animation = el.animate?.(frames, timing);
    return typeof animation?.cancel === 'function' ? animation : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- medal art
// Every medal shares one badge silhouette (a clipped shield) so they read as a set; tier sets the
// colour, the glyph tells you what happened.
const GLYPH = {
  crosshair: '<circle cx="32" cy="31" r="10" fill="none" stroke="currentColor" stroke-width="3.2"/><path d="M32 15v8M32 39v8M16 31h8M40 31h8" stroke="currentColor" stroke-width="3.2"/><circle cx="32" cy="31" r="2.6" fill="currentColor"/>',
  x2: '<text x="32" y="40" text-anchor="middle" font-size="24" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">2×</text>',
  x3: '<text x="32" y="40" text-anchor="middle" font-size="24" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">3×</text>',
  x4: '<text x="32" y="40" text-anchor="middle" font-size="22" font-weight="700" fill="currentColor" font-family="Barlow Condensed, Rajdhani, sans-serif">4×+</text>',
  long: '<path d="M14 40 L46 22" stroke="currentColor" stroke-width="3" stroke-dasharray="4 3"/><circle cx="46" cy="22" r="6" fill="none" stroke="currentColor" stroke-width="3"/>',
  knife: '<path d="M18 44 L40 20 L46 18 L44 24 L22 46 Z" fill="currentColor"/><path d="M16 42 l6 6" stroke="currentColor" stroke-width="4"/>',
  frag: '<circle cx="31" cy="35" r="10" fill="currentColor"/><rect x="27" y="20" width="8" height="6" fill="currentColor"/><path d="M35 22 q8 -2 8 8" stroke="currentColor" stroke-width="2.6" fill="none"/>',
  cross: '<path d="M21 20 L43 42 M43 20 L21 42" stroke="currentColor" stroke-width="5"/>',
  drop: '<path d="M32 16 C 40 28 43 33 43 37 a11 11 0 0 1 -22 0 c0 -4 3 -9 11 -21z" fill="currentColor"/>',
  revenge: '<path d="M20 28 a12 12 0 1 1 3 12" stroke="currentColor" stroke-width="3.4" fill="none"/><path d="M14 26 l7 4 l3 -8" fill="currentColor"/>',
  chev3: '<path d="M20 22 l12 7 l12 -7 M20 30 l12 7 l12 -7 M20 38 l12 7 l12 -7" stroke="currentColor" stroke-width="3.4" fill="none"/>',
  chev5: '<path d="M20 18 l12 7 l12 -7 M20 26 l12 7 l12 -7 M20 34 l12 7 l12 -7 M20 42 l12 7 l12 -7" stroke="currentColor" stroke-width="3" fill="none"/><circle cx="32" cy="13" r="2.5" fill="currentColor"/>',
  star: '<path d="M32 15 l4.7 10 l11 1.2 l-8.2 7.4 l2.3 10.8 l-9.8 -5.6 l-9.8 5.6 l2.3 -10.8 l-8.2 -7.4 l11 -1.2z" fill="currentColor"/>',
};
const MEDALS = {
  headshot: { title: 'HEADSHOT', glyph: 'crosshair', tier: 1 },
  double: { title: 'DOUBLE KILL', glyph: 'x2', tier: 1 },
  triple: { title: 'TRIPLE KILL', glyph: 'x3', tier: 2 },
  multi: { title: 'MULTI KILL', glyph: 'x4', tier: 3 },
  longshot: { title: 'LONGSHOT', glyph: 'long', tier: 1 },
  melee: { title: 'HUMILIATION', glyph: 'knife', tier: 2 },
  frag: { title: 'FRAG OUT', glyph: 'frag', tier: 1 },
  buzzkill: { title: 'BUZZKILL', glyph: 'cross', tier: 2 },
  firstblood: { title: 'FIRST BLOOD', glyph: 'drop', tier: 2 },
  revenge: { title: 'REVENGE', glyph: 'revenge', tier: 1 },
  streak3: { title: 'KILLSTREAK ×3', glyph: 'chev3', tier: 1 },
  streak5: { title: 'MERCILESS ×5', glyph: 'chev5', tier: 2 },
  streak10: { title: 'UNSTOPPABLE ×10', glyph: 'star', tier: 3 },
};
export { MEDALS };
export function medalSvg(key, size = 64) {
  const m = MEDALS[key] || MEDALS.headshot;
  return `<svg class="medal-svg t${m.tier}" width="${size}" height="${size}" viewBox="0 0 64 64">
    <path class="rim" d="M32 2 L58 12 L58 36 C58 49 46 58 32 62 C18 58 6 49 6 36 L6 12 Z"/>
    <path class="face" d="M32 7 L53 15 L53 36 C53 46 44 53 32 57 C20 53 11 46 11 36 L11 15 Z"/>
    <g class="glyph">${GLYPH[m.glyph]}</g></svg>`;
}

const STREAK_UAV = 4;
const MAP_SIZE = 360, MAP_RADIUS = 45, MAP_SCALE = MAP_SIZE / (2 * MAP_RADIUS);
const ALLY = 1, ENEMY = 2, FIRING = 3;

function marker(actor, game, uav) {
  if (!actor.alive || actor === game.player) return 0;
  if (game.mode.teams && actor.team === game.player.team) return ALLY;
  const age = game.time - actor.lastFiredTime;
  if (age >= 0 && age < 1.5 && !actor.weapon?.stats?.suppressed) return FIRING;
  return uav ? ENEMY : 0;
}

// The floor and live marks share their world origin. CSS scales both with the
// viewport, even when the HUD changes size between frames.
function mapLayer(canvas, radius) {
  canvas.width = canvas.height = Math.ceil(radius * MAP_SCALE) * 2;
  const extent = canvas.width / MAP_SIZE * 100;
  canvas.style.cssText = `position:absolute;left:50%;top:50%;width:${extent}%;height:${extent}%;transform:translate(-50%,-50%)`;
  // These small layers update while WebGL can be many commands behind.
  // A GPU-backed 2D canvas can block the main thread at FinalizeFrame
  // waiting for the shared graphics queue, even without a pixel read.
  const ctx = canvas.getContext('2d', {willReadFrequently:true});
  ctx.translate(canvas.width / 2, canvas.height / 2);
  return ctx;
}

export class HUD {
  constructor(game) {
    this.game = game;
    this.root = h(`<div id="hud">
      <div id="bloodVignette"></div>
      <div id="deathfx"></div>
      <div id="flashbang"></div>
      <div id="scope">
        <i class="glare"></i>
        <svg class="lens" viewBox="-400 -400 800 800" aria-hidden="true">
          <defs>
            <linearGradient id="scopeEdge" x2="80%" y2="100%">
              <stop stop-color="#adc5d2" stop-opacity=".5"/>
              <stop offset=".32" stop-color="#486678" stop-opacity=".18"/>
              <stop offset=".68" stop-color="#182227" stop-opacity="0"/>
              <stop offset="1" stop-color="#91aaa6" stop-opacity=".28"/>
            </linearGradient>
          </defs>
          <circle r="396" fill="none" stroke="url(#scopeEdge)" stroke-width="3"/>
          <circle r="388" fill="none" stroke="#030609" stroke-width="4"/>
          <path fill="currentColor" d="M-389 -3H-166L-143 0 -166 3H-389Z M389 -3H166L143 0 166 3H389Z M-3 332V166L0 143 3 166V332Z"/>
          <path fill="none" stroke="currentColor" stroke-width="1.15" vector-effect="non-scaling-stroke"
            d="M-166 0H-11M11 0H166M0 -387V-11M0 11V166 M-92 -5V5M-48 -3V3M48 -3V3M92 -5V5M-3 48H3M-5 92H5"/>
        </svg>
        <i class="center"></i>
        <div class="readout"><span class="zoomlbl"></span><span class="breath"><i></i></span></div>
      </div>
      <div id="damage"></div>
      <div id="minimap">
        <div class="ground" style="position:absolute;inset:0;will-change:transform">
          <canvas class="floor"></canvas><canvas class="marks"></canvas>
        </div>
        <div class="sweep" hidden style="position:absolute;inset:0;will-change:transform;background:conic-gradient(from 90deg,rgba(255,77,90,0),rgba(255,77,90,0.18) 9.5%,rgba(255,77,90,0) 10%)"></div>
        <canvas class="view" width="${MAP_SIZE}" height="${MAP_SIZE}" style="position:absolute;inset:0"></canvas>
        <div class="ring"></div><div class="north"></div><div class="uav">UAV</div>
      </div>
      <div id="top">
        <div id="compass"><div class="strip"></div><div class="pings"></div><div class="caret"></div><div class="hdg">000</div></div>
        <div id="mapHint">Hold <kbd>M</kbd> for route map</div>
        <div id="score">
          <div class="side a"><div class="lbl">FRIENDLY</div><div class="num">0</div><div class="prog"><i></i></div></div>
          <div class="mid"><div class="timer">10:00</div><div class="goal" role="status"></div><div class="reset"><kbd>F</kbd>RESET</div></div>
          <div class="side b"><div class="lbl">ENEMY</div><div class="num">0</div><div class="prog"><i></i></div></div>
        </div>
        <div id="objective" hidden>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <circle cx="10" cy="10" r="9" fill="none" stroke="currentColor" stroke-opacity=".5"/>
            <path class="bearing" fill="currentColor" d="M10 2.5 15.5 15 10 12.5 4.5 15Z"/>
            <path class="point" fill="currentColor" d="M10 4 16 10 10 16 4 10Z"/>
          </svg>
          <span>${(MAPS[game.mapId] ?? MAPS.depot).zone}</span><b></b>
        </div>
      </div>
      <div id="killfeed"></div>
      <div id="crosshair"><div class="l t"></div><div class="l b"></div><div class="l lf"></div><div class="l r"></div><div class="l dot"></div></div>
      <div id="hitmarker"><i class="a"></i><i class="b"></i><i class="c"></i><i class="d"></i></div>
      <div id="ammoWarn"></div>
      <div id="protect"><span>SPAWN PROTECTION</span><i></i></div>
      <div id="noEntry">ENEMY SPAWN · NO ENTRY</div>
      <div id="tally"><div class="head"><span class="name"></span></div><div class="total"></div><div class="lines"></div></div>
      <div id="medals"></div>
      <div id="prompt"></div>
      <div id="banner"></div>
      <div id="health">
        <div class="streak"><span class="lbl">STREAK</span><span class="pips"></span><span class="uavtag">UAV</span></div>
        <div class="row"><div class="hp">100</div><div class="bars"><div class="bar"><i class="ghost"></i><i class="fill"></i><div class="ticks"></div></div><div class="stamina"><i></i></div></div></div>
      </div>
      <div id="ammo">
        <div class="weapon"><span class="name"></span><span class="mode"></span></div>
        <div class="count"><span class="mag">30</span><span class="reserve">120</span></div>
        <div class="bullets"></div>
        <div class="equip"><span class="inspect" hidden><kbd>I</kbd>Inspect</span><span class="gr"></span><kbd>G</kbd></div>
      </div>
      <div id="death">
        <div class="by">ELIMINATED BY</div>
        <div class="killer"></div>
        <div class="info"></div>
        <div class="khp"><span>KILLER HEALTH</span><div class="kbar"><i></i></div><b></b></div>
        <div class="deploy"><div class="dbar"><i></i></div><div class="dtxt"></div></div>
      </div>
      <div id="spawnfade"></div>
      <div id="scoreboard"><div class="sbhead"><div class="mname"></div><div class="mtime"></div></div><div class="cols"></div><div class="sbfoot"></div></div>
      <div id="fps"></div>
    </div>`);
    document.body.appendChild(this.root);
    this.depotMap = new DepotMap(this.root);
    const r = this.root;
    this.el = {
      cross: $('#crosshair', r), hit: $('#hitmarker', r), mag: $('#ammo .mag', r), reserve: $('#ammo .reserve', r),
      wname: $('#ammo .weapon .name', r), mode: $('#ammo .weapon .mode', r), bullets: $('#ammo .bullets', r),
      grenades: $('#ammo .gr', r), inspect: $('#ammo .inspect', r),
      hp: $('#health .hp', r), hfill: $('#health .fill', r), hghost: $('#health .ghost', r), health: $('#health', r),
      stamina: $('#health .stamina i', r), streak: $('#health .streak', r), streakPips: $('#health .streak .pips', r),
      feed: $('#killfeed', r), prompt: $('#prompt', r), banner: $('#banner', r),
      damage: $('#damage', r), blood: $('#bloodVignette', r), flash: $('#flashbang', r), deathfx: $('#deathfx', r), spawnfade: $('#spawnfade', r),
      scope: $('#scope', r), scopeGlare: $('#scope .glare', r), scopeZoom: $('#scope .zoomlbl', r), breath: $('#scope .breath i', r),
      scoreA: $('#score .a .num', r), scoreB: $('#score .b .num', r), lblA: $('#score .a .lbl', r), lblB: $('#score .b .lbl', r),
      progA: $('#score .a .prog i', r), progB: $('#score .b .prog i', r), timer: $('#score .timer', r), goal: $('#score .goal', r),
      resetKey: $('#score .reset kbd', r),
      objective: $('#objective', r), site: $('#objective span', r), bearing: $('#objective .bearing', r), range: $('#objective b', r),
      sb: $('#scoreboard', r), death: $('#death', r), fps: $('#fps', r),
      compass: $('#compass .strip', r), pings: $('#compass .pings', r), hdg: $('#compass .hdg', r),
      minimap: $('#minimap .view', r), mmWrap: $('#minimap', r), north: $('#minimap .north', r),
      ground: $('#minimap .ground', r), floor: $('#minimap .floor', r), marks: $('#minimap .marks', r),
      sweep: $('#minimap .sweep', r),
      tally: $('#tally', r), tallyTotal: $('#tally .total', r), tallyLines: $('#tally .lines', r), tallyName: $('#tally .name', r),
      medals: $('#medals', r), ammoWarn: $('#ammoWarn', r), protect: $('#protect', r), protectBar: $('#protect i', r), noEntry: $('#noEntry', r),
    };
    // Health bar ticks (every 25 hp).
    $('#health .ticks', r).innerHTML = '<i></i><i></i><i></i>';
    // Compass strip: numbers every 15°, cardinals bold; minor ticks drawn by CSS gradient.
    const dirs = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    this.compassPxPerDeg = 3.2;
    this.compassW = 440;
    addEventListener('resize', () => (this._cwOk = false));
    let strip = '';
    for (let d = -360; d <= 720; d += 15) {
      const nd = ((d % 360) + 360) % 360;
      strip += dirs[nd] !== undefined
        ? `<span class="cd${nd % 90 === 0 ? ' major' : ''}" style="left:${d * this.compassPxPerDeg}px">${dirs[nd]}</span>`
        : `<span class="deg" style="left:${d * this.compassPxPerDeg}px">${nd}</span>`;
    }
    this.el.compass.innerHTML = strip;
    this.el.compass.style.setProperty('--tick', `${this.compassPxPerDeg * 5}px`);
    this.mm = this.el.minimap.getContext('2d', {willReadFrequently:true});
    this._prepareMinimap(game.level);
    this.hitT = 0;
    this.wedges = new Map();
    this.resetFrameTiming();
    this.flashV = 0;
    this.ghostHp = 100;
    this.tallyT = 0; this.tallySum = 0;
    this.medalQueue = []; this.medalT = 0;
    this.feedRows = []; this.bannerT = 0;
    this._cache = {};
    this._crossGap = -1;
    this._inspectIdle = 0;
    this.streak(0);
  }

  show(v) {
    const explore = v && this.game.mode.key === 'explore';
    this.root.classList.toggle('explore', explore);
    if (explore) {
      this.scoreboard(false);
      this.el.mmWrap.classList.remove('uavon');
    }
    this.root.classList.toggle('hidden', !v);
    if (!v) this.depotMap.hide();
    this._mmTick = undefined;
    this._inspectIdle = 0;
    this.el.inspect.hidden = true;
  }

  resetFrameTiming() {
    this.fpsT0 = undefined;
    this.fpsFrames = 0;
  }

  /** Clear transient state at match start. */
  reset() {
    this._sbT = 0; // Refresh a held scoreboard on the first frame of the new session.
    this.el.feed.innerHTML = ''; this.feedRows.length = 0;
    this._medalEl = this._pendingHit = null;
    this._stopHitPulse();
    this.hitT = this.flashV = 0;
    this._scorePulse?.cancel();
    this._refillPulse?.cancel();
    this._prevWid = undefined; // A new life is not a refill.
    this.el.hit.className = '';
    this._set(this.el.flash, 'fl', 'opacity', '0.000');
    this.el.tallyLines.innerHTML = ''; this.tallyT = 0; this.tallySum = 0; this.el.tally.classList.remove('on');
    this.medalQueue.length = 0; this.el.medals.innerHTML = ''; this.medalT = 0;
    for (const [, w] of this.wedges) w.el.remove();
    this.wedges.clear();
    this.streak(0);
    this.ghostHp = 100;
  }

  // Write a style/text only when it changes (keeps per-frame DOM churn near zero).
  _set(el, key, prop, val) {
    const k = key + prop;
    if (this._cache[k] === val) return;
    this._cache[k] = val;
    if (prop === 'text') el.textContent = val;
    else if (prop === 'html') el.innerHTML = val;
    else if (prop[0] === '-') el.style.setProperty(prop, val);
    else el.style[prop] = val;
  }

  // ---------------------------------------------------------------- feedback
  hitmarker(kind = 'hit') {
    // Multiple actors may report feedback before the HUD renders. Present
    // the strongest outcome once, independent of actor iteration order.
    const rank = { shield: 0, hit: 1, head: 2, kill: 3 };
    if (!this._pendingHit || rank[kind] > rank[this._pendingHit]) this._pendingHit = kind;
  }

  _stopHitPulse() {
    if (!this.hitT) return;
    if (this._hitPulse) this._hitPulse.cancel();
    else this.el.hit.style.opacity = '';
  }

  _updateHitmarker(dt) {
    const kind = this._pendingHit;
    if (kind) {
      this._pendingHit = null;
      const el = this.el.hit;
      this._stopHitPulse();
      el.className = `on ${kind}`;
      this.hitT = kind === 'kill' ? 0.42 : 0.2;
      this._hitPulse = pulse(el, kind === 'kill' ? killPulse : hitPulse, this.hitT * 1000);
      if (!this._hitPulse) el.style.opacity = '1';
    } else if (this.hitT > 0) {
      if (dt >= this.hitT) {
        this._stopHitPulse();
        this.hitT = 0;
        this.el.hit.classList.remove('on');
      } else this.hitT -= dt;
    }
  }

  /** Directional damage arc. `src` is a live position (attacker) or a fixed one (explosion). */
  damageFrom(src, amount = 20) {
    let w = this.wedges.get(src);
    if (!w) {
      const el = h('<div class="wedge"><svg viewBox="-160 -160 320 320" width="320" height="320"><defs><linearGradient id="dg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff2b2b" stop-opacity="0"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0.95"/></linearGradient></defs><path d="M -64 -128 A 143 143 0 0 1 64 -128 L 52 -104 A 116 116 0 0 0 -52 -104 Z" fill="url(#dg)"/><path d="M -60 -131 A 146 146 0 0 1 60 -131" stroke="#ffd2cc" stroke-opacity=".8" stroke-width="2" fill="none"/></svg></div>');
      this.el.damage.appendChild(el);
      w = { el, pos: src, t: 0 };
      this.wedges.set(src, w);
    }
    w.t = 1.6;
    w.k = Math.min(1, 0.55 + amount / 60);
  }

  killfeed(killer, victim, weapon, headshot, mine, type) {
    const g = this.game;
    const team = (a) => (g.mode.teams ? (a?.team === g.player.team ? 'ally' : 'enemy') : a === g.player ? 'ally' : 'enemy');
    const nm = (a) => `<span class="${team(a)}${a === g.player ? ' you' : ''}">${esc(a.name)}</span>`;
    const icon = type === 'grenade' ? '<b class="ic frag"></b>' : type === 'melee' ? '<b class="ic knife"></b>' : '';
    const row = h(`<div class="row ${mine ? 'mine' : ''}">
      ${killer ? nm(killer) : ''}
      <span class="wpn">${icon}${esc(weapon)}</span>${headshot ? '<span class="hs" title="Headshot"></span>' : ''}
      ${nm(victim)}</div>`);
    this.el.feed.prepend(row);
    this.feedRows.push({ el: row, t: 7 });
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
  }

  /** Score tally line ("+100 ENEMY KILLED"); totals accumulate while lines keep coming. */
  score(text, pts) {
    if (this.tallyT <= 0) { this.tallySum = 0; this.el.tallyLines.innerHTML = ''; this.el.tallyName.textContent = ''; }
    this.tallySum += pts;
    this.tallyT = 2.6;
    if (!this.game.mode?.range) this.game.matchStats.xp += pts;
    const line = h(`<div class="ln"><b>+${pts}</b><span>${esc(text)}</span></div>`);
    this.el.tallyLines.prepend(line);
    while (this.el.tallyLines.children.length > 4) this.el.tallyLines.lastChild.remove();
    const t = this.el.tallyTotal;
    t.textContent = `+${this.tallySum}`;
    this._scorePulse?.cancel();
    this._scorePulse = pulse(t, [
      { transform: 'scale(1.35)', filter: 'brightness(1.8)' }, { transform: 'scale(1)' },
    ], { duration: 350, easing: 'cubic-bezier(0.3, 1.6, 0.5, 1)' });
    this.el.tally.classList.add('on');
  }

  killConfirm(victim, headshot) {
    this.el.tallyName.innerHTML = `<i class="sk"></i>${esc(victim.name)}${headshot ? '<em>HEADSHOT</em>' : ''}`;
  }

  medal(key) {
    if (!MEDALS[key]) return;
    this.medalQueue.push(key);
  }

  _showMedal(key) {
    const m = MEDALS[key];
    const el = h(`<div class="medal t${m.tier}">${medalSvg(key, 72)}<div class="mt">${m.title}</div></div>`);
    this.el.medals.innerHTML = '';
    this.el.medals.appendChild(el);
    this.game.audio.ui('medal');
    this._medalEl = el; this._medalAge = 0;
  }

  streak(n) {
    this._streakN = n;
    const pips = [];
    const shown = Math.max(STREAK_UAV, n);
    for (let i = 0; i < Math.min(shown, 10); i++) pips.push(`<i class="${i < n ? 'on' : ''}${i === STREAK_UAV - 1 ? ' uav' : ''}"></i>`);
    this.el.streakPips.innerHTML = pips.join('');
    this.el.streak.classList.toggle('hot', n >= STREAK_UAV);
  }

  banner(big, small = '', dur = 2.5, cls = '') {
    const b = this.el.banner;
    this.bannerT = 0;
    if (!big) { b.innerHTML = ''; b.className = ''; return; }
    b.className = '';
    b.innerHTML = `<div class="big">${esc(big)}</div>${small ? `<div class="small">${esc(small)}</div>` : ''}`;
    void b.offsetWidth;
    b.className = `on ${cls}`;
    this.bannerT = dur > 0 ? dur + 0.45 : 0;
  }

  prompt(html) { if (this._prompt !== html) { this.el.prompt.innerHTML = html || ''; this._prompt = html; } }

  /** White-out from a nearby explosion (0..1), decays in update(). */
  flash(a) { this.flashV = Math.max(this.flashV, a); }
  flashbang(a) { this.flash(a); }

  onSpawn() {
    this._prevWid = undefined;
    const f = this.el.spawnfade;
    f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
    this.ghostHp = 100;
  }

  // Use wall time for FPS even when the simulation step is clamped.
  _updateFps(nowMs) {
    if (this.fpsT0 === undefined) this.fpsT0 = nowMs;
    else this.fpsFrames++;
    if (nowMs - this.fpsT0 > 500) {
      const g = this.game;
      const secs = (nowMs - this.fpsT0) / 1000;
      const fps = this.fpsFrames / secs, scale = g.renderer.internalSize?.scale ?? g.renderer.dynScale ?? 1; // internal / output (FSR + dynamic res)
      this.el.fps.textContent = g.settings.fpsCounter
        ? `${Math.round(fps)} FPS · ${(1000 / fps).toFixed(1)} ms · ${Math.round(scale * 100)}% res · ${g.renderer.lastFrameCalls} draws` : '';
      this.el.fps.style.color = fps < 30 ? 'rgba(255,110,110,0.85)' : fps < 50 ? 'rgba(255,210,120,0.8)' : '';
      this.fpsT0 = nowMs; this.fpsFrames = 0;
    }
  }

  _updateInspectHint(dt) {
    const g = this.game, p = g.player, w = g.currentWeapon;
    // A brief settled interval prevents the hint flashing between inputs.
    const idle = g.started && !g.paused && g.match.state === 'live' && p.alive && p.grounded
      && !p.mantle && !p.sprinting && !p.sliding && p.velocity.x ** 2 + p.velocity.z ** 2 < 0.04
      && p.time - p.lastDamageTime > 0.5 && g.cook == null && !g.viewmodel.holstering
      && w?.state === 'idle' && !w.adsT && !w.burstLeft && !w.ctx?.fire && !w.ctx?.firePressed
      && this.depotMap.root?.hidden !== false && !this.el.sb.classList.contains('on');
    this._inspectIdle = idle ? this._inspectIdle + dt : 0;
    const hidden = this._inspectIdle < 0.6;
    if (this.el.inspect.hidden !== hidden) this.el.inspect.hidden = hidden;
  }

  _updateScope() {
    const { player, currentWeapon: w, breath, viewmodel } = this.game;
    const visible = !!(player.alive && w?.stats.overlay && w.adsT > 0.8);
    if (this._scopeOn !== visible) {
      this._scopeOn = visible;
      this.el.scope.classList.toggle('on', visible);
    }
    if (!visible) return;

    // Complete the fade when the first-person model leaves the screen.
    const t = Math.min(1, (w.adsT - 0.8) / 0.12);
    this._set(this.el.scope, 'so', 'opacity', (t * t * (3 - 2 * t)).toFixed(3));
    // Only the outer glass moves. The marker and readout keep their positions.
    const lift = viewmodel?.zoomPulse ?? 0;
    this._set(this.el.scope, 'so', '--rim-scale', (1 + 0.045 * lift).toFixed(4));
    this._set(this.el.scopeGlare, 'sg', 'opacity', Math.min(1, viewmodel?.flash.spill ?? 0).toFixed(3));
    this._set(this.el.scopeZoom, 'zl', 'text', `${w.zoom()}×`);
    this._set(this.el.breath, 'br', 'transform', `scaleX(${(breath ?? 1).toFixed(3)})`);
  }

  _updateAmmo(w, grenades, range, smokes) {
    const { ammo, mode, stats } = w;
    const { mag, bullets } = this.el;
    const cap = stats.mag;
    this._set(this.el.wname, 'name', 'text', stats.name);
    this._set(this.el.reserve, 'reserve', 'text', range ? '∞' : w.reserve);
    if (this._ammoMode !== mode) {
      this._ammoMode = mode;
      const pips = mode === 'auto' ? 3 : mode === 'burst' ? 2 : 1;
      this.el.mode.innerHTML = `${mode.toUpperCase()}<span class="pips">${'<b></b>'.repeat(pips)}</span>`;
    }
    if (this._grenades !== grenades || this._smokes !== smokes) {
      this._smokes = smokes;
      this._grenades = grenades;
      this.el.grenades.innerHTML = '<b class="ic frag"></b>'.repeat(grenades) + '<b class="ic frag spent"></b>'.repeat(Math.max(0, 2 - grenades))
        + (smokes == null ? '' : '<b title="H · Smoke" class="ic smoke' + (smokes ? '' : ' spent') + '"></b>');
    }
    const prev = this._prevAmmo;
    if (prev === ammo && this._ammoCap === cap && this._prevWid === w.id) return;
    // Page translators can wrap or replace the counter's text node.
    const count = mag.firstChild;
    if (!count || count.tagName || count.nextSibling) mag.textContent = ammo;
    else if (prev !== ammo) count.data = ammo;
    mag.classList.toggle('empty', ammo === 0);
    mag.classList.toggle('low', ammo > 0 && ammo / cap <= 0.25);
    this._refillPulse?.cancel();
    if (this._prevWid === w.id && ammo > prev + 1) {
      this._refillPulse = pulse(mag, [
        { transform: 'translateY(-6px)', opacity: 0.4 }, { transform: 'none', opacity: 1 },
      ], { duration: 350, easing: ease });
    }

    // Keep the strip between shots. Only pips crossing the live/spent boundary change.
    const resized = this._ammoCap !== cap || (cap <= 60 && bullets.children.length !== cap);
    if (resized) {
      bullets.innerHTML = cap <= 60 ? '<b></b>'.repeat(cap) : '';
      bullets.classList.toggle('thin', cap > 30);
    }
    if (cap <= 60) {
      const from = resized ? cap : Math.max(0, Math.min(prev, cap));
      const to = Math.max(0, Math.min(ammo, cap));
      for (let i = Math.min(from, to); i < Math.max(from, to); i++) {
        bullets.children[i].classList.toggle('spent', i >= to);
      }
    }
    this._ammoCap = cap;
    this._prevAmmo = ammo;
    this._prevWid = w.id;
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const g = this.game, p = g.player, mode = g.mode;
    this.depotMap.update(g);

    // Navigation also runs in Explore, which has no loadout or match stats.
    if (!this._cwOk) { const cw = $('#compass', this.root).clientWidth; if (cw) { this.compassW = cw; this._cwOk = true; } }
    const yawDeg = ((-p.yaw / DEG) % 360 + 360) % 360;
    this.el.compass.style.transform = `translateX(${(this.compassW / 2 - yawDeg * this.compassPxPerDeg).toFixed(1)}px)`;
    this._set(this.el.hdg, 'hd', 'text', String(Math.round(yawDeg) % 360).padStart(3, '0'));
    if (!this.root.classList.contains('hidden')) this.drawMinimap();
    this._updateFps(performance.now());
    if (mode.key === 'explore') return;

    const w = g.currentWeapon, range = mode.range;
    this._updateInspectHint(dt);

    // Health with a trailing "ghost" chunk that shows the damage just taken.
    const hpv = Math.max(0, p.health);
    this.ghostHp = hpv >= this.ghostHp ? hpv : Math.max(hpv, this.ghostHp - dt * (p.time - p.lastDamageTime > 0.5 ? 60 : 0));
    this._set(this.el.hp, 'hp', 'text', String(Math.ceil(hpv)));
    this._set(this.el.hfill, 'hf', 'transform', `scaleX(${(hpv / p.maxHealth).toFixed(3)})`);
    this._set(this.el.hghost, 'hg', 'transform', `scaleX(${(this.ghostHp / p.maxHealth).toFixed(3)})`);
    const lowCls = p.health < 35 ? 'crit' : p.health < 60 ? 'low' : '';
    if (this._cache.hcls !== lowCls) { this._cache.hcls = lowCls; this.el.health.classList.toggle('low', lowCls === 'low'); this.el.health.classList.toggle('crit', lowCls === 'crit'); }
    this._set(this.el.stamina, 'st', 'transform', `scaleX(${(p.tacSprintTime / 4).toFixed(2)})`);
    const low = p.alive ? Math.max(0, 1 - p.health / 45) : 0;
    this._set(this.el.blood, 'bv', 'opacity', Math.max(low * 0.9, g.renderer.damagePulse * 0.6).toFixed(2));
    if (this.flashV > 0.001) this.flashV *= Math.exp(-dt * 2.2); else this.flashV = 0;
    this._set(this.el.flash, 'fl', 'opacity', this.flashV.toFixed(3));
    // The solo gallery has no opposing team. Dismiss the instructions
    // when the player aims, fires or starts to inspect the weapon.
    if (range && this.bannerT > 0 && (w?.adsT > 0 || w?.state === 'inspect' || g.matchStats.shots > 0)) this.banner('');
    const shield = !range && p.alive && p.spawnProtect > 0 ? p.spawnProtect / SPAWN_PROTECT : 0;
    this._set(this.el.protect, 'sp', 'opacity', shield ? '1' : '0');
    if (shield) this._set(this.el.protectBar, 'spb', 'transform', `scaleX(${shield.toFixed(3)})`);
    // Explain the stop at an enemy spawn room's door.
    this._set(this.el.noEntry, 'ne', 'opacity', p.alive && p.time - p.fencedAt < 0.8 ? '1' : '0');
    // UAV tag.
    this.el.streak.classList.toggle('uavon', g.uavTime > 0);
    this.el.mmWrap.classList.toggle('uavon', g.uavTime > 0);

    // Ammo.
    if (w) {
      this._updateAmmo(w, g.grenades, range, g.smokes);
      // Low ammo / reload hint under the crosshair.
      let warn = '';
      if (p.alive && w.state !== 'inspect' && w.state !== 'reload' && w.state !== 'equip') {
        const canReload = range || w.reserve > 0;
        if (w.ammo === 0) warn = canReload ? 'RELOAD' : 'NO AMMO';
        else if (w.ammo / w.stats.mag <= 0.25 && w.stats.mag > 4) warn = canReload ? 'LOW AMMO' : 'LAST MAG';
      }
      if (this._cache.warn !== warn) {
        this._cache.warn = warn;
        this.el.ammoWarn.innerHTML = warn ? (warn === 'RELOAD' ? '<kbd>R</kbd>RELOAD' : warn) : '';
        this.el.ammoWarn.className = warn === 'RELOAD' || warn === 'NO AMMO' ? 'hot' : '';
      }
    }

    // Crosshair: spread to pixels.
    const cam = g.renderer.camera;
    if (w && p.alive && w.state !== 'inspect') {
      const spread = g.currentSpread ?? 2;
      const px = (Math.tan(spread * DEG) / Math.tan((cam.fov * DEG) / 2)) * (innerHeight / 2);
      const gap = Math.round(Math.max(4, px) * 2) / 2;
      if (gap !== this._crossGap) {
        this._crossGap = gap;
        this.el.cross.style.setProperty('--gap', `${gap}px`);
      }
      let op = 1 - Math.min(1, w.adsT * 2.2);
      if (p.sprinting || w.state === 'reload' || p.mantle) op *= 0.2;
      if (w.stats.cls === 'Sniper Rifle' && w.adsT < 0.5) op *= 0.6;
      this._set(this.el.cross, 'xo', 'opacity', op.toFixed(2));
      this._set(this.el.cross, 'xc', '--xh', g.settings.crosshairColor);
    } else this._set(this.el.cross, 'xo', 'opacity', '0');

    this._updateHitmarker(dt);

    // Score tally + medals.
    if (this.tallyT > 0) {
      this.tallyT -= dt;
      if (this.tallyT <= 0) this.el.tally.classList.remove('on');
    }
    this.medalT -= dt;
    if (this._medalEl) {
      this._medalAge += dt;
      if (this._medalAge > 1.1) this._medalEl.classList.add('out');
      if (this._medalAge > 1.5) { this._medalEl.remove(); this._medalEl = null; }
    }
    // Kill feed + banner lifetimes run on game time (pausing freezes them).
    for (let i = this.feedRows.length - 1; i >= 0; i--) {
      const r = this.feedRows[i];
      r.t -= dt;
      if (r.t < 0.5) r.el.classList.add('out');
      if (r.t <= 0 || !r.el.isConnected) { r.el.remove(); this.feedRows.splice(i, 1); }
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0.45) this.el.banner.classList.add('out');
      if (this.bannerT <= 0) { this.el.banner.innerHTML = ''; this.el.banner.className = ''; }
    }
    if (this.medalT <= 0 && this.medalQueue.length) { this._showMedal(this.medalQueue.shift()); this.medalT = 1.15; }

    // Damage arcs (relative to current yaw).
    for (const [k, wd] of this.wedges) {
      wd.t -= dt;
      if (wd.t <= 0 || !wd.pos) { wd.el.remove(); this.wedges.delete(k); continue; }
      const dx = wd.pos.x - p.position.x, dz = wd.pos.z - p.position.z;
      const ang = Math.atan2(dx, -dz);
      const rel = ang + p.yaw;
      wd.el.style.transform = `rotate(${rel.toFixed(3)}rad)`;
      wd.el.style.opacity = (Math.min(1, wd.t / 0.6) * wd.k).toFixed(2);
    }

    this._updateScope();

    // Score + timer.
    let a, b;
    this.root.classList.toggle('range', !!range);
    if (range) {
      a = rangeTotal(g.matchStats.hits); b = rangeTotal(range.points);
      this._set(this.el.lblA, 'la', 'text', 'HITS'); this._set(this.el.lblB, 'lb', 'text', 'PTS');
      this._set(this.el.resetKey, 'rk', 'text', range.resetKey);
    } else if (mode.teams) {
      a = mode.score[p.team]; b = mode.score[1 - p.team];
      this._set(this.el.lblA, 'la', 'text', 'FRIENDLY'); this._set(this.el.lblB, 'lb', 'text', 'ENEMY');
    } else {
      let lead = null;
      for (const x of g.actors) if (x !== p && (!lead || x.stats.kills > lead.stats.kills)) lead = x;
      a = p.stats.kills; b = lead?.stats.kills ?? 0;
      this._set(this.el.lblA, 'la', 'text', 'YOU'); this._set(this.el.lblB, 'lb', 'text', lead ? lead.name.toUpperCase() : 'LEADER');
    }
    this._set(this.el.scoreA, 'sa', 'text', String(a));
    this._set(this.el.scoreB, 'sb', 'text', String(b));
    if (!range) {
      this._set(this.el.progA, 'pa', 'transform', `scaleX(${Math.min(1, a / mode.scoreLimit).toFixed(3)})`);
      this._set(this.el.progB, 'pb', 'transform', `scaleX(${Math.min(1, b / mode.scoreLimit).toFixed(3)})`);
    }
    const tl = Math.max(0, mode.timeLeft);
    this._set(this.el.timer, 'tm', 'text', range ? accuracy(g.matchStats) : `${Math.floor(tl / 60)}:${String(Math.floor(tl % 60)).padStart(2, '0')}`);
    this._set(this.el.timer, 'tc', 'color', !range && tl < 60 ? 'var(--enemy)' : '');
    const control = mode.control;
    const goal = control ? `${control.status.toUpperCase()} · ${mode.scoreLimit}S` : `${mode.teams ? 'TDM' : 'FFA'} · ${mode.scoreLimit}`;
    this.root.classList.toggle('control', !!control);
    this._set(this.el.goal, 'gl', 'text', range ? '' : goal);
    this._set(this.el.goal, 'gc', 'color', control?.color ?? '');
    const hideObjective = !control || !p.alive || g.match.state !== 'live';
    if (this.el.objective.hidden !== hideObjective) this.el.objective.hidden = hideObjective;
    if (!hideObjective) this.updateObjective(control, p);

    // Death screen.
    const dead = !p.alive && g.deathInfo;
    if (dead) {
      const di = g.deathInfo;
      const d = this.el.death;
      if (!d.classList.contains('on')) {
        d.classList.add('on');
        this.el.deathfx.classList.add('on');
        const k = di.killer;
        const self = !k || k === p;
        d.querySelector('.by').textContent = self ? 'YOU DIED' : 'ELIMINATED BY';
        d.querySelector('.killer').textContent = self ? di.weapon : k.name;
        d.querySelector('.killer').className = 'killer' + (self ? ' self' : '');
        d.querySelector('.info').innerHTML = self ? '' : `<span>${esc(di.weapon)}</span>${di.headshot ? '<span class="hs">HEADSHOT</span>' : ''}<span>${Math.round(di.distance)} m</span>`;
        const khp = d.querySelector('.khp');
        khp.style.display = self ? 'none' : '';
        khp.querySelector('i').style.transform = `scaleX(${(di.killerHp || 0) / 100})`;
        khp.querySelector('b').textContent = di.killerHp || 0;
      }
      const total = g.constructor.RESPAWN_AUTO ?? 4.5, min = g.constructor.RESPAWN_MIN ?? 1.6;
      // Use the same simulation timer as the deploy input, which freezes in the menu.
      const elapsed = Math.max(0, min - g.respawnTimer);
      d.querySelector('.dbar i').style.transform = `scaleX(${Math.min(1, elapsed / total).toFixed(3)})`;
      d.querySelector('.dbar').classList.toggle('ready', elapsed >= min);
      this._set(d.querySelector('.dtxt'), 'dt', 'html', elapsed < min ? 'DEPLOYING…' : `<kbd>SPACE</kbd> DEPLOY NOW · AUTO ${Math.ceil(Math.max(0, total - elapsed))}s`);
    } else if (this.el.death.classList.contains('on')) {
      this.el.death.classList.remove('on');
      this.el.deathfx.classList.remove('on');
    }
    this.root.classList.toggle('dead', !p.alive);

    // Keep the scoreboard live while held.
    if (this.el.sb.classList.contains('on') && (this._sbT = (this._sbT || 0) - dt) <= 0) { this._sbT = 0.5; this.scoreboard(true); }
  }

  // The marker shares the minimap's heading and stays visible through walls and outside its 45 m range.
  updateObjective(control, p) {
    const { objective, bearing, range, site } = this.el;
    const dy = control.center.y - p.position.y;
    const elevation = dy > 1.2 ? ' ↑' : dy < -1.2 ? ' ↓' : '';
    const title = control.site ? control.site + elevation + ' · ' + Math.ceil(control.remaining) + 's' : (MAPS[this.game?.mapId] ?? MAPS.depot).zone;
    if (site && site.textContent !== title) site.textContent = title;
    const inside = control.contains(p.position);
    objective.classList.toggle('inside', inside);
    this._set(objective, 'obj', '--zone', control.color);
    if (inside) {
      this._set(range, 'obj', 'text', control.status === 'friendly' ? 'Scoring' : 'In zone');
      return;
    }
    const dx = control.center.x - p.position.x, dz = control.center.z - p.position.z;
    const heading = Math.round((Math.atan2(dx, -dz) + p.yaw) / DEG);
    this._set(bearing, 'obj', 'transform', `rotate(${heading}deg)`);
    this._set(range, 'obj', 'text', `${Math.round(Math.hypot(dx, dz, control.site ? dy : 0))} m`);
  }

  _prepareMinimap(level) {
    const k = MAP_SCALE, edge = level.bounds + MAP_RADIUS + 1;
    const ctx = mapLayer(this.el.floor, edge);
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    for (let m = -Math.floor(edge / 10) * 10; m <= edge; m += 10) {
      ctx.moveTo(m * k, -edge * k); ctx.lineTo(m * k, edge * k);
      ctx.moveTo(-edge * k, m * k); ctx.lineTo(edge * k, m * k);
    }
    ctx.stroke();
    for (const s of level.minimapShapes) {
      ctx.fillStyle = s.fill;
      ctx.save();
      ctx.translate(s.x * k, s.z * k);
      ctx.rotate(-s.rot || 0);
      // Keep thin walls legible through rotation and downsampling.
      const w = Math.max(2, s.w * k), d = Math.max(2, s.d * k);
      ctx.fillRect(-w / 2, -d / 2, w, d);
      ctx.restore();
    }
    this._mmShapes = level.minimapShapes;
    this._mmCount = this._mmShapes.length;
    this._mmBounds = level.bounds;
    // The largest marker is a 17 px pulse. Leave room at the map perimeter.
    this._mmMarks = mapLayer(this.el.marks, level.bounds + 5);
    this._mmKinds = [];
    this._mmTick = undefined;
  }

  drawMinimap() {
    const g = this.game, p = g.player, level = g.level;
    if (level.minimapShapes !== this._mmShapes || level.minimapShapes.length !== this._mmCount || level.bounds !== this._mmBounds) {
      this._prepareMinimap(level);
    }
    // The compositor moves the entire map every frame. No new floor pixels or
    // marker positions are needed just because the player turned or moved.
    const heading = `rotate(${p.yaw.toFixed(5)}rad)`, scale = -50 / MAP_RADIUS;
    this._set(this.el.north, 'north', 'transform', heading);
    this._set(this.el.ground, 'map', 'transform',
      `${heading} translate(${(p.position.x * scale).toFixed(4)}%,${(p.position.z * scale).toFixed(4)}%)`);
    const tick = Math.floor(g.time * 30 + 1e-6), uav = g.uavTime > 0;
    const color = g.mode.control?.color;
    // Sample motion at 30 Hz. Reveal and remove markers on the exact frame
    // their visibility changes, even between motion samples.
    const kinds = this._mmKinds;
    let changed = kinds.length !== g.actors.length, moving = false;
    if (changed) kinds.length = g.actors.length;
    for (let i = 0; i < g.actors.length; i++) {
      const kind = marker(g.actors[i], g, uav);
      if (kinds[i] !== kind) { kinds[i] = kind; changed = true; }
      if (kind) moving = true;
    }
    if (changed || color !== this._mmColor || (moving && this._mmTick !== tick)) {
      this._drawMarks();
      this._mmTick = tick;
      this._mmColor = color;
    }

    if (uav !== this._mmUav) {
      this.el.sweep.hidden = !uav;
      this._mmUav = uav;
    }
    if (uav) {
      const angle = (g.time * 2.2) % (Math.PI * 2) - 0.6;
      this._set(this.el.sweep, 'sweep', 'transform', `rotate(${angle.toFixed(5)}rad)`);
    }
    const camera = g.renderer.camera;
    const fov = 2 * Math.atan(Math.tan(camera.fov * DEG / 2) * camera.aspect);
    if (this._mmFov === undefined || Math.abs(fov - this._mmFov) > 0.002) {
      this._drawMapView(fov);
      this._mmFov = fov;
    }
  }

  _drawMarks() {
    const g = this.game, ctx = this._mmMarks, k = MAP_SCALE;
    const w = ctx.canvas.width;
    ctx.clearRect(-w / 2, -w / 2, w, w);
    const control = g.mode.control;
    if (control) {
      ctx.save();
      ctx.strokeStyle = control.color; ctx.lineWidth = 4;
      ctx.fillStyle = control.color; ctx.globalAlpha = 0.16;
      ctx.beginPath(); ctx.arc(control.center.x * k, control.center.z * k, control.radius * k, 0, 2 * Math.PI); ctx.fill();
      ctx.globalAlpha = 1; ctx.stroke();
      ctx.restore();
    }
    // Actors.
    for (let i = 0; i < g.actors.length; i++) {
      const kind = this._mmKinds[i];
      if (!kind) continue;
      const a = g.actors[i];
      const x = a.position.x * k, z = a.position.z * k;
      if (kind === ALLY) {
        ctx.save(); ctx.translate(x, z); ctx.rotate(-a.yaw);
        ctx.fillStyle = '#4cb5ff';
        ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 6); ctx.lineTo(0, 3); ctx.lineTo(-6, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        const firing = kind === FIRING;
        ctx.fillStyle = '#ff4d5a';
        ctx.beginPath(); ctx.arc(x, z, firing ? 7 : 6, 0, Math.PI * 2); ctx.fill();
        if (firing) { ctx.strokeStyle = 'rgba(255,77,90,0.5)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, z, 7 + (((g.time * 20) % 10 + 10) % 10), 0, Math.PI * 2); ctx.stroke(); }
      }
    }
  }

  _drawMapView(fov) {
    const ctx = this.mm, S = MAP_SIZE;
    ctx.clearRect(0, 0, S, S);
    // FOV cone.
    const grd = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.16)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grd;
    ctx.beginPath(); ctx.moveTo(S / 2, S / 2);
    ctx.arc(S / 2, S / 2, S / 2, -Math.PI / 2 - fov / 2, -Math.PI / 2 + fov / 2); ctx.closePath(); ctx.fill();
    // Player arrow (always up).
    ctx.fillStyle = '#ffc83d';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(S / 2, S / 2 - 13); ctx.lineTo(S / 2 + 9, S / 2 + 10); ctx.lineTo(S / 2, S / 2 + 5); ctx.lineTo(S / 2 - 9, S / 2 + 10);
    ctx.closePath(); ctx.stroke(); ctx.fill();
  }

  scoreboard(on) {
    if (this.game.mode.key === 'explore') on = false;
    const sb = this.el.sb;
    sb.classList.toggle('on', on);
    this.root.classList.toggle('sbon', on);
    if (!on) return;
    const g = this.game, mode = g.mode, ms = g.matchStats;
    const range = mode.range;
    sb.classList.toggle('ffa', !mode.teams && !range);
    sb.classList.toggle('range', !!range);
    sb.querySelector('.mname').innerHTML = `${esc(mode.name)}<span>${esc(g.level.name || '')}</span>`;
    if (range) {
      sb.querySelector('.mtime').textContent = range.points.toLocaleString('en-US') + ' PTS';
      // A shot in flight can still score. Only check for these when Tab is open.
      const inFlight = range.pending?.filter(shot => shot.pending && !shot.hit).length ?? 0;
      const stats = [
        ['Shots', ms.shots], ['Hits', ms.hits], ['Misses', Math.max(0, ms.shots - ms.hits - inFlight)], ['Accuracy', accuracy(ms)],
        ['Hit streak', range.combo], ['Best streak', range.best], ['Center hits', range.bullseyes], ['Moving hits', range.moving],
      ];
      sb.querySelector('.cols').innerHTML = '<dl>' + stats.map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('') + '</dl>';
      sb.querySelector('.sbfoot').innerHTML = `<span><kbd>${esc(range.resetKey)}</kbd>RESET STATS</span>`;
      return;
    }
    sb.querySelector('.mtime').textContent = this.el.timer.textContent;
    const row = (a, i) => `<tr class="${a === g.player ? 'me' : ''} ${a.alive ? '' : 'dead'}"><td class="rk">${i + 1}</td><td class="nm">${esc(a.name)}${a.alive ? '' : '<i class="sk"></i>'}</td><td class="n">${a.stats.score}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.assists}</td><td class="n">${(a.stats.kills / Math.max(1, a.stats.deaths)).toFixed(2)}</td><td class="n dim">${a.isPlayer ? '—' : a.ping}</td></tr>`;
    const head = '<tr><th></th><th>OPERATOR</th><th class="n">SCORE</th><th class="n">K</th><th class="n">D</th><th class="n">A</th><th class="n">K/D</th><th class="n">PING</th></tr>';
    const sorted = [...g.actors].sort((x, y) => y.stats.score - x.stats.score);
    let html;
    if (mode.teams) {
      const t = (team, cls, label) => `<div class="${cls}"><h3><span>${label}</span><b>${mode.score[team]}</b></h3><table>${head}${sorted.filter((a) => a.team === team).map(row).join('')}</table></div>`;
      html = t(g.player.team, 'ta', 'FRIENDLY') + t(1 - g.player.team, 'tb', 'ENEMY');
    } else html = `<div class="tf"><table>${head}${sorted.map(row).join('')}</table></div>`;
    sb.querySelector('.cols').innerHTML = html;
    sb.querySelector('.sbfoot').innerHTML = `<span>ACCURACY <b>${accuracy(ms)}</b></span><span>HEADSHOTS <b>${ms.headshots}</b></span><span>BEST STREAK <b>${ms.bestStreak}</b></span><span>DAMAGE <b>${Math.round(ms.damage)}</b></span>`;
  }
}
