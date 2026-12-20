"""Measure displayed photographs and route captures on the same 600 x 338 crop.

Optional offline study. Requires Pillow, NumPy and SciPy. Each directory or set
of files passed on the command line is one population. Prints per-image CSV on
stdout and a median-of-frames summary on stderr. No automatic exposure, retouch,
reference transfer or runtime dependency.
"""

import argparse
import csv
import io
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageCms, ImageOps
from scipy.ndimage import gaussian_filter


def rgb_codes(path):
    with Image.open(path) as source:
        im = ImageOps.exif_transpose(source)
        icc = im.info.get("icc_profile")
        if icc:
            profile = ImageCms.ImageCmsProfile(io.BytesIO(icc))
            im = ImageCms.profileToProfile(im, profile, ImageCms.createProfile("sRGB"), outputMode="RGB")
        else:
            im = im.convert("RGB")
        return np.asarray(ImageOps.fit(im, (600, 338), Image.Resampling.LANCZOS), dtype=float)


def chroma(rgb):
    # Ottosson's D65 linear sRGB to OKLab. C has no perceptual brightness term.
    x = rgb / 255
    lin = np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
    l, m, s = np.cbrt(lin @ np.array([
        [.41222147, .21190350, .08830246],
        [.53633254, .68069955, .28171884],
        [.05144599, .10739696, .62997870],
    ])).transpose(2, 0, 1)
    return 100 * np.hypot(1.9779985*l - 2.4285922*m + .4505937*s,
                          .0259040*l + .7827718*m - .8086758*s)


def measure(path):
    rgb = rgb_codes(path)
    # Y' in display code values. Never infer scene luminance or stops from this.
    y = rgb @ np.array([.2126, .7152, .0722])
    q = np.percentile(y, [1, 5, 50, 95, 99])
    c = chroma(rgb)
    result = dict(zip(("p01", "p05", "p50", "p95", "p99"), q))
    result.update(span=q[3]-q[1], dark=100*np.mean(y < 16),
                  white=100*np.mean(rgb.min(axis=2) >= 245),
                  any245=100*np.mean(rgb.max(axis=2) >= 245),
                  c50=np.median(c), c90=np.percentile(c, 90),
                  c99=np.percentile(c, 99))
    # Measure structure at doubling spatial scales. The mean is less sensitive
    # than RMS to a small number of very strong silhouette edges.
    fine = y
    for sigma in (1, 2, 4, 8, 16, 32):
        blurred = gaussian_filter(y, sigma)
        band = np.abs(fine - blurred)
        result[f"b{sigma}"] = np.mean(band)
        fine = blurred
    # Separate calm areas and very strong edges. This also distinguishes a
    # scene full of high-frequency texture from one with a few sharp labels.
    grad = np.hypot(np.diff(y, axis=0)[:, :-1], np.diff(y, axis=1)[:-1])
    result.update(smooth=100*np.mean(grad < 2), hard=100*np.mean(grad >= 48))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    args = parser.parse_args()
    rows = []
    for p in args.files:
        for src in (sorted(p.iterdir()) if p.is_dir() else [p]):
            if src.suffix.lower() in (".png", ".jpg", ".jpeg", ".webp"):
                rows.append({"path": str(src), **measure(src)})
    if not rows:
        parser.error("No image inputs")
    writer = csv.DictWriter(sys.stdout, fieldnames=rows[0].keys())
    writer.writeheader()
    writer.writerows(rows)
    print(len(rows), "frames", *(f"{k}={np.median([r[k] for r in rows]):.2f}"
                                 for k in rows[0] if k != "path"), file=sys.stderr)


if __name__ == "__main__":
    main()
