// Fire real rounds at every registered pane of the loaded map (tools/qa/glass_coverage.mjs).
// Each pane must take a hit, shatter within a dozen rifle rounds, collapse in
// its batch, open its colliders to sight and shots, and come back on reset.
(async () => {
  const g = window.__game, gb = g.glass, ph = g.physics, V = g.player.position.constructor;
  const WORLD = 1;
  const rifle = { id: 'qa', velocity: 900, penetration: 1, damage: [30, 22], range: [20, 40], headMult: 1 };
  const out = { map: g.mapId, coverage: gb.coverage(), panes: 0, hit: 0, shattered: 0, collapsed: 0, opened: 0, withColliders: 0, restored: 0, blocked: [], failed: [], ms: 0 };
  const t0 = performance.now();
  const fire = (from, dir) => {
    const b = g.ballistics.fire(null, from, dir, rifle);
    for (let i = 0; i < 20 && g.ballistics.bullets.includes(b); i++) g.ballistics.update(1 / 60);
  };
  const desc = p => ({ id: p.id, mat: p.material.name, type: p.type, c: [p.c.x, p.c.y, p.c.z].map(x => +x.toFixed(2)), size: [p.hu * 2, p.hv * 2].map(x => +x.toFixed(2)) });
  const centre = p => {
    // A point on the pane itself (curved glass bows away from its box centre).
    const t = p.tris;
    return new V((t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3);
  };
  for (const p of gb.panes) {
    out.panes++;
    const at = centre(p);
    let got = false;
    // Approach from either face, then a few points across it.
    const offsets = [[0, 0], [0.3, 0.2], [-0.3, -0.2], [0.25, -0.3], [-0.25, 0.3]];
    for (const side of [1, -1]) {
      for (const [a, b] of offsets) {
        const target = at.clone().addScaledVector(p.u, a * p.hu).addScaledVector(p.v, b * p.hv);
        const dir = p.n.clone().multiplyScalar(-side);
        const from = target.clone().addScaledVector(p.n, side * 0.6);
        const hp = p.hp;
        fire(from, dir);
        if (p.hp < hp || p.broken) { got = { from, dir }; break; }
      }
      if (got) break;
    }
    if (!got) {
      // Say what was in the way: the first solid either side of the pane.
      const why = [1, -1].map(side => {
        const from = at.clone().addScaledVector(p.n, side * 0.6), h = ph.raycast(from, p.n.clone().multiplyScalar(-side), 0.6, WORLD, undefined, true);
        return h ? `${h.data?.surface}@${h.distance.toFixed(2)}` : 'clear';
      });
      out.blocked.push({ ...desc(p), why });
      continue;
    }
    out.hit++;
    for (let i = 0; i < 12 && !p.broken; i++) fire(got.from, got.dir);
    if (!p.broken) { out.failed.push({ ...desc(p), why: 'did not shatter', hp: p.hp }); continue; }
    out.shattered++;
    const r = p.refs[0], a = r.attr.array, i0 = r.verts[0], i1 = r.verts[r.verts.length - 1];
    if (a[i0 * 3] === a[i1 * 3] && a[i0 * 3 + 1] === a[i1 * 3 + 1] && a[i0 * 3 + 2] === a[i1 * 3 + 2]) out.collapsed++;
    else out.failed.push({ ...desc(p), why: 'not collapsed' });
    if (p.colliders.length) {
      out.withColliders++;
      ph._dirty = true; ph.step(1 / 60);
      const from = got.from, to = got.from.clone().addScaledVector(got.dir, 1.2);
      const hit = ph.raycast(from, got.dir, 1.2, WORLD);
      const ours = hit && p.colliders.some(c => c.handle === hit.collider.handle);
      if (!ours) out.opened++;
      else out.failed.push({ ...desc(p), why: 'collider still blocks', to: [to.x, to.y, to.z] });
    }
  }
  // Panes left whole by a sibling's collider cut are counted in blocked.
  const broken = gb.broken;
  gb.reset();
  ph._dirty = true; ph.step(1 / 60);
  for (const p of gb.panes) {
    const r = p.refs[0], a = r.attr.array;
    const live = p.sheet ? !p.sheet.split : true;
    if (!p.broken && live) out.restored++;
  }
  out.brokenBeforeReset = broken;
  out.ms = Math.round(performance.now() - t0);
  out.blockedByMat = {};
  for (const b of out.blocked) out.blockedByMat[b.mat] = (out.blockedByMat[b.mat] ?? 0) + 1;
  out.embedded = gb.panes.filter(p => p.hosts?.size).length;
  out.twins = gb.panes.filter(p => p.twins?.length).length;
  out.blocked = out.blocked.slice(0, 40);
  out.failed = out.failed.slice(0, 40);
  out.blockedCount = out.panes - out.hit;
  return out;
})()
