import test from 'node:test';
import assert from 'node:assert/strict';
import { canvasDocument, loadMap } from './depot_fixture.mjs';
import { GlassBreak } from '../../src/world/GlassBreak.js';
import { arrivals, bulletin, cafeCloses, cafeHours, cafeOpens, junctionCallingAt, nightLine, pierService, sailings, stationAngles,
  luggage, stops, tramFares, vesselDrums, vesselLabel, vesselName } from '../../src/world/maps/TidewayService.js';
import { counters, operatorDoor, parkedStools, ticketDesk, worktop } from '../../src/world/maps/TidewayKiosks.js';
import { drawLineMap, drawPoster, drawTicketScreen } from '../../src/world/maps/TidewayArtwork.js';
import { keycaps, terminalPrint } from '../../src/world/maps/TidewayStationery.js';

const minutes = s => {
  assert.match(s, /^\d\d:[0-5]\d$/);
  return +s.slice(0,2)*60 + +s.slice(3);
};

test('Tideway at the bulletin time has one delayed ferry on pier 06 and another berth free for the first incoming ship', () => {
  const now = minutes(bulletin);
  const [time, place, ship, gate, status] = pierService;
  assert.equal(ship, vesselName);
  assert.equal(gate, '06');
  assert.match(status, /^Delayed /);
  const revised = minutes(status.slice(-5));
  assert(now < minutes(time) && minutes(time) < revised);
  const landed = arrivals.filter(([t, , , p]) => p === gate && minutes(t) <= now).at(-1);
  assert.equal(landed[2], ship);
  assert.equal(landed[1], place);
  const incoming = arrivals.find(([t, , , p]) => p === gate && minutes(t) > now);
  assert(minutes(incoming[0]) > revised);
  const onward = sailings.find(([, , vessel]) => vessel === incoming[2]);
  assert.equal(onward[3], gate);
  assert(minutes(onward[0]) > minutes(incoming[0]));
  for (const [, place, name] of sailings) {
    assert(vesselLabel(name).length <= vesselDrums, name);
    assert(place.length <= 12, place);
  }
  assert.equal(arrivals.filter(([, , name]) => name === ship).length, 1);
});

test('The moving hands start on the displayed bulletin and turn at clock rates across the hour', () => {
  const now = minutes(bulletin);
  const phase = (a, b) => Math.abs(Math.sin((a - b) / 2));
  for (const t of [0, .5, 1, 59, 60, 1801, 2879, 2880, 2900]) {
    const [s,m,h] = stationAngles(t);
    assert(phase(s, Math.floor(t) * Math.PI / 30) < 1e-10);
    assert(phase(m, (now + t/60) * Math.PI / 30) < 1e-10);
    assert(phase(h, (now + t/60) * Math.PI / 360) < 1e-10);
  }
});

test('The terminal map and ticket machine advertise the same service, fares and stops as the platform', () => {
  const c = canvasDocument().createElement('canvas').getContext('2d'), text = [];
  c.fillText = str => text.push(str);
  drawLineMap(c, 0, 0, 512);
  let last = -1;
  for (const stop of stops) {
    const index = text.indexOf(stop, last + 1);
    assert(index > last, stop);
    last = index;
  }
  assert.equal(junctionCallingAt, 'Palace · Victoria');
  const departure = nightLine[0];
  assert.equal(departure[1], stops.at(-1));
  assert.equal(departure[4], 'Boarding');
  assert(minutes(departure[0]) > minutes(bulletin));
  for (const [i,row] of nightLine.entries()) {
    assert.equal(row[1], i%2 ? stops[0] : stops.at(-1));
    if (i >= 2) {
      assert.equal(row[3], nightLine[i - 2][3]);
      assert.equal(minutes(row[0]) - minutes(nightLine[i - 2][0]), 15);
    }
  }
  text.length = 0;
  drawTicketScreen(c, 0, 0, 352, 256);
  for (const [label, price] of tramFares) assert(text.includes(label) && text.includes(price));
});

test('The café poster advertises the actual opening hours and the counter is closed at the bulletin time', () => {
  const c = canvasDocument().createElement('canvas').getContext('2d'), text = [];
  c.fillText = str => text.push(str);
  drawPoster(c, null, 'moonCafe', 0, 0, 256, 512);
  assert(text.some(t => t.includes(cafeHours)));
  assert.equal(cafeHours, cafeOpens + ' – ' + cafeCloses);
  assert(minutes(cafeOpens) < minutes(cafeCloses) && minutes(cafeCloses) < minutes(bulletin));
});

test('The speaker, tape and printed notices leave with their own ticket pane and survive a round reset', async t => {
  const game = await loadMap('tideway');
  t.after(() => game.physics.world.free());
  const glass = new GlassBreak(game);
  const booth = counters.find(b => b.desks.length === 3);
  const paneAt = x => glass.panes.find(p => Math.abs(p.c.x-x) < .01 && Math.abs(p.c.z-booth.glass) < .01);
  const pane = paneAt(booth.x), next = paneAt(booth.desks[0]);
  assert.equal(pane.type, 'laminated');
  assert(Math.abs(pane.c.y - (1.327 + 2.2)/2) < .001);
  const geometry = p => p.attached.filter(s => s.mesh.material.userData.glassAttach)
    .map(({attr,verts}) => Array.from(verts, i => [attr.getX(i), attr.getY(i), attr.getZ(i)]));
  const before = geometry(pane), adjacent = geometry(next);
  assert.equal(before.length, 11, 'two discs, two bezels, two labels, a closure sheet and four pieces of tape');
  assert(adjacent.length > 0);
  const collapsed = points => points.every(v => v.every((n,i) => points[0][i] === n));
  assert(!before.some(collapsed));
  glass.shatter(pane);
  assert(geometry(pane).every(collapsed));
  assert.deepEqual(geometry(next), adjacent);
  glass.reset();
  assert.deepEqual(geometry(pane), before);
  await t.test('each broken timetable door leaves the opaque cabinet between it and the other door', () => {
    const doors = glass.panes.filter(p => p.material.name.startsWith('tideway-glass-notice'));
    assert.equal(doors.length, 2);
    const x = (doors[0].c.x + doors[1].c.x) / 2;
    const probe=doors[0].c.clone().setX(x-.09).setY(doors[0].c.y-1.14);
    const across=probe.clone().set(1,0,0);
    assert.equal(game.physics.raycast(probe,across,.14),null);
    for (const s of [-1,1]) {
      const hit=game.physics.raycast(probe.clone().setZ(probe.z+s*.48),across,.14);
      assert.equal(hit?.data.surface,'metal');
      assert.ok(Math.abs(hit.distance-.07)<.0002);
    }
    for (const door of doors) {
      assert.equal(door.type, 'thin');
      glass.shatter(door);
      const dir = door.n.clone().set(Math.sign(x - door.c.x), 0, 0);
      const near = door.c.clone().addScaledVector(dir, -.004);
      const hit = game.physics.raycast(near, dir, .25);
      assert.equal(hit?.data.surface, 'metal');
      assert.ok(Math.abs(hit.distance - .0165) < .0002);
      assert.ok(!game.physics.lineOfSight(near, near.clone().addScaledVector(dir,.18)));
      assert.equal(doors.filter(d => d.broken).length,1);
      glass.reset();
    }
  });
});

test('Staff entries open onto the service well, with a clear route behind the parked stools', () => {
  for (const booth of counters) {
    const { depth, z, face, bay, desks, veneer } = booth;
    const { middle, width } = operatorDoor(booth);
    const { deep, core, inside } = worktop(booth);
    const rear = z - face * depth/2;
    const lining = veneer ? 0.05 : 0.36;
    assert(width - 0.036 >= (veneer ? 0.65 : 0.84));
    assert((middle - rear)*face - width/2 >= lining - 1e-9);
    assert((inside - middle)*face >= width/2);
    for (const [x, seat] of parkedStools(booth)) {
      const offset = Math.min(...desks.map(u => Math.abs(x-u)));
      assert(deep - core >= 0.5);
      assert(offset + 0.315 < bay/2 - 0.0165);
      assert((seat - rear)*face - 0.33 - lining >= 0.60);
      assert((seat - inside)*face + 0.315 < deep - core);
    }
  }
});

test('Every baggage door has a unique number and a status accounted for at the pay station', () => {
  const doors=luggage.banks.flat(2);
  assert.equal(doors.length,83);
  const free=doors.filter(d=>d.available);
  assert.equal(free.length,51);
  assert.equal(luggage.summary,free.length+' of '+doors.length+' free');
  for (const column of luggage.banks.flat()) {
    for (const d of column) assert.equal(column.length,({S:6,M:3,L:2})[d.size]);
  }
  for (const [i,d] of doors.entries()) assert.equal(d.number,String(i+1).padStart(2,'0'));
});

test('The station keyboards leave room for the casing and the printed guides use the service names', () => {
  const pad = keycaps(0.314,0.099);
  pad.computeBoundingBox();
  const { min, max } = pad.boundingBox;
  assert(min.x > -0.157 && max.x < 0.157 && min.y > -0.05 && max.y < 0.05);
  assert(min.z === 0 && max.z < 0.005 && max.z > 0.004);
  const cells = {}, boxes = [], blank = () => {};
  let texts;
  terminalPrint((id,x,y,w,h,draw) => {
    assert(x >= 0 && y >= 896 && x+w <= 1024 && y+h <= 1024);
    for (const [key,u,v,a,b] of boxes) {
      assert(x+w <= u || u+a <= x || y+h <= v || v+b <= y, id+' overlaps '+key);
    }
    boxes.push([id,x,y,w,h]);
    cells[id] = texts = [];
    draw();
  },blank,t => texts.push(t),blank,blank);
  assert(cells.keys.includes('Enter') && cells.keys.includes('Esc'));
  for (const ch of '0123456789SML') assert.deepEqual(cells['locker'+ch],[ch]);
  assert.equal(pad.attributes.position.count, 8*(cells.keys.length+1)); // plus space bar
  assert(cells.guide0.includes(pierService[1]) && cells.guide0.includes('Pier ' + pierService[3]));
  assert(cells.guide4.includes(stops.at(-1)) && cells.guide5.includes(tramFares[2][1]));
});

test('Both ticket office designs support their hardware and keep the handoff slot clear', () => {
  for (const booth of counters) for (const desk of booth.desks) {
    const { lip, inside } = worktop(booth);
    let supported = 0;
    const d = { pipe() {}, add() {}, rod() {},
      box(x,y,z,w,h,t) {
        if (Math.abs(y-h/2 - 1.18) > 1e-6) return;
        supported++;
        assert(Math.abs(x-desk) + w/2 < booth.bay/2);
        assert(Math.abs(x-desk) - w/2 > 0.16);
        assert((z-inside)*booth.face > t/2);
        assert((lip-z)*booth.face > t/2);
      },
    };
    const stickers = [];
    ticketDesk(d, id => stickers.push(id), booth, desk);
    assert.equal(supported, 3, 'screen stand, keyboard and ticket printer');
    assert.deepEqual(stickers, ['serviceTag', 'keys', 'terminal', 'tvmPad']);
  }
});
