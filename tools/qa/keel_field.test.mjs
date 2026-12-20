// node tools/qa/keel_field.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { CatmullRomCurve3, Raycaster, ShaderLib, Texture, Vector3 } from 'three';
import { G } from '../../src/core/Physics.js';
import { Player } from '../../src/game/Player.js';
import { contacts, decodeContacts, receiverKey } from '../../src/render/ContactAtlas.js';
import { berthGates, deckHousing, freightDecks, powerUnits, trackRuns, yardBox } from '../../src/world/maps/KeelLanes.js';
import { gateTurns, gearStores } from '../../src/world/maps/KeelOperations.js';
import { intakeOffset } from '../../src/world/maps/KeelBerths.js';
import { crewFinish, shipwayFinish, treadFinish } from '../../src/world/maps/KeelWeather.js';
import { loadMap } from './depot_fixture.mjs';

test('Keel working routes', async t => {
  const game = await loadMap('keel');
  t.after(() => game.physics.world.free());
  const player = game.player = new Player(game);
  const { query } = game.nav;
  const sides = [-1, 1];
  game.level.group.updateWorldMatrix(true,true);

  function checkPanel(position,panel) {
    player.spawn(position,0);
    assert(player.canStand());
    const eye = position.clone();
    eye.y += 1.67;
    const toPanel = panel.clone().sub(eye);
    const ray = new Raycaster(eye,toPanel.clone().normalize(),0,toPanel.length()+.02);
    const [hit] = ray.intersectObjects(game.level.group.children,true);
    assert(hit?.object.name.startsWith('lvl_shipyard') && hit.point.distanceTo(panel)<.018,
      'Covered or reversed marking at '+panel.toArray());
  }

  await t.test('crew directions agree with the approaching player at all four doors', () => {
    for (const side of sides) for (const gate of berthGates) {
      player.spawn(new Vector3(side * 38, 0, gate), side * Math.PI / 2);
      const right = player.right(new Vector3());
      const actual = gateTurns(side, gate);
      const expected = sides.map(turn => {
        const z = gate + turn * right.z;
        return Math.abs(z) < Math.abs(gate) ? 'RIBS' : (z < 0 ? 'ICEWAY' : 'MILL');
      });
      assert.deepEqual(actual, expected);
    }
  });

  await t.test('each equipment face opens onto a standing position', () => {
    function service(x, y, z, dx, dz, label) {
      const normal = new Vector3(dx, 0, dz);
      const point = new Vector3(x, y, z).addScaledVector(normal, 1.05);
      player.spawn(point, 0);
      assert(player.canStand(), label + ' has no operator clearance at ' + point.toArray());
      const ray = point.clone();
      ray.y += 1.3;
      const front = game.physics.raycast(ray, normal.negate(), 1.16, G.WORLD);
      assert(front && Math.abs(ray.distanceTo(front.point) - 1.05) < .08,
        label + ' control obstructed or displaced from enclosure');
    }
    for (const [x,z,s,id] of gearStores) service(x,0,z+.81*s,0,s,id);
    for (const [x,z] of powerUnits) {
      const s = -Math.sign(x);
      service(x+.85*s,0,z,s,0,'feeder');
    }
    for (const s of sides) {
      service(4.825*s,3.4,deckHousing(s).z,s,0,'lift');
      service(36.315*s,0,intakeOffset*s,-s,0,'intake');
      for (const t of sides) service(39.57*s,0,12.2*t,0,-t,'locker');
    }
    service(4.68,0,12.56,-1,0,'roller shutter controls');
  });

  await t.test('yard box identifiers and ratings are visible between the rods and ribs', () => {
    const panels = [
      // Local centre and outward-facing normal in the horizontal plane.
      [3.049,-.607,2.083,1,0], [3.049,-.607,1.626,1,0],
      [-3.085,.481,2.046,-1,0], [2.093,1.267,2.126,0,1], [-2.093,-1.267,2.126,0,-1],
    ];
    for (const side of sides) {
      const [x,z,a] = yardBox(side);
      const local = (u,v,h) => new Vector3(u,h,v).applyAxisAngle(new Vector3(0,1,0),a).add(new Vector3(x,0,z));
      for (const [u,v,h,du,dv] of panels) {
        checkPanel(local(u+du*1.51,v+dv*1.51,0),local(u,v,h));
      }
    }
  });

  await t.test('all four corner castings on each cargo unit stand over the load bed', () => {
    const beds = game.level.group.children.filter(o => /^lvl_(snow|glacier|metalDark|corrugated|concreteDirty)@/.test(o.name));
    const up = new Vector3(0,1,0);
    const down = new Raycaster(new Vector3(),new Vector3(0,-1,0),0,.2);
    for (const [x,z,yaw,,base] of [...freightDecks, ...sides.map(yardBox)]) {
      for (const side of sides) for (const end of sides) {
        const p = new Vector3(2.94*end,base+.1,1.14*side);
        p.applyAxisAngle(up,yaw).add(new Vector3(x,0,z));
        down.ray.origin.copy(p);
        const hits = down.intersectObjects(beds,false);
        assert(hits.some(h => Math.abs(h.point.y-base)<.005), 'Unsupported container at '+p.toArray());
        if (z < -25) assert(hits.some(h => h.object.name.startsWith('lvl_concreteDirty') &&
          Math.abs(h.point.y-base-.05)<.005), 'Missing prepared ice bed at '+p.toArray());
      }
    }
  });

  await t.test('the header signs clear both mill canopies and the gap beneath the iceway', () => {
    // A blocked lower edge can hide the clearance warning even if the
    // centre of the sign is visible from the roof of the loading shed.
    function header(feet,center,right,w) {
      checkPanel(feet,center);
      for (const a of sides) for (const b of sides) {
        const point = center.clone().addScaledVector(right,a*w*.405);
        point.y += b*w*.094;
        checkPanel(feet,point);
      }
    }
    for (const s of sides) {
      header(new Vector3(-3+20.06*s,0,22),new Vector3(-3+17.576*s,4.444,22),
        new Vector3(0,0,1),1.607);
    }
    header(new Vector3(0,0,-26.64),new Vector3(0,3.196,-24.917),new Vector3(1,0,0),1.326);
  });

  await t.test('the winch plates and iceway boards face open aisles', () => {
    for (const side of sides) {
      checkPanel(new Vector3(27.81*side,0,-16.67),new Vector3(27.81*side,2.32,-17.777));
      checkPanel(new Vector3(24*side,0,-13.31),new Vector3(24*side,.974,-14.422));
      checkPanel(new Vector3(27.5*side,0,11.93*side),new Vector3(27.5*side,.974,10.818*side));
    }
  });

  await t.test('the shipway edge has the same colour, normal and gloss on both sides', () => {
    // Two different scans meet at x = ±21 and z = ±8. Compare the
    // final shader patches on the actual meshes, after composition.
    const downward = new Raycaster(new Vector3(20.98,.2,3.68),new Vector3(0,-1,0),0,.23);
    const hits = downward.intersectObjects(game.level.group.children,true);
    function margin(key) {
      const mesh = hits.find(hit => hit.object.name.startsWith('lvl_'+key+'@'))?.object;
      assert(mesh, 'Missing '+key+' at the shipway edge');
      const shader = {...ShaderLib.standard,uniforms:{}};
      mesh.material.onBeforeCompile(shader,{});
      const fragment = shader.fragmentShader.split('#include <emissivemap_fragment>')[0];
      const start = fragment.lastIndexOf('if (uUnifyMode < 1.5)');
      assert(start >= 0, 'Missing low-quality finish on '+key);
      const patch = fragment.slice(start).replace(/\s+/g,'');
      assert(patch.includes('abs(uv)-vec2(21.,8.)'));
      for (const channel of ['diffuseColor.rgb=', 'normal=', 'roughnessFactor=', 'metalnessFactor*='])
        assert(patch.includes(channel), key+' has no shared '+channel);
      return patch;
    }
    assert.equal(margin('concreteDirty'),margin('snow'));
  });

  await t.test('a Keel finish uses its own contact chart when the underlying scan has different coverage', t => {
    const {level} = game;
    const materials = [
      ['concreteFloor', crewFinish(level)], ['concreteDirty', shipwayFinish(level)],
      ['metalPainted', level.mats.get(treadFinish(level))],
    ];
    const atlas = contacts.uContactMap.value;
    const placeholder = new Texture();
    contacts.uContactMap.value = placeholder;
    t.after(() => {
      contacts.uContactMap.value = atlas;
      placeholder.dispose();
    });
    function receives(material) {
      const shader = {...ShaderLib.standard, uniforms:{}};
      material.onBeforeCompile(shader, {});
      return shader.uniforms.uContactMap === contacts.uContactMap;
    }
    for (const [key, finish] of materials) {
      const original = level.mats.get(key);
      for (const material of [original, finish]) {
        const saved = material.userData.hasContacts;
        t.after(() => { material.userData.hasContacts = saved; });
      }
      for (const covered of [true,false]) {
        original.userData.hasContacts = !covered;
        finish.userData.hasContacts = covered;
        assert.equal(receives(finish), covered, key+' local finish');
        assert.equal(receives(original), !covered, key+' shared scan');
      }
    }
  });

  await t.test('the contact bake retains snow caps and skips isolated faces on curved ice', t => {
    const file = new URL('../../public/assets/contacts/keel.bin', import.meta.url);
    const atlas = decodeContacts('keel', gunzipSync(readFileSync(file)));
    t.after(() => atlas.texture.dispose());
    const cliff = game.level.group.getObjectByName('detail-stone');
    const uv = atlas.uvs.get(receiverKey(cliff));
    assert(uv, 'Run the Keel contact bake after changing the ice');
    const geometry = cliff.geometry;
    const ix = geometry.index.array, count = cliff.userData.mainCount ?? ix.length;
    const uses = new Uint16Array(geometry.attributes.position.count);
    for (let i=0; i<count; i++) uses[ix[i]]++;
    const charted = i => uv[i*2] || uv[i*2+1];
    let receivers = 0;
    for (let i=0; i<count; i+=3) {
      const a=ix[i], b=ix[i+1], c=ix[i+2];
      if (!charted(a) && !charted(b) && !charted(c)) continue;
      assert(uses[a]>1 || uses[b]>1 || uses[c]>1, 'Detached contact on stone triangle '+i/3);
      receivers++;
    }
    assert(receivers>0, 'Missing contact charts on the flat caps');
    t.diagnostic(receivers+' stone triangles with contact charts');
  });

  await t.test('both feet follow the navigation surface on bends and beneath the deck', t => {
    let worst = 0, checks = 0;
    for (const [y,path] of trackRuns) {
      const track = new CatmullRomCurve3(path.map(([x,z]) => new Vector3(x,y,z)));
      const samples = Math.ceil(track.getLength()/.19);
      for (let i=0; i<=samples; i++) {
        const center = track.getPointAt(i/samples);
        const tangent = track.getTangentAt(i/samples);
        for (const side of sides) {
          const p = center.clone().addScaledVector(new Vector3(tangent.z,0,-tangent.x),.15*side);
          const nav = query.findClosestPoint(p, { halfExtents:{x:.5,y:.5,z:.5} });
          assert(nav.success && nav.polyRef, 'Stray tracks at '+p.toArray());
          const d = p.distanceTo(nav.point);
          assert(d < .26, 'Tracks over '+d+' m from the route at '+p.toArray());
          worst = Math.max(worst,d);
          checks++;
        }
      }
    }
    t.diagnostic(checks+' foot positions, maximum navigation error '+worst.toFixed(3)+' m');
  });

  await t.test('a player can follow each set of prints both ways and stand after crouching', t => {
    const dt = 1/60;
    game.settings.holdCrouch = true;
    let distance = 0;
    for (const [y,path] of trackRuns) {
      const track = new CatmullRomCurve3(path.map(([x,z]) => new Vector3(x,y,z)));
      const points = track.getSpacedPoints(Math.ceil(track.getLength()/.42));
      for (const steps of [points,[...points].reverse()]) {
        player.spawn(steps[0].clone().add(new Vector3(0,.04,0)),0);
        let i=1;
        for (let frame=0; frame<30/dt; frame++) {
          const p=player.position;
          while (i<steps.length && p.distanceTo(steps[i])<.28) i++;
          if (i===steps.length) break;
          player.yaw=Math.atan2(p.x-steps[i].x,p.z-steps[i].z);
          player.update(dt,{moveX:0,moveY:1,crouchHeld:frame>=40 && frame<70});
          game.physics.step(dt);
          if (frame===60) assert(player.crouching);
        }
        assert.equal(i,steps.length,'Blocked at '+player.position.toArray());
        assert(!player.crouching && player.canStand());
        distance += track.getLength();
      }
    }
    t.diagnostic(2*trackRuns.length+' paths, '+distance.toFixed(1)+' m of boot tracks');
  });
});
