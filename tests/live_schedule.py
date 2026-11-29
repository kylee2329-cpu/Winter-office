#!/usr/bin/env python3
"""Winter Studio — live (GitHub Pages) check of the doubled clock and the
four-phase day schedule.

  ?testHour=23 → 밤 감상 : bright studio, 80px clock, music at the listener's volume
  ?testHour=3  → 수면    : dark curtain, centred faint clock, music stopped, canvas stopped
  ?testHour=8  → 모닝    : bright studio, music back with the 1.35× boost (min .85)
  ?testHour=15 → 외출    : nearly-off dark panel, music stopped, canvas stopped
  plus: the 07:30 crossing resumes the music by itself, HUD 자동 시간표 toggle,
        manual override in the away phase, zero console errors.
"""
import json, os, sys, time

sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness
harness.page_env()
from playwright.sync_api import sync_playwright

URL = "https://kylee2329-cpu.github.io/Winter-office/"
SHOTS = "/workspace/work/winter-office/shots"
os.makedirs(SHOTS, exist_ok=True)
T0 = time.time()
ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
report, errors = [], []


def log(m):
    print(f"[{time.time()-T0:6.1f}s] {m}", flush=True)
    report.append(m)


def st(pg):
    return pg.evaluate("window.__frame.state()")


def clock(pg):
    return pg.evaluate("""() => { const c = document.getElementById('clock');
        const r = c.getBoundingClientRect(); const t = document.querySelector('#clock .t');
        const cs = getComputedStyle(t);
        return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y),
                cx: Math.round(r.x + r.width / 2), cy: Math.round(r.y + r.height / 2),
                font: parseFloat(cs.fontSize), color: cs.color,
                overlay: parseFloat(getComputedStyle(document.getElementById('sleep')).opacity),
                text: t.textContent}; }""")


with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                          headless=True, args=ARGS)

    def open_phase(qs, name):
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        pg.goto(URL + qs, wait_until="load")
        pg.wait_for_timeout(2200)
        pg.screenshot(path=os.path.join(SHOTS, name + "-login.png"))
        pg.evaluate("() => document.getElementById('start').classList.add('hidden')")
        pg.wait_for_timeout(900)
        cb = clock(pg)
        s = st(pg)
        return ctx, pg, cb, s

    # ---------------- 밤 감상 23:00 : 2× clock on the bright studio ----------
    ctx, pg, cb, s = open_phase("?testHour=23&testMin=0", "live-4-evening-2300")
    log("live 23:00 clock: " + json.dumps(cb, ensure_ascii=False))
    assert s["phase"] == "evening" and 74 <= cb["font"] <= 84 and cb["overlay"] == 0, (s["phase"], cb)
    assert cb["text"] == "23:00"
    pg.evaluate("() => document.getElementById('start').classList.remove('hidden')")
    pg.click("#btnStart")
    pg.wait_for_function("window.__frame.state().audioTime > 2.0", timeout=30000)
    s = st(pg)
    log("live 23:00 music: " + json.dumps({k: s[k] for k in ("audioPaused", "audioTime", "audioVolume",
                                                             "trackTitle", "audioError")}, ensure_ascii=False))
    assert s["audioPaused"] is False and s["audioError"] is None
    assert abs(s["audioVolume"] - 0.62 ** 1.35) < 0.04, s["audioVolume"]
    pg.screenshot(path=os.path.join(SHOTS, "live-4-evening-2300.png"))
    ctx.close()

    # ---------------- 수면 03:00 : dark, silent, still -----------------------
    ctx, pg, cb, s = open_phase("?testHour=3&testMin=0", "live-1-sleep-0300-card")
    log("live 03:00 sleep: " + json.dumps({"phase": s["phase"], "quiet": s["quiet"], "animating": s["animating"],
                                           "musicOn": s["musicOn"], "overlay": cb["overlay"],
                                           "font": cb["font"], "color": cb["color"], "clock": cb["text"],
                                           "card": pg.evaluate("() => document.getElementById('qLabel').textContent")},
                                          ensure_ascii=False))
    assert s["phase"] == "sleep" and s["quiet"] is True, s
    assert cb["overlay"] >= 0.99 and cb["font"] >= 88, cb
    assert abs(cb["cx"] - 720) < 30 and abs(cb["cy"] - 450) < 60, cb   # centred
    assert cb["color"].replace(" ", "") == "rgba(206,195,179,0.6)"
    pg.evaluate("() => document.getElementById('start').classList.remove('hidden')")
    pg.click("#btnQuiet")                                   # 시계만 보기
    pg.wait_for_timeout(1800)
    s = st(pg)
    cb = clock(pg)
    log("live 03:00 after 화면 꺼 두기: clockOpacity=%s animating=%s music=%s overlay=%.2f" % (
        pg.evaluate("() => getComputedStyle(document.getElementById('clock')).opacity"),
        s["animating"], s["musicOn"], cb["overlay"]))
    assert s["animating"] is False and s["audioPaused"] in (True, None)
    pg.screenshot(path=os.path.join(SHOTS, "live-1-sleep-0300.png"))

    # 03:00 -> 08:30 morning boost, by hand on the clock
    pg.evaluate("window.__frame.setTestTime(8, 30, 0)")
    pg.wait_for_timeout(4200)
    s = st(pg)
    log("live 08:30 morning: " + json.dumps({"phase": s["phase"], "quiet": s["quiet"], "musicOn": s["musicOn"],
                                             "audioPaused": s["audioPaused"], "vol": round(s["audioVolume"], 3),
                                             "eff": round(s["effectiveVolume"], 3), "animating": s["animating"],
                                             "overlay": clock(pg)["overlay"]}, ensure_ascii=False))
    assert s["phase"] == "morning" and s["quiet"] is False, s
    assert s["audioPaused"] is False and s["animating"] is True, s
    assert abs(s["audioVolume"] - 0.85 ** 1.35) < 0.03, s["audioVolume"]
    pg.screenshot(path=os.path.join(SHOTS, "live-2-morning-0830.png"))

    # ---------------- 외출 15:00 -------------------------------------------
    pg.evaluate("window.__frame.setTestTime(15, 0, 0)")
    pg.wait_for_timeout(3200)
    cb = clock(pg)
    s = st(pg)
    log("live 15:00 away: " + json.dumps({"phase": s["phase"], "quiet": s["quiet"], "audioPaused": s["audioPaused"],
                                          "animating": s["animating"], "overlay": cb["overlay"],
                                          "font": cb["font"], "color": cb["color"], "clock": cb["text"]},
                                         ensure_ascii=False))
    assert s["phase"] == "day" and s["quiet"] is True, s
    assert s["audioPaused"] is True and s["animating"] is False, s
    assert cb["overlay"] >= 0.99 and cb["font"] <= 40 and cb["x"] < 120, cb
    pg.screenshot(path=os.path.join(SHOTS, "live-3-away-1500.png"))

    # manual override from the HUD in the away phase
    pg.evaluate("window.__frame.showUI()")
    pg.click("#btnPlay")
    pg.wait_for_timeout(4200)
    s = st(pg)
    log("live 15:00 override: " + json.dumps({"phase": s["phase"], "quiet": s["quiet"], "musicOn": s["musicOn"],
                                              "audioPaused": s["audioPaused"], "animating": s["animating"]}, ensure_ascii=False))
    assert s["phase"] == "manual" and s["audioPaused"] is False and s["animating"] is True, s
    pg.screenshot(path=os.path.join(SHOTS, "live-3b-away-override.png"))

    # ---------------- 07:30 crossing : music comes back by itself -----------
    pg.evaluate("window.__frame.setTestTime(7, 29, 30)")
    pg.wait_for_timeout(1500)
    before = st(pg)
    pg.wait_for_function("window.__frame.state().phase === 'morning'", timeout=40000)
    pg.wait_for_function("window.__frame.state().audioPaused === false", timeout=30000)
    pg.wait_for_timeout(2600)
    after = st(pg)
    toast = pg.evaluate("() => document.getElementById('toast').textContent")
    log("live 07:29:30 -> %s | crossed 07:30 -> %s music paused=%s vol=%.3f animating=%s toast=%r" % (
        before["phase"], after["phase"], after["audioPaused"], after["audioVolume"], after["animating"], toast))
    assert before["phase"] == "sleep" and after["phase"] == "morning", (before["phase"], after["phase"])
    assert after["audioPaused"] is False and after["animating"] is True
    assert abs(after["audioVolume"] - 0.85 ** 1.35) < 0.03, after["audioVolume"]
    pg.screenshot(path=os.path.join(SHOTS, "live-5-morning-autowake.png"))

    # ---------------- HUD 자동 시간표 toggle ---------------------------------
    pg.evaluate("window.__frame.showUI()")
    pg.click("#btnAuto")
    pg.wait_for_timeout(3500)
    s = st(pg)
    log("live auto off: " + json.dumps({"auto": s["autoSchedule"], "quiet": s["quiet"],
                                        "audioPaused": s["audioPaused"]}, ensure_ascii=False))
    assert s["autoSchedule"] is False and s["quiet"] is False and s["audioPaused"] is False
    pg.evaluate("window.__frame.showUI()")
    pg.click("#btnAuto")
    pg.wait_for_timeout(3000)
    s = st(pg)
    log("live auto on again: " + json.dumps({"auto": s["autoSchedule"], "phase": s["phase"],
                                             "quiet": s["quiet"]}, ensure_ascii=False))
    # the rehearsed clock sits just after 07:30 by now
    assert s["autoSchedule"] is True and s["phase"] in ("morning", "day"), s

    # ---------------- service worker v6 ------------------------------------
    sw = pg.evaluate("""async () => { const keys = await caches.keys();
        const regs = await navigator.serviceWorker.getRegistrations();
        return {keys, state: regs[0] && regs[0].active && regs[0].active.state}; }""")
    log("live sw: " + json.dumps(sw))
    assert any("winter-studio-v6" in k for k in sw["keys"]), sw

    errors[:] = [e for e in errors if "favicon" not in e]
    aborts = [e for e in errors if "/assets/audio/" in e and "ERR_ABORTED" in e]
    errors[:] = [e for e in errors if e not in aborts]
    log("aborted media requests: %d | console/page errors: %d" % (len(aborts), len(errors)))
    if errors:
        log("ERRORS: " + json.dumps(errors, ensure_ascii=False))
    ctx.close()
    b.close()

print(json.dumps({"steps": report, "errors": errors}, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if not errors else "FAIL")
