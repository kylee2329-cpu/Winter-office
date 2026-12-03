/* =============================================================
   Pochua Office — office music engine (js/audio.js)
   -------------------------------------------------------------
   50 real recordings (20 classic + 15 jazz + 15 Christmas carols), no synthesis / MIDI / beeps:
     · 01–10: MP3s already shipped in Winter-office v7 (assets/audio/)
     · 11–20: MP3s downloaded unchanged from Wikimedia Commons (public
       domain / CC BY 3.0) and served same-origin from assets/audio/.
       The Commons URL is kept in `stream` for reference only.
     Credits: assets/audio/CREDITS.md
   Rules
     · exactly ONE HTMLAudioElement (no preload element)
     · silent unless the office is open (setOfficeOpen(true)) AND the
       listener enabled music by a gesture; closing hard-mutes at once
     · first play must happen inside a user gesture (iOS); the unlock is
       done muted so nothing is heard while the office is closed
     · a play() that resolves after the office closed / music was turned
       off is paused again (pending-play race guard)
     · broken track: retry the same track once, then skip; after every
       track failed in a row the engine stops ('unavailable') until the
       next gesture or the next closed→open transition
   Public API (window.OfficeMusic)
     setOfficeOpen(bool) · enableFromGesture() · toggleFromGesture()
     nextFromGesture() · getState() · tracks
     window 'officemusicchange' CustomEvent, detail = { state }
   ============================================================= */
(function (global) {
  'use strict';

  var WM = 'https://upload.wikimedia.org/wikipedia/commons/';
  var CM = 'https://commons.wikimedia.org/wiki/File:';

  /* order: bright remote pieces alternate with the calmer v7 strings */
  var TRACKS = [
    { id: 'haydn-lark-1', remote: false, dur: 372,
      src: 'assets/audio/11-haydn-lark-allegro-moderato.mp3',
      stream: WM + 'transcoded/c/ca/Haydn_-_String_Quartet%2C_Op._64_No._5_in_D_major_%27The_Lark%27_-_I._Allegro_moderato_%28Musopen_String_Quartet%29.flac/Haydn_-_String_Quartet%2C_Op._64_No._5_in_D_major_%27The_Lark%27_-_I._Allegro_moderato_%28Musopen_String_Quartet%29.flac.mp3',   // origin copy (reference only, not played)
      title: 'String Quartet Op. 64 No. 5 "The Lark" — I. Allegro moderato', composer: 'Joseph Haydn',
      performer: 'Musopen String Quartet', license: 'Public domain',
      source: CM + 'Haydn_-_String_Quartet,_Op._64_No._5_in_D_major_%27The_Lark%27_-_I._Allegro_moderato_(Musopen_String_Quartet).flac' },
    { id: 'bach-air', remote: false, dur: 176,
      src: 'assets/audio/02-bach-air-on-the-g-string.mp3',
      title: 'Air on the G String', composer: 'Johann Sebastian Bach',
      performer: 'United States Air Force Strings', license: 'Public domain (U.S. Government work)',
      source: CM + 'Air_-_Air_Force_Strings_-_United_States_Air_Force_Band.mp3' },
    { id: 'mozart-k330-3', remote: false, dur: 231,
      src: 'assets/audio/12-mozart-k330-allegretto.mp3',
      stream: WM + 'b/b5/Mozart%2C_Wolfgang_Amadeus_%E2%80%94_Piano_Sonata_No._10_in_C_major%2C_K._330%2C_3rd_movement_%E2%80%94_Vadim_Chaimovich_%E2%80%94_Musopen_-8825.mp3',   // origin copy (reference only, not played)
      title: 'Piano Sonata No. 10 in C, K. 330 — III. Allegretto', composer: 'Wolfgang Amadeus Mozart',
      performer: 'Vadim Chaimovich, piano (Musopen)', license: 'Public domain',
      source: CM + 'Mozart,_Wolfgang_Amadeus_%E2%80%94_Piano_Sonata_No._10_in_C_major,_K._330,_3rd_movement_%E2%80%94_Vadim_Chaimovich_%E2%80%94_Musopen_-8825.mp3' },
    { id: 'vivaldi-winter-largo', remote: false, dur: 163,
      src: 'assets/audio/01-vivaldi-winter-largo.mp3',
      title: 'Winter, RV 297 — II. Largo', composer: 'Antonio Vivaldi',
      performer: 'The Modena Chamber Orchestra (Musopen)', license: 'Public Domain Mark',
      source: CM + 'The_Modena_Chamber_Orchestra_-_Vivaldi%27s_Winter,_RV_297_-_II._Largo.ogg' },
    { id: 'grieg-holberg-1', remote: false, dur: 161,
      src: 'assets/audio/13-grieg-holberg-praeludium.mp3',
      stream: WM + '0/08/Grieg%27s_Suite_for_Strings%2C_Op._40%2C_%22From_Holberg%E2%80%99s_Time%22_-_I._Praeludium_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3',   // origin copy (reference only, not played)
      title: 'Holberg Suite, Op. 40 — I. Praeludium', composer: 'Edvard Grieg',
      performer: 'United States Marine Band, Chamber Orchestra', license: 'Public domain (U.S. Government work)',
      source: CM + 'Grieg%27s_Suite_for_Strings,_Op._40,_%22From_Holberg%E2%80%99s_Time%22_-_I._Praeludium_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3' },
    { id: 'saint-saens-cygne', remote: false, dur: 155,
      src: 'assets/audio/03-saint-saens-le-cygne.mp3',
      title: 'Le Cygne (The Swan)', composer: 'Camille Saint-Saëns',
      performer: 'Matilda Colliard, cello · Stefano Ligoratti, piano', license: 'CC BY 4.0',
      source: CM + 'Camille_Saint-Sa%C3%ABns_-_Le_Cygne_(No._13)_-_Matilda_Colliard_and_Stefano_Ligoratti.ogg' },
    { id: 'chopin-waltz-15', remote: false, dur: 114,
      src: 'assets/audio/14-chopin-waltz-15.mp3',
      stream: WM + 'transcoded/4/4a/Chopin_-_Waltz_No._15_in_E_major%2C_B._44_%28Olga_Gurevich%29.flac/Chopin_-_Waltz_No._15_in_E_major%2C_B._44_%28Olga_Gurevich%29.flac.mp3',   // origin copy (reference only, not played)
      title: 'Waltz No. 15 in E major, B. 44', composer: 'Frédéric Chopin',
      performer: 'Olga Gurevich, piano (Musopen)', license: 'Public domain',
      source: CM + 'Chopin_-_Waltz_No._15_in_E_major,_B._44_(Olga_Gurevich).flac' },
    { id: 'bach-cello-prelude', remote: false, dur: 129,
      src: 'assets/audio/04-bach-cello-suite-1-prelude.mp3',
      title: 'Cello Suite No. 1, BWV 1007 — Prelude', composer: 'Johann Sebastian Bach',
      performer: 'John Michel, cello', license: 'CC BY-SA 3.0',
      source: CM + 'JOHN_MICHEL_CELLO-J_S_BACH_CELLO_SUITE_1_in_G_Prelude.ogg' },
    { id: 'grieg-holberg-3', remote: false, dur: 202,
      src: 'assets/audio/15-grieg-holberg-gavotte.mp3',
      stream: WM + '4/40/Grieg%27s_Suite_for_Strings%2C_Op._40%2C_%22From_Holberg%E2%80%99s_Time%22_-_III._Gavotte-Musette-Gavotte_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3',   // origin copy (reference only, not played)
      title: 'Holberg Suite, Op. 40 — III. Gavotte · Musette', composer: 'Edvard Grieg',
      performer: 'United States Marine Band, Chamber Orchestra', license: 'Public domain (U.S. Government work)',
      source: CM + 'Grieg%27s_Suite_for_Strings,_Op._40,_%22From_Holberg%E2%80%99s_Time%22_-_III._Gavotte-Musette-Gavotte_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3' },
    { id: 'massenet-meditation', remote: false, dur: 244,
      src: 'assets/audio/05-massenet-meditation-thais.mp3',
      title: 'Méditation from Thaïs', composer: 'Jules Massenet',
      performer: 'Bomsori Kim, violin · Pallavi Mahidhara, piano', license: 'CC BY 3.0',
      source: CM + 'Meditation_from_Thais_-_Bomsori_Kim.opus' },
    { id: 'schubert-d664-1', remote: false, dur: 466,
      src: 'assets/audio/16-schubert-d664-allegro-moderato.mp3',
      stream: WM + 'transcoded/8/8d/Schubert_-_Piano_Sonata_No._13_in_A_major%2C_D664_-_I._Allegro_moderato_%28Paul_Pitman%29.flac/Schubert_-_Piano_Sonata_No._13_in_A_major%2C_D664_-_I._Allegro_moderato_%28Paul_Pitman%29.flac.mp3',   // origin copy (reference only, not played)
      title: 'Piano Sonata No. 13 in A, D 664 — I. Allegro moderato', composer: 'Franz Schubert',
      performer: 'Paul Pitman, piano (Musopen)', license: 'Public domain',
      source: CM + 'Schubert_-_Piano_Sonata_No._13_in_A_major,_D664_-_I._Allegro_moderato_(Paul_Pitman).flac' },
    { id: 'pachelbel-canon', remote: false, dur: 225,
      src: 'assets/audio/09-pachelbel-canon-in-d.mp3',
      title: 'Canon in D', composer: 'Johann Pachelbel (arr. Frank Hudson)',
      performer: 'United States Air Force Band, Strolling Strings', license: 'Public domain (U.S. Government work)',
      source: CM + 'Canon_(2004)_-_Strolling_Strings_-_United_States_Air_Force_Band.mp3' },
    { id: 'haydn-lark-3', remote: false, dur: 227,
      src: 'assets/audio/17-haydn-lark-menuet.mp3',
      stream: WM + 'transcoded/d/d1/Haydn_-_String_Quartet%2C_Op._64_No._5_in_D_major_%27The_Lark%27_-_III._Menuet._Allegretto_%28Musopen_String_Quartet%29.flac/Haydn_-_String_Quartet%2C_Op._64_No._5_in_D_major_%27The_Lark%27_-_III._Menuet._Allegretto_%28Musopen_String_Quartet%29.flac.mp3',   // origin copy (reference only, not played)
      title: 'String Quartet Op. 64 No. 5 "The Lark" — III. Menuet. Allegretto', composer: 'Joseph Haydn',
      performer: 'Musopen String Quartet', license: 'Public domain',
      source: CM + 'Haydn_-_String_Quartet,_Op._64_No._5_in_D_major_%27The_Lark%27_-_III._Menuet._Allegretto_(Musopen_String_Quartet).flac' },
    { id: 'grieg-aase', remote: false, dur: 271,
      src: 'assets/audio/06-grieg-aases-death.mp3',
      title: 'Peer Gynt Suite No. 1 — The Death of Åse', composer: 'Edvard Grieg',
      performer: 'Musopen Symphony Orchestra', license: 'Public domain (Musopen)',
      source: CM + 'Grieg_-_Peer_Gynt_Suite_No._1,_Op._46_-_II._The_Death_of_Aase_(Musopen_Symphony).flac' },
    { id: 'donizetti-allegro-c', remote: false, dur: 413,
      src: 'assets/audio/18-donizetti-allegro-in-c.mp3',
      stream: WM + 'c/cd/Allegro_in_C_Major_-_Air_Force_Strings_-_United_States_Air_Force_Band.mp3',   // origin copy (reference only, not played)
      title: 'Allegro in C major', composer: 'Gaetano Donizetti',
      performer: 'United States Air Force Strings', license: 'Public domain (U.S. Government work)',
      source: CM + 'Allegro_in_C_Major_-_Air_Force_Strings_-_United_States_Air_Force_Band.mp3' },
    { id: 'haydn-lark-2', remote: false, dur: 290,
      src: 'assets/audio/10-haydn-lark-adagio-cantabile.mp3',
      title: 'String Quartet Op. 64 No. 5 "The Lark" — II. Adagio cantabile', composer: 'Joseph Haydn',
      performer: 'Musopen String Quartet', license: 'Public domain (Musopen)',
      source: CM + 'Haydn_-_String_Quartet,_Op._64_No._5_in_D_major_%27The_Lark%27_-_II._Adagio._Cantabile_(Musopen_String_Quartet).flac' },
    { id: 'satie-gymnopedie-1', remote: false, dur: 187,
      src: 'assets/audio/19-satie-gymnopedie-1-macleod.mp3',
      stream: WM + '2/2a/Gymnopedie_No._1_%28ISRC_USUAN1100787%29.mp3',   // origin copy (reference only, not played)
      title: 'Gymnopédie No. 1', composer: 'Erik Satie (arr. Kevin MacLeod)',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Gymnopedie_No._1_(ISRC_USUAN1100787).mp3' },
    { id: 'suk-meditation', remote: false, dur: 404,
      src: 'assets/audio/07-suk-meditation-st-wenceslas.mp3',
      title: 'Meditation on "Saint Wenceslas", Op. 35a', composer: 'Josef Suk',
      performer: 'Musopen String Quartet', license: 'Public domain (Musopen)',
      source: CM + 'Suk_-_Meditation_on_the_Old_Czech_Chorale_Saint_Wenceslas,_Op._35a_(Musopen_String_Quartet).flac' },
    { id: 'grieg-holberg-5', remote: false, dur: 267,
      src: 'assets/audio/20-grieg-holberg-rigaudon.mp3',
      stream: WM + '4/4f/Grieg%27s_Suite_for_Strings%2C_Op._40%2C_%22From_Holberg%E2%80%99s_Time%22_-_V._Rigaudon_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3',   // origin copy (reference only, not played)
      title: 'Holberg Suite, Op. 40 — V. Rigaudon', composer: 'Edvard Grieg',
      performer: 'United States Marine Band, Chamber Orchestra', license: 'Public domain (U.S. Government work)',
      source: CM + 'Grieg%27s_Suite_for_Strings,_Op._40,_%22From_Holberg%E2%80%99s_Time%22_-_V._Rigaudon_-_Chamber_Orchestra_-_United_States_Marine_Band.mp3' },
    { id: 'dvorak-romanza', remote: false, dur: 365,
      src: 'assets/audio/08-dvorak-romanza-op51.mp3',
      title: 'String Quartet No. 10, Op. 51 — III. Romanza', composer: 'Antonín Dvořák',
      performer: 'Musopen String Quartet', license: 'Public domain (Musopen)',
      source: CM + 'Dvo%C5%99%C3%A1k_-_String_Quartet_No._10_in_E_flat_major,_Op._51_(B92)_-_III._Romanza._Andante_con_moto_(Musopen_String_Quartet).flac' }
    ,{ id: 'carol-jingle-bells-calm', genre: 'carol', remote: false, dur: 142,
      src: 'assets/audio/21-carol-jingle-bells-calm.mp3',
      title: 'Jingle Bells (Calm)', composer: 'James Lord Pierpont (arr. Kevin MacLeod)',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Jingle_Bells_(Calm)_(ISRC_USUAN1100188).mp3' },
    { id: 'carol-silent-night', genre: 'carol', remote: false, dur: 198,
      src: 'assets/audio/22-carol-silent-night.mp3',
      title: 'Silent Night', composer: 'Franz Xaver Gruber',
      performer: 'Singing Sergeants, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'Silent_Night_-_Singing_Sergeants_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-of-the-bells', genre: 'carol', remote: false, dur: 165,
      src: 'assets/audio/23-carol-of-the-bells.mp3',
      title: 'Carol of the Bells', composer: 'Mykola Leontovych',
      performer: 'Concert Band, United States Air Force Band of the Rockies', license: 'Public domain (U.S. Government work)',
      source: CM + 'Carol_of_the_Bells_-_Concert_Band_-_United_States_Air_Force_Band_of_the_Rockies.mp3' },
    { id: 'carol-coventry-carol', genre: 'carol', remote: false, dur: 49,
      src: 'assets/audio/24-carol-coventry-carol.mp3',
      title: 'Coventry Carol', composer: 'Traditional English Carol',
      performer: 'Concert Band, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'Coventry_Carol_-_Concert_Band_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-joy-to-the-world', genre: 'carol', remote: false, dur: 268,
      src: 'assets/audio/25-carol-joy-to-the-world.mp3',
      title: 'Joy to the World', composer: 'George Frideric Handel / Lowell Mason',
      performer: 'Diplomats, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'Joy_to_the_World_-_Diplomats_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-away-in-a-manger', genre: 'carol', remote: false, dur: 340,
      src: 'assets/audio/26-carol-away-in-a-manger.mp3',
      title: 'Away in a Manger (Jazz Big Band)', composer: 'James R. Murray',
      performer: 'Airmen of Note, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'Away_in_a_Manger_-_Airmen_of_Note_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-jingle-bells-2020', genre: 'carol', remote: false, dur: 133,
      src: 'assets/audio/27-carol-jingle-bells-2020.mp3',
      title: 'Jingle Bells (2020)', composer: 'James Lord Pierpont',
      performer: 'Starlifter & Roots in Blue, United States Air Force Band of Mid-America', license: 'Public domain (U.S. Government work)',
      source: CM + 'Jingle_Bells_(2020)_-_Starlifter_and_Roots_in_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3' },
    { id: 'jazz-brunch', genre: 'jazz', remote: false, dur: 323,
      src: 'assets/audio/28-jazz-brunch.mp3',
      title: 'Jazz Brunch', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Jazz_Brunch_(ISRC_USUAN1700074).mp3' },
    { id: 'jazz-airport-lounge', genre: 'jazz', remote: false, dur: 308,
      src: 'assets/audio/29-jazz-airport-lounge.mp3',
      title: 'Airport Lounge', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Airport_Lounge_(ISRC_USUAN1100806).mp3' },
    { id: 'jazz-backbay-lounge', genre: 'jazz', remote: false, dur: 267,
      src: 'assets/audio/30-jazz-backbay-lounge.mp3',
      title: 'Backbay Lounge', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Backbay_Lounge_(ISRC_USUAN1700068).mp3' },
    { id: 'jazz-bossa-antigua', genre: 'jazz', remote: false, dur: 283,
      src: 'assets/audio/31-jazz-bossa-antigua.mp3',
      title: 'Bossa Antigua', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Bossa_Antigua_(ISRC_USUAN1700069).mp3' },
    { id: 'jazz-casa-bossa-nova', genre: 'jazz', remote: false, dur: 242,
      src: 'assets/audio/32-jazz-casa-bossa-nova.mp3',
      title: 'Casa Bossa Nova', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Casa_Bossa_Nova_(ISRC_USUAN1600012).mp3' },
    { id: 'jazz-porch-swing-days', genre: 'jazz', remote: false, dur: 216,
      src: 'assets/audio/33-jazz-porch-swing-days.mp3',
      title: 'Porch Swing Days (Slower)', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Porch_Swing_Days_-_slower_(ISRC_USUAN1100715).mp3' },
    { id: 'jazz-alice-in-wonderland', genre: 'jazz', remote: false, dur: 205,
      src: 'assets/audio/34-jazz-alice-in-wonderland.mp3',
      title: 'Alice in Wonderland (Jazz)', composer: 'Sammy Fain',
      performer: 'Dimensions in Blue, United States Air Force Band of the West', license: 'Public domain (U.S. Government work)',
      source: CM + 'Alice_in_Wonderland_-_Dimensions_in_Blue_-_United_States_Air_Force_Band_of_the_West.mp3' },
    { id: 'jazz-kuri', genre: 'jazz', remote: false, dur: 266,
      src: 'assets/audio/35-jazz-kuri.mp3',
      title: 'Kuri (Jazz)', composer: 'United States Air Force Band',
      performer: 'Shades of Blue, United States Air Force Band of Mid-America', license: 'Public domain (U.S. Government work)',
      source: CM + 'Kuri_-_Shades_of_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3' }
    ,{ id: 'carol-we-wish-you', genre: 'carol', remote: false, dur: 138,
      src: 'assets/audio/36-carol-we-wish-you.mp3',
      title: 'We Wish You a Merry Christmas', composer: 'Traditional English Carol (arr. Kevin MacLeod)',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'We_Wish_you_a_Merry_Christmas_(ISRC_USUAN1100369).mp3' },
    { id: 'carol-oh-holy-night', genre: 'carol', remote: false, dur: 242,
      src: 'assets/audio/37-carol-oh-holy-night.mp3',
      title: 'O Holy Night', composer: 'Adolphe Adam (arr. Kevin MacLeod)',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Oh_Holy_Night_(ISRC_USUAN1100127).mp3' },
    { id: 'carol-angels-on-high', genre: 'carol', remote: false, dur: 146,
      src: 'assets/audio/38-carol-angels-on-high.mp3',
      title: 'Angels We Have Heard on High', composer: 'Traditional French Carol (arr. Kevin MacLeod)',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Angels_We_Have_Heard_on_High_(ISRC_USUAN1100329).mp3' },
    { id: 'carol-the-first-noel', genre: 'carol', remote: false, dur: 217,
      src: 'assets/audio/39-carol-the-first-noel.mp3',
      title: 'The First Noel (2020)', composer: 'Traditional English Carol',
      performer: 'Starlifter & Roots in Blue, United States Air Force Band of Mid-America', license: 'Public domain (U.S. Government work)',
      source: CM + 'The_First_Noel_(2020)_-_Starlifter_and_Roots_in_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3' },
    { id: 'carol-hark-herald-angels', genre: 'carol', remote: false, dur: 115,
      src: 'assets/audio/40-carol-hark-herald-angels.mp3',
      title: 'Hark! The Herald Angels Sing', composer: 'Felix Mendelssohn',
      performer: 'Singing Sergeants, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'Hark_the_Herald_Angels_Sing_-_Singing_Sergeants_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-o-christmas-tree', genre: 'carol', remote: false, dur: 347,
      src: 'assets/audio/41-carol-o-christmas-tree.mp3',
      title: 'O Christmas Tree (Jazz Big Band)', composer: 'Traditional German Carol',
      performer: 'Airmen of Note, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + 'O_Christmas_Tree_-_Airmen_of_Note_-_United_States_Air_Force_Band.mp3' },
    { id: 'carol-winter-wonderland', genre: 'carol', remote: false, dur: 364,
      src: 'assets/audio/42-carol-winter-wonderland.mp3',
      title: 'Winter Wonderland (Jazz Big Band)', composer: 'Felix Bernard',
      performer: 'Airmen of Note, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + '05-The_Airmen_of_Note-Christmas_Time_is_Here-Winter_Wonderland.mp3' },
    { id: 'carol-frosty-the-snowman', genre: 'carol', remote: false, dur: 367,
      src: 'assets/audio/43-carol-frosty-the-snowman.mp3',
      title: 'Frosty the Snowman (Jazz Big Band)', composer: 'Walter Rollins / Steve Nelson',
      performer: 'Airmen of Note, United States Air Force Band', license: 'Public domain (U.S. Government work)',
      source: CM + '11-The_Airmen_of_Note-Christmas_Time_is_Here-Frosty_the_Snowman.mp3' },
    { id: 'jazz-modern-samba', genre: 'jazz', remote: false, dur: 249,
      src: 'assets/audio/44-jazz-modern-samba.mp3',
      title: 'Modern Jazz Samba', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Modern_Jazz_Samba_(ISRC_USUAN1100153).mp3' },
    { id: 'jazz-hot-swing', genre: 'jazz', remote: false, dur: 50,
      src: 'assets/audio/45-jazz-hot-swing.mp3',
      title: 'Hot Swing', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Hot_Swing_(ISRC_USUAN1100202).mp3' },
    { id: 'jazz-poppers-prosecco', genre: 'jazz', remote: false, dur: 194,
      src: 'assets/audio/46-jazz-poppers-prosecco.mp3',
      title: 'Poppers and Prosecco', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Poppers_and_Prosecco_(ISRC_USUAN1700014).mp3' },
    { id: 'jazz-porch-swing-faster', genre: 'jazz', remote: false, dur: 185,
      src: 'assets/audio/47-jazz-porch-swing-faster.mp3',
      title: 'Porch Swing Days (Faster)', composer: 'Kevin MacLeod',
      performer: 'Kevin MacLeod (incompetech.com)', license: 'CC BY 3.0',
      source: CM + 'Porch_Swing_Days_-_faster_(ISRC_USUAN1100716).mp3' },
    { id: 'jazz-like-seamus', genre: 'jazz', remote: false, dur: 381,
      src: 'assets/audio/48-jazz-like-seamus.mp3',
      title: 'Like Seamus (Jazz)', composer: 'United States Air Force Band',
      performer: 'Shades of Blue, United States Air Force Band of Mid-America', license: 'Public domain (U.S. Government work)',
      source: CM + 'Like_Seamus_-_Shades_of_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3' },
    { id: 'jazz-shrinking-violet', genre: 'jazz', remote: false, dur: 289,
      src: 'assets/audio/49-jazz-shrinking-violet.mp3',
      title: 'Shrinking Violet (Jazz)', composer: 'United States Air Force Band',
      performer: 'Shades of Blue, United States Air Force Band of Mid-America', license: 'Public domain (U.S. Government work)',
      source: CM + 'Shrinking_Violet_-_Shades_of_Blue_-_United_States_Air_Force_Band_of_Mid-America.mp3' },
    { id: 'jazz-come-may', genre: 'jazz', remote: false, dur: 383,
      src: 'assets/audio/50-jazz-come-may.mp3',
      title: 'Come May (Jazz)', composer: 'United States Air Force Band',
      performer: 'Dimensions in Blue, United States Air Force Band of the West', license: 'Public domain (U.S. Government work)',
      source: CM + 'Come_May_-_Dimensions_in_Blue_-_United_States_Air_Force_Band_of_the_West.mp3' }
  ];

  /* Interleave classic, jazz, and Christmas carols evenly in shuffled order */
  function shuffleList(arr) {
    var a = arr.slice(), i, j, tmp;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(Math.random() * (i + 1));
      tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function buildMixedOrder(list) {
    var classic = [], jazz = [], carol = [], i, out = [];
    for (i = 0; i < list.length; i++) {
      if (list[i].genre === 'jazz') jazz.push(list[i]);
      else if (list[i].genre === 'carol') carol.push(list[i]);
      else classic.push(list[i]);
    }
    classic = shuffleList(classic);
    jazz = shuffleList(jazz);
    carol = shuffleList(carol);
    while (classic.length || jazz.length || carol.length) {
      if (classic.length) out.push(classic.shift());
      if (jazz.length) out.push(jazz.shift());
      if (carol.length) out.push(carol.shift());
    }
    return out;
  }
  TRACKS = buildMixedOrder(TRACKS);

  var VOLUME = 0.55;          // target gain (desktop; iOS ignores volume)
  var FADE_IN = 1.8, FADE_OUT = 2.4, TICK = 60;
  var RETRY_DELAY = 1500;     // ms before retrying a failed track
  var STALL_MS = 20000;       // no progress for this long while playing = failure
  var STORE = 'pochua.officeMusic.enabled';

  var el = new Audio();
  el.preload = 'none';
  el.setAttribute('playsinline', '');
  el.setAttribute('webkit-playsinline', '');

  var S = {
    officeOpen: false,
    enabled: readPref(),       // listener wants music (restored, still needs a gesture)
    unlocked: false,
    status: 'closed',
    index: 0,
    error: null,
    failures: 0                // consecutive failures (reset on a good start)
  };
  var gen = 0;                 // bumped by every load / stop; stale promises are ignored
  var retried = -1;            // index already retried once
  var rampTimer = null, watchTimer = null, retryTimer = null;
  var lastPos = 0, lastProgressAt = 0, unavailable = false;

  function readPref() { try { return global.localStorage.getItem(STORE) === '1'; } catch (e) { return false; } }
  function writePref() { try { global.localStorage.setItem(STORE, S.enabled ? '1' : '0'); } catch (e) {} }
  function clamp01(v) { return Math.max(0, Math.min(1, v)); }
  function shouldPlay() { return S.officeOpen && S.enabled && !unavailable; }

  /* ---------------- state & events ---------------- */
  function getState() {
    var t = TRACKS[S.index];
    var playing = !el.paused && !el.muted && S.status === 'playing';
    return {
      schema: 1,
      officeOpen: S.officeOpen,
      enabled: S.enabled,
      unlocked: S.unlocked,
      needsGesture: S.enabled && S.officeOpen && !S.unlocked,
      status: S.status,          // closed|off|locked|loading|playing|retrying|unavailable
      playing: playing,
      index: S.index,
      total: TRACKS.length,
      track: { id: t.id, title: t.title, composer: t.composer, performer: t.performer,
               license: t.license, source: t.source, remote: t.remote, durationHint: t.dur },
      position: el.currentTime || 0,
      duration: isFinite(el.duration) ? el.duration : t.dur,
      failures: S.failures,
      error: S.error
    };
  }
  var lastSig = '';
  function emit(force) {
    var st = getState();
    var sig = [st.officeOpen, st.enabled, st.unlocked, st.status, st.playing, st.index, st.failures, st.error && st.error.at].join('|');
    if (!force && sig === lastSig) return;
    lastSig = sig;
    try { global.dispatchEvent(new CustomEvent('officemusicchange', { detail: { state: st } })); } catch (e) {}
  }
  function setStatus(s) { S.status = s; emit(); }
  function deriveIdle() {
    if (!S.officeOpen) return 'closed';
    if (unavailable) return 'unavailable';
    if (!S.enabled) return 'off';
    if (!S.unlocked) return 'locked';
    return S.status;
  }

  /* ---------------- volume ---------------- */
  function stopRamp() { if (rampTimer) { clearInterval(rampTimer); rampTimer = null; } }
  function rampTo(to, sec, done) {
    stopRamp();
    var from = el.volume, steps = Math.max(1, Math.round(sec * 1000 / TICK)), i = 0;
    rampTimer = setInterval(function () {
      i++; var k = i / steps; k = k * k * (3 - 2 * k);
      try { el.volume = clamp01(from + (to - from) * k); } catch (e) {}
      if (i >= steps) { stopRamp(); if (done) done(); }
    }, TICK);
  }

  /* hard silence: used for office close / off / stale play. muted works on iOS
     where volume is read-only */
  function silence() {
    gen++;
    stopRamp(); stopWatch();
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    el.muted = true;
    try { el.pause(); } catch (e) {}
    try { el.volume = 0; } catch (e) {}
  }

  /* ---------------- playback ---------------- */
  function setSrc(i) {
    var t = TRACKS[i];
    if (el.getAttribute('data-id') !== t.id) {
      el.setAttribute('data-id', t.id);
      el.src = t.src;
      el.preload = 'auto';
      try { el.load(); } catch (e) {}
      lastPos = 0;
    }
    updateMediaSession();
  }

  /* must be callable synchronously inside a gesture handler */
  function playCurrent(fresh) {
    if (!shouldPlay()) return;
    var my = ++gen;
    if (fresh) setSrc(S.index);
    el.muted = false;
    try { el.volume = 0; } catch (e) {}
    setStatus('loading');
    var p;
    try { p = el.play(); } catch (e) { p = Promise.reject(e); }
    if (!p || !p.then) p = Promise.resolve();
    p.then(function () {
      if (my !== gen) return;                       // superseded
      if (!shouldPlay()) { silence(); setStatus(deriveIdle()); return; }   // pending-play race
      S.unlocked = true; S.failures = 0; S.error = null; unavailable = false;
      lastProgressAt = Date.now(); lastPos = el.currentTime;
      rampTo(VOLUME, FADE_IN);
      startWatch();
      setStatus('playing');
    }, function (err) {
      if (my !== gen) return;
      if (err && err.name === 'AbortError') return;  // pause()/new src cancelled it
      if (err && err.name === 'NotAllowedError') {   // no gesture yet
        S.unlocked = false; silence(); setStatus('locked'); return;
      }
      fail(err);
    });
  }

  function advance() {
    S.index = (S.index + 1) % TRACKS.length;
    retried = -1;
  }

  function fail(err) {
    var t = TRACKS[S.index];
    S.error = { code: (err && (err.code || err.name)) || 'error', message: String((err && err.message) || err || 'media error'),
                trackIndex: S.index, trackId: t.id, at: Date.now() };
    S.failures++;
    try { console.warn('[OfficeMusic]', t.id, S.error.message); } catch (e) {}
    silence();
    if (S.failures >= TRACKS.length + 1) {          // every track failed in a row: give up
      unavailable = true; setStatus('unavailable'); return;
    }
    if (retried !== S.index) retried = S.index;      // same track once more
    else advance();                                  // then skip it
    setStatus('retrying');
    var my = gen;
    retryTimer = setTimeout(function () {
      retryTimer = null;
      if (my !== gen || !shouldPlay()) return;
      el.removeAttribute('data-id');                 // force a fresh request
      playCurrent(true);
    }, RETRY_DELAY);
  }

  /* ---------------- track boundary & stall watch ---------------- */
  var switching = false;
  function startWatch() { stopWatch(); watchTimer = setInterval(watch, 250); }
  function stopWatch() { if (watchTimer) { clearInterval(watchTimer); watchTimer = null; } switching = false; }
  function watch() {
    if (!shouldPlay() || S.status !== 'playing') return;
    var now = Date.now(), ct = el.currentTime || 0;
    if (ct > lastPos + 0.05) { lastPos = ct; lastProgressAt = now; }
    else if (!el.paused && now - lastProgressAt > STALL_MS) { fail(new Error('stalled')); return; }
    var d = el.duration;
    if (!switching && isFinite(d) && d > 0 && d - ct <= FADE_OUT) {
      switching = true;
      var my = gen;
      rampTo(0, Math.max(0.3, d - ct - 0.05), function () {
        if (my !== gen || !shouldPlay()) return;
        nextTrack();
      });
    }
  }
  function nextTrack() {
    stopWatch(); advance(); playCurrent(true);
  }

  el.addEventListener('ended', function () { if (shouldPlay() && S.status === 'playing') nextTrack(); });
  el.addEventListener('error', function () {
    if (!el.error || !el.getAttribute('src')) return;
    if (shouldPlay() && (S.status === 'playing' || S.status === 'loading')) fail(el.error);
  });
  el.addEventListener('timeupdate', function () { if (document.visibilityState === 'hidden') watch(); });
  /* the OS (call, other app, headset) paused us while we should play */
  el.addEventListener('pause', function () {
    if (S.status === 'playing' && shouldPlay() && !el.ended && !switching) { stopWatch(); setStatus('paused'); }
  });
  el.addEventListener('playing', function () {
    if (!shouldPlay()) { silence(); setStatus(deriveIdle()); return; }   // late start after close
    if (S.status === 'paused') { startWatch(); setStatus('playing'); }
  });

  /* ---------------- gesture unlock (silent) ---------------- */
  function unlockSilently() {
    if (S.unlocked) return;
    var my = ++gen;
    setSrc(S.index);
    el.muted = true;                                  // nothing audible during unlock
    var p; try { p = el.play(); } catch (e) { p = null; }
    var done = function (ok) {
      if (ok) S.unlocked = true;
      /* the office opened while the unlock was still loading: start for real */
      if (S.unlocked && shouldPlay() && S.status !== 'playing' && S.status !== 'loading') { playCurrent(false); return; }
      if (my !== gen) { setStatus(deriveIdle()); return; }
      try { el.pause(); } catch (e) {}
      el.muted = true;
      try { el.currentTime = 0; } catch (e) {}
      setStatus(deriveIdle());
    };
    if (p && p.then) p.then(function () { done(true); }, function (e) { done(!(e && e.name === 'NotAllowedError')); });
    else done(true);
  }

  /* ---------------- media session ---------------- */
  function updateMediaSession() {
    var ms = global.navigator && global.navigator.mediaSession;
    if (!ms || typeof global.MediaMetadata !== 'function') return;
    var t = TRACKS[S.index];
    try { ms.metadata = new global.MediaMetadata({ title: t.title, artist: t.performer, album: t.composer }); } catch (e) {}
  }

  /* ---------------- public API ---------------- */
  function setOfficeOpen(open) {
    open = !!open;
    if (open === S.officeOpen) { emit(); return getState(); }
    S.officeOpen = open;
    if (!open) { silence(); setStatus('closed'); return getState(); }
    unavailable = false; S.failures = 0;            // a new day gets a fresh retry budget
    if (el.error) el.removeAttribute('data-id');
    if (S.enabled && S.unlocked) playCurrent(!el.getAttribute('data-id'));
    else setStatus(deriveIdle());
    return getState();
  }

  function enableFromGesture() {
    S.enabled = true; writePref();
    var reload = unavailable || S.status === 'retrying' || !!el.error;
    if (unavailable) { unavailable = false; S.failures = 0; }
    if (reload) el.removeAttribute('data-id');
    if (!S.officeOpen) { unlockSilently(); setStatus(deriveIdle()); return getState(); }
    if (S.status !== 'playing') playCurrent(!el.getAttribute('data-id'));
    return getState();
  }

  function disable() {
    S.enabled = false; writePref();
    var my = ++gen;                                  // invalidate any pending play() now
    if (!el.paused && !el.muted) {
      stopWatch();
      rampTo(0, 0.4, function () { if (my === gen) { silence(); setStatus(deriveIdle()); } });
      S.status = 'off'; emit();
    } else { silence(); setStatus(deriveIdle()); }
  }

  function toggleFromGesture() {
    if (!S.enabled) return enableFromGesture();
    if (S.officeOpen && (S.status === 'paused' || S.status === 'locked' || S.status === 'unavailable')) return enableFromGesture();
    disable();
    return getState();
  }

  function nextFromGesture() {
    advance();
    el.removeAttribute('data-id');
    if (shouldPlay()) { stopWatch(); playCurrent(true); }
    else { silence(); if (!S.unlocked) unlockSilently(); setStatus(deriveIdle()); }
    return getState();
  }

  global.OfficeMusic = {
    setOfficeOpen: setOfficeOpen,
    enableFromGesture: enableFromGesture,
    toggleFromGesture: toggleFromGesture,
    nextFromGesture: nextFromGesture,
    getState: getState,
    tracks: TRACKS.map(function (t, i) {
      return { index: i, id: t.id, title: t.title, composer: t.composer, performer: t.performer,
               license: t.license, source: t.source, remote: t.remote, src: t.src, stream: t.stream || null, durationHint: t.dur };
    })
  };
  S.status = deriveIdle();
  emit(true);
})(window);
