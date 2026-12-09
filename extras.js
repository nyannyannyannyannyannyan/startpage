// Weather, calendar, world clock, timer.
// Uses HAS_EXT, p2, ymd, esc from widgets.js (shared global scope).

// ==================== SHARED: single-field dialog ====================
function ask({ title, hint = '', placeholder = '', value = '', options = [] }) {
  const dlg = document.getElementById('ask-dialog');
  const form = document.getElementById('ask-form');
  const input = form.elements.value;
  document.getElementById('ask-title').textContent = title;
  document.getElementById('ask-hint').textContent = hint;
  document.getElementById('ask-list').innerHTML = options.map(o => `<option value="${esc(o)}">`).join('');
  input.placeholder = placeholder;
  input.value = value;
  dlg.showModal();
  input.select();
  return new Promise(res => dlg.addEventListener('close', () =>
    res(dlg.returnValue === 'ok' ? input.value.trim() : null), { once: true }));
}

// ==================== WEATHER (Open-Meteo, no API key) ====================
const Weather = (() => {
  const el = document.getElementById('wx');
  const placeBtn = document.getElementById('wx-place');
  const LOC_KEY = 'wx-loc', CACHE_KEY = 'wx-cache', MAX_AGE = 30 * 60e3;

  // WMO weather codes → [label, glyph]
  const CODES = {
    0: ['clear', '☀'], 1: ['mostly clear', '🌤'], 2: ['partly cloudy', '⛅'], 3: ['overcast', '☁'],
    45: ['fog', '🌫'], 48: ['rime fog', '🌫'],
    51: ['light drizzle', '🌦'], 53: ['drizzle', '🌦'], 55: ['heavy drizzle', '🌧'], 56: ['freezing drizzle', '🌧'], 57: ['freezing drizzle', '🌧'],
    61: ['light rain', '🌦'], 63: ['rain', '🌧'], 65: ['heavy rain', '🌧'], 66: ['freezing rain', '🌧'], 67: ['freezing rain', '🌧'],
    71: ['light snow', '🌨'], 73: ['snow', '🌨'], 75: ['heavy snow', '❄'], 77: ['snow grains', '🌨'],
    80: ['showers', '🌦'], 81: ['showers', '🌧'], 82: ['violent showers', '🌧'], 85: ['snow showers', '🌨'], 86: ['snow showers', '🌨'],
    95: ['thunderstorm', '⛈'], 96: ['thunderstorm, hail', '⛈'], 99: ['thunderstorm, hail', '⛈'],
  };
  const code = c => CODES[c] || ['—', '·'];

  const getLoc = () => JSON.parse(localStorage.getItem(LOC_KEY) || 'null');

  const geolocate = () => new Promise((res, rej) =>
    navigator.geolocation.getCurrentPosition(
      p => res({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: 'here' }),
      rej, { timeout: 8000, maximumAge: 3 * 3600e3 }));

  // coords → city name via BigDataCloud's free client-side reverse geocoder (no key, CORS *).
  // Cached per rounded location in localStorage.wx-place, so it's one call per place.
  async function cityName(loc) {
    const key = `${loc.lat},${loc.lon}`;
    const cached = JSON.parse(localStorage.getItem('wx-place') || 'null');
    if (cached?.key === key) return cached.name;
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${loc.lat}&longitude=${loc.lon}&localityLanguage=en`,
        { signal: AbortSignal.timeout(8000) });
      const d = await r.json();
      const name = (d.city || d.locality || d.principalSubdivision || '').toLowerCase();
      if (!name) return 'here';
      localStorage.setItem('wx-place', JSON.stringify({ key, name }));
      return name;
    } catch { return 'here'; }
  }

  async function fetchWeather({ lat, lon }) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
      '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
      '&timezone=auto&forecast_days=4';
    const r = await fetch(url);
    if (!r.ok) throw new Error(`weather ${r.status}`);
    return r.json();
  }

  function render(d, loc) {
    placeBtn.textContent = loc.name;
    const c = d.current, [label, glyph] = code(c.weather_code);
    const days = d.daily.time.slice(1, 4).map((t, i) => {
      const k = i + 1;
      const name = new Date(t + 'T12:00').toLocaleDateString('en-GB', { weekday: 'short' }).toLowerCase();
      return `<div class="wx-day"><span>${name}</span><b>${code(d.daily.weather_code[k])[1]}</b>
        <span>${Math.round(d.daily.temperature_2m_max[k])}° <i>${Math.round(d.daily.temperature_2m_min[k])}°</i></span></div>`;
    }).join('');
    el.innerHTML = `
      <div class="wx-now">
        <span class="wx-glyph">${glyph}</span>
        <span class="wx-temp">${Math.round(c.temperature_2m)}°</span>
        <div class="wx-desc">
          <b>${label}</b>
          <span>feels ${Math.round(c.apparent_temperature)}° · ${Math.round(d.daily.temperature_2m_max[0])}°/${Math.round(d.daily.temperature_2m_min[0])}°</span>
          <span>${c.relative_humidity_2m}% hum · ${Math.round(c.wind_speed_10m)} km/h · ${d.daily.precipitation_probability_max[0] ?? 0}% rain</span>
        </div>
      </div>
      <div class="wx-days">${days}</div>`;
  }

  const message = t => { el.innerHTML = `<p class="wx-msg">${t}</p>`; };

  async function load(force = false) {
    let loc = getLoc();
    if (!loc) {
      try { loc = await geolocate(); }
      catch { placeBtn.textContent = 'set city'; return message('location unavailable. Click "set city".'); }
      loc.name = await cityName(loc);
    }
    const key = `${loc.lat},${loc.lon}`;
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (!force && cache?.key === key && Date.now() - cache.at < MAX_AGE) return render(cache.data, loc);
    if (cache?.key === key) render(cache.data, loc); // show stale instantly, then refresh
    try {
      const data = await fetchWeather(loc);
      localStorage.setItem(CACHE_KEY, JSON.stringify({ key, at: Date.now(), data }));
      render(data, loc);
    } catch {
      if (cache?.key !== key) message('couldn\'t load weather (offline?)');
    }
  }

  placeBtn.addEventListener('click', async () => {
    const q = await ask({ title: 'weather location', placeholder: 'city, e.g. Paris', hint: 'type "auto" to use your current location' });
    if (q === null) return;
    if (!q || q.toLowerCase() === 'auto') { localStorage.removeItem(LOC_KEY); return load(true); }
    try {
      const r = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(q)}`)).json();
      const g = r.results?.[0];
      if (!g) return message(`no place called "${esc(q)}"`);
      localStorage.setItem(LOC_KEY, JSON.stringify({ lat: +g.latitude.toFixed(2), lon: +g.longitude.toFixed(2), name: g.name.toLowerCase() }));
      load(true);
    } catch { message('couldn\'t look up that city'); }
  });

  return { load };
})();

// ==================== GOOGLE CALENDAR (secret iCal feed, read-only) ====================
// The feed URL lives only in localStorage (never in the repo). Parsed events are
// cached for 30 min. Recurrence support: DAILY / WEEKLY (+BYDAY) / MONTHLY (same
// date) / YEARLY with INTERVAL, COUNT, UNTIL, EXDATE and moved instances.
const GCal = (() => {
  const URL_KEY = 'gcal-url', CACHE_KEY = 'gcal-cache', MAX_AGE = 30 * 60e3, DAY = 864e5;
  const WD = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  let events = [];   // [{s, e, allDay, title, rr, ex: [ymd], uid}]
  let error = '';

  const unesc = s => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  // TZID wall times are read as local time (fine while the calendar's zone = system zone)
  function parseDate(v) {
    const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/);
    if (!m) return null;
    const [, y, mo, d, h, mi, s, z] = m;
    if (h === undefined) return { t: new Date(+y, mo - 1, +d).getTime(), allDay: true };
    return { t: z ? Date.UTC(+y, mo - 1, +d, +h, +mi, +s) : new Date(+y, mo - 1, +d, +h, +mi, +s).getTime(), allDay: false };
  }

  function parse(text) {
    const out = [], moved = [];
    let ev = null;
    for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
      if (line === 'BEGIN:VEVENT') { ev = { ex: [] }; continue; }
      if (line === 'END:VEVENT') {
        if (ev && ev.s != null && ev.status !== 'CANCELLED') out.push(ev);
        if (ev?.rid) moved.push(ev);
        ev = null; continue;
      }
      if (!ev) continue;
      const i = line.indexOf(':'); if (i < 0) continue;
      const name = line.slice(0, i).split(';')[0], val = line.slice(i + 1);
      if (name === 'SUMMARY') ev.title = unesc(val);
      else if (name === 'UID') ev.uid = val;
      else if (name === 'STATUS') ev.status = val;
      else if (name === 'RRULE') ev.rr = val;
      else if (name === 'DTSTART') { const d = parseDate(val); if (d) { ev.s = d.t; ev.allDay = d.allDay; } }
      else if (name === 'DTEND') { const d = parseDate(val); if (d) ev.e = d.t; }
      else if (name === 'EXDATE') val.split(',').forEach(v => { const d = parseDate(v); if (d) ev.ex.push(ymd(new Date(d.t))); });
      else if (name === 'RECURRENCE-ID') { const d = parseDate(val); if (d) ev.rid = ymd(new Date(d.t)); }
    }
    // a moved/cancelled single instance replaces that date of its series
    for (const m of moved) out.find(e => e.rr && e.uid === m.uid)?.ex.push(m.rid);
    // drop one-off events that ended over 60 days ago (keeps the cache small)
    const cutoff = Date.now() - 60 * DAY;
    return out.filter(e => e.rr || (e.e ?? e.s) > cutoff)
      .map(({ s, e, allDay, title, rr, ex }) => ({ s, e, allDay, title, rr, ex }));
  }

  // start times of ev that fall in [from, to)
  function occurrences(ev, from, to) {
    if (!ev.rr) return ev.s >= from && ev.s < to ? [ev.s] : [];
    const r = Object.fromEntries(ev.rr.split(';').map(p => p.split('=')));
    const step = +(r.INTERVAL || 1), count = r.COUNT ? +r.COUNT : Infinity;
    const until = r.UNTIL ? parseDate(r.UNTIL).t : Infinity;
    const byDay = r.BYDAY && r.FREQ === 'WEEKLY' ? r.BYDAY.split(',').map(d => WD[d.slice(-2)]) : null;
    const start = new Date(ev.s), out = [];
    let n = 0;
    for (let k = 0; k < 5000; k++) {
      const base = new Date(start);
      let cands;
      if (r.FREQ === 'DAILY') { base.setDate(start.getDate() + k * step); cands = [base]; }
      else if (r.FREQ === 'WEEKLY') {
        base.setDate(start.getDate() + k * step * 7);
        if (byDay) {
          const mon = new Date(base); mon.setDate(base.getDate() - (base.getDay() + 6) % 7);
          cands = byDay.map(d => { const c = new Date(mon); c.setDate(mon.getDate() + (d + 6) % 7); return c; }).sort((a, b) => a - b);
        } else cands = [base];
      }
      else if (r.FREQ === 'MONTHLY') { base.setMonth(start.getMonth() + k * step); if (base.getDate() !== start.getDate()) continue; cands = [base]; }
      else if (r.FREQ === 'YEARLY') { base.setFullYear(start.getFullYear() + k * step); cands = [base]; }
      else return ev.s >= from && ev.s < to ? [ev.s] : [];
      for (const c of cands) {
        const t = c.getTime();
        if (t < ev.s) continue;
        if (t > until || n >= count || t >= to) return out;
        n++;
        if (t >= from && !ev.ex.includes(ymd(c))) out.push(t);
      }
    }
    return out;
  }

  // Map ymd → [{t, allDay, title}] for [from, to); all-day events cover every day they span
  function byDay(from, to) {
    const map = new Map();
    const add = (key, item) => (map.get(key) || map.set(key, []).get(key)).push(item);
    for (const ev of events) {
      const dur = ev.e != null ? ev.e - ev.s : (ev.allDay ? DAY : 0);
      for (const t of occurrences(ev, from - Math.max(dur, 0), to)) {
        const item = { t, allDay: ev.allDay, title: ev.title || '(no title)' };
        if (!ev.allDay) { add(ymd(new Date(t)), item); continue; }
        const days = Math.max(1, Math.round(dur / DAY));
        for (let i = 0; i < days; i++) { const d = new Date(t); d.setDate(d.getDate() + i); add(ymd(d), item); }
      }
    }
    for (const list of map.values()) list.sort((a, b) => (b.allDay - a.allDay) || a.t - b.t);
    return map;
  }

  // next few events from now
  function upcoming(n = 2) {
    const now = Date.now(), today = ymd();
    const seen = new Set(), out = [];
    for (const [key, list] of [...byDay(now - DAY, now + 30 * DAY)].sort(([a], [b]) => a.localeCompare(b))) {
      for (const it of list) {
        if (key < today || (!it.allDay && it.t < now)) continue;
        const id = it.title + it.t;
        if (seen.has(id)) continue;   // multi-day event: list once
        seen.add(id); out.push({ ...it, key });
      }
    }
    return out.slice(0, n);
  }

  async function load(force = false) {
    const url = localStorage.getItem(URL_KEY);
    if (!url) { events = []; error = ''; return window.dispatchEvent(new Event('gcal')); }
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cache?.url === url) { events = cache.events; window.dispatchEvent(new Event('gcal')); }
    if (!force && cache?.url === url && Date.now() - cache.at < MAX_AGE) return;
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      events = parse(await r.text());
      error = '';
      localStorage.setItem(CACHE_KEY, JSON.stringify({ url, at: Date.now(), events }));
    } catch {
      error = HAS_EXT ? 'couldn\'t load google calendar' : 'google calendar needs the extension';
    }
    window.dispatchEvent(new Event('gcal'));
  }

  async function connect() {
    const v = await ask({
      title: 'google calendar',
      placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
      value: localStorage.getItem(URL_KEY) || '',
      hint: 'Google Calendar → Settings → your calendar → "Secret address in iCal format". Type "off" to disconnect.',
    });
    if (v === null) return;
    if (v.toLowerCase() === 'off') { localStorage.removeItem(URL_KEY); localStorage.removeItem(CACHE_KEY); return load(); }
    if (!/^https:\/\/calendar\.google\.com\/calendar\/ical\//.test(v)) { error = 'that isn\'t a google calendar iCal link'; return window.dispatchEvent(new Event('gcal')); }
    localStorage.setItem(URL_KEY, v);
    load(true);
  }

  // Google's own pre-filled "new event" page (all-day on `key`; set the time there)
  function addUrl(title, key) {
    const d = new Date(+key.slice(0, 4), key.slice(4, 6) - 1, +key.slice(6));
    d.setDate(d.getDate() + 1);
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      `&text=${encodeURIComponent(title)}&dates=${key}/${ymd(d)}`;
  }

  return { load, connect, byDay, upcoming, addUrl,
           connected: () => !!localStorage.getItem(URL_KEY), error: () => error };
})();

// ==================== CALENDAR ====================
const Calendar = (() => {
  const el = document.getElementById('cal');
  const titleEl = document.getElementById('cal-title');
  const nextEl = document.getElementById('cal-upnext');
  const wdEl = document.getElementById('cal-wd');
  const numEl = document.getElementById('cal-num');
  let view = new Date(); view.setDate(1);
  let selected = ymd();   // day the "+" button adds to
  const hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const label = it => `${it.allDay ? 'all day' : hm(it.t)}  ${it.title}`;

  // dir: 0 = no animation (refresh), -1/1 = month change, 2 = jump to today
  function render(dir = 0) {
    draw();
    const days = el.querySelectorAll('.cal-day');
    if (dir === -1 || dir === 1) {
      animate(days, {
        x: [`${dir * 12}px`, '0px'], opacity: [0, 1],
        delay: stagger(12, { grid: [7, 6], from: dir > 0 ? 'first' : 'last' }),
        duration: 450, ease: 'outExpo',
      });
    } else if (dir === 2) {
      const t = [...days].findIndex(d => d.classList.contains('today'));
      animate(days, { scale: [0.6, 1], opacity: [0, 1], delay: stagger(15, { grid: [7, 6], from: Math.max(t, 0) }), duration: 500, ease: 'outBack(1.6)' });
    }
  }

  function draw() {
    const today = ymd();
    const notes = window.noteDays || new Set();
    const y = view.getFullYear(), m = view.getMonth();
    // month name only, year only when not the current year
    const now = new Date();
    titleEl.textContent = view.toLocaleDateString('en-GB', y === now.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' }).toLowerCase();
    wdEl.textContent = now.toLocaleDateString('en-GB', { weekday: 'long' }).toLowerCase();
    numEl.textContent = now.getDate();

    const first = (new Date(y, m, 1).getDay() + 6) % 7;      // Monday-first offset
    const start = new Date(y, m, 1 - first);
    const end = new Date(y, m, 42 - first);
    const evs = GCal.byDay(start.getTime(), end.getTime());
    let html = ['m', 't', 'w', 't', 'f', 's', 's'].map(d => `<span class="cal-dow">${d}</span>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = ymd(d);
      const list = evs.get(key);
      const cls = ['cal-day',
        d.getMonth() !== m && 'out',
        key === today && 'today',
        key === selected && key !== today && 'sel',
        notes.has(key) && 'has-note',
        list && 'has-event',
        (d.getDay() === 0 || d.getDay() === 6) && 'weekend'].filter(Boolean).join(' ');
      // hover tooltip: events, then the note hint
      const tip = esc([...(list || []).map(label), notes.has(key) && `open ${key}.md`].filter(Boolean).join('\n'));
      html += notes.has(key)
        ? `<a class="${cls}" data-day="${key}" href="${Daily.obsidianUrl(key)}" title="${tip}">${d.getDate()}</a>`
        : `<span class="${cls}" data-day="${key}" title="${tip}">${d.getDate()}</span>`;
    }
    el.innerHTML = html;
    drawNext();
  }

  // line under the grid: next events, or a connect / error hint
  function drawNext() {
    const err = GCal.error();
    if (err) { nextEl.innerHTML = `<button class="cal-link" data-act="connect">${esc(err)}</button>`; return; }
    if (!GCal.connected()) { nextEl.innerHTML = '<button class="cal-link" data-act="connect">connect google calendar</button>'; return; }
    const up = GCal.upcoming(2);
    const today = ymd(), tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
    const day = k => k === today ? 'today' : k === ymd(tmr) ? 'tmrw'
      : new Date(+k.slice(0, 4), k.slice(4, 6) - 1, +k.slice(6)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric' }).toLowerCase();
    // coloured bar, title, then day/time underneath
    nextEl.innerHTML = up.length
      ? up.map(it => `<div class="cal-ev"><i></i><div><b>${esc(it.title)}</b><span>${day(it.key)} · ${it.allDay ? 'all day' : hm(it.t)}</span></div></div>`).join('')
      : '<p class="cal-none">no upcoming events</p>';
  }

  // click a plain day to choose where "+" adds; click the hint to connect
  el.addEventListener('click', e => {
    const d = e.target.closest('span.cal-day');
    if (!d) return;
    selected = d.dataset.day;
    draw();
  });
  nextEl.addEventListener('click', e => { if (e.target.closest('[data-act="connect"]')) GCal.connect(); });

  document.getElementById('cal-add').addEventListener('click', async () => {
    const nice = new Date(+selected.slice(0, 4), selected.slice(4, 6) - 1, +selected.slice(6))
      .toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).toLowerCase();
    const title = await ask({ title: 'new event', placeholder: 'what?', hint: `on ${nice}. Pick another day by clicking it. You set the time on Google's page.` });
    if (title) window.open(GCal.addUrl(title, selected), '_blank');
  });
  document.getElementById('cal-gcal').addEventListener('click', () => GCal.connect());
  window.addEventListener('gcal', () => draw());

  const shift = n => { view.setMonth(view.getMonth() + n); render(n); };
  document.getElementById('cal-prev').addEventListener('click', () => shift(-1));
  document.getElementById('cal-next').addEventListener('click', () => shift(1));
  document.getElementById('cal-today').addEventListener('click', () => { view = new Date(); view.setDate(1); render(2); });
  window.addEventListener('note-days', () => render(0));
  // redraw at midnight so "today" moves
  let lastDay = ymd();
  clockHooks.push(() => { if (ymd() !== lastDay) { lastDay = ymd(); render(0); } });

  return { render };
})();

// ==================== WORLD CLOCK ====================
// Each city: a tiny analog face (hands animated by anime.js) + rolling digits.
const WorldClock = (() => {
  const el = document.getElementById('zones');
  const KEY = 'zones';
  const DEFAULT = ['America/New_York', 'Europe/London', 'Asia/Tokyo'];
  let zones = JSON.parse(localStorage.getItem(KEY) || 'null') || DEFAULT;
  let lastMin = -1;
  const ALL = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  const angles = new Map(); // zone → { h, m } last hand angles (unwrapped, so hands never spin backwards)

  const city = z => z.split('/').pop().replace(/_/g, ' ').toLowerCase();

  function zoneDate(z, now) {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: z, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(now).map(x => [x.type, x.value]));
    return new Date(+p.year, p.month - 1, +p.day, +p.hour, +p.minute);
  }

  const FACE = `<svg class="face" viewBox="0 0 40 40">
      <circle cx="20" cy="20" r="18"/>
      ${[0, 90, 180, 270].map(a => `<line class="pip" x1="20" y1="4" x2="20" y2="7" transform="rotate(${a} 20 20)"/>`).join('')}
      <line class="hand-h" x1="20" y1="20" x2="20" y2="11"/>
      <line class="hand-m" x1="20" y1="20" x2="20" y2="7"/>
      <circle class="hub" cx="20" cy="20" r="1.8"/>
    </svg>`;

  // build rows once; update in place afterwards (so animations have something to move)
  function build() {
    el.innerHTML = zones.map((z, i) => `
      <li data-zone="${esc(z)}">
        ${FACE}
        <div><b>${esc(city(z))}</b><small class="zone-rel"></small></div>
        <span class="zone-time roller"></span>
        <button class="zone-del" data-i="${i}" title="remove">×</button>
      </li>`).join('') || '<li class="empty">no cities. Press + to add one.</li>';
    angles.clear();
    update(true);
    animate(el.querySelectorAll('li'), { x: ['-12px', '0px'], opacity: [0, 1], delay: stagger(70), duration: 500, ease: 'outExpo' });
  }

  function update(instant = false) {
    const now = new Date();
    const local = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
    el.querySelectorAll('li[data-zone]').forEach(li => {
      const z = li.dataset.zone;
      const d = zoneDate(z, now);
      const diff = Math.round((d - local) / 18e5) / 2;
      const dayDiff = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(local).setHours(0, 0, 0, 0)) / 864e5);
      li.querySelector('.zone-rel').textContent =
        `${diff === 0 ? 'same time' : (diff > 0 ? '+' : '') + diff + 'h'}${dayDiff ? (dayDiff > 0 ? ' · tomorrow' : ' · yesterday') : ''}`;
      li.classList.toggle('night', d.getHours() < 6 || d.getHours() >= 20);
      setRoller(li.querySelector('.zone-time'), `${pad2(d.getHours())}:${pad2(d.getMinutes())}`, { duration: 450 });

      // hand angles: always move forward by unwrapping past the previous angle
      let m = d.getMinutes() * 6, h = (d.getHours() % 12) * 30 + d.getMinutes() * 0.5;
      const prev = angles.get(z);
      if (prev) { while (m < prev.m) m += 360; while (h < prev.h) h += 360; }
      angles.set(z, { m, h });
      const hm = li.querySelector('.hand-m'), hh = li.querySelector('.hand-h');
      if (instant || !prev) {
        // sweep in from 12 o'clock on first draw
        animate(hm, { rotate: [0, m], duration: 1200, ease: 'outElastic(1, .6)' });
        animate(hh, { rotate: [0, h], duration: 1400, ease: 'outElastic(1, .6)' });
      } else {
        animate(hm, { rotate: m, duration: 800, ease: 'outElastic(1, .5)' });
        animate(hh, { rotate: h, duration: 800, ease: 'outElastic(1, .5)' });
      }
    });
  }

  const save = () => { localStorage.setItem(KEY, JSON.stringify(zones)); build(); };

  el.addEventListener('click', e => {
    const b = e.target.closest('.zone-del');
    if (!b) return;
    const li = b.closest('li');
    animate(li, { x: '20px', opacity: 0, duration: 250, ease: 'inQuad',
      onComplete: () => { zones.splice(+b.dataset.i, 1); save(); } });
  });

  document.getElementById('zone-add').addEventListener('click', async () => {
    const q = await ask({ title: 'add city', placeholder: 'e.g. Yangon or Asia/Yangon', hint: 'any IANA time-zone city', options: ALL });
    if (!q) return;
    const norm = q.toLowerCase().replace(/\s+/g, '_');
    const z = ALL.find(t => t.toLowerCase() === norm) || ALL.find(t => t.toLowerCase().endsWith('/' + norm));
    if (!z) return alert(`unknown time zone: ${q}`);
    if (!zones.includes(z)) { zones.push(z); save(); }
  });

  clockHooks.push(now => {
    if (now.getMinutes() !== lastMin) { lastMin = now.getMinutes(); if (lastMin !== -1) update(); }
  });

  return { build };
})();

// ==================== TIMER ====================
// Countdown driven by an anime.js createTimer: duration = time left,
// onUpdate paints ring + digits, onComplete fires the alarm.
const Timer = (() => {
  const card = document.querySelector('.area-timer');
  const display = document.getElementById('timer-display');
  const ring = document.getElementById('timer-ring');
  const status = document.getElementById('timer-status');
  const elapsedEl = document.getElementById('timer-elapsed');
  const pctEl = document.getElementById('timer-pct');
  const bar = document.getElementById('timer-bar');
  let rewind = null;       // anime.js animation while the ring refills
  let state = { endAt: null, remaining: 25 * 60e3, duration: 25 * 60e3 };
  let countdown = null;    // anime.js Timer instance while running
  let shownProgress = 0;   // ring progress currently drawn (0..1)

  const store = {
    get: async () => HAS_EXT ? (await chrome.storage.local.get('timer')).timer
                             : JSON.parse(localStorage.getItem('timer') || 'null'),
    set: v => HAS_EXT ? chrome.storage.local.set({ timer: v }) : localStorage.setItem('timer', JSON.stringify(v)),
  };

  const left = () => state.endAt ? Math.max(0, state.endAt - Date.now()) : state.remaining;
  const fmt = ms => {
    const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}:${p2(m)}:${p2(s % 60)}` : `${p2(m)}:${p2(s % 60)}`;
  };

  // progress 0 = full ring (nothing elapsed), 1 = empty
  function drawRing(p) {
    shownProgress = p;
    ring.style.strokeDashoffset = String(p * 100);
    // readout, like the anime.js timer demo's currentTime / progress
    elapsedEl.textContent = fmt(p * state.duration);
    pctEl.textContent = `${Math.round(p * 100)}%`;
    bar.style.transform = `scaleX(${p})`;
  }

  function paint(ms = left()) {
    document.title = state.endAt ? `${fmt(ms)} · New Tab` : 'New Tab';
    if (rewind) return;   // the rewind animation owns ring + digits
    if (document.activeElement !== display) display.value = fmt(ms);
    if (state.duration) drawRing(1 - ms / state.duration);
  }

  function setStatus() {
    const running = !!state.endAt;
    const done = !running && state.remaining === 0 && state.duration > 0;
    card.classList.toggle('running', running);
    card.classList.toggle('done', done);
    status.textContent = running ? `ends ${new Date(state.endAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
      : done ? 'time\'s up' : state.remaining < state.duration ? 'paused' : 'ready';
  }

  function beep() {
    try {
      const ctx = new AudioContext();
      [0, 0.25, 0.5].forEach(t => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
        g.gain.setValueAtTime(0.15, ctx.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
        o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
      });
    } catch { /* audio blocked */ }
  }

  function celebrate() {
    animate('.timer-ring', { scale: [1, 1.08, 1], duration: 600, ease: 'outElastic(1, .4)', loop: 3 });
    animate(ring, { strokeWidth: [6, 10, 6], duration: 600, loop: 3 });
  }

  // (re)start the anime.js countdown to match state
  function sync() {
    countdown?.cancel();
    countdown = null;
    setStatus();
    if (!state.endAt) return paint();
    const ms = left();
    if (ms <= 0) return finish();
    countdown = createTimer({
      duration: ms,
      frameRate: 20,
      onUpdate: self => paint(ms - self.currentTime),
      onComplete: finish,
    });
  }

  function finish() {
    countdown = null;
    paint(0);
    const wasRunning = !!state.endAt && state.endAt > Date.now() - 2000;
    if (wasRunning) { beep(); celebrate(); }
    // show "done" locally; in extension mode the background writes the stored state
    state = { endAt: null, remaining: 0, duration: state.duration };
    if (!HAS_EXT) store.set(state);
    setStatus();
  }

  function set(next) { state = next; store.set(state); sync(); }

  // animate the ring to a new full duration (preset / typed / reset)
  // rewind: digits count up to the new time while the ring refills
  function setMinutes(ms) {
    const o = { p: shownProgress, ms: left() };
    rewind?.cancel();
    rewind = animate(o, {
      p: 0, ms, duration: 700, ease: 'outExpo',
      onUpdate: () => {
        drawRing(o.p);
        if (document.activeElement !== display) display.value = fmt(o.ms);
      },
      onComplete: () => { rewind = null; paint(); },
    });
    set({ endAt: null, remaining: ms, duration: ms });   // after: paint() now defers to rewind
  }

  document.getElementById('timer-presets').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b) setMinutes(+b.dataset.min * 60e3);
  });

  document.getElementById('timer-start').addEventListener('click', () => {
    if (state.endAt) set({ ...state, endAt: null, remaining: left() });                    // pause
    else if (state.remaining > 0) set({ ...state, endAt: Date.now() + state.remaining });  // start / resume
    else if (state.duration) { setMinutes(state.duration); set({ ...state, endAt: Date.now() + state.duration }); } // restart
    animate('#timer-start', { scale: [0.8, 1], duration: 400, ease: 'outBack(3)' });
  });

  document.getElementById('timer-reset').addEventListener('click', () => {
    setMinutes(state.duration);
    animate('#timer-reset svg', { rotate: [0, -360], duration: 600, ease: 'outExpo' });
  });

  // type "10" (minutes), "1:30" (m:ss) or "1:00:00" (h:mm:ss)
  function commitTyped() {
    if (display.value.trim() === fmt(left())) return paint();
    const parts = display.value.trim().split(':').map(Number);
    if (parts.some(isNaN) || !parts.length) return paint();
    const secs = parts.length === 1 ? parts[0] * 60 : parts.reduce((a, n) => a * 60 + n, 0);
    if (secs > 0) setMinutes(secs * 1000); else paint();
  }
  display.addEventListener('focus', () => display.select());
  display.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') display.blur(); });
  display.addEventListener('blur', commitTyped);

  async function load() {
    const saved = await store.get();
    if (saved) state = saved;
    // a timer that ended while away: show done, no beep
    if (state.endAt && state.endAt <= Date.now()) state = { endAt: null, remaining: 0, duration: state.duration };
    drawRing(1);
    const target = state.duration ? 1 - left() / state.duration : 0;
    const o = { p: 1 };
    animate(o, { p: target, duration: 1000, ease: 'outExpo', onUpdate: () => drawRing(o.p), onComplete: sync });
    setStatus();
    if (document.activeElement !== display) display.value = fmt(left());
  }

  if (HAS_EXT) chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local' || !c.timer?.newValue) return;
    const nv = c.timer.newValue;
    if (JSON.stringify(nv) === JSON.stringify(state)) return;   // our own write
    state = nv; sync();
  });

  return { load };
})();

// ==================== INIT ====================
Weather.load();
Calendar.render(0);
GCal.load();
WorldClock.build();
Timer.load();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { Weather.load(); Calendar.render(0); GCal.load(); }
});
