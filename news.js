// Architecture news from RSS / Atom feeds.
// Uses HAS_EXT and esc from widgets.js (shared global scope).
// Each feed host needs an entry in manifest.json host_permissions.

const News = (() => {
  const FEEDS = [
    { name: 'ArchDaily',             cat: 'news',     url: 'https://feeds.feedburner.com/Archdaily' },
    { name: 'Dezeen',                cat: 'news',     url: 'https://www.dezeen.com/architecture/feed/' },
    { name: 'designboom',            cat: 'news',     url: 'https://www.designboom.com/architecture/feed/' },
    { name: 'World Architecture',    cat: 'news',     url: 'https://worldarchitecture.org/rss' },
    { name: "Architect's Newspaper", cat: 'news',     url: 'https://www.archpaper.com/feed/' },
    { name: 'Plataforma Arq.',       cat: 'es',       url: 'https://www.plataformaarquitectura.cl/cl/feed' },
    { name: 'Metalocus',             cat: 'es',       url: 'https://www.metalocus.es/es/rss.xml' },
    { name: 'competitions.archi',    cat: 'comp',     url: 'https://competitions.archi/feed/' },
    { name: 'IAAC Blog',             cat: 'academic', url: 'https://blog.iaac.net/feed/' },
    { name: 'MIT Architecture',      cat: 'academic', url: 'https://architecture.mit.edu/rss.xml' },
    // Myanmar: independent / international outlets, English then Burmese
    { name: 'The Irrawaddy',         cat: 'mm',       url: 'https://www.irrawaddy.com/feed' },
    { name: 'Myanmar Now',           cat: 'mm',       url: 'https://myanmar-now.org/en/feed/' },
    { name: 'DVB',                   cat: 'mm',       url: 'https://english.dvb.no/feed/' },
    { name: 'ဧရာဝတီ',                cat: 'mm',       url: 'https://burma.irrawaddy.com/feed' },
    { name: 'Myanmar Now မြန်မာ',     cat: 'mm',       url: 'https://myanmar-now.org/mm/feed/' },
    { name: 'DVB မြန်မာ',             cat: 'mm',       url: 'https://burmese.dvb.no/feed' },
    { name: 'BBC မြန်မာ',             cat: 'mm',       url: 'https://feeds.bbci.co.uk/burmese/rss.xml' },
    { name: 'RFA မြန်မာ',             cat: 'mm',       url: 'https://www.rfa.org/arc/outboundfeeds/burmese/rss/' },
  ];
  const CACHE_KEY = 'news-cache', SEEN_KEY = 'news-seen', TAB_KEY = 'news-tab';
  const MAX_AGE = 6 * 3600e3;   // refetch after 6 h (so always at least daily)
  const PER_FEED = 15;
  const FEED_SIG = FEEDS.map(f => f.url).join('|');

  const list = document.getElementById('news-list');
  const tabs = document.getElementById('news-tabs');
  const refreshBtn = document.getElementById('news-refresh');
  let items = [];     // [{t: title, u: url, d: ms, s: source, c: cat}]
  let cat = localStorage.getItem(TAB_KEY) || 'all';
  const seenAt = +(localStorage.getItem(SEEN_KEY) || 0);   // items newer than this get a "new" dot

  // RSS <item> or Atom <entry> → items
  function parse(xml, feed) {
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const text = (el, ...tags) => {
      for (const t of tags) { const n = el.getElementsByTagName(t)[0]; if (n?.textContent.trim()) return n.textContent.trim(); }
      return '';
    };
    return [...doc.querySelectorAll('item, entry')].slice(0, PER_FEED).map(el => {
      const linkEl = el.getElementsByTagName('link')[0];
      const u = linkEl?.getAttribute('href') || linkEl?.textContent.trim() || '';
      const d = Date.parse(text(el, 'pubDate', 'published', 'updated', 'dc:date')) || 0;
      return { t: text(el, 'title'), u, d, s: feed.name, c: feed.cat };
    }).filter(i => i.t && /^https?:/.test(i.u));
  }

  async function fetchAll() {
    const results = await Promise.allSettled(FEEDS.map(async f => {
      const r = await fetch(f.url, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!r.ok) throw new Error(r.status);
      return parse(await r.text(), f);
    }));
    const seen = new Set(), all = [];
    for (const r of results) if (r.status === 'fulfilled')
      for (const i of r.value) if (!seen.has(i.u)) { seen.add(i.u); all.push(i); }
    return { all: all.sort((a, b) => b.d - a.d), failed: results.filter(r => r.status === 'rejected').length };
  }

  const ago = d => {
    if (!d) return '';
    const m = Math.max(0, Math.round((Date.now() - d) / 60e3));
    return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
  };

  function render() {
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.cat === cat));
    const shown = items.filter(i => cat === 'all' || i.c === cat);
    list.innerHTML = shown.length
      ? shown.map(i => `<li><a class="news-item cat-${i.c}${seenAt && i.d > seenAt ? ' new' : ''}" href="${esc(i.u)}" title="${esc(i.t)}">
          <span class="news-meta"><em>${esc(i.s)}</em>${i.d ? `<time>${ago(i.d)}</time>` : ''}</span>
          <b>${esc(i.t)}</b></a></li>`).join('')
      : `<li class="news-msg">${items.length ? 'nothing here yet' : 'loading news…'}</li>`;
  }

  // host permissions only take effect after the extension is reloaded
  async function missingPermissions() {
    const origins = [...new Set(FEEDS.map(f => new URL(f.url).origin + '/*'))];
    try { return !(await chrome.permissions.contains({ origins })); } catch { return false; }
  }

  async function load(force = false) {
    const cache = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
    if (cache) { items = cache.items; render(); }
    // a partial fetch (some feeds failed) is retried after 15 min, not 6 h
    const maxAge = cache?.failed ? 15 * 60e3 : MAX_AGE;
    // a changed feed list (sources added/removed) makes the cache stale straight away
    const fresh = cache && cache.sig === FEED_SIG && Date.now() - cache.at < maxAge;
    if (!force && fresh) return;
    if (!HAS_EXT) { if (!cache) list.innerHTML = '<li class="news-msg">news needs the extension (feed permissions)</li>'; return; }
    if (await missingPermissions()) {
      list.innerHTML = '<li class="news-msg">reload the extension in brave://extensions to allow the news sites</li>';
      return;
    }
    refreshBtn.classList.add('spin');
    try {
      const { all, failed } = await fetchAll();
      if (all.length) {
        items = all.slice(0, 300);
        localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), items, failed, sig: FEED_SIG }));
      }
      render();
      refreshBtn.title = failed ? `refresh now (${failed} feed${failed > 1 ? 's' : ''} failed last time)` : 'refresh now';
      if (!all.length && !cache) list.innerHTML = '<li class="news-msg">couldn\'t load news (offline?)</li>';
    } finally { refreshBtn.classList.remove('spin'); }
  }

  tabs.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    cat = b.dataset.cat;
    localStorage.setItem(TAB_KEY, cat);
    render();
    animate(list.querySelectorAll('li'), { opacity: [0, 1], y: ['6px', '0px'], delay: stagger(15), duration: 350, ease: 'outExpo' });
  });
  refreshBtn.addEventListener('click', () => load(true));
  // leaving the tab marks everything as seen
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) localStorage.setItem(SEEN_KEY, String(Date.now()));
    else load();
  });

  return { load };
})();

News.load();
