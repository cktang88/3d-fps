// node tools/qa/control_motion.mjs
// Walk across both edges of the control zone with real input, movement and scoring.
import assert from 'node:assert/strict';
import { Match, MODES } from '../../src/game/Match.js';
import { inputFixture } from './input_fixture.mjs';

const { g, p, equip, key } = await inputFixture(['m4']);
const { HUD } = await import('../../src/ui/HUD.js');
const match = g.match = new Match(g);
match.state = 'live';
p.team = 0;

// Use the HUD's real objective update at its normal place in the frame.
const marker = Object.create(HUD.prototype);
marker._cache = {};
marker.el = {
  objective: { classList: { toggle() {} }, style: { setProperty() {} } },
  bearing: { style: {} }, range: {},
};
g.hud.update = () => marker.updateObjective(g.mode.control, p);

for (const hz of [30, 60, 120]) {
  for (const enemyPresent of [false, true]) {
    equip();
    const zone = match.beginControl();
    g.mode = { ...MODES.control, control: zone, timeLeft: MODES.control.time, score: [0, 0] };
    g.actors = [p];
    if (enemyPresent) g.actors.push({ alive: true, team: 1, position: zone.center });
    const start = zone.center.clone().setY(0.03);
    start.z += (zone.radius + 1) * (enemyPresent ? -1 : 1);
    p.spawn(start, enemyPresent ? Math.PI : 0);
    key('KeyW', true);
    const ticks = [0, 0];
    let crossings = 0;
    for (let i = 0; i < 5 * hz; i++) {
      const label = `${hz} Hz, enemy=${enemyPresent}, frame ${i}`;
      // Award elapsed time to the previous occupants, then display the new positions.
      const before = zone.contains(p.position);
      if (before && !enemyPresent) ticks[0]++;
      if (!before && enemyPresent) ticks[1]++;
      g.update(1 / hz);
      const inside = zone.contains(p.position);
      if (inside !== before) crossings++;
      const status = enemyPresent ? (inside ? 'contested' : 'enemy') : (inside ? 'friendly' : 'open');
      assert.equal(zone.status, status, label + ' stale control state');
      assert.equal('#' + match.controlRing.material.color.getHexString(), zone.color, label + ' stale ring');
      const range = marker.el.range.textContent;
      if (inside) assert.equal(range, enemyPresent ? 'In zone' : 'Scoring', label + ' stale marker');
      else assert.match(range, /^\d+ m$/, label + ' missing distance');
      for (const t of [0, 1]) {
        assert(Math.abs(zone.time[t] - ticks[t] / hz) < 1e-8, label + ' incorrect held time');
        assert.equal(g.mode.score[t], Math.floor(ticks[t] / hz), label + ' incorrect score');
      }
    }
    key('KeyW', false);
    assert.equal(crossings, 2, `${hz} Hz expected one entry and one exit`);
  }
  console.log(`${hz} Hz control display and scoring passed for solo and contested crossings.`);
}
