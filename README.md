# 포츄아 호숫가 온실 · Pochua Office

사무실 패드용 16:9 디지털 액자(PWA)입니다. 승인된 시안 `pochua-02-lake-greenhouse`를 배경으로 쓰고, 시안에 그려져 있던 예시 시계·날씨 문구는 그림에서 지운 뒤 실제 시각과 광교·영통 날씨로 바꿔 표시합니다.

주소: https://kylee2329-cpu.github.io/Winter-office/

## 동작

- **시계**: 서울 시각(UTC+9, 기기 시간대와 무관), 24시간제.
- **날씨**: 광교호수공원 원천호수 중심 고정 지점(37.282, 127.065). [MET Norway Locationforecast 2.0](https://api.met.no/)을 씁니다. 키가 필요 없고, CC BY 4.0 출처 표기를 지키면 상업적 이용도 허용됩니다. 화면 오른쪽 아래와 출처 창에 표기합니다. 표시값은 **예보**이며 화면에 예보 HH:MM 기준으로 적습니다. 기온은 앞뒤 1시간 예보를 현재 시각으로 보간하고, 강수는 강수 X.Xmm/시간 (HH–HH시) 형식의 현재 시간대 예보량입니다. 키 없이 상업적으로 재사용할 수 있고 CORS가 되는 광교 인근 실측 자료는 확인되지 않았습니다. 기상청·에어코리아는 서비스키가 필요하고, 자료가 나오는 가장 가까운 METAR(RKSO 오산)는 약 21 km 떨어져 있고 CORS도 없어 쓰지 않습니다.
  - 응답의 `Expires`를 지키고 `If-Modified-Since`를 보냅니다. 갱신은 10분보다 자주 하지 않고 보통 30분 간격입니다. 마지막 정상 데이터는 localStorage에 둡니다.
  - 오류나 오프라인일 때는 마지막 값을 "마지막 갱신 HH:MM · 연결 확인 중"으로 표시합니다. 데이터가 없으면 "날씨 연결 안 됨"으로 표시하고 5분 뒤 다시 시도합니다.
- **운영 시간**: 서울 기준 월~금 **09:30:00 이상 18:00:00 미만**에만 깨어 있습니다(애니메이션·음악 ON). 평일 18:00~다음 날 09:30과 토·일 종일은 **수면 모드**입니다. 수면 모드에서는 화면을 어둡게 덮고 시계와 날씨만 희미하게 남깁니다. 애니메이션(`GreenhouseFX.set({active:false})`)과 음악(`OfficeMusic.setOfficeOpen(false)`)을 끄고, 경계 시각에 자동으로 다시 켭니다. 공휴일 규칙은 없습니다.
- **음악**: 브라우저 정책 때문에 첫 터치 뒤에만 켜집니다(시작 카드의 "음악 켜기 & 전체화면").
- 화면을 누르면 조작 버튼이 4초 동안 나타납니다(음악, 다음 곡, 날씨 테스트, 맞춤, 전체화면, 출처).
- **날씨 테스트**: 조작 메뉴의 날씨 테스트에서 자동(실시간)/햇살/흐림/비/눈/바람/야간을 고릅니다. 효과 모습만 바뀌고, 시계 옆에 날씨 테스트 중: 비 (모의, 실제 날씨 아님) 배지가 뜹니다. 실시간 날씨로 돌아가기 또는 새로고침으로 원래대로 돌아갑니다. 수면 시간에는 패널이 잠기고 테스트가 해제되어 OFF를 우회하지 못합니다.

## 파일

```
index.html              화면 구조. 스크립트 로드 순서: effects.js(루트) → js/audio.js → js/weather.js → js/app.js (모두 defer)
css/style.css           16:9 스테이지, 시계 위치, 수면 화면, HUD
js/app.js               시계, 수면 시간표, HUD, 모듈 연결, QA 훅
js/weather.js           MET Norway 날씨, 캐시와 갱신 (window.OfficeWeather)
effects.js              (사이트 루트) 날씨 애니메이션 (window.GreenhouseFX, canvas#weatherfx), 별도 담당
js/audio.js             음악 (window.OfficeMusic), 별도 담당
assets/greenhouse.webp  배경 1920×1080 (약 110 KB). 1280 WebP와 JPG 대체본 포함
assets/icon-*.png       PWA 아이콘 (maskable 포함)
manifest.webmanifest    PWA 매니페스트. id는 기존과 같은 "/Winter-office/"
sw.js                   서비스워커 pochua-greenhouse-v10. 경로와 범위가 기존과 같아 설치된 액자가 그대로 업데이트되고, winter-studio-v1~v7 캐시를 지웁니다
tests/front.test.mjs    시간표 경계와 날씨 모듈 테스트 (node tests/front.test.mjs, 4개 시간대)
```

예전 Winter Studio 파일(`js/scene.js`, `js/music.js`, `assets/studio.jpg`, `assets/window-mask.png`)은 더 이상 쓰지 않습니다.

## 점검(QA)

- `?testAt=2026-11-30T09:29:55%2B09:00`: 지정한 시각부터 시계가 흐릅니다. 일반 주소에는 영향이 없습니다.
- `window.__office.setTestTime('2026-12-04T17:59:58+09:00')`, `window.__office.clearTestTime()`
- `window.__dash.state()`: 읽기 전용. `{officeOpen, sleeping, reason, kst, nextBoundaryKst, weather, fxMode, fxActive, isDay, wind, fxLoaded, musicLoaded, music}`
  - `officeOpen === true`는 평일 09:30–18:00, 곧 액자가 깨어 있는 시간이라는 뜻입니다. `OfficeMusic.setOfficeOpen`과 의미가 같습니다. `reason`이 `weekday-office-hours`일 때만 열립니다. `reason`: `weekday-office-hours` | `before-0930` | `after-1800` | `weekend`
- 날씨 테스트: `[data-qa=btn-weather-test]` → `[data-qa=fx-panel]` 안의 `fx-auto|fx-sun|fx-cloud|fx-rain|fx-snow|fx-wind|fx-night` (role=radio, aria-checked), `fx-live`(실시간 복귀), `fx-state`, `fx-badge`. `__dash.state().weatherTest / fxMode / realFxMode`. 훅 `window.__office.setWeatherTest('rain'|'auto')`.
- DOM: `[data-qa=clock|clock-time|clock-date|weather|weather-sky|weather-temp|weather-sub|sleep|start|hud|info|fx-canvas|attribution]`. 수면 중에는 `body.sleeping`이 붙습니다.
