import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/barlow-condensed/600.css';
import './ui/hud.css';
import { Game } from './game/Game.js';
import { FrameRecovery } from './render/FrameRecovery.js';
import { Menu, loadSettings, saveSettings } from './ui/Menu.js';

const settings = loadSettings();
const canvas = document.getElementById('game');
const loading = document.getElementById('loading');
const bar = loading.querySelector('.bar i');
const msg = loading.querySelector('.msg');
const TIPS = [
  'Hold M to check the three lanes and upper floors on the depot map.',
  'In Depot Control, the clock stops while both teams are in the courtyard ring.',
  'Take the east yard ramps to cross above the containers, or slip underneath.',
  'Press Z to go prone. Press C to rise to a crouch.',
  'Move toward an open window and press Space to vault the sill.',
  'Double-tap Shift to tactical sprint, then press C to slide.',
  'Press Space at a waist-high wall to vault without losing speed.',
  'Wood, plaster and thin metal can be shot through. Concrete cannot.',
  'Four kills without dying calls in a UAV.',
  'Tactical reloads keep a round chambered and are faster.',
  'Bots hear footsteps and gunfire. Walk with Alt or crouch to move quietly.',
];
loading.querySelector('.tip').textContent = 'TIP · ' + TIPS[(Math.random() * TIPS.length) | 0];

const game = new Game(canvas, settings);
window.__game = game; // debugging / automated playtests

async function boot() {
  let last;
  // Suspension and recovery both start a fresh interval, including FPS and
  // dynamic-resolution samples. Context loss can happen partway through init.
  const resetClock = () => {
    last = null;
    game.perf?.interrupt?.();
    game.perf?.timing?.reset();
    game.renderer?.resetFrameTiming();
    game.hud?.resetFrameTiming();
    if (game.adaptive) game.adaptive.last = 0;
  };
  const recovery = game.recovery = new FrameRecovery(game, resetClock);
  try {
    await game.init((p, label) => {
      bar.style.width = `${Math.round(p * 100)}%`;
      if (label) msg.textContent = String(label).split('/').pop().replace(/\.(glb|gltf|jpg|hdr|ogg)$/, '');
    });
  } catch (e) {
    console.error(e);
    msg.textContent = 'Failed to load: ' + e.message;
    return;
  }
  if (recovery.blocked) return;
  loading.remove();
  const menu = new Menu(game);
  game.menu = menu;
  menu.open(false);

  game.onMatchEnd = (result) => {
    game.paused = true;
    game.input.unlock();
    game.hud.banner(result, game.mode.teams ? `${game.mode.score[game.player.team]} — ${game.mode.score[1 - game.player.team]}` : '', 4, result === 'VICTORY' ? 'ally' : result === 'DEFEAT' ? 'enemy' : '');
    game.audio.ui(result === 'VICTORY' ? 'streak' : 'medal');
    setTimeout(() => { game.started = false; game.hud.show(false); menu.showEnd(result); }, 2500);
  };

  // Pointer lock handling: losing lock pauses (Esc).
  game.input.onLockChange = (locked) => {
    if (recovery.blocked) {
      if (locked) game.input.unlock();
      return;
    }
    if (!locked && game.started && game.match.state === 'live' && !menu.isOpen) {
      game.paused = true;
      game.audio?.pausePendingActions?.();
      timing?.reset();
      menu.open(true);
    }
  };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyT' && game.started && !game.paused && !game.player.alive) {
      game.paused = true;
      timing?.reset();
      game.input.unlock();
      menu.open(true, 'gunsmith');
    }
  });
  addEventListener('beforeunload', () => saveSettings(settings));

  last = performance.now();
  const timing = game.perf?.timing;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.audio?.pausePendingActions?.();
    resetClock();
  });
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (recovery.blocked || recovery.retrying || document.hidden) return;
    // QA harness hook: fixed simulation step so headless tests are deterministic and fast.
    const raw = Math.max(0, (now - (last ?? now)) / 1000);
    // Real-time down to 10 fps (below that the game slows rather than tunnelling); no slow-mo at 20–60 fps.
    const dt = window.__qaFixedDt ?? Math.min(0.1, raw);
    last = now;
    try {
      timing?.begin();
      game.update(dt);
      timing?.finish();
      recovery.succeeded();
    } catch (e) {
      // A recoverable frame can still contain an incomplete CPU sample.
      game.perf?.interrupt?.();
      recovery.failed(e);
    }
  };
  requestAnimationFrame(frame);
}
boot();
