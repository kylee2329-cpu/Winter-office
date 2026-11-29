#!/usr/bin/env python3
"""Quick objective QC for the playlist audio: bandwidth balance, sub-bass share, levels."""
import subprocess, numpy as np, glob, os
FF=glob.glob("/workspace/tools/ffmpeg-*/ffmpeg")[0]
HERE=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','audio')
for f in sorted(glob.glob(os.path.join(HERE,"0*.mp3"))):
    p=subprocess.run([FF,"-v","error","-i",f,"-af","pan=mono|c0=c0","-ar","44100","-f","f32le","-"],capture_output=True)
    x=np.frombuffer(p.stdout,dtype=np.float32); sr=44100
    N=16384; w=np.hanning(N); hop=N//2
    lows=[];tots=[];bands=None
    for i in range(0,len(x)-N,hop):
        S=np.abs(np.fft.rfft(x[i:i+N]*w))**2; fa=np.fft.rfftfreq(N,1/sr)
        lows.append(S[fa<45].sum()); tots.append(S.sum())
        if bands is None: bands=S
        else: bands=bands+S
    lows=np.array(lows);tots=np.array(tots)
    r=10*np.log10((lows+1e-20)/(tots+1e-20))
    def band(a,b):
        m=(fa>=a)&(fa<b); return 10*np.log10(bands[m].mean()+1e-20)
    print("%-34s sub45 med %.1f dB | <60 %.1f 60-250 %.1f 250-1k %.1f 1-4k %.1f 4-10k %.1f"%(
        os.path.basename(f),np.median(r),band(0,60),band(60,250),band(250,1000),band(1000,4000),band(4000,10000)))
