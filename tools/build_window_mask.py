#!/usr/bin/env python3
"""Build assets/window-mask.png — the exact glass area of assets/studio.jpg.

The still separates cleanly by colour temperature:
  · outside (through the glass) is cold blue sky / snow / dark pines
  · inside is warm brown wood, black iron frames, gold brass, cream products

So the mask is "cold pixels inside the window zones", cleaned with
morphology (which also rubs out the 1–2 px blue highlight along black iron
frames) and a small-blob filter.  White = glass (snow may fall there),
black = frames, mullions, mezzanine rail, lamp, plants, sofa, desk.

Usage:  python3 tools/build_window_mask.py [--preview]
"""
import os
import sys
import numpy as np
import cv2

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'assets', 'studio.jpg')
OUT = os.path.join(ROOT, 'assets', 'window-mask.png')
PREVIEW = os.path.join(ROOT, '..', 'winter-office-qa', 'window-mask-overlay.png')

# window zones (normalised) — generous boxes, the colour test does the fine work
ZONES = [
    (0.596, 0.000, 1.000, 0.745),   # big window, right: pines + snow field
    (0.372, 0.000, 0.700, 0.150),   # skylight over the mezzanine
    (0.432, 0.140, 0.606, 0.350),   # window behind the mezzanine
    (0.271, 0.392, 0.609, 0.590),   # living-room window, front
]

# interior objects that sit inside the boxes above and must stay dry
CUT_RECTS = [
    (0.640, 0.672, 0.726, 0.800),   # serum bottle
    (0.757, 0.712, 0.868, 0.805),   # pink bottle + cream jar
    (0.7725, 0.488, 0.8080, 0.750),   # lamp column
]
CUT_ELLIPSES = [
    (0.7525, 0.3760, 0.0185, 0.0160),   # lamp knob on top of the shade
]
# the brass shade is a dome, not a full ellipse: base at y=0.478, crown at 0.332
DOME = {'x': 0.7525, 'base': 0.5010, 'rx': 0.0705, 'top': 0.3780}


def dome_polygon(h, w):
    cx = DOME['x'] * w
    rx = DOME['rx'] * w
    base = DOME['base'] * h
    ry = (DOME['base'] - DOME['top']) * h
    pts = [(int(cx - rx), int(base))]
    for i in range(25):
        t = np.pi - np.pi * i / 24.0          # left → right over the top
        pts.append((int(cx + rx * np.cos(t)), int(base - ry * np.sin(t))))
    pts.append((int(cx + rx), int(base)))
    return np.array(pts, np.int32)


def build(verbose=True):
    bgr = cv2.imread(SRC, cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit('cannot read ' + SRC)
    h, w = bgr.shape[:2]
    b, g, r = (bgr[:, :, i].astype(np.int16) for i in range(3))

    # 1. cold-light test: outside is blue-dominant and never fully black
    cold = ((b - r) >= 22) & (b >= 30)
    # 2. only inside the window boxes
    zone = np.zeros((h, w), np.uint8)
    for x0, y0, x1, y1 in ZONES:
        cv2.rectangle(zone, (int(x0 * w), int(y0 * h)), (int(x1 * w), int(y1 * h)), 255, -1)
    m = (cold & (zone > 0)).astype(np.uint8) * 255

    # 3. clean: a 5×5 open rubs out thin blue sheen along the iron frames,
    #    a close then fills the thin dark tree trunks and painted flakes
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))

    # 4. drop small blobs (brass highlights, bokeh, product reflections)
    n, lab, stats, _ = cv2.connectedComponentsWithStats((m > 0).astype(np.uint8), 8)
    keep = np.zeros(n, np.uint8)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= 900:
            keep[i] = 1
    m = (keep[lab] * 255).astype(np.uint8)

    # 5. carve out interior objects that still slipped in
    for x0, y0, x1, y1 in CUT_RECTS:
        cv2.rectangle(m, (int(x0 * w), int(y0 * h)), (int(x1 * w), int(y1 * h)), 0, -1)
    for cx, cy, rx, ry in CUT_ELLIPSES:
        cv2.ellipse(m, (int(cx * w), int(cy * h)), (int(rx * w), int(ry * h)),
                    0, 0, 360, 0, -1)
    cv2.fillPoly(m, [dome_polygon(h, w)], 0)

    # 6. one more opening so no glass pixel sits on a mullion edge, then a
    #    hair of blur so the composite edge is not stair-stepped
    m = cv2.morphologyEx(m, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    # pull the glass edge a few pixels back from every frame / object, so a
    # soft bokeh flake can never bleed from the glass onto the wood or a product
    m = cv2.erode(m, np.ones((3, 3), np.uint8), iterations=4)
    m = cv2.GaussianBlur(m, (3, 3), 0.5)

    # store as a white RGBA image whose ALPHA is the mask: the browser keeps
    # alpha per pixel, and canvas 'destination-in' then punches the glass out.
    rgba = np.dstack([m, m, m, m]).astype(np.uint8)
    cv2.imwrite(OUT, rgba)
    if verbose:
        print('wrote', OUT, m.shape, 'glass coverage %.1f%%' % (100.0 * (m > 127).mean()))
    return m, bgr


def preview(m, bgr):
    ov = bgr.copy()
    red = np.zeros_like(ov)
    red[:, :, 2] = 255
    a = (m.astype(np.float32) / 255.0)[:, :, None] * 0.45
    ov = (ov * (1 - a) + red * a).astype(np.uint8)
    cv2.imwrite(PREVIEW, ov)
    print('wrote', PREVIEW)


if __name__ == '__main__':
    m, bgr = build()
    if '--preview' in sys.argv:
        preview(m, bgr)
