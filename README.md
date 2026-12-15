# 포츄아 윈터 오피스 · Pochua Winter Office

사무실 패드용 4:3 디지털 액자(PWA)입니다. v15(2026-12-15 윈터 오피스 리뉴얼)부터 포츄아 에셋 패키지의 4:3 그림 10장(카툰 4 · 라인아트 4 · 움직이는 카툰 2)을 45초 간격으로 1.2초 크로스페이드하며 보여 주고, v16부터 츄아(Chua) 영상 11편(가로 16:9 5편 · 세로 6편)이 함께 돌아 **모두 21개 장면**이 됩니다. 그 위에 실제 서울 시각과 현재 위치(허용 안 하면 송파) 날씨를 표시합니다. 배경 음악은 보사노바 · 재즈 · 시티팝 17곡(로컬 9곡 + Kevin MacLeod 8곡, CC BY 4.0)을 한 바퀴에 한 번씩 셔플 재생합니다.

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
- **운영 시간**: 서울 기준 월~금 **09:30:00 이상 17:30:00 미만**에만 깨어 있습니다(그림 전환·음악 ON). 평일 17:30~다음 날 09:30과 토·일 종일은 **수면 모드**입니다. 수면 모드에서는 마지막 그림을 흐리게 한 뒤 반투명 검정으로 부드럽게 디밍하고 시계와 날씨만 희미하게 남깁니다. 그림 전환(`OfficeGallery.setActive(false)`)·날씨 효과(`GreenhouseFX.set({active:false})`)·음악(`OfficeMusic.setOfficeOpen(false)`)을 끄고, 경계 시각에 자동으로 다시 켭니다. 공휴일 규칙은 없습니다.
- **그림 · 영상 (v16~v17)**: `js/gallery.js`가 레이어 2장으로 21개 장면을 순환합니다 — `cartoon_01 → chua_01 → lineart_01 → chua_v01 → motion_01 → chua_02 → cartoon_02 → chua_v02 → lineart_02 → chua_03 → chua_v03 → cartoon_03 → lineart_03 → chua_04 → chua_v04 → motion_02 → cartoon_04 → chua_v05 → lineart_04 → chua_05 → chua_v06`. 카툰·라인아트·움직이는 컷·가로 영상·세로 영상이 번갈아 오고, 같은 종류가 연달아 나오지 않습니다. 45초 간격, 1.2초 크로스페이드, 다음 장면은 그림 3초 · 영상 15초 전에 미리 받습니다.
  - **가로 영상 5편(16:9, 1280×720, 6초)**: 4:3 스테이지 안에 비율 그대로(자르지 않고) 꽉 차게 그립니다. 영상 자체 배경이 `#FAF5E8`이라 위아래 남는 띠도 같은 크림 벽으로 이어져 이음매가 보이지 않습니다.
  - **세로 영상 6편(720×1280 원본)**: 같은 `#FAF5E8` 벽 가운데에 둥근 모서리 카드(스테이지 높이의 90%)로 앉힙니다. **v17부터 카드는 4:5**(v16은 9:16)이라 원본을 카드 폭에 맞춰 채우고(`object-fit: cover`) 위아래 옅은 여백만 잘라, 인물이 v16보다 **약 1.4배**(0.8 / 0.5625 = 1.42) 크게 보입니다. 카드는 스테이지가 항상 4:3이라 CSS `aspect-ratio` 없이 `calc(90% * 0.6)`(높이의 4/5)로 잡습니다. 잘리는 위치는 영상마다 다르므로 장면별 `focus`(0~100, `object-position`)로 맞춰 6편 모두 귀·체리 꼭지·발·글자가 잘리지 않게 했습니다(2026-12-15 이성근 대표님 확정 사항).
  - 모든 영상은 `<video muted autoplay loop playsinline webkit-playsinline>`로 소리 없이 재생해 17곡 배경음악과 절대 겹치지 않습니다. 재생할 수 없으면 포스터 JPG로 대체하고, 잠들거나 화면이 가려지면 멈춥니다.
- **음악 (v15)**: 보사노바 · 재즈 · 시티팝 17곡(총 54분 37초)을 셔플로 한 바퀴에 한 번씩 재생하고, 한 바퀴가 끝나면 새 순서로 다시 섞습니다(같은 장르 3곡 연속 금지, 곡 반복 없음). 1~9번은 자체 생성 트랙으로 저장소에 함께 있습니다(약 20.9MB). 10~17번은 Kevin MacLeod(incompetech.com)의 CC BY 4.0 곡을 그 서버에서 바로 스트리밍하며, ⓘ 안내창 하단에 `Kevin MacLeod (incompetech.com) — Licensed under Creative Commons: By Attribution 4.0` 문장을 그대로 표시합니다. `저작자표시` 조건이라 이 줄은 지우면 안 됩니다. 원격 곡은 서버가 `Cache-Control: no-store`로 응답해 재생할 때마다 다시 받습니다(원격 8곡 약 61MB/1회 순환). 브라우저 정책 때문에 음악은 첫 터치 뒤에만 켜집니다(시작 카드의 "음악 켜기 & 전체화면").
- **조작 (v12)**: 그림·캔버스·위아래 여백 어디든 한 번 누르면 조작 버튼(음악, 다음 곡, 날씨 테스트, 맞춤, 전체화면, 출처)이 나오고, 다시 누르거나 4초가 지나면 숨겨집니다. 패널이 열려 있으면 바깥을 한 번 눌러 닫습니다. 수면 중에는 눌러도 깨지 않습니다(음악 사전 허용만). iOS 12에는 포인터 이벤트가 없어 	ouchend로 받고, 터치 뒤 브라우저가 따라 보내는 합성 click은 무시해 두 번 토글되거나 막 나타난 버튼이 눌리지 않습니다.
- **화면 맞춤 (v15)**: 그림이 4:3이라 액자도 **4:3 액자**로 동작합니다. 크기는 실제 보이는 화면(innerWidth/innerHeight, Safari 주소창·탭 막대로 줄어든 높이 포함)으로 js/app.js가 계산하고, 어떤 화면비에서도 **그림 전체를 자르지 않고** 보여 줍니다. 남는 자리(16:9 옆 여백, 세로 화면 위아래)는 같은 그림을 크게 흐린 배경으로 채웁니다. 1024×768 iPad mini 2는 그림이 화면을 꽉 채우고, 1920×1080은 1440×1080 그림에 좌우 240px 여백이 생깁니다. 맞춤 버튼은 "전체 보기(고정)"으로 보이고 누르면 이유를 안내합니다.
- **구형 WebKit (v12~v17)**: css에 inset, min()/max()/clamp(), dvh, `aspect-ratio`, flex gap, :focus-visible을 쓰지 않습니다. 4:3 스테이지는 JS가 px로 잡고(레이아웃 `--sw`/`--sh`), 여백 배경은 지금 화면에 있는 그림을 씁니다(iOS 12는 WebP가 없어 JPEG만). `js/gallery.js`·`js/audio.js`·`effects.js`는 ES5로만 씁니다(?., ??, 화살표 함수 금지 — Safari 12에서 SyntaxError가 나면 파일 전체가 죽습니다). 4:5 카드 크기도 `aspect-ratio` 대신 `calc()`로 잡습니다.
- **업데이트 (v17)**: CSS·JS, 빌드 표시(`pochua-build`)와 서비스워커 캐시(`pochua-greenhouse-v17`, REV 17)는 모두 v17입니다. 기존 v12~v16 화면에 업데이트 안내가 뜨면 지금 적용하거나 앱을 다시 열어 적용할 수 있습니다. 영상(mp4)은 서비스워커가 가로채지 않고 GitHub Pages에서 그때그때 받습니다.
- **날씨 테스트**: 조작 메뉴의 날씨 테스트에서 자동(실시간)/햇살/흐림/비/눈/바람/야간을 고릅니다. 효과 모습만 바뀌고, 시계 옆에 날씨 테스트 중: 비 (모의, 실제 날씨 아님) 배지가 뜹니다. 실시간 날씨로 돌아가기 또는 새로고침으로 원래대로 돌아갑니다. 수면 시간에는 패널이 잠기고 테스트가 해제되어 OFF를 우회하지 못합니다.

## 파일

```
index.html              화면 구조. 스크립트 로드 순서: effects.js(루트) → js/gallery.js → js/audio.js → js/weather.js → js/app.js (모두 defer)
css/style.css           4:3 스테이지, 그림 레이어·크로스페이드, 시계 위치·가독성 베일, 수면 화면, HUD
js/gallery.js           그림·영상 21장면 순환 (window.OfficeGallery). 2레이어 크로스페이드, 16:9 영상은 스테이지 전체·세로 영상은 크림 벽의 4:5 카드, MP4→GIF→JPG 폴백 (v17)
js/app.js               시계, 수면 시간표, HUD, 모듈 연결, QA 훅
js/weather.js           기기 위치·지역명, MET Norway 날씨, 장소별 캐시와 갱신 (window.OfficeWeather)
effects.js              (사이트 루트) 그림 위 전면 날씨·조명 오버레이 (window.GreenhouseFX, canvas#weatherfx) (v15)
js/audio.js             음악 17곡 셔플 (window.OfficeMusic) + CC BY 4.0 크레딧 문장 (v15)
assets/images/wo/*.jpg  카툰 4 + 라인아트 4 (1440×1080, 장당 100~360 KB)
assets/motion/wo/*      움직이는 카툰 4:3 MP4 2개(무음 4초) + 같은 클립 GIF 2개(폴백)
assets/chua/*.mp4       츄아 가로 영상 5편 (16:9, 1280×720, 6초, 무음 재생용 AAC 트랙) — 약 11.1 MB
assets/chua/vertical/*.mp4  츄아 세로 영상 6편 (원본 9:16, 720×1280, 5.2~9.6초) — 약 9.7 MB, v17에서는 4:5 카드로 표시
assets/chua/posters/*.jpg   위 11편의 첫 프레임 포스터(재생 실패·로딩 중 대체 그림, 흐린 배경에도 씀)
assets/audio/01_…09_…mp3 자체 생성 트랙 9곡 (128 kbps, 약 20.9 MB)
assets/icon-*.png       PWA 아이콘 (maskable 포함)
manifest.webmanifest    PWA 매니페스트. id는 기존과 같은 "/Winter-office/"
sw.js                   서비스워커 pochua-greenhouse-v15 (REV 15). 경로와 범위가 기존과 같아 설치된 액자가 그대로 업데이트되고, v14 이하·winter-studio 캐시를 지웁니다. 외부(날씨·지역명·incompetech 음악)·음원·영상 요청은 가로채지 않습니다
tests/front.test.mjs    시간표 경계, 날씨·위치 모듈 테스트 (node tests/front.test.mjs, 4개 시간대, 네트워크 없음)
tests/ipad_compat.test.mjs  v17 iPad/iOS 12: 4:3 화면 맞춤 계산, 탭 규칙, css/js 구형 WebKit 검사, 21장면 구성·영상 속성, 버전·revision 일치, 크레딧 문장, 서비스워커 모의 (node tests/ipad_compat.test.mjs)
```

예전 Winter Studio 파일(`js/scene.js`, `js/music.js`, `assets/studio.jpg`, `assets/window-mask.png`)과 v13의 온실 전용 배경(`assets/greenhouse*.{webp,jpg}`)은 더 이상 쓰지 않습니다. v13 `effects.js`의 온실 유리 마스크 엔진은 v15에서 그림과 무관한 오버레이로 교체했고, 이전 코드는 git 히스토리에 남아 있습니다. 클래식·캐롤 20곡(`assets/audio/01-vivaldi-…` ~ `50-jazz-…`)도 재생 목록에서 빠졌습니다(파일은 히스토리·용량 관계로 그대로 둠).

`assets/chua/` 영상 11편은 2026-12-15 페이카(@peika9, 이성근 대표님) 개인 비서가 만든 츄아 영상 패키지에서 받았습니다(원본 매니페스트 `5-manifest.json`: 가로 5편 16:9 · 세로 샘플 6편 9:16, 카메라 원본 번호 222783~222792). 파일 이름에 원본 번호를 남겨 두었습니다.

## 점검(QA)

- `?testAt=2026-11-30T09:29:55%2B09:00`: 지정한 시각부터 시계가 흐릅니다. 일반 주소에는 영향이 없습니다.
- `window.__office.setTestTime('2026-12-04T17:29:58+09:00')`, `window.__office.clearTestTime()`
- `?dwell=4000`: 그림 전환 간격을 바꿔 봅니다(최소 1500ms, QA용). 일반 주소에는 영향이 없습니다.
- `window.__dash.state()`: 읽기 전용. v15: `gallery {index, id, type, label, mode, active, ready, count, dwell}`, `errors`(아래 QA 훅이 모은 개수) 추가. `__office.computeLayout(w,h,pref)`, `__office.decideTap(...)`, `__office.tap()`, `__office.galleryNext()`, `__office.setGalleryDwell(ms)`, `__office.gallerySlides()`. `{officeOpen, sleeping, reason, kst, nextBoundaryKst, weather, fxMode, fxActive, isDay, wind, fxLoaded, musicLoaded, music, gallery, errors, build, uiVisible, updateReady, layout}`
  - `officeOpen === true`는 평일 09:30–17:30, 곧 액자가 깨어 있는 시간이라는 뜻입니다. `OfficeMusic.setOfficeOpen`과 의미가 같습니다. `reason`이 `weekday-office-hours`일 때만 열립니다. `reason`: `weekday-office-hours` | `before-0930` | `after-1730` | `weekend`
- 날씨 테스트: `[data-qa=btn-weather-test]` → `[data-qa=fx-panel]` 안의 `fx-auto|fx-sun|fx-cloud|fx-rain|fx-snow|fx-wind|fx-night` (role=radio, aria-checked), `fx-live`(실시간 복귀), `fx-state`, `fx-badge`. `__dash.state().weatherTest / fxMode / realFxMode`. 훅 `window.__office.setWeatherTest('rain'|'auto')`.
- 위치: `__dash.state().weather.place` = `{kind: locating|current|default, label, name, nameStatus, reason, reasonText, lat, lon}` (lat/lon은 MET에 보낸 반올림 값). `#weather[data-place]`, `[data-qa=weather-place]`, `[data-qa=weather-place-kind]`(현재 위치/기본 위치). 다시 확인: `OfficeWeather.relocate()`.
- 그림·영상: `[data-qa=gallery]`(안쪽 `.slide` 2장, 보이는 레이어에 `.is-front`), `#stage[data-slide="cartoon-01|motion-01|chua-01|chua-v01|…"]`. 영상 장면은 보이는 동안 `video`가 재생되고 실패 시 `img`(GIF 또는 포스터)로 바뀝니다. `__office.galleryNext()`로 다음 장면, `__office.setGalleryDwell(4000)`으로 간격 단축, `__office.gallerySlides()`로 21개 목록 확인.
- 음악 크레딧: ⓘ 안내창(`[data-qa=info]`)의 `#musicCredits`(곡별 출처 목록)와 `[data-qa=music-credit]`(CC BY 4.0 문장, `OfficeMusic.creditText`). `OfficeMusic.order()`는 현재 셔플 순서(`{cursor, ids}`)를 돌려줍니다.
- 오류 0건 확인: index.html 머리의 QA 훅이 `window.onerror`·`unhandledrejection`·`console.error`를 `window.__errors`에 모읍니다. `window.__office.errors()`로 배열, `__dash.state().errors`로 개수.
- DOM: `[data-qa=clock|clock-time|clock-date|weather|weather-sky|weather-temp|weather-sub|weather-place|weather-place-kind|sleep|start|hud|info|privacy|fx-canvas|gallery|music-credit|attribution]`. 수면 중에는 `body.sleeping`이 붙습니다.
