# 음원 출처 · 라이선스 (assets/audio)

네 곡 모두 **실제 연주자가 녹음한** 현악 연주이고, 퍼블릭 도메인이거나 크리에이티브 커먼즈
라이선스입니다. 합성음·MIDI·미디 변환음은 쓰지 않았습니다. 모든 파일은 원본을 받아
앞뒤 무음 정리 + 1.2초 페이드인 / 3.5초 페이드아웃 + EBU R128 −20 LUFS(트루피크 −2 dBTP)
통일 + 160 kbps MP3(44.1 kHz, 스테레오)로 변환했습니다. 변환 스크립트: `build_audio.py`.

| # | 파일 | 곡 | 연주 | 길이 | 원본 | 라이선스 |
|---|------|----|------|------|------|----------|
| 1 | `01-vivaldi-winter-largo.mp3` | 비발디 《사계》 중 〈겨울〉 RV 297 2악장 Largo | The Modena Chamber Orchestra (Musopen) | 2:43 | [Commons](https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Winter,_RV_297_-_II._Largo.ogg) | Public Domain Mark (Musopen) |
| 2 | `02-bach-air-on-the-g-string.mp3` | 바흐 《관현악 모음곡 3번》 중 Air (G선상의 아리아) | United States Air Force Strings | 2:56 | [Commons](https://commons.wikimedia.org/wiki/File:Air_-_Air_Force_Strings_-_United_States_Air_Force_Band.mp3) | Public domain (미국 정부 저작물) |
| 3 | `03-saint-saens-le-cygne.mp3` | 생상스 《동물의 사육제》 13번 〈백조〉 | Matilda Colliard (첼로) · Stefano Ligoratti (피아노) | 2:35 | [Commons](https://commons.wikimedia.org/wiki/File:Camille_Saint-Sa%C3%ABns_-_Le_Cygne_(No._13)_-_Matilda_Colliard_and_Stefano_Ligoratti.ogg) | CC BY 4.0 |
| 4 | `04-bach-cello-suite-1-prelude.mp3` | 바흐 《무반주 첼로 모음곡 1번》 BWV 1007 프렐류드 | John Michel (첼로) | 2:09 | [Commons](https://commons.wikimedia.org/wiki/File:JOHN_MICHEL_CELLO-J_S_BACH_CELLO_SUITE_1_in_G_Prelude.ogg) | CC BY-SA 3.0 |

- 3번: 저작자 표시 — Camille Saint-Saëns(작곡), Matilda Colliard(첼로), Stefano Ligoratti(피아노), IMSLP 경유.
- 4번: 저작자 표시 — John Michel(첼로). 원본 업로드는 좌우 채널 위상이 거의 반대(상관계수 −0.89)라
  모노로 접으면 소리가 사라지므로 왼쪽 채널만 복제해 스테레오로 만들었습니다.
- 1번은 원본에 100 Hz 아래 붐이 있어 32 Hz 하이패스와 90 Hz −2.4 dB 셸프만 걸었습니다.
- 원본 파일은 `src_*.ogg` / `src_*.mp3`로 남겨 두었습니다(재변환용).
