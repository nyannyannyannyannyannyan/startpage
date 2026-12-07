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

// ==================== CALENDAR ====================
const Calendar = (() => {
  const el = document.getElementById('cal');
  const titleEl = document.getElementById('cal-title');
  let view = new Date(); view.setDate(1);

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
    titleEl.textContent = view.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }).toLowerCase();

    const first = (new Date(y, m, 1).getDay() + 6) % 7;      // Monday-first offset
    const start = new Date(y, m, 1 - first);
    let html = ['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su'].map(d => `<span class="cal-dow">${d}</span>`).join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const key = ymd(d);
      const cls = ['cal-day',
        d.getMonth() !== m && 'out',
        key === today && 'today',
        notes.has(key) && 'has-note',
        (d.getDay() === 0 || d.getDay() === 6) && 'weekend'].filter(Boolean).join(' ');
      html += notes.has(key)
        ? `<a class="${cls}" href="${Daily.obsidianUrl(key)}" title="open ${key}.md">${d.getDate()}</a>`
        : `<span class="${cls}">${d.getDate()}</span>`;
    }
    el.innerHTML = html;
  }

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
  const dot = document.getElementById('timer-dot');
  const status = document.getElementById('timer-status');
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
    dot.setAttribute('transform', `rotate(${(1 - p) * 360} 50 50)`);
  }

  function paint(ms = left()) {
    if (document.activeElement !== display) display.value = fmt(ms);
    if (state.duration) drawRing(1 - ms / state.duration);
    document.title = state.endAt ? `${fmt(ms)} · New Tab` : 'New Tab';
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
  function setMinutes(ms) {
    const from = shownProgress;
    set({ endAt: null, remaining: ms, duration: ms });
    const o = { p: from };
    animate(o, { p: 0, duration: 600, ease: 'outExpo', onUpdate: () => drawRing(o.p) });
    animate(display, { scale: [0.85, 1], opacity: [0.4, 1], duration: 400, ease: 'outBack(2)' });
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
WorldClock.build();
Timer.load();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { Weather.load(); Calendar.render(0); }
});
