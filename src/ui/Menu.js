import { FFA_MIN_DISTANCE } from '../game/SpawnView.js';
import { MAPS, mapURL, supportsRound } from '../world/Maps.js';
import { WEAPONS, ATTACHMENTS, SLOTS, PRIMARY_LIST, SECONDARY_LIST, computeStats, bodyTTK } from '../game/weapons/WeaponDefs.js';
import { DIFFICULTY } from '../game/bots/Bot.js';
import { MEDALS, medalSvg } from './HUD.js';
import { runBenchmark } from '../render/Benchmark.js';
import { settingsToSave, takeRetry, temporaryGraphics, useLowOnce } from '../core/GraphicsRetry.js';
import { cameraProfiles, defaultCamera } from '../render/CameraProfiles.js';
import { PRESET_UPSCALING } from '../render/Fsr.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const DEFAULT_SETTINGS = {
  timeOfDay: 'random', weather: 'random',
  cameraProfile: defaultCamera, cameraShutter: true,
  sensitivity: 3.2, adsSensMult: 1.0, invertY: false, fov: 100, viewmodelFov: 52, quality: 2, renderScale: 1,
  volume: 0.8, squadCalls: true, fpsCounter: true, dynamicRes: true, crosshairColor: '#ffffff', holdCrouch: false, toggleAds: false, leanMode: 'toggle', reduceMotion: false,
  botDifficulty: 'regular', botCount: 6, godMode: false,
  qualityAuto: true, // perf: first boot picks Medium on weak GPUs (Renderer.autoQuality); false once the player picks
  // Render: FSR 1 upscaling ('off' | 'quality' | 'balanced' | 'performance' | 'dynamic'), picked by GPU tier until the
  // player chooses (upscalingAuto). sharpness drives RCAS (FSR on) or CAS (Off). Adaptive quality steps features
  // down on slow machines while qualityAuto is still true (src/render/Adaptive.js); adaptiveLevel persists.
  fastRender: true, fastRenderTriangles: false,
  upscaling: 'off', upscalingAuto: true, sharpness: 0.8, adaptiveQuality: true, adaptiveLevel: 0,
  loadout: { primary: 'm4', secondary: 'p226', attachments: {} },
  career: { xp: 0, matches: 0, wins: 0, kills: 0, deaths: 0 },
};

export function loadSettings() {
  try {
    const retry = takeRetry();
    const raw = retry ?? localStorage.getItem('ironline.settings');
    if (raw) {
      const s = JSON.parse(raw);
      const merged = {
        ...structuredClone(DEFAULT_SETTINGS), ...s,
        loadout: { ...DEFAULT_SETTINGS.loadout, ...(s.loadout || {}) },
        career: { ...DEFAULT_SETTINGS.career, ...(s.career || {}) },
      };
      // The game uses saved values before the settings sliders can constrain them.
      for (const [key, min, max] of [
        ['sensitivity', 0.2, 24], ['adsSensMult', 0.3, 4], ['fov', 70, 120], ['viewmodelFov', 40, 70], ['volume', 0, 1],
        ['renderScale', 0.5, 1], ['sharpness', 0, 1], ['botCount', 1, 8],
      ]) {
        const value = merged[key];
        merged[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : DEFAULT_SETTINGS[key];
      }
      merged.botCount = Math.round(merged.botCount);
      if (typeof merged.cameraProfile !== 'string' || !Object.hasOwn(cameraProfiles, merged.cameraProfile)) {
        merged.cameraProfile = DEFAULT_SETTINGS.cameraProfile;
      }
      if (merged.upscaling !== 'dynamic' && !PRESET_UPSCALING.includes(merged.upscaling)) {
        merged.upscaling = DEFAULT_SETTINGS.upscaling;
      }
      if (typeof merged.botDifficulty !== 'string' || !Object.hasOwn(DIFFICULTY, merged.botDifficulty)) {
        merged.botDifficulty = DEFAULT_SETTINGS.botDifficulty;
      }
      for (const key of ['invertY', 'toggleAds', 'holdCrouch', 'reduceMotion', 'cameraShutter', 'squadCalls', 'fastRender', 'fastRenderTriangles']) {
        if (typeof merged[key] !== 'boolean') merged[key] = DEFAULT_SETTINGS[key];
      }
      if (!['toggle', 'hold'].includes(merged.leanMode)) merged.leanMode = DEFAULT_SETTINGS.leanMode;
      if (!['random','clear','mist','rain'].includes(merged.weather)) merged.weather = 'random';
      if (!['random','dawn','day','dusk'].includes(merged.timeOfDay)) merged.timeOfDay = 'random';
      if (!PRIMARY_LIST.includes(merged.loadout.primary)) merged.loadout.primary = DEFAULT_SETTINGS.loadout.primary;
      if (!SECONDARY_LIST.includes(merged.loadout.secondary)) merged.loadout.secondary = DEFAULT_SETTINGS.loadout.secondary;
      // A missing map needs its own writable object. Individual slots can intentionally be null.
      const attachments = s.loadout?.attachments;
      if (!attachments || typeof attachments !== 'object' || Array.isArray(attachments)) merged.loadout.attachments = {};
      return retry ? useLowOnce(merged) : merged;
    }
  } catch { /* ignore */ }
  return structuredClone(DEFAULT_SETTINGS);
}

export function saveSettings(s) {
  try { localStorage.setItem('ironline.settings', JSON.stringify(settingsToSave(s))); } catch { /* ignore */ }
}

// Career levels: each level needs a bit more XP than the last.
export function levelInfo(xp) {
  let lvl = 1, need = 1200, acc = 0;
  while (xp >= acc + need && lvl < 99) { acc += need; lvl++; need = Math.round(need * 1.12); }
  return { lvl, into: xp - acc, need, frac: (xp - acc) / need };
}
const RANKS = ['RECRUIT', 'PRIVATE', 'SPECIALIST', 'CORPORAL', 'SERGEANT', 'STAFF SGT', 'LIEUTENANT', 'CAPTAIN', 'MAJOR', 'COLONEL', 'COMMANDER'];
const rankName = (lvl) => RANKS[Math.min(RANKS.length - 1, Math.floor((lvl - 1) / 3))];
const QUALITY_NAMES = ['Low', 'Medium', 'High', 'Ultra'];

const NAV = [
  { act: 'tdm', label: 'Team Deathmatch', sub: 'Two squads · first to 50', play: true },
  { act: 'control', label: 'Control', sub: 'Hold one zone · 45s to win', play: true },
  { act: 'rotation', label: 'Rotating Control', sub: 'Zone moves every 45s · first to 100s', play: true },
  { act: 'ffa', label: 'Free For All', sub: 'Ironline Depot · Solo', play: true },
  { act: 'range', label: 'Shooting Range', sub: 'Moving targets · ∞ ammo', play: true },
  { act: 'explore', label: 'Explore', sub: 'Walk any map · no bots or timer', play: true },
  { act: 'gunsmith', label: 'Gunsmith', sub: 'Loadout & attachments' },
  { act: 'settings', label: 'Settings', sub: 'Mouse · video · audio · bots' },
  { act: 'controls', label: 'Controls', sub: 'Keys & field notes' },
  { act: 'credits', label: 'Credits', sub: 'Assets & licences' },
];

const roundMode = act => NAV.find(item => item.play && item.act !== 'range' && item.act === act);
const roundURL = (id, mode) => {
  const href = mapURL(id);
  // mapURL can also return a relative link when rendering without a document.
  if (!globalThis.location?.href) return href + (href.includes('?') ? '&' : '?') + 'round=' + mode;
  const target = new URL(href);
  target.searchParams.set('round', mode);
  return target;
};
const mapPreview = (id, info) => `
  <img src="./assets/maps/${id}.webp" alt="" width="384" height="216">
  <span>${info.district}</span><strong>${info.name}</strong>`;

/** All non-HUD screens: main menu, settings, controls, gunsmith, pause, end of match. */
export class Menu {
  constructor(game) {
    this.game = game;
    this.s = game.settings;
    const map = MAPS[game.mapId] ?? MAPS.depot;
    const links = NAV.map(item => {
      if (map === MAPS.depot) return item;
      if (item.act === 'range') return { ...item, sub: 'Load Ironline Depot for practice' };
      return item;
    });
    this.el = h(`<div class="menu" id="menu" tabindex="-1">
      <div class="bgfx"></div>
      <div class="side">
        <div class="logo"><div class="mark"><i></i><i></i><i></i></div><div class="word">IRONLINE<small>TACTICAL SHOOTER</small></div></div>
        <div class="sub" id="menuSub">${map.name.toUpperCase()} · SELECT MODE</div>
        <nav>
          <button class="btn resume primary" data-act="resume" style="display:none"><span class="lbl">Resume</span><span class="desc">Back to the fight</span></button>
          <button class="btn inspect" data-act="inspect" style="display:none"><span class="idx"><kbd>I</kbd></span><span class="lbl">Inspect weapon</span><span class="desc"></span></button>
          ${links.map((n, i) => `<button class="btn ${n.play ? 'play' : ''}" data-act="${n.act}" style="--i:${i}"><span class="idx">${String(i + 1).padStart(2, '0')}</span><span class="lbl">${n.label}</span><span class="desc">${n.sub}</span></button>`).join('')}
          <button class="btn leave" data-act="leave" style="display:none"><span class="lbl">Leave Match</span><span class="desc">Return to main menu</span></button>
        </nav>
        <div class="profile" id="menuProfile"></div>
        <div class="foot"><span><kbd>ESC</kbd> pause</span><span><kbd>T</kbd> gunsmith while dead</span></div>
      </div>
      <div class="main" id="menuMain" tabindex="0" aria-label="Menu details"></div>
    </div>`);
    document.body.appendChild(this.el);
    this.main = this.el.querySelector('#menuMain');
    this.inspectButton = this.el.querySelector('[data-act=inspect]');
    this.el.addEventListener('keydown', (e) => {
      if (e.code !== 'KeyI' || e.repeat || e.isComposing || e.defaultPrevented ||
          e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const b = this.inspectButton;
      if (!this.isOpen || !this.paused || document.hidden || b.disabled || b.closest('[hidden], [inert]') ||
          !b.getClientRects().length || getComputedStyle(b).visibility !== 'visible' ||
          e.target.isContentEditable || e.target.matches('input, textarea, select')) return;
      e.preventDefault();
      e.stopPropagation(); // Don't pass the same press to the newly locked game.
      b.click();
    });
    this.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      game.audio.init(); game.audio.resume();
      game.audio.ui('click');
      this.action(b.dataset.act);
    });
    this.el.addEventListener('pointerover', (e) => {
      const b = e.target.closest('.btn, .wbtn, .att, .map-picker .location');
      if (b && b !== this._hovered) { this._hovered = b; game.audio.ui('hover'); }
    });
    this.page = 'home';
    this.renderPage();
  }

  get exploring() { return this.paused && this.game?.mode?.key === 'explore'; }

  open(paused = false, page = 'home') {
    this.paused = paused;
    const exploring = this.exploring;
    this.page = exploring && page === 'gunsmith' ? 'home' : page;
    this.el.classList.add('on');
    this.el.classList.toggle('paused', paused);
    this.el.classList.toggle('exploring', exploring);
    this.el.querySelector('[data-act=resume]').style.display = paused ? '' : 'none';
    this.el.querySelector('[data-act=resume] .desc').textContent = exploring ? 'Continue exploring' : 'Back to the fight';
    this.el.querySelector('[data-act=leave] .lbl').textContent = exploring ? 'Leave Explore' : 'Leave Match';
    this.el.querySelector('[data-act=settings] .desc').textContent = exploring ? 'Mouse · video · audio' : 'Mouse · video · audio · bots';
    this.el.querySelector('[data-act=controls] .desc').textContent = exploring ? 'Movement & navigation' : 'Keys & field notes';
    this._updateInspectButton();
    this.el.querySelector('[data-act=leave]').style.display = paused ? '' : 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = paused ? 'none' : ''));
    const conditions = this.game.level?.conditions;
    const sky = conditions ? (' · ' + conditions.time + ' · ' + conditions.weather).toUpperCase() : '';
    this.el.querySelector('#menuSub').textContent = paused ? `PAUSED · ${this.game.mode.name}${sky}` : (MAPS[this.game?.mapId] ?? MAPS.depot).name.toUpperCase() + ' · SELECT MODE';
    this.renderPage();
    this._enter();
  }

  _updateInspectButton() {
    const inspect = this.inspectButton;
    const { currentWeapon: w, player, viewmodel, input, cook } = this.game;
    const available = this.paused && !this.exploring && player?.alive && w && !viewmodel?.holstering && cook == null;
    inspect.style.display = available ? '' : 'none';
    if (!available) return;
    const stop = w.state === 'inspect' || input.inspectWeapon === w;
    inspect.querySelector('.lbl').textContent = stop ? 'End inspection' : 'Inspect weapon';
    inspect.querySelector('.desc').textContent = 'Resume · ' + w.stats.name;
  }

  _applyLoadoutChange(changed) {
    const g = this.game;
    g.audio.ui('click');
    if (changed) saveSettings(this.s);
    // The saved choice can differ from the live pair after a failed download.
    else if (this._loadingSelection || g.hasCurrentLoadout()) return;
    return this._loadSelection();
  }

  async _loadSelection() {
    const request = this._loadingSelection = this.game.applyLoadoutChange();
    try {
      const applied = await request;
      if (applied !== false && this.isOpen) this._updateInspectButton();
    } finally {
      if (this._loadingSelection === request) this._loadingSelection = null;
    }
  }

  _enter() {
    // Write the LOD cache backlog while the lobby or results screen is up.
    this.game.saveMenuCache?.();
    // Both pause and the end-of-match menu are safe places to apply a late edit.
    if (this._deferredSelection) {
      this._deferredSelection = false;
      this._loadSelection();
    }
    // Start Tab navigation at the first visible action, even after a mode button disappears.
    this.el.querySelector('.side').scrollTop = 0;
    this.el.focus({ preventScroll: true });
    this.el.classList.remove('enter'); void this.el.offsetWidth; this.el.classList.add('enter');
  }

  close() {
    this.el.classList.remove('on');
    this.game.renderer.onResolutionChange = null;
  }
  get isOpen() { return this.el.classList.contains('on'); }

  async play(act) {
    const g = this.game;
    if (this.el.inert) return;
    this.el.inert = true;
    g.paused = true;
    const status = this.el.querySelector('#menuSub');
    let launch;
    try {
      // Request mouse control within the button gesture, before awaiting any assets.
      if (!await g.input.lock()) {
        status.textContent = 'MOUSE LOCK FAILED · CLICK AGAIN TO RETRY';
        return;
      }
      const resuming = act === 'resume' || act === 'inspect';
      if (!resuming) {
        status.textContent = act === 'explore' ? 'PREPARING MAP · ESC TO CANCEL' : 'PREPARING MATCH · ESC TO CANCEL';
        launch = new AbortController();
        const { signal } = launch;
        const check = () => {
          if (document.hidden || document.pointerLockElement !== g.canvas) launch.abort();
        };
        document.addEventListener('pointerlockchange', check, { signal });
        document.addEventListener('visibilitychange', check, { signal });
        g.canvas?.addEventListener?.('webglcontextlost', () => launch.abort(), { signal });
        addEventListener('pagehide', () => launch.abort(), { signal });
        addEventListener('keydown', e => { if (e.key === 'Escape' || e.code === 'Escape') launch.abort(); }, { signal });
        check();
        const pending = g.startMatch(act, signal);
        // On short screens the player may have scrolled past the cancel hint.
        if (pending) status.scrollIntoView?.({ block: 'nearest' });
        await pending;
      }
      // Esc can release the mouse while the match is still loading.
      if (document.pointerLockElement !== g.canvas) { this.open(true); return; }
      // Keep the current pair in play. The shared download can finish in
      // the background, but must not replace a live or inspected model.
      if (resuming && this._loadingSelection) {
        g.cancelLoadoutChange();
        this._deferredSelection = true;
      }
      if (act === 'inspect') g.requestInspect();
      this.close();
      g.paused = false;
      g.perf?.timing?.watchFirstFrame?.();
    } catch (error) {
      if (document.pointerLockElement === g.canvas) g.input.unlock();
      if (error?.name === 'AbortError') status.textContent = 'CANCELLED · SELECT MODE';
      else if (error?.name === 'TimeoutError') status.textContent = 'STILL LOADING · CLICK TO RETRY';
      else {
        status.textContent = act === 'explore' ? 'MAP FAILED TO LOAD · TRY AGAIN' : 'MATCH FAILED TO LOAD · TRY AGAIN';
        console.error(error);
      }
    } finally {
      launch?.abort();
      this.el.inert = false;
      const retry = this.paused && act !== 'inspect' ? 'resume' : act;
      if (this.isOpen) this.el.querySelector(`[data-act="${retry}"]`)?.focus();
    }
  }

  action(act) {
    const g = this.game;
    if (this.exploring && (act === 'gunsmith' || act === 'inspect')) return;
    if (roundMode(act)) return this.chooseMap(act);
    if (act === 'start-round' || act === 'back') {
      const picker = this.el.querySelector('.map-picker[open]');
      if (!picker) return;
      picker.close();
      if (act === 'start-round') return this.startRound(picker.dataset.mode, picker.querySelector(':checked').value);
      return;
    }
    if (act === 'range' && g.level?.isDepot === false) {
      // The west-road gallery only exists on Depot. The destination needs
      // another click to acquire pointer lock in the new document.
      const target = new URL(mapURL('depot'));
      target.hash = 'range';
      location.assign(target);
      return;
    }
    if (act === 'range' || act === 'resume' || act === 'inspect') return this.play(act);
    if (act === 'leave') {
      g.started = false; g.hud.show(false); g.match.abandon();
      this.open(false);
    } else if (['settings', 'controls', 'gunsmith', 'credits', 'home'].includes(act)) {
      this.page = this.page === act && act !== 'home' ? 'home' : act;
      this.renderPage();
    }
  }

  chooseMap(act, ready = false) {
    const mode = roundMode(act);
    if (!mode || this.paused || this.el.inert) return false;
    const active = this.game.mapId ?? 'depot';
    const choices = Object.entries(MAPS).filter(([id]) => supportsRound(id, act));
    const selected = supportsRound(active, act) ? active : choices[0][0];
    const picker = h(`<dialog class="map-picker" data-mode="${act}" aria-labelledby="picker-title">
      <header>
        <h2 id="picker-title">Choose map</h2><span>${mode.label}</span>
        <button type="button" class="layout-toggle" aria-pressed="false" title="Compare walkable space from above">Layouts</button>
      </header>
      <div class="locations-grid" role="radiogroup" aria-label="Map">${choices.map(([id, info]) => `
        <label class="location" style="--tint:${info.color}">
          <input type="radio" name="map" value="${id}" ${selected === id ? 'checked' : ''}>
          ${mapPreview(id, info)}
        </label>`).join('')}</div>
      <div class="map-summary" aria-live="polite"><strong></strong><span></span></div>
      <footer>
        <button data-act="back"><kbd>Esc</kbd>Back</button>
        <button data-act="start-round" ${ready ? 'autofocus' : ''}></button>
      </footer>
    </dialog>`);
    // Reuse the radio cards so changing the view preserves the selection.
    const toggle = picker.querySelector('.layout-toggle');
    toggle.addEventListener('click', () => {
      const showing = picker.classList.toggle('show-layouts');
      toggle.setAttribute('aria-pressed', String(showing));
      for (const card of picker.querySelectorAll('.location')) {
        const id = card.querySelector('input').value;
        card.querySelector('img').src = './assets/maps/' + id + (showing ? '-floor.png' : '.webp');
      }
    });
    const confirm = picker.querySelector('[data-act=start-round]');
    const update = () => {
      const id = picker.querySelector(':checked').value, map = MAPS[id];
      picker.querySelector('.map-summary strong').textContent = map.name;
      picker.querySelector('.map-summary span').textContent = act === 'control'
        ? 'Hold the ' + map.zone.toLowerCase() + ' for 45 seconds.'
        : act === 'ffa' ? `Random solo starts at least ${FFA_MIN_DISTANCE} m from other players.` : map.description;
      confirm.textContent = id !== active ? 'Load map' : act === 'explore' ? 'Explore' : 'Start round';
    };
    picker.addEventListener('change', update);
    picker.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('input')) {
        event.preventDefault();
        if (!event.repeat) confirm.click();
      }
    });
    picker.addEventListener('close', () => picker.remove(), { once: true });
    update();
    // Native modal focus and Escape restore the previous page, including
    // a completed round's scoreboard, without rerunning its XP award.
    this.el.querySelector(`[data-act="${act}"]`).focus();
    this.el.appendChild(picker);
    picker.showModal();
    if (!ready) picker.querySelector(':checked').focus();
    return true;
  }

  startRound(act, id) {
    if (!roundMode(act) || !supportsRound(id, act) || this.paused) return;
    if (id === (this.game.mapId ?? 'depot')) return this.play(act);
    // A new scene needs a new document and a fresh pointer-lock gesture.
    // Carry the chosen mode through that load, never a request to auto-play.
    saveSettings(this.s);
    location.assign(roundURL(id, act));
  }

  renderPage() {
    const m = this.main;
    const pages = { settings: this.settingsHtml, gunsmith: this.gunsmithHtml, controls: this.controlsHtml, credits: this.creditsHtml, home: this.homeHtml };
    m.innerHTML = (pages[this.page] || this.homeHtml).call(this);
    m.scrollTop = 0;
    m.dataset.page = this.page;
    m.classList.remove('swap'); void m.offsetWidth; m.classList.add('swap');
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.toggle('sel', b.dataset.act === this.page));
    this.renderProfile();
    this.bindPage();
  }

  renderProfile() {
    if (this.exploring) return;
    const c = this.s.career;
    const L = levelInfo(c.xp);
    this.el.querySelector('#menuProfile').innerHTML = `
      <div class="lvl"><b>${L.lvl}</b><span>LVL</span></div>
      <div class="pinfo"><div class="rank">${rankName(L.lvl)}</div>
        <div class="xpbar"><i style="transform:scaleX(${L.frac.toFixed(3)})"></i></div>
        <div class="xptxt">${L.into.toLocaleString()} / ${L.need.toLocaleString()} XP · ${c.matches} matches · ${c.kills} kills</div></div>`;
  }

  // ---------------------------------------------------------------- pages
  mapCards() {
    if (this.paused && !this.exploring) return '';
    const active = this.game?.mapId ?? 'depot';
    return `<section class="card locations"><h3>${this.exploring ? 'Switch map' : 'Map'} <span>Choose a location to load</span></h3>
      <div class="locations-grid">${Object.entries(MAPS).map(([id, info]) => {
        const selected = id === active;
        const target = this.exploring ? roundURL(id, 'explore') : mapURL(id);
        return `<a class="location" style="--tint:${info.color}" ${selected ? 'aria-current="page"' : 'href="' + esc(target) + '"'}>
          ${mapPreview(id, info)}
        </a>`;
      }).join('')}</div></section>`;
  }

  homeHtml() {
    const map = MAPS[this.game?.mapId] ?? MAPS.depot;
    if (this.exploring) return `${this.mapCards()}
      <div class="card"><h3>Exploring ${map.name}</h3><div class="brief">
        <div><b>${map.district}</b><span>${map.description}</span></div>
        <div><b>Route map</b><span>Hold <kbd>M</kbd> to see your position and the routes through ${map.name}.</span></div>
        <div><b>Return to entry</b><span>Press <kbd>F</kbd> to go back to your starting point.</span></div>
      </div></div>`;
    const range = this.paused && this.game.mode?.range;
    const lo = this.s.loadout;
    const wcard = (id, slotLabel) => {
      const def = WEAPONS[id];
      const { att } = computeStats(id, { ...def.defaults, ...lo.attachments[id] });
      const list = SLOTS.filter((sl) => att[sl]).map((sl) => `<span>${esc(ATTACHMENTS[att[sl]]?.name ?? '')}</span>`).join('');
      return `<div class="wcard" data-act="gunsmith"><div class="slotlbl">${slotLabel}</div><div class="wn">${esc(def.name)}</div><div class="wc">${esc(def.cls)}</div><div class="atts">${list || '<span class="dim">No attachments</span>'}</div></div>`;
    };
    const d = DIFFICULTY[this.s.botDifficulty]?.label ?? '';
    return `${this.mapCards()}<div class="card hero"><h3>Loadout</h3><div class="loadout">${wcard(lo.primary, 'PRIMARY')}${wcard(lo.secondary, 'SECONDARY')}
        <div class="wcard eq"><div class="slotlbl">GRENADES</div><div class="wn">Frag ×2 · Smoke ×1</div><div class="wc">Hold G to cook · H for smoke</div>${range ? '' : '<div class="atts"><span>Killstreak · UAV at 4</span></div>'}</div></div></div>
      <div class="card"><h3>Briefing</h3><div class="brief">
        <div><b>${map.name}</b><span>Hold <kbd>M</kbd> for the route map. ${map.description}</span></div>
        ${range
          ? `<div><b>Shooting Range</b><span>Hits score 50 points or 100 for a bullseye. Moving targets double the score. Hold <kbd>Tab</kbd> for stats or press <kbd>${esc(range.resetKey)}</kbd> to restart.</span></div>`
          : `<div><b>Bots · ${esc(d)}</b><span>Team modes are ${this.s.botCount}v${this.s.botCount}. Bots react to gunfire and footsteps, flank and take cover.</span></div>`}
        <div><b>Movement</b><span>Double-tap <kbd>Shift</kbd> to sprint faster. Press <kbd>C</kbd> to crouch or slide mid-sprint, <kbd>Z</kbd> to go prone and <kbd>Space</kbd> to vault a ledge.</span></div>
      </div></div>`;
  }

  leanLabel() {
    return this.s.leanMode === 'hold' ? 'Hold to lean left / right' : 'Lean left / right · tap again to stand';
  }

  controlsHtml() {
    const k = (key, label) => `<div class="krow"><span class="keys">${key.split(' ').map((x) => x === '/' ? 'or' : `<kbd>${x}</kbd>`).join('')}</span><span>${label}</span></div>`;
    if (this.exploring) return `<div class="card"><h3>Controls</h3><div class="kgrid">
      <div>${k('W A S D', 'Move')}${k('Mouse', 'Look')}${k('Shift', 'Sprint · double-tap to sprint faster')}
      ${k('Space', 'Jump · vault · mantle')}${k('C / Ctrl', 'Crouch · slide while sprinting')}${k('Z', 'Go prone / get up')}</div>
      <div>${k('L-Alt', 'Walk')}${k('Q E', this.leanLabel())}${k('M', 'Hold for the route map')}
      ${k('F', 'Return to entry')}${k('Esc', 'Pause')}</div>
    </div></div>`;
    return `<div class="card"><h3>Controls</h3><div class="kgrid">
      <div>${k('W A S D', 'Move')}${k('Mouse', 'Look')}${k('LMB', 'Fire')}${k('RMB', 'Aim down sights')}
      ${k('Shift', 'Sprint · double-tap tactical sprint · hold breath when scoped')}${k('Space', 'Jump · vault · mantle')}
      ${k('C / Ctrl', 'Crouch · Slide while sprinting')}${k('Z', 'Go prone / get up')}${k('L-Alt', 'Walk quietly')}${k('Q E', this.leanLabel())}</div>
      <div>${k('R', 'Reload (tactical keeps one chambered)')}${k('B', 'Fire mode')}${k('1 2', 'Primary / secondary (or wheel)')}
      ${k('V', 'Melee · backstab kills')}${k('G', 'Frag grenade · hold to cook')}${k('H', 'Smoke grenade')}${k('I', 'Inspect weapon · tap again to lower')}${k('L', 'Toggle laser')}
      ${k('M', 'Hold for the route map')}${k('Tab', 'Scoreboard or range stats')}
      ${k('F', 'Restart shooting range')}${k('T', 'Gunsmith while dead')}${k('Esc', 'Pause')}</div>
    </div></div>
    <div class="card"><h3>Field notes</h3><div class="notes">
      <p>Bullets are simulated projectiles with travel time and drop. Wood, plaster and thin metal can be shot through; concrete and brick stop rounds.</p>
      <p>Tactical reloads are faster and keep a round chambered. Sprinting lowers your weapon — there is a short sprint-to-fire delay.</p>
      <p>Bots hear unsuppressed gunfire and footsteps; walk or crouch to stay quiet. Four kills without dying calls in a UAV.</p>
    </div></div>`;
  }

  creditsHtml() {
    const c = (what, who) => `<div class="cr"><b>${what}</b><span>${who}</span></div>`;
    return `<div class="card"><h3>Credits</h3><div class="credits">
      ${c('First-person guns', 'Sketchfab CC BY 4.0: Firewarden (M4A1), Hitansh_3DArtist (SCAR-L), Rotuma (MP5), Naudaff3D (M24), erhanmatur (AWM), Alexcanot (P226), egorbelous (M1911); ArmsMuseum (VSS, CC0); tris09 (870)')}
      ${c('Optics', 'valterjherson1, Argentavisss, ense7en — CC BY 4.0')}
      ${c('First-person arms & grip templates', 'DJMaesen, ccransh — CC BY 4.0')}
      ${c('First-person rifle animations', 'Free FPS Template (Fab), used under its licence')}
      ${c('Fallback weapons & FP data', 'Operation Steel Tide (MIT) · meshes CC0 by nisu, taradavies, Quaternius')}
      ${c('Soldiers', '1799danly (tactical suit), BAMEN — CC BY 4.0')}
      ${c('Bot motion capture', '100STYLE (Mason, Starke, Komura) — CC BY 4.0 · Quaternius UAL 1 & 2 — CC0')}
      ${c('Gunshots & foley', 'The Free Firearm Sound Library — CC0')}
      ${c('Impacts, footsteps, UI & explosion sounds', 'Kenney (Impact, Interface, Sci-Fi Sounds) — CC0')}
      ${c('Squad voices', 'Radio Soldier excerpts by VoiceBosch (SoundBiter), edited and levelled — CC BY 4.0 · Kenney, Jeffrey M. Smith and Engie201 — CC0')}
      ${c('Textures, props, HDRI, decals', 'ambientCG & Poly Haven — CC0')}
      ${c('Upscaling', 'AMD FidelityFX FSR 1 (EASU/RCAS) — MIT')}
      ${c('Fonts', 'Rajdhani, Barlow Condensed — SIL OFL')}
      ${c('Full list', 'See README.md › Credits & licences')}
    </div></div>`;
  }

  settingsHtml() {
    const s = this.s;
    const exploring = this.exploring;
    const range = (key, label, min, max, step, fmt = (v) => v) => `<label>${label}</label><div class="rng"><input type="range" data-set="${key}" aria-label="${label}" min="${min}" max="${max}" step="${step}" value="${s[key]}" style="--p:${((s[key] - min) / (max - min)) * 100}%"></div><span class="val" data-val="${key}">${fmt(s[key])}</span>`;
    const check = (key, label, hint = '') => `<label>${label}</label><label class="tog"><input type="checkbox" data-set="${key}" aria-label="${label}" ${s[key] ? 'checked' : ''}><i></i>${hint && `<span>${hint}</span>`}</label><span></span>`;
    const sel = (key, label, opts, value = s[key]) => `<label>${label}</label><div class="seg">${opts.map(([v, t]) => `<button class="${String(value) === String(v) ? 'on' : ''}" data-seg="${key}" data-v="${v}">${t}</button>`).join('')}</div><span></span>`;
    return `<div class="card"><h3>Mouse</h3><div class="opts">
      ${range('sensitivity', 'Sensitivity', 0.2, 24, 0.05)}${exploring ? '' : range('adsSensMult', 'ADS sens multiplier', 0.3, 4, 0.05)}
      ${check('invertY', 'Invert Y')}${exploring ? '' : check('toggleAds', 'Toggle ADS')}${check('holdCrouch', 'Hold to crouch')}
      ${sel('leanMode', 'Lean (Q / E)', [['toggle', 'Toggle'], ['hold', 'Hold']])}
    </div></div>
    <div class="card"><h3>Conditions <span>${exploring ? 'Next visit' : 'Next match'}</span></h3><div class="opts">
      ${sel('timeOfDay', 'Time', [['random','Random'],['dawn','Dawn'],['day','Day'],['dusk','Dusk']])}
      ${sel('weather', 'Weather', [['random','Random'],['clear','Clear'],['mist','Mist'],['rain','Rain']])}
    </div></div>
    <div class="card"><h3>Video</h3><div class="opts">
      ${range('fov', 'World FOV (16:9 horizontal)', 70, 120, 1)}${exploring ? '' : range('viewmodelFov', 'Viewmodel FOV (vertical)', 40, 70, 1)}
      ${sel('quality', 'Quality', [['auto', 'Auto'], ...QUALITY_NAMES.map((name, i) => [i, name])], s.qualityAuto === false ? s.quality : 'auto')}
      ${temporaryGraphics(s)
        ? '<span style="grid-column:1/-1;color:var(--dim);font-size:14px">Temporary graphics. Quality and upscaling reset when you reload.</span>'
        : '<span data-texture-notice hidden style="grid-column:1/-1;color:var(--dim);font-size:14px">Reload to apply the new texture resolution.</span>'}
      ${check('fastRender', 'FastRender')}
      ${check('fastRenderTriangles', 'Triangle filtering', 'Requires FastRender')}
      ${sel('upscaling', 'Upscaling (FSR 1)', [['off', 'Off'], ['quality', 'Quality'], ['balanced', 'Balanced'], ['performance', 'Performance'], ['dynamic', 'Dynamic']])}
      ${sel('cameraProfile', 'Camera', Object.entries(cameraProfiles).map(([key, look]) => [key, look.title]))}
      ${check('cameraShutter', 'Motion blur', 'Action camera only')}
      ${range('sharpness', 'Sharpness', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      <label>Render resolution</label><span class="val resinfo" data-resinfo>${this.resInfo()}</span><span></span>
      ${range('renderScale', 'Render scale (FSR&nbsp;off&nbsp;only)', 0.5, 1, 0.05, (v) => Math.round(v * 100) + '%')}
      ${check('fpsCounter', 'Show FPS')}${check('dynamicRes', 'Dynamic resolution', 'On for Dynamic')}${check('adaptiveQuality', 'Adaptive quality', 'Requires Auto')}${check('reduceMotion', 'Reduce camera motion')}
      <label>Graphics benchmark</label><div class="seg">${this.game.started
        ? `<button data-bench disabled style="pointer-events:none">${exploring ? 'Available from the main menu' : 'Available between matches'}</button>`
        : '<button data-bench>Run graphics benchmark</button>'}</div><span></span>
      <template id="timingControls">
        <label id="timingLabel"></label>
        <div class="seg matchTiming">
          <button id="saveTiming" title="Save local frame timings as JSON" aria-describedby="timingLabel timingSummary">Save report</button>
          <span id="timingSummary" role="status"></span>
        </div>
      </template>
      ${exploring ? '' : `<label>Crosshair colour</label><div class="swatches">${['#ffffff', '#7dff6a', '#3fe0ff', '#ffd23f', '#ff4df0'].map((c) => `<button class="${s.crosshairColor === c ? 'on' : ''}" data-color="${c}" style="--c:${c}"></button>`).join('')}</div><span></span>`}
    </div></div>
    <div class="card"><h3>Audio</h3><div class="opts">${range('volume', 'Master volume', 0, 1, 0.01, (v) => Math.round(v * 100))}${exploring ? '' : check('squadCalls', 'Squad voices')}</div></div>
    ${exploring ? '' : `<div class="card"><h3>Match</h3><div class="opts">
      ${sel('botDifficulty', 'Bot difficulty', Object.entries(DIFFICULTY).map(([k, d]) => [k, d.label]))}
      ${range('botCount', 'Team size', 1, 8, 1)}
      ${check('godMode', 'Practice: invulnerable')}
    </div></div>`}`;
  }

  gunsmithHtml() {
    const lo = this.s.loadout;
    const cur = this.gsWeapon || lo.primary;
    this.gsWeapon = cur;
    const def = WEAPONS[cur];
    // Older saves can request no optic even on a model with a fixed one.
    const st = computeStats(cur, { ...def.defaults, ...lo.attachments[cur] });
    const { att } = st;
    const list = (ids, slotName) => ids.map((id) => {
      const w = WEAPONS[id];
      const eq = (slotName === 'primary' ? lo.primary : lo.secondary) === id;
      return `<button class="wbtn ${id === cur ? 'sel' : ''} ${eq ? 'eq' : ''}" data-gs-weapon="${id}" data-gs-slot="${slotName}"><span class="wn">${esc(w.name)}</span><small>${esc(w.cls)}</small>${eq ? '<em>EQUIPPED</em>' : ''}</button>`;
    }).join('');
    const slotsHtml = SLOTS.map((slot) => {
      const opts = def.attachments.filter((a) => ATTACHMENTS[a].slot === slot);
      if (!opts.length) return '';
      return `<div class="slot"><h4>${slot}</h4>
        ${slot === 'optic' && def.fixedOptic ? '' : `<button class="att ${!att[slot] ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="">None</button>`}
        ${opts.map((a) => `<button class="att ${att[slot] === a ? 'sel' : ''}" data-gs-att="${slot}" data-gs-val="${a}">${esc(ATTACHMENTS[a].name)}</button>`).join('')}
      </div>`;
    }).join('');
    const base = computeStats(cur, {});
    const bar = (label, v, b, max, invert = false, fmt = (x) => x) => {
      const pct = Math.min(100, (v / max) * 100), bp = Math.min(100, (b / max) * 100);
      const better = invert ? v < b : v > b;
      const cls = Math.abs(v - b) < 1e-6 ? '' : better ? 'delta-up' : 'delta-down';
      return `<span>${label}</span><div class="barbg"><i style="width:${Math.min(pct, bp)}%"></i>${cls ? `<i class="${cls}" style="left:${Math.min(pct, bp)}%;width:${Math.abs(pct - bp)}%"></i>` : ''}</div><span class="sv ${cls}">${fmt(v)}</span>`;
    };
    const burst = st.modes[0] === 'burst';
    const seconds = (x) => x.toFixed(2) + 's';
    const ttk = [8, 25, 50].map(distance => {
      const { shots, ms } = bodyTTK(st, distance);
      return `<div class="ttk-point"><span>${distance} m</span><span><b>${ms}</b>ms</span><span>${shots} ${shots === 1 ? 'shot' : 'shots'}</span></div>`;
    }).join('');
    return `<div class="gs">
      <div class="card"><h3>Primary</h3><div class="wlist">${list(PRIMARY_LIST, 'primary')}</div>
        <h3 style="margin-top:14px">Secondary</h3><div class="wlist">${list(SECONDARY_LIST, 'secondary')}</div></div>
      <div class="card"><h3>${esc(def.name)} <span class="dim">· ${esc(def.cls)}</span></h3><div class="slots">${slotsHtml}</div></div>
      <div class="card"><h3>Performance</h3><div class="stats">
        ${bar(st.pellets > 1 ? 'Per pellet' : 'Damage', st.damage[0], base.damage[0], 130, false, () => st.damage.join('→'))}
        ${bar('Falloff', st.range[1], base.range[1], 160, false, () => st.range.map(Math.round).join('–') + 'm')}
        ${bar(burst ? 'Burst rate' : 'Fire rate', burst ? st.burstRpm : st.rpm, burst ? base.burstRpm : base.rpm, 1100, false, (x) => x + ' rpm')}
        ${bar('ADS time', st.ads, base.ads, 0.6, true, (x) => Math.round(x * 1000) + 'ms')}
        ${bar('Recoil control', 2 - st.vRecoilMul, 2 - base.vRecoilMul, 1.4, false, (x) => Math.round(x * 100) + '%')}
        ${bar('Mobility', st.mobility, base.mobility, 1.1, false, (x) => Math.round(x * 100) + '%')}
        ${bar('Magazine', st.mag, base.mag, 100)}
        ${bar(st.tube ? 'Per shell' : 'Tac reload', st.tacReload || st.shellReload, base.tacReload || base.shellReload, 6, true, seconds)}
        ${st.tube ? '' : bar('Empty reload', st.emptyReload, base.emptyReload, 6, true, seconds)}
        ${bar(st.pellets > 1 ? 'Pellet spread' : 'Hip spread', st.hipSpread, base.hipSpread, 7, true, (x) => x.toFixed(1) + '°')}
        ${bar('ADS spread', st.adsSpread, base.adsSpread, st.pellets > 1 ? 7 : 1.6, true, (x) => x.toFixed(2) + '°')}
      </div><div class="ttk">
        <div class="ttk-label"><span>Ideal body TTK · 100 HP · ${st.modes[0]}${st.pellets > 1 ? ' · all pellets' : ''}</span>
          ${st.modes.length > 1 ? `<span>Also ${st.modes.slice(1).join(' / ')}</span>` : ''}${st.suppressed ? '<span class="sup">Suppressed</span>' : ''}</div>
        ${ttk}
      </div></div>
    </div>`;
  }

  /** "1232×693 → 1600×900 (FSR Quality)" for the settings page (render owner). */
  resInfo() {
    const R = this.game.renderer, i = R?.internalSize, o = R?.outputSize;
    if (!i || !o) return '';
    const up = i.w !== o.w || i.h !== o.h;
    const mode = { off: R.dynScale < 1 ? 'Dynamic resolution' : 'Upscaled', quality: 'FSR Quality', balanced: 'FSR Balanced', performance: 'FSR Performance', dynamic: 'FSR Dynamic' }[R.upscaling] || '';
    const resolution = up ? `${i.w}×${i.h} → ${o.w}×${o.h} · ${mode}` : `${o.w}×${o.h} · ${R.upscaling === 'off' ? 'FSR off' : mode + ' (100%)'}`;
    return R.softwareDprLimited ? resolution + ' · Software limit 1×' : resolution;
  }

  // The worker may finish reading a previous hang after Settings has opened.
  // Update only the report row, keeping focus and edits on the current page.
  refreshTiming() {
    const timing = this.game.perf?.timing;
    if (!timing?.frames && !timing?.lastHang) return;
    const template = this.main.querySelector('#timingControls');
    if (template) template.replaceWith(template.content);
    const label = this.main.querySelector('#timingLabel');
    if (!label) return;
    const phase = { simulation: 'Simulation', worldPhysics: 'Physics', cameraAndEffects: 'Camera and effects',
      render: 'Rendering', waitingForFrame: 'Waiting for frame', loadoutCompile: 'Preparing loadout',
      shaderUniforms: 'Reading shader data', rosterSetup: 'Preparing match' }[timing.lastHang?.phase] || 'Game loop';
    const response = timing.lastHang?.responseAfterMs;
    label.textContent = response ? 'Last stall' : timing.lastHang ? 'Unresponsive frame' : this.exploring ? 'Frame times' : 'Match frame times';
    const gap = response ? `${(response / 1000).toFixed(1)}s gap` : '5s+ gap';
    const pace = timing.pacing?.();
    const info = timing.lastHang ? phase + ' · ' + gap :
      `${(timing.elapsed / timing.frames).toFixed(1)} ms avg · ${timing.peak.toFixed(1)} ms peak`;
    this.main.querySelector('#timingSummary').textContent = info +
      (pace?.p10Fps != null ? ` · ${pace.p10Fps} FPS P10 (last ${pace.frames})` : '');
  }

  bindPage() {
    const m = this.main, s = this.s, g = this.game;
    const autoTier = g.renderer?.gpuInfo?.tier ?? DEFAULT_SETTINGS.quality;
    const refreshGraphics = () => {
      const fast = g.renderer?.fastRender;
      const batching = m.querySelector('[data-set="fastRender"]');
      const triangles = m.querySelector('[data-set="fastRenderTriangles"]');
      if (batching && triangles) {
        batching.checked = fast?.enabled ?? s.fastRender;
        triangles.disabled = !batching.checked;
        triangles.checked = batching.checked && (fast?.triangles ?? s.fastRenderTriangles);
      }
      const shutter = m.querySelector('[data-set="cameraShutter"]');
      if (shutter) {
        shutter.disabled = s.cameraProfile !== 'action' || s.reduceMotion;
        shutter.checked = !shutter.disabled && s.cameraShutter;
      }
      m.querySelectorAll('[data-seg="cameraProfile"]').forEach(button =>
        button.setAttribute('aria-pressed', button.classList.contains('on')));
      const scale = m.querySelector('[data-set="renderScale"]');
      if (scale) scale.disabled = s.upscaling !== 'off';
      const dynamic = m.querySelector('[data-set="dynamicRes"]');
      if (dynamic) {
        // Dynamic upscaling always scales. Keep the fixed-mode preference intact.
        dynamic.disabled = s.upscaling === 'dynamic';
        dynamic.checked = dynamic.disabled || s.dynamicRes !== false;
      }
      const auto = s.qualityAuto !== false;
      const adaptive = m.querySelector('[data-set="adaptiveQuality"]');
      if (!adaptive) return;
      // Preserve the player's preference while a fixed preset disables adaptation.
      adaptive.disabled = !auto;
      adaptive.checked = auto && s.adaptiveQuality !== false;
      m.querySelectorAll('[data-seg="quality"]').forEach((button) => {
        if (button.dataset.v === 'auto') button.textContent = `Auto (${QUALITY_NAMES[auto ? s.quality : autoTier]})`;
        button.setAttribute('aria-pressed', button.classList.contains('on'));
      });
      const note = m.querySelector('[data-texture-notice]');
      if (!note || !g.assets) return;
      const scenery = s.quality === 0 ? 512 : auto && s.quality === 1 ? 1024 : undefined;
      note.hidden = g.assets.textureBudget?.scenery === scenery;
    };
    refreshGraphics();
    const refreshRes = () => {
      const el = m.querySelector('[data-resinfo]');
      if (!el) return;
      const text = this.resInfo();
      if (el.textContent !== text) el.textContent = text;
    };
    if (g.renderer) g.renderer.onResolutionChange = this.page === 'settings' ? refreshRes : null;
    m.querySelectorAll('input[data-set]').forEach((el) => {
      const key = el.dataset.set;
      el.addEventListener('input', () => {
        let v = el.type === 'checkbox' ? el.checked : el.type === 'range' ? parseFloat(el.value) : el.value;
        s[key] = v;
        if (el.type === 'range') el.style.setProperty('--p', `${((v - el.min) / (el.max - el.min)) * 100}%`);
        const lbl = m.querySelector(`[data-val="${key}"]`);
        if (lbl) lbl.textContent = key === 'volume' ? Math.round(v * 100) : key === 'renderScale' || key === 'sharpness' ? Math.round(v * 100) + '%' : v;
        if (key === 'volume') g.audio.setVolume(v);
        if (key === 'fastRender' || key === 'fastRenderTriangles') {
          // These switches only change draw submission. Leave quality, render
          // targets and shader programs intact, even while a match is paused.
          const fast = g.renderer.fastRender;
          if (key === 'fastRender') fast.enabled = v;
          else fast.triangles = v;
          refreshGraphics();
        }
        if (key === 'reduceMotion') refreshGraphics();
        if (key === 'adaptiveQuality' && !v) s.adaptiveLevel = 0;
        if (['renderScale', 'sharpness', 'dynamicRes', 'adaptiveQuality'].includes(key)) { g.renderer.applySettings(); refreshRes(); }
        if (el.type === 'checkbox') g.audio.ui('click');
        saveSettings(s);
      });
    });
    m.querySelectorAll('[data-seg]').forEach((el) => el.addEventListener('click', () => {
      const key = el.dataset.seg;
      if (key === 'quality') {
        if (el.classList.contains('on')) return;
        s.qualityAuto = el.dataset.v === 'auto';
        s.quality = s.qualityAuto ? autoTier : Number(el.dataset.v);
        s.adaptiveLevel = 0;
        g.adaptive?.reset();
        if (s.upscalingAuto !== false) s.upscaling = PRESET_UPSCALING[s.quality];
      } else {
        s[key] = el.dataset.v;
        if (key === 'upscaling') s.upscalingAuto = false;
      }
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      if (key === 'quality' || key === 'upscaling' || key === 'cameraProfile') {
        refreshGraphics();
        g.renderer.applySettings();
        m.querySelectorAll('[data-seg="upscaling"]').forEach((b) => b.classList.toggle('on', b.dataset.v === s.upscaling));
        refreshRes();
      }
      g.audio.ui('click');
      saveSettings(s);
    }));
    m.querySelector('[data-bench]')?.addEventListener('click', () => {
      if (g.started) return;
      g.audio.ui('click');
      runBenchmark(g);
    });
    m.querySelector('#timingControls')?.content.querySelector('#saveTiming').addEventListener('click', () => {
      const data = JSON.stringify(g.perf.timing.report(), null, 2);
      const file = new Blob([data], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'ironline-match-timings.json';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    this.refreshTiming();
    m.querySelectorAll('[data-color]').forEach((el) => el.addEventListener('click', () => {
      s.crosshairColor = el.dataset.color;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      g.audio.ui('click'); saveSettings(s);
    }));
    m.querySelectorAll('[data-gs-weapon]').forEach((el) => el.addEventListener('click', () => {
      const id = el.dataset.gsWeapon, slot = el.dataset.gsSlot;
      const changed = s.loadout[slot] !== id;
      const browsing = this.gsWeapon !== id;
      if (changed) s.loadout[slot] = id;
      this.gsWeapon = id;
      this._applyLoadoutChange(changed);
      if (changed || browsing) this._rerender(`[data-gs-weapon="${id}"]`);
    }));
    m.querySelectorAll('[data-gs-att]').forEach((el) => el.addEventListener('click', () => {
      const cur = this.gsWeapon;
      const att = { ...(WEAPONS[cur].defaults || {}), ...(s.loadout.attachments[cur] || {}) };
      const slot = el.dataset.gsAtt, val = el.dataset.gsVal;
      if ((att[slot] ?? '') === val) return this._applyLoadoutChange(false);
      if (val) att[slot] = val; else delete att[slot];
      // Store explicit nulls so removing a default attachment sticks.
      const store = { ...att };
      for (const sl of SLOTS) if (!(sl in store)) store[sl] = null;
      s.loadout.attachments[cur] = store;
      this._applyLoadoutChange(true);
      this._rerender(`[data-gs-att="${slot}"][data-gs-val="${val}"]`);
    }));
  }

  // A selection rebuilds the buttons. Keep the active option and scroll position.
  _rerender(selector) {
    const st = this.main.scrollTop;
    this.main.innerHTML = this.gunsmithHtml();
    this.main.scrollTop = st;
    this.main.querySelector(selector)?.focus({ preventScroll: true });
    this.bindPage();
  }

  // ---------------------------------------------------------------- end of match
  showEnd(result) {
    const g = this.game, p = g.player, ms = g.matchStats, c = this.s.career;
    g.hud.scoreboard(false);
    g.hud.show(false);
    const before = levelInfo(c.xp);
    const winBonus = result === 'VICTORY' ? 500 : result === 'DRAW' ? 250 : 100;
    const xpGain = Math.round(p.stats.score + winBonus);
    c.xp += xpGain; c.matches++; if (result === 'VICTORY') c.wins++;
    c.kills += p.stats.kills; c.deaths += p.stats.deaths;
    saveSettings(this.s);
    const after = levelInfo(c.xp);
    const sorted = [...g.actors].sort((a, b) => b.stats.score - a.stats.score);
    const place = sorted.indexOf(p) + 1;
    const acc = ms.shots ? Math.round((ms.hits / ms.shots) * 100) : 0;
    const kd = (p.stats.kills / Math.max(1, p.stats.deaths)).toFixed(2);
    const medals = Object.entries(ms.medals).sort((a, b) => (MEDALS[b[0]]?.tier ?? 0) - (MEDALS[a[0]]?.tier ?? 0));
    const resCls = result === 'VICTORY' ? 'win' : result === 'DRAW' ? 'draw' : 'loss';
    const stat = (lbl, val, i) => `<div class="st" style="--i:${i}"><b>${val}</b><span>${lbl}</span></div>`;
    const teamRows = (list) => list.map((a, i) => `<tr class="${a === p ? 'me' : ''}"><td class="rk">${i + 1}</td><td>${esc(a.name)}</td><td class="n">${a.stats.score}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.assists}</td></tr>`).join('');
    const thead = '<tr><th></th><th>OPERATOR</th><th class="n">SCORE</th><th class="n">K</th><th class="n">D</th><th class="n">A</th></tr>';
    const boards = g.mode.teams
      ? `<div class="eboards"><div class="ta"><h4><span>FRIENDLY</span><b>${g.mode.score[p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team === p.team))}</table></div><div class="tb"><h4><span>ENEMY</span><b>${g.mode.score[1 - p.team]}</b></h4><table>${thead}${teamRows(sorted.filter((a) => a.team !== p.team))}</table></div></div>`
      : `<div class="eboards one"><div><table>${thead}${teamRows(sorted)}</table></div></div>`;
    this.main.innerHTML = `<div class="endscreen ${resCls}">
      <div class="result"><div class="rtxt">${result}</div><div class="rsub">${esc(g.mode.name)} · ${g.mode.teams ? `${g.mode.score[p.team]} — ${g.mode.score[1 - p.team]}` : `PLACED #${place} OF ${sorted.length}`}</div></div>
      <div class="card"><h3>Your match</h3><div class="estats">
        ${stat('SCORE', p.stats.score, 0)}${stat('KILLS', p.stats.kills, 1)}${stat('DEATHS', p.stats.deaths, 2)}${stat('K/D', kd, 3)}
        ${stat('ACCURACY', acc + '%', 4)}${stat('HEADSHOTS', ms.headshots, 5)}${stat('BEST STREAK', ms.bestStreak, 6)}${stat('ASSISTS', p.stats.assists, 7)}
      </div>
      ${medals.length ? `<div class="emedals">${medals.map(([k, n], i) => `<div class="em" style="--i:${i}">${medalSvg(k, 52)}<span>${MEDALS[k].title}</span>${n > 1 ? `<b>×${n}</b>` : ''}</div>`).join('')}</div>` : '<div class="emedals none">No medals this time — chain kills, land headshots and break streaks to earn them.</div>'}
      <div class="exp"><div class="xl"><b class="lv">${before.lvl}</b><span>LVL</span></div><div class="xb"><div class="xpbar big"><i class="prev" style="transform:scaleX(${before.frac.toFixed(3)})"></i><i class="gain"></i></div>
        <div class="xptxt"><span>+${xpGain.toLocaleString()} XP</span><span class="dim">MATCH ${p.stats.score} · ${result === 'VICTORY' ? 'WIN' : result === 'DRAW' ? 'DRAW' : 'COMPLETION'} +${winBonus}</span></div></div></div>
      </div>
      <div class="card"><h3>Scoreboard</h3>${boards}</div>
    </div>`;
    this.page = 'end';
    this.paused = false;
    this.main.dataset.page = 'end';
    this.main.scrollTop = 0;
    this.el.classList.add('on');
    this.el.classList.remove('paused');
    this.el.querySelector('[data-act=resume]').style.display = 'none';
    this.el.querySelector('[data-act=inspect]').style.display = 'none';
    this.el.querySelector('[data-act=leave]').style.display = 'none';
    this.el.querySelectorAll('.btn.play').forEach((b) => (b.style.display = ''));
    this.el.querySelectorAll('nav .btn').forEach((b) => b.classList.remove('sel'));
    this.el.querySelector('#menuSub').textContent = 'MATCH COMPLETE · PLAY AGAIN';
    this._enter();
    this.main.classList.remove('swap'); void this.main.offsetWidth; this.main.classList.add('swap');
    this.renderProfile();
    // Animate XP bar: fill from previous to new (wrapping on level up).
    const gain = this.main.querySelector('.xpbar .gain'), lvEl = this.main.querySelector('.exp .lv');
    const startF = before.frac, levels = after.lvl - before.lvl;
    gain.style.left = `${startF * 100}%`;
    setTimeout(() => {
      if (!this.isOpen || !gain.isConnected) return;
      if (levels === 0) { gain.style.width = `${(after.frac - startF) * 100}%`; return; }
      gain.style.width = `${(1 - startF) * 100}%`;
      setTimeout(() => {
        if (!this.isOpen || !gain.isConnected) return;
        lvEl.textContent = after.lvl; lvEl.parentElement.classList.add('up');
        this.game.audio.ui('streak');
        gain.style.transition = 'none'; gain.style.left = '0'; gain.style.width = '0';
        this.main.querySelector('.xpbar .prev').style.transform = 'scaleX(0)';
        void gain.offsetWidth; gain.style.transition = '';
        gain.style.width = `${after.frac * 100}%`;
      }, 1000);
    }, 900);
  }
}
