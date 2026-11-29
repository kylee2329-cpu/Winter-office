#!/usr/bin/env python3
"""Compact QC read-out for a set of audio sources.

duration · channels · integrated LUFS · true peak · LRA · phase correlation ·
lead/tail silence · spectral roll-off (how much content above 10 kHz) · noise
"""
import glob, json, re, shutil, subprocess, sys

def _tool(name):
    found = glob.glob('/workspace/tools/ffmpeg-*/' + name) or [shutil.which(name)]
    return found[0] or name

FF, FP = _tool('ffmpeg'), _tool('ffprobe')

def run(args):
    return subprocess.run(args, capture_output=True, text=True).stdout + subprocess.run(args, capture_output=True, text=True).stderr if False else \
        (lambda p: p.stdout + p.stderr)(subprocess.run(args, capture_output=True, text=True))

def probe(path):
    p = subprocess.run([FP, '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', path],
                       capture_output=True, text=True)
    d = json.loads(p.stdout)
    a = [s for s in d['streams'] if s['codec_type'] == 'audio'][0]
    return d['format'], a

def loud(path):
    out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    i = re.findall(r'I:\s+(-?[\d.]+) LUFS', out)
    tp = re.findall(r'True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS', out)
    lra = re.findall(r'LRA:\s+(-?[\d.]+) LU', out)
    return (float(i[-1]) if i else None, (tp[-1] if tp else None), (float(lra[-1]) if lra else None))

def phase(path):
    out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'aphasemeter=video=0,astats=measure_overall=Number_of_samples:measure_perchannel=all:reset=0', '-f', 'null', '-'])
    m = re.findall(r'lavfi\.aphasemeter\.phase.*', out)
    return m[-1] if m else 'n/a'

def silences(path, noise='-55dB', dur=0.5):
    out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', 'silencedetect=noise=%s:d=%s' % (noise, dur), '-f', 'null', '-'])
    return re.findall(r'silence_(?:start|end): [\d.]+', out)

def band(path):
    # energy above 10 kHz relative to total, via a crude filter comparison
    def rms(filt):
        out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af', (filt + ',' if filt else '') + 'volumedetect', '-f', 'null', '-'])
        v = re.findall(r'mean_volume:\s+(-?[\d.]+) dB', out)
        return float(v[-1]) if v else None
    full = rms(None)
    hi = rms('highpass=f=10000')
    noise = rms('lowpass=f=60,highpass=f=20')
    return full, hi, noise

for path in sys.argv[1:]:
    fmt, a = probe(path)
    I, TP, LRA = loud(path)
    full, hi, low = band(path)
    print('=== %s' % path)
    print('  %s  %.1fs  %s ch  %.0fHz' % (a['codec_name'], float(fmt['duration']), a['channels'], int(a['sample_rate'])))
    print('  I=%.1f LUFS  TP=%s dBTP  LRA=%s' % (I, TP, LRA))
    print('  mean=%s dB  >10k=%s dB (hi-full=%+.1f)  <60Hz=%s dB (low-full=%+.1f)' % (
        full, hi, (hi - full) if (hi is not None and full is not None) else 0,
        low, (low - full) if (low is not None and full is not None) else 0))
    print('  phase:', phase(path))
    s = silences(path)
    print('  silence events:', ' '.join(s[:6]), '...', ' '.join(s[-6:]) if len(s) > 6 else '')
