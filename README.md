# 포츄아 호숫가 온실 · Pochua Office

사무실 패드용 16:9 디지털 액자(PWA)입니다. 승인된 시안 `pochua-02-lake-greenhouse`를 배경으로 쓰고, 시안에 그려져 있던 예시 시계·날씨 문구는 그림에서 지운 뒤 실제 서울 시각과 현재 위치(허용 안 하면 송파) 날씨로 바꿔 표시합니다.

주소: https://kylee2329-cpu.github.io/Winter-office/

## 동작

- **시계**: 서울 시각(UTC+9, 기기 시간대와 무관), 24시간제.
- **날씨 위치 (v11)**: 열면 자동으로 `navigator.geolocation.getCurrentPosition`(저정밀, 10초 제한)을 한 번 부릅니다. 권한 창을 그냥 두는 등 응답이 아예 없으면 13초 감시 타이머가 기본 위치로 넘깁니다. 늦게라도 위치가 오면 현재 위치로 바꿉니다.
  - **허용**: 기기 위치의 예보와 지역명(예: 송파구, 영통구, 해외는 도시명)을 보여 주고 `현재 위치` 표시를 붙입니다. 위치는 받았는데 지역명 조회만 실패하면 날씨는 계속 기기 위치 것을 쓰고 이름만 `현재 위치`로 둡니다(송파로 바꾸지 않음). 지역명은 다음 새 위치 확인 때 다시 묻습니다.
  - **거부·미지원·보안 연결 아님·오류·시간 초과·무응답**: **기본 위치 송파(37.5145, 127.1059)** 예보에 `기본 위치` 표시와 이유(예: 위치 권한 거부, 위치 응답 없음)를 붙입니다.
  - **이동·복귀**: 15분마다, 화면이 다시 보일 때(2분 이상 지났으면), `online`, 권한 변경 때 위치를 다시 확인합니다. 1 km 미만 이동은 같은 장소로 봅니다. 다시 확인할 때 실패하면(권한 거부·확인 불가·오류·시간 초과·무응답) 이전에 받은 좌표가 있어도 예외 없이 즉시 기본 위치 송파로 바꾸고, 이후 위치를 다시 받으면 현재 위치로 돌아갑니다.
  - **캐시·충돌 방지**: 예보는 장소(약 1 km 칸)별로 따로 캐시합니다(`pochua.weather.v2`, 최근 6곳). 응답은 요청한 장소에 저장하고, 그 장소가 지금 표시 중일 때만 화면에 씁니다. 그래서 이동 중 늦게 온 예전 장소의 예보·지역명이 새 장소를 덮지 않고, 돌아오면 저장된 예보와 지역명을 바로 씁니다. v10의 광교 단일 캐시(`pochua.weather.v1`)는 시작할 때 지웁니다.
  - **시간표·시계는 위치와 무관하게 서울 기준** 그대로입니다. 낮/밤 효과만 표시 장소의 해 위치를 따릅니다.
- **사생활**: 정확한 좌표는 화면 메모리에서만 쓰고 저장하지 않습니다. MET Norway에는 소수점 2자리(약 1 km), BigDataCloud에는 소수점 3자리(약 100 m)로 줄인 좌표만 보냅니다. 지역명은 약 1 km 칸마다 한 번만 묻고 기기에 기억합니다(`pochua.place.v1`). 요청은 쿠키 없이(`credentials: 'omit'`) 보내며, 두 서비스는 기기의 IP 주소를 받습니다. 기기 저장소에는 칸 이름(`cur:37.51,127.10` 형식), 예보, 지역명만 남습니다. 출처 창에 같은 설명이 있습니다.
- **데이터 출처**
  - 날씨: [MET Norway Locationforecast 2.0](https://api.met.no/) compact. 키가 필요 없고 CC BY 4.0 출처 표기를 지키면 상업적 이용도 허용됩니다. 표시값은 **예보**이며 화면에 예보 HH:MM 기준으로 적습니다. 기온은 앞뒤 1시간 예보를 현재 시각으로 보간하고, 강수는 강수 X.Xmm/시간 (HH–HH시) 형식의 현재 시간대 예보량입니다. 응답의 `Expires`를 지키고 `If-Modified-Since`를 보냅니다. 한 장소를 10분보다 자주 받지 않고 보통 30분 간격입니다. 오류·오프라인이면 마지막 값을 "마지막 갱신 HH:MM · 연결 확인 중"으로, 데이터가 없으면 "날씨 연결 안 됨"으로 표시하고 5분 뒤 다시 시도합니다.
  - 지역명: [BigDataCloud 무료 클라이언트 역지오코딩](https://www.bigdatacloud.com/free-api/free-reverse-geocode-to-city-api) (`reverse-geocode-client`, `localityLanguage=ko`). 키·계정 없이 상업적 이용이 허용되며, 조건(Fair Use)은 브라우저에서 직접, 기기의 현재 위치(사용자 허용)로만 부르는 것입니다. 그래서 저장된 좌표로는 부르지 않고, 좌표 없이 부르지도 않습니다(좌표가 없으면 IP 위치를 쓰기 때문). 서버·대량 테스트에 쓰면 IP가 차단될 수 있으니 자동 테스트는 이 주소를 부르지 않습니다(`tests/front.test.mjs`는 모두 가짜 응답).
- **운영 시간**: 서울 기준 월~금 **09:30:00 이상 18:00:00 미만**에만 깨어 있습니다(애니메이션·음악 ON). 평일 18:00~다음 날 09:30과 토·일 종일은 **수면 모드**입니다. 수면 모드에서는 화면을 어둡게 덮고 시계와 날씨만 희미하게 남깁니다. 애니메이션(`GreenhouseFX.set({active:false})`)과 음악(`OfficeMusic.setOfficeOpen(false)`)을 끄고, 경계 시각에 자동으로 다시 켭니다. 공휴일 규칙은 없습니다.
- **음악**: 브라우저 정책 때문에 첫 터치 뒤에만 켜집니다(시작 카드의 "음악 켜기 & 전체화면").
- **조작 (v12)**: 그림·캔버스·위아래 여백 어디든 한 번 누르면 조작 버튼(음악, 다음 곡, 날씨 테스트, 맞춤, 전체화면, 출처)이 나오고, 다시 누르거나 4초가 지나면 숨겨집니다. 패널이 열려 있으면 바깥을 한 번 눌러 닫습니다. 수면 중에는 눌러도 깨지 않습니다(음악 사전 허용만). iOS 12에는 포인터 이벤트가 없어 	ouchend로 받고, 터치 뒤 브라우저가 따라 보내는 합성 click은 무시해 두 번 토글되거나 막 나타난 버튼이 눌리지 않습니다.
- **화면 맞춤 (v12)**: 크기는 실제 보이는 화면(innerWidth/innerHeight, Safari 주소창·탭 막대로 줄어든 높이 포함)으로 js/app.js가 계산합니다. 가로세로비 1.7 미만(4:3 iPad mini 2 1024×768, Safari 막대가 있는 1024×672 등, 3:2, 16:10)에서는 저장된 v11 cover나 맞춤 버튼과 관계없이 **그림 전체 보기로 고정**해 시계·날씨와 오른쪽 선반의 세 제품이 잘리지 않습니다. 이때 맞춤 버튼은 전체 보기(고정)로 보이고 누르면 이유를 안내합니다. 16:9 이상에서는 기존처럼 꽉 채우기/전체 보기를 고르고 기억합니다(pochua.fit).
- **구형 WebKit (v12)**: css에 inset, min()/max()/clamp(), dvh, flex gap, :focus-visible를 쓰지 않습니다. 여백 배경은 실제 로드된 그림을 씁니다(iOS 12는 WebP가 없어 JPEG).
- **업데이트 (v12)**: css/js는 ?v=12로 버전을 붙이고(<meta name="pochua-build">와 함께), 서비스워커는 화면·css·js를 HTTP 캐시를 거치지 않고(no-cache) 받습니다. 실행 중 새 버전을 찾으면 화면 위에 지금 적용 안내를 띄우고, 그냥 두면 수면 시간에 자동 적용합니다. v11에서 올 때: 배포 후 앱을 다시 열면 v12가 적용됩니다(크롬 계열은 v12 서비스워커가 열려 있던 v11 화면을 한 번 새로고침, iOS 12는 그 기능이 없어 다음 실행 때 적용되며 GitHub Pages 캐시 때문에 배포 후 10분 안이면 한 번 더 열어야 할 수 있음). 적용되면 v12 업데이트 안내가 잠깐 뜹니다.
- **날씨 테스트**: 조작 메뉴의 날씨 테스트에서 자동(실시간)/햇살/흐림/비/눈/바람/야간을 고릅니다. 효과 모습만 바뀌고, 시계 옆에 날씨 테스트 중: 비 (모의, 실제 날씨 아님) 배지가 뜹니다. 실시간 날씨로 돌아가기 또는 새로고침으로 원래대로 돌아갑니다. 수면 시간에는 패널이 잠기고 테스트가 해제되어 OFF를 우회하지 못합니다.

## 파일

```
index.html              화면 구조. 스크립트 로드 순서: effects.js(루트) → js/audio.js → js/weather.js → js/app.js (모두 defer)
css/style.css           16:9 스테이지, 시계 위치, 수면 화면, HUD
js/app.js               시계, 수면 시간표, HUD, 모듈 연결, QA 훅
js/weather.js           기기 위치·지역명, MET Norway 날씨, 장소별 캐시와 갱신 (window.OfficeWeather)
effects.js              (사이트 루트) 날씨 애니메이션 (window.GreenhouseFX, canvas#weatherfx), 별도 담당
js/audio.js             음악 (window.OfficeMusic), 별도 담당
assets/greenhouse.webp  배경 1920×1080 (약 110 KB). 1280 WebP와 JPG 대체본 포함
assets/icon-*.png       PWA 아이콘 (maskable 포함)
manifest.webmanifest    PWA 매니페스트. id는 기존과 같은 "/Winter-office/"
sw.js                   서비스워커 pochua-greenhouse-v12 (REV 12). 경로와 범위가 기존과 같아 설치된 액자가 그대로 업데이트되고, v11 이하·winter-studio 캐시를 지웁니다. 외부(날씨·지역명)·음악 요청은 가로채지 않습니다
tests/front.test.mjs    시간표 경계, 날씨·위치 모듈 테스트 (node tests/front.test.mjs, 4개 시간대, 네트워크 없음)
tests/ipad_compat.test.mjs  v12 iPad/iOS 12: 화면 맞춤 계산, 탭 규칙, css/js 구형 WebKit 검사, 버전·revision 일치, 서비스워커 모의 (node tests/ipad_compat.test.mjs)
```

예전 Winter Studio 파일(`js/scene.js`, `js/music.js`, `assets/studio.jpg`, `assets/window-mask.png`)은 더 이상 쓰지 않습니다.

## 점검(QA)

- `?testAt=2026-11-30T09:29:55%2B09:00`: 지정한 시각부터 시계가 흐릅니다. 일반 주소에는 영향이 없습니다.
- `window.__office.setTestTime('2026-12-04T17:59:58+09:00')`, `window.__office.clearTestTime()`
- `window.__dash.state()`: 읽기 전용. v12: `build`, `uiVisible`, `updateReady`, `layout {mode, forced, fitPref, vw, vh, sw, sh}` 추가. `__office.computeLayout(w,h,pref)`, `__office.decideTap(...)`, `__office.tap()`. `{officeOpen, sleeping, reason, kst, nextBoundaryKst, weather, fxMode, fxActive, isDay, wind, fxLoaded, musicLoaded, music}`
  - `officeOpen === true`는 평일 09:30–18:00, 곧 액자가 깨어 있는 시간이라는 뜻입니다. `OfficeMusic.setOfficeOpen`과 의미가 같습니다. `reason`이 `weekday-office-hours`일 때만 열립니다. `reason`: `weekday-office-hours` | `before-0930` | `after-1800` | `weekend`
- 날씨 테스트: `[data-qa=btn-weather-test]` → `[data-qa=fx-panel]` 안의 `fx-auto|fx-sun|fx-cloud|fx-rain|fx-snow|fx-wind|fx-night` (role=radio, aria-checked), `fx-live`(실시간 복귀), `fx-state`, `fx-badge`. `__dash.state().weatherTest / fxMode / realFxMode`. 훅 `window.__office.setWeatherTest('rain'|'auto')`.
- 위치: `__dash.state().weather.place` = `{kind: locating|current|default, label, name, nameStatus, reason, reasonText, lat, lon}` (lat/lon은 MET에 보낸 반올림 값). `#weather[data-place]`, `[data-qa=weather-place]`, `[data-qa=weather-place-kind]`(현재 위치/기본 위치). 다시 확인: `OfficeWeather.relocate()`.
- DOM: `[data-qa=clock|clock-time|clock-date|weather|weather-sky|weather-temp|weather-sub|weather-place|weather-place-kind|sleep|start|hud|info|privacy|fx-canvas|attribution]`. 수면 중에는 `body.sleeping`이 붙습니다.
