// Optional standalone HUD layout check. Run node tools/qa/hud_layout.mjs with QA_CHROMIUM set if needed.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { Bot } from '../../src/game/bots/Bot.js';

// Bot names rotate from a random starting index. Keep the game's ordering, including wraparound.
const names = Array.from({ length: 24 }, () => new Bot({}, 0).name);
assert.equal(new Set(names).size, names.length);
assert.equal(new Bot({}, 0).name, names[0], 'Include the full bot name cycle');
// Use a stable first team at the sizes that sample only one rotation.
const first = names.indexOf(names.toSorted()[0]);
names.push(...names.splice(0, first));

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
  await page.evaluate(async ({ code, names }) => {
    // FontFaceSet.check can succeed on fallback text. Require the requested weight to load.
    const fonts = [['Rajdhani', '500'], ['Rajdhani', '600'], ['Rajdhani', '700'], ['Barlow Condensed', '600']];
    await Promise.all(fonts.map(async ([family, weight]) => {
      const font = `${weight} 16px "${family}"`;
      const faces = await document.fonts.load(font, 'Phantom Spectre 10:00 K/D');
      if (!faces.some(f => f.status === 'loaded' && f.weight === weight)) throw new Error('Missing HUD font ' + font);
    }));
    await document.fonts.ready;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const { HUD } = await import(url);
    URL.revokeObjectURL(url);
    // Include the extra status icon beside every bot name and two-digit K/D on both teams.
    const players = Array.from({ length: 16 }, (_, i) => ({ alive: !i, isPlayer: !i, ping: 42,
      stats: { kills: i % 4 ? 4 : 14, deaths: i % 4 ? 12 : 1, assists: 13, score: 9900 - i * 5 } }));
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
      const checkBoard = (teams, count, start = 0) => {
        game.mode.teams = teams; game.mode.name = teams ? 'TEAM DEATHMATCH' : 'FREE FOR ALL';
        game.actors = players.slice(0, count);
        game.actors.forEach((player, i) => {
          player.name = i ? names[(start + i - 1) % names.length] : 'You';
          player.team = teams ? Number(i >= count / 2) : i;
        });
        hud.scoreboard(true);
        const board = rect('#scoreboard');
        const cells = [...hud.el.sb.querySelectorAll('td, th, h3 b')].filter(e => e.offsetWidth);
        // The smallest team panel may omit assists, K/D and ping.
        const columns = teams && innerWidth <= 420 && innerHeight < 500 ? 5 : 8;
        const clipped = cells.some(cell => {
          const b = cell.getBoundingClientRect();
          return b.left < board.left || b.right > board.right || b.top < board.top || b.bottom > board.bottom ||
            cell.scrollWidth > cell.clientWidth + 1;
        });
        if (cells.filter(e => e.tagName === 'TD').length < columns * count || clipped || board.left < 0 || board.right > innerWidth ||
          board.top < 0 || board.bottom > innerHeight || clash('#scoreboard .sbfoot')) errors.push(count + ' players clipped starting with ' + names[start]);
      };
      checkBoard(true, 12);
      checkBoard(false, 10);
      const rotations = innerHeight <= 320 && innerWidth <= 568 ? names.length : 1;
      for (let start = 0; start < rotations; start++) {
        checkBoard(true, 16, start);
      }
      hud.scoreboard(false);
      hud.root.classList.add('range');
      hud.el.lblA.textContent = 'HITS';
      hud.el.lblB.textContent = 'PTS';
      hud.el.scoreA.textContent = '88888';
      hud.el.scoreB.textContent = '88888';
      hud.el.timer.textContent = '100%';
      hud.banner('SHOOTING RANGE', 'MOVING TARGETS 2×  ·  TAB STATS  ·  F RESET', 3.5);
      const map = rect('#minimap');
      if (rect('#banner').bottom > innerHeight * .14 || rect('#banner').left < map.right)
        errors.push('range title obscures map or plate');
      hud.banner('');
      const score = rect('#score');
      if (!score.width || score.left < map.right || score.bottom > innerHeight * .14)
        errors.push('range stats over map or moving plate');
      for (const box of document.querySelectorAll('#score .side,#score .lbl,#score .mid')) {
        if (box.scrollWidth > box.clientWidth+1) errors.push('range clips '+box.className);
      }
      hud.root.classList.remove('range');
      hud.el.timer.textContent = '10:00';
      return errors;
    };
  }, { code: files.find(f => f.type === 'chunk').code, names });
  const sizes = [[1088, 612], [960, 320], [832, 780], [854, 480], [720, 405], [640, 360], [568, 320], [480, 320], [421, 320], [390, 844], [320, 568], [320, 180]];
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
