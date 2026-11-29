#!/usr/bin/env python3
"""Winter Studio 검증 — 한 기기씩 실행. 사용법: verify.py tablet|mobile"""
import sys, os, json, time
sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

APP = '/workspace/work/winter-office'
SHOTS = f'{APP}/shots'
os.makedirs(SHOTS, exist_ok=True)
DEVICES = {'tablet': ({'width': 1280, 'height': 800}, False), 'mobile': ({'width': 390, 'height': 844}, True)}
name = sys.argv[1] if len(sys.argv) > 1 else 'tablet'
viewport, is_mobile = DEVICES[name]
errors = []
T0 = time.time()


def log(msg):
    print(f'[{time.time()-T0:6.1f}s] {msg}', flush=True)


ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required", "--mute-audio"]

with rangeserver.server(root=APP, port=8790 if name == 'tablet' else 8791) as base:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                                    headless=True, args=ARGS)
        ctx = browser.new_context(viewport=viewport, device_scale_factor=1,
                                  is_mobile=is_mobile, has_touch=is_mobile)
        page = ctx.new_page()
        page.set_default_timeout(12000)
        page.on('console', lambda m: errors.append(('console', m.type, m.text)) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(('pageerror', str(e))))

        def on_fail(r):
            if r.url.endswith('.mp4') and 'ERR_ABORTED' in str(r.failure):
                return
            errors.append(('requestfailed', r.url, str(r.failure)))
        page.on('requestfailed', on_fail)
        page.on('response', lambda r: errors.append(('http', r.status, r.url)) if r.status >= 400 else None)

        r = {}
        page.goto(base + '/?testHour=23&testMin=0', wait_until='load')   # bright evening frame
        page.wait_for_timeout(2500)
        log('loaded')
        r['initial'] = page.evaluate('() => window.__frame.state()')
        page.screenshot(path=f'{SHOTS}/{name}-1-start.png')

        page.click('#btnStart')
        page.wait_for_timeout(2500)
        log('started')
        r['afterStart'] = page.evaluate('() => window.__frame.state()')
        page.screenshot(path=f'{SHOTS}/{name}-2-frame.png')

        r['audioRender'] = page.evaluate("""async () => {
            const sr = 22050, dur = 10;
            const off = new OfflineAudioContext(2, sr*dur, sr);
            const eng = window.MusicEngine.create({context: off, volume: 0.62});
            await eng.start(0);
            eng.scheduleCycle(dur);
            const buf = await off.startRendering();
            const L = buf.getChannelData(0), R = buf.getChannelData(1);
            let sum=0, peak=0, nan=0, diff=0;
            for (let i=0;i<L.length;i++){
              const v=L[i];
              if(!isFinite(v)){nan++;continue;}
              sum+=v*v; if(Math.abs(v)>peak)peak=Math.abs(v);
              diff+=Math.abs(v-R[i]);
            }
            return {rms:Math.sqrt(sum/L.length), peak, nan, notes:eng.notes.length,
                    cycle:Math.round(eng.cycleDuration*10)/10, stereoDiff:diff/L.length};
        }""")
        log('audio render')
        page.wait_for_timeout(1200)
        st2 = page.evaluate('() => window.__frame.state()')
        r['audioProgress'] = {'pos1': round(r['afterStart']['audioPos'], 2),
                              'pos2': round(st2['audioPos'], 2), 'state': st2['audioState']}

        r['videoPlay'] = page.evaluate("""async () => {
            const v = window.__frame.video;
            const a = v.currentTime;
            await new Promise(r=>setTimeout(r,1500));
            return {from:Math.round(a*100)/100, to:Math.round(v.currentTime*100)/100,
                    readyState:v.readyState, paused:v.paused};
        }""")
        log('video play')

        r['loop'] = page.evaluate("""async () => {
            const v = window.__frame.video;
            v.currentTime = 140.9;
            await new Promise(r=>setTimeout(r,400));
            const samples = [v.currentTime];
            for (let i=0;i<20;i++){ await new Promise(r=>setTimeout(r,120)); samples.push(Math.round(v.currentTime*100)/100); }
            return {samples, jumpedBack: samples.some((t,i)=> i>0 && samples[i-1] > 138 && t < 10),
                    paused: v.paused, ended: v.ended,
                    allInside: samples.every(t => t >= 1.9 && t <= 141.6)};
        }""")
        log('loop: jumpedBack=%s' % r['loop']['jumpedBack'])

        page.evaluate('() => window.__frame.hideUI()')
        page.wait_for_timeout(600)
        page.mouse.click(viewport['width'] / 2, viewport['height'] * 0.35)
        page.wait_for_timeout(350)
        vis = page.evaluate("() => document.body.classList.contains('ui-visible')")
        page.screenshot(path=f'{SHOTS}/{name}-3-hud.png')
        page.wait_for_timeout(4600)
        hidden = page.evaluate("() => document.body.classList.contains('ui-visible')")
        r['hud'] = {'shownOnTap': vis, 'hiddenAfter4s': not hidden}
        log('hud %s' % r['hud'])

        page.mouse.click(viewport['width'] / 2, viewport['height'] * 0.35)
        page.wait_for_timeout(400)
        clk1 = page.evaluate("() => document.getElementById('clock').classList.contains('on')")
        page.click('#btnClock')
        page.wait_for_timeout(600)
        clk2 = page.evaluate("() => document.getElementById('clock').classList.contains('on')")
        page.screenshot(path=f'{SHOTS}/{name}-4-noclock.png')
        page.click('#btnClock')
        r['clock'] = {'before': clk1, 'afterToggle': clk2}
        log('clock %s' % r['clock'])

        page.wait_for_timeout(300)
        page.click('#btnFit')
        page.wait_for_timeout(700)
        fit = page.evaluate("() => document.body.classList.contains('fit-contain')")
        page.screenshot(path=f'{SHOTS}/{name}-5-contain.png')
        page.click('#btnFit')
        r['fitToggle'] = fit
        log('fit %s' % fit)

        page.click('#btnMusic')
        page.wait_for_timeout(600)
        off = page.evaluate('() => window.__frame.state().musicOn')
        page.click('#btnMusic')
        page.wait_for_timeout(1200)
        on = page.evaluate('() => window.__frame.state().musicOn')
        r['musicToggle'] = {'off': off, 'on': on}
        log('music %s' % r['musicToggle'])

        page.wait_for_timeout(500)
        page.evaluate('() => window.__frame.hideUI()')
        page.wait_for_timeout(900)
        page.screenshot(path=f'{SHOTS}/{name}-6-clean.png')
        r['final'] = page.evaluate('() => window.__frame.state()')
        log('done')
        browser.close()

out = {'device': name, 'results': r, 'errors': errors}
json.dump(out, open(f'{SHOTS}/report-{name}.json', 'w'), ensure_ascii=False, indent=2)
print(json.dumps(out, ensure_ascii=False, indent=2))
sys.exit(0 if not errors else 1)
