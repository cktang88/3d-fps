// Tideway's printed and screen artwork: the advert and notice posters, the
// ticket machine screens and keypads, the local street map on the quay
// totem and the frosted glass manifestation. Placement stays with the
// builders; everything here only paints or decorates what they place.
//
// Station advertising after Waverley and Marylebone: about two in five
// sites carry photographic commercial adverts (all brands here are made up),
// the rest operator promotions with fares, public information and notices.
// Photographs come from one CC0 atlas (docs/ASSET_SOURCES.md), loaded with
// the level's textures (MapTextures) as level.adPhotos.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SANS = 'Inter, "Helvetica Neue", Arial, "Liberation Sans", sans-serif';
const DISPLAY = '"Inter Display", Inter, "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, Caladea, "DejaVu Serif", "Liberation Serif", serif';

// Photo slots, 256 x 512 each, eight to a row in the 2048 x 1024 atlas.
const PHOTOS = ['sky', 'sunrise', 'cove', 'christmas', 'wreck', 'dome', 'ridge', 'boats',
  'clouds', 'cafe', 'night', 'bridge', 'headland', 'shade', 'lighthouse', 'surf'];
// Mean colours stand in where the atlas is missing (tests, failed loads).
const PHOTO_MEAN = {
  sky: ['#c2452a', '#3a1a22'], sunrise: ['#f0b070', '#7a6a60'], cove: ['#7fb0c8', '#c9b38a'], christmas: ['#c9c2bd', '#c25a2a'],
  wreck: ['#aab4bd', '#4a3a30'], dome: ['#b8c8d8', '#b0a898'], ridge: ['#8aa8c0', '#5a4a30'], boats: ['#3a6a80', '#204858'],
  clouds: ['#a8c0d8', '#6a8a30'], cafe: ['#d8d0c4', '#8a7a68'], night: ['#0a1018', '#103040'], bridge: ['#90b8d8', '#8a7a50'],
  headland: ['#a0a8b0', '#3a4a50'], shade: ['#5a8a80', '#c8b490'], lighthouse: ['#b8c4d0', '#c4a888'], surf: ['#2a5a6a', '#8a8a80'],
};

// Draw a photo slot to cover the rectangle, cropped about the focus point.
// Reduced-memory presets decode the atlas as a bottom-up ImageBitmap.
function photo(ctx, tex, name, dx, dy, dw, dh, fx = 0.5, fy = 0.5) {
  const img = tex?.image, i = PHOTOS.indexOf(name);
  if (!img?.width || i < 0 || typeof ctx.drawImage !== 'function') {
    const g = ctx.createLinearGradient?.(0, dy, 0, dy + dh);
    const [a, b] = PHOTO_MEAN[name] ?? ['#567', '#234'];
    g?.addColorStop?.(0, a); g?.addColorStop?.(1, b);
    ctx.fillStyle = g ?? a; ctx.fillRect(dx, dy, dw, dh);
    return;
  }
  const IW = img.width, IH = img.height, cw = IW / 8, ch = IH / 2;
  const cx = (i % 8) * cw, cy = Math.floor(i / 8) * ch;
  let sw = cw, sh = ch;
  if (dw / dh > cw / ch) sh = cw * dh / dw; else sw = ch * dw / dh;
  const sx = cx + (cw - sw) * fx, sy = cy + (ch - sh) * fy;
  ctx.save();
  if (tex.flipY === false) {
    ctx.translate(dx, dy + dh); ctx.scale(1, -1);
    ctx.drawImage(img, sx, IH - sy - sh, sw, sh, 0, 0, dw, dh);
  } else ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
  ctx.restore();
}

// A drawing kit in a 256-wide frame scaled to the cell.
function kit(ctx, tex, H) {
  const k = {
    ctx, H, W: 256,
    rect: (x, y, w, h, col) => { ctx.fillStyle = col; ctx.fillRect(x, y, w, h); },
    text: (s, x, y, size, col, { w = 'bold', f = SANS, a = 'left', max, ls = 0, shadow = 0 } = {}) => {
      ctx.font = `${w} ${size}px ${f}`; ctx.fillStyle = col; ctx.textAlign = a; ctx.textBaseline = 'alphabetic';
      if (ls && 'letterSpacing' in ctx) ctx.letterSpacing = ls + 'px';
      if (shadow) { ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = shadow; ctx.shadowOffsetY = shadow / 3; }
      ctx.fillText(s, x, y, max);
      if (shadow) { ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; }
      if (ls && 'letterSpacing' in ctx) ctx.letterSpacing = '0px';
      ctx.textAlign = 'left';
    },
    grad: (x0, y0, x1, y1, stops) => {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      stops.forEach((c, i) => g?.addColorStop?.(Array.isArray(c) ? c[0] : i / (stops.length - 1), Array.isArray(c) ? c[1] : c));
      return g;
    },
    round: (x, y, w, h, r, col) => {
      ctx.fillStyle = col; ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
      ctx.fill();
    },
    disc: (x, y, r, col) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); },
    ring: (x, y, r, lw, col, a0 = 0, a1 = Math.PI * 2) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, r, a0, a1); ctx.stroke();
    },
    poly: (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); },
    line: (pts, lw, col, dash) => {
      ctx.strokeStyle = col; ctx.lineWidth = lw; if (dash) ctx.setLineDash?.(dash);
      ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
      if (dash) ctx.setLineDash?.([]);
    },
    photo: (name, x, y, w, h, fx, fy) => photo(ctx, tex, name, x, y, w, h, fx, fy),
    // Darken toward one edge so type reads over a photograph.
    scrim: (y0, y1, a0, a1, col = '8,12,20') => {
      k.rect(0, y0, 256, y1 - y0, k.grad(0, y0, 0, y1, [`rgba(${col},${a0})`, `rgba(${col},${a1})`]));
    },
    // Small print in the foot of a commercial poster.
    small: (lines, y, col = 'rgba(255,255,255,0.7)', size = 6.5) =>
      lines.forEach((s, i) => k.text(s, 14, y + i * (size + 2), size, col, { w: 'normal', max: 228 })),
    // The operator's mark: a mint tile with the T, and its name.
    logo: (x, y, s, dark = false, name = 'Tideway', sub) => {
      k.round(x, y, s, s, s * 0.14, '#4bf4ed');
      k.text('T', x + s / 2, y + s * 0.8, s * 0.78, '#071c30', { a: 'center', f: DISPLAY, w: '800' });
      k.text(name, x + s * 1.3, y + (sub ? s * 0.55 : s * 0.75), s * 0.62, dark ? '#071c30' : '#ffffff', { f: DISPLAY, w: '700' });
      if (sub) k.text(sub, x + s * 1.3, y + s * 0.98, s * 0.34, dark ? '#24445a' : '#bfe9e4', { w: '600' });
    },
    ship: (x, y, s, col) => {
      k.poly([[x, y + s * 0.62], [x + s, y + s * 0.62], [x + s * 0.86, y + s * 0.86], [x + s * 0.1, y + s * 0.86]], col);
      k.rect(x + s * 0.22, y + s * 0.4, s * 0.56, s * 0.2, col); k.rect(x + s * 0.36, y + s * 0.2, s * 0.24, s * 0.18, col);
    },
    tram: (x, y, s, col, bg) => {
      k.round(x + s * 0.12, y + s * 0.14, s * 0.76, s * 0.66, s * 0.12, col);
      k.rect(x + s * 0.2, y + s * 0.24, s * 0.6, s * 0.24, bg);
      k.disc(x + s * 0.3, y + s * 0.66, s * 0.06, bg); k.disc(x + s * 0.7, y + s * 0.66, s * 0.06, bg);
      k.line([[x + s * 0.5, y + s * 0.14], [x + s * 0.5, y]], s * 0.05, col);
      k.line([[x + s * 0.2, y + s * 0.92], [x + s * 0.8, y + s * 0.92]], s * 0.06, col);
    },
    contactless: (x, y, s, col) => {
      for (let i = 0; i < 4; i++) k.ring(x - s * 0.45, y, s * (0.22 + i * 0.2), s * 0.09, col, -0.75, 0.75);
    },
  };
  return k;
}

// ----------------------------------------------------------------- posters

// Each design paints a 256 x H frame (H is 512 for 1:2 lightboxes, 384 for
// the stop's 6-sheets). Photographic adverts first.
const designs = {
  // A mobile network: the sky does the talking.
  fernwave(k) {
    const { H } = k;
    k.photo('sky', 0, 0, 256, H, 0.5, 0.35);
    k.scrim(H * 0.5, H, 0, 0.78, '20,6,24');
    k.ring(28, 34, 9, 3, '#ffffff', -2.4, 0.8); k.ring(28, 34, 4, 3, '#ffffff', -2.4, 0.8);
    k.text('fernwave', 42, 41, 19, '#ffffff', { f: DISPLAY, w: '700' });
    k.text('Signal that', 16, H - 128, 30, '#ffffff', { f: DISPLAY, w: '800', shadow: 6 });
    k.text('keeps up.', 16, H - 96, 30, '#ffb07a', { f: DISPLAY, w: '800', shadow: 6 });
    k.text('Unlimited 5G data', 16, H - 70, 13, '#ffffff', { w: '600' });
    k.text('£18', 16, H - 36, 34, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('a month', 82, H - 37, 12, '#ffd9c4', { w: '600' });
    k.small(['24-month plan. Price rises each April. 5G where available.'], H - 14, 'rgba(255,255,255,0.65)');
  },
  // A tour operator: winter sun over a sunrise beach.
  solway(k) {
    const { H } = k, p = H * 0.64;
    k.photo('sunrise', 0, 0, 256, p, 0.5, 0.4);
    k.rect(0, p, 256, H - p, '#0d2f4f'); k.rect(0, p, 256, 4, '#ffd34d');
    k.text('Winter sun,', 16, 52, 28, '#ffffff', { f: SERIF, w: 'italic 700', shadow: 8 });
    k.text('three hours away.', 16, 80, 19, '#ffffff', { f: SERIF, w: 'italic 400', shadow: 8 });
    k.text('7 nights, Canary Islands', 16, p + 30, 13, '#d7e6f2', { w: '600' });
    k.text('from', 16, p + 70, 13, '#ffd34d', { w: '600' });
    k.text('£299pp', 52, p + 72, 36, '#ffd34d', { f: DISPLAY, w: '800' });
    k.disc(26, H - 34, 9, '#ffd34d'); k.rect(14, H - 34, 24, 10, '#0d2f4f');
    k.text('Solway Holidays', 42, H - 29, 15, '#ffffff', { f: DISPLAY, w: '700' });
    k.small(['Flights and hotel, two sharing. Selected dates, Jan to Mar.'], H - 10, 'rgba(215,230,242,0.7)');
  },
  // Operator promotion: the island day return.
  lumen(k) {
    const { H } = k;
    k.photo('cove', 0, 0, 256, H, 0.5, 0.55);
    k.rect(0, 0, 256, 44, 'rgba(255,255,255,0.94)');
    k.logo(12, 9, 26, true, 'Tideway', 'Ferries');
    k.scrim(H * 0.52, H, 0, 0.72, '4,22,34');
    k.text('Lumen', 16, H - 150, 42, '#ffffff', { f: SERIF, w: '700', shadow: 8 });
    k.text('Island', 16, H - 112, 42, '#ffffff', { f: SERIF, w: '700', shadow: 8 });
    k.round(16, H - 96, 190, 34, 6, '#ffd34d');
    k.text('Day return from £19', 26, H - 73, 17, '#071c30', { w: '800', max: 172 });
    k.text('45 minutes from Pier 06', 16, H - 42, 13, '#ffffff', { w: '600' });
    k.small(['Adult off-peak day return. Buy at the ticket office or machines.'], H - 16, 'rgba(255,255,255,0.75)');
  },
  // A homeware shop's Christmas campaign.
  harbourHome(k) {
    const { H } = k;
    k.photo('christmas', 0, 0, 256, H, 0.5, 0.45);
    k.rect(0, 0, 256, 50, '#f4efe4');
    k.text('HARBOUR HOME', 128, 30, 19, '#1f3a2e', { a: 'center', f: SERIF, ls: 3 });
    k.text('homeware · furniture · gifts', 128, 43, 8, '#4b6357', { a: 'center', w: '600', ls: 1 });
    k.disc(200, 104, 38, '#b3202a');
    k.text('UP TO', 200, 88, 9, '#ffffff', { a: 'center', w: '700' });
    k.text('40%', 200, 114, 26, '#ffffff', { a: 'center', f: DISPLAY, w: '800' });
    k.text('OFF', 200, 128, 9, '#ffffff', { a: 'center', w: '700' });
    k.scrim(H * 0.6, H - 36, 0, 0.6, '20,10,6');
    k.text('Christmas,', 16, H - 92, 34, '#ffffff', { f: SERIF, w: '700', shadow: 8 });
    k.text('sorted.', 16, H - 56, 34, '#ffffff', { f: SERIF, w: '700', shadow: 8 });
    k.rect(0, H - 36, 256, 36, '#1f3a2e');
    k.text('Quayside Retail Park  ·  open till 22:00', 128, H - 14, 10, '#f4efe4', { a: 'center', w: '600', max: 236 });
  },
  // A museum exhibition.
  wreck(k) {
    const { H } = k;
    k.photo('wreck', 0, 0, 256, H, 0.4, 0.5);
    k.scrim(0, 70, 0.55, 0, '6,14,24');
    k.ring(26, 30, 11, 2, '#ffffff');
    k.line([[26, 22], [26, 38]], 2, '#ffffff'); k.line([[20, 26], [32, 26]], 2, '#ffffff');
    k.ring(26, 33, 6, 2, '#ffffff', 0.2, Math.PI - 0.2);
    k.text('MARITIME', 44, 28, 11, '#ffffff', { w: '700', ls: 2 }); k.text('MUSEUM', 44, 40, 11, '#ffffff', { w: '700', ls: 2 });
    k.scrim(H * 0.55, H, 0, 0.85, '6,14,24');
    k.text('WRECKS', 14, H - 108, 50, '#ffffff', { f: DISPLAY, w: '900', ls: 1 });
    k.text('OF THE NORTH SEA', 16, H - 84, 16, '#ffffff', { w: '700', ls: 2, max: 226 });
    k.rect(16, H - 72, 60, 3, '#f2c96b');
    k.text('Free exhibition', 16, H - 50, 14, '#f2c96b', { w: '700' });
    k.text('Until 28 February  ·  Old Port', 16, H - 32, 11, '#dfe6ec', { w: '500' });
  },
  // Rail and sea city breaks.
  meridian(k) {
    const { H } = k, p = H * 0.6;
    k.rect(0, 0, 256, H, '#f3eee4');
    k.photo('dome', 0, 0, 256, p, 0.5, 0.25);
    k.rect(0, 0, 256, 40, 'rgba(15,59,58,0.92)');
    k.text('meridian', 16, 28, 21, '#ffffff', { f: SERIF, w: 'italic 700' });
    k.text('RAIL & SEA BREAKS', 240, 26, 8, '#cfe8e2', { a: 'right', w: '700', ls: 1 });
    k.text('Venice', 16, p + 46, 42, '#0f3b3a', { f: SERIF, w: '700' });
    k.text('3 nights, ferry, rail & hotel', 16, p + 70, 13, '#3c5250', { w: '600' });
    k.text('from', 16, p + 106, 13, '#c2452d', { w: '600' });
    k.text('£189pp', 52, p + 108, 34, '#c2452d', { f: DISPLAY, w: '800' });
    k.small(['Two sharing, selected dates. Subject to availability.'], H - 12, 'rgba(15,59,58,0.7)');
  },
  // Outdoor clothing.
  northwall(k) {
    const { H } = k;
    k.photo('ridge', 0, 0, 256, H, 0.5, 0.5);
    k.scrim(0, 90, 0.5, 0, '10,10,12');
    k.poly([[112, 36], [128, 16], [144, 36]], '#ffffff'); k.poly([[122, 36], [134, 24], [150, 36]], '#ffffff');
    k.text('NORTHWALL', 128, 60, 24, '#ffffff', { a: 'center', f: DISPLAY, w: '800', ls: 6 });
    k.scrim(H * 0.55, H, 0, 0.8, '10,10,12');
    k.text('Built for the', 16, H - 82, 25, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('long way round.', 16, H - 54, 25, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('Winter collection  ·  in store now', 16, H - 26, 11, '#e9d6b0', { w: '600' });
  },
  // Operator promotion: the Westport crossing.
  westport(k) {
    const { H } = k, p0 = 46, p1 = H * 0.66;
    k.rect(0, 0, 256, H, '#0b2a44');
    k.logo(12, 10, 26, false, 'Tideway', 'Ferries');
    k.photo('boats', 0, p0, 256, p1 - p0, 0.5, 0.5);
    k.text('Westport', 16, p1 + 38, 34, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('by sea', 170, p1 + 38, 18, '#4bf4ed', { w: '700' });
    k.text('2 h 10  ·  up to 6 sailings a day', 16, p1 + 60, 12, '#c9d8e6', { w: '600' });
    k.round(16, p1 + 74, 170, 30, 6, '#ffd34d');
    k.text('Singles from £24', 26, p1 + 95, 16, '#071c30', { w: '800', max: 152 });
    k.small(['Foot passenger, booked 7 days ahead. Cars from £79.'], H - 12, 'rgba(201,216,230,0.75)');
  },
  // An energy supplier.
  goldcrest(k) {
    const { H } = k;
    k.photo('clouds', 0, 0, 256, H, 0.5, 0.4);
    k.disc(30, 32, 13, '#2f6b3a'); k.poly([[24, 38], [30, 22], [37, 34]], '#f2d45c');
    k.text('goldcrest', 50, 33, 19, '#1f3f2a', { f: DISPLAY, w: '800' });
    k.text('ENERGY', 51, 45, 8, '#2f6b3a', { w: '700', ls: 2 });
    k.text('100% renewable.', 16, 118, 25, '#0f2a3f', { f: DISPLAY, w: '800' });
    k.text('Fixed for 2 years.', 16, 146, 25, '#0f2a3f', { f: DISPLAY, w: '800' });
    k.round(16, H - 96, 224, 70, 8, 'rgba(255,255,255,0.93)');
    k.text('Switch in 5 minutes', 28, H - 68, 16, '#1f3f2a', { w: '800' });
    k.text('No exit fees  ·  rated 4.6 by customers', 28, H - 46, 10, '#3e5a46', { w: '600', max: 204 });
    k.small(['Tariff details on request. Prices vary by region.'], H - 10, 'rgba(15,42,63,0.7)');
  },
  // The terminal café's own promotion.
  moonCafe(k) {
    const { H } = k, p = H * 0.58;
    k.rect(0, 0, 256, H, '#2b1a14');
    k.photo('cafe', 0, 0, 256, p, 0.5, 0.55);
    k.rect(0, p, 256, 3, '#cc9e74');
    k.text('Moon Cafe', 16, p + 44, 34, '#ffe0aa', { f: SERIF, w: 'italic 700' });
    k.text('Any hot drink', 16, p + 76, 17, '#ffffff', { w: '700' });
    k.text('+ a pastry', 16, p + 98, 17, '#ffffff', { w: '700' });
    k.disc(204, p + 86, 32, '#cc9e74');
    k.text('£3.95', 204, p + 93, 19, '#2b1a14', { a: 'center', f: DISPLAY, w: '800' });
    k.text('West hall  ·  open until the last sailing', 16, H - 16, 10, '#e8c499', { w: '600', max: 228 });
  },
  // Operator promotion: the night tram.
  nightLine(k) {
    const { H } = k;
    k.photo('night', 0, 0, 256, H, 0.5, 0.5);
    k.scrim(0, 80, 0.6, 0, '4,8,16');
    k.ring(30, 32, 14, 5, '#ff609d'); k.rect(10, 28, 40, 9, '#071c30');
    k.text('LINK', 30, 36, 8, '#ffffff', { a: 'center', w: '800' });
    k.text('Night Line 03', 54, 38, 16, '#ffffff', { w: '700' });
    k.scrim(H * 0.45, H, 0, 0.85, '4,8,16');
    k.text('Out late?', 16, H - 150, 34, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('So are we.', 16, H - 114, 34, '#ff9cc2', { f: DISPLAY, w: '800' });
    k.round(16, H - 96, 220, 30, 15, '#ff609d');
    k.text('Every 15 min until 01:00', 126, H - 76, 14, '#071c30', { a: 'center', w: '800', max: 204 });
    k.text('Old Port · East Bank · Pier 06 · Palace', 16, H - 44, 10, '#e6eef4', { w: '600', max: 226 });
    k.text('Victoria · Junction', 16, H - 30, 10, '#e6eef4', { w: '600' });
  },
  // A rail operator's scenic routes.
  coastline(k) {
    const { H } = k;
    k.photo('bridge', 0, 0, 256, H, 0.5, 0.4);
    k.rect(0, 0, 256, 42, '#14452f');
    k.text('COASTLINE RAIL', 128, 27, 15, '#ffffff', { a: 'center', w: '800', ls: 3 });
    k.round(12, H - 132, 232, 118, 6, 'rgba(255,255,255,0.94)');
    k.text('Scenic routes,', 24, H - 100, 23, '#14452f', { f: DISPLAY, w: '800' });
    k.text('book ahead.', 24, H - 74, 23, '#14452f', { f: DISPLAY, w: '800' });
    k.text('Advance fares from £12', 24, H - 48, 15, '#b3202a', { w: '800' });
    k.text('Limited availability. Not valid on ferries.', 24, H - 28, 8, '#4a5a52', { w: '500', max: 210 });
  },
  // The island's tourist board.
  lumenCliffs(k) {
    const { H } = k;
    k.photo('headland', 0, 0, 256, H, 0.5, 0.5);
    k.scrim(0, 70, 0.45, 0, '10,16,22');
    k.text('Visit Lumen', 16, 38, 20, '#ffffff', { f: SERIF, w: 'italic 700' });
    k.scrim(H * 0.5, H, 0, 0.75, '10,16,22');
    k.text('Walk the', 16, H - 112, 30, '#ffffff', { f: SERIF, w: '700', shadow: 6 });
    k.text('white cliffs.', 16, H - 78, 30, '#ffffff', { f: SERIF, w: '700', shadow: 6 });
    k.text('Coast path 14 km  ·  ferry from Pier 06', 16, H - 48, 11, '#e8eef2', { w: '600', max: 226 });
    k.text('Visitor centre open daily', 16, H - 30, 11, '#bfe3ff', { w: '600' });
  },
  // Operator promotion for the stop's 6-sheets: the island day ticket.
  islandHopper(k) {
    const { H } = k;
    k.photo('shade', 0, 0, 256, H, 0.5, 0.5);
    k.rect(0, 0, 256, 40, 'rgba(255,255,255,0.94)');
    k.logo(12, 8, 24, true, 'Tideway', 'Ferries');
    k.scrim(H * 0.45, H, 0, 0.75, '4,22,34');
    k.text('ISLAND', 16, H - 112, 34, '#ffffff', { f: DISPLAY, w: '900', ls: 1 });
    k.text('HOPPER', 16, H - 80, 34, '#ffd34d', { f: DISPLAY, w: '900', ls: 1 });
    k.round(16, H - 68, 190, 28, 5, '#ffd34d');
    k.text('Ferry day ticket £14', 26, H - 48, 15, '#071c30', { w: '800', max: 172 });
    k.text('Lumen · Dune Pier · Petrel Bay', 16, H - 18, 11, '#ffffff', { w: '600' });
  },
  // A lifeboat charity's appeal.
  coastwatch(k) {
    const { H } = k;
    k.photo('surf', 0, 0, 256, H, 0.5, 0.5);
    k.rect(0, 0, 256, 40, '#e8611c');
    k.text('COASTWATCH RESCUE', 128, 26, 13, '#ffffff', { a: 'center', w: '800', ls: 2 });
    k.scrim(H * 0.45, H, 0, 0.8, '6,16,22');
    k.text('Every call-out', 16, H - 92, 24, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('starts with you.', 16, H - 66, 24, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('Volunteer crews, 24 hours a day.', 16, H - 42, 11, '#ffe1cf', { w: '600' });
    k.text('Give at any Coastwatch shop. A registered charity.', 16, H - 22, 8, '#d9e3e8', { w: '500', max: 226 });
  },
  // An event at the lighthouse, on the hall's spare cell.
  lumenLight(k) {
    const { H } = k;
    k.photo('lighthouse', 0, 0, 256, H, 0.6, 0.5);
    k.scrim(0, 110, 0.75, 0, '12,18,40');
    k.text('LUMEN', 16, 44, 30, '#ffe7a8', { f: DISPLAY, w: '900', ls: 3 });
    k.text('LIGHT', 16, 74, 30, '#ffffff', { f: DISPLAY, w: '900', ls: 3 });
    k.scrim(H * 0.62, H, 0, 0.85, '12,18,40');
    k.text('Winter illuminations', 16, H - 62, 15, '#ffffff', { w: '700' });
    k.text('Sat 19 Dec  ·  from 16:30', 16, H - 42, 13, '#ffe7a8', { w: '700' });
    k.text('Late ferries back to Pier 06', 16, H - 22, 10, '#d8e2f0', { w: '600' });
  },

  // Operator promotions and public information, flat print.
  dayTicket(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#0b2236');
    k.rect(0, H * 0.58, 256, H * 0.42, '#123a5a');
    k.logo(14, 14, 28);
    k.text('Ferry + Tram', 16, 108, 30, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('Day Ticket', 16, 140, 30, '#4bf4ed', { f: DISPLAY, w: '800' });
    k.ship(18, 160, 52, '#ffffff'); k.text('+', 84, 200, 28, '#4bf4ed', { w: '700' });
    k.tram(108, 162, 48, '#ffffff', '#0b2236');
    k.text('£8.50', 16, H * 0.58 + 62, 62, '#ffd34d', { f: DISPLAY, w: '900' });
    k.text('Unlimited travel on Night Line 03', 16, H * 0.58 + 92, 11, '#e6eef4', { w: '600' });
    k.text('and the harbour shuttle ferries.', 16, H * 0.58 + 106, 11, '#e6eef4', { w: '600' });
    k.contactless(34, H - 40, 16, '#4bf4ed');
    k.text('Tap once, ride all day', 54, H - 35, 13, '#ffffff', { w: '700' });
  },
  unattended(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#ffd400');
    k.rect(0, H - 54, 256, 54, '#111214');
    // The bag pictogram.
    k.round(70, 92, 116, 86, 10, '#111214'); k.ring(128, 92, 22, 8, '#111214', Math.PI, Math.PI * 2);
    k.rect(70, 124, 116, 6, '#ffd400');
    k.text('Unattended', 16, 228, 33, '#111214', { f: DISPLAY, w: '900', max: 226 });
    k.text('bag?', 16, 264, 33, '#111214', { f: DISPLAY, w: '900' });
    k.text("Don't touch it.", 16, 300, 18, '#111214', { w: '800' });
    k.text('Tell a member of staff', 16, 332, 13, '#111214', { w: '600' });
    k.text('or call terminal security on', 16, 350, 13, '#111214', { w: '600' });
    k.text('0800 40 50 40', 16, 384, 26, '#111214', { f: DISPLAY, w: '800' });
    k.text('In an emergency call 999', 16, 408, 12, '#111214', { w: '700' });
    k.text('Tideway Terminal  ·  Harbour Police', 128, H - 22, 11, '#ffd400', { a: 'center', w: '700' });
  },
  noSmoking(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#f7f7f2');
    k.ring(128, 120, 74, 14, '#d4202a');
    k.rect(70, 112, 98, 18, '#1a1a1a'); k.rect(168, 112, 16, 18, '#d97a2a');
    k.line([[76, 70], [180, 170]], 14, '#d4202a');
    k.text('No smoking', 128, 250, 34, '#1a1a1a', { a: 'center', f: DISPLAY, w: '900' });
    k.text('including e-cigarettes', 128, 274, 14, '#d4202a', { a: 'center', w: '700' });
    k.text('anywhere in the terminal, on the', 128, 306, 12, '#333', { a: 'center', w: '500' });
    k.text('quay or at the tram stop.', 128, 322, 12, '#333', { a: 'center', w: '500' });
    k.rect(24, 346, 208, 1.5, '#b9b9b0');
    k.text('Tideway Terminal Byelaws, Byelaw 4.', 128, 368, 10, '#444', { a: 'center', w: '600' });
    k.text('Maximum penalty £1,000.', 128, 384, 10, '#444', { a: 'center', w: '600' });
    k.logo(70, H - 60, 30, true, 'Tideway');
  },
  penalty(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#ffffff');
    k.rect(0, 0, 256, 112, '#b0125a');
    k.text('Penalty', 16, 56, 38, '#ffffff', { f: DISPLAY, w: '900' });
    k.text('fares', 16, 94, 38, '#ffffff', { f: DISPLAY, w: '900' });
    k.text('Buy your ticket', 16, 152, 22, '#111', { f: DISPLAY, w: '800' });
    k.text('before you travel.', 16, 178, 22, '#111', { f: DISPLAY, w: '800' });
    ['If you travel without a valid ticket,', 'you may have to pay a penalty fare', 'of £20 or twice the full single fare,', 'whichever is greater.']
      .forEach((s, i) => k.text(s, 16, 214 + i * 17, 12, '#333', { w: '500' }));
    k.round(16, 296, 224, 74, 6, '#f2f2ee');
    k.contactless(40, 334, 18, '#b0125a');
    k.text('Ticket machines and', 64, 326, 12, '#111', { w: '700' });
    k.text('card readers are at every', 64, 342, 12, '#111', { w: '700' });
    k.text('entrance and on the platform.', 64, 358, 12, '#111', { w: '700', max: 170 });
    k.text('Penalty Fares Rules apply.', 16, 400, 10, '#555', { w: '500' });
    k.logo(16, H - 56, 30, true, 'Tideway', 'Ferries & Trams');
  },
  respect(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#163a5c');
    k.rect(0, H - 70, 256, 70, '#0b2236');
    k.text('Our staff are', 16, 70, 28, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('here to help.', 16, 102, 28, '#4bf4ed', { f: DISPLAY, w: '800' });
    ['Verbal abuse, threats or assault', 'against our people will not be', 'tolerated. We will always support', 'prosecution.']
      .forEach((s, i) => k.text(s, 16, 150 + i * 18, 13, '#e6eef4', { w: '500' }));
    // A camera pictogram.
    k.round(26, 260, 70, 36, 5, '#ffd400'); k.rect(96, 270, 18, 16, '#ffd400'); k.rect(40, 296, 8, 22, '#ffd400');
    k.text('CCTV', 128, 286, 22, '#ffd400', { w: '800' });
    k.text('in operation', 128, 304, 12, '#ffd400', { w: '600' });
    k.text('Images are recorded for the safety', 16, 352, 11, '#c9d8e6', { w: '500' });
    k.text('and security of passengers and staff.', 16, 367, 11, '#c9d8e6', { w: '500' });
    k.logo(16, H - 52, 30, false, 'Tideway', 'Ferries & Trams');
  },

  // The station's older event bills, kept as one style among many.
  jazz(k) {
    const { ctx, H } = k, gold = '#ffe3a3', navy = '#101f37';
    k.rect(0, 0, 256, H, k.grad(0, 0, 210, H, ['#a71d3a', '#ec673d']));
    k.text('EAST BANK  /  DOCKSIDE', 17, 36, 14, gold, { max: 218 });
    k.text('JAZZ', 12, 116, 88, gold, { max: 229 });
    k.text('NIGHT  /  20:30', 18, 150, 22, gold, { max: 221 });
    k.disc(95, H * 0.63, 144, navy);
    for (let j = 0; j < 35; j++) k.ring(95, H * 0.63, 49 + j * 2.62, 1, j % 5 ? '#3a4457' : '#607287');
    k.disc(95, H * 0.63, 46, gold); k.disc(95, H * 0.63, 7, navy);
    ctx.save(); ctx.translate(220, 160); ctx.rotate(0.24);
    k.rect(-5, 0, 10, 194, gold); k.rect(-10, 177, 20, 43, '#fb6452'); k.disc(0, 0, 16, navy);
    ctx.restore();
    k.text('Fridays  ·  tickets £12', 16, H - 23, 19, gold, { max: 220 });
  },
  aurora(k) {
    const { ctx, H } = k, navy = '#101f37';
    k.rect(0, 0, 256, H, '#8fdacc');
    k.text('NORTH LIGHT  /  OVERNIGHT', 16, 34, 13, navy, { max: 218 });
    k.text('AURORA', 14, 108, 67, navy, { max: 224 });
    k.text('Northern crossing', 16, 138, 22, navy, { max: 223 });
    k.disc(159, 251, 72, '#eff8d2');
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = ['#539ba1', '#337688', '#244965', navy][i]; ctx.beginPath();
      for (let j = 0; j < 36; j++) ctx.lineTo(j * 8, 305 + i * 34 + 38 * Math.sin(j * 0.19 + 2 * i) + 12 * Math.sin(j * 1.6 + i * 1.4));
      ctx.lineTo(256, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    }
    k.text('Cabins from £49  ·  dep 22:20', 16, H - 26, 15, '#e5f4ef', { max: 222 });
  },
  palace(k) {
    const { H } = k, gold = '#ffe3a3', navy = '#101f37', coral = '#fb6452';
    k.rect(0, 0, 256, H, '#172745');
    k.text('OLD PORT  /  WINTER', 17, 37, 14, gold, { max: 216 });
    k.text('PALACE', 12, 113, 74, gold, { max: 233 });
    k.text('Evening gardens', 17, 146, 23, '#ffd8b3', { max: 219 });
    k.disc(128, 281, 95, coral);
    for (let i = -2; i <= 2; i++) {
      const x = 128 + 46 * i, h = 224 + Math.abs(i) * 36;
      k.rect(x - 19, h, 38, 242, navy);
      for (let j = 0; j < 5; j++) k.rect(x - 22 + j * 4, h - 4 - j * 6, 44 - j * 8, 7, navy);
      k.rect(x - 1, h - 56, 2, 35, gold);
      for (let j = 0; j < 3; j++) k.rect(x - 12 + j * 10, h + 10, 4, 15, gold);
    }
    for (let i = 0; i < 19; i++) k.rect(15 + (i * 37) % 106, 387 + i * 3, 37 + (17 * i) % 87, 1.6, i % 2 ? coral : gold);
    k.text('Garden pass £6  ·  Tram stop Palace', 19, H - 29, 15, gold, { max: 219 });
  },
  market(k) {
    const { H } = k;
    k.rect(0, 0, 256, H, '#0f5257');
    k.rect(0, 300, 256, 212, '#e9dfc7');
    k.disc(128, 300, 70, '#f2b544'); k.rect(40, 300, 176, 80, '#e9dfc7');
    for (let i = 0; i < 6; i++) k.rect(i * 44, 300, 22, 34, i % 2 ? '#e9dfc7' : '#c8423a');
    for (let i = 0; i < 4; i++) k.rect(30 + i * 52, 360, 38, 90, ['#c8423a', '#2e6f73', '#f2b544', '#0f5257'][i]);
    k.text('QUAY 1  /  EVERY SATURDAY', 17, 36, 13, '#f2b544', { max: 216 });
    k.text('HARBOUR', 14, 106, 50, '#f4ecd8', { max: 228 });
    k.text('MARKET', 14, 158, 50, '#f4ecd8', { max: 228 });
    k.text('Saturdays 08 - 14', 17, 196, 20, '#bfe3df', { max: 222 });
    k.text('FISH  /  BREAD  /  FLOWERS', 17, 486, 15, '#0f5257', { max: 222 });
  },
  // Departures for the island sailing, a 06 gate bill.
  ferry06(k) {
    const { H } = k, mint = '#4bf4ed', sand = '#ffbf56';
    k.rect(0, 0, 256, H, '#082631');
    k.logo(16, 14, 22);
    k.text('FERRY  ·  PIER', 16, 66, 15, mint, { w: '700', ls: 1 });
    k.text('06', 10, 176, 148, '#f3fffd', { f: DISPLAY, w: '800' });
    k.rect(16, 210, 221, 2, mint); k.rect(16, 337, 221, 2, mint);
    k.text('LUMEN', 17, 257, 40, '#ffffff', { f: DISPLAY, w: '800' }); k.text('ISLAND', 17, 307, 40, '#ffffff', { f: DISPLAY, w: '800' });
    k.text('19:50', 15, 418, 72, sand, { f: DISPLAY, w: '800' });
    k.text('BOARDING', 17, 464, 28, mint, { w: '800' });
    k.text('Then 21:10  ·  22:20', 17, H - 18, 13, '#cfe8e6', { w: '600' });
  },
  // The night tram's stopping pattern.
  nightRoute(k) {
    const { H } = k, rose = '#ff609d', sand = '#ffbf56';
    k.rect(0, 0, 256, H, '#143751');
    k.text('03', 15, 121, 110, rose, { f: DISPLAY, w: '800' });
    k.text('NIGHT LINE', 16, 168, 36, '#ffffff', { f: DISPLAY, w: '800', max: 225 });
    k.rect(29, 212, 7, 238, rose);
    ['Old Port', 'East Bank', 'Pier 06', 'Palace', 'Victoria', 'Junction'].forEach((place, i) => {
      const y = 205 + i * 47.5;
      k.rect(23, y, 18, 18, i === 2 ? sand : '#ffffff');
      k.text(place.toUpperCase(), 56, y + 18, 23, i === 2 ? sand : '#f2f2f2', { w: '700', max: 177 });
    });
    k.text('Every 15 min until 01:00', 16, H - 18, 13, '#cfe0ee', { w: '600' });
  },
};

export const POSTER_DESIGNS = Object.keys(designs);

// A lightbox's LEDs leave its middle brightest, falling to about 0.8 at the
// edges, with a faint band where each tube sits behind the diffuser.
function backlight(ctx, w, h) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.translate(w / 2, h / 2); ctx.scale(w / h, 1);
  const g = ctx.createRadialGradient(0, 0, h * 0.12, 0, 0, h * 0.62);
  g?.addColorStop?.(0, '#ffffff'); g?.addColorStop?.(0.6, '#e8e8e8'); g?.addColorStop?.(1, '#c8c8c8');
  if (g) { ctx.fillStyle = g; ctx.fillRect(-h / 2, -h / 2, h, h); }
  ctx.restore();
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 4; i++) {
    const x = w * (i + 0.5) / 4, band = ctx.createLinearGradient?.(x - w / 8, 0, x + w / 8, 0);
    band?.addColorStop?.(0, '#f2f2f2'); band?.addColorStop?.(0.5, '#ffffff'); band?.addColorStop?.(1, '#f2f2f2');
    if (band) { ctx.fillStyle = band; ctx.fillRect(x - w / 8, 0, w / 4, h); }
  }
  ctx.restore();
}

// Paint a design into the cell [x, y, w, h] of ctx's canvas.
export function drawPoster(ctx, photos, id, x, y, w, h, { lit = true } = {}) {
  const design = designs[id];
  if (!design) throw new Error('No poster design ' + id);
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
  ctx.scale(w / 256, w / 256);
  const H = Math.round(256 * h / w);
  ctx.fillStyle = '#20262c'; ctx.fillRect(0, 0, 256, H);
  design(kit(ctx, photos, H));
  ctx.restore();
  if (lit) { ctx.save(); ctx.translate(x, y); backlight(ctx, w, h); ctx.restore(); }
}

// --------------------------------------------------------- line and area maps

// The LINK 03 strip map, square. The ferry runs off the Pier 06 row only,
// as a dashed blue link to the ship at the panel's right.
export function drawLineMap(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 512, s / 512);
  const k = kit(ctx, null, 512), ink = '#071c30';
  k.rect(0, 0, 512, 512, '#1a222a');
  k.rect(15, 15, 482, 482, '#e8e8df');
  k.rect(15, 15, 482, 77, '#1f3c4a');
  k.text('LINK   /   03', 35, 72, 52, '#ecf0e8', { f: DISPLAY, w: '800' });
  k.text('NIGHT LINE', 336, 67, 26, '#fac0ce', { w: '700', max: 141 });
  k.rect(67, 135, 12, 310, '#b33f66');
  ['Old Port', 'East Bank', 'Pier 06', 'Palace', 'Victoria', 'Junction'].forEach((place, i) => {
    const yy = 136 + i * 62, ferry = i === 2;
    k.disc(73, yy, ferry ? 17 : 12, ferry ? '#ffffff' : '#fefcee');
    k.ring(73, yy, ferry ? 17 : 12, 5, '#263c49');
    k.text(place, 120, yy + 14, 39, ink, { w: '700', max: 160 });
    if (ferry) {
      // The ferry link leaves the Pier 06 name and ends inside the panel.
      k.line([[292, yy], [404, yy]], 6, '#1d5fa8', [12, 8]);
      k.text('Ferries', 296, yy - 10, 17, '#1d5fa8', { w: '800' });
      k.round(412, yy - 25, 62, 50, 8, '#1d5fa8');
      k.ship(421, yy - 24, 44, '#ffffff');
    }
  });
  k.text('Trams every 15 min until 01:00', 35, 484, 16, '#3d4b55', { w: '600' });
  ctx.restore();
}

// The wider network: tram lines and the ferry routes from the terminal.
export function drawNetworkMap(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 512, s / 512);
  const k = kit(ctx, null, 512);
  k.rect(0, 0, 512, 512, '#1a222a');
  k.rect(15, 15, 482, 482, '#f4f4ef');
  // Sea along the top, the coast running across.
  k.poly([[15, 15], [497, 15], [497, 150], [400, 170], [330, 150], [250, 182], [170, 160], [90, 176], [15, 160]], '#cfe3ea');
  k.rect(15, 15, 482, 62, '#1f3c4a');
  k.text('Tideway network', 30, 56, 34, '#ffffff', { f: DISPLAY, w: '800' });
  k.text('TRAMS & FERRIES', 480, 54, 14, '#9fd6e6', { a: 'right', w: '700', ls: 1 });
  // Ferry routes out from the terminal's pier.
  const pier = [250, 184];
  k.line([[250, 240], pier], 4, '#7d8a92', [4, 4]);
  for (const [tx, ty, name] of [[70, 126], [168, 112, 'Lumen Island'], [322, 114, 'Dune Pier'], [436, 130, 'North Light']].map(([x, y, n], i) => [x, y, n ?? 'Westport'])) {
    k.line([pier, [tx, ty]], 5, '#1d5fa8', [10, 7]);
    k.disc(tx, ty, 8, '#1d5fa8');
    k.text(name, tx, ty - 13, 15, '#123a5c', { a: 'center', w: '700' });
  }
  k.disc(250, 184, 7, '#1d5fa8');
  // Three tram lines.
  const lines = [
    ['#b33f66', [[40, 300], [140, 300], [200, 240], [300, 240], [360, 300], [470, 300]]],
    ['#1aa39a', [[40, 400], [180, 400], [250, 330], [250, 240]]],
    ['#e2a32a', [[90, 470], [170, 390], [330, 390], [420, 300], [420, 210]]],
  ];
  ctx.lineJoin = 'round';
  for (const [col, pts] of lines) k.line(pts, 12, col);
  for (const [col, pts] of lines) for (const [px, py] of [pts[0], pts.at(-1)]) {
    if (px === 250 && py === 240) continue;
    k.disc(px, py, 9, '#ffffff'); k.ring(px, py, 9, 4, col);
  }
  for (const [px, py] of [[140, 300], [360, 300], [420, 300]]) { k.disc(px, py, 7, '#ffffff'); k.ring(px, py, 7, 3.5, '#1f2b33'); }
  k.disc(250, 240, 15, '#ffffff'); k.ring(250, 240, 15, 6, '#071c30');
  k.round(98, 196, 134, 28, 6, '#071c30');
  k.text('Tideway Terminal', 165, 216, 14, '#ffffff', { a: 'center', w: '800', max: 122 });
  for (const [px, py, name, a] of [[40, 324, 'Old Port', 'left'], [140, 324, 'East Bank', 'left'], [356, 324, 'Palace', 'right'],
    [428, 290, 'Victoria', 'left'], [480, 324, 'Junction', 'right'], [40, 424, 'Harbour Jn', 'left'], [104, 480, 'Westgate', 'left'],
    [410, 204, 'Castle Hill', 'right']]) {
    k.text(name, px, py, 15, '#1f2b33', { a, w: '700' });
  }
  // Key.
  [['#b33f66', '03 Night Line'], ['#1aa39a', '01 Harbour'], ['#e2a32a', '02 City Line'], ['#1d5fa8', 'Ferries']].forEach(([col, name], i) => {
    const kx = 262 + (i % 2) * 120, ky = 446 + Math.floor(i / 2) * 26;
    if (i === 3) k.line([[kx, ky], [kx + 22, ky]], 5, col, [7, 5]); else k.line([[kx, ky], [kx + 22, ky]], 8, col);
    k.text(name, kx + 28, ky + 5, 13, '#1f2b33', { w: '600' });
  });
  ctx.restore();
}

// The quay totem's local map, heads-up for someone facing west from the
// walkway: west is up and the sea is to the right. Streets, the terminal's
// footprint (drawn about twice true size so it reads), the reader's
// position and the 5 and 10 minute walking rings, 400 m and 800 m at
// 0.25 px a metre.
export function drawAreaMap(ctx, x, y, w, h) {
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 300, h / 500);
  const k = kit(ctx, null, 500);
  const top = 62, bottom = 448, P = [212, 240];
  const label = (s, lx, ly, rot = 0, col = '#5f5a4e', size = 8) => {
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(rot); k.text(s, 0, 0, size, col, { a: 'center', w: '700', ls: 0.6 }); ctx.restore();
  };
  ctx.save(); ctx.beginPath(); ctx.rect(0, top, 300, bottom - top); ctx.clip();
  k.rect(0, top, 300, bottom - top, '#e9e5d8');
  // Sea and harbour, east of the quay wall.
  k.poly([[236, top], [300, top], [300, bottom], [252, bottom], [240, 404], [226, 352], [220, 300], [220, 186], [226, 132], [234, 96]], '#b9d4e0');
  // Breakwater and quays.
  k.poly([[300, 118], [258, 128], [254, 122], [300, 110]], '#d6d0bf');
  k.poly([[300, 380], [262, 372], [258, 380], [300, 388]], '#d6d0bf');
  k.rect(226, 122, 30, 10, '#d6d0bf');
  // Parks.
  k.round(46, 112, 56, 42, 3, '#cbdcb2'); k.round(102, 330, 54, 56, 3, '#cbdcb2');
  // City blocks between the streets.
  const cols = [0, 34, 70, 108, 160], rows = [top, 100, 154, 206, 288, 330, 392, bottom];
  for (let i = 0; i < cols.length - 1; i++) for (let j = 0; j < rows.length - 1; j++) {
    const bx = cols[i] + 4, by = rows[j] + 4, bw = cols[i + 1] - cols[i] - 8, bh = rows[j + 1] - rows[j] - 8;
    if (bw > 6 && bh > 6) k.round(bx, by, bw, bh, 2, (i * 3 + j) % 4 ? '#d9d2c1' : '#d3cbb8');
  }
  k.round(46, 112, 56, 42, 3, '#cbdcb2'); k.round(112, 334, 40, 54, 3, '#cbdcb2');
  // Streets, then the waterfront promenade and the quay apron.
  ctx.lineCap = 'butt';
  for (const c of cols.slice(1, -1)) k.line([[c, top], [c, bottom]], 6, '#ffffff');
  for (const r of rows.slice(1, -1)) k.line([[0, r], [160, r]], 6, '#ffffff');
  k.line([[160, top], [160, bottom]], 10, '#fff4cf');
  k.poly([[214, top], [234, top], [226, 132], [220, 186], [208, 186], [210, 132]], '#f3ecd8');
  k.poly([[208, 294], [220, 294], [222, 352], [234, 404], [246, bottom], [228, bottom], [214, 404]], '#f3ecd8');
  // The terminal: forecourt, hall and lobbies, with the quay apron.
  k.rect(166, 190, 54, 104, '#cfc9b8');
  k.round(172, 198, 36, 88, 3, '#1f6e74');
  k.rect(176, 214, 28, 56, '#2b858b');
  k.rect(208, 198, 12, 88, '#e6e0cc');
  label('TIDEWAY TERMINAL', 190, 244, -Math.PI / 2, '#ffffff', 8.5);
  // Pier 06 and the ferry at its berth.
  k.rect(220, 262, 30, 7, '#d6d0bf');
  k.round(226, 271, 44, 13, 6, '#ffffff'); k.round(234, 274, 26, 7, 3, '#1f4a5c');
  // The tram along Quay Street, with its stops.
  k.line([[160, top], [160, bottom]], 3.5, '#b33f66');
  for (const ty of [100, 246, 392]) { k.disc(160, ty, 5, '#ffffff'); k.ring(160, ty, 5, 2, '#b33f66'); }
  // Walking rings centred on the reader.
  for (const [r, txt, a] of [[100, '5 min', -1.9], [200, '10 min', 2.75]]) {
    ctx.setLineDash?.([5, 3]); k.ring(P[0], P[1], r, 2, '#1d5fa8'); ctx.setLineDash?.([]);
    const lx = P[0] + r * Math.cos(a), ly = P[1] + r * Math.sin(a);
    k.round(lx - 22, ly - 8, 44, 15, 7, '#1d5fa8');
    k.text(txt, lx, ly + 3, 8.5, '#ffffff', { a: 'center', w: '800' });
  }
  // Street names, then places.
  label('QUAY STREET', 152, 312, -Math.PI / 2); label('CHAPEL ROW', 108 - 8, 182, -Math.PI / 2);
  label('DOCK LANE', 70 - 8, 250, -Math.PI / 2); label('VICTORIA ST', 34 - 8, 360, -Math.PI / 2);
  label('OLD PORT ROW', 56, 100 - 5); label('HARBOUR ROAD', 54, 206 - 5); label('MARINE PARADE', 54, 288 - 5);
  label('PALACE ROAD', 54, 392 - 5); label('THE QUAY', 216, 160, -Math.PI / 2 + 0.1, '#7a6a3a');
  label('HARBOUR', 268, 172, 0, '#4f7f94', 9); label('PIER 06', 250, 300, 0, '#1f4a5c');
  const poi = (px, py, glyph, col, name, a = 'left') => {
    k.disc(px, py, 6.5, col); k.text(glyph, px, py + 3.2, 8, '#ffffff', { a: 'center', w: '800' });
    k.round(a === 'left' ? px + 8 : px - 8 - name.length * 4.3, py - 6, name.length * 4.3 + 2, 11, 2, 'rgba(233,229,216,0.85)');
    k.text(name, a === 'left' ? px + 9 : px - 9, py + 3, 8, '#2b2a26', { a, w: '700' });
  };
  poi(58, 132, 'P', '#2e7d32', 'Harbour Park'); poi(118, 362, 'P', '#2e7d32', 'Palace Gdns');
  poi(44, 178, 'M', '#7a3a8a', 'Maritime Museum'); poi(88, 310, 'H', '#c62828', 'Health Ctr');
  poi(232, 140, '£', '#3b5998', 'Market', 'left'); poi(20, 420, 'T', '#6d4c41', 'Theatre');
  for (const [ty, name] of [[100, 'Old Port'], [246, 'Pier 06'], [392, 'Palace']]) {
    k.round(124, ty - 13, 30, 9, 2, 'rgba(233,229,216,0.9)');
    k.text(name, 152, ty - 6, 7.5, '#b33f66', { a: 'right', w: '800' });
  }
  // You are here.
  k.disc(P[0], P[1], 12, 'rgba(227,38,28,0.25)');
  k.disc(P[0], P[1], 6.5, '#e3261c'); k.ring(P[0], P[1], 6.5, 2.5, '#ffffff');
  k.round(P[0] + 4, P[1] - 30, 66, 16, 3, '#e3261c');
  k.poly([[P[0] + 6, P[1] - 15], [P[0] + 13, P[1] - 15], [P[0] + 4, P[1] - 7]], '#e3261c');
  k.text('You are here', P[0] + 37, P[1] - 18.5, 9, '#ffffff', { a: 'center', w: '800' });
  ctx.restore();
  // Title band with the north arrow pointing up the map (west is up, so
  // north points to the left), and the key below.
  k.rect(0, 0, 300, top, '#0f3a42');
  k.round(12, 12, 38, 38, 6, '#ffffff');
  k.text('i', 31, 44, 32, '#0f3a42', { a: 'center', f: SERIF, w: '700' });
  k.text('Tideway Terminal', 60, 32, 17, '#ffffff', { f: DISPLAY, w: '800' });
  k.text('The Quay  ·  local area', 60, 50, 11, '#bfe9e4', { w: '600' });
  const ax = 276, ay = 32;
  k.poly([[ax - 15, ay], [ax + 7, ay - 8], [ax + 3, ay], [ax + 7, ay + 8]], '#ffffff');
  k.text('N', ax - 22, ay + 4, 10, '#ffffff', { a: 'center', w: '800' });
  k.rect(0, bottom, 300, 500 - bottom, '#f2efe6');
  k.rect(0, bottom, 300, 1.5, '#0f3a42');
  k.rect(14, bottom + 14, 50, 4, '#2b2a26'); k.rect(14, bottom + 14, 25, 4, '#ffffff');
  ctx.strokeStyle = '#2b2a26'; ctx.lineWidth = 1; ctx.strokeRect(14, bottom + 14, 50, 4);
  k.text('200 m', 70, bottom + 19, 8.5, '#2b2a26', { w: '700' });
  k.line([[118, bottom + 16], [140, bottom + 16]], 3.5, '#b33f66');
  k.text('Tram 03', 145, bottom + 19, 8.5, '#2b2a26', { w: '700' });
  ctx.setLineDash?.([5, 3]); k.line([[202, bottom + 16], [222, bottom + 16]], 2, '#1d5fa8'); ctx.setLineDash?.([]);
  k.text('Walk time', 228, bottom + 19, 8.5, '#2b2a26', { w: '700' });
  k.text('This map faces the way you are looking.', 14, bottom + 38, 8.5, '#5a564c', { w: '600' });
  ctx.restore();
}

// ------------------------------------------------------- ticket machine UI

const flag = (k, x, y, w, h, kind) => {
  const r = (fx, fy, fw, fh, col) => k.rect(x + fx * w, y + fy * h, fw * w, fh * h, col);
  if (kind === 'uk') {
    r(0, 0, 1, 1, '#1d3f8f');
    k.line([[x, y], [x + w, y + h]], h * 0.22, '#ffffff'); k.line([[x + w, y], [x, y + h]], h * 0.22, '#ffffff');
    r(0.42, 0, 0.16, 1, '#ffffff'); r(0, 0.38, 1, 0.24, '#ffffff');
    r(0.45, 0, 0.1, 1, '#cf2431'); r(0, 0.42, 1, 0.16, '#cf2431');
  } else if (kind === 'fr') { r(0, 0, 0.34, 1, '#1d3f8f'); r(0.34, 0, 0.33, 1, '#ffffff'); r(0.67, 0, 0.33, 1, '#d52b35'); }
  else if (kind === 'de') { r(0, 0, 1, 0.34, '#111111'); r(0, 0.34, 1, 0.33, '#d52b1e'); r(0, 0.67, 1, 0.33, '#ffcc00'); }
  else if (kind === 'es') { r(0, 0, 1, 0.25, '#c8102e'); r(0, 0.25, 1, 0.5, '#ffc400'); r(0, 0.75, 1, 0.25, '#c8102e'); }
  else if (kind === 'pl') { r(0, 0, 1, 0.5, '#ffffff'); r(0, 0.5, 1, 0.5, '#dc143c'); }
  else if (kind === 'cy') { r(0, 0, 1, 0.5, '#ffffff'); r(0, 0.5, 1, 0.5, '#00ad36'); k.disc(x + w / 2, y + h / 2, h * 0.28, '#d30731'); }
};

// The touch screen's ticket menu, in a 280 x 203 frame scaled to w x h.
export function drawTicketScreen(ctx, x, y, w, h, { time = '19:42' } = {}) {
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 280, h / 203);
  ctx.beginPath(); ctx.rect(0, 0, 280, 203); ctx.clip();
  const k = kit(ctx, null, 203);
  k.rect(0, 0, 280, 203, k.grad(0, 0, 0, 203, ['#0f3352', '#0a2034']));
  k.rect(0, 0, 280, 28, '#071c30');
  k.round(7, 5, 18, 18, 3, '#4bf4ed');
  k.text('T', 16, 20, 15, '#071c30', { a: 'center', f: DISPLAY, w: '800' });
  k.text('Tideway', 31, 15, 10, '#ffffff', { f: DISPLAY, w: '700' });
  k.text('Tickets', 31, 24, 7, '#9fd6e6', { w: '600' });
  ['uk', 'cy', 'fr', 'de', 'es', 'pl'].forEach((f, i) => {
    k.rect(118 + i * 21 - 1, 8, 18, 12, '#2a4a66');
    flag(k, 118 + i * 21, 9, 16, 10, f);
  });
  ctx.strokeStyle = '#4bf4ed'; ctx.lineWidth = 1.5; ctx.strokeRect(117, 7.5, 19, 13);
  k.text(time, 272, 19, 10, '#ffc046', { a: 'right', w: '700' });
  k.text('Choose your ticket', 10, 46, 13, '#ffffff', { w: '700' });
  k.text('Pier 06 · city tram zone', 270, 46, 8, '#9fd6e6', { a: 'right', w: '600' });
  const buttons = [['Single', '£2.50', 'One journey'], ['Return', '£4.00', 'Back today'],
    ['Day ticket', '£6.50', 'Trams all day'], ['Ferry + tram', '£8.50', 'Best value']];
  buttons.forEach(([name, price, note], i) => {
    const bx = 8 + (i % 2) * 136, by = 56 + Math.floor(i / 2) * 58, hi = i === 3;
    k.round(bx, by, 128, 52, 6, hi ? '#4bf4ed' : '#e9f1f6');
    k.round(bx, by, 6, 52, 3, hi ? '#071c30' : '#1aa39a');
    const ink = '#071c30';
    k.text(name, bx + 14, by + 20, 14, ink, { w: '800', max: 108 });
    k.text(note, bx + 14, by + 42, 8, hi ? '#0b3a44' : '#4a6070', { w: '600', max: 58 });
    k.text(price, bx + 121, by + 44, 18, ink, { a: 'right', f: DISPLAY, w: '800' });
  });
  k.text('Other tickets & railcards  ›', 10, 186, 8, '#9fd6e6', { w: '600' });
  k.round(150, 172, 122, 24, 12, '#1d6b3d');
  k.contactless(170, 184, 9, '#ffffff');
  k.text('Tap card here  →', 182, 188, 9.5, '#ffffff', { w: '800' });
  // Pixel lattice and a faint reflection on the glass.
  for (let j = 0; j < 203; j += 2) k.rect(0, j, 280, 0.5, 'rgba(0,0,0,0.08)');
  k.rect(0, 0, 280, 203, k.grad(0, 0, 280, 120, ['rgba(255,255,255,0)', 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0)']));
  ctx.restore();
}

// The PIN pad's printed key legends, 4 columns by 4 rows, in a 120 x 100
// frame. Key centres: columns at 15 + 30i, rows at 12.5 + 25j.
export function drawKeypad(ctx, x, y, w, h) {
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 120, h / 100);
  const k = kit(ctx, null, 100);
  k.rect(0, 0, 120, 100, '#16191c');
  const keys = ['1', '2', '3', 'C', '4', '5', '6', '<', '7', '8', '9', 'OK', '*', '0', '#', ''];
  const fn = { C: '#c62828', '<': '#f2c230', OK: '#2e8b4a' };
  keys.forEach((s, i) => {
    const cx = 15 + (i % 4) * 30, cy = 12.5 + Math.floor(i / 4) * 25;
    k.round(cx - 13, cy - 10.5, 26, 21, 3, fn[s] ?? '#c9ced2');
    k.rect(cx - 13, cy + 7.5, 26, 3, 'rgba(0,0,0,0.25)');
    if (s) k.text(s, cx, cy + 5, s.length > 1 ? 9 : 13, fn[s] && s !== '<' ? '#ffffff' : '#111', { a: 'center', w: '800' });
  });
  ctx.restore();
}

// The card reader's face: the contactless mark, its four status lamps and
// the chip slot below, in a 100 x 130 frame.
export function drawReader(ctx, x, y, w, h) {
  ctx.save(); ctx.translate(x, y); ctx.scale(w / 100, h / 130);
  const k = kit(ctx, null, 130);
  k.rect(0, 0, 100, 130, '#101214');
  k.round(6, 6, 88, 80, 8, '#1c2226');
  k.contactless(56, 46, 30, '#e9f1f6');
  for (let i = 0; i < 4; i++) k.disc(26 + i * 16, 18, 3.5, i === 0 ? '#3cff6a' : '#2d3a33');
  k.text('TAP', 50, 80, 12, '#4bf4ed', { a: 'center', w: '800' });
  k.round(16, 98, 68, 12, 3, '#050607');
  k.text('INSERT CARD', 50, 124, 8, '#9aa3a8', { a: 'center', w: '700' });
  ctx.restore();
}

// ------------------------------------------------------- glass manifestation

// Approved Document K (2013), para 7.4 and Diagram 7.2: full-height glass
// in doors and screens is marked at two levels, 850-1000 mm and 1400-
// 1600 mm above the floor, with a logo at least 150 mm high (repeated
// along a screen) or a band of broken lines at least 50 mm high. Tideway
// uses frosted film: a row of 163 mm wave logos centred at 1.5 m and a
// broken line of 57 mm dashes centred at 925 mm, on both faces. One
// material and one merged mesh for the whole level.
let markTexture;
function marksAtlas() {
  if (markTexture) return markTexture;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d');
  x.clearRect?.(0, 0, 512, 128);
  // Logo, 128 x 128 at the left: a wave under a T in a rounded square that
  // fills 116 of the 128 px (163 mm on its 180 mm quad).
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect?.(6, 6, 116, 116, 18); x.fill();
  x.globalCompositeOperation = 'destination-out';
  x.fillRect(37, 28, 54, 15); x.fillRect(56, 28, 16, 50);
  x.lineWidth = 10; x.strokeStyle = '#000'; x.beginPath();
  for (let i = 0; i <= 40; i++) { const u = 24 + i * 2; x.lineTo(u, 96 + 6 * Math.sin(i * 0.42)); }
  x.stroke();
  x.globalCompositeOperation = 'source-over';
  // Dashes, 384 x 32 at the right, tiling across its width: two per tile,
  // 26 of the 32 px high (57 mm on the 70 mm band) and 117 mm long.
  for (let i = 0; i < 2; i++) { x.beginPath(); x.roundRect?.(128 + i * 192 + 21, 3, 150, 26, 4); x.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return (markTexture = t);
}

export function glassMarks(level) {
  const parts = [];
  // A quad across the glass, local x along it, y up, z out of the face.
  // The back copy is turned round, so it reads the right way from behind.
  const quad = (m, x0, x1, y0, y1, z, [u0, v0, u1, v1], back) => {
    const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    if (back) g.rotateY(Math.PI);
    parts.push(g.translate((x0 + x1) / 2, (y0 + y1) / 2, z).applyMatrix4(m));
  };
  const LOGO = [0, 0, 0.25, 1], DASH = [0.25, 0.75, 1, 1];
  return {
    // A pane w wide centred at local x cx, its faces at z0 +- t, its floor
    // at local y floor. skip: [from, to] ranges in x left clear (mullions,
    // cases).
    pane(m, cx, w, { t = 0.003, z: z0 = 0, floor = 0, logos = true, skip = [] } = {}) {
      const a = cx - w / 2 + 0.04, b = cx + w / 2 - 0.04;
      const clear = (x0, x1) => !skip.some(([p, q]) => x1 > p && x0 < q);
      for (const side of [1, -1]) {
        const z = z0 + side * t, back = side < 0;
        // Broken line (ADK 7.4c, 50 mm or more): 0.32 m tiles of two
        // 117 x 57 mm dashes, centred at 925 mm (7.4a: 850 to 1000 mm).
        for (let x = a; x < b - 0.02; x += 0.32) {
          const e = Math.min(b, x + 0.32);
          if (!clear(x, e)) continue;
          const f = (e - x) / 0.32;
          quad(m, x, e, floor + 0.89, floor + 0.96, z, [DASH[0], DASH[1], DASH[0] + (DASH[2] - DASH[0]) * f, DASH[3]], back);
        }
        if (!logos) continue;
        // Logos (7.4c, 150 mm or more, repeated): 163 mm on a 180 mm quad,
        // centred at 1.5 m (7.4a: 1400 to 1600 mm), every 0.5 m or so.
        const n = Math.max(1, Math.floor((b - a) / 0.5));
        for (let i = 0; i < n; i++) {
          const u = a + (b - a) * (i + 0.5) / n;
          if (!clear(u - 0.09, u + 0.09)) continue;
          quad(m, u - 0.09, u + 0.09, floor + 1.41, floor + 1.59, z, LOGO, back);
        }
      }
    },
    finish() {
      if (!parts.length) return;
      const m = new THREE.MeshStandardMaterial({ name: 'tideway-manifestation', color: 0xe9eef0, map: marksAtlas(),
        transparent: true, opacity: 0.72, depthWrite: false, roughness: 0.55, metalness: 0,
        emissive: 0x9aa6ad, emissiveIntensity: 0.2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      m.userData.noUnify = true;
      const mesh = new THREE.Mesh(mergeGeometries(parts), m);
      mesh.name = 'tideway-manifestation';
      // After the level's glass (renderOrder 3), which would otherwise wash
      // over the film: the marks write no depth.
      mesh.renderOrder = 4;
      mesh.matrixAutoUpdate = false;
      level.group.add(mesh);
    },
  };
}

// One shared instance per level, finished by the map's last builder.
const levelMarks = new WeakMap();
export function marksFor(level) {
  if (!levelMarks.has(level)) levelMarks.set(level, glassMarks(level));
  return levelMarks.get(level);
}
