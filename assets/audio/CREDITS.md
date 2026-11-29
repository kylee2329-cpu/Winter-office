# 음원 출처 · 라이선스 (assets/audio)

열 곡 모두 **실제 연주자가 녹음한** 현악·실내악 연주이고, 퍼블릭 도메인이거나 크리에이티브
커먼즈 라이선스입니다. 합성음·MIDI·미디 변환음은 쓰지 않았습니다. 모든 파일은 원본을 받아
앞뒤 무음 정리 + 1.2초 페이드인 / 3.5초 페이드아웃 + EBU R128 −20 LUFS(트루피크 −2 dBTP)
통일 + 160 kbps MP3(44.1 kHz, 스테레오)로 변환했습니다. 변환 스크립트: `build_audio.py`.

| # | 파일 | 곡 | 연주 | 길이 | 원본 | 라이선스 |
|---|------|----|------|------|------|----------|
| 1 | `01-vivaldi-winter-largo.mp3` | 비발디 《사계》 중 〈겨울〉 RV 297 2악장 Largo | The Modena Chamber Orchestra (Musopen) | 2:43 | [Commons](https://commons.wikimedia.org/wiki/File:The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Winter,_RV_297_-_II._Largo.ogg) | Public Domain Mark (Musopen) |
| 2 | `02-bach-air-on-the-g-string.mp3` | 바흐 《관현악 모음곡 3번》 중 Air (G선상의 아리아) | United States Air Force Strings | 2:56 | [Commons](https://commons.wikimedia.org/wiki/File:Air_-_Air_Force_Strings_-_United_States_Air_Force_Band.mp3) | Public domain (미국 정부 저작물) |
| 3 | `03-saint-saens-le-cygne.mp3` | 생상스 《동물의 사육제》 13번 〈백조〉 | Matilda Colliard (첼로) · Stefano Ligoratti (피아노) | 2:35 | [Commons](https://commons.wikimedia.org/wiki/File:Camille_Saint-Sa%C3%ABns_-_Le_Cygne_(No._13)_-_Matilda_Colliard_and_Stefano_Ligoratti.ogg) | CC BY 4.0 |
| 4 | `04-bach-cello-suite-1-prelude.mp3` | 바흐 《무반주 첼로 모음곡 1번》 BWV 1007 프렐류드 | John Michel (첼로) | 2:09 | [Commons](https://commons.wikimedia.org/wiki/File:JOHN_MICHEL_CELLO-J_S_BACH_CELLO_SUITE_1_in_G_Prelude.ogg) | CC BY-SA 3.0 |
| 5 | `05-massenet-meditation-thais.mp3` | 마스네 《타이스》 2막 〈명상곡〉 (바이올린·피아노) | Bomsori Kim (바이올린) · Pallavi Mahidhara (피아노) | 4:04 | [Commons](https://commons.wikimedia.org/wiki/File:Meditation_from_Thais_-_Bomsori_Kim.opus) | CC BY 3.0 |
| 6 | `06-grieg-aases-death.mp3` | 그리그 《페르 귄트 모음곡 1번》 2번 〈오제의 죽음〉 | Musopen Symphony Orchestra | 4:31 | [Commons](https://commons.wikimedia.org/wiki/File:Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_II._The_Death_of_Aase_(Musopen_Symphony).flac) | Public domain (Musopen) |
| 7 | `07-suk-meditation-st-wenceslas.mp3` | 수크 〈옛 체코 성가 '성 바츨라프'에 의한 명상곡〉 Op. 35a | Musopen String Quartet | 6:44 | [Commons](https://commons.wikimedia.org/wiki/File:Suk_-_Meditation_on_the_Old_Czech_Chorale_Saint_Wenceslas,_Op._35a_(Musopen_String_Quartet).flac) | Public domain (Musopen) |
| 8 | `08-dvorak-romanza-op51.mp3` | 드보르자크 《현악 4중주 10번》 3악장 Romanza | Musopen String Quartet | 6:05 | [Commons](https://commons.wikimedia.org/wiki/File:Dvo%C5%99%C3%A1k_-_String_Quartet_No._10_in_E_flat_major,_Op._51_(B92)_-_III._Romanza._Andante_con_moto_(Musopen_String_Quartet).flac) | Public domain (Musopen) |
| 9 | `09-pachelbel-canon-in-d.mp3` | 파헬벨 〈캐논〉 | United States Air Force Band, Strolling Strings | 3:45 | [Commons](https://commons.wikimedia.org/wiki/File:Canon_(2004)_-_Strolling_Strings_-_United_States_Air_Force_Band.mp3) | Public domain (미국 정부 저작물) |
| 10 | `10-haydn-lark-adagio-cantabile.mp3` | 하이든 《현악 4중주 Op. 64 No. 5 '종달새'》 2악장 Adagio cantabile | Musopen String Quartet | 4:50 | [Commons](https://commons.wikimedia.org/wiki/File:Haydn_-_String_Quartet,_Op._64_No._5_in_D_major_%27The_Lark%27_-_II._Adagio._Cantabile_(Musopen_String_Quartet).flac) | Public domain (Musopen) |

## 저작자 표시

- 3번: Camille Saint-Saëns(작곡), Matilda Colliard(첼로), Stefano Ligoratti(피아노), IMSLP 경유.
- 4번: John Michel(첼로). 원본 업로드는 좌우 채널 위상이 거의 반대(상관계수 −0.89)라
  모노로 접으면 소리가 사라지므로 왼쪽 채널만 복제해 스테레오로 만들었습니다.
- 5번: Jules Massenet(작곡), Bomsori Kim(바이올린), Pallavi Mahidhara(피아노),
  Premiere Performances of Hong Kong 공연 실황 (CC BY 3.0). 라이브 녹음이라 곡 시작 전
  객석 소리와 끝난 뒤 박수를 잘라냈고, 홀 잡음을 가볍게 덜어냈습니다(`afftdn`).
- 9번: Johann Pachelbel(작곡), Frank Hudson(편곡), United States Air Force Band의
  Strolling Strings 연주, 《The Strolling Strings 50th Anniversary》(2004) 22번 트랙.
- 6·7·8·10번: Musopen이 공개한 퍼블릭 도메인 녹음(Musopen Symphony Orchestra /
  Musopen String Quartet).
- 1번은 원본에 100 Hz 아래 붐이 있어 32 Hz 하이패스와 90 Hz −2.4 dB 셸프만 걸었고,
  5번은 홀 럼블을 48 Hz 2단 하이패스로 정리했습니다.
- 원본 파일은 `src_*.ogg` / `src_*.mp3` / `src_*.flac` / `src_*.opus`로 남겨 두었습니다(재변환용).
