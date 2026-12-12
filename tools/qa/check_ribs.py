"""Measure high-frequency contrast on the same bare sheet in two warehouse views.

  node tools/qa/submit.mjs art tools/qa/suites/material_ribs.json
  python3 tools/qa/check_ribs.py tools/qa/results/<id>

Also inspect bay_close.png for preserved near-field relief.
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image


def contrast(path):
    with Image.open(path) as img:
        if img.size != (640, 360):
            raise ValueError("Expected the 640 x 360 material_ribs fixture")
        # Below the right window, clear of the HUD, doorway and painted number.
        panel = np.asarray(img.convert("L"), dtype=np.float32)[128:190, 500:625]
    # Second differences reject slow lighting gradients. The 2 px offset is
    # close to one scene pixel after the low-resolution canvas is enlarged.
    dx = panel[:, :-4] - 2 * panel[:, 2:-2] + panel[:, 4:]
    dy = panel[:-4, :] - 2 * panel[2:-2, :] + panel[4:, :]
    return np.sqrt((np.mean(dx**2) + np.mean(dy**2)) * 0.5)


root = Path(sys.argv[1])
data = json.loads((root / "result.json").read_text())["data"]
before, after = data["bay_unfiltered"], data["bay_filtered"]
if before["scene"] != after["scene"] or not np.allclose(before["camera"], after["camera"], atol=0.01):
    raise SystemExit("Mismatched camera or resolution")
if before["cycles"][0] != 0 or after["cycles"][0] != 15:
    raise SystemExit("Expected the warehouse rib filter disabled and enabled")
old, new = (contrast(root / (name + ".png")) for name in ("bay_unfiltered", "bay_filtered"))
print(f"Panel RMS second difference: {old:.2f} unfiltered, {new:.2f} filtered")
if not new < old:
    raise SystemExit("No reduction in high-frequency panel contrast")
