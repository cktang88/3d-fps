"""Rebuild the Ironline warehouse shutter. All geometry and maps are original.

From the repo root, with Blender 4.3 and NumPy:
  blender -b --factory-startup --python-exit-code 1 -P tools/blender/build_bay_shutter.py

Metres. X crosses the opening, -Y faces the courtyard, Z is height above grade.
The GLB origin sits at the 3.58 m clearance line, on the warehouse wall axis.
"""
from pathlib import Path

import bpy
import numpy as np


OUT = Path(__file__).resolve().parents[2] / 'public/assets/models/props/bay_shutter/bay_shutter.glb'
W, H = 1024, 512
BASE = 3.58
bpy.ops.wm.read_factory_settings(use_empty=True)


def finish():
    """Paint, exposed zinc, rubber and corrosion share one padded strip atlas."""
    rng = np.random.default_rng(704)
    y, x = np.mgrid[:H, :W]

    def noise(dx, dy):
        # Bilinear value noise. Long vertical scales produce rain trails under the hood.
        s, t = x / dx, y / dy
        a, b = s.astype(int), t.astype(int)
        s, t = s - a, t - b
        grid = rng.normal(size=(b.max() + 2, a.max() + 2))
        return ((1 - t) * ((1 - s) * grid[b, a] + s * grid[b, a + 1])
                + t * ((1 - s) * grid[b + 1, a] + s * grid[b + 1, a + 1]))

    grain = rng.normal(size=(H, W))
    stains = noise(52, 32) + .6 * noise(14, 14)
    runs = noise(3, 62) + .5 * noise(1, 33)
    grit = .65 * noise(5, 4) + .55 * noise(2, 2) + .45 * grain
    paint = np.full((H, W, 3), [69., 99., 109.])
    # From bottom to top in Blender UV space: curtain, folded hood, warning stripe,
    # zinc hardware, rubber seal. The curtain stencil faces both approaches.
    paint[y >= 248] = [73, 81, 84]
    paint[y >= 368] = [43, 44, 41]
    paint[(y >= 368) & (y < 416) & ((x + y) % 64 < 32)] = [224, 170, 49]
    zinc, rubber = (y >= 416) & (y < 480), y >= 480
    paint[zinc] = [148, 145, 134]
    paint[rubber] = [39, 37, 35]

    # Broken stencil matching the warehouse's '07' landmark, with a gap for the bridge.
    u, v = x - 512, y - 124
    a, b = abs(u + 56), abs(v)
    zero = (a < 44) & (b < 70) & (a + b < 100) & (a > 4)
    zero &= (a > 20) | (b > 48) | (a + b > 62)
    seven = ((u > 10) & (u < 100) & (v >= 47)) | ((u > 35 + .44 * v) & (u < 62 + .44 * v) & (v < 39))
    bars = (abs(u) > 137) & (abs(u) < 400) & (abs(v) < 6)
    marking = (zero | seven | bars) & (b < 70) & (grit + .5 * stains < 1.45)
    paint[marking] = [221, 211, 178]

    # Corrosion collects along water traps, the jambs, slat hems and folded seams.
    hem = abs((y - 10 + 9.5) % 19 - 9.5)
    edge = np.minimum.reduce([abs(y - i) for i in (261, 355, 380, 404, 430, 466)])
    edge = np.where(y < 248, np.minimum(hem, np.minimum(x, W - x)), edge)
    lip = np.exp(-edge / 2.1)
    dirt = .52 * stains + .7 * grit + .29 * runs + lip * 1.05
    rust = np.clip((dirt - 1.45) * 2.7, 0, 1) * ~rubber
    oxide = [113, 63, 34] + np.expand_dims(9 * stains - 7 * grit, 2)
    paint += (6 * stains + 5 * grain + 3 * grit - 7 * np.maximum(runs, 0))[:, :, None]
    paint += (14 * ((hem < 1.6) & (hem >= .6) & (y < 248)) - 22 * lip)[:, :, None]
    color = paint + (oxide - paint) * rust[:, :, None]
    rough = .48 + .055 * stains + .04 * grit + .25 * rust - .12 * zinc + .22 * rubber
    metal = zinc * .86 * (1 - rust)
    # Rivets on both edges of the rain hood and the bottom rail.
    r = np.hypot(np.minimum.reduce([abs(x - i) for i in (49, 326, 372, 652, 698, 975)]),
                 np.minimum.reduce([abs(y - j) for j in (286, 327, 392)]))
    color[r < 4.6] = [41, 36, 29]
    color[r < 3.1] = [168, 160, 143]
    metal[r < 3.1], rough[r < 3.1] = .85, .37
    # The worn paint breaks specular highlights. Slat and hood folds are real geometry.
    dy, dx = np.gradient(.17 * rust + .04 * grit + .035 * marking + np.clip(3.25 - r, 0, 1.5))
    normal = np.stack((-dx, -dy, np.ones_like(dx)), axis=2)
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)

    mat = bpy.data.materials.new('Bay 07 | chipped enamel')
    mat.use_nodes = mat.use_backface_culling = True
    nodes, link = mat.node_tree.nodes, mat.node_tree.links.new
    bsdf = nodes['Principled BSDF'].inputs

    def texture(name, rgb, srgb=False):
        h, w = rgb.shape[:2]
        im = bpy.data.images.new(name, width=w, height=h, alpha=False)
        if not srgb:
            im.colorspace_settings.name = 'Non-Color'
        rgba = np.ones((h, w, 4), dtype=np.float32)
        rgba[:, :, :3] = np.clip(rgb, 0, 1)
        im.pixels.foreach_set(rgba.ravel())
        im.pack()
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = im
        return tex.outputs[0]

    link(texture('Enamel', ((color.clip(16, 255) / 255 + .055) / 1.055) ** 2.4, True), bsdf['Base Color'])
    split = nodes.new('ShaderNodeSeparateColor')
    orm = np.stack((rough, rough, metal), axis=2).reshape(H // 2, 2, W // 2, 2, 3)
    link(texture('Finish', orm.mean(axis=(1, 3))), split.inputs[0])
    link(split.outputs['Green'], bsdf['Roughness'])
    link(split.outputs['Blue'], bsdf['Metallic'])
    bump = nodes.new('ShaderNodeNormalMap')
    link(texture('Paint relief', .5 + .5 * normal), bump.inputs['Color'])
    link(bump.outputs[0], bsdf['Normal'])
    return mat


verts, faces, finishes = [], [], []


def section(x0, x1, profile, surface):
    """Extrude a folded cross-section across the bay. Profile starts on the outer face."""
    start, n = len(verts), len(profile)
    for x in (x0, x1):
        verts.extend((x, -d, z - BASE) for d, z in profile)
    left, right = range(start, start + n), range(start + n, start + 2 * n)
    for i in range(n):
        faces.append((left[i - 1], right[i - 1], right[i], left[i]))
    faces.extend((tuple(left), tuple(reversed(right))))
    finishes.extend([surface] * (n + 2))


def rail(x0, x1, back, front, low, high, bevel, surface='zinc'):
    section(x0, x1, [(front - bevel, low), (front, low + bevel), (front, high - bevel),
                     (front - bevel, high), (back, high), (back, low)], surface)


# Twelve interlocking hollow laths, rolled hems on the courtyard and interior faces.
for i in range(12):
    h = 3.76 + i * .105
    section(-2.98, 2.98, [(d, h + dz) for d, dz in (
        (.062, 0), (.076, .008), (.081, .032), (.078, .089), (.069, .098),
        (.062, .105), (.038, .105), (.026, .094), (.022, .015), (.038, 0))], 'lath')
rail(-2.98, 2.98, .008, .101, BASE, 3.63, .012, 'rubber')
rail(-2.98, 2.98, .001, .113, 3.623, 3.765, .012, 'stripe')
rail(-2.98, 2.98, .008, .118, 3.745, 3.779, .007)

# Folded rain hood, inter-panel seams, side plates and captive guides at the jambs.
hood = [(.443, 5.01), (.513, 5.075), (.535, 5.135), (.535, 5.497), (.51, 5.55),
        (.44, 5.61), (.155, 5.645), (.155, 5.01)]
section(-3.16, 3.16, hood, 'hood')
rail(-3.17, 3.17, .042, .447, 4.988, 5.043, .012, 'rubber')
for sign in (-1, 1):
    for offset, width in ((1.045, .025), (3.156, .088)):
        section(sign * offset - width / 2, sign * offset + width / 2,
                [(.15 + (d - .15) * 1.026, 5.33 + (z - 5.33) * 1.015) for d, z in hood], 'zinc')
    x = sign * 3.014
    rail(x - .076, x + .076, .0, .196, BASE, 5.025, .016, 'guide')
    rail(x - .028, x + .028, .192, .209, BASE, 5.02, .005)

mesh = bpy.data.meshes.new('Warehouse shutter')
mesh.from_pydata(verts, [], faces)
mesh.update()
uv = mesh.uv_layers.new()
for face, finish_id in zip(mesh.polygons, finishes):
    nx, ny, nz = face.normal
    for idx in face.loop_indices:
        x, depth, z = verts[mesh.loops[idx].vertex_index]
        h = z + BASE
        # End caps project along depth. Horizontal flanges also need a UV gradient for tangents.
        along = x if abs(nx) < .5 else -depth
        across = depth * 120 if abs(nz) > .99 else 0
        u = 512 + along * 155
        if finish_id == 'lath':
            u = 512 + along * (166 if ny <= 0 else -166)
            v = 10 + (h - 3.76) * 19 / .105
        elif finish_id == 'hood':
            v = 261 + (h - 5.01) * 148
        elif finish_id == 'guide':
            v = 304 + (h - 4.25) * 48
        elif finish_id == 'stripe':
            v = 380 + (h - 3.623) * 166
        elif finish_id == 'rubber':
            v = 486 + (h - (BASE if h < 4 else 4.988)) * 301
        else:
            v = 448 + (h - 4.6) * 18
        uv.data[idx].uv = (u / W, (v + across * .08) / H)

obj = bpy.data.objects.new('Bay 07 shutter', mesh)
bpy.context.collection.objects.link(obj)
mesh.materials.append(finish())
obj.modifiers.new('Triangulate caps for tangent export', 'TRIANGULATE')
OUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(OUT), export_format='GLB', export_image_format='WEBP',
                          export_image_quality=80, export_tangents=True, export_apply=True, export_animations=False)
print(f'{OUT.name}: {len(mesh.loop_triangles)} triangles, {OUT.stat().st_size:,} bytes')
