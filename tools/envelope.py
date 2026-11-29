#!/usr/bin/env python3
"""Print a coarse RMS envelope (dBFS) so trim points can be chosen from numbers.

usage: envelope.py FILE START END STEP
"""
import glob, re, shutil, subprocess, sys

def _tool(n):
    f = glob.glob('/workspace/tools/ffmpeg-*/' + n) or [shutil.which(n)]
    return f[0] or n

FF = _tool('ffmpeg')
path, start, end, step = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4])
dur = end - start
# astats with reset=<step*1000> gives one RMS line per window
out = subprocess.run([FF, '-hide_banner', '-nostats', '-ss', str(start), '-t', str(dur), '-i', path,
                      '-af', 'astats=metadata=1:reset=%d,ametadata=print:key=lavfi.astats.Overall.RMS_level' % int(step * 1000),
                      '-f', 'null', '-'], capture_output=True, text=True)
txt = out.stdout + out.stderr
t = 0.0
for line in txt.splitlines():
    m = re.search(r'pts_time:([\d.]+)', line)
    if m:
        t = float(m.group(1))
    m2 = re.search(r'RMS_level=(.*)$', line)
    if m2:
        print('%7.2f  %s' % (start + t, m2.group(1)))
