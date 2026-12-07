// Web activity tracker: counts seconds spent on the focused tab's site.
// Stored in chrome.storage.local as  act-YYYYMMDD -> { "github.com": seconds, ... }
// The current session lives in chrome.storage.session because the service
// worker can be stopped at any time.

const IDLE_SECONDS = 60;
const KEEP_DAYS = 35;

chrome.idle.setDetectionInterval(IDLE_SECONDS);
// create once; re-creating on every service-worker wake would reset its timer
chrome.alarms.get('flush').then(a => { if (!a) chrome.alarms.create('flush', { periodInMinutes: 1 }); });

const pad2 = n => String(n).padStart(2, '0');
const dayKey = (d = new Date()) => `act-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;

function domainOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.replace(/^www\./, '');
  } catch { return null; }
}

// add elapsed time of the running session, then start a new one (or none)
async function switchTo(domain) {
  const now = Date.now();
  const { current } = await chrome.storage.session.get('current');
  if (current && current.domain) {
    const secs = Math.round((now - current.since) / 1000);
    if (secs > 0 && secs < 6 * 3600) {
      const key = dayKey();
      const { [key]: day = {} } = await chrome.storage.local.get(key);
      day[current.domain] = (day[current.domain] || 0) + secs;
      await chrome.storage.local.set({ [key]: day });
    }
  }
  await chrome.storage.session.set({ current: domain ? { domain, since: now } : null });
}

// serialize refreshes so overlapping events can't double-count
let queue = Promise.resolve();
const refresh = () => (queue = queue.then(doRefresh).catch(() => {}));

async function doRefresh() {
  const state = await chrome.idle.queryState(IDLE_SECONDS);
  if (state !== 'active') return switchTo(null);
  const win = await chrome.windows.getLastFocused().catch(() => null);
  if (!win || !win.focused) return switchTo(null);
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  return switchTo(tab ? domainOf(tab.url) : null);
}

async function prune() {
  const all = await chrome.storage.local.get(null);
  const cutoff = dayKey(new Date(Date.now() - KEEP_DAYS * 864e5));
  const old = Object.keys(all).filter(k => k.startsWith('act-') && k < cutoff);
  if (old.length) await chrome.storage.local.remove(old);
}

// ==================== TIMER ====================
// The page writes chrome.storage.local.timer = { endAt | null, remaining, duration }.
// We mirror it into an alarm so the notification fires even with no tab open.
async function syncTimer() {
  const { timer } = await chrome.storage.local.get('timer');
  await chrome.alarms.clear('timer');
  if (timer?.endAt && timer.endAt > Date.now()) chrome.alarms.create('timer', { when: timer.endAt });
}

async function timerDone() {
  const { timer } = await chrome.storage.local.get('timer');
  const mins = timer?.duration ? Math.round(timer.duration / 60000) : null;
  chrome.notifications.create('timer', {
    type: 'basic',
    iconUrl: 'assets/icon128.png',
    title: 'Timer finished',
    message: mins ? `${mins} minute${mins === 1 ? '' : 's'} are up.` : 'Time is up.',
    priority: 2,
    requireInteraction: true,
  });
  await chrome.storage.local.set({ timer: { endAt: null, remaining: 0, duration: timer?.duration || 0, done: true } });
}

chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.timer) syncTimer(); });
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'timer') timerDone(); });

// ==================== ACTIVITY EVENTS ====================
chrome.tabs.onActivated.addListener(refresh);
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (info.url && tab.active) refresh(); });
chrome.windows.onFocusChanged.addListener(refresh);
chrome.idle.onStateChanged.addListener(refresh);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'flush') refresh(); });
chrome.runtime.onStartup.addListener(() => { refresh(); prune(); });
chrome.runtime.onInstalled.addListener(() => { refresh(); prune(); });
