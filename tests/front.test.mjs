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
const app = readFileSync(path.join(root, 'js/app.js'), 'utf8');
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
  ['2026-11-30T17:59:59.999+09:00', true],  ['2026-11-30T18:00:00.000+09:00', false],
  ['2026-11-30T00:00:00+09:00', false], ['2026-11-30T23:59:59+09:00', false],
  ['2026-12-01T12:00:00+09:00', true], ['2026-12-02T12:00:00+09:00', true],
  ['2026-12-03T12:00:00+09:00', true], ['2026-12-04T17:59:59+09:00', true],
  ['2026-12-04T18:00:00+09:00', false], ['2026-12-05T12:00:00+09:00', false], // Sat
  ['2026-12-06T12:00:00+09:00', false], // Sun
  ['2026-11-30T00:30:00Z', true],       // = Mon 09:30 KST
  ['2026-11-30T00:29:59Z', false],
  ['2026-11-29T23:59:00Z', false],      // Sun UTC, Mon 08:59 KST
  ['2026-12-04T08:59:59Z', true],       // Fri 17:59:59 KST
  ['2026-12-04T09:00:00Z', false],
  ['2026-12-31T12:00:00+09:00', true], ['2027-01-01T12:00:00+09:00', true] // Fri, no holiday rule
];
// table lists AWAKE (office open) expectations; sleep is the inverse
for (const [iso, want] of cases) ok(S(iso) === !want, `awake ${iso} -> ${want}`);

const NB = (iso) => new Date(nextBoundary(Date.parse(iso))).toISOString();
ok(NB('2026-11-30T03:00:00+09:00') === '2026-11-30T00:30:00.000Z', 'next boundary Mon early -> Mon 09:30');
ok(NB('2026-11-30T09:30:00+09:00') === '2026-11-30T09:00:00.000Z', 'next boundary at 09:30 -> 18:00');
ok(NB('2026-12-04T18:00:00+09:00') === '2026-12-07T00:30:00.000Z', 'next boundary Fri 18:00 -> Mon 09:30');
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

// ---------- weather module ----------
const store = {};
const listeners = {};
const win = {
  localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
  addEventListener: (n, f) => { (listeners[n] ||= []).push(f); },
  dispatchEvent: (e) => { (listeners[e.type] || []).forEach((f) => f(e)); return true; }
};
class CE { constructor(type, o) { this.type = type; this.detail = o && o.detail; } }
let fetchImpl = null; const calls = [];
const doc = { hidden: false, addEventListener() {} };
const wsrc = readFileSync(path.join(root, 'js/weather.js'), 'utf8');
new Function('window', 'localStorage', 'fetch', 'CustomEvent', 'document', 'setTimeout', 'clearTimeout', 'setInterval', 'AbortController', wsrc)(
  win, win.localStorage, (u, o) => { calls.push({ u, o }); return fetchImpl(u, o); }, CE, doc,
  () => 0, () => {}, () => 0, AbortController);
const W = win.OfficeWeather;

ok(W.LAT === 37.282 && W.LON === 127.065, 'fixed Gwanggyo lake coordinates (<=4 decimals)');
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
// sun: Seoul noon is day, midnight is night; 30 Nov sunset ~17:14 KST
ok(W._isDayAt(new Date('2026-11-30T12:00:00+09:00')) === true, 'noon is day');
ok(W._isDayAt(new Date('2026-11-30T00:00:00+09:00')) === false, 'midnight is night');
ok(W._isDayAt(new Date('2026-11-30T17:00:00+09:00')) === true, '17:00 still day');
ok(W._isDayAt(new Date('2026-11-30T17:30:00+09:00')) === false, '17:30 after sunset');

const now = new Date();
const hour = new Date(Math.floor(now.getTime() / 3600000) * 3600000);
const payload = { properties: { timeseries: [
  { time: new Date(hour - 3600000).toISOString(), data: { instant: { details: { air_temperature: 1, wind_speed: 1 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 3 } } } },
  { time: hour.toISOString(), data: { instant: { details: { air_temperature: 12.6, wind_speed: 3.1 } }, next_1_hours: { summary: { symbol_code: 'partlycloudy_day' }, details: { precipitation_amount: 0.2 } } } },
  { time: new Date(+hour + 3600000).toISOString(), data: { instant: { details: { air_temperature: 20, wind_speed: 1 } }, next_1_hours: { summary: { symbol_code: 'snow' }, details: { precipitation_amount: 5 } } } }
] } };
const hdr = (h) => ({ get: (k) => h[k.toLowerCase()] ?? null });
const p = W._parse(payload, now);
const frac = (now - hour) / 3600000;
ok(Math.abs(p.temp - (12.6 + (20 - 12.6) * frac)) < 1e-9 && p.symbol === 'partlycloudy_day' && p.sky === '구름 조금' && p.precip === 0.2, 'picks current-hour entry, interpolates temperature');
ok(p.source === 'forecast' && p.precipFrom === +hour && p.precipHours === 1, 'forecast labels + precip hour window');

const events = []; win.addEventListener('officeweatherchange', (e) => events.push(e.detail));
fetchImpl = async () => ({ ok: true, status: 200, headers: hdr({ expires: new Date(Date.now() + 1800000).toUTCString(), 'last-modified': 'Mon, 30 Nov 2026 03:48:32 GMT' }), json: async () => payload });
W.start();
await new Promise((r) => setTimeout(r, 20));
let st = W.getState();
const T0 = st.temp; ok(st.status === 'ok' && T0 >= 12.6 && T0 <= 20, 'fetch ok -> status ok');
ok(calls[0].u === 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=37.282&lon=127.065', 'MET endpoint, Gwanggyo point');
ok(!!store['pochua.weather.v1'], 'cached in localStorage');

// within Expires: no new network call
const n0 = calls.length; await W.refresh(false); ok(calls.length === n0, 'honours Expires (no refetch)');
// forced refresh sends If-Modified-Since; 304 keeps data
fetchImpl = async () => ({ ok: false, status: 304, headers: hdr({ expires: new Date(Date.now() + 1800000).toUTCString() }), json: async () => ({}) });
await W.refresh(true);
ok(calls.at(-1).o.headers['If-Modified-Since'] === 'Mon, 30 Nov 2026 03:48:32 GMT', 'If-Modified-Since sent');
ok(W.getState().status === 'ok' && W.getState().temp >= 12.6, '304 keeps cached data');
// network error with cache -> stale data kept, error recorded
fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
await W.refresh(true);
st = W.getState();
ok(st.status === 'stale' && st.temp >= 12.6 && /Failed/.test(st.error), 'offline -> stale with last good data');
// HTTP 500 with cache -> stale
fetchImpl = async () => ({ ok: false, status: 500, headers: hdr({}), json: async () => ({}) });
await W.refresh(true);
ok(W.getState().status === 'stale' && W.getState().error === 'HTTP 500', 'HTTP 500 -> stale');
ok(events.length >= 4, 'events emitted');

console.log(`  ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
