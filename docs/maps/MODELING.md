# Modeling and inspecting the environments

This page records the first close-up pass. See [the latest comparisons](SURFACES.md) for all six maps.

The close-up pass concentrates geometry where players actually approach it. The five
new maps use Three.js meshes built in metres. The screenshots below come from the game.
The clay views keep the same camera and lights and replace opaque standard materials
with a neutral material. Transparent effects, cutouts and illuminated signs keep their
materials, so the clay pass is most useful for inspecting silhouettes and contact.

## Before and after

These views compare the first gallery from [587556e](https://github.com/cktang88/3d-fps/commit/587556e)
to the new geometry from the same positions. Click a frame for the full view.

| First gallery | Rebuilt | Rebuilt with clay |
| --- | --- | --- |
| [![Original turbine](earlier/drum.webp)](earlier/drum.webp) | [![Turbine](caldera/drum.webp)](caldera/drum.webp) | [![Turbine geometry](caldera/clay.webp)](caldera/clay.webp) |
| [![Original stall](earlier/stalls.webp)](earlier/stalls.webp) | [![Fountain court](saffron/stalls.webp)](saffron/stalls.webp) | [![Fountain geometry](saffron/clay.webp)](saffron/clay.webp) |
| [![Original café](earlier/kiosk.webp)](earlier/kiosk.webp) | [![Café](tideway/kiosk.webp)](tideway/kiosk.webp) | [![Café geometry](tideway/clay.webp)](tideway/clay.webp) |

## Close-up galleries

| Location | What to inspect | Clay comparison |
| --- | --- | --- |
| [Orchard](orchard.md) | The press spindle, hoops and wooden basket, fluted arches and turned tasting bottles | [Press](orchard/clay.webp) |
| [Keel](keel.md) | The cable wound around the drum, bearing shoulders and separate flanges | [Winch](keel/clay.webp) |
| [Caldera](caldera.md) | The turbine housing, louver spacing, valves and pipe bends | [Generator](caldera/clay.webp) |
| [Saffron](saffron.md) | The fountain profile, mouldings, produce and carved arches | [Fountain court](saffron/clay.webp) |
| [Tideway](tideway.md) | The service counter, café equipment and kiosk fittings | [Café](tideway/clay.webp) |

### Depot

The rear loading bay and the warehouse entrance were reviewed a second time after
adding cargo to the crossing and correcting the signs. Select any view to enlarge it.

| Behind Dispatch | Warehouse entrance |
| --- | --- |
| [![Cargo bay](depot/rear.webp)](depot/rear.webp) | [![East court](depot/eastcourt.webp)](depot/eastcourt.webp) |
| **Inside Dispatch** | **Inside Receiving** |
| [![Office desk](depot/officedesk.webp)](depot/officedesk.webp) | [![Warehouse](depot/warehouse.webp)](depot/warehouse.webp) |

## Modeling references

- The authors of [Kestrel 07](https://github.com/Riyoway/astra-6.3-threejs-modeling-test)
  describe an Astra 6.3 experiment assembling 3,195 modeled parts before batching. Their
  [geometry checks](https://github.com/Riyoway/astra-6.3-threejs-modeling-test/tree/main/geometry-quality-kit)
  and fixed clay views inspired the separate material and shape checks here.
- [Listing in 3D](https://github.com/Sdefendre/listing-in-3d) is a second project whose
  author credits Astra 6.3. Its separate fittings, furniture and garden modules illustrate
  how to give rooms distinct uses while keeping a reusable kit.
- [Three.js spline extrusion](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_geometry_extrude_splines.html)
  demonstrates how cross-sections follow curved paths. The machinery here uses swept
  tubes and revolves profiles for turned parts.
- [SculptGL’s brush](https://github.com/stephomi/sculptgl/blob/master/src/editing/tools/Brush.js)
  and the [three-mesh-bvh sculpt example](https://github.com/gkjohnson/three-mesh-bvh/blob/master/example/sculpt.js)
  implement clay brushes and localized changes to a mesh. Neither source establishes
  Astra authorship. Keel uses deterministic subdivision and displacement for its ice.
  Shared vertices keep surface normals continuous within each band.

## Runtime cost

[DetailLayer](../../src/world/DetailLayer.js) combines the already transformed parts into
one indexed mesh per finish on the selected map. A part can supply its own vertex colors.
The shaders reuse the level's stone, metal and wood scans. Spatial ranges limit submissions
for the main, scope and probe cameras. Small fittings receive shadows and use the structural
collision surfaces behind them. The large loading pallet behind Depot's office has its own
collision and both Depot bakes have been updated.

The table records the original modeling pass at `06ce86e`. See [the current measurements](SURFACES.md#rendering-cost) for all six maps.
It counts the original detail meshes after merging, before camera culling. The
last column includes positions, normals, colors, UVs and index data. These numbers
exclude other geometry, textures, driver allocations and temporary build memory.
A match loads only the selected location. Frame time also depends on visible
surfaces, shadows, effects and hardware.

| Location | Meshes | Triangles | Vertices | Buffer bytes |
| --- | ---: | ---: | ---: | ---: |
| Caldera | 3 | 50,072 | 69,996 | 3,380,256 |
| Saffron | 6 | 70,572 | 93,340 | 4,530,392 |
| Orchard | 6 | 72,588 | 116,214 | 5,548,944 |
| Keel | 4 | 77,330 | 79,004 | 3,940,156 |
| Tideway | 5 | 62,332 | 85,616 | 4,141,096 |

## Repeating the checks

Use the [builder and independent review prompts](DETAIL_PROMPTS.md) to repeat the process on another map.

Run the shared [Chromium runner](../../tools/README.md) and use these commands from the project root.

```sh
node tools/qa/map_views.mjs --review --clay orchard
node tools/qa/map_views.mjs --detail depot
node tools/qa/map_views.mjs --full --only=ridge,underdeck,northshore,ice keel
node tools/qa/map_detail.mjs
node --test tools/qa/detail_layer.test.mjs
node tools/qa/map_routes.test.mjs --all-starts
```

A visual check should include grazing angles and both sides of gates, plus a view from an
entrance. Verify shelf contact, foliage edges, depth of machinery and sign readability.
A clear central view alone missed a reversed sign, a trim strip through lettering and
a shutter overlapping glass in the first passes.
