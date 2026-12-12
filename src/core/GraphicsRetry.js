// History survives a reload of this tab even when web storage is blocked.
// Restore the old entry before starting WebGL, including on a failed retry.
const RETRY = 'ironline.lowGraphicsOnce';
const usual = new WeakMap();

export function reloadLow(settings) {
  const history = window.history, previous = history.state;
  history.replaceState({ [RETRY]: JSON.stringify(settingsToSave(settings)), previous }, '');
  try { window.location.reload(); }
  catch (error) {
    history.replaceState(previous, '');
    throw error;
  }
}

export function takeRetry() {
  try {
    const history = window.history, state = history?.state;
    if (typeof state?.[RETRY] === 'string') {
      history.replaceState(state.previous, '');
      return state[RETRY];
    }
  } catch { /* A restricted history must not block a normal boot. */ }
}

export function useLowOnce(s) {
  const { quality, qualityAuto, upscaling, upscalingAuto, adaptiveLevel } = s;
  usual.set(s, { quality, qualityAuto, upscaling, upscalingAuto, adaptiveLevel });
  return Object.assign(s, { quality: 0, qualityAuto: false, upscaling: 'performance', upscalingAuto: true, adaptiveLevel: 0 });
}

export function temporaryGraphics(s) { return usual.has(s); }

// Every save, including beforeunload, still records controls and progress.
export function settingsToSave(s) { return usual.has(s) ? { ...s, ...usual.get(s) } : s; }
