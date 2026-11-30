/* Pochua office frame: weather for where the pad is (v11).

   Place
   - On start the browser is asked once for the device position
     (navigator.geolocation.getCurrentPosition, low accuracy, 10 s timeout,
     plus a 13 s watchdog because some browsers never call back while the
     permission prompt is ignored).
   - Allowed: weather for the device position, labelled "현재 위치", with a
     region name from BigDataCloud's free client-side reverse geocoder.
     If only the region-name lookup fails, the weather still follows the
     device position (label "현재 위치"); it never falls back to the default.
   - Denied / unsupported / insecure page / error / timeout / no answer:
     the DEFAULT place, 송파 (37.5145, 127.1059), labelled "기본 위치".
   - The position is re-checked every 15 minutes, on becoming visible, on
     'online' and when the permission changes, so a pad that is carried
     somewhere else (and back) follows it. A move of less than ~1 km keeps
     the current place. ANY failed re-check (denied, unavailable, error,
     timeout, no answer) switches to the default 송파 at once, with no grace
     period for an earlier fix; a later successful fix switches back.

   Privacy (see README / info panel)
   - Exact coordinates stay in memory only. MET Norway gets them rounded to
     2 decimals (~1 km), BigDataCloud rounded to 3 decimals (~100 m) and only
     for a fresh fix (their fair-use rule), never without coordinates (that
     would make them use IP location), and only once per ~1 km cell (the
     answer is cached on the device).
   - localStorage keeps only 2-decimal cell ids, forecasts and region names.

   Weather
   - MET Norway Locationforecast 2.0 "compact" (no key, CC BY 4.0, commercial
     use allowed with attribution). FORECAST values, not observations:
     temperature interpolated between the hourly steps around 'now',
     precipitation = forecast for the current clock hour.
   - Per-place cache; honour Expires, send If-Modified-Since, never poll one
     place faster than every 10 minutes.
   - Async safety: every response is stored under the place it was asked for
     and only shown if that place is still the current one, so a slow answer
     for an old place can never overwrite the new place.
   - The old v10 single-place cache (pochua.weather.v1, Gwanggyo) is deleted.

   window.OfficeWeather
     .start()           begin (idempotent)
     .refresh(force)    fetch weather for the current place now
     .relocate()        ask for the device position again
     .getState()        last state object
     .getPlace()        public place object
   event 'officeweatherchange' on window, detail = state
   state = { status:'loading'|'ok'|'stale'|'error', temp, symbol, mode, sky,
             precip, wind, isDay, validTime, fetchedAt, error,
             place: { kind:'locating'|'current'|'default', id, label, name,
                      nameStatus, reason, lat, lon } }
*/
(function () {
  'use strict';

  const DEFAULT = Object.freeze({ lat: 37.5145, lon: 127.1059, name: '송파' });   // <= 4 decimals per MET terms
  const MET = 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
  const GEOCODE = 'https://api.bigdatacloud.net/data/reverse-geocode-client';
  const KEY = 'pochua.weather.v2';          // { [placeId]: { json, lastModified, expires, fetchedAt, used } }
  const NAME_KEY = 'pochua.place.v1';       // { [placeId]: { name, at } }
  const OLD_KEYS = ['pochua.weather.v1'];   // v10 Gwanggyo cache: removed on start
  const MAX_PLACES = 6, MAX_NAMES = 12, NAME_TTL = 30 * 86400000;
  const MIN_GAP = 10 * 60 * 1000;           // never faster than this (per place)
  const DEFAULT_GAP = 30 * 60 * 1000;
  const RETRY_GAP = 5 * 60 * 1000;          // after an error (still >= MET-friendly)
  const STALE_AFTER = 3 * 60 * 60 * 1000;   // data older than 3h is flagged
  const GEO_TIMEOUT = 10000, GEO_WATCHDOG = 13000, GEO_MAX_AGE = 5 * 60 * 1000;
  const RELOCATE_GAP = 15 * 60 * 1000, VISIBLE_RELOCATE_GAP = 2 * 60 * 1000;
  const SAME_PLACE_M = 1000;                // moves shorter than this keep the place
  const NAME_RETRY = 10 * 60 * 1000;
  const REASON_TEXT = {
    denied: '위치 권한 거부', unsupported: '위치 기능 없음', insecure: '보안 연결 아님',
    timeout: '위치 응답 없음', unavailable: '위치 확인 불가', error: '위치 오류'
  };

  const r2 = (v) => Math.round(v * 100) / 100;
  const r3 = (v) => Math.round(v * 1000) / 1000;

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
  function parse(json, now, lat, lon) {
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
    const isDay = sunElevation(now, typeof lat === 'number' ? lat : DEFAULT.lat, typeof lon === 'number' ? lon : DEFAULT.lon) > -0.833;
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


  // ---------- region name (BigDataCloud reverse-geocode-client) ----------
  function cleanName(s) {
    if (typeof s !== 'string') return '';
    s = s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim();
    return s.length > 20 ? s.slice(0, 20).trim() : s;
  }
  // Korea: deepest admin area at 시·군·구 level (OSM levels 5-7: 송파구, 영통구, 성남시).
  // Elsewhere: city, then locality, then the deepest admin area.
  function placeName(j) {
    if (!j || typeof j !== 'object') return null;
    const adm = j.localityInfo && Array.isArray(j.localityInfo.administrative) ? j.localityInfo.administrative : [];
    let district = null, deepest = null;
    for (const a of adm) {
      if (!a || !cleanName(a.name)) continue;
      const lv = Number(a.adminLevel);
      if (lv >= 5 && lv <= 7 && (!district || lv >= district.lv)) district = { lv: lv, name: cleanName(a.name) };
      if (lv >= 5 && lv <= 8 && (!deepest || lv >= deepest.lv)) deepest = { lv: lv, name: cleanName(a.name) };
    }
    const cc = String(j.countryCode || '').toUpperCase();
    const order = cc === 'KR'
      ? [district && district.name, j.city, j.locality, j.principalSubdivision, j.countryName]
      : [j.city, j.locality, deepest && deepest.name, j.principalSubdivision, j.countryName];
    for (const c of order) { const n = cleanName(c); if (n) return n; }
    return null;
  }

  // ---------- storage ----------
  function readJson(k) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function writeJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full / private */ } }
  function prune(map, max, field) {
    const ids = Object.keys(map);
    if (ids.length <= max) return map;
    ids.sort((a, b) => (map[b][field] || 0) - (map[a][field] || 0));
    for (const id of ids.slice(max)) delete map[id];
    return map;
  }

  // ---------- places ----------
  function defaultPlace(reason) {
    return { kind: 'default', id: 'default', lat: DEFAULT.lat, lon: DEFAULT.lon, name: DEFAULT.name, nameStatus: 'fixed', reason: reason || null };
  }
  function currentPlace(lat, lon) {
    const la = r2(lat), lo = r2(lon);
    return { kind: 'current', id: 'cur:' + la.toFixed(2) + ',' + lo.toFixed(2), lat: la, lon: lo, name: null, nameStatus: 'pending', reason: null,
             fix: { lat: lat, lon: lon } };   // exact fix: memory only, never stored
  }
  function distM(a, b) {
    const rad = Math.PI / 180, dLa = (b.lat - a.lat) * rad, dLo = (b.lon - a.lon) * rad;
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLo / 2) ** 2;
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function label(p) {
    if (!p || p.kind === 'locating') return '위치 확인 중';
    if (p.kind === 'default') return DEFAULT.name;
    return p.name || '현재 위치';
  }
  function publicPlace(p) {
    p = p || place;
    return {
      kind: p.kind, id: p.id, label: label(p), name: p.name || null, nameStatus: p.nameStatus || null,
      reason: p.reason || null, reasonText: p.reason ? (REASON_TEXT[p.reason] || p.reason) : null,
      lat: typeof p.lat === 'number' ? p.lat : null, lon: typeof p.lon === 'number' ? p.lon : null
    };
  }

  // ---------- state ----------
  let place = { kind: 'locating', id: null, lat: DEFAULT.lat, lon: DEFAULT.lon };
  let state = { status: 'loading', error: null, place: publicPlace(place) };
  let caches = {};        // placeId -> cache entry
  let names = {};         // placeId -> { name, at }
  const inflight = {};    // placeId -> promise
  let timer = 0, started = false;
  let locSeq = 0, locPending = false, lastLocAt = 0, nameTryAt = 0, nameInflight = null;

  function emit(next) {
    state = next;
    try { window.dispatchEvent(new CustomEvent('officeweatherchange', { detail: state })); } catch (e) { /* old browser */ }
  }

  function show(status, error) {
    const p = place;
    const pub = publicPlace(p);
    const c = p.id ? caches[p.id] : null;
    if (!c || !c.json) { emit({ status: error ? 'error' : 'loading', error: error || null, place: pub }); return; }
    const now = new Date();
    let w;
    try { w = parse(c.json, now, p.lat, p.lon); } catch (e) { emit({ status: 'error', error: String(e.message || e), place: pub }); return; }
    const tooOld = now - c.fetchedAt > STALE_AFTER || Math.abs(now - Date.parse(w.validTime)) > STALE_AFTER;
    emit(Object.assign(w, { status: tooOld ? 'stale' : (status || 'ok'), fetchedAt: c.fetchedAt, error: error || null, place: pub }));
  }

  function schedule(ms) {
    clearTimeout(timer);
    timer = setTimeout(() => refresh(false), Math.max(ms, 15000));
  }
  function nextGap(c) {
    if (!c) return RETRY_GAP;
    const exp = c.expires ? c.expires - Date.now() : DEFAULT_GAP;
    return Math.min(Math.max(exp, MIN_GAP), DEFAULT_GAP * 2);
  }
  function metUrl(p) { return MET + '?lat=' + p.lat + '&lon=' + p.lon; }

  function refresh(force) {
    const p = place;
    if (!p.id) return Promise.resolve(state);             // still locating
    const id = p.id;
    if (inflight[id]) return inflight[id];
    const c = caches[id];
    if (!force && c && c.expires && Date.now() < c.expires && Date.now() - c.fetchedAt < DEFAULT_GAP) {
      show('ok'); schedule(nextGap(c)); return Promise.resolve(state);
    }
    if (!force && c && Date.now() - c.fetchedAt < MIN_GAP) {
      show('ok'); schedule(MIN_GAP - (Date.now() - c.fetchedAt)); return Promise.resolve(state);
    }
    const headers = {};
    if (c && c.lastModified) headers['If-Modified-Since'] = c.lastModified;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), 15000) : 0;
    let err = null;
    const pr = fetch(metUrl(p), { headers: headers, cache: 'no-store', mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin', signal: ctl ? ctl.signal : undefined })
      .then((res) => {
        const expHdr = Date.parse(res.headers.get('expires') || '');
        const cur = caches[id];
        if (res.status === 304 && cur) {
          cur.fetchedAt = Date.now(); cur.used = Date.now();
          if (!isNaN(expHdr)) cur.expires = expHdr;
          return;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json().then((json) => {
          parse(json, new Date(), p.lat, p.lon);       // validate before caching
          caches[id] = { json: json, lastModified: res.headers.get('last-modified') || null,
                         expires: isNaN(expHdr) ? Date.now() + DEFAULT_GAP : expHdr, fetchedAt: Date.now(), used: Date.now() };
        });
      })
      .catch((e) => { err = e && e.name === 'AbortError' ? 'timeout' : String((e && e.message) || e); })
      .then(() => {
        clearTimeout(to);
        delete inflight[id];
        writeJson(KEY, prune(caches, MAX_PLACES, 'used'));
        if (place.id !== id) return state;               // place changed meanwhile: keep the data, do not show it
        show(err ? 'stale' : 'ok', err);
        if (state.status === 'ok' && err) state.status = 'stale';
        schedule(err ? RETRY_GAP : nextGap(caches[id]));
        return state;
      });
    inflight[id] = pr;
    return pr;
  }

  function setPlace(p) {
    place = p;
    clearTimeout(timer);
    if (p.kind === 'current') {
      const n = names[p.id];
      if (n && n.name && Date.now() - n.at < NAME_TTL) { p.name = n.name; p.nameStatus = 'ok'; }
    }
    if (caches[p.id]) caches[p.id].used = Date.now();
    show('ok');                    // cached forecast for THIS place, or 'loading'
    refresh(false);
    if (p.kind === 'current' && p.nameStatus !== 'ok') lookupName(p);
  }

  function useDefault(reason) {
    if (place.kind === 'default') {
      if (place.reason !== reason) { place.reason = reason; show(state.error ? 'stale' : 'ok', state.error); }
      return;
    }
    setPlace(defaultPlace(reason));
  }

  function lookupName(p) {
    if (nameInflight || p.kind !== 'current' || !p.fix) return;
    nameTryAt = Date.now();
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const to = ctl ? setTimeout(() => ctl.abort(), 10000) : 0;
    const url = GEOCODE + '?latitude=' + r3(p.fix.lat) + '&longitude=' + r3(p.fix.lon) + '&localityLanguage=ko';
    nameInflight = fetch(url, { cache: 'no-store', mode: 'cors', credentials: 'omit', referrerPolicy: 'strict-origin', signal: ctl ? ctl.signal : undefined })
      .then((res) => { if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); })
      .then((j) => { const n = placeName(j); if (!n) throw new Error('no name'); return n; })
      .then((n) => {
        names[p.id] = { name: n, at: Date.now() };
        writeJson(NAME_KEY, prune(names, MAX_NAMES, 'at'));
        p.name = n; p.nameStatus = 'ok';
      }, () => { if (p.nameStatus !== 'ok') p.nameStatus = 'failed'; })
      .then(() => {
        clearTimeout(to);
        nameInflight = null;
        // only touch the screen if that place is still the one shown
        // (same cell id also counts: the pad may have left and come back meanwhile)
        if (place.id !== p.id) return;
        if (place !== p) {
          if (p.nameStatus === 'ok') { place.name = p.name; place.nameStatus = 'ok'; }
          else if (place.nameStatus !== 'ok') place.nameStatus = 'failed';
        }
        show(state.error ? 'stale' : 'ok', state.error);
      });
    return nameInflight;
  }

  // ---------- device position ----------
  function geo() {
    try { return typeof navigator !== 'undefined' && navigator.geolocation && typeof navigator.geolocation.getCurrentPosition === 'function' ? navigator.geolocation : null; } catch (e) { return null; }
  }
  function onFix(pos) {
    const c = pos && pos.coords;
    const lat = c && Number(c.latitude), lon = c && Number(c.longitude);
    if (!c || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { onLocFail('error'); return; }
    if (place.kind === 'current' && place.fix && distM(place.fix, { lat: lat, lon: lon }) < SAME_PLACE_M) {
      // same spot: no new place; retry the name with this fresh fix if it failed earlier
      if (place.nameStatus !== 'ok' && Date.now() - nameTryAt > NAME_RETRY) { place.fix = { lat: lat, lon: lon }; lookupName(place); }
      return;
    }
    setPlace(currentPlace(lat, lon));
  }
  function onLocFail(reason) {
    // no exception: every failure, first or re-check, falls back to 송파 immediately
    useDefault(reason);
  }
  function locate() {
    const g = geo();
    lastLocAt = Date.now();
    if (typeof isSecureContext !== 'undefined' && isSecureContext === false) { useDefault('insecure'); return; }
    if (!g) { useDefault('unsupported'); return; }
    if (locPending) return;
    const id = ++locSeq;
    let settled = false;
    locPending = true;
    const settle = () => { settled = true; locPending = false; clearTimeout(wd); };
    const wd = setTimeout(() => { if (settled || id !== locSeq) return; settle(); onLocFail('timeout'); }, GEO_WATCHDOG);
    try {
      g.getCurrentPosition(
        (pos) => { if (id !== locSeq) return; if (!settled) settle(); onFix(pos); },   // a late answer after the watchdog still counts
        (err) => {
          if (settled || id !== locSeq) return; settle();
          const code = err && err.code;
          onLocFail(code === 1 ? 'denied' : code === 3 ? 'timeout' : code === 2 ? 'unavailable' : 'error');
        },
        { enableHighAccuracy: false, timeout: GEO_TIMEOUT, maximumAge: GEO_MAX_AGE });
    } catch (e) { settle(); onLocFail('error'); }
  }

  // re-evaluate "current hour" + day/night from cached data without a network hit
  function tick() {
    if (place.id && !inflight[place.id]) show(state.error ? 'stale' : 'ok', state.error);
    if (Date.now() - lastLocAt >= RELOCATE_GAP) locate();
  }

  function start() {
    if (started) return; started = true;
    for (const k of OLD_KEYS) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
    caches = readJson(KEY); names = readJson(NAME_KEY);
    for (const id of Object.keys(caches)) if (!caches[id] || !caches[id].json) delete caches[id];
    emit({ status: 'loading', error: null, place: publicPlace(place) });
    locate();
    setInterval(tick, 5 * 60 * 1000);
    window.addEventListener('online', () => { refresh(true); locate(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      refresh(false);
      if (Date.now() - lastLocAt >= VISIBLE_RELOCATE_GAP) locate();
    });
    try {
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: 'geolocation' }).then((ps) => {
          ps.onchange = () => { locate(); };
        }).catch(() => {});
      }
    } catch (e) { /* ignore */ }
  }

  function isDayHere(date, lat, lon) {
    return sunElevation(date, typeof lat === 'number' ? lat : place.lat, typeof lon === 'number' ? lon : place.lon) > -0.833;
  }

  window.OfficeWeather = {
    start: start,
    refresh: refresh,
    relocate: locate,
    getState: () => state,
    getPlace: () => publicPlace(place),
    SOURCE: 'MET Norway Locationforecast 2.0 (forecast)', GEOCODER: 'BigDataCloud reverse-geocode-client',
    DEFAULT: DEFAULT, LAT: DEFAULT.lat, LON: DEFAULT.lon,
    // exposed for QA
    _modeFor: modeFor, _isDayAt: isDayHere, _sunElevation: sunElevation, _parse: parse, _placeName: placeName,
    _const: { GEO_TIMEOUT, GEO_WATCHDOG, RELOCATE_GAP, SAME_PLACE_M, MIN_GAP }
  };
})();
