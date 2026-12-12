// node tools/qa/submit.mjs hud tools/qa/suites/control_round.json
(async () => {
  const g = window.__game, Q = window.__qa, p = g.player, m = g.match;
  const assert = (ok, message) => { if (!ok) throw Error(message); };
  const { mode, menu, hud } = g;
  const zone = mode.control, ring = m.controlRing;
  const results = [];
  const score = (a, b) => assert(mode.score[0] === a && mode.score[1] === b,
    `Expected ${a}–${b}, received ${mode.score.join('–')}`);
  const simulate = (seconds, status, a, b) => {
    Q.sim(seconds, 0.05);
    score(a, b);
    assert(m.state === 'live' && mode.control.status === status, 'Expected live ' + status);
    assert(hud.el.goal.textContent === status.toUpperCase() + ' · 45S', 'Stale HUD status');
    results.push([status, ...mode.score]);
  };
  const restart = async (key) => {
    Q.thawBots();
    menu.close();
    await g.startMatch(key);
    g.paused = false;
    Q.freezeBots();
    Q.sim(0.05, 0.05);
    assert(g.started && m.state === 'live' && mode.key === key && p.alive, 'Failed to start ' + key);
    score(0, 0);
    assert(!p.stats.kills && !p.stats.score && !m.streak && !m.combat.length, 'Previous round carried over');
  };
  const eliminate = (bot) => {
    bot.spawnProtect = 0;
    bot.takeDamage(bot.health, p, {});
    assert(!bot.alive && p.stats.kills === 1 && p.stats.score > 0, 'Missing personal score');
  };

  // Freeze only actor decisions. Use the real game update, scoring, respawns and end screen.
  Q.releaseAll();
  Q.freezeBots();
  const ally = g.bots.find((b) => b.team === p.team);
  const [enemy, other] = g.bots.filter((b) => b.team !== p.team);
  assert(mode.key === 'control' && mode.teams && ally && enemy && other && g.actors.length === 4, 'Expected 2v2 control');
  assert(zone && ring.visible && mode.scoreLimit === 45 && mode.timeLeft > 290, 'Missing objective or incorrect rules');
  const park = (bot) => bot.position.set(18, 0, 18);
  g.bots.forEach(park);
  simulate(0.5, 'open', 0, 0);
  enemy.position.copy(zone.center);
  simulate(1.5, 'enemy', 0, 1);
  ally.position.copy(zone.center);
  simulate(1, 'contested', 0, 1);
  eliminate(enemy);
  score(0, 1); // Personal points must not increase held seconds.
  Q.place([0, 0.05, 0]);
  simulate(1.5, 'friendly', 1, 1); // Two occupants, one shared clock.
  other.position.copy(zone.center);
  simulate(1, 'contested', 1, 1);
  park(ally);
  Q.place([0, 0.05, -12]);
  simulate(0.5, 'enemy', 1, 2); // Resume the retained half second.
  park(other);
  Q.place([0, 0.05, 0]);
  simulate(0.5, 'friendly', 2, 2);
  const clock = mode.timeLeft;
  g.paused = true;
  g.update(0.05);
  assert(mode.timeLeft === clock && Math.abs(zone.time[0] - 2) < 1e-6, 'Pause advanced control time');
  g.paused = false;
  simulate(42.95, 'friendly', 44, 2);
  assert(enemy.alive && zone.contains(p.position), 'Respawn or local hold failed');
  hud.scoreboard(true);
  assert(hud.el.sb.querySelector('.ta h3 b').textContent === '44', 'Scoreboard lost held seconds');
  hud.scoreboard(false);

  // Q.sim restores the previous pause flag, so take the final tick directly.
  g.update(0.05);
  score(45, 2);
  assert(m.state === 'ended' && g.paused && !ring.visible && hud.el.objective.hidden, 'Control did not end at 45 seconds');
  await Q.waitFor(() => !g.started && menu.isOpen && menu.page === 'end', 15000);
  const result = menu.main.querySelector('.endscreen.win .result');
  assert(result?.querySelector('.rtxt').textContent === 'VICTORY', 'Missing victory screen');
  const summary = result.querySelector('.rsub').textContent;
  assert(summary === 'DEPOT CONTROL · 45 — 2', 'Wrong final score ' + summary);
  assert(menu.el.querySelector('[data-act="control"]').style.display !== 'none', 'Missing replay option');

  await restart('control');
  assert(mode.control !== zone && mode.control.time.every((n) => n === 0), 'Old zone time on rematch');
  assert(m.controlRing === ring && ring.visible && !hud.el.objective.hidden, 'Rematch ring or HUD missing');
  simulate(0.5, 'open', 0, 0);
  Q.place([0, 0.05, 0]);
  simulate(1, 'friendly', 1, 0);
  menu.action('leave');
  assert(m.state === 'idle' && !ring.visible && !g.started, 'Leaving kept a live objective');
  for (const key of ['tdm', 'ffa']) {
    await restart(key);
    assert(!mode.control && !ring.visible && hud.el.objective.hidden, 'Control leaked into ' + key);
    assert(hud.el.goal.textContent.startsWith(key.toUpperCase()), 'Wrong HUD after switching to ' + key);
    eliminate(g.bots.find((b) => b.team !== p.team));
    score(key === 'tdm' ? 1 : 0, 0);
    menu.action('leave');
  }
  Q.thawBots();
  assert(!Q.nanScan().length, 'Non-finite actor state');
  return { results, summary, rematch: true, switched: ['tdm', 'ffa'] };
})()
