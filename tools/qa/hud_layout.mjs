// Optional standalone HUD layout check. Run node tools/qa/hud_layout.mjs with QA_CHROMIUM set if needed.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';

// Bundle only the live HUD, styles and fonts in memory. No game startup, server or screenshots.
const root = fileURLToPath(new URL('../../', import.meta.url));
const entry = 'src/ui/HUD.js';
const bundle = await build({
  root, configFile: false, publicDir: false, logLevel: 'error',
  plugins: [{
    name: 'hud-layout',
    transform(code, id) {
      if (!id.endsWith('/' + entry)) return;
      return `
        import '@fontsource/rajdhani/500.css';
        import '@fontsource/rajdhani/600.css';
        import '@fontsource/rajdhani/700.css';
        import '@fontsource/barlow-condensed/600.css';
        import '/src/ui/hud.css';
        ${code}
      `;
    }
  }],
  build: { write: false, minify: false, lib: { entry, formats: ['es'] } },
});
const files = (Array.isArray(bundle) ? bundle[0] : bundle).output;

const executablePath = process.env.QA_CHROMIUM ||
  ['/opt/pw-browsers/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(file => existsSync(file));
const browser = await chromium.launch({ executablePath, args: ['--disable-gpu', '--disable-webgl', '--disable-accelerated-2d-canvas'] });
try {
  const page = await browser.newPage();
  await page.setContent('<!doctype html><body></body>');
  await page.addStyleTag({ content: files.find(f => f.fileName.endsWith('.css')).source });
  await page.addStyleTag({ content: '#hud * { animation: none!important; transition: none!important; }' });
  await page.evaluate(async code => {
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const { HUD } = await import(url);
    URL.revokeObjectURL(url);
    const players = 'You Ghost Reaper Havoc Nomad Raven Saber Hunter Bishop Spectre Dagger Viper Mako Gunner Phantom Jester'
      .split(' ').map((name, i) => ({ name, team: i % 2, alive: i % 3 === 0, isPlayer: !i, ping: 42,
        stats: { kills: Math.max(0, 22 - i * 6), deaths: i % 2 ? 1 : 12, assists: 13, score: 9900 - i * 5 } }));
    const game = { mode: { score: [38, 33] }, player: players[0], level: { bounds: 58, name: 'Ironline Depot', minimapShapes: [] },
      matchStats: { shots: 78, hits: 30, damage: 1345, bestStreak: 14, headshots: 34 },
      settings: { fpsCounter: true }, renderer: { lastFrameCalls: 1067 } };
    const hud = new HUD(game);
    hud.el.timer.textContent = '10:00';
    hud.el.scopeZoom.textContent = '12×';
    hud.fpsFrames = 119; hud.fpsT0 = 1000; hud._updateFps(2000);
    window.check = () => {
      const rect = q => document.querySelector(q).getBoundingClientRect();
      const clash = q => {
        const f = rect('#fps'), b = rect(q);
        return f.width && f.right > b.left && f.left < b.right && f.bottom > b.top && f.top < b.bottom;
      };
      const errors = [];
      hud.scoreboard(false);
      const fps = rect('#fps');
      if (!fps.width || fps.left < 0 || fps.right > innerWidth || fps.bottom > innerHeight || clash('#ammo .equip')) errors.push('FPS and inventory');
      hud.el.scope.classList.add('on');
      hud.el.scope.style.opacity = 1;
      if (rect('#fps').width < 56 || !rect('#scope .readout').width || clash('#scope .readout')) errors.push('FPS and zoom label');
      hud.el.scope.classList.remove('on');
      for (const [teams, count] of [[true, 12], [true, 16], [false, 10]]) {
        game.mode.teams = teams; game.mode.name = teams ? 'TEAM DEATHMATCH' : 'FREE FOR ALL';
        game.actors = players.slice(0, count);
        hud.scoreboard(true);
        const board = rect('#scoreboard');
        const cells = [...hud.el.sb.querySelectorAll('td')].map(e => e.getBoundingClientRect()).filter(b => b.width);
        // The smallest team panel may omit assists, K/D and ping.
        const columns = teams && innerWidth <= 420 && innerHeight < 500 ? 5 : 8;
        const clipped = cells.some(b => b.left < board.left || b.right > board.right || b.top < board.top || b.bottom > board.bottom);
        if (cells.length < columns * count || clipped || board.left < 0 || board.right > innerWidth ||
          board.top < 0 || board.bottom > innerHeight || clash('#scoreboard .sbfoot')) errors.push(count + ' players clipped');
      }
      return errors;
    };
    window.check(); // Mount full tables before waiting for the display fonts.
    await document.fonts.ready;
    if (!document.fonts.check('600 16px Rajdhani') || !document.fonts.check('600 28px "Barlow Condensed"')) throw new Error('HUD fonts did not load');
  }, files.find(f => f.type === 'chunk').code);
  const sizes = [[1088, 612], [854, 480], [720, 405], [640, 360], [568, 320], [480, 320], [390, 844], [320, 568], [320, 180]];
  const failures = {};
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const errors = await page.evaluate(() => window.check());
    if (errors.length) failures[width + 'x' + height] = errors;
  }
  assert.deepEqual(failures, {});
  console.log('HUD and scoreboards fit all ' + sizes.length + ' viewports.');
} finally {
  await browser.close();
}
