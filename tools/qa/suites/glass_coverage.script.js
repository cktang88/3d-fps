// Fire real rounds at every registered pane of the loaded map (tools/qa/glass_coverage.mjs).
// Each pane must take a hit, shatter within a dozen rifle rounds, collapse in
// its batch, let the next round and sight through the opening (unless a wall
// stands right behind the glass: counted as backed), open its colliders, and
// come back on reset.
(async () => {
  const g = window.__game, gb = g.glass, ph = g.physics, V = g.player.position.constructor;
  const WORLD = 1;
  const rifle = { id: 'qa', velocity: 900, penetration: 1, damage: [30, 22], range: [20, 40], headMult: 1 };
  const out = { map: g.mapId, coverage: gb.coverage(), panes: 0, hit: 0, shattered: 0, collapsed: 0, opened: 0, withColliders: 0, restored: 0, through: 0, throughHosted: 0, drawnStop: 0, noBackstop: {}, sight: 0, backed: [], blocked: [], failed: [], ms: 0 };
  Object.assign(out, { climbable: 0, climbableByMat: {}, walkThrough: 0, vaulted: 0, lifted: 0, noApproach: [], closedWhy: {}, closedByMat: {}, climbList: [] });
  const STAND = (0xffff << 16) | WORLD; // groups(0xffff, G.WORLD)
  const pl = g.player, home = pl.position.clone(), homeYaw = pl.yaw;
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
    for (const [side, back] of [[1, 0.6], [-1, 0.6], [1, 0.2], [-1, 0.2], [1, 1.6], [-1, 1.6], [1, 3], [-1, 3]]) {
      for (const [a, b] of offsets) {
        const target = at.clone().addScaledVector(p.u, a * p.hu).addScaledVector(p.v, b * p.hv);
        const dir = p.n.clone().multiplyScalar(-side);
        const from = target.clone().addScaledVector(p.n, side * back);
        if (ph.raycast(from, dir, 1e-3, WORLD, undefined, true)) continue; // the muzzle would be inside a solid
        const hp = p.hp;
        fire(from, dir);
        if (p.hp < hp || p.broken) { got = { from, dir, back }; break; }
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
    // A round fired through the opening reaches beyond it: past the pane,
    // and past the solid box it sat in (a façade wall, a car door).
    {
      ph._dirty = true; ph.step(1 / 60);
      const dirN = got.dir.dot(p.n) > 0 ? 1 : -1;
      let far = 0;
      for (const o of p.openings ?? []) far = Math.max(far, dirN > 0 ? o.region.hi : -o.region.lo);
      const hit = g.ballistics._worldHit(got.from, got.dir, 40);
      const beyond = hit ? hit.point.clone().sub(at).dot(got.dir) : Infinity;
      const hitHost = hit && (gb._pieceHost?.get(hit.collider.handle) ?? hit.collider.handle);
      const host = hit && p.hosts?.has(hitHost);
      // Stopped inside the pane's own hole, or by the wall it is set in?
      const inHole = host && (p.openings ?? []).some(o => o.handle === hitHost && ph._inOpening([o.region], hit.point.x, hit.point.y, hit.point.z));
      const drawn = hit?.data?.backstop && beyond > 0.02; // the drawn room behind a coarse wall box
      if (drawn) out.drawnStop++;
      if (!hit || drawn || beyond > far + 0.45 || (host && beyond > 0.05 && !inHole)) {
        out.through++;
        if (p.hosts?.size) {
          out.throughHosted++;
          // Nothing solid within 12 m past a hole cut in a wall: the room
          // behind it has no collision of its own.
          if (beyond > 12) out.noBackstop[p.material.name] = (out.noBackstop[p.material.name] ?? 0) + 1;
        }
        const look = got.from.clone().addScaledVector(got.dir, got.back + Math.min(beyond - 0.05, far + 0.4));
        if (ph.lineOfSight(got.from, look)) out.sight++;
        else {
          const h = ph.raycast(got.from, got.dir, got.from.distanceTo(look), WORLD);
          out.failed.push({ ...desc(p), why: `sight blocked by ${h?.data?.surface}${h?.data?.clip ? ' clip' : ''}${h?.data?.glass ? ' glass' : ''} at ${h?.distance.toFixed(2)}`, beyond });
        }
      } else if (host) out.failed.push({ ...desc(p), why: 'round stopped in its host', beyond: +beyond.toFixed(3), far: +far.toFixed(3) });
      else out.backed.push({ ...desc(p), beyond: +beyond.toFixed(3), surface: hit.data?.surface });
    }
    if (p.colliders.length) {
      out.withColliders++;
      ph._dirty = true; ph.step(1 / 60);
      const from = got.from, to = got.from.clone().addScaledVector(got.dir, 1.2);
      const hit = ph.raycast(from, got.dir, 1.2, WORLD);
      const ours = hit && p.colliders.some(c => c.handle === hit.collider.handle);
      if (!ours) out.opened++;
      else out.failed.push({ ...desc(p), why: 'collider still blocks', to: [to.x, to.y, to.z] });
    }
    // A window a body fits through: its boxes are cut, and the player vaults
    // through from each side it is reached from.
    const climb = p.climb;
    if (climb?.sides) {
      out.climbable++;
      out.climbableByMat[p.material.name] = (out.climbableByMat[p.material.name] ?? 0) + 1;
      ph._dirty = true; ph.step(1 / 60);
      const entries = gb.climbs.filter(e => e.pane === p);
      if (!entries.length) out.walkThrough++;
      for (const e of entries) {
        for (const side of e.only ? [e.only] : [1, -1]) {
          const dir = new V(e.nx * side, 0, e.nz * side), across = new V(e.nz, 0, -e.nx);
          // A clear spot to stand on in front of the opening, then a jump.
          let spots = 0, ok = false, crossed = 0, lift = false;
          for (const d of [0.75, 1.05]) {
            for (const a of [0, 0.3, -0.3, 0.55, -0.55]) {
              if (ok || Math.abs(a) > e.w / 2 - 0.12) continue;
              const start = new V(e.x, e.y0 + 0.02, e.z).addScaledVector(dir, -(e.thick / 2 + d)).addScaledVector(across, a);
              const floor = ph.raycast(new V(start.x, e.y0 + 0.3, start.z), new V(0, -1, 0), 0.5, WORLD);
              if (!floor || Math.abs(floor.point.y - e.y0) > 0.12) continue;
              if (ph.world.intersectionWithShape({ x: start.x, y: start.y + 0.95, z: start.z }, { x: 0, y: 0, z: 0, w: 1 }, pl.standShape, undefined, STAND, pl.collider)) continue;
              spots++;
              pl.spawn(start, Math.atan2(-dir.x, -dir.z));
              ok = !!(pl.tryMantle(true) && pl.mantle?.window);
              lift = !!pl.mantle?.lift;
              for (let i = 0; i < 90 && pl.mantle; i++) { pl._updateMantle(1 / 60); ph.step(1 / 60); }
              crossed = new V().subVectors(pl.position, new V(e.x, 0, e.z)).setY(0).dot(dir);
              ok = ok && crossed > e.thick / 2 + 0.2;
            }
          }
          if (ok) { out.vaulted++; if (lift) out.lifted++; }
          else if (!spots) out.noApproach.push({ ...desc(p), side, sill: +e.sill.toFixed(2) });
          else out.failed.push({ ...desc(p), why: `no vault from ${spots} spots (${crossed.toFixed(2)})`, side, sill: +e.sill.toFixed(2) });
        }
      }
      if (out.climbList.length < 400) out.climbList.push({ ...desc(p), sill: climb.sides.map(x => +x.sill.toFixed(2)), w: +climb.w.toFixed(2), h: +(climb.top - climb.bottom).toFixed(2), cut: climb.hosts.length });
    } else if (climb) {
      out.closedWhy[climb.why] = (out.closedWhy[climb.why] ?? 0) + 1;
      if (climb.why === 'blocked' || climb.why === 'room' || climb.why === 'high') {
        const k = climb.why + ' ' + p.material.name;
        out.closedByMat[k] = (out.closedByMat[k] ?? 0) + 1;
      }
    }
    // Each pane on its own: nothing broken earlier opens the way for it.
    gb.reset(); ph._dirty = true; ph.step(1 / 60);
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
  out.openingsAfterReset = ph.openings?.size ?? 0;
  out.cutsAfterReset = (gb._cuts?.size ?? 0) + (gb.climbs?.length ?? 0) + (gb._pieceHost?.size ?? 0);
  out.hostsDisabled = [...new Set(gb.panes.flatMap(p => [...(p.hosts ?? [])]))].filter(h => !ph.world.getCollider(h)?.isEnabled()).length;
  pl.spawn(home, homeYaw);
  out.ms = Math.round(performance.now() - t0);
  out.blockedByMat = {};
  for (const b of out.blocked) out.blockedByMat[b.mat] = (out.blockedByMat[b.mat] ?? 0) + 1;
  out.embedded = gb.panes.filter(p => p.hosts?.size).length;
  out.twins = gb.panes.filter(p => p.twins?.length).length;
  out.backedCount = out.backed.length;
  out.backedByMat = {};
  for (const b of out.backed) out.backedByMat[b.mat] = (out.backedByMat[b.mat] ?? 0) + 1;
  out.backed = out.backed.slice(0, 40);
  out.blocked = out.blocked.slice(0, 40);
  out.failed = out.failed.slice(0, 40);
  out.blockedCount = out.panes - out.hit;
  return out;
})()
