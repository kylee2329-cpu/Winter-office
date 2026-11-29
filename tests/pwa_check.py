#!/usr/bin/env python3
"""PWA 셸 · 서비스워커 · Wake Lock · 매니페스트 확인 + 최종 스크린샷"""
import sys, os, json
sys.path.insert(0, '/workspace/tools'); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

APP='/workspace/work/winter-office'; SHOTS=f'{APP}/shots'
ARGS=["--no-sandbox","--disable-dev-shm-usage","--use-gl=swiftshader","--enable-unsafe-swiftshader",
      "--font-render-hinting=none","--autoplay-policy=no-user-gesture-required","--mute-audio"]
out={}
with rangeserver.server(root=APP, port=8792) as base:
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",headless=True,args=ARGS)
        ctx=b.new_context(viewport={'width':1280,'height':800})
        pg=ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append('console:'+m.text) if m.type=='error' else None)
        pg.goto(base + '/?testHour=23&testMin=0', wait_until='load'); pg.wait_for_timeout(2500)

        out['manifest']=pg.evaluate("""async()=>{const r=await fetch('manifest.webmanifest'); const j=await r.json();
            return {status:r.status, name:j.name, display:j.display, icons:j.icons.length, start_url:j.start_url};}""")
        out['sw']=pg.evaluate("""async()=>{
            const regs=await navigator.serviceWorker.getRegistrations();
            const keys=await caches.keys();
            let cached=[]; if(keys.length){const c=await caches.open(keys[0]); cached=(await c.keys()).map(r=>new URL(r.url).pathname);}
            return {registrations:regs.length, scope: regs[0]&&regs[0].scope, caches:keys, cached};}""")
        out['wakeLock']=pg.evaluate("""async()=>{
            if(!('wakeLock' in navigator)) return {supported:false};
            try{ const s=await navigator.wakeLock.request('screen'); s.release(); return {supported:true, ok:true}; }
            catch(e){ return {supported:true, ok:false, err:String(e)}; }}""")
        out['media']=pg.evaluate("""()=>{const v=document.getElementById('stage');
            return {videoWidth:v.videoWidth, videoHeight:v.videoHeight, duration:v.duration, loopWindow:'2.0-141.5'};}""")

        pg.click('#btnStart'); pg.wait_for_timeout(2200)
        pg.screenshot(path=f'{SHOTS}/final-tablet-frame.png')
        pg.evaluate('()=>window.__frame.showUI()'); pg.wait_for_timeout(500)
        pg.screenshot(path=f'{SHOTS}/final-tablet-hud.png')
        pg.evaluate('()=>window.__frame.hideUI()'); pg.wait_for_timeout(700)
        out['errors']=errs
        ctx.close()

        ctx2=b.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        pg2=ctx2.new_page(); pg2.goto(base + '/?testHour=23&testMin=0', wait_until='load'); pg2.wait_for_timeout(2000)
        pg2.screenshot(path=f'{SHOTS}/final-mobile-start.png')
        pg2.click('#btnStart'); pg2.wait_for_timeout(2000)
        pg2.evaluate('()=>window.__frame.showUI()'); pg2.wait_for_timeout(400)
        pg2.screenshot(path=f'{SHOTS}/final-mobile-hud.png')
        b.close()
print(json.dumps(out, ensure_ascii=False, indent=2))
