import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The street behind the tram stop: a kerbed footway and a row of four- and
// five-storey buildings with shops on the ground floor. The east car stands
// beside the palisade fence of a small traction substation yard. Nothing
// touches either car: the west car is 0.2 m from the boarding kerb and the
// east car stands 0.6 m from the fence, too narrow to squeeze through.
export const STREET = { kerb: 22.95, face: 25.64, foot: 0.12, x0: -33.25, x1: 33.25, fence: 23.35 };
const { kerb: KERB, face: FACE, foot: FOOT } = STREET;
const sides = [-1, 1];
const north = Math.PI;
const ground = 4.1;

// x0, x1, roof height, wall finish, wall tint for trims, ground floor use.
const BUILDINGS = [
  { x0: -33.25, x1: -24.6, top: 13.4, wall: 'plasterWhite', trim: 0xd9d3c4, shop: 'wash' },
  { x0: -24.6, x1: -14.2, top: 16.6, wall: 'brick', trim: 0xbdb3a4, shop: 'mart' },
  { x0: -14.2, x1: -5.4, top: 13.6, wall: 'plaster', trim: 0xd8ccb4, shop: 'noodle' },
  { x0: -5.4, x1: 3.6, top: 16.2, wall: 'wornPlaster', trim: 0xc9c2b4, shop: 'pharmacy' },
  { x0: 3.6, x1: 21.6, top: 10.4, wall: 'brick', trim: 0xa99f92, shop: 'substation' },
  { x0: 21.6, x1: 33.25, top: 14.2, wall: 'plasterGreen', trim: 0xcfd2c6, shop: 'grill' },
];

// Fascia, shutter and window cards share one canvas. Lit cards go in an
// emissive draw, printed matter in a plain one.
function streetAtlas() {
  const W = 2048, H = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const cells = {};
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rect = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
  const text = (s, x, y, size, c, align = 'center', weight = 'bold', font = 'sans-serif') => {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillStyle = c; ctx.fillText(s, x, y);
  };
  const grad = (x0, y0, x1, y1, stops) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    for (const [t, c] of stops) g.addColorStop(t, c);
    return g;
  };
  const glow = (x, y, r, c) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const cell = (id, x, y, w, h, paint) => {
    cells[id] = [x, y, w, h];
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    paint(w, h);
    ctx.restore();
  };
  // Grime: soft streaks and specks so no card is flat colour.
  const age = (w, h, amount = 0.12) => {
    for (let i = 0; i < 60; i++) {
      ctx.globalAlpha = amount * rnd();
      rect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1 + rnd() * 3, rnd() < 0.5 ? '#000' : '#fff');
    }
    for (let i = 0; i < 6; i++) {
      ctx.globalAlpha = amount * 0.5 * rnd();
      rect(rnd() * w, 0, 2 + rnd() * 6, h * (0.3 + rnd() * 0.7), '#1a1410');
    }
    ctx.globalAlpha = 1;
  };

  // ---- Fascias, 1024 x 96 ----
  cell('mart', 0, 0, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#13744a'], [1, '#0b4d31']]));
    rect(0, 6, w, 4, '#f6d34a'); rect(0, h - 10, w, 4, '#f6d34a');
    text('HARBOUR MART', 420, 50, 58, '#ffffff');
    rect(760, 22, 200, 54, '#f6d34a');
    text('OPEN 24H', 860, 50, 34, '#0b4d31');
    text('FOOD · DRINK · TOP-UP', 140, 50, 22, '#cfeedd', 'center', 'normal');
  });
  cell('noodle', 0, 96, 1024, 96, (w, h) => {
    rect(0, 0, w, h, '#1b110d');
    for (const x of [90, 934]) { glow(x, 48, 46, 'rgba(255,90,40,0.9)'); ctx.beginPath(); ctx.fillStyle = '#d8331f'; ctx.arc(x, 48, 26, 0, 7); ctx.fill(); }
    text('NAMI NOODLE BAR', 512, 46, 56, '#ffb15a');
    text('RAMEN · UDON · GYOZA', 512, 82, 18, '#e7c9a0', 'center', 'normal');
  });
  cell('wash', 0, 192, 1024, 96, (w, h) => {
    rect(0, 0, w, h, '#e8eef0');
    rect(0, 0, 180, h, '#1f5f9e');
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(90, 48, 30, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(90, 48, 16, 0, 7); ctx.stroke();
    text('WASHHOUSE', 520, 44, 58, '#1f4f86');
    text('COIN LAUNDRY · SERVICE WASH · OPEN 7–23', 520, 82, 18, '#46637e', 'center', 'normal');
    age(w, h, 0.18);
  });
  cell('pharmacy', 0, 288, 1024, 96, (w, h) => {
    rect(0, 0, w, h, '#f1f3ef');
    rect(0, h - 12, w, 12, '#138a4f');
    text('PHARMACY', 512, 44, 60, '#138a4f');
    age(w, h, 0.16);
  });
  cell('grill', 0, 384, 1024, 96, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#c0171f'], [1, '#86101a']]));
    text('PIER GRILL', 430, 46, 62, '#fff6e6');
    text('KEBAB · CHIPS · LATE', 840, 48, 24, '#ffd27a');
  });
  cell('substation', 0, 480, 512, 128, (w, h) => {
    rect(0, 0, w, h, '#f2f0ea'); rect(6, 6, w - 12, h - 12, '#f2f0ea');
    ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, w - 16, h - 16);
    text('TIDEWAY TRACTION', 256, 40, 34, '#151515');
    text('SUBSTATION No. 2', 256, 80, 34, '#151515');
    text('750 V DC — AUTHORISED PERSONS ONLY', 256, 112, 15, '#7b1a12', 'center', 'normal');
    age(w, h, 0.25);
  });
  cell('danger', 512, 480, 128, 160, (w, h) => {
    rect(0, 0, w, h, '#f4f2ec');
    ctx.fillStyle = '#f5c400'; ctx.strokeStyle = '#111'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(64, 10); ctx.lineTo(118, 102); ctx.lineTo(10, 102); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#111'; ctx.beginPath();
    ctx.moveTo(70, 34); ctx.lineTo(50, 70); ctx.lineTo(64, 70); ctx.lineTo(56, 96); ctx.lineTo(80, 60); ctx.lineTo(66, 60); ctx.lineTo(76, 34);
    ctx.closePath(); ctx.fill();
    text('DANGER', 64, 122, 20, '#111');
    text('HIGH VOLTAGE', 64, 144, 14, '#111');
    age(w, h, 0.3);
  });
  cell('cross', 640, 480, 128, 128, (w, h) => {
    rect(0, 0, w, h, '#06140c');
    glow(64, 64, 64, 'rgba(40,255,120,0.55)');
    rect(46, 14, 36, 100, '#5dff9a'); rect(14, 46, 100, 36, '#5dff9a');
  });
  cell('plate', 768, 480, 128, 64, (w, h) => {
    rect(0, 0, w, h, '#1b2a44'); ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 3; ctx.strokeRect(5, 5, w - 10, h - 10);
    text('41', 64, 34, 34, '#f0f0f0');
  });
  cell('atm', 896, 480, 128, 128, (w, h) => {
    rect(0, 0, w, h, '#2b3036'); rect(10, 8, 108, 22, '#cf2a2a'); text('CASH', 64, 20, 16, '#fff');
    rect(26, 40, 76, 46, '#59b7ff'); glow(64, 63, 50, 'rgba(120,200,255,0.35)');
    text('WELCOME', 64, 63, 13, '#08243d');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) rect(34 + j * 16, 94 + i * 10, 12, 7, '#8b939b');
  });

  cell('terminus', 1024, 168, 1024, 96, (w, h) => {
    rect(0, 0, w, h, '#1d2b3a');
    rect(0, h - 8, w, 8, '#ffb02e');
    text('TIDEWAY TERMINUS', 440, 46, 54, '#f4f1ea');
    text('TRAM INFO · TICKETS', 860, 46, 26, '#ffcf7a');
  });

  // ---- Streetcar destination display: amber LED dot matrix ----
  cell('dest', 1024, 0, 1024, 168, (w, h) => {
    rect(0, 0, w, h, '#050505');
    ctx.save();
    ctx.shadowColor = 'rgba(255,170,40,0.9)'; ctx.shadowBlur = 10;
    text('3', 92, 86, 128, '#ffb02e');
    text('HARBOUR JUNCTION', 590, 70, 74, '#ffb02e');
    text('via Old Port · East Bank', 590, 136, 34, '#e89a22', 'center', 'normal');
    ctx.restore();
    ctx.strokeStyle = '#ffb02e'; ctx.lineWidth = 6; ctx.strokeRect(30, 22, 124, 124);
    // A 7 px pitch grid of dark gaps turns the glyphs into separate LEDs.
    for (let x = 0; x < w; x += 7) rect(x, 0, 3, h, '#050505');
    for (let y = 0; y < h; y += 7) rect(0, y, w, 3, '#050505');
  });

  // ---- Shop interiors seen through the glass, 512 x 256 ----
  // Packaged goods: muted brand colours, shading across each pack, caps on
  // bottles, rims on cans, white price strips and the shadow under a shelf.
  const palette = ['#c8c3b8', '#b23a2e', '#2f4f7d', '#d9b23c', '#3f6a3a', '#e6e2d8', '#7a2f4f', '#d27a2a', '#5b6d78'];
  const pack = (x, y, bw, bh, c, kind) => {
    const g = ctx.createLinearGradient(x, 0, x + bw, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(0.3, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
    if (kind === 1) {
      // Bottle: body, shoulder and cap.
      rect(x, y - bh * 0.62, bw, bh * 0.62, c);
      rect(x + bw * 0.3, y - bh, bw * 0.4, bh * 0.4, c);
      rect(x + bw * 0.28, y - bh - 3, bw * 0.44, 4, '#e8e8e8');
      rect(x, y - bh * 0.45, bw, bh * 0.2, '#f1efe8');
      ctx.fillStyle = g; ctx.fillRect(x, y - bh, bw, bh);
    } else if (kind === 2) {
      // Can: body with silver rims.
      rect(x, y - bh, bw, bh, c);
      rect(x, y - bh, bw, 2, '#cfd3d6'); rect(x, y - 2, bw, 2, '#9aa0a4');
      ctx.fillStyle = g; ctx.fillRect(x, y - bh, bw, bh);
    } else {
      // Carton with a front label panel.
      rect(x, y - bh, bw, bh, c);
      rect(x + 2, y - bh * 0.7, bw - 4, bh * 0.32, rnd() < 0.5 ? '#f3efe6' : '#1f1f1f');
      ctx.fillStyle = g; ctx.fillRect(x, y - bh, bw, bh);
    }
  };
  cell('shelves', 0, 640, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#d8d6cf');
    for (let row = 0; row < 5; row++) {
      const y = 46 + row * 48;
      ctx.fillStyle = grad(0, y - 46, 0, y, [[0, 'rgba(0,0,0,0.35)'], [0.3, 'rgba(0,0,0,0.05)'], [1, 'rgba(0,0,0,0)']]);
      ctx.fillRect(0, y - 46, w, 46);
      for (let x = 3; x < w - 6;) {
        const kind = Math.floor(rnd() * 3), c = palette[Math.floor(rnd() * palette.length)];
        const facings = 2 + Math.floor(rnd() * 4);
        const bw = kind === 1 ? 7 + rnd() * 4 : kind === 2 ? 8 + rnd() * 3 : 12 + rnd() * 12;
        const bh = kind === 1 ? 30 + rnd() * 10 : kind === 2 ? 16 + rnd() * 6 : 20 + rnd() * 18;
        for (let k = 0; k < facings && x < w - 6; k++, x += bw + 1) pack(x, y, bw, Math.min(bh, 40), c, kind);
        x += 2 + rnd() * 3;
      }
      rect(0, y, w, 5, '#f4f4f0'); rect(0, y + 5, w, 2, '#8d8d88');
      for (let x = 6 + rnd() * 20; x < w; x += 30 + rnd() * 30) { rect(x, y + 1, 12, 4, '#f6d23a'); rect(x + 2, y + 2, 7, 1, '#222'); }
    }
    age(w, h, 0.08);
  });
  cell('fridge', 512, 640, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#24292d');
    for (const x0 of [6, 130]) {
      rect(x0, 6, 120, 244, '#cfdde4');
      for (let r = 0; r < 5; r++) {
        const y = 52 + r * 46;
        ctx.fillStyle = grad(0, y - 46, 0, y, [[0, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']]);
        ctx.fillRect(x0, y - 46, 120, 46);
        const c = palette[Math.floor(rnd() * palette.length)], kind = rnd() < 0.6 ? 1 : 2;
        for (let x = x0 + 4; x < x0 + 112; x += 12) pack(x, y, 10, kind === 1 ? 38 : 22, rnd() < 0.8 ? c : palette[Math.floor(rnd() * 9)], kind);
        rect(x0 + 2, y, 116, 3, '#e9eef0');
      }
      glow(x0 + 60, 14, 70, 'rgba(255,255,255,0.55)');
      rect(x0, 6, 4, 244, '#3a4247'); rect(x0 + 116, 6, 4, 244, '#3a4247');
      rect(x0 + 104, 100, 5, 56, '#8a9399');
    }
  });
  cell('menu', 768, 640, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#17100c');
    const dishes = ['SHOYU RAMEN 11.5', 'MISO RAMEN 12', 'TONKOTSU 13', 'YAKI UDON 11', 'GYOZA (6) 6.5', 'EDAMAME 4'];
    dishes.forEach((s, i) => {
      const x = 16 + (i % 3) * 166, y = 14 + Math.floor(i / 3) * 120;
      rect(x, y, 150, 80, grad(x, y, x, y + 80, [[0, `hsl(${25 + i * 9},70%,${42 + (i % 2) * 10}%)`], [1, '#2a1a10']]));
      glow(x + 75, y + 45, 40, 'rgba(255,230,180,0.35)');
      text(s, x + 75, y + 98, 15, '#ffe2b8');
    });
  });
  cell('grillMenu', 1280, 640, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#0e0e10');
    const rows = ['DONER WRAP 7.5', 'CHICKEN SHISH 8.5', 'MIXED GRILL 12', 'CHIPS 3', 'FALAFEL BOX 7', 'CAN 1.5'];
    rows.forEach((s, i) => {
      const x = 16 + (i % 2) * 250, y = 16 + Math.floor(i / 2) * 80;
      rect(x, y, 70, 64, grad(x, y, x + 70, y + 64, [[0, '#d98a3a'], [1, '#6b2d12']]));
      text(s, x + 80, y + 32, 22, '#fff1d6', 'left');
    });
  });
  cell('laundry', 1792, 640, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#dfe7ea');
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = 14 + j * 120, y = 10 + i * 124;
      rect(x, y, 108, 112, '#f4f6f7'); rect(x, y, 108, 16, '#c7d0d4');
      ctx.fillStyle = '#4a5a64'; ctx.beginPath(); ctx.arc(x + 54, y + 66, 36, 0, 7); ctx.fill();
      ctx.fillStyle = `hsl(${200 + rnd() * 40},40%,${55 + rnd() * 25}%)`; ctx.beginPath(); ctx.arc(x + 54, y + 66, 28, 0, 7); ctx.fill();
    }
  });

  // ---- Window cards, 256 x 256: four lit rooms and four dark ones ----
  const curtain = (x, w, h, c0, c1) => {
    for (let i = 0; i < w; i += 6) rect(x + i, 0, 6, h, i % 12 ? c0 : c1);
  };
  cell('room0', 0, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#ffd08a'], [0.6, '#d98d45'], [1, '#6e3b1c']]));
    glow(128, 30, 120, 'rgba(255,240,200,0.9)');
    curtain(0, 54, h, '#7b2f22', '#5d2219'); curtain(202, 54, h, '#7b2f22', '#5d2219');
    rect(80, 170, 100, 86, '#3a2418');
  });
  cell('room1', 256, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#14213a');
    glow(150, 150, 110, 'rgba(90,150,255,0.7)');
    rect(110, 120, 90, 56, '#9fd4ff'); rect(0, 200, w, 56, '#0b1222');
    curtain(0, 40, h, '#1d2c44', '#16223a');
  });
  cell('room2', 512, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#f2c27a');
    glow(128, 128, 150, 'rgba(255,230,170,0.8)');
    for (let y = 0; y < h; y += 14) rect(0, y, w, 9, '#c9a46a');
  });
  cell('room3', 768, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, grad(0, 0, 0, h, [[0, '#f5efe4'], [1, '#b9a68c']]));
    glow(60, 90, 90, 'rgba(255,250,230,0.9)');
    rect(140, 60, 80, 110, '#596b78'); rect(150, 70, 60, 90, '#8aa2b4');
    rect(0, 210, w, 46, '#6d5844');
  });
  for (let i = 0; i < 4; i++) cell('dark' + i, 1024 + i * 256, 896, 256, 256, (w, h) => {
    rect(0, 0, w, h, ['#0b0d10', '#101216', '#0d0f0f', '#0a0c12'][i]);
    if (i === 1) { curtain(0, 70, h, '#1a1b20', '#141518'); curtain(186, 70, h, '#1a1b20', '#141518'); }
    if (i === 2) for (let y = 0; y < h; y += 14) rect(0, y, w, 8, '#16181b');
    if (i === 3) glow(200, 60, 60, 'rgba(80,90,120,0.25)');
  });

  // ---- Roller shutters, 512 x 256, with tags and fly posters ----
  for (let k = 0; k < 2; k++) cell('shutter' + k, k * 512, 1152, 512, 256, (w, h) => {
    rect(0, 0, w, h, k ? '#8b9096' : '#9a9fa3');
    for (let y = 0; y < h; y += 8) { rect(0, y, w, 2, '#5f656b'); rect(0, y + 2, w, 1, '#c2c6c8'); }
    age(w, h, 0.35);
    const tags = k ? [['#e2345c', 'SKOR'], ['#1c1c1c', 'NOX 22'], ['#3fb0ff', 'tide']] : [['#111', 'KAZE'], ['#f2c12e', 'RUSH'], ['#ffffff', 'B.O.W']];
    tags.forEach(([c, s], i) => {
      ctx.save(); ctx.translate(90 + i * 160 + rnd() * 30, 90 + rnd() * 110); ctx.rotate(-0.15 + rnd() * 0.3);
      ctx.font = `italic bold ${44 + rnd() * 24}px sans-serif`; ctx.lineWidth = 7; ctx.strokeStyle = '#000';
      ctx.textAlign = 'center'; ctx.strokeText(s, 0, 0); ctx.fillStyle = c; ctx.fillText(s, 0, 0);
      ctx.restore();
    });
    rect(0, h - 30, w, 30, 'rgba(30,24,18,0.45)');
  });
  cell('posters', 1024, 1152, 512, 256, (w, h) => {
    rect(0, 0, w, h, '#8f8a80');
    const cols = ['#e64a2e', '#1d1d1d', '#f0d23c', '#2f6bd1', '#e8e4da', '#c22f7c'];
    for (let i = 0; i < 6; i++) {
      const x = 6 + i * 84, c = cols[i];
      rect(x, 10 + (i % 2) * 6, 80, 230, c);
      text(['LIVE', 'RAVE', 'SALE', 'JAZZ', 'GIG', 'CLUB'][i], x + 40, 60, 26, i === 4 ? '#222' : '#fff');
      text('FRI 21:00', x + 40, 200, 14, i === 4 ? '#333' : '#fff', 'center', 'normal');
      ctx.globalAlpha = 0.25; rect(x, 120 + rnd() * 60, 80, 6, '#fff'); ctx.globalAlpha = 1;
    }
    age(w, h, 0.4);
  });
  cell('louvre', 1536, 1152, 256, 256, (w, h) => {
    rect(0, 0, w, h, '#4c5a55');
    for (let y = 10; y < h - 10; y += 12) { rect(8, y, w - 16, 7, '#2d3733'); rect(8, y + 7, w - 16, 2, '#7e8d87'); }
    rect(0, 0, 8, h, '#38433f'); rect(w - 8, 0, 8, h, '#38433f');
    age(w, h, 0.35);
  });

  return { canvas, cells, size: [W, H] };
}

function atlasLayer(level, atlas, name, lit) {
  const pieces = [];
  const [W, H] = atlas.size;
  // `level` scales one card's albedo and glow, e.g. a dim office behind a
  // shopfront next to brightly lit fascias.
  const add = (id, x, y, z, w, h, yaw = north, crop = [0, 0, 1, 1], level = 1) => {
    const [u, v, a, b] = atlas.cells[id];
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const s = crop[0] + uv.getX(i) * crop[2], t = crop[1] + (1 - uv.getY(i)) * crop[3];
      uv.setXY(i, (u + 1 + s * (a - 2)) / W, 1 - (v + 1 + t * (b - 2)) / H);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(uv.count * 3).fill(level), 3));
    pieces.push(g.rotateY(yaw).translate(x, y, z));
  };
  add.finish = map => {
    if (!pieces.length) return;
    const material = new THREE.MeshStandardMaterial({ name, map, roughness: lit ? 0.4 : 0.8, metalness: 0, vertexColors: true,
      ...(lit ? { emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 1.15 } : {}) });
    if (lit) material.onBeforeCompile = sh => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor.rgb;');
    };
    // Printed cards keep a little weathering; backlit ones stay clean.
    level.mats.applyUnify(material, { grime: lit ? 0 : 0.1, wet: lit ? 0 : 0.4, rmin: 0.3, sat: 1, contact: 0, streaks: 0 });
    const mesh = new THREE.Mesh(mergeGeometries(pieces), material);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = !lit;
    level.group.add(mesh);
  };
  return add;
}

// The lit and printed street cards, shared with the streetcars' displays.
export function streetLayers(level) {
  const atlas = streetAtlas();
  const lit = atlasLayer(level, atlas, 'tideway-street-lit', true);
  const print = atlasLayer(level, atlas, 'tideway-street-print', false);
  const finish = () => {
    const map = new THREE.CanvasTexture(atlas.canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    lit.finish(map);
    print.finish(map);
  };
  return { lit, print, finish };
}

export function tramStreet(level, d, { lit, print, footway = 'paving' }) {
  const trim = { nav: false, collide: false, map: false, cast: false };
  const glassMat = level.mats.get('glass');
  const glass = (x, y, z, w, h) => level.mesh(glassMat, new THREE.PlaneGeometry(w, h).rotateY(north).translate(x, y, z), { cast: false });
  const hdr = (c, k) => new THREE.Color(c).multiplyScalar(k);
  let seed = 31;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  // ---- Footway and kerb ----
  const width = STREET.x1 - STREET.x0;
  level.box(footway, 0, FOOT / 2, (KERB + FACE) / 2, width, FOOT, FACE - KERB, { uv: 1.2, map: false });
  // Granite kerb, a dropped section opposite the west car's middle door and
  // a channel of setts along the road edge.
  d.box(0, FOOT / 2 + 0.002, KERB + 0.09, width, FOOT + 0.004, 0.18, 0x77797a, 'stone', 0.012);
  d.box(0, 0.004, KERB - 0.16, width, 0.008, 0.3, 0x3b3d40, 'stone');
  for (let x = STREET.x0 + 0.5; x < STREET.x1; x += 1.0) d.box(x, FOOT / 2 + 0.003, KERB + 0.09, 0.006, FOOT + 0.006, 0.182, 0x55585a, 'stone');
  // Tactile blister strip where the west car's rear doors open.
  for (const u of [-5.3, 0, 5.3]) d.box(-12.6 + u, FOOT + 0.004, KERB + 0.5, 1.6, 0.008, 0.6, 0xbfa15a, 'stone');

  // ---- Building row ----
  const pane = (x, y, w, h, card) => {
    // Recessed glazing, a room card behind it and a painted frame.
    lit(card, x, y, FACE + 0.3, w, h);
    glass(x, y, FACE + 0.02, w, h);
  };
  for (const b of BUILDINGS) {
    const w = b.x1 - b.x0, cx = (b.x0 + b.x1) / 2;
    // Upper floors: piers and spandrels around recessed windows.
    const floors = Math.floor((b.top - 0.9 - ground) / 3.0);
    const bays = Math.max(2, Math.round((w - 1.0) / 2.3));
    const bay = (w - 1.0) / bays, ww = Math.min(1.35, bay - 0.75), wh = 1.7;
    const front = FACE - 0.14, depth = 0.4, zc = front + depth / 2;
    const wallBox = (x, y, bw, bh) => level.box(b.wall, x, y, zc, bw, bh, depth, { ...trim, uv: 2 });
    for (let j = 0; j <= bays; j++) {
      const x0 = j === 0 ? b.x0 : b.x0 + 0.5 + j * bay - (bay - ww) / 2;
      const x1 = j === bays ? b.x1 : b.x0 + 0.5 + j * bay + (bay - ww) / 2;
      wallBox((x0 + x1) / 2, (ground + b.top) / 2, x1 - x0, b.top - ground);
    }
    wallBox(cx, (3.1 + ground) / 2, w, ground - 3.1);
    for (let f = 0; f <= floors; f++) {
      const sill = ground + f * 3.0 + 0.85;
      const y0 = f === 0 ? ground : sill - 3.0 + wh, y1 = f === floors ? b.top : sill;
      for (let j = 0; j < bays && y1 > y0; j++) wallBox(b.x0 + 0.5 + (j + 0.5) * bay, (y0 + y1) / 2, ww, y1 - y0);
      if (f === floors) break;
      for (let j = 0; j < bays; j++) {
        const x = b.x0 + 0.5 + (j + 0.5) * bay, y = sill + wh / 2;
        const on = rnd() < (b.shop === 'substation' ? 0.12 : 0.36);
        pane(x, y, ww - 0.06, wh - 0.06, on ? 'room' + Math.floor(rnd() * 4) : 'dark' + Math.floor(rnd() * 4));
        // Frame, glazing bar, sill and a few air conditioners and planters.
        const fz = FACE - 0.005, fc = b.wall === 'brick' ? 0xe8e6df : 0x2b2f33;
        d.box(x, sill + 0.03, fz, ww, 0.06, 0.05, fc, 'enamel');
        d.box(x, sill + wh - 0.03, fz, ww, 0.06, 0.05, fc, 'enamel');
        for (const e of sides) d.box(x + e * (ww / 2 - 0.03), y, fz, 0.06, wh, 0.05, fc, 'enamel');
        d.box(x, y + 0.25, fz - 0.005, ww, 0.04, 0.04, fc, 'enamel');
        d.box(x + 0.02, sill + 0.03, fz, 0.04, wh - 0.06, 0.04, fc, 'enamel');
        d.box(x, sill - 0.04, front - 0.05, ww + 0.16, 0.08, 0.16, b.trim, 'stone', 0.01);
        const extra = rnd();
        if (extra < 0.12) {
          d.box(x + 0.3, sill - 0.38, front - 0.2, 0.75, 0.5, 0.3, 0xcfd1cc, 'enamel', 0.02);
          for (let k = -4; k <= 4; k++) d.box(x + 0.3 + k * 0.07, sill - 0.38, front - 0.352, 0.02, 0.42, 0.01, 0x8d918f, 'metal');
          d.rod([x + 0.6, sill - 0.6, front - 0.1], [x + 0.6, sill - 1.2, front - 0.06], 0.012, 0x9aa0a0, 'metal', 6);
        } else if (extra < 0.2) {
          d.box(x, sill + 0.08, front - 0.14, ww - 0.1, 0.18, 0.2, 0x5b3a26, 'wood');
          for (let k = 0; k < 5; k++) d.box(x - ww / 2 + 0.2 + k * (ww - 0.3) / 4, sill + 0.26, front - 0.14,
            0.22, 0.2 + rnd() * 0.1, 0.18, 0x2f5a2a, 'leaf', 0.06);
        }
      }
    }
    // Cornice and parapet coping.
    d.box(cx, b.top - 0.75, front - 0.12, w, 0.22, 0.26, b.trim, 'stone', 0.02);
    d.box(cx, b.top + 0.04, front + 0.1, w + 0.04, 0.08, 0.5, b.trim, 'stone', 0.01);
    // Ground floor: stone pilasters, fascia and string course.
    d.box(cx, ground - 0.02, front - 0.14, w, 0.26, 0.3, b.trim, 'stone', 0.02);
    for (const x of [b.x0 + 0.27, b.x1 - 0.27]) d.box(x, (FOOT + ground) / 2, front, 0.5, ground - FOOT, 0.3, b.trim, 'stone', 0.015);
    // Downpipe at the party wall.
    d.rod([b.x1 - 0.62, FOOT, front - 0.08], [b.x1 - 0.62, b.top - 0.8, front - 0.08], 0.045, 0x2c3134, 'enamel', 10);
    for (let y = 1.5; y < b.top - 1; y += 2.4) d.box(b.x1 - 0.62, y, front - 0.04, 0.12, 0.05, 0.08, 0x2c3134, 'enamel');
    shopfront(b, cx, w, front);
  }
  // Gables where a building rises above its neighbour.
  for (let i = 0; i + 1 < BUILDINGS.length; i++) {
    const a = BUILDINGS[i], b = BUILDINGS[i + 1];
    const tall = a.top > b.top ? a : b, low = Math.min(a.top, b.top);
    const x = a.x1 + (tall === a ? -0.15 : 0.15);
    level.box(tall.wall, x, (low + tall.top) / 2, FACE + 3.3, 0.3, tall.top - low, 6.6, { ...trim, uv: 2 });
  }

  function shopfront(b, cx, w, front) {
    const x0 = b.x0 + 0.55, x1 = b.x1 - 0.55, sw = x1 - x0;
    const fz = front - 0.04;
    if (b.shop === 'substation') return substation(b, x0, x1, front);
    // Fascia board with its sign.
    d.box(cx, 3.5, fz, sw, 0.72, 0.12, 0x15181b, 'enamel', 0.01);
    lit(b.shop, cx, 3.5, fz - 0.065, Math.min(sw - 0.3, 8.6), 0.6);
    const open = b.shop !== 'pharmacy';
    // Stall riser, mullions and transom over a recessed door.
    d.box(cx, (FOOT + 0.55) / 2, FACE - 0.03, sw, 0.55 - FOOT, 0.08, 0x23272a, 'stone', 0.01);
    const door = b.shop === 'grill' ? x0 + 0.8 : x1 - 0.8;
    const mull = [x0, door - 0.55, door + 0.55, x1];
    for (let x = x0 + 1.6; x < x1 - 1.0; x += 1.6) if (Math.abs(x - door) > 1.0) mull.push(x);
    for (const x of mull) d.box(x, (0.55 + 3.1) / 2, FACE - 0.02, 0.06, 3.1 - 0.55, 0.08, 0x1a1d20, 'metal');
    d.box(cx, 2.62, FACE - 0.02, sw, 0.06, 0.08, 0x1a1d20, 'metal');
    d.box(cx, 3.1, FACE - 0.02, sw, 0.08, 0.1, 0x1a1d20, 'metal');
    if (!open) {
      // A closed shop: shutters down, the green cross still lit on its bracket.
      // The cash machine sits in a stone pier between the two shutters.
      const atm = door - 1.6;
      d.box(atm, (FOOT + 3.1) / 2, FACE - 0.15, 1.0, 3.1 - FOOT, 0.3, b.trim, 'stone', 0.01);
      for (const [a, c] of [[x0, atm - 0.5], [atm + 0.5, x1]]) {
        print('shutter' + (a === x0 ? 0 : 1), (a + c) / 2, (FOOT + 2.98) / 2, FACE - 0.07, c - a, 2.98 - FOOT, north,
          [0, 0, Math.min(1, (c - a) / 5), 1]);
        d.box((a + c) / 2, 3.03, FACE - 0.12, c - a, 0.22, 0.2, 0x7b8085, 'metal');
        for (const e of [a + 0.03, c - 0.03]) d.box(e, (FOOT + 3) / 2, FACE - 0.08, 0.05, 3 - FOOT, 0.07, 0x5a5f63, 'metal');
      }
      const bx = x0 + 0.5;
      d.rod([bx, 3.3, front], [bx, 3.3, front - 0.85], 0.025, 0x2b2f33, 'metal', 8);
      d.box(bx, 3.0, front - 0.62, 0.08, 0.62, 0.62, 0x111418, 'enamel', 0.02);
      for (const e of sides) lit('cross', bx + e * 0.045, 3.0, front - 0.62, 0.52, 0.52, e * Math.PI / 2);
      // ATM through the wall beside the pharmacy door.
      d.box(atm, 1.3, FACE - 0.3, 0.72, 1.0, 0.04, 0x2b3036, 'enamel', 0.01);
      lit('atm', atm, 1.38, FACE - 0.323, 0.6, 0.6);
      return;
    }
    // Glazing, door and the interior behind it.
    for (let i = 0; i + 1 < mull.length; i++) {
      const xs = [...mull].sort((p, q) => p - q);
      const a = xs[i], c = xs[i + 1];
      if (Math.abs((a + c) / 2 - door) < 0.1) continue;
      glass((a + c) / 2, (0.55 + 3.1) / 2, FACE + 0.0, c - a - 0.06, 2.55);
    }
    glass(door, (FOOT + 2.62) / 2, FACE + 0.35, 1.04, 2.62 - FOOT);
    d.box(door, 1.1, FACE + 0.33, 0.7, 0.04, 0.04, 0xc9d1d4, 'metal');
    for (const e of sides) d.box(door + e * 0.55, (FOOT + 2.62) / 2, FACE + 0.15, 0.04, 2.62 - FOOT, 0.4, 0x1a1d20, 'metal');
    lit('plate', door, 2.82, FACE - 0.065, 0.36, 0.18);
    interior(b, x0, x1, door);
  }

  function interior(b, x0, x1, door) {
    const back = FACE + 2.6, cx = (x0 + x1) / 2, w = x1 - x0;
    const light = { mart: 0xfff1e0, wash: 0xe8f4ff, noodle: 0xffc27a, grill: 0xffe3b8 }[b.shop];
    // Floor, ceiling, back and side walls.
    d.box(cx, FOOT + 0.003, (FACE + back) / 2, w, 0.006, back - FACE, b.shop === 'noodle' ? 0x4a3426 : 0xa9aba7, b.shop === 'noodle' ? 'stone' : 'laminate');
    d.box(cx, 3.05, (FACE + back) / 2, w, 0.04, back - FACE, 0xe6e6e2, 'laminate');
    for (const e of [x0, x1]) d.box(e, 1.6, (FACE + back) / 2, 0.04, 3, back - FACE, b.shop === 'noodle' ? 0x6b3b22 : 0xdedfda, 'laminate');
    d.box(cx, 1.6, back + 0.02, w, 3, 0.04, 0xd4d4cf, 'laminate');
    // Ceiling lights.
    for (let x = x0 + 1; x < x1 - 0.5; x += 2) for (const z of [FACE + 0.8, FACE + 1.9]) {
      if (b.shop === 'noodle') {
        d.rod([x, 3.05, z], [x, 2.35, z], 0.006, 0x222222, 'metal', 4);
        d.rod([x, 2.35, z], [x, 2.2, z], 0.12, hdr(0xffb36b, 2.4), 'light', 12, 0.06);
      } else d.box(x, 3.02, z, 1.2, 0.03, 0.25, hdr(light, 2.0), 'light');
    }
    if (b.shop === 'mart') {
      print('shelves', cx - 0.2, 1.5, back - 0.02, w - 4.6, 2.2);
      lit('fridge', x1 - 1.1, 1.3, back - 0.04, 1.8, 2.2);
      for (const z of [FACE + 1.1, FACE + 1.9]) {
        d.box(cx - 0.8, 0.85, z, w - 4.4, 1.5, 0.5, 0xe9e9e4, 'enamel', 0.02);
        for (const e of sides) print('shelves', cx - 0.8, 0.9, z + e * 0.256, w - 4.5, 1.3, e > 0 ? 0 : north, [0, 0.3, 1, 0.7]);
      }
      d.box(x0 + 1.1, 0.6, FACE + 0.9, 1.8, 0.95, 0.65, 0x2d3439, 'enamel', 0.02);
      d.box(x0 + 1.4, 1.2, FACE + 0.9, 0.35, 0.28, 0.28, 0x1b1f22, 'enamel');
      print('shelves', x0 + 0.9, 2.1, back - 0.04, 1.4, 0.8, north, [0, 0, 1, 0.3]);
    } else if (b.shop === 'wash') {
      for (let x = x0 + 0.9; x < x1 - 1.4; x += 0.75) {
        d.box(x, 0.58, back - 0.4, 0.68, 0.9, 0.62, 0xf1f3f3, 'enamel', 0.03);
        d.rod([x, 0.62, back - 0.71], [x, 0.62, back - 0.73], 0.21, 0x485862, 'metal', 16);
        d.rod([x, 0.62, back - 0.73], [x, 0.62, back - 0.735], 0.17, hdr(0x9fc6da, 0.8), 'light', 16);
        d.box(x, 1.5, back - 0.4, 0.68, 0.85, 0.62, 0xe9eced, 'enamel', 0.03);
        d.rod([x, 1.5, back - 0.71], [x, 1.5, back - 0.73], 0.2, 0x485862, 'metal', 16);
      }
      d.box(cx, 0.48, FACE + 0.7, w - 3, 0.06, 0.4, 0x8b6a45, 'wood');
      for (let x = x0 + 1.5; x < x1 - 1.5; x += 0.6) d.box(x, 0.25, FACE + 0.7, 0.04, 0.4, 0.3, 0x30363a, 'metal');
      lit('laundry', x1 - 0.8, 1.3, back - 0.03, 0.9, 0.9);
    } else if (b.shop === 'noodle') {
      lit('menu', cx, 2.55, back - 0.03, w - 2.2, 0.9);
      d.box(cx, 1.0, back - 0.9, w - 1.4, 1.0, 0.6, 0x3a2418, 'wood', 0.02);
      d.box(cx, 1.53, back - 0.9, w - 1.3, 0.06, 0.7, 0x8a5a34, 'wood');
      for (let x = x0 + 1; x < x1 - 0.8; x += 0.85) {
        d.rod([x, FOOT, back - 1.5], [x, 0.85, back - 1.5], 0.025, 0x2a2a2a, 'metal', 8);
        d.rod([x, 0.85, back - 1.5], [x, 0.9, back - 1.5], 0.19, 0x6b2a1c, 'enamel', 14);
      }
      d.box(cx, 1.05, FACE + 0.35, w - 1.4, 0.05, 0.35, 0x8a5a34, 'wood');
      for (let x = x0 + 0.8; x < x1 - 1.4; x += 0.9) {
        d.rod([x, 1.08, FACE + 0.35], [x, 1.2, FACE + 0.35], 0.05, 0xd8d0c0, 'enamel', 10, 0.07);
      }
    } else if (b.shop === 'grill') {
      lit('grillMenu', cx + 0.6, 2.5, back - 0.03, w - 3.5, 0.95);
      d.box(cx + 0.6, 0.55, back - 1.0, w - 3.5, 0.9, 0.7, 0xb9bec2, 'metal', 0.02);
      d.box(cx + 0.6, 1.25, back - 1.05, w - 3.5, 0.5, 0.55, hdr(0xffe2b8, 0.7), 'light');
      d.box(cx + 0.6, 1.52, back - 1.05, w - 3.4, 0.04, 0.62, 0xc9cdd0, 'metal');
      d.rod([x1 - 1.4, 0.9, back - 0.35], [x1 - 1.4, 2.0, back - 0.35], 0.16, 0x7a4a2a, 'enamel', 12, 0.12);
      lit('fridge', x0 + 1.0, 1.25, back - 0.04, 1.2, 2.0);
      d.box(cx, 1.05, FACE + 0.3, w - 2.4, 0.05, 0.32, 0x2b2b2b, 'enamel');
    }
    level.interiorLight(cx, 2.7, FACE + 1.3, light, b.shop === 'mart' ? 10 : 9, 8.5);
  }

  function substation(b, x0, x1, front) {
    // Brick ground floor with louvred steel doors, the enamel plate and
    // warning signs. Conduits drop into the yard.
    const brickFace = front - 0.005;
    level.box(b.wall, (x0 + x1) / 2, (FOOT + 3.1) / 2, front + 0.2, x1 - x0, 3.1 - FOOT, 0.4, { ...trim, uv: 2 });
    for (const u of [6.2, 10.6, 15.0]) {
      for (const e of sides) print('louvre', u + e * 0.6, 1.25, brickFace - 0.035, 1.16, 2.25);
      d.box(u, 2.45, brickFace - 0.03, 2.5, 0.12, 0.08, 0x2e3532, 'metal');
      for (const e of [-1.24, 0, 1.24]) d.box(u + e, 1.3, brickFace - 0.03, 0.06, 2.4, 0.07, 0x2e3532, 'metal');
      print('danger', u + 0.6, 1.6, brickFace - 0.04, 0.24, 0.3);
    }
    print('substation', 17.75, 2.0, brickFace - 0.03, 1.4, 0.35);
    print('posters', 20.0, 1.25, brickFace - 0.03, 2.0, 1.2, north, [0, 0, 0.85, 1]);
    for (const x of [8.35, 12.8, 16.55]) {
      d.rod([x, FOOT, brickFace - 0.1], [x, 2.9, brickFace - 0.1], 0.05, 0x6d7375, 'metal', 10);
      d.box(x, 2.9, brickFace - 0.1, 0.2, 0.2, 0.16, 0x6d7375, 'metal');
    }
    // Floodlight over the yard.
    d.box(12.8, 3.0, brickFace - 0.25, 0.42, 0.26, 0.2, 0x2a2f33, 'enamel', 0.03);
    d.box(12.8, 2.88, brickFace - 0.34, 0.36, 0.02, 0.06, hdr(0xe9f2ff, 3.2), 'light');
  }

  // ---- Substation yard: palisade fence, gate and gravel ----
  const fz = STREET.fence, fx0 = 4.2, fx1 = 21.0;
  const fenceBox = (x, z, w, d0) => level.box('metalDark', x, 1.2, z, w, 2.4, d0, { render: false, map: false, surface: 'metal' });
  fenceBox((fx0 + fx1) / 2, fz, fx1 - fx0, 0.1);
  for (const x of [fx0, fx1]) fenceBox(x, (fz + FACE) / 2, 0.1, FACE - fz);
  const galv = 0x8b9599;
  const pale = (x, z, alongX) => {
    d.box(x, FOOT + 1.12, z, alongX ? 0.068 : 0.02, 2.2, alongX ? 0.02 : 0.068, galv, 'metal');
    for (const k of [-1, 0, 1]) {
      const o = k * 0.024;
      d.rod([x + (alongX ? o : 0), FOOT + 2.22, z + (alongX ? 0 : o)], [x + (alongX ? o : 0), FOOT + 2.34, z + (alongX ? 0 : o)], 0.011, galv, 'metal', 4, 0.001);
    }
  };
  for (let x = fx0 + 0.07; x < fx1; x += 0.155) pale(x, fz, true);
  for (const x of [fx0, fx1]) for (let z = fz + 0.12; z < FACE - 0.05; z += 0.155) pale(x, z, false);
  for (const y of [0.45, 1.95]) {
    d.box((fx0 + fx1) / 2, FOOT + y, fz + 0.03, fx1 - fx0, 0.05, 0.04, galv, 'metal');
    for (const x of [fx0, fx1]) d.box(x + 0.03 * Math.sign(12 - x), FOOT + y, (fz + FACE) / 2, 0.04, 0.05, FACE - fz, galv, 'metal');
  }
  for (let x = fx0; x <= fx1 + 0.01; x += 2.8) d.box(x, FOOT + 1.25, fz + 0.06, 0.1, 2.5, 0.1, 0x7d878b, 'metal');
  // Double gate: hinge posts, a drop bolt and a padlocked chain.
  for (const x of [15.4, 18.6]) d.box(x, FOOT + 1.3, fz + 0.07, 0.12, 2.6, 0.12, 0x6f797d, 'metal');
  d.box(17.0, FOOT + 1.0, fz + 0.05, 0.05, 0.35, 0.03, 0x4b5154, 'metal');
  d.box(17.0, FOOT + 0.98, fz - 0.03, 0.08, 0.1, 0.04, 0x9b7a2a, 'metal', 0.01);
  for (const x of [7.6, 12.0, 16.0, 20.0]) print('danger', x, FOOT + 1.55, fz - 0.035, 0.24, 0.3);
  // Gravel bed and equipment cabinets in the yard.
  d.box((fx0 + fx1) / 2, FOOT + 0.01, (fz + FACE) / 2, fx1 - fx0 - 0.1, 0.02, FACE - fz - 0.1, 0x6e6a62, 'stone');
  for (const [x, w] of [[6.3, 1.4], [9.0, 1.1], [14.0, 1.6]]) {
    d.box(x, FOOT + 0.85, FACE - 0.75, w, 1.7, 0.7, 0x8e9a93, 'enamel', 0.03);
    d.box(x, FOOT + 1.72, FACE - 0.75, w + 0.08, 0.05, 0.78, 0x7d8983, 'enamel');
    for (const e of [-0.3, 0.3]) d.box(x + e * w * 0.6, FOOT + 1.0, FACE - 1.105, 0.03, 0.18, 0.02, 0x2b2b2b, 'metal');
    print('danger', x, FOOT + 1.35, FACE - 1.105, 0.17, 0.21);
  }
  // Cable trough from the cabinets to the track feeder.
  d.box(12.5, FOOT + 0.06, fz + 0.45, 13.5, 0.12, 0.32, 0x8c8a84, 'stone');

  // ---- End terraces: the street turns the corner at both ends ----
  for (const s of sides) endTerrace(s);
  function endTerrace(s) {
    const z0 = 12.9, z1 = FACE, len = z1 - z0, zc = (z0 + z1) / 2;
    const front = s * 32.61, xc = s * 32.81, yaw = -s * Math.PI / 2, top = 13.2, wall = 'brick', trimC = 0xb4aa9c;
    const at = (u, y, off) => [front - s * off, y, z0 + u];
    const wallBox = (u, y, l, h) => level.box(wall, xc, y, z0 + u, 0.4, h, l, { ...trim, uv: 2 });
    // Upper floors: five bays of recessed windows.
    const bays = 5, bay = (len - 1.0) / bays, ww = 1.3, wh = 1.7, floors = 3;
    for (let j = 0; j <= bays; j++) {
      const u0 = j === 0 ? 0 : 0.5 + j * bay - (bay - ww) / 2;
      const u1 = j === bays ? len : 0.5 + j * bay + (bay - ww) / 2;
      wallBox((u0 + u1) / 2, (ground + top) / 2, u1 - u0, top - ground);
    }
    for (let f = 0; f <= floors; f++) {
      const sill = ground + f * 3 + 0.85;
      const y0 = f === 0 ? ground : sill - 3 + wh, y1 = f === floors ? top : sill;
      for (let j = 0; j < bays && y1 > y0; j++) wallBox(0.5 + (j + 0.5) * bay, (y0 + y1) / 2, ww, y1 - y0);
      if (f === floors) break;
      for (let j = 0; j < bays; j++) {
        const u = 0.5 + (j + 0.5) * bay, y = sill + wh / 2;
        const on = rnd() < 0.35;
        const [cx2, , cz] = at(u, y, -0.11);
        lit(on ? 'room' + Math.floor(rnd() * 4) : 'dark' + Math.floor(rnd() * 4), cx2, y, cz, ww - 0.06, wh - 0.06, yaw);
        const [gx, , gz] = at(u, y, -0.07);
        level.mesh(glassMat, new THREE.PlaneGeometry(ww - 0.06, wh - 0.06).rotateY(yaw).translate(gx, y, gz), { cast: false });
        const [fx, , fz] = at(u, y, -0.04);
        for (const e of sides) d.box(fx, y, fz + e * (ww / 2 - 0.03), 0.05, wh, 0.06, 0xe8e6df, 'enamel');
        for (const yy of [sill + 0.03, sill + wh - 0.03]) d.box(fx, yy, fz, 0.05, 0.06, ww, 0xe8e6df, 'enamel');
        const [sx, , sz] = at(u, sill - 0.04, 0.05);
        d.box(sx, sill - 0.04, sz, 0.16, 0.08, ww + 0.16, trimC, 'stone', 0.01);
      }
    }
    const [cx3, , ] = at(0, 0, 0.12);
    d.box(cx3, top - 0.75, zc, 0.26, 0.22, len, trimC, 'stone', 0.02);
    d.box(cx3, ground - 0.02, zc, 0.3, 0.26, len, trimC, 'stone', 0.02);
    // Ground floor: brick piers, the tram office window and its fascia.
    wallBox(len / 2, (3.1 + ground) / 2, len, ground - 3.1);
    for (const [u0, u1] of [[0, 0.6], [len - 1.6, len]]) wallBox((u0 + u1) / 2, 1.6, u1 - u0, 3.2);
    const [fx, , ] = at(0, 0, 0.04);
    d.box(fx, 3.5, z0 + (len - 1.0) / 2, 0.12, 0.72, len - 1.6, 0x15181b, 'enamel', 0.01);
    lit('terminus', fx - s * 0.065, 3.5, z0 + (len - 1.0) / 2, Math.min(len - 2, 9.5), 0.6, yaw);
    const g0 = 0.6, g1 = len - 1.6;
    // The gate hall wall stands 0.14 m behind: a shallow lit office window.
    lit('room3', front + s * 0.12, 1.85, z0 + (g0 + g1) / 2, g1 - g0, 2.6, yaw, undefined, 0.42);
    lit('posters', front + s * 0.1, 1.55, z0 + g0 + 1.4, 2.2, 1.1, yaw, [0, 0, 0.85, 1]);
    const [gx, , ] = at(0, 0, -0.02);
    level.mesh(glassMat, new THREE.PlaneGeometry(g1 - g0, 2.6).rotateY(yaw).translate(gx, 1.85, z0 + (g0 + g1) / 2), { cast: false });
    for (let u = g0; u <= g1 + 0.01; u += (g1 - g0) / 4) d.box(gx - s * 0.01, 1.85, z0 + u, 0.08, 2.6, 0.06, 0x1a1d20, 'metal');
    for (const y of [0.55, 3.13]) d.box(gx - s * 0.01, y, z0 + (g0 + g1) / 2, 0.08, 0.08, g1 - g0, 0x1a1d20, 'metal');
    d.box(gx, 0.33, z0 + (g0 + g1) / 2, 0.06, 0.44, g1 - g0, 0x23272a, 'stone');
    // A residential door with its lamp in the last bay.
    const du = len - 1.1;
    d.box(front - s * 0.01, 1.15, z0 + du, 0.04, 2.1, 0.95, 0x2a3a31, 'enamel', 0.01);
    d.box(front - s * 0.04, 1.1, z0 + du - 0.32, 0.03, 0.04, 0.12, 0xc9a34a, 'metal');
    d.box(fx - s * 0.06, 2.45, z0 + du, 0.12, 0.18, 0.12, hdr(0xffd7a0, 2.2), 'light');
  }

  // ---- Footway furniture: a bin, bollards and a lamp column ----
  const solid = (x, y, z, w, h, depth, surface = 'metal') =>
    level.box('metalDark', x, y, z, w, h, depth, { render: false, map: false, surface });
  for (const x of [-26.6, -3.6]) {
    d.rod([x, FOOT, FACE - 0.55], [x, FOOT + 1.0, FACE - 0.55], 0.25, 0x2a3034, 'enamel', 16);
    d.rod([x, FOOT + 1.0, FACE - 0.55], [x, FOOT + 1.06, FACE - 0.55], 0.27, 0x1d2226, 'enamel', 16);
    solid(x, FOOT + 0.53, FACE - 0.55, 0.5, 1.06, 0.5);
  }
  for (const x of [-30.5, -29.3, 23.8, 25.0]) {
    d.rod([x, FOOT, KERB + 0.4], [x, FOOT + 0.95, KERB + 0.4], 0.07, 0x252a2d, 'enamel', 10);
    solid(x, FOOT + 0.475, KERB + 0.4, 0.14, 0.95, 0.14);
  }

  // ---- Grooved rails, sealed joints and a single zigzag contact wire ----
  // Tideway is the terminus: both tracks end at buffer stops.
  const railEnd = 31.0;
  for (const z of [20.78, 22.22]) {
    const t = Math.sign(z - 21.5);
    d.box(0, 0.003, z, 2 * railEnd + 1, 0.006, 0.06, 0x9aa2a5, 'metal');
    d.box(0, 0.002, z - t * 0.05, 2 * railEnd + 1, 0.004, 0.035, 0x111315, 'enamel');
    for (const e of [-0.06, 0.085]) d.box(0, 0.0015, z + t * e, 2 * railEnd + 1, 0.003, 0.045, 0x15171a, 'stone');
  }
  for (const s of sides) {
    const x = s * railEnd;
    for (const z of [20.78, 22.22]) {
      d.box(x + s * 0.15, 0.55, z, 0.16, 1.1, 0.16, 0x2d3236, 'metal');
      d.rod([x + s * 0.15, 0.95, z], [x + s * 1.35, 0.02, z], 0.05, 0x2d3236, 'metal', 6);
    }
    // Steel buffer beam with yellow and black hazard bands, two sprung
    // buffer heads facing the cars and a base frame clamped to the rails.
    for (let i = 0; i < 9; i++) {
      d.box(x, 0.86, 20.5 + i * 0.25 + 0.125, 0.22, 0.26, 0.25, i % 2 ? 0x16181a : 0xe0a816, 'enamel');
    }
    for (const z of [20.95, 22.05]) {
      d.rod([x - s * 0.11, 0.86, z], [x - s * 0.34, 0.86, z], 0.07, 0x3a4044, 'metal', 12);
      d.rod([x - s * 0.34, 0.86, z], [x - s * 0.4, 0.86, z], 0.16, 0x2a2e31, 'metal', 16);
    }
    d.box(x + s * 0.6, 0.06, 21.5, 1.6, 0.12, 1.7, 0x2d3236, 'metal');
    d.box(x - s * 0.02, 1.08, 21.5, 0.14, 0.12, 0.14, 0x1a1c1e, 'enamel', 0.02);
    d.box(x - s * 0.095, 1.08, 21.5, 0.01, 0.08, 0.08, hdr(0xff2a14, 3), 'light');
    solid(x + s * 0.65, 0.55, 21.5, 1.3, 1.1, 2.3);
  }
  const wire = [[STREET.x0, 21.5], [-23, 21.72], [-4, 21.28], [4, 21.72], [23, 21.28], [STREET.x1, 21.5]];
  for (let i = 0; i + 1 < wire.length; i++) {
    d.rod([wire[i][0], 5.71, wire[i][1]], [wire[i + 1][0], 5.71, wire[i + 1][1]], 0.0065, 0x5d4632, 'metal', 5);
  }
  for (const [u, z] of wire.slice(1, -1)) {
    catenaryPole(d, u, z);
    solid(u, 3.5, 24.9, 0.34, 7, 0.34);
  }
  // The wire ends at wall anchors on the end buildings.
  for (const x of [STREET.x0 + 0.05, STREET.x1 - 0.05]) d.box(x, 5.71, 21.5, 0.1, 0.3, 0.3, 0x3c4448, 'metal');
}

// Tapered steel column with a hinged cantilever: tube arm, diagonal stay,
// insulators and a registration arm holding the wire at its stagger. A
// street lantern on a bracket lights the footway and the road.
function catenaryPole(d, x, wireZ) {
  const z = 24.9, grey = 0x3c4448, top = 6.9;
  d.box(x, FOOT + 0.03, z, 0.5, 0.06, 0.5, 0x5a6064, 'metal');
  d.rod([x, FOOT, z], [x, top, z], 0.17, grey, 'enamel', 16, 0.11);
  d.rod([x, top, z], [x, top + 0.06, z], 0.12, 0x2a2f32, 'enamel', 16, 0.06);
  d.box(x, FOOT + 0.65, z - 0.16, 0.14, 0.42, 0.03, 0x343b3f, 'enamel', 0.01);
  const arm = 5.98, end = wireZ - 0.35;
  d.rod([x, arm, z - 0.12], [x, arm, end], 0.03, 0x8e989b, 'metal', 8);
  d.rod([x, 5.45, z - 0.12], [x, arm, wireZ + 0.4], 0.022, 0x8e989b, 'metal', 8);
  for (const [a, b] of [[z - 0.12, z - 0.42], [z - 0.12, z - 0.4]]) {
    d.rod([x, arm, a], [x, arm, b], 0.045, 0x7a5236, 'enamel', 10);
  }
  d.rod([x, 5.45, z - 0.12], [x, 5.45, z - 0.38], 0.045, 0x7a5236, 'enamel', 10);
  d.rod([x, arm, end + 0.1], [x, 5.73, wireZ], 0.012, 0x8e989b, 'metal', 6);
  d.box(x, 5.72, wireZ, 0.12, 0.03, 0.04, 0x8e989b, 'metal');
  // Lantern bracket over the footway, light facing the street.
  d.rod([x, 5.3, z], [x + 0.9, 5.5, z - 0.4], 0.03, grey, 'enamel', 8);
  d.box(x + 0.95, 5.45, z - 0.45, 0.62, 0.12, 0.3, 0x2b3134, 'enamel', 0.04);
  d.box(x + 0.95, 5.38, z - 0.45, 0.5, 0.02, 0.22, new THREE.Color(0xfff0dc).multiplyScalar(3.4), 'light');
}
