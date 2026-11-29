#!/usr/bin/env python3
"""Winter Studio — upgrade path check: a pad that already has winter-studio-v1
must stop serving the old synthesised music.js after the new build lands.

Serves the previous commit (3fec5c0) on a port, lets its service worker install,
then swaps the same origin to the current working tree and reloads.
"""
import json, os, subprocess, sys, time

sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

REPO = '/workspace/work/winter-office'
OLD = '/workspace/work/winter-office-qa/site'
OLD_REV = '3fec5c0'
PORT = 8796
ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required"]


def build_old_tree():
    if os.path.isdir(OLD):
        subprocess.run(['rm', '-rf', OLD], check=True)
    os.makedirs(OLD)
    files = subprocess.run(['git', 'ls-tree', '-r', '--name-only', OLD_REV],
                           cwd=REPO, capture_output=True, text=True, check=True).stdout.split()
    for f in files:
        if f.startswith('assets/audio/'):
            continue
        dst = os.path.join(OLD, f)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        blob = subprocess.run(['git', 'show', f'{OLD_REV}:{f}'], cwd=REPO,
                              capture_output=True, check=True).stdout
        open(dst, 'wb').write(blob)
    print('old tree files:', len(files))


def overlay_new_tree():
    for name in ('index.html', 'sw.js', 'manifest.webmanifest', 'README.md'):
        subprocess.run(['cp', os.path.join(REPO, name), os.path.join(OLD, name)], check=True)
    os.makedirs(os.path.join(OLD, 'js'), exist_ok=True)
    for name in ('music.js', 'app.js', 'scene.js'):
        subprocess.run(['cp', os.path.join(REPO, 'js', name), os.path.join(OLD, 'js', name)], check=True)
    subprocess.run(['cp', os.path.join(REPO, 'assets', 'window-mask.png'),
                    os.path.join(OLD, 'assets', 'window-mask.png')], check=True)
    subprocess.run(['cp', '-r', os.path.join(REPO, 'assets', 'audio'), os.path.join(OLD, 'assets')], check=True)


build_old_tree()

with rangeserver.server(root=OLD, port=PORT) as base:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                              headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": 1100, "height": 700})
        pg = ctx.new_page()
        pg.set_default_timeout(25000)
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)

        pg.goto(base + '/', wait_until='load')
        pg.wait_for_function("navigator.serviceWorker.controller !== null", timeout=20000)
        pg.wait_for_timeout(1500)
        old = pg.evaluate("""async () => { const keys = await caches.keys();
            const c = await caches.open(keys[0]);
            const r = await c.match('/js/music.js');
            const txt = r ? await r.text() : '';
            return {keys, engine: !!window.MusicEngine, synth: /Web Audio API|buildCycle/.test(txt),
                    size: txt.length}; }""")
        print('v1 installed:', json.dumps(old))
        assert any('v1' in k for k in old['keys']), old

        # ---- ship the new build on the same origin ----
        overlay_new_tree()
        pg.reload(wait_until='load')
        pg.wait_for_timeout(2500)
        for _ in range(20):
            st = pg.evaluate("""async () => { const r = await navigator.serviceWorker.getRegistration();
                return {active: r && r.active && r.active.state, keys: await caches.keys()}; }""")
            if st['active'] == 'activated' and not any('v1' in k for k in st['keys']):
                break
            pg.wait_for_timeout(700)
        print('after update, first reload:', json.dumps(st))

        # the pad reloads itself when hidden; here we simply reload again
        pg.reload(wait_until='load')
        pg.wait_for_timeout(2500)
        new = pg.evaluate("""async () => {
            const keys = await caches.keys();
            const r = await fetch('/js/music.js'); const txt = await r.text();
            return {keys, tracks: window.MusicEngine && window.MusicEngine.TRACKS ? window.MusicEngine.TRACKS.length : 0,
                    synth: /buildCycle|createConvolver/.test(txt), size: txt.length,
                    first: window.MusicEngine && window.MusicEngine.TRACKS ? window.MusicEngine.TRACKS[0].src : null};
        }""")
        print('after update, next load:', json.dumps(new))
        pg.wait_for_function("window.__frame.state().sceneMask === true", timeout=15000)
        print('snow mask live after upgrade:', pg.evaluate(
            "() => ({flakes: window.__frame.state().sceneFlakes, mask: window.__frame.state().sceneMask})"))
        assert any('v4' in k for k in new['keys']), new
        assert not any('v1' in k for k in new['keys']), new
        assert new['tracks'] == 4, new
        assert new['synth'] is False, new

        pg.click('#btnStart')
        pg.wait_for_function("window.__frame.state().audioTime > 1.5", timeout=25000)
        s = pg.evaluate("window.__frame.state()")
        print('plays after upgrade:', json.dumps({k: s[k] for k in ('trackTitle', 'audioTime', 'audioPaused',
                                                                    'audioReadyState', 'audioError')}, ensure_ascii=False))
        assert s['audioPaused'] is False and s['audioError'] is None and s['audioTime'] > 1.5
        errors = [e for e in errors if 'favicon' not in e]
        print('errors:', errors)
        b.close()

print('RESULT:', 'PASS')
