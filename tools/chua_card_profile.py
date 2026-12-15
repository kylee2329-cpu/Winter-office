#!/usr/bin/env python3
"""Profile the six vertical 츄아 clips for the v17 4:5 card.

For every clip, sample frames across its duration and measure where the
painted content (anything that is not the cream backdrop) sits vertically.
The 4:5 card shows the full 720 width and only the middle band of rows, so
this tells us which band each clip needs and whether its character, ears,
cherry stems, feet or lettering would be clipped.

Output: a row profile (content share per 20-row band) per clip, plus the
tight content box (rows) over the whole clip.
"""
import json
import os
import subprocess
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VDIR = os.path.join(ROOT, 'assets', 'chua', 'vertical')
OUT = os.path.join(ROOT, 'tests', 'out', 'chua_profile')
os.makedirs(OUT, exist_ok=True)


def frames(path, count=10):
    dur = float(subprocess.check_output([
        'ffprobe', '-v', 'error', '-select_streams', 'v:0',
        '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).strip())
    for k in range(count):
        t = dur * (k + 0.5) / count
        dst = os.path.join(OUT, '%s_%02d.png' % (os.path.basename(path)[:-4], k))
        subprocess.check_call([
            'ffmpeg', '-v', 'error', '-y', '-ss', '%.3f' % t, '-i', path,
            '-frames:v', '1', dst])
        yield dst, t


def content_mask(im):
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255.0
    mx = a.max(axis=2)
    mn = a.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-6), 0)
    lum = 0.2126 * a[:, :, 0] + 0.7152 * a[:, :, 1] + 0.0722 * a[:, :, 2]
    # backdrop is a warm cream: bright and barely saturated
    return (sat > 0.16) | (lum < 0.72)


def main():
    summary = {}
    for name in sorted(os.listdir(VDIR)):
        if not name.endswith('.mp4'):
            continue
        rows = []
        h = w = None
        times = []
        for dst, t in frames(os.path.join(VDIR, name)):
            im = Image.open(dst)
            m = content_mask(im)
            h, w = m.shape
            rows.append(m.sum(axis=1) / float(w))
            times.append(t)
        prof = np.array(rows)                      # frames x rows
        # a row counts as content when any sampled frame paints there
        worst = prof.max(axis=0)
        # and as "solid" when most frames agree there is something
        solid = (prof > 0.02).mean(axis=0)
        band = 20
        bands = []
        for y in range(0, h, band):
            bands.append(round(float(worst[y:y + band].mean()), 2))
        idx = np.where(solid > 0.2)[0]
        box = [int(idx[0]), int(idx[-1])] if len(idx) else [0, h - 1]
        summary[name] = {
            'size': [w, h], 'frames': len(times), 'times': [round(x, 2) for x in times],
            'content_rows': box, 'content_h': box[1] - box[0] + 1,
            'bands': bands,
        }
        print('%-28s %dx%d  content rows %4d..%4d (h=%4d, %4.1f%% of frame)'
              % (name, w, h, box[0], box[1], box[1] - box[0] + 1,
                 100.0 * (box[1] - box[0] + 1) / h))
    with open(os.path.join(OUT, 'profile.json'), 'w') as fh:
        json.dump(summary, fh, indent=1)
    print('\nband profile (content share per 20 rows, top -> bottom)')
    for n, s in summary.items():
        print('%s\n  %s' % (n, ' '.join('%d' % (v * 10) for v in s['bands'])))


if __name__ == '__main__':
    sys.exit(main())
