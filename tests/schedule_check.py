#!/usr/bin/env python3
"""Winter Studio — four-phase day schedule check (local build).

  01:00–07:30 수면   dark curtain · faint centred clock · music off · canvas off
  07:30–09:30 모닝   bright studio · big clock · music on at 1.35× (min .85, cap 1)
  09:30–22:00 외출   nearly-off dark panel · music off · canvas off
  22:00–01:00 밤     bright studio · big clock · music at the listener's volume

Also checks the doubled clock, the automatic 07:30 / 09:30 boundaries, the
manual override in a dark phase, the HUD 자동 시간표 toggle and console errors.
"""
import json, os, sys, time

sys.path.insert(0, '/workspace/tools')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import harness, rangeserver
harness.page_env()
from playwright.sync_api import sync_playwright

APP = '/workspace/work/winter-office'
SHOTS = os.path.join(APP, 'shots')
os.makedirs(SHOTS, exist_ok=True)
T0 = time.time()
ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader",
        "--enable-unsafe-swiftshader", "--font-render-hinting=none",
        "--autoplay-policy=no-user-gesture-required", "--mute-audio"]
report, errors = [], []


def log(m):
    print(f"[{time.time()-T0:6.1f}s] {m}", flush=True)
    report.append(m)


def state(pg):
    return pg.evaluate("window.__frame.state()")


def clock_box(pg):
    return pg.evaluate("""() => { const c = document.getElementById('clock');
        const r = c.getBoundingClientRect(); const t = document.querySelector('#clock .t');
        const cs = getComputedStyle(t); const row = document.querySelector('#clock .row');
        return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y),
                cx: Math.round(r.x + r.width/2), cy: Math.round(r.y + r.height/2),
                font: parseFloat(cs.fontSize), color: cs.color,
                rowFont: parseFloat(getComputedStyle(row).fontSize),
                overlay: parseFloat(getComputedStyle(document.getElementById('sleep')).opacity),
                text: t.textContent}; }""")


def start_card(pg):
    return pg.evaluate("""() => { const s = document.getElementById('start');
        const vis = getComputedStyle(s).visibility;
        const q = document.querySelector('#start .quiet');
        return {hidden: s.classList.contains('hidden'), visibility: vis,
                quietShown: getComputedStyle(q).display, label: document.getElementById('qLabel').textContent,
                desc: document.getElementById('qDesc').textContent}; }""")


with rangeserver.server(root=APP, port=8793) as base:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                              headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))

        # ---------------- 0. the clock is twice its old reading size -------
        pg.goto(base + "/", wait_until="load")
        pg.wait_for_timeout(1800)
        # the page opens in whatever phase the clock is in now; measure the
        # doubled widget in the bright evening phase
        pg.evaluate("window.__frame.setTestTime(23, 0, 0)")
        pg.wait_for_timeout(1600)
        pg.evaluate("() => document.getElementById('start').classList.add('hidden')")
        pg.wait_for_timeout(900)
        cb = clock_box(pg)
        log("clock @" + json.dumps(cb, ensure_ascii=False))
        assert 74 <= cb["font"] <= 84, cb           # 41px before, 80px now (2x)
        assert 22 <= cb["rowFont"] <= 27, cb        # 12.5px before, 25px now
        assert cb["overlay"] == 0, cb

        # start the frame once, so music exists and the gesture is real
        pg.evaluate("() => document.getElementById('start').classList.remove('hidden')")
        pg.click("#btnStart")
        pg.wait_for_function("window.__frame.state().audioTime > 1.5", timeout=30000)
        s = state(pg)
        log("started: phase=%s music=%s vol=%.3f t=%.1f" % (s["phase"], not s["audioPaused"], s["audioVolume"], s["audioTime"]))
        assert s["audioPaused"] is False and s["audioError"] is None
        pg.screenshot(path=os.path.join(SHOTS, "phase-0-clock-2x.png"))

        # ---------------- 1. 03:00 sleep ----------------
        r = pg.evaluate("window.__frame.setTestTime(3, 0, 0)")
        pg.wait_for_timeout(3200)
        st = state(pg)
        cb = clock_box(pg)
        card = start_card(pg)
        log("03:00 -> " + json.dumps({"phase": st["phase"], "quiet": st["quiet"], "music": st["musicOn"],
                                      "audioPaused": st["audioPaused"], "animating": st["animating"],
                                      "overlay": cb["overlay"], "font": cb["font"], "color": cb["color"],
                                      "clock": cb["text"], "card": card["label"]}, ensure_ascii=False))
        assert st["phase"] == "sleep" and st["quiet"] is True, st
        assert st["audioPaused"] is True and st["musicOn"] is False, st
        assert st["animating"] is False, st
        assert cb["overlay"] >= 0.99, cb
        assert cb["text"] == "03:00", cb
        assert cb["font"] >= 90, cb                     # centred, nightly size
        assert abs(cb["cx"] - 1440 / 2) < 30, cb        # in the middle of the screen
        assert cb["color"].replace(" ", "") == "rgba(206,195,179,0.6)", cb
        assert card["quietShown"] == "block"            # brief card if reloaded now
        pg.screenshot(path=os.path.join(SHOTS, "phase-1-sleep-0300.png"))

        # ---------------- 2. 08:30 morning boost ----------------
        r = pg.evaluate("window.__frame.setTestTime(8, 30, 0)")
        pg.wait_for_timeout(4500)
        st = state(pg)
        cb = clock_box(pg)
        log("08:30 -> " + json.dumps({"phase": st["phase"], "quiet": st["quiet"], "musicOn": st["musicOn"],
                                      "audioPaused": st["audioPaused"], "vol": round(st["audioVolume"], 3),
                                      "base": st["baseVolume"], "eff": round(st["effectiveVolume"], 3),
                                      "animating": st["animating"], "overlay": cb["overlay"],
                                      "font": cb["font"], "clock": cb["text"]}, ensure_ascii=False))
        assert st["phase"] == "morning" and st["quiet"] is False, st
        assert st["audioPaused"] is False and st["animating"] is True, st
        assert abs(st["effectiveVolume"] - 0.85) < 0.02, st      # 0.62*1.35 = 0.837 -> floor 0.85
        assert abs(st["audioVolume"] - 0.85 ** 1.35) < 0.03, st  # element gain = v^1.35
        assert cb["overlay"] == 0 and cb["font"] >= 74, cb
        assert cb["text"] == "08:30", cb
        pg.screenshot(path=os.path.join(SHOTS, "phase-2-morning-0830.png"))

        # ---------------- 3. 15:00 away / power save ----------------
        r = pg.evaluate("window.__frame.setTestTime(15, 0, 0)")
        pg.wait_for_timeout(3200)
        st = state(pg)
        cb = clock_box(pg)
        card = start_card(pg)
        log("15:00 -> " + json.dumps({"phase": st["phase"], "quiet": st["quiet"], "audioPaused": st["audioPaused"],
                                      "musicOn": st["musicOn"], "animating": st["animating"],
                                      "overlay": cb["overlay"], "font": cb["font"], "color": cb["color"],
                                      "clock": cb["text"], "card": card["label"]}, ensure_ascii=False))
        assert st["phase"] == "day" and st["quiet"] is True, st
        assert st["audioPaused"] is True and st["musicOn"] is False and st["animating"] is False, st
        assert cb["overlay"] >= 0.99, cb
        assert cb["font"] <= 40 and cb["x"] < 120, cb  # corner, small, nearly off
        assert cb["color"].replace(" ", "") == "rgba(206,195,179,0.2)", cb
        assert card["quietShown"] == "block" and "외출" in card["label"], card
        pg.screenshot(path=os.path.join(SHOTS, "phase-3-away-1500.png"))

        # ---------------- 3b. manual override in the away phase ------------
        pg.evaluate("window.__frame.showUI()")
        pg.click("#btnPlay")
        pg.wait_for_timeout(4000)
        st = state(pg)
        log("15:00 override (HUD play) -> " + json.dumps({"phase": st["phase"], "override": st["overridePhase"],
                                                          "quiet": st["quiet"], "musicOn": st["musicOn"],
                                                          "audioPaused": st["audioPaused"], "animating": st["animating"],
                                                          "vol": round(st["audioVolume"], 3)}, ensure_ascii=False))
        assert st["phase"] == "manual" and st["quiet"] is False, st
        assert st["audioPaused"] is False and st["animating"] is True, st
        assert abs(st["audioVolume"] - 0.62 ** 1.35) < 0.03, st
        pg.screenshot(path=os.path.join(SHOTS, "phase-3b-away-override.png"))

        # ---------------- 4. 23:00 evening ----------------
        r = pg.evaluate("window.__frame.setTestTime(23, 0, 0)")
        pg.wait_for_timeout(4000)
        st = state(pg)
        cb = clock_box(pg)
        log("23:00 -> " + json.dumps({"phase": st["phase"], "quiet": st["quiet"], "musicOn": st["musicOn"],
                                      "audioPaused": st["audioPaused"], "vol": round(st["audioVolume"], 3),
                                      "overlay": cb["overlay"], "font": cb["font"], "clock": cb["text"]}, ensure_ascii=False))
        assert st["phase"] == "evening" and st["quiet"] is False, st
        assert st["audioPaused"] is False and st["animating"] is True, st
        assert abs(st["audioVolume"] - 0.62 ** 1.35) < 0.03, st   # no boost at night
        assert cb["overlay"] == 0 and cb["font"] >= 74, cb
        pg.screenshot(path=os.path.join(SHOTS, "phase-4-evening-2300.png"))

        # ---------------- 5. the boundaries fire by themselves -------------
        # 01:00 sleep -> music stops
        pg.evaluate("window.__frame.setTestTime(0, 59, 45)")
        pg.wait_for_timeout(1200)
        before = state(pg)
        pg.wait_for_timeout(18000)
        after = state(pg)
        log("00:59:45 -> phase %s (music %s) | +16s -> %s (music paused %s, animating %s)" % (
            before["phase"], not before["audioPaused"], after["phase"], after["audioPaused"], after["animating"]))
        assert before["phase"] == "evening" and after["phase"] == "sleep", (before["phase"], after["phase"])
        assert after["audioPaused"] is True and after["animating"] is False

        # 07:30 morning -> music back, a little louder
        pg.evaluate("window.__frame.setTestTime(7, 29, 40)")
        pg.wait_for_timeout(1200)
        before = state(pg)
        pg.wait_for_function("window.__frame.state().phase === 'morning'", timeout=40000)
        pg.wait_for_function("window.__frame.state().audioPaused === false", timeout=30000)
        pg.wait_for_timeout(2600)
        after = state(pg)
        log("07:29:40 -> %s | crossed 07:30 -> %s music paused=%s vol=%.3f toast=%r" % (
            before["phase"], after["phase"], after["audioPaused"], after["audioVolume"],
            pg.evaluate("() => document.getElementById('toast').textContent")))
        assert before["phase"] == "sleep" and after["phase"] == "morning"
        assert after["audioPaused"] is False and after["animating"] is True
        assert abs(after["audioVolume"] - 0.85 ** 1.35) < 0.03, after["audioVolume"]

        # 09:30 away -> music off again
        pg.evaluate("window.__frame.setTestTime(9, 29, 40)")
        pg.wait_for_function("window.__frame.state().phase === 'day'", timeout=40000)
        pg.wait_for_timeout(1800)
        after = state(pg)
        log("crossed 09:30 -> %s music paused=%s animating=%s" % (after["phase"], after["audioPaused"], after["animating"]))
        assert after["phase"] == "day" and after["audioPaused"] is True and after["animating"] is False

        # ---------------- 6. HUD 자동 시간표 toggle ----------------
        pg.evaluate("window.__frame.showUI()")
        pg.click("#btnAuto")
        pg.wait_for_timeout(4000)
        st = state(pg)
        log("자동 시간표 off -> " + json.dumps({"auto": st["autoSchedule"], "phase": st["phase"],
                                               "quiet": st["quiet"], "musicOn": st["musicOn"],
                                               "audioPaused": st["audioPaused"], "animating": st["animating"]}, ensure_ascii=False))
        assert st["autoSchedule"] is False and st["quiet"] is False and st["audioPaused"] is False
        pg.screenshot(path=os.path.join(SHOTS, "phase-5-auto-off.png"))
        pg.evaluate("window.__frame.showUI()")
        pg.click("#btnAuto")
        pg.wait_for_timeout(3000)
        st = state(pg)
        log("자동 시간표 on again -> " + json.dumps({"auto": st["autoSchedule"], "phase": st["phase"],
                                                    "quiet": st["quiet"], "audioPaused": st["audioPaused"]}, ensure_ascii=False))
        assert st["autoSchedule"] is True and st["phase"] == "day" and st["quiet"] is True

        # ---------------- 7. console cleanliness ----------------
        errors[:] = [e for e in errors if "favicon" not in e]
        aborts = [e for e in errors if "/assets/audio/" in e and "ERR_ABORTED" in e]
        errors[:] = [e for e in errors if e not in aborts]
        log("aborted media requests: %d | console/page errors: %d" % (len(aborts), len(errors)))
        if errors:
            log("ERRORS: " + json.dumps(errors, ensure_ascii=False))
        b.close()

print(json.dumps({"steps": report, "errors": errors}, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if not errors else "FAIL")
