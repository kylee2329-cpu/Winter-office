#!/usr/bin/env python3
"""Turn the Public-Domain / CC-licensed Wikimedia Commons recordings into
web-ready MP3s for the Winter Studio frame.

· trims dead air (and, for the live concert recording, the applause) at both ends
· 1.2 s fade-in / 3.5 s fade-out
· two-pass EBU R128 loudness normalisation to -20 LUFS (gentle ambient level),
  true peak -2 dBTP, so every track sits at the same level
· 160 kbps CBR MP3, 44.1 kHz stereo (universally decodable, Range-friendly)

usage:
    python3 build_audio.py              # build every track
    python3 build_audio.py massenet canon   # build only the named ones
"""
import glob, json, os, re, shutil, subprocess, sys


def _tool(name):
    found = glob.glob('/workspace/tools/ffmpeg-*/' + name) or [shutil.which(name)]
    return found[0] or name


FF = _tool('ffmpeg')
FP = _tool('ffprobe')
HERE = os.path.dirname(os.path.abspath(__file__))

TARGET_I, TARGET_TP, TARGET_LRA = -20, -2.0, 11

TRACKS = [
    # ---------- the original four ----------
    dict(key='vivaldi', src='src_vivaldi_winter_largo.ogg', out='01-vivaldi-winter-largo.mp3',
         title='Winter, RV 297 — II. Largo', artist='The Modena Chamber Orchestra',
         album='Winter Studio', start=0.95, end=163.85,
         note='Antonio Vivaldi · Four Seasons "L\'inverno", Largo — strings',
         # the upload carries a boomy room below 100 Hz; tighten it just enough
         filter='highpass=f=32:poles=2,equalizer=f=90:width_type=o:width=1.5:g=-2.4'),
    dict(key='air', src='src_bach_air.mp3', out='02-bach-air-on-the-g-string.mp3',
         title='Air on the G String, BWV 1068', artist='United States Air Force Strings',
         album='Winter Studio', start=4.10, end=179.60,
         note='J. S. Bach · Orchestral Suite No. 3 — string orchestra',
         filter='highpass=f=32:poles=2'),
    dict(key='cygne', src='src_saintsaens_cygne.ogg', out='03-saint-saens-le-cygne.mp3',
         title='Le Cygne (The Swan)', artist='Matilda Colliard (cello) · Stefano Ligoratti (piano)',
         album='Winter Studio', start=0.75, end=155.60,
         note='Camille Saint-Saëns · Le Carnaval des animaux No. 13 — cello',
         filter='highpass=f=32:poles=2'),
    dict(key='cello', src='src_bach_cello_prelude.ogg', out='04-bach-cello-suite-1-prelude.mp3',
         title='Cello Suite No. 1 in G — Prelude, BWV 1007', artist='John Michel (cello)',
         album='Winter Studio', start=0.0, end=128.80,
         note='J. S. Bach · solo cello (left channel; the upload has inverted stereo)',
         # this upload has L/R almost out of phase (corr -0.89): keep one channel
         filter='pan=stereo|c0=c0|c1=c0,highpass=f=32:poles=2'),

    # ---------- the six added in November 2026 ----------
    dict(key='massenet', src='src_massenet_meditation.opus', out='05-massenet-meditation-thais.mp3',
         title='Méditation from Thaïs', artist='Bomsori Kim (violin) · Pallavi Mahidhara (piano)',
         album='Winter Studio', start=8.80, end=253.30,
         note='Jules Massenet · Thaïs, Act II — violin and piano (live concert)',
         # hall recording: trim the audience rustle before the first note and the
         # applause after the last one, then lift the room tone out of the way
         filter='highpass=f=48:poles=2,highpass=f=48:poles=2,afftdn=nr=6:nf=-55'),
    dict(key='grieg', src='src_grieg_aase.flac', out='06-grieg-aases-death.mp3',
         title='Peer Gynt Suite No. 1 — The Death of Åse', artist='Musopen Symphony Orchestra',
         album='Winter Studio', start=0.00, end=271.00,
         note='Edvard Grieg · Peer Gynt, Op. 46 No. 2 — string orchestra',
         filter='highpass=f=30:poles=2'),
    dict(key='suk', src='src_suk_meditation.flac', out='07-suk-meditation-st-wenceslas.mp3',
         title='Meditation "Saint Wenceslas" — Op. 35a', artist='Musopen String Quartet',
         album='Winter Studio', start=0.00, end=404.40,
         note='Josef Suk · Op. 35a — string quartet',
         filter='highpass=f=30:poles=2'),
    dict(key='dvorak', src='src_dvorak_romanza.flac', out='08-dvorak-romanza-op51.mp3',
         title='String Quartet No. 10 — III. Romanza', artist='Musopen String Quartet',
         album='Winter Studio', start=0.00, end=365.20,
         note='Antonín Dvořák · String Quartet in E-flat major, Op. 51 — quartet',
         filter='highpass=f=30:poles=2'),
    dict(key='canon', src='src_canon_usaf.mp3', out='09-pachelbel-canon-in-d.mp3',
         title='Canon in D', artist='United States Air Force Band, Strolling Strings',
         album='Winter Studio', start=0.00, end=225.00,
         note='Johann Pachelbel · Canon and Gigue — string ensemble',
         filter='highpass=f=32:poles=2'),
    dict(key='haydn', src='src_haydn_lark_adagio.flac', out='10-haydn-lark-adagio-cantabile.mp3',
         title='String Quartet "The Lark" — II. Adagio cantabile',
         artist='Musopen String Quartet',
         album='Winter Studio', start=0.00, end=290.10,
         note='Joseph Haydn · String Quartet in D major, Op. 64 No. 5 — quartet',
         filter='highpass=f=30:poles=2'),
]


def run(args):
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        raise SystemExit('FAILED: %s\n%s' % (' '.join(args), p.stderr[-3000:]))
    return p.stdout + p.stderr


def measure(path, afilter):
    out = run([FF, '-hide_banner', '-nostats', '-i', path, '-af',
               (afilter + ',' if afilter else '') +
               'loudnorm=I=%d:TP=%s:LRA=%d:print_format=json' % (TARGET_I, TARGET_TP, TARGET_LRA),
               '-f', 'null', '-'])
    m = re.search(r'\{[^{}]*"input_i"[^{}]*\}', out, re.S)
    return json.loads(m.group(0))


wanted = set(sys.argv[1:])
report = []
for t in TRACKS:
    if wanted and t['key'] not in wanted:
        continue
    src = os.path.join(HERE, t['src'])
    dst = os.path.join(HERE, t['out'])
    trim = 'atrim=start=%s:end=%s,asetpts=PTS-STARTPTS' % (t['start'], t['end'])
    chain = ','.join([x for x in [trim, t['filter']] if x])
    meas = measure(src, chain)
    dur = float(t['end']) - float(t['start'])
    fade_out_at = max(0.0, dur - 3.5)
    af = ','.join([
        chain,
        'loudnorm=I=%d:TP=%s:LRA=%d:measured_I=%s:measured_TP=%s:measured_LRA=%s:'
        'measured_thresh=%s:offset=%s:linear=true' % (
            TARGET_I, TARGET_TP, TARGET_LRA,
            meas['input_i'], meas['input_tp'], meas['input_lra'],
            meas['input_thresh'], meas['target_offset']),
        'afade=t=in:st=0:d=1.2',
        'afade=t=out:st=%.2f:d=3.5' % fade_out_at,
        'aresample=44100',
    ])
    run([FF, '-y', '-hide_banner', '-nostats', '-i', src, '-af', af,
         '-c:a', 'libmp3lame', '-b:a', '160k', '-ar', '44100', '-ac', '2',
         '-metadata', 'title=' + t['title'],
         '-metadata', 'artist=' + t['artist'],
         '-metadata', 'album=' + t['album'],
         '-metadata', 'comment=' + t['note'],
         dst])
    probe = json.loads(subprocess.run([FP, '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', dst],
                                      capture_output=True, text=True).stdout)
    r = dict(file=t['out'], bytes=os.path.getsize(dst), duration=round(float(probe['format']['duration']), 2),
             codec=probe['streams'][0]['codec_name'], sr=probe['streams'][0]['sample_rate'],
             channels=probe['streams'][0]['channels'], bitrate=probe['streams'][0].get('bit_rate'),
             title=t['title'], artist=t['artist'], measured_in=meas['input_i'])
    report.append(r)
    print(json.dumps(r, ensure_ascii=False))

print('\nTOTAL %.2f MB' % (sum(r['bytes'] for r in report) / 1e6))
