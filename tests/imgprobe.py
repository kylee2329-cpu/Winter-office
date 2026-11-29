"""Read the scene canvas out of a live page and count painted pixels.

`getImageData` inside headless Chromium (SwiftShader) can hand back a stale
or shifted buffer after screenshots, so the canvas is exported with
toDataURL and measured here instead — same pixels the visitor sees.
"""
import base64
import io

import numpy as np
from PIL import Image


def grab(pg):
    data = pg.evaluate("document.getElementById('scene').toDataURL('image/png')")
    raw = base64.b64decode(data.split(",", 1)[1])
    return np.asarray(Image.open(io.BytesIO(raw)).convert("RGBA"))


def count(img, x0, y0, x1, y1, thr=6):
    h, w = img.shape[:2]
    sub = img[int(y0 * h):int(y1 * h), int(x0 * w):int(x1 * w), 3]
    return int((sub > thr).sum())


def measure(pg):
    img = grab(pg)
    return {
        "size": [img.shape[1], img.shape[0]],
        "window": count(img, 0.86, 0.10, 1.00, 0.45),
        "front": count(img, 0.30, 0.42, 0.58, 0.55),
        "skylight": count(img, 0.40, 0.01, 0.66, 0.12),
        "desk": count(img, 0.62, 0.80, 0.95, 0.97),
        "sofa": count(img, 0.28, 0.58, 0.40, 0.72),
        "mug": count(img, 0.455, 0.60, 0.515, 0.755),
        "fire": count(img, 0.012, 0.53, 0.09, 0.67),
    }
