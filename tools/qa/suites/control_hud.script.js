// node tools/qa/submit.mjs hud tools/qa/suites/control_hud.json
(() => {
  const g = window.__game, p = g.player, h = g.hud, zone = g.mode.control;
  const { objective, bearing, range, goal, mmWrap } = h.el;
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const visible = () => !!objective.getClientRects().length;
  const update = () => { g.match.updateControl(0); h.update(0); };
  // Keep the scenario deterministic and inspect poses synchronously, without rendering between steps.
  for (const b of g.bots) b.position.set(18, 0, 18);
  const enemy = g.bots.find((b) => b.alive && b.team !== p.team);
  assert(enemy, 'Expected a live opponent');
  const ring = g.match.controlRing;
  assert(ring.material.depthTest && !ring.material.depthWrite, 'Zone should respect cover');
  const vertices = ring.geometry.attributes.position;
  let outer = 0, height = 0;
  for (let i = 0; i < vertices.count; i++) {
    outer = Math.max(outer, Math.hypot(vertices.getX(i), vertices.getY(i)));
    height = Math.max(height, vertices.getZ(i));
  }
  assert(Math.abs(outer - zone.radius) < 0.001 && height >= 0.12, 'Boundary does not match zone');
  const states = [];
  for (const [a, b, expected] of [[7.1, 7.1, 'open'], [6.9, 7.1, 'friendly'], [6.9, 6.9, 'contested'], [7.1, 6.9, 'enemy']]) {
    p.position.copy(zone.center).x += a;
    enemy.position.copy(zone.center).x -= b;
    update();
    assert(zone.status === expected && goal.textContent.includes(expected.toUpperCase()), 'Wrong boundary status ' + expected);
    assert('#' + ring.material.color.getHexString() === zone.color, 'Stale boundary color');
    states.push(zone.status);
  }
  enemy.position.set(18, 0, 18);
  p.position.copy(zone.center);
  p.position.z += 48;
  const headings = [];
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    p.yaw = yaw;
    update();
    assert(visible() && range.textContent === '48 m', 'Lost objective beyond the minimap');
    const arrow = new DOMMatrixReadOnly(getComputedStyle(bearing).transform);
    assert(Math.abs(arrow.a - Math.cos(yaw)) < 0.01 && Math.abs(arrow.b - Math.sin(yaw)) < 0.01, 'Bearing drifted from heading');
    headings.push(Math.round(yaw * 180 / Math.PI));
  }
  enemy.position.copy(zone.center);
  update();
  assert(goal.textContent.includes('ENEMY'), 'Missing opposing hold');
  p.position.copy(zone.center);
  update();
  assert(goal.textContent.includes('CONTESTED') && range.textContent === 'In zone', 'Missing contest');
  const marker = objective.getBoundingClientRect(), score = goal.closest('#score').getBoundingClientRect();
  assert(mmWrap.getBoundingClientRect().right <= score.left, 'Map overlaps score');
  assert(marker.top >= score.bottom && marker.bottom <= innerHeight / 2 - 20, 'Marker overlaps score or reticle');
  enemy.position.set(18, 0, 18);
  update();
  assert(goal.textContent.includes('FRIENDLY') && range.textContent === 'Scoring', 'Missing local hold');
  p.alive = false;
  update();
  assert(!visible(), 'Marker survived elimination');
  p.alive = true;
  update();
  assert(visible(), 'Marker did not return on respawn');
  g.mode.control = null;
  h.update(0);
  assert(!visible(), 'Marker remained in non-control mode');
  return { states, headings, scoreBottom: score.bottom, markerTop: marker.top, markerBottom: marker.bottom };
})()
