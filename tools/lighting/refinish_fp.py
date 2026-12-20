"""Repair four WebP images in the original shipped first-person pistol rigs.

Run python3 tools/lighting/refinish_fp.py INPUT_DIR OUTPUT_DIR.
See docs/GUN_SURFACES.md for the exact input revision and dependencies.
This is a one-time offline step for those UV charts. It does not reimport
meshes, restore old inscriptions or accept its own output as input.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import struct
import subprocess

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter


# Only these images in the existing rigs have the affected charts. A changed
# texture needs a fresh chart check before this procedure can apply to it.
INPUTS = {
    'm1911': {
        3: '2edc960ffcd553853c958b0915192676b7000b8884f51cd4d7735c7965130810',
        4: '644954ccb1fbfa8efed7ad3b5fba6880bdef5f199acdece4caae59d05ad0fb2b',
        5: '91fd014c4909c0cc03fb2b6a1505143f2fe7504f250571efbc1a469b10e594e6',
    },
    'p226': {5: 'eb0ece3cc7e5ce8bcea289f26f91943797b2312a5867c556cb864df9195c90bf'},
}


def smoothstep(x):
    x = np.clip(x, 0., 1.)
    return x*x*(3. - 2.*x)


def retouch(image, model, slot):
    """Use the undamaged ends of each strip to continue that chart's finish."""
    pixels = np.asarray(image.convert('RGB'), dtype=np.float32).copy()
    mask = np.zeros(pixels.shape[:2], dtype=bool)
    normal = slot == (3 if model == 'm1911' else 5)
    rng = np.random.default_rng(219017)

    def strip(x0, y0, x1, y1, feather, vertical=False, panel=False):
        block = pixels[y0:y1, x0:x1]
        region = mask[y0:y1, x0:x1]
        if vertical:
            block = block.transpose(1, 0, 2)
            region = region.T
        h, w = region.shape
        y, x = np.mgrid[:h, :w]
        weight = smoothstep(np.minimum.reduce((x, w-1-x, y, h-1-y)) / feather)
        region |= weight > 0
        width = 7 if panel else 3

        def boundary(end):
            samples = np.median(end, axis=1, keepdims=True)
            sigma = 7. if panel and not vertical else 2.4
            return gaussian_filter(samples, (sigma, 0, 0))

        t = smoothstep(x / (w-1))[..., None]
        filled = boundary(block[:, :width]) * (1.-t) + boundary(block[:, -width:]) * t
        if normal:
            direction = filled - 127.5
            length = np.maximum(np.linalg.norm(direction, axis=-1, keepdims=True), 1.)
            filled = 127.5 * (1. + direction/length)
        elif slot == 5:
            # Match the broad value change across the panel and fine
            # grain along it. All channels share the same neutral texture.
            if panel and not vertical:
                filled += 4.2*np.sin(np.pi*t)

            def grain(sigma):
                field = gaussian_filter(rng.normal(size=(h, w)), sigma[::-1] if vertical else sigma)
                return (field-field.mean()) / max(field.std(), 1.e-5)

            noise = grain((0., 0.))
            if panel:
                noise += 2.9*grain((9., 6.)) + 2.4*grain((4.1, 1.4))
                noise += 2.1*grain((.8, .55)) + .9*grain((6., .3))
            else:
                noise += 2.3*grain((5., 3.)) + 1.4*grain((.5, 1.5))
            filled += noise[..., None]
        weight = weight[..., None]
        block[:] = block*(1.-weight) + filled*weight

    if model == 'm1911':
        # The two side charts have damaged pigment and roughness. Their
        # normal detail is intact. The small emblem affects all three maps.
        if not normal:
            strip(490, 291, 551, 710, 13, panel=True)
            strip(561, 165, 632, 411, 8, vertical=True, panel=True)
        strip(849, 708, 898, 759, 6)
    else:
        # The maker names on either side and the address exist only in
        # the tangent normal map. Preserve the separate model and serial.
        strip(1332, 15, 1439, 43, 3)
        strip(1240, 661, 1344, 698, 4)
        strip(662, 411, 705, 584, 5, vertical=True)
        # The donor's airgun stamp was part of the same normal atlas.
        # Avoid the pressed lip behind it and the panel's upper bevel.
        strip(57, 93, 94, 405, 4, vertical=True)
    return np.uint8(np.clip(np.rint(pixels), 0, 255)), mask


def encode(original, pixels, mask):
    """Keep the source YUV samples outside the paint and avoid an extra chroma resampling."""
    h, w = mask.shape
    cmd = ['ffmpeg', '-v', 'error', '-threads', '1', '-hide_banner', '-nostdin']

    def run(args, data):
        return subprocess.run(cmd+args, input=data, stdout=subprocess.PIPE, check=True).stdout

    raw = run(['-i', 'pipe:', '-threads', '1', '-pix_fmt', 'yuv420p', '-f', 'rawvideo', 'pipe:'], original)
    data = np.frombuffer(raw, dtype='u1').copy()
    y = data[:h*w].reshape(h, w)
    u, v = data[h*w:].reshape(2, h//2, w//2)
    # WebP's limited-range BT.601 transform on affected luma samples
    # and only those 2 by 2 chroma samples that intersect the repair.
    rgb = pixels.astype(np.float32)
    r, g, b = rgb[mask].T
    y[mask] = np.clip(np.rint(16+.256788*r+.504129*g+.097906*b), 16, 235)
    i, j = np.where(mask.reshape(h//2, 2, w//2, 2).any((1, 3)))
    r, g, b = np.mean([rgb[2*i+dy, 2*j+dx] for dy in range(2) for dx in range(2)], axis=0).T
    u[i, j] = np.clip(np.rint(128-.148223*r-.290993*g+.439216*b), 16, 240)
    v[i, j] = np.clip(np.rint(128+.439216*r-.367788*g-.071427*b), 16, 240)
    return run(['-f', 'rawvideo', '-pixel_format', 'yuv420p', '-video_size', f'{w}x{h}', '-i', 'pipe:',
                '-threads', '1', '-c:v', 'libwebp', '-quality', '88', '-compression_level', '4',
                '-frames:v', '1', '-f', 'webp', 'pipe:'], data.tobytes())


def align(n):
    return (n+3)//4*4


def patch(source, target, model):
    raw = source.read_bytes()
    magic, version, total, n, tag = struct.unpack_from('<4sIII4s', raw)
    if (magic, version, total, tag) != (b'glTF', 2, len(raw), b'JSON') or raw[24+n:28+n] != b'BIN\0':
        raise ValueError(f'Unexpected GLB in {source}')
    doc = json.loads(raw[20:20+n])
    blob = raw[28+n:]
    edits = []
    for slot, key in INPUTS[model].items():
        view = doc['bufferViews'][doc['images'][slot]['bufferView']]
        start = view['byteOffset']
        end = start + view['byteLength']
        original = blob[start:end]
        if hashlib.sha256(original).hexdigest() != key:
            raise ValueError(f'Expected the unretouched {model} atlas, image {slot}')
        before = Image.open(io.BytesIO(original)).convert('RGB')
        pixels, mask = retouch(before, model, slot)
        payload = encode(original, pixels, mask)
        after = Image.open(io.BytesIO(payload)).convert('RGB')
        error = np.abs(np.asarray(before, dtype=float)-np.asarray(after)).max(axis=-1)
        drift = np.percentile(error[~mask], 99)
        if drift > 8:
            raise ValueError(f'Excessive WebP error outside {model} chart {slot}, p99 {drift:.1f}')
        print(f'{model} image {slot}, {mask.sum()} affected pixels, '
              f'off-mask p99 after WebP = {drift:.1f}/255')
        edits.append((start, end, payload, view))

    # Keep all unrelated binary data, including compressed mesh ranges.
    out = bytearray()
    shifts = []
    last = 0
    for start, end, payload, view in sorted(edits):
        if start < last or start % 4:
            raise ValueError('Unexpected overlapping or unaligned image ranges')
        out.extend(blob[last:start])
        out.extend(payload)
        out.extend(bytes(align(len(out)) - len(out)))
        last = align(end)
        shifts.append((last, len(out)-last))
        view['byteLength'] = len(payload)
    out.extend(blob[last:])
    replaced = {e[0] for e in edits}
    for view in doc['bufferViews']:
        ext = view.get('extensions', {}).get('EXT_meshopt_compression')
        for span in (view, ext):
            if not span or span.get('buffer') != 0:
                continue
            pos = span.get('byteOffset', 0)
            span['byteOffset'] = pos + next((d for boundary, d in reversed(shifts) if pos >= boundary), 0)
            if pos not in replaced:
                # Check primary views and the physical compressed ranges
                # separately. The meshopt placeholder buffer is virtual.
                dst = span['byteOffset']
                size = span['byteLength']
                if blob[pos:pos+size] != out[dst:dst+size]:
                    raise ValueError(f'Unrelated binary range changed at {pos}')
    doc['buffers'][0]['byteLength'] = len(out)
    meta = json.dumps(doc, separators=(',', ':')).encode()
    meta += b' ' * (align(len(meta))-len(meta))
    header = struct.pack('<4sIII4s', magic, version, 28+len(meta)+len(out), len(meta), tag)
    target.write_bytes(header + meta + struct.pack('<I4s', len(out), b'BIN\0') + out)
    print(model, len(raw), '->', target.stat().st_size)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    if args.output.resolve() == args.source.resolve():
        parser.error('Keep the input and output directories separate')
    args.output.mkdir(exist_ok=True, parents=True)
    for name in INPUTS:
        path = name+'.glb'
        patch(args.source/path, args.output/path, name)
