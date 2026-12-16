import './depot-map.css';
import { MAPS } from '../world/Maps.js';

const plans = {
  orchard: new URL('../../docs/maps/orchard.svg', import.meta.url).href,
  keel: new URL('../../docs/maps/keel.svg', import.meta.url).href,
  caldera: new URL('../../docs/maps/caldera.svg', import.meta.url).href,
  saffron: new URL('../../docs/maps/saffron.svg', import.meta.url).href,
  tideway: new URL('../../docs/maps/tideway.svg', import.meta.url).href,
};

// The generated sheet has a 116 m square at (72, 142), 8 units per metre, and a
// separate upper-floor detail. Crop the same cached asset for both panels.
const sheet = new URL('../../docs/depot-routes.svg', import.meta.url).href;
const chart = (box) => `<svg class="dm-chart" viewBox="${box}" aria-hidden="true">
  <image href="${sheet}" width="1600" height="1160"/>
</svg>`;
const arrow = `<svg class="dm-arrow" viewBox="-16 -16 32 32" aria-hidden="true">
  <circle r="12" fill="#0e1d26" stroke="#f4f8fa" stroke-width="1.5"/>
  <path d="M0 -15L9 9L0 5L-9 9Z" fill="currentColor" stroke="#0e1d26" stroke-width="1.4"/>
</svg>`;
const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const percent = (ratio) => (ratio * 100).toFixed(3) + '%';

function marker(el, x, z, yaw) {
  el.style.left = percent(x);
  el.style.top = percent(z);
  el.style.transform = `translate(-50%, -50%) rotate(${-yaw}rad)`;
}

/** Held map. No image request or new DOM until the first time it opens. */
export class DepotMap {
  constructor(hud) { this.hud = hud; }

  mount(id = 'depot') {
    const plan = plans[id], map = MAPS[id];
    const root = this.root = document.createElement('section');
    root.id = 'depotMap';
    root.setAttribute('aria-label', map.name + ' route map');
    if (plan) root.className = 'district';
    root.innerHTML = `
      <div class="dm-board">
        ${plan ? `<img class="dm-chart" alt="" src="${plan}">` : chart('72 142 928 928')}
        <div class="dm-zone"></div>
        <div class="dm-player">${arrow}</div>
      </div>
      <div class="dm-info">
        <div class="dm-title"><strong>${map.name}</strong><span>↑ North up</span></div>
        <div class="dm-position">${arrow}<span>You</span><b></b></div>
        <div class="dm-control"><i></i><span>${map.zone}</span><b></b></div>
        ${plan ? `<div class="dm-note">${map.description}</div>` : `<div class="dm-key">
          <span><i class="dm-door"></i>Door</span>
          <span><i class="dm-window"></i>Vault window</span>
          <span><i class="dm-stairs">↑</i>Stairs</span>
          <span class="dm-ramp">
            <svg viewBox="-9 -14 18 28" fill="none" stroke="currentColor" aria-hidden="true">
              <rect x="-8" y="-13" width="16" height="26" fill="#152731"/>
              <path d="M-5 0L0 -6L5 0M-5 7L0 1L5 7" stroke-width="3"/>
            </svg>Ramp
          </span>
          <span><i class="dm-deck"></i>Raised area</span>
          <span><i class="dm-link"></i>Crossover</span>
          <span><i class="dm-spawn"></i>Team spawn</span>
          <span><i class="dm-start"></i>Route start</span>
        </div>
        <div class="dm-office">
          <div>Office upper floor <b>+3.4 m</b></div>
          <div class="dm-detail">${chart('1093 835 445 201')}<div class="dm-upstairs">${arrow}</div></div>
        </div>
        `}
        <div class="dm-next" hidden></div>
        <div class="dm-close">Release <kbd>M</kbd> to close</div>
      </div>`;
    const find = (selector) => root.querySelector(selector);
    this.player = find('.dm-player');
    this.heading = find('.dm-position b');
    this.upstairs = find('.dm-upstairs');
    this.control = find('.dm-control');
    this.note = find('.dm-next');
    this.zoneName = find('.dm-control span');
    this.status = find('.dm-control b');
    this.zone = find('.dm-zone');
    this.hud.appendChild(root);
  }

  hide() {
    if (this.root && !this.root.hidden) this.root.hidden = true;
  }

  update(g) {
    if (!g.input.is('map') || !g.started || g.paused || !g.player.alive ||
      g.match.state !== 'live' || (g.mode.key !== 'explore' && g.input.is('scoreboard'))) return this.hide();
    if (!this.root) this.mount(g.mapId);
    if (this.root.hidden) this.root.hidden = false;
    const { position: p, yaw } = g.player;
    // Match the scale of each generated plan
    // in tools/qa/map_plan.mjs, accounting for the 8 px vertical offset.
    const scale = MAPS[g.mapId]?.planScale ?? 16;
    const width = this.upstairs ? 2 * g.level.bounds : 1536 / scale;
    const depth = this.upstairs ? width : 1200 / scale;
    const origin = this.upstairs ? 0.5 : 592 / 1200;
    marker(this.player, 0.5 + p.x / width, origin + p.z / depth, yaw);
    const degrees = (Math.round(-yaw * 180 / Math.PI) % 360 + 360) % 360;
    const bearing = directions[Math.round(degrees / 45) % 8] + '  ' + String(degrees).padStart(3, '0') + '°';
    if (this.heading.textContent !== bearing) this.heading.textContent = bearing;

    // Match the office inset in tools/qa/depot_map.mjs. Keep the main marker visible upstairs.
    const above = this.upstairs && p.y >= 3 && p.x >= -14 && p.x <= 10 && p.z >= 32 && p.z <= 44;
    if (this.upstairs && this.upstairs.hidden === above) this.upstairs.hidden = !above;
    if (above) marker(this.upstairs, (1344 + 14.4 * p.x - 1093) / 445, (389.25 + 14.4 * p.z - 835) / 201, yaw);

    const c = g.mode.control;
    if (this.control.hidden === !!c) this.control.hidden = this.zone.hidden = !c;
    if (!c) {
      if (this.note) this.note.hidden = true;
      return;
    }
    if (this.lastControl !== c || this.lastColor !== c.color || this.lastSite !== c.site) {
      this.lastSite = c.site;
      if (this.zoneName) this.zoneName.textContent = c.site ?? (MAPS[g.mapId] ?? MAPS.depot).zone;
      this.lastControl = c;
      this.lastColor = c.color;
      this.zone.style.left = percent(0.5 + c.center.x / width);
      this.zone.style.top = percent(origin + c.center.z / depth);
      this.zone.style.width = percent(2 * c.radius / width);
      this.control.style.color = this.zone.style.color = c.color;
    }
    const range = Math.round(Math.hypot(p.x - c.center.x, p.z - c.center.z, c.site ? p.y - c.center.y : 0));
    if (this.note && c.nextSite) {
      const text = 'Next · ' + c.nextSite + ' in ' + Math.ceil(c.remaining) + 's';
      if (this.note.textContent !== text) this.note.textContent = text;
    }
    if (this.note) this.note.hidden = !c.nextSite;
    const status = c.status + ' · ' + (c.contains(p) ? 'inside' : range + ' m');
    if (this.status.textContent !== status) this.status.textContent = status;
  }
}
