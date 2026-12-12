// node tools/perf/first_use.mjs <paced result.json> <GPU-timed result.json>
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';

const ms = value => Math.round(value * 100) / 100;
const valid = n => Number.isFinite(n) && n >= 0;

function checked(run, timed) {
  const data = run.data?.script;
  if (run.error || run.timedOut || !run.browser?.paced || !run.device?.visible ||
      data?.frames?.length !== 48 || data.moveAt !== 7 || data.launch?.hidden !== false ||
      !Array.isArray(data.launch.roster) || data.launch.roster.length !== data.bots || !Number.isInteger(data.seed) || !valid(data.launchMs) ||
      data.gpu?.windows?.length !== 2 || (timed && !data.gpu.available)) throw Error('Expected a visible, paced turn replay');
  for (const [index, start] of [0, 24].entries()) {
    const w = data.gpu.windows[index];
    if (w.first !== start || w.last !== start + 13 || w.status !== (timed ? 'ok' : 'disabled') ||
        (timed && (w.frames !== 14 || w.pending !== 0 || w.disjoint !== 0))) {
      throw Error('Invalid ' + (timed ? 'timer' : 'control') + ' window at ' + start + ' (' + w.status + ')');
    }
  }
  for (const [i, f] of data.frames.entries()) {
    if (f.i !== i || f.hidden !== false || ![f.gapMs, f.setupMs, f.updateMs].every(valid))
      throw Error('Hidden or incomplete callback ' + i);
    if (i % 24 >= 14) continue;
    if (!f.pose || !f.passCounts?.world ||
        Object.values(f.passCounts).reduce((n, pass) => n + pass.calls, 0) !== f.draws)
      throw Error('Incomplete draws at ' + i);
    if (timed && (!(f.gpuMs?.world > 0) || !(f.gpuMs.viewmodel > 0) ||
        !valid(f.gpuTotalMs) || !Object.values(f.gpuMs).every(valid) ||
        Math.abs(Object.values(f.gpuMs).reduce((a, b) => a + b, 0) - f.gpuTotalMs) > 0.001))
      throw Error('Incomplete GPU timing at ' + i);
  }
  const { quality, size, seed, bots, launch, slots, frames } = data;
  const route = frames.map(({ pose, slot, state, adsT, objects, particlePools, bufferSubData }) =>
    [pose, slot, state, adsT, !!objects, !!particlePools, !!bufferSubData]);
  return { browser: run.browser, device: run.device, quality, size, seed, bots, slots, route,
    roster: launch.roster, automatic: launch.qualityAuto, textureLimit: launch.botTextureLimit };
}

// Keep page timing on the query-free run. Each interval starts at a callback
// and ends at the next one, so the wait entering a turn belongs to the prior view.
export function compareFirstUse(control, timers) {
  const snapshot = control.build?.stamp && timers.build?.stamp ? control.build.stamp : null;
  if (snapshot && snapshot !== timers.build.stamp) throw Error('Different build snapshots');
  if (!isDeepStrictEqual(checked(control, false), checked(timers, true)))
    throw Error('Device, settings, roster, route or instrumentation mismatch');
  const a = control.data.script, b = timers.data.script;
  const windows = [0, 7, 24, 31].map(first => {
    const passes = {}, changedDraws = [], changedTrianglesOnly = [];
    let elapsed = 0, longestGap = 0, update = 0;
    for (let i = first; i < first + 7; i++) {
      const c = a.frames[i], next = a.frames[i + 1], t = b.frames[i];
      elapsed += c.setupMs + c.updateMs + next.gapMs;
      update += c.updateMs;
      longestGap = Math.max(longestGap, next.gapMs);
      if (!isDeepStrictEqual(c.passCounts, t.passCounts)) {
        const keys = new Set([...Object.keys(c.passCounts), ...Object.keys(t.passCounts)]);
        if ([...keys].some(k => c.passCounts[k]?.calls !== t.passCounts[k]?.calls)) changedDraws.push(i);
        else changedTrianglesOnly.push(i);
      }
      for (const [key, value] of Object.entries(t.gpuMs)) passes[key] = (passes[key] ?? 0) + value;
    }
    const gpuPassMs = Object.fromEntries(Object.entries(passes).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, ms(v)]));
    return { first, last: first + 6, callbackSpanMs: ms(elapsed), updateMs: ms(update),
      longestGapMs: ms(longestGap), gpuPassMs, changedDraws, changedTrianglesOnly };
  });
  // Count all 48 waits, including the first and those outside timer windows.
  const peak = a.frames.reduce((prev, f) => f.gapMs > prev.gapMs ? f : prev);
  return { snapshot: snapshot ?? 'unverified', control: control.id, timers: timers.id, launchMs: ms(a.launchMs),
    peakGapMs: ms(peak.gapMs), peakCallback: peak.i, windows };
}

if (import.meta.main) {
  const files = process.argv.slice(2);
  if (files.length !== 2) throw Error('Pass a control result.json and its GPU timer result.json');
  console.log(JSON.stringify(compareFirstUse(...files.map(f => JSON.parse(readFileSync(f, 'utf8')))), null, 2));
}
