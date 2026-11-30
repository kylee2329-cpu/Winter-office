// Front QA (no dependencies): node tests/front.test.mjs
// Runs the schedule logic from js/app.js and the weather module js/weather.js
// in a stubbed environment, under several device time zones.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

if (!process.env.__CHILD) {
  let failed = 0;
  for (const tz of ['Asia/Seoul', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
    try {
      const out = execFileSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ: tz, __CHILD: '1' } });
      process.stdout.write(`[TZ=${tz}]\n` + out.toString());
    } catch (e) { failed++; process.stdout.write(`[TZ=${tz}] FAILED\n` + (e.stdout || '') + (e.stderr || '')); }
  }
  console.log(failed ? `\n${failed} time zone run(s) failed` : '\nALL PASS');
  process.exit(failed ? 1 : 0);
}

let pass = 0, fail = 0;
const ok = (cond, name) => { if (cond) pass++; else { fail++; console.log('  FAIL', name); } };

// ---------- schedule (extract pure functions from app.js) ----------
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8').replace(/\r\n/g, '\n');   // CRLF checkouts (Windows)
const grab = (re) => { const m = app.match(re); if (!m) throw new Error('extract failed ' + re); return m[0]; };
const src = [
  grab(/const H = 3600000[^\n]*\n/),
  grab(/const OPEN_FROM[^\n]*\n/), grab(/const OPEN_TO[^\n]*\n/),
  grab(/function isAwakeAt\(ms\) \{[\s\S]*?\n  \}\n/),
  grab(/function kst\(ms\) \{[\s\S]*?\n  \}\n/),
  grab(/function isSleepAt\(ms\)[^\n]*\n/),
  grab(/function nextBoundary\(ms\) \{[\s\S]*?\n  \}\n/),
  'return { isSleepAt, nextBoundary };'
].join('');
const { isSleepAt, nextBoundary } = new Function(src)();
const S = (iso) => isSleepAt(Date.parse(iso));

const cases = [
  ['2026-11-30T09:29:59.999+09:00', false], ['2026-11-30T09:30:00.000+09:00', true],
  ['2026-11-30T17:29:59.999+09:00', true],  ['2026-11-30T17:30:00.000+09:00', false],
  ['2026-11-30T00:00:00+09:00', false], ['2026-11-30T23:59:59+09:00', false],
  ['2026-12-01T12:00:00+09:00', true], ['2026-12-02T12:00:00+09:00', true],
  ['2026-12-03T12:00:00+09:00', true], ['2026-12-04T17:29:59+09:00', true],
  ['2026-12-04T17:30:00+09:00', false], ['2026-12-05T12:00:00+09:00', false], // Sat
  ['2026-12-06T12:00:00+09:00', false], // Sun
  ['2026-11-30T00:30:00Z', true],       // = Mon 09:30 KST
  ['2026-11-30T00:29:59Z', false],
  ['2026-11-29T23:59:00Z', false],      // Sun UTC, Mon 08:59 KST
  ['2026-12-04T08:29:59Z', true],       // Fri 17:29:59 KST
  ['2026-12-04T08:30:00Z', false],
  ['2026-12-31T12:00:00+09:00', true], ['2027-01-01T12:00:00+09:00', true] // Fri, no holiday rule
];
// table lists AWAKE (office open) expectations; sleep is the inverse
for (const [iso, want] of cases) ok(S(iso) === !want, `awake ${iso} -> ${want}`);

const NB = (iso) => new Date(nextBoundary(Date.parse(iso))).toISOString();
ok(NB('2026-11-30T03:00:00+09:00') === '2026-11-30T00:30:00.000Z', 'next boundary Mon early -> Mon 09:30');
ok(NB('2026-11-30T09:30:00+09:00') === '2026-11-30T08:30:00.000Z', 'next boundary at 09:30 -> 17:30');
ok(NB('2026-12-04T17:30:00+09:00') === '2026-12-07T00:30:00.000Z', 'next boundary Fri 17:30 -> Mon 09:30');
ok(NB('2026-12-05T10:00:00+09:00') === '2026-12-07T00:30:00.000Z', 'next boundary Sat -> Mon 09:30');
// sweep: every minute for 2 weeks, the boundary is exactly where the state flips
let t = Date.parse('2026-11-29T00:00:00+09:00'); const end = t + 14 * 86400000; let flips = 0, bad = 0;
while (t < end) {
  const nb = nextBoundary(t);
  if (isSleepAt(nb) === isSleepAt(t) || isSleepAt(nb - 1) !== isSleepAt(t)) bad++;
  if (isSleepAt(t) !== isSleepAt(t + 60000)) flips++;
  t += 60000;
}
ok(bad === 0, 'boundary sweep consistent'); ok(flips === 20, `20 flips in two weeks (got ${flips})`);

// ---------- weather module (v11: device location, default 송파) ----------
const wsrc = readFileSync(path.join(root, 'js/weather.js'), 'utf8');
const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await flush(); };
const hdr = (h) => ({ get: (k) => h[k.toLowerCase()] ?? null });
const MET_RE = /^https:\/\/api\.met\.no\/weatherapi\/locationforecast\/2\.0\/compact\?lat=(-?[\d.]+)&lon=(-?[\d.]+)$/;
const BDC_RE = /^https:\/\/api\.bigdatacloud\.net\/data\/reverse-geocode-client\?latitude=(-?[\d.]+)&longitude=(-?[\d.]+)&localityLanguage=ko$/;

function series(temp, sym) {
  const now = Date.now(), hour = Math.floor(now / 3600000) * 3600000;
  return { properties: { timeseries: [
    { time: new Date(hour).toISOString(), data: { instant: { details: { air_temperature: temp, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: sym || 'cloudy' }, details: { precipitation_amount: 0 } } } },
    { time: new Date(hour + 3600000).toISOString(), data: { instant: { details: { air_temperature: temp, wind_speed: 2 } }, next_1_hours: { summary: { symbol_code: sym || 'cloudy' }, details: { precipitation_amount: 0 } } } }
  ] } };
}
const metOk = (json) => ({ ok: true, status: 200, headers: hdr({ expires: new Date(Date.now() + 1800000).toUTCString(), 'last-modified': 'Mon, 30 Nov 2026 03:48:32 GMT' }), json: async () => json });
const krName = (gu) => ({ countryCode: 'KR', countryName: '대한민국', principalSubdivision: '서울특별시', city: '서울특별시', locality: '잠실동',
  localityInfo: { administrative: [ { name: '대한민국', adminLevel: 2 }, { name: '서울특별시', adminLevel: 4 }, { name: gu, adminLevel: 6 }, { name: '잠실동', adminLevel: 8 } ] } });

// One isolated copy of weather.js with fake timers, fake geolocation and a URL router.
function makeEnv(opts = {}) {
  const store = Object.assign({}, opts.store || {});
  const listeners = {}, events = [], calls = [], timers = [];
  let clock = 0;
  const win = {
    addEventListener: (n, f) => { (listeners[n] ||= []).push(f); },
    dispatchEvent: (e) => { if (e.type === 'officeweatherchange') events.push(e.detail); (listeners[e.type] || []).forEach((f) => f(e)); return true; }
  };
  const ls = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  class CE { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
  const doc = { hidden: false, addEventListener: (n, f) => { (listeners['doc:' + n] ||= []).push(f); } };
  const geoCalls = [];
  const nav = {};
  if (opts.geo !== 'none') {
    nav.geolocation = { getCurrentPosition: (ok, err, o) => {
      geoCalls.push({ ok, err, o });
      if (opts.geoThrows) throw new Error('boom');
    } };
  }
  const st = (fn, ms) => { timers.push({ fn, at: clock + (ms || 0), dead: false }); return timers.length; };
  const ct = (id) => { if (id && timers[id - 1]) timers[id - 1].dead = true; };
  const route = opts.route || (() => { throw new Error('no route'); });
  const fetchStub = (u, o) => { calls.push({ u, o }); return Promise.resolve().then(() => route(u, o)); };
  new Function('window', 'localStorage', 'fetch', 'CustomEvent', 'document', 'setTimeout', 'clearTimeout', 'setInterval', 'AbortController', 'navigator', 'isSecureContext', wsrc)(
    win, ls, fetchStub, CE, doc, st, ct, () => 0, AbortController, nav, opts.insecure ? false : true);
  const advance = (ms) => { clock += ms; for (const t of timers) if (!t.dead && t.at <= clock) { t.dead = true; t.fn(); } };
  const fix = (lat, lon, i) => geoCalls[i ?? geoCalls.length - 1].ok({ coords: { latitude: lat, longitude: lon, accuracy: 30 } });
  const fail = (code, i) => geoCalls[i ?? geoCalls.length - 1].err({ code });
  return { W: win.OfficeWeather, store, events, calls, geoCalls, advance, fix, fail, win, listeners,
           met: () => calls.filter((c) => MET_RE.test(c.u)), bdc: () => calls.filter((c) => BDC_RE.test(c.u)) };
}

{ // pure helpers
  const { W } = makeEnv();
  ok(W.DEFAULT.lat === 37.5145 && W.DEFAULT.lon === 127.1059 && W.DEFAULT.name === '송파', 'default place = 송파 37.5145, 127.1059');
  ok(W._modeFor('clearsky_day', 2, true) === 'sun', 'clear day -> sun');
  ok(W._modeFor('clearsky_night', 2, false) === 'night', 'clear night -> night');
  ok(W._modeFor('partlycloudy_day', 2, true) === 'cloud', 'partly cloudy -> cloud');
  ok(W._modeFor('fog', 2, true) === 'cloud', 'fog -> cloud');
  ok(W._modeFor('lightrain', 2, true) === 'rain', 'rain');
  ok(W._modeFor('rainandthunder', 2, false) === 'rain', 'thunder -> rain (night keeps rain)');
  ok(W._modeFor('heavysnowshowers_day', 2, true) === 'snow', 'snow');
  ok(W._modeFor('sleet', 2, true) === 'snow', 'sleet -> snow');
  ok(W._modeFor('cloudy', 9, true) === 'wind', 'strong wind on dry day -> wind');
  ok(W._modeFor('rain', 12, true) === 'rain', 'precip beats wind');
  ok(W._isDayAt(new Date('2026-11-30T12:00:00+09:00')) === true, 'noon is day (Seoul)');
  ok(W._isDayAt(new Date('2026-11-30T00:00:00+09:00')) === false, 'midnight is night');
  ok(W._isDayAt(new Date('2026-11-30T17:00:00+09:00')) === true, '17:00 still day');
  ok(W._isDayAt(new Date('2026-11-30T17:30:00+09:00')) === false, '17:30 after sunset');
  // day/night follows the place: 12:00 KST is night in London
  ok(W._isDayAt(new Date('2026-11-30T12:00:00+09:00'), 51.5, -0.12) === false, 'day/night uses place coordinates');

  const now = new Date();
  const hour = new Date(Math.floor(now.getTime() / 3600000) * 3600000);
  const payload = { properties: { timeseries: [
    { time: new Date(hour - 3600000).toISOString(), data: { instant: { details: { air_temperature: 1, wind_speed: 1 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 3 } } } },
    { time: hour.toISOString(), data: { instant: { details: { air_temperature: 12.6, wind_speed: 3.1 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' }, details: { precipitation_amount: 0.2 } } } },
    { time: new Date(+hour + 3600000).toISOString(), data: { instant: { details: { air_temperature: 20, wind_speed: 1 } }, next_1_hours: { summary: { symbol_code: 'snow' }, details: { precipitation_amount: 5 } } } }
  ] } };
  const p = W._parse(payload, now);
  const frac = (now - hour) / 3600000;
  ok(Math.abs(p.temp - (12.6 + (20 - 12.6) * frac)) < 1e-9 && p.symbol === 'partlycloudy_day' && p.sky === '구름 조금' && p.precip === 0.2, 'picks current-hour entry, interpolates temperature');
  ok(p.source === 'forecast' && p.precipFrom === +hour && p.precipHours === 1, 'forecast labels + precip hour window');

  // region names: Korea -> 시·군·구, abroad -> city
  ok(W._placeName(krName('송파구')) === '송파구', 'KR name = 구');
  ok(W._placeName({ countryCode: 'KR', city: '수원시', localityInfo: { administrative: [{ name: '경기도', adminLevel: 4 }, { name: '수원시', adminLevel: 6 }, { name: '영통구', adminLevel: 7 }, { name: '원천동', adminLevel: 8 }] } }) === '영통구', 'KR 일반구 preferred');
  ok(W._placeName({ countryCode: 'KR', city: '양평군', localityInfo: { administrative: [] } }) === '양평군', 'KR fallback to city');
  ok(W._placeName({ countryCode: 'JP', city: '신주쿠구', locality: '니시신주쿠', localityInfo: { administrative: [{ name: '도쿄도', adminLevel: 4 }] } }) === '신주쿠구', 'abroad: city');
  ok(W._placeName({ countryCode: 'US', city: '', locality: 'Pacific Ocean', countryName: '' }) === 'Pacific Ocean', 'abroad: locality fallback');
  ok(W._placeName({ countryCode: 'FR', city: '<b>Paris</b>' }) === 'bParis/b', 'name is sanitised');
  ok(W._placeName({}) === null && W._placeName(null) === null, 'no name -> null');
}

{ // allowed: current position weather + region name; exact coords never stored; v10 Gwanggyo cache removed
  const gwang = JSON.stringify({ json: series(99, 'clearsky_day'), fetchedAt: Date.now(), expires: Date.now() + 1e7 });
  const E = makeEnv({ store: { 'pochua.weather.v1': gwang }, route: (u) => {
    if (MET_RE.test(u)) return metOk(series(4, 'cloudy'));
    if (BDC_RE.test(u)) return { ok: true, status: 200, json: async () => krName('부산진구') };
  } });
  E.W.start();
  ok(!('pochua.weather.v1' in E.store), 'old v10 (광교) cache deleted on start');
  ok(E.W.getState().status === 'loading' && E.W.getState().place.kind === 'locating', 'locating first, nothing shown');
  ok(E.geoCalls.length === 1 && E.geoCalls[0].o.enableHighAccuracy === false && E.geoCalls[0].o.timeout === 10000, 'getCurrentPosition auto-called, low accuracy, 10 s timeout');
  E.fix(35.158214, 129.059871);
  await settle();
  const s = E.W.getState();
  ok(s.status === 'ok' && s.temp === 4 && s.place.kind === 'current' && s.place.label === '부산진구', 'allowed -> current place weather + name');
  ok(E.met().length === 1 && E.met()[0].u.endsWith('lat=35.16&lon=129.06'), 'MET gets 2-decimal coords');
  ok(E.bdc().length === 1 && E.bdc()[0].u.includes('latitude=35.158&longitude=129.06&'), 'geocoder gets 3-decimal coords');
  ok(E.calls.every((c) => c.o.credentials === 'omit'), 'no credentials sent');
  ok(!E.calls.some((c) => /reverse-geocode-client(\?|$)/.test(c.u) && !/latitude=/.test(c.u)), 'geocoder never called without coordinates (no IP lookup)');
  ok(!E.met().some((c) => c.u.includes('37.5145')), 'default 송파 not fetched when location allowed');
  const dump = JSON.stringify(E.store);
  ok(!dump.includes('35.158') && !dump.includes('129.059'), 'exact coordinates never written to storage');
  ok(dump.includes('cur:35.16,129.06') && dump.includes('부산진구'), 'per-place cache + name cached by ~1 km cell');
  ok(!E.events.some((e) => e.temp === 99), 'Gwanggyo data never shown');
}

{ // position OK but region name fails -> stays on current-position weather (not 송파)
  const E = makeEnv({ route: (u) => {
    if (MET_RE.test(u)) return metOk(series(7));
    if (BDC_RE.test(u)) return { ok: false, status: 503, json: async () => ({}) };
  } });
  E.W.start(); E.fix(33.4996, 126.5312); await settle();
  const s = E.W.getState();
  ok(s.status === 'ok' && s.temp === 7 && s.place.kind === 'current' && s.place.label === '현재 위치' && s.place.nameStatus === 'failed', 'name failure keeps current weather, label 현재 위치');
  ok(E.met().length === 1 && E.met()[0].u.endsWith('lat=33.5&lon=126.53'), 'no switch to default place');
  // geocoder throws (network) as well
  const E2 = makeEnv({ route: (u) => { if (MET_RE.test(u)) return metOk(series(8)); throw new TypeError('Failed to fetch'); } });
  E2.W.start(); E2.fix(48.8566, 2.3522); await settle();
  ok(E2.W.getState().place.kind === 'current' && E2.W.getState().temp === 8, 'geocoder network error keeps current weather');
  // geocoder returns no usable name
  const E3 = makeEnv({ route: (u) => { if (MET_RE.test(u)) return metOk(series(9)); return { ok: true, status: 200, json: async () => ({}) }; } });
  E3.W.start(); E3.fix(48.8566, 2.3522); await settle();
  ok(E3.W.getState().place.label === '현재 위치' && E3.W.getState().temp === 9, 'empty geocoder answer keeps current weather');
}

// fallbacks: denied / unavailable / timeout / no geolocation / throws / insecure / bad coords -> 송파
for (const [name, setup, act, reason] of [
  ['denied', {}, (E) => E.fail(1), 'denied'],
  ['unavailable', {}, (E) => E.fail(2), 'unavailable'],
  ['timeout', {}, (E) => E.fail(3), 'timeout'],
  ['unsupported', { geo: 'none' }, () => {}, 'unsupported'],
  ['throws', { geoThrows: true }, () => {}, 'error'],
  ['insecure', { insecure: true }, () => {}, 'insecure'],
  ['bad coords', {}, (E) => E.fix(NaN, 200), 'error'],
  ['watchdog (no answer)', {}, (E) => E.advance(13000), 'timeout']
]) {
  const gwang = JSON.stringify({ json: series(99, 'clearsky_day'), fetchedAt: Date.now(), expires: Date.now() + 1e7 });
  const E = makeEnv(Object.assign({ store: { 'pochua.weather.v1': gwang }, route: (u) => MET_RE.test(u) ? metOk(series(2)) : { ok: false, status: 500 } }, setup));
  E.W.start(); act(E); await settle();
  const s = E.W.getState();
  ok(s.status === 'ok' && s.temp === 2 && s.place.kind === 'default' && s.place.label === '송파' && s.place.reason === reason,
    `${name} -> 기본 위치 송파 (reason ${reason}) got ${JSON.stringify(s.place)}`);
  ok(E.met().length === 1 && E.met()[0].u.endsWith('lat=37.5145&lon=127.1059'), `${name}: MET at 송파`);
  ok(E.bdc().length === 0, `${name}: no geocoder call`);
  ok(!E.events.some((e) => e.temp === 99), `${name}: no Gwanggyo data`);
}

{ // watchdog then late success -> switches to current position; earlier error after watchdog ignored
  const E = makeEnv({ route: (u) => MET_RE.test(u) ? metOk(series(u.includes('37.5145') ? 2 : 5)) : { ok: true, status: 200, json: async () => krName('강남구') } });
  E.W.start();
  E.advance(12999); await settle();
  ok(E.W.getState().place.kind === 'locating', 'before watchdog: still locating');
  E.advance(1); await settle();
  ok(E.W.getState().place.kind === 'default', 'watchdog -> default');
  E.fix(37.4979, 127.0276); await settle();
  const s = E.W.getState();
  ok(s.place.kind === 'current' && s.place.label === '강남구' && s.temp === 5, 'late success after watchdog switches to current position');
}

{ // device moves away and comes back; slow responses for the old place never overwrite the new one
  let resolveA = null; let aCount = 0;
  const E = makeEnv({ route: (u) => {
    if (BDC_RE.test(u)) {
      const la = +u.match(BDC_RE)[1];
      return { ok: true, status: 200, json: async () => krName(la > 36 ? '송파구' : '해운대구') };
    }
    if (u.endsWith('lat=37.51&lon=127.1')) { aCount++; return new Promise((r) => { resolveA = () => r(metOk(series(11))); }); }
    if (u.endsWith('lat=35.16&lon=129.16')) return metOk(series(15));
    throw new Error('unexpected ' + u);
  } });
  E.W.start(); E.fix(37.5123, 127.1021); await settle();
  ok(E.W.getState().status === 'loading' && E.W.getState().place.label === '송파구', 'A: name shown while forecast pending');
  // move to B before A's forecast arrives
  E.W.relocate(); E.fix(35.1631, 129.1635); await settle();
  let s = E.W.getState();
  ok(s.place.label === '해운대구' && s.temp === 15, 'B shown after move');
  resolveA(); await settle();
  s = E.W.getState();
  ok(s.place.label === '해운대구' && s.temp === 15, 'late A forecast does not overwrite B');
  // small jitter at B (< 1 km): same place, no new requests
  const n0 = E.calls.length;
  E.W.relocate(); E.fix(35.1660, 129.1600); await settle();
  ok(E.calls.length === n0 && E.W.getState().place.id === s.place.id, 'move < 1 km keeps place, no requests');
  // come back to A: cached forecast (stored by the late answer) + cached name, no new network
  E.W.relocate(); E.fix(37.5130, 127.1030); await settle();
  s = E.W.getState();
  ok(s.place.label === '송파구' && s.temp === 11 && s.place.kind === 'current', 'back at A: A data');
  ok(aCount === 1 && E.bdc().length === 2, 'return uses per-place caches (no refetch, no new geocode)');
  // permission revoked on re-check -> default
  E.W.relocate(); E.fail(1); await settle();
  s = E.W.getState();
  ok(s.place.kind === 'default' && s.place.reason === 'denied', 'denied on recheck -> default');
}

// re-check failures after a successful fix (Seoul / Busan) -> 송파 immediately, no grace period;
// a later successful fix in the same session returns to the current position
for (const [city, lat, lon, gu, metTail] of [
  ['서울', 37.5663, 126.9019, '마포구', 'lat=37.57&lon=126.9'],
  ['부산', 35.1631, 129.1635, '해운대구', 'lat=35.16&lon=129.16']
]) {
  for (const [what, act, reason] of [
    ['timeout', (E) => E.fail(3), 'timeout'],
    ['unavailable', (E) => E.fail(2), 'unavailable'],
    ['error', (E) => E.fail(0), 'error'],
    ['watchdog', (E) => E.advance(13000), 'timeout']
  ]) {
    const E = makeEnv({ route: (u) => {
      if (BDC_RE.test(u)) return { ok: true, status: 200, json: async () => krName(gu) };
      return metOk(series(u.includes('37.5145') ? 2 : 9));
    } });
    E.W.start(); E.fix(lat, lon); await settle();
    let s = E.W.getState();
    ok(s.place.kind === 'current' && s.place.label === gu && s.temp === 9 && E.met().at(-1).u.endsWith(metTail), `${city} allowed -> current`);
    E.W.relocate(); act(E); await settle();             // fix is only seconds old: still no exception
    s = E.W.getState();
    ok(s.place.kind === 'default' && s.place.label === '송파' && s.place.reason === reason && s.temp === 2, `${city} then re-check ${what} -> 송파 immediately`);
    ok(E.met().at(-1).u.endsWith('lat=37.5145&lon=127.1059'), `${city} ${what}: 송파 forecast fetched`);
    E.W.relocate(); E.fix(lat + 0.0002, lon + 0.0002); await settle();   // allowed again, same spot
    s = E.W.getState();
    ok(s.place.kind === 'current' && s.place.label === gu && s.temp === 9 && s.place.reason === null, `${city} ${what}: allowed again -> back to current`);
  }
}

{ // slow region name for an old place never labels the new place
  let resolveName = null;
  const E = makeEnv({ route: (u) => {
    if (MET_RE.test(u)) return metOk(series(3));
    const la = +u.match(BDC_RE)[1];
    if (la > 36) return new Promise((r) => { resolveName = () => r({ ok: true, status: 200, json: async () => krName('마포구') }); });
    return { ok: true, status: 200, json: async () => krName('수영구') };
  } });
  E.W.start(); E.fix(37.5663, 126.9019); await settle();
  E.W.relocate(); E.fix(35.1455, 129.1131); await settle();   // geocode for B skipped while A's is in flight
  resolveName(); await settle();
  const s = E.W.getState();
  ok(s.place.id === 'cur:35.15,129.11' && s.place.label !== '마포구', 'old name never shown on new place');
  ok(JSON.parse(E.store['pochua.place.v1'])['cur:37.57,126.90'].name === '마포구', 'old name cached under its own cell');
  // next fresh fix at B (after retry gap) fetches B's name
  const realNow = Date.now; Date.now = () => realNow() + 11 * 60 * 1000;
  try { E.W.relocate(); E.fix(35.1456, 129.1132); await settle(); } finally { Date.now = realNow; }
  ok(E.W.getState().place.label === '수영구', 'name retried with a fresh fix at B');
}

{ // HTTP behaviour at the default place (Expires, If-Modified-Since, 304, offline, 500)
  let impl = (u) => metOk(series(12.6));
  const E = makeEnv({ geo: 'none', route: (u, o) => impl(u, o) });
  E.W.start(); await settle();
  ok(E.W.getState().status === 'ok' && E.W.getState().temp === 12.6, 'default fetch ok');
  ok(!!E.store['pochua.weather.v2'] && E.store['pochua.weather.v2'].includes('"default"'), 'default cached under its own key');
  const n0 = E.calls.length; await E.W.refresh(false); ok(E.calls.length === n0, 'honours Expires (no refetch)');
  impl = () => ({ ok: false, status: 304, headers: hdr({ expires: new Date(Date.now() + 1800000).toUTCString() }), json: async () => ({}) });
  await E.W.refresh(true);
  ok(E.calls.at(-1).o.headers['If-Modified-Since'] === 'Mon, 30 Nov 2026 03:48:32 GMT', 'If-Modified-Since sent');
  ok(E.W.getState().status === 'ok' && E.W.getState().temp === 12.6, '304 keeps cached data');
  impl = () => { throw new TypeError('Failed to fetch'); };
  await E.W.refresh(true);
  ok(E.W.getState().status === 'stale' && E.W.getState().temp === 12.6 && /Failed/.test(E.W.getState().error), 'offline -> stale with last good data');
  impl = () => ({ ok: false, status: 500, headers: hdr({}), json: async () => ({}) });
  await E.W.refresh(true);
  ok(E.W.getState().status === 'stale' && E.W.getState().error === 'HTTP 500', 'HTTP 500 -> stale');
  ok(E.W.getState().place.kind === 'default', 'still default place');
  // no data at all -> error, still labelled 송파
  const E2 = makeEnv({ geo: 'none', route: () => { throw new TypeError('Failed to fetch'); } });
  E2.W.start(); await settle();
  ok(E2.W.getState().status === 'error' && E2.W.getState().place.label === '송파', 'no data -> error at 송파');
}

{ // periodic recheck: tick relocates after 15 min
  const E = makeEnv({ route: (u) => MET_RE.test(u) ? metOk(series(1)) : { ok: true, status: 200, json: async () => krName('송파구') } });
  E.W.start(); E.fix(37.51, 127.10); await settle();
  ok(E.W._const.RELOCATE_GAP === 15 * 60 * 1000, 'relocate gap 15 min');
  const vis = E.listeners['doc:visibilitychange'] || [];
  ok(vis.length === 1 && (E.listeners.online || []).length === 1, 'relocates on visibility/online');
}

console.log(`  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
