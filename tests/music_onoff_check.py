#!/usr/bin/env python3
"""Winter Studio — 시간표 음악 ON/OFF 버그 수정 검증 (로컬 빌드).

확인하는 것
  1. 23:55 밤 감상(음악 ON) → 01:00 수면 : music.isOn === false, audio.paused === true
  2. 07:29:50 수면 → 07:30 모닝(경계 타이머가 직접 넘김) : 음악 자동 ON + 볼륨 부스트
  3. 09:29:50 모닝 → 09:30 외출 : 음악 자동 OFF
  4. 21:59:50 외출 → 22:00 밤 : 음악 자동 ON
  5. 02:00 어두운 시간대에서 btnQuiet("시계만 보기") → 07:30 : 음악 자동 ON
  6. 재생 로드 중 pause() 레이스 : 뒤늦게 resolve된 play()가 음악을 되살리지 않는지
  7. 새로고침(SW 갱신 리로드) 뒤에도 액자 모드 유지 (시작 카드로 돌아가지 않음)
  8. 콘솔/페이지 에러 0건

자동재생 정책 플래그(--autoplay-policy=no-user-gesture-required)는 일부러 넣지 않는다.
버튼 클릭은 진짜 사용자 제스처이므로, 실제 기기와 같은 조건에서 검증된다.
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
        "--enable-unsafe-swiftshader", "--font-render-hinting=none", "--mute-audio"]
report, errors, failed = [], [], []


def log(m):
    print(f"[{time.time()-T0:6.1f}s] {m}", flush=True)
    report.append(m)


def st(pg):
    return pg.evaluate("window.__frame.state()")


def summary(s):
    return {k: s[k] for k in ("phase", "quiet", "musicOn", "audioPaused", "audioVolume",
                              "effectiveVolume", "animating", "started", "paused",
                              "musicUserOff", "audioError", "audioTime")}


def wait_phase(pg, name, timeout=40000):
    pg.wait_for_function(
        "n => window.__frame.state().phase === n", arg=name, timeout=timeout)


def wait_playing(pg, timeout=30000):
    pg.wait_for_function("window.__frame.state().audioPaused === false", timeout=timeout)
    pg.wait_for_function("window.__frame.state().audioTime > 0.4", timeout=timeout)


with rangeserver.server(root=APP, port=8794) as base:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/workspace/tools/chrome/chrome-linux64/chrome",
                              headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.set_default_timeout(30000)
        pg.on("console", lambda m: errors.append("console:" + m.text) if m.type == "error" else None)
        pg.on("pageerror", lambda e: errors.append("pageerror:" + str(e)))
        pg.on("requestfailed", lambda r: failed.append(r.url[:120] + " | " + str(r.failure)))

        # ---------------- 1. 23:55 밤 감상, 음악 ON → 01:00 수면 --------------
        pg.goto(base + "/?testHour=23&testMin=55", wait_until="load")
        pg.wait_for_timeout(2000)
        pg.click("#btnStart")
        wait_playing(pg)
        pg.wait_for_timeout(2500)          # 볼륨 램프가 끝날 때까지
        s = st(pg)
        log("1) 23:55 시작 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "evening" and s["musicOn"] is True, s
        assert s["audioPaused"] is False, s
        pg.screenshot(path=os.path.join(SHOTS, "m-1-evening-2355.png"))

        pg.evaluate("window.__frame.setTestTime(0, 59, 45, 0)")
        wait_phase(pg, "sleep")
        pg.wait_for_timeout(2500)          # 0.5초 페이드아웃 + 여유
        s = st(pg)
        log("1) 01:00 경계 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "sleep" and s["musicOn"] is False, s
        assert s["audioPaused"] is True, s          # 실제로 소리가 멈췄는가
        assert s["animating"] is False, s
        pg.screenshot(path=os.path.join(SHOTS, "m-2-sleep-0100.png"))

        # ---------------- 2. 07:30 모닝 : 음악 자동 ON + 부스트 ----------------
        pg.evaluate("window.__frame.setTestTime(7, 29, 50, 0)")
        wait_phase(pg, "morning")
        wait_playing(pg)
        pg.wait_for_timeout(3200)          # 2.2초 페이드인 + 부스트 적용
        s = st(pg)
        log("2) 07:30 경계 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "morning" and s["musicOn"] is True, s
        assert s["audioPaused"] is False, s
        assert abs(s["effectiveVolume"] - 0.85) < 0.02, s      # 0.62 * 1.35 -> 바닥 0.85
        assert abs(s["audioVolume"] - 0.85 ** 1.35) < 0.03, s  # 엘리먼트 게인
        pg.screenshot(path=os.path.join(SHOTS, "m-3-morning-0730.png"))

        # ---------------- 3. 09:30 외출 : 음악 자동 OFF ------------------------
        pg.evaluate("window.__frame.setTestTime(9, 29, 50, 0)")
        wait_phase(pg, "day")
        pg.wait_for_timeout(2500)
        s = st(pg)
        log("3) 09:30 경계 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "day" and s["musicOn"] is False and s["audioPaused"] is True, s
        assert s["animating"] is False, s

        # ---------------- 4. 22:00 밤 : 음악 자동 ON --------------------------
        pg.evaluate("window.__frame.setTestTime(21, 59, 50, 0)")
        wait_phase(pg, "evening")
        wait_playing(pg)
        pg.wait_for_timeout(3200)
        s = st(pg)
        log("4) 22:00 경계 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "evening" and s["musicOn"] is True and s["audioPaused"] is False, s
        assert abs(s["audioVolume"] - 0.62 ** 1.35) < 0.03, s   # 밤에는 부스트 없음
        pg.screenshot(path=os.path.join(SHOTS, "m-4-evening-2200.png"))

        # ---------------- 6. 재생 로드 중 pause() 레이스 ----------------------
        # 다음 곡의 play()를 붙잡아 두고, 그 사이 시간표를 어둡게 만든 뒤
        # 늦게 resolve시킨다. 수정 전에는 이때 음악이 볼륨을 올리며 되살아났다.
        pg.evaluate("""() => {
            const m = window.__frame.engine();
            const el = m.audio;
            const realPlay = el.play.bind(el);
            window.__race = { hit: false };
            el.play = function () {
              window.__race.hit = true;
              return new Promise(function (resolve) {
                window.__raceGate = function () { realPlay().then(resolve, resolve); };
              });
            };
            m.next();                       // startNext(): el.play()가 붙잡힌다
        }""")
        pg.wait_for_function("window.__race && window.__race.hit === true", timeout=5000)
        pg.wait_for_timeout(400)
        pg.evaluate("window.__frame.setTestTime(1, 0, 0)")   # 01:00 수면, 로드 중
        pg.wait_for_timeout(1500)
        pg.evaluate("window.__raceGate()")                   # 늦게 resolve
        pg.wait_for_timeout(2500)
        s = st(pg)
        race_vol = pg.evaluate("() => window.__frame.engine().audio.volume")
        log("6) 레이스(수면 중 늦은 play resolve) -> " + json.dumps(
            {**summary(s), "audioElementVolume": round(race_vol, 3)}, ensure_ascii=False))
        assert s["musicOn"] is False and s["audioPaused"] is True, s
        assert race_vol == 0, race_vol                       # 볼륨 램프가 시작되지 않았다
        pg.evaluate("() => { const el = window.__frame.engine().audio; delete el.play; }")

        # ---------------- 5. 02:00 어두운 시간대 → btnQuiet → 07:30 ----------
        # 새로 설치한 패드처럼 저장된 상태를 지우고 시작 카드부터
        pg.evaluate("() => localStorage.clear()")
        pg.goto(base + "/?testHour=2&testMin=0", wait_until="load")
        pg.wait_for_timeout(2200)
        s = st(pg)
        log("5) 02:00 시작 카드 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "sleep" and s["started"] is False, s
        pg.click("#btnQuiet")                                # 시계만 보기
        pg.wait_for_timeout(1500)
        s = st(pg)
        log("5) btnQuiet 뒤 -> " + json.dumps(
            {**summary(s), "card": pg.evaluate("() => document.getElementById('start').classList.contains('hidden')")},
            ensure_ascii=False))
        assert s["started"] is True and s["musicOn"] is False, s
        assert s["audioPaused"] in (True, None), s
        pg.screenshot(path=os.path.join(SHOTS, "m-5-quiet-0200.png"))

        pg.evaluate("window.__frame.setTestTime(7, 29, 50, 0)")
        wait_phase(pg, "morning")
        wait_playing(pg)                                     # 여기가 핵심: 자동 재생
        pg.wait_for_timeout(3200)
        s = st(pg)
        log("5) btnQuiet 뒤 07:30 -> " + json.dumps(summary(s), ensure_ascii=False))
        assert s["phase"] == "morning" and s["musicOn"] is True and s["audioPaused"] is False, s
        assert abs(s["audioVolume"] - 0.85 ** 1.35) < 0.03, s
        pg.screenshot(path=os.path.join(SHOTS, "m-6-quiet-to-morning.png"))

        # ---------------- 7. 새로고침(SW 리로드) 뒤에도 액자 모드 -------------
        pg.reload(wait_until="load")
        pg.wait_for_timeout(2500)
        s = st(pg)
        card = pg.evaluate("""() => { const s = document.getElementById('start');
            return {hidden: s.classList.contains('hidden'), framing: document.body.classList.contains('framing')}; }""")
        log("7) 새로고침 뒤 -> " + json.dumps({**summary(s), **card}, ensure_ascii=False))
        assert s["started"] is True, s
        assert card["hidden"] is True and card["framing"] is True, card
        pg.screenshot(path=os.path.join(SHOTS, "m-7-after-reload.png"))

        # ---------------- 8. 서비스 워커 v7 + 콘솔 ---------------------------
        sw = pg.evaluate("""async () => { const keys = await caches.keys();
            const regs = await navigator.serviceWorker.getRegistrations();
            return {keys, state: regs[0] && regs[0].active && regs[0].active.state}; }""")
        log("8) sw: " + json.dumps(sw))
        assert any("winter-studio-v7" in k for k in sw["keys"]), sw

        errors[:] = [e for e in errors if "favicon" not in e]
        aborts = [e for e in errors if "/assets/audio/" in e and "ERR_ABORTED" in e]
        errors[:] = [e for e in errors if e not in aborts]
        log("중단된 미디어 요청: %d | 콘솔/페이지 에러: %d" % (len(aborts), len(errors)))
        if failed:
            log("실패한 요청: " + json.dumps(failed, ensure_ascii=False))
        if errors:
            log("ERRORS: " + json.dumps(errors, ensure_ascii=False))
        b.close()

print(json.dumps({"steps": report, "errors": errors}, ensure_ascii=False, indent=1))
print("RESULT:", "PASS" if not errors else "FAIL")
