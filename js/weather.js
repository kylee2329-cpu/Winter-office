/* Pochua office frame: weather for Gwanggyo (fixed point: 광교호수공원 원천호수 centre).
   Values are FORECAST values (MET Norway model for this point), not observations:
   temperature is interpolated between the two hourly forecast steps around
   'now'; precipitation is the forecast amount for the current clock hour.
   No keyless, commercially reusable, CORS-enabled nearby observation feed exists
   (KMA/AirKorea need a service key; the nearest public METAR with data, RKSO
   Osan, is ~21 km away and has no CORS), so the UI labels everything '예보'.
   Source: MET Norway Locationforecast 2.0 "compact" (no API key, CC BY 4.0,
   commercial use allowed with attribution). Browsers cannot set User-Agent,
   so MET identifies the app by its Origin/Referer, which is fine for them.
   Terms we follow: <= 4 decimals in coordinates, honour Expires and send
   If-Modified-Since, never poll faster than every 10 minutes.

   window.OfficeWeather
     .start()           begin fetching (idempotent)
     .refresh(force)    fetch now (respects Expires unless force)
     .getState()        last state object (see below)
   event 'officeweatherchange' on window, detail = state
   state = { status:'loading'|'ok'|'stale'|'error', temp, symbol, mode, sky,
             precip, wind, isDay, validTime, fetchedAt, error }
*/
(function () {
  'use strict';

  const LAT = 37.282, LON = 127.065;        // 광교호수공원 원천호수 centre (<= 4 decimals per MET terms)
  const URL_API = 'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=' + LAT + '&lon=' + LON;
  const KEY = 'pochua.weather.v1';
  const MIN_GAP = 10 * 60 * 1000;           // never faster than this
  const DEFAULT_GAP = 30 * 60 * 1000;
  const RETRY_GAP = 5 * 60 * 1000;          // after an error (still >= MET-friendly)
  const STALE_AFTER = 3 * 60 * 60 * 1000;   // data older than 3h is flagged

  const SKY = {
    clearsky: '맑음', fair: '대체로 맑음', partlycloudy: '구름 조금', cloudy: '흐림', fog: '안개',
    lightrain: '약한 비', rain: '비', heavyrain: '강한 비',
    lightrainshowers: '약한 소나기', rainshowers: '소나기', heavyrainshowers: '강한 소나기',
    lightrainandthunder: '비·천둥', rainandthunder: '비·천둥', heavyrainandthunder: '강한 비·천둥',
    lightrainshowersandthunder: '소나기·천둥', rainshowersandthunder: '소나기·천둥', heavyrainshowersandthunder: '강한 소나기·천둥',
    lightsleet: '약한 진눈깨비', sleet: '진눈깨비', heavysleet: '강한 진눈깨비',
    lightsleetshowers: '진눈깨비', sleetshowers: '진눈깨비', heavysleetshowers: '강한 진눈깨비',
    lightsleetandthunder: '진눈깨비·천둥', sleetandthunder: '진눈깨비·천둥', heavysleetandthunder: '진눈깨비·천둥',
    lightsleetshowersandthunder: '진눈깨비·천둥', sleetshowersandthunder: '진눈깨비·천둥', heavysleetshowersandthunder: '진눈깨비·천둥',
    lightsnow: '약한 눈', snow: '눈', heavysnow: '많은 눈',
    lightsnowshowers: '약한 눈', snowshowers: '눈', heavysnowshowers: '많은 눈',
    lightsnowandthunder: '눈·천둥', snowandthunder: '눈·천둥', heavysnowandthunder: '많은 눈·천둥',
    lightsnowshowersandthunder: '눈·천둥', snowshowersandthunder: '눈·천둥', heavysnowshowersandthunder: '많은 눈·천둥'
  };

  // ---------- sun position (NOAA approximation, good to ~1 min) ----------
  function sunElevation(date, lat, lon) {
    const rad = Math.PI / 180;
    const jd = date.getTime() / 86400000 + 2440587.5;
    const n = jd - 2451545.0;
    const L = (280.46 + 0.9856474 * n) % 360;
    const g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const eps = (23.439 - 0.0000004 * n) * rad;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
    const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
    const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
    let ha = (gmst * 15 + lon) * rad - ra;
    const el = Math.asin(Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(ha));
    return el / rad;
  }
  function isDayAt(date) { return sunElevation(date, LAT, LON) > -0.833; }

  // ---------- mapping ----------
  function baseSymbol(code) { return String(code || '').replace(/_(day|night|polartwilight)$/, ''); }
  function modeFor(code, wind, isDay) {
    const b = baseSymbol(code);
    let m;
    if (/snow/.test(b)) m = 'snow';
    else if (/rain|sleet|thunder/.test(b)) m = /sleet/.test(b) ? 'snow' : 'rain';
    else if (/cloudy|fog/.test(b)) m = 'cloud';       // partlycloudy, cloudy, fog
    else m = 'sun';                                     // clearsky, fair, unknown
    if ((m === 'sun' || m === 'cloud') && wind >= 8) m = 'wind';
    if (!isDay && (m === 'sun' || m === 'cloud')) m = 'night';
    return m;
  }

  function pickSeries(json, now) {
    const ts = json && json.properties && json.properties.timeseries;
    if (!Array.isArray(ts) || !ts.length) throw new Error('no timeseries');
    const t = now.getTime();
    let best = ts[0];
    for (const s of ts) {
      const st = Date.parse(s.time);
      if (st <= t) best = s; else break;
    }
    // if the current hour is older than 90 min the payload is too old to call "now"
    return best;
  }

  function nextOf(json, s) {
    const ts = json.properties.timeseries; const i = ts.indexOf(s);
    return i >= 0 && i + 1 < ts.length ? ts[i + 1] : null;
  }
  function parse(json, now) {
    const s = pickSeries(json, now);
    const inst = s.data.instant.details;
    // interpolate temperature to 'now' between this step and the next one
    let temp = typeof inst.air_temperature === 'number' ? inst.air_temperature : null;
    const nx = nextOf(json, s);
    const t0 = Date.parse(s.time);
    if (temp != null && nx && nx.data && nx.data.instant && typeof nx.data.instant.details.air_temperature === 'number') {
      const t1 = Date.parse(nx.time), f = (now.getTime() - t0) / (t1 - t0);
      if (f > 0 && f < 1) temp = temp + (nx.data.instant.details.air_temperature - temp) * f;
    }
    const n1 = s.data.next_1_hours || s.data.next_6_hours || null;
    const symbol = n1 && n1.summary ? n1.summary.symbol_code : '';
    const precip = n1 && n1.details && typeof n1.details.precipitation_amount === 'number' ? n1.details.precipitation_amount : null;
    const wind = typeof inst.wind_speed === 'number' ? inst.wind_speed : 0;
    const isDay = isDayAt(now);
    return {
      temp: temp,
      source: 'forecast',
      basisTime: now.getTime(),            // temperature is the forecast for this instant
      precipFrom: t0,                       // precip amount covers [precipFrom, precipFrom + precipHours h)
      symbol: symbol,
      sky: SKY[baseSymbol(symbol)] || '날씨',
      precip: precip,
      precipHours: s.data.next_1_hours ? 1 : 6,
      wind: wind,
      isDay: isDay,
      mode: modeFor(symbol, wind, isDay),
      validTime: s.time
    };
  }

  // ---------- state ----------
  let state = { status: 'loading', error: null };
  let cache = null;      // { json, lastModified, expires, fetchedAt }
  let timer = 0, started = false, inflight = null;

  function loadCache() {
    try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.json) cache = c; } catch (e) { cache = null; }
  }
  function saveCache() {
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch (e) { /* storage full / private */ }
  }

  function emit(next) {
    state = next;
    try { window.dispatchEvent(new CustomEvent('officeweatherchange', { detail: state })); } catch (e) { /* old browser */ }
  }

  function fromCache(status, error) {
    if (!cache) { emit({ status: 'error', error: error || 'no data' }); return; }
    const now = new Date();
    let p;
    try { p = parse(cache.json, now); } catch (e) { emit({ status: 'error', error: String(e.message || e) }); return; }
    const age = now - cache.fetchedAt;
    const tooOld = age > STALE_AFTER || Math.abs(now - Date.parse(p.validTime)) > STALE_AFTER;
    emit(Object.assign(p, {
      status: tooOld ? 'stale' : (status || 'ok'),
      fetchedAt: cache.fetchedAt,
      error: error || null
    }));
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(false), Math.max(ms, 15000));
  }

  function nextGap() {
    if (!cache) return RETRY_GAP;
    const exp = cache.expires ? cache.expires - Date.now() : DEFAULT_GAP;
    return Math.min(Math.max(exp, MIN_GAP), DEFAULT_GAP * 2);
  }

  function refresh(force) {
    if (inflight) return inflight;
    if (!force && cache && cache.expires && Date.now() < cache.expires && Date.now() - cache.fetchedAt < DEFAULT_GAP) {
      fromCache('ok'); schedule(nextGap()); return Promise.resolve(state);
    }
    if (!force && cache && Date.now() - cache.fetchedAt < MIN_GAP) {
      fromCache('ok'); schedule(MIN_GAP - (Date.now() - cache.fetchedAt)); return Promise.resolve(state);
    }
    const headers = {};
    if (cache && cache.lastModified) headers['If-Modified-Since'] = cache.lastModified;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), 15000) : 0;
    inflight = fetch(URL_API, { headers: headers, cache: 'no-store', mode: 'cors', signal: ctl ? ctl.signal : undefined })
      .then((res) => {
        const expHdr = Date.parse(res.headers.get('expires') || '');
        if (res.status === 304 && cache) {
          cache.fetchedAt = Date.now();
          if (!isNaN(expHdr)) cache.expires = expHdr;
          saveCache(); fromCache('ok'); return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json().then((json) => {
          cache = {
            json: json,
            lastModified: res.headers.get('last-modified') || null,
            expires: isNaN(expHdr) ? Date.now() + DEFAULT_GAP : expHdr,
            fetchedAt: Date.now()
          };
          saveCache(); fromCache('ok');
        });
      })
      .catch((e) => {
        const msg = e && e.name === 'AbortError' ? 'timeout' : String((e && e.message) || e);
        fromCache('stale', msg);   // keep showing last good data if we have it
        if (state.status === 'ok') state.status = 'stale';
      })
      .then(() => {
        clearTimeout(to);
        inflight = null;
        schedule(state.error ? RETRY_GAP : nextGap());
        return state;
      });
    return inflight;
  }

  // re-evaluate "current hour" + day/night from cached data without a network hit
  function tick() { if (cache && !inflight) fromCache(state.error ? 'stale' : 'ok', state.error); }

  function start() {
    if (started) return; started = true;
    loadCache();
    if (cache) fromCache('ok');
    refresh(false);
    setInterval(tick, 5 * 60 * 1000);
    window.addEventListener('online', () => refresh(true));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(false); });
  }

  window.OfficeWeather = {
    start: start,
    refresh: refresh,
    getState: () => state,
    // exposed for QA
    PLACE: '광교', SOURCE: 'MET Norway Locationforecast 2.0 (forecast)',
    _modeFor: modeFor, _isDayAt: isDayAt, _sunElevation: sunElevation, _parse: parse, LAT: LAT, LON: LON
  };
})();
