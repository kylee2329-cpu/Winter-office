#!/usr/bin/env python3
"""Contact sheets for the six vertical 츄아 clips (v17 4:5 card review).

Two sheets:
  sheet_full.png  — sampled frames, whole 720x1280 frame, so we can see what
                    each clip actually contains (characters, props, lettering)
  sheet_crop.png  — the same frames cut to the 4:5 window the card will show,
                    with the clip's chosen focus, plus a red line marking what
                    the 9:16 card showed before (for reference)

usage: chua_card_sheet.py [focus01 focus02 ... focus06]
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VDIR = os.path.join(ROOT, 'assets', 'chua', 'vertical')
OUT = os.path.join(ROOT, 'tests', 'out', 'chua_profile')

NAMES = sorted(n for n in os.listdir(VDIR) if n.endswith('.mp4'))
CROP_H = 900          # 720 * 5/4 — the rows a 4:5 window keeps (70.3% of the frame)


def sample_frames(name, count=4):
    return [os.path.join(OUT, '%s_%02d.png' % (name[:-4], k)) for k in range(count)]


def sheet_full():
    cols = 4
    tw = 240
    ims = []
    for name in NAMES:
        row = []
        for p in sample_frames(name):
            im = Image.open(p).convert('RGB')
            row.append(im.resize((tw, int(tw * im.height / im.width)), Image.LANCZOS))
        ims.append(row)
    th = ims[0][0].height
    sheet = Image.new('RGB', (cols * tw, len(ims) * (th + 22)), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    for r, row in enumerate(ims):
        y = r * (th + 22)
        d.text((6, y + 5), NAMES[r], fill=(0, 0, 0))
        for c, im in enumerate(row):
            sheet.paste(im, (c * tw, y + 22))
    sheet.save(os.path.join(OUT, 'sheet_full.png'))
    print(os.path.join(OUT, 'sheet_full.png'), sheet.size)


def sheet_crop(focus):
    cols = 4
    tw = 260
    th = int(tw * 5 / 4.0)
    sheet = Image.new('RGB', (cols * tw, len(NAMES) * (th + 22)), (255, 255, 255))
    d = ImageDraw.Draw(sheet)
    for r, name in enumerate(NAMES):
        f = focus[r]
        y = r * (th + 22)
        d.text((6, y + 5), '%s  focus=%.0f%%' % (name, f * 100), fill=(0, 0, 0))
        for c, p in enumerate(sample_frames(name)):
            im = Image.open(p).convert('RGB')
            top = int(round((im.height - CROP_H) * f))
            box = im.crop((0, top, im.width, top + CROP_H))
            # where the old 9:16 card sat (full frame) — the band it showed
            sheet.paste(box.resize((tw, th), Image.LANCZOS), (c * tw, y + 22))
            dd = ImageDraw.Draw(sheet)
            dd.rectangle([c * tw, y + 22, c * tw + tw - 1, y + 22 + th - 1],
                         outline=(120, 160, 220))
    path = os.path.join(OUT, 'sheet_crop.png')
    sheet.save(path)
    print(path, sheet.size)


if __name__ == '__main__':
    sheet_full()
    foc = [float(x) for x in sys.argv[1:7]] or [0.5] * 6
    sheet_crop(foc)
