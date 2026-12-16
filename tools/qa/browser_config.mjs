// Keep the software runners available even on a desktop. Native comparisons
// need the existing display and normal compositor pacing, with no forced ANGLE backend.
export function browserConfig(env, hasXvfb) {
  const native = env.QA_BACKEND === 'native';
  const backend = native ? 'native' : hasXvfb && env.QA_BACKEND !== 'swiftshader' ? 'llvmpipe' : 'swiftshader';
  const paced = native || env.QA_PACED === '1';
  const args = ['--autoplay-policy=no-user-gesture-required'];
  if (!native) {
    args.push('--use-gl=angle', '--ignore-gpu-blocklist', '--disable-domain-blocking-for-3d-apis');
    if (backend === 'swiftshader') args.push('--use-angle=swiftshader', '--enable-unsafe-swiftshader');
    else args.push('--use-angle=gl');
    if (!paced) args.push('--disable-gpu-vsync', '--disable-frame-rate-limit');
  }
  // Playwright also enables SwiftShader through its own Chromium defaults.
  const ignoreDefaultArgs = native ? ['--enable-unsafe-swiftshader'] : undefined;
  return { backend, paced, headless: backend === 'swiftshader', args, ignoreDefaultArgs };
}

// A profile owns a fresh context from preboot through teardown. A normal job
// must never inherit its cached assets, renderer resources or persisted settings.
export const needsFreshPage = job => !!(job.map || job.fresh || job.lofi || job.bootSettings);

export async function seedPage(page, job) {
  if (!job.lofi && !job.bootSettings) return;
  const settings = job.bootSettings || {
    quality: 0, qualityAuto: false, adaptiveQuality: false, adaptiveLevel: 0,
    renderScale: 0.5, dynamicRes: false, upscaling: 'off', upscalingAuto: false,
  };
  await page.addInitScript(({ settings, skip }) => {
    localStorage.setItem('ironline.settings', JSON.stringify(settings));
    if (skip) window.__qaSkipRender = true;
  }, { settings, skip: !!job.bootSettings });
}
