#!/usr/bin/env python3
"""Report the first and last moment of audible programme material.

Uses ffmpeg silencedetect at a few thresholds and prints candidate trim points:
first = end of the leading silence, last = start of the trailing silence.
"""
import glob, re, shutil, subprocess, sys

def _tool(n):
    f = glob.glob('/workspace/tools/ffmpeg-*/' + n) or [shutil.which(n)]
    return f[0] or n

FF = _tool('ffmpeg')
for path in sys.argv[1:]:
    print('===', path)
    for thr in ('-50dB', '-45dB', '-40dB'):
        p = subprocess.run([FF, '-hide_banner', '-nostats', '-i', path, '-af',
                            'silencedetect=noise=%s:d=0.25' % thr, '-f', 'null', '-'],
                           capture_output=True, text=True)
        txt = p.stderr
        starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', txt)]
        ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', txt)]
        head = ends[0] if (starts and starts[0] < 0.6 and ends) else 0.0
        tail = starts[-1] if starts else 0.0
        print('  %s  first_audio>%.2f  last_audio<%.2f  (events %d)' % (thr, head, tail, len(starts)))
