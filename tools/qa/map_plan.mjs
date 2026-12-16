import { MAPS } from '../../src/world/Maps.js';

const ink = '#0c171e', white = '#eff5f4', muted = '#acc2cc';
const colors = ['#65e9dc', '#b9adff', '#ffd171', '#ff8b92'];

export function drawPlan(game, triangles, lanes, crossover, sites) {
  // Same projection as the in-game overlay, with a four-metre grid
  // anchored at the origin. North is negative Z.
  const { name, district, color, planScale: scale = 16 } = MAPS[game.mapId];
  const x = p => +(768 + scale * p.x).toFixed(1);
  const y = p => +(592 + scale * p.z).toFixed(1);
  const points = path => 'M' + path.map(p => x(p) + ',' + y(p)).join(' ');
  const grid = 4 * scale;
  const { spawns, footSurfaces } = game.level;
  const lines = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1536 1200" width="1536" height="1200" font-family="DejaVu Sans, sans-serif" role="img" aria-labelledby="title desc">',
    '<title id="title">' + name + ' · Ironline</title>',
    '<desc id="desc">North faces up. Colored routes connect opposing starts. Elevated routes have diagonal hatching. Gold circles mark potential control sites.</desc>',
    '<defs>',
    `<pattern id="grid" x="${768 % grid}" y="${592 % grid}" width="${grid}" height="${grid}" patternUnits="userSpaceOnUse"><path d="M0 ${grid}V0H${grid}" fill="none" stroke="#a9d2e8" opacity=".18"/></pattern>`,
    '<pattern id="upper" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10L10 0" stroke="#bbe3f5" stroke-width="2" opacity=".32"/></pattern>',
    '</defs>',
  ];
  const add = s => lines.push(s);
  const label = (x, y, string, size, fill = white, weight = 600, anchor = 'start') =>
    add(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${string}</text>`);
  const path = (d, fill, stroke = 'none', width = 1) =>
    add(`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"/>`);
  const circle = (x, y, r, fill, stroke = ink, width = 2) =>
    add(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`);
  const diamond = (x, y) => path(`M${x} ${y - 14}l14 14 -14 14 -14 -14Z`, 'none', white, 2.5);
  const marker = (x, y, index) => {
    circle(x, y, 17, colors[index], ink, 3);
    label(x, y + 7, 'ABCD'[index], 20, ink, 700, 'middle');
  };

  add(`<rect width="1536" height="1200" fill="${ink}"/>`);
  const floors = [[], []];
  for (const triangle of triangles) {
    const raised = triangle.reduce((n, p) => n + p.y, 0) > 3 * 0.8;
    floors[+raised].push(points(triangle) + 'Z');
  }
  const ground = floors[0].join(''), elevated = floors[1].join('');
  path(ground, '#344d59');
  path(elevated, '#517588');
  path(elevated, 'url(#upper)');
  add('<rect x="64" y="80" width="1408" height="1024" fill="url(#grid)" stroke="#46616e"/>');
  for (const s of footSurfaces) {
    const rungs = Array.from({ length: 8 }, (_, i) => `M-12 ${(s.run * (i + 0.5) * scale / 8).toFixed(1)}h24`).join('');
    add(`<g transform="translate(${x(s)} ${y(s)}) rotate(${(-Math.atan2(s.dx, s.dz) * 180 / Math.PI).toFixed(1)})">`);
    path(rungs, 'none', '#b5d8e5', 2.5);
    add('</g>');
  }
  for (const { center, radius } of sites) {
    add(`<circle cx="${x(center)}" cy="${y(center)}" r="${radius * scale}" fill="none" stroke="#ffd46e" stroke-opacity=".72" stroke-width="3" stroke-dasharray="9 6"/>`);
  }
  add(`<path d="${points(crossover)}" fill="none" stroke="${white}" stroke-width="4" stroke-dasharray="9 5"/>`);
  for (const [i, lane] of lanes.entries()) {
    const d = points(lane.path);
    path(d, 'none', ink, 10);
    path(d, 'none', colors[i], 5);
  }
  for (const [i, lane] of lanes.entries()) marker(x(lane.mid), y(lane.mid), i);
  for (const { pos } of spawns.ffa) diamond(x(pos), y(pos));
  const teamColors = ['#6aaaff', '#ff6b66'];
  for (const [side, color] of teamColors.entries()) {
    for (const { pos } of spawns[side]) circle(x(pos), y(pos), 8, color);
  }

  // Header and legend stay outside the drawing area.
  path('M64 22v38', 'none', color, 6);
  label(82, 53, name.toUpperCase(), 36);
  label(316, 50, district.toUpperCase(), 19, muted, 500);
  add(`<path d="M510 43h38" stroke="${white}" stroke-width="4" stroke-dasharray="9 5"/>`);
  label(560, 50, 'Link', 18);
  circle(626, 43, 9, teamColors[0]);
  circle(650, 43, 9, teamColors[1]);
  label(669, 50, 'Teams', 18);
  diamond(786, 43);
  label(810, 50, 'FFA', 18);
  circle(892, 43, 12, 'none', '#ffd46e', 3);
  label(914, 50, 'Control', 18);
  path('M1028 30h26v26h-26Z', '#517588');
  path('M1028 30h26v26h-26Z', 'url(#upper)');
  label(1066, 50, 'Raised', 18);
  path(`M${1280 - scale * 5} 48v8h${scale * 10}v-8M1280 56v-6`, 'none', white, 2);
  label(1280, 40, '10 m', 17, white, 600, 'middle');
  path('M1416 58l12 -34 12 34 -12 -7Z', color);
  label(1450, 49, 'N', 21);
  const step = 1408 / lanes.length;
  for (const [i, lane] of lanes.entries()) {
    const offset = Math.round(88 + i * step);
    marker(offset, 1150, i);
    label(offset + 31, 1157, lane.name, 21);
    label(Math.round(49 + (i + 1) * step), 1157, lane.metres.toFixed(1) + ' m', 18, muted, 500, 'end');
  }
  add('</svg>');
  return lines.join('\n') + '\n';
}
