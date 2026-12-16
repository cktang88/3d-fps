// The runner's page.evaluate gives the start button a user gesture for mouse capture.
(async () => {
  const g = __game;
  if (!g.menu.isOpen || g.started || document.querySelector('.map-picker[open]')) {
    throw Error('Back failed to cancel selection');
  }
  document.querySelector('[data-act=rotation]').click();
  const picker = document.querySelector('.map-picker[open]');
  if (picker?.dataset.mode !== 'rotation' || picker.querySelector(':checked').value !== g.mapId) {
    throw Error('Reopening the picker failed to restore the current location');
  }
  picker.querySelector('[data-act=start-round]').click();
  const until = performance.now() + 45000;
  while (g.menu.el.inert && performance.now() < until) await new Promise(requestAnimationFrame);
  if (!g.started || g.paused || g.mode.key !== 'rotation' || g.menu.isOpen || document.pointerLockElement !== g.canvas) {
    throw Error('Round did not start: ' + document.querySelector('#menuSub').textContent);
  }
  return [g.mapId, g.mode.key, g.mode.control.site];
})()
