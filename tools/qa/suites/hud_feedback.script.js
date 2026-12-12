// Replay just HUD updates synchronously. This measures DOM churn, not frame time.
(() => {
  const g = window.__game, h = g.hud, w = g.currentWeapon;
  const { bullets, mag, mode, reserve, grenades, wname, hit, tallyTotal } = h.el;
  const assert = (ok, why) => { if (!ok) throw Error(why); };
  const cap = w.stats.mag;
  assert(cap === 30, 'Expected the default 30-pip display');
  h.show(true);
  h.update(1 / 60);
  const watch = new MutationObserver(() => {});
  for (const el of [bullets, mag, mode, reserve, grenades, wname]) {
    watch.observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
  }
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
  let reads = 0, ticks = 0;
  const pip = bullets.firstElementChild;
  function tick() {
    h.update(1 / 15);
    ticks++;
    assert(mag.textContent === String(w.ammo) && reserve.textContent === String(w.reserve), 'Stale counter');
    assert(bullets.firstElementChild === pip, 'Rebuilt strip');
    assert(bullets.querySelectorAll('b:not(.spent)').length === w.ammo, 'Stale pips');
    assert(mag.classList.contains('empty') === !w.ammo, 'Stale empty state');
    assert(mag.classList.contains('low') === (w.ammo > 0 && w.ammo / cap <= 0.25), 'Stale low state');
  }
  let records;
  try {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', { ...width, get() { reads++; return width.get.call(this); } });
    for (let j = 0; j < 4; j++) {
      for (let i = cap - 1; i >= 0; i--) {
        w.ammo = i;
        h.hitmarker(i % 5 === 0 ? 'head' : 'hit');
        if (i % 4 === 0) h.score('TARGET', 10);
        tick();
      }
      w.ammo = cap;
      tick();
    }
  } finally {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', width);
    records = watch.takeRecords();
    watch.disconnect();
  }
  const added = records.reduce((sum, r) => sum + r.addedNodes.length, 0);
  assert(!reads && !added, 'Layout reads or unnecessary DOM inserts');
  assert(tallyTotal.textContent === '+320' && hit.className === 'on head', 'Feedback missing');
  for (const el of [hit, tallyTotal, mag]) {
    assert(el.getAnimations().filter(a => !(a instanceof CSSTransition)).length === 1, 'Missing or stacked pulses');
  }
  const demo = { id: 'sample', mode: 'burst', ammo: 17, stats: { name: 'Sample', mag: 45 } };
  h._updateAmmo(demo, 1, true);
  assert(mode.querySelectorAll('b').length === 2 && reserve.textContent === '∞', 'Range or mode stale');
  assert(grenades.querySelectorAll('.spent').length === 1 && wname.textContent === 'Sample', 'Swap stale');
  assert(bullets.children.length === 45 && bullets.querySelectorAll('.spent').length === 28, 'New capacity stale');
  demo.stats.mag = 75;
  h._updateAmmo(demo, 1, true);
  assert(!bullets.childElementCount, 'Large count still has pips');
  h.update(0.25);
  assert(bullets.children.length === cap && !bullets.querySelector('.spent'), 'Original strip stale');
  assert(!hit.classList.contains('on') && !hit.getAnimations().length, 'Pulse survived expiry');
  w.ammo = cap - 2;
  h.hitmarker('kill');
  h.update(0);
  assert(hit.getAnimations().length === 1 && hit.classList.contains('kill'), 'Missing kill pulse');
  h.reset();
  w.ammo = cap;
  h.update(0);
  for (const el of [hit, tallyTotal, mag]) {
    assert(!el.getAnimations().some(a => !(a instanceof CSSTransition)), 'Feedback survived reset');
  }
  return { ticks, reads, added, mutations: records.length };
})()
