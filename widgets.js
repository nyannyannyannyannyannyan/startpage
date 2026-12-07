// ==================== SHARED ====================
const HAS_EXT = typeof chrome !== 'undefined' && !!chrome.storage?.local;
const p2 = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`;
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ==================== WEB ACTIVITY ====================
const Activity = (() => {
  const listEl = document.getElementById('act-list');
  const totalEl = document.getElementById('act-total');
  const sitesEl = document.getElementById('act-sites');
  const MAX_ROWS = 12;
  let range = 1;

  const fmt = s => {
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}h ${p2(m)}m` : m ? `${m}m` : `${s}s`;
  };
  const favicon = d => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent('https://' + d)}&size=32`);

  async function render() {
    if (!HAS_EXT) {
      listEl.innerHTML = '<li class="empty">load as an extension to track activity</li>';
      return;
    }
    const keys = [...Array(range)].map((_, i) => 'act-' + ymd(new Date(Date.now() - i * 864e5)));
    const data = await chrome.storage.local.get(keys);
    const totals = {};
    Object.values(data).forEach(day => {
      for (const [d, s] of Object.entries(day)) totals[d] = (totals[d] || 0) + s;
    });
    const rows = Object.entries(totals).sort((a, b) => b[1] - a[1]);
    const sum = rows.reduce((a, [, s]) => a + s, 0);
    const max = rows[0]?.[1] || 1;

    totalEl.textContent = fmt(sum);
    sitesEl.textContent = `${rows.length} site${rows.length === 1 ? '' : 's'}`;

    listEl.innerHTML = rows.length
      ? rows.slice(0, MAX_ROWS).map(([d, s]) => `
          <li>
            <a href="https://${esc(d)}" title="${esc(d)}">
              <img src="${favicon(d)}" alt="" width="16" height="16">
              <span class="act-name">${esc(d)}</span>
              <span class="act-time">${fmt(s)}</span>
              <span class="act-bar" style="width:${(s / max) * 100}%"></span>
            </a>
          </li>`).join('')
      : '<li class="empty">tracking is on. Time on a site is saved when you switch tabs, open a new tab, or once a minute.</li>';
  }

  document.getElementById('act-range').addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    range = +b.dataset.range;
    b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    render();
  });

  if (HAS_EXT) chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'local' && Object.keys(c).some(k => k.startsWith('act-'))) render();
  });

  return { render };
})();

// ==================== DAILY NOTE ====================
const Daily = (() => {
  const VAULT_NAME = 'N01';
  const FOLDER = '10-19 Life Admin/15 Self Management/15.04 Journal/Daily Notes';
  const PLUGIN_BLOCKS = { tasks: 'tasks query', contributionGraph: 'contribution graph', dataview: 'dataview' };
  const bodyEl = document.getElementById('daily-body');
  const nameEl = document.getElementById('daily-name');

  // ---- tiny IndexedDB key-value store (handles can't go in localStorage) ----
  const idb = (mode, fn) => new Promise((res, rej) => {
    const open = indexedDB.open('startpage', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const req = fn(open.result.transaction('kv', mode).objectStore('kv'));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    };
  });
  const getHandle = () => idb('readonly', s => s.get('vault'));
  const setHandle = h => idb('readwrite', s => s.put(h, 'vault'));

  const obsidianUrl = file => `obsidian://open?vault=${encodeURIComponent(VAULT_NAME)}` +
    (file ? `&file=${encodeURIComponent(`${FOLDER}/${file}`)}` : '');

  // ---- markdown → HTML (just enough for daily notes) ----
  function inline(s) {
    return esc(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
      .replace(/==([^=]+)==/g, '<mark>$1</mark>')
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '<span class="wikilink">$2</span>')
      .replace(/\[\[([^\]]+)\]\]/g, '<span class="wikilink">$1</span>')
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2">$1</a>');
  }

  function splitFrontmatter(md) {
    const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
    if (!m) return { props: {}, body: md };
    const props = {};
    m[1].split(/\r?\n/).forEach(l => {
      const kv = l.match(/^([\w-]+):\s*(.*)$/);
      if (kv && kv[2] !== '') props[kv[1]] = kv[2].trim();
    });
    return { props, body: md.slice(m[0].length) };
  }

  function render(md) {
    const out = [];
    const lines = md.split(/\r?\n/);
    let list = null; // 'ul' | 'ol'
    const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };
    const openList = t => { if (list !== t) { closeList(); out.push(`<${t}>`); list = t; } };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let m;

      if ((m = line.match(/^```\s*(\S*)/))) {               // fenced code
        closeList();
        const lang = m[1], code = [];
        while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]);
        const title = code.find(l => /^title:/.test(l))?.replace(/^title:\s*/, '');
        if (PLUGIN_BLOCKS[lang]) out.push(`<div class="chip-block">⧉ ${esc(title || PLUGIN_BLOCKS[lang])}</div>`);
        else out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
      } else if ((m = line.match(/^(#{1,6})\s+(.*)/))) {   // heading
        closeList();
        const lvl = Math.min(m[1].length + 2, 6);
        out.push(`<h${lvl}>${inline(m[2])}</h${lvl}>`);
      } else if ((m = line.match(/^\s*[-*+]\s+\[(.)\]\s*(.*)/))) { // task
        if (!m[2].trim()) continue;                         // skip empty template "- [ ]"
        openList('ul');
        const done = m[1] !== ' ';
        out.push(`<li class="task${done ? ' done' : ''}"><span class="box"></span>${inline(m[2])}</li>`);
      } else if ((m = line.match(/^\s*[-*+]\s+(.*)/))) {   // bullet
        openList('ul'); out.push(`<li>${inline(m[1])}</li>`);
      } else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { // numbered
        openList('ol'); out.push(`<li>${inline(m[1])}</li>`);
      } else if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) {  // rule
        closeList(); out.push('<hr>');
      } else if ((m = line.match(/^>\s?(.*)/))) {           // quote / callout
        closeList();
        out.push(`<blockquote>${inline(m[1].replace(/^\[!(\w+)\][+-]?\s*/, (_, t) => `${t}: `))}</blockquote>`);
      } else if (line.trim()) {
        closeList(); out.push(`<p>${inline(line)}</p>`);
      } else closeList();
    }
    closeList();
    // drop rules that end up next to each other or at the very end
    return out.join('\n').replace(/(<hr>\s*)+/g, '<hr>').replace(/<hr>\s*$/, '');
  }

  // tasks under "Day Plan for Tomorrow" in an earlier note
  function extractPlan(md) {
    const lines = md.split(/\r?\n/);
    const start = lines.findIndex(l => /^#+\s+day plan for tomorrow/i.test(l));
    if (start < 0) return [];
    const tasks = [];
    for (let i = start + 1; i < lines.length && !/^(#|---)/.test(lines[i]); i++) {
      const m = lines[i].match(/^\s*[-*+]\s+\[(.)\]\s*(.+)/);
      if (m) tasks.push({ done: m[1] !== ' ', text: m[2] });
    }
    return tasks;
  }

  // ---- states ----
  function message(html, btnLabel, onClick) {
    bodyEl.innerHTML = `<div class="note-msg"><p>${html}</p>${btnLabel ? `<button class="text-btn show">${btnLabel}</button>` : ''}</div>`;
    if (btnLabel) bodyEl.querySelector('button').addEventListener('click', onClick);
  }

  async function connect() {
    try {
      const h = await window.showDirectoryPicker({ id: 'vault', mode: 'read' });
      await setHandle(h);
      load();
    } catch (e) { if (e.name !== 'AbortError') message(`couldn't open folder: ${esc(e.message)}`); }
  }

  async function reconnect(h) {
    if ((await h.requestPermission({ mode: 'read' })) === 'granted') load();
  }

  async function walk(root, path) {
    let dir = root;
    for (const part of path.split('/')) dir = await dir.getDirectoryHandle(part);
    return dir;
  }

  async function load() {
    const today = `${ymd()}.md`;
    nameEl.href = obsidianUrl(today.replace(/\.md$/, ''));

    if (!('showDirectoryPicker' in window)) {
      return message('folder access is off in Brave.<br>Enable <code>brave://flags/#file-system-access-api</code> and restart.');
    }
    const h = await getHandle().catch(() => null);
    if (!h) return message(`connect your vault folder (<code>${VAULT_NAME}</code>) once to show today's note.`, 'connect vault', connect);

    const perm = await h.queryPermission({ mode: 'read' });
    if (perm !== 'granted') return message('vault access needs a quick re-confirm.', 'reconnect vault', () => reconnect(h));

    let dir;
    try { dir = await walk(h, FOLDER); }
    catch { return message(`daily notes folder not found in <code>${esc(h.name)}</code>. Pick the vault root.`, 'choose folder', connect); }

    // today's note + latest earlier note
    let todayText = null, prevName = null;
    const allDays = new Set();
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind !== 'file' || !/^\d{8}\.md$/.test(name)) continue;
      allDays.add(name.slice(0, 8));
      if (name === today) todayText = await (await entry.getFile()).text();
      else if (name < today && (!prevName || name > prevName)) prevName = name;
    }

    // share note dates with the calendar
    window.noteDays = allDays;
    window.dispatchEvent(new CustomEvent('note-days'));

    let html = '';
    if (prevName) {
      const plan = extractPlan(await (await (await dir.getFileHandle(prevName)).getFile()).text());
      if (plan.length) {
        html += `<section class="plan"><h6>planned on ${prevName.slice(6, 8)}/${prevName.slice(4, 6)}</h6><ul>` +
          plan.map(t => `<li class="task${t.done ? ' done' : ''}"><span class="box"></span>${inline(t.text)}</li>`).join('') +
          '</ul></section>';
      }
    }

    if (todayText === null) {
      html += `<div class="note-msg"><p>no note for today yet.</p><a class="text-btn show" href="${obsidianUrl()}">open obsidian</a></div>`;
    } else {
      const { props, body } = splitFrontmatter(todayText);
      const chips = Object.entries(props)
        .map(([k, v]) => `<span class="prop">${esc(k.toLowerCase())}${v === 'true' ? ' ✓' : v === 'false' ? ' ✗' : ': ' + esc(v)}</span>`)
        .join('');
      html += (chips ? `<div class="props">${chips}</div>` : '') + render(body);
    }
    bodyEl.innerHTML = html;
  }

  return { load, obsidianUrl };
})();

// ==================== QUICK LINKS ====================
// Pinned favourites first, then most-visited sites (chrome.topSites), then "+".
const QuickLinks = (() => {
  const dock = document.getElementById('dock');
  const dialog = document.getElementById('add-dialog');
  const form = document.getElementById('add-form');
  const SLOTS = 10;          // site tiles (the "+" tile is extra)
  const PIN_KEY = 'pins';
  let pins = [];             // [{ url, title }]
  let top = [];

  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const nameOf = (url, title) => title?.trim() ||
    host(url).replace(/\.(com|org|net|io|dev|co|app|me|tv|gg)(\.[a-z]{2})?$/, '');
  const favicon = url => HAS_EXT
    ? chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=64`) : '';
  const isPinned = url => pins.some(p => host(p.url) === host(url));

  const PIN_SVG = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76V6h6v4.76l2 3.24H7z"/><path d="M8 3h8"/></svg>';

  const store = {
    get: async () => HAS_EXT ? (await chrome.storage.local.get(PIN_KEY))[PIN_KEY] || []
                             : JSON.parse(localStorage.getItem(PIN_KEY) || '[]'),
    set: v => HAS_EXT ? chrome.storage.local.set({ [PIN_KEY]: v })
                      : localStorage.setItem(PIN_KEY, JSON.stringify(v)),
  };

  function render() {
    const items = [
      ...pins.map(p => ({ ...p, pinned: true })),
      ...top.filter(t => !isPinned(t.url)).map(t => ({ url: t.url, title: '', pinned: false })),
    ].slice(0, SLOTS);

    dock.innerHTML = items.map((it, i) => `
      <a class="dock-item${it.pinned ? ' pinned' : ''}" href="${esc(it.url)}" title="${esc(it.url)}">
        <img src="${favicon(it.url)}" alt="" width="28" height="28">
        <span>${esc(nameOf(it.url, it.title))}</span>
        ${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}
        <button class="pin-btn" data-url="${esc(it.url)}" title="${it.pinned ? 'unpin' : 'pin to favourites'}">${PIN_SVG}</button>
      </a>`).join('') +
      `<button class="dock-item dock-add" id="dock-add" title="pin a site">
         <span class="plus">+</span><span>add</span>
       </button>`;
  }

  async function save(next) { pins = next; await store.set(pins); render(); }

  function normalize(url) {
    url = url.trim();
    if (!/^[a-z][\w+.-]*:/i.test(url)) url = 'https://' + url;
    try { return new URL(url).href; } catch { return null; }
  }

  dock.addEventListener('click', e => {
    const pinBtn = e.target.closest('.pin-btn');
    if (pinBtn) {
      e.preventDefault();
      const url = pinBtn.dataset.url;
      if (isPinned(url)) save(pins.filter(p => host(p.url) !== host(url)));
      else save([...pins, { url, title: '' }]);
      return;
    }
    if (e.target.closest('#dock-add')) { form.reset(); dialog.showModal(); }
  });

  dialog.addEventListener('close', () => {
    if (dialog.returnValue !== 'ok') return;
    const { url: urlIn, label } = form.elements;   // form.title is a built-in property, so avoid it
    const url = normalize(urlIn.value);
    if (url && !isPinned(url)) save([...pins, { url, title: label.value.trim() }]);
  });

  async function load() {
    pins = await store.get();
    top = HAS_EXT && chrome.topSites ? await chrome.topSites.get() : [];
    render();
  }

  return { load };
})();

// ==================== BOOKMARKS ====================
const Bookmarks = (() => {
  const treeEl = document.getElementById('bm-tree');
  const filterEl = document.querySelector('.bm-search');
  const OPEN_KEY = 'startpage-bm-open';
  const open = new Set(JSON.parse(localStorage.getItem(OPEN_KEY) || '[]'));
  let roots = [];
  let loaded = false;

  const icon = url => chrome.runtime.getURL(`/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32`);
  const FOLDER_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

  const link = (n, path = '') => `
    <a class="bm-link" href="${esc(n.url)}" title="${esc(n.url)}">
      <img src="${icon(n.url)}" alt="" width="16" height="16">
      <span>${esc(n.title || n.url)}</span>
      ${path ? `<small>${esc(path)}</small>` : ''}
    </a>`;

  function node(n, depth) {
    if (n.url) return link(n);
    const kids = n.children || [];
    const isOpen = open.has(n.id);
    return `
      <div class="bm-folder${isOpen ? ' open' : ''}" data-id="${n.id}">
        <button class="bm-folder-head" style="padding-left:${0.4 + depth * 0.8}rem">
          <span class="chev">›</span>${FOLDER_SVG}<span>${esc(n.title || 'untitled')}</span><small>${kids.length}</small>
        </button>
        <div class="bm-children" style="padding-left:${depth * 0.8}rem">${isOpen ? kids.map(k => node(k, depth + 1)).join('') : ''}</div>
      </div>`;
  }

  function renderTree() {
    // bookmarks bar contents at top level, other folders (other / mobile) as folders
    const [bar, ...rest] = roots;
    const html = (bar?.children || []).map(n => node(n, 0)).join('') +
      rest.filter(r => r.children?.length).map(r => node(r, 0)).join('');
    treeEl.innerHTML = html || '<p class="bm-empty">no bookmarks</p>';
  }

  function renderSearch(q) {
    const hits = [];
    const walk = (n, path) => {
      if (n.url) {
        if ((n.title + ' ' + n.url).toLowerCase().includes(q)) hits.push(link(n, path));
      } else (n.children || []).forEach(c => walk(c, n.title ? (path ? `${path} / ` : '') + n.title : path));
    };
    roots.forEach(r => walk(r, ''));
    treeEl.innerHTML = hits.slice(0, 60).join('') || '<p class="bm-empty">no matches</p>';
  }

  const render = () => {
    const q = filterEl.value.trim().toLowerCase();
    q ? renderSearch(q) : renderTree();
  };

  async function load() {
    if (!HAS_EXT || !chrome.bookmarks) {
      treeEl.innerHTML = '<p class="bm-empty">reload the extension to grant bookmark access</p>';
      return;
    }
    roots = (await chrome.bookmarks.getTree())[0].children || [];
    loaded = true;
    render();
  }

  treeEl.addEventListener('click', e => {
    const head = e.target.closest('.bm-folder-head');
    if (!head) return;
    const id = head.parentElement.dataset.id;
    open.has(id) ? open.delete(id) : open.add(id);
    localStorage.setItem(OPEN_KEY, JSON.stringify([...open]));
    render();
  });

  filterEl.addEventListener('input', render);
  filterEl.addEventListener('keydown', e => {
    if (e.key === 'Enter') treeEl.querySelector('.bm-link')?.click();
  });

  if (HAS_EXT && chrome.bookmarks) {
    ['onCreated', 'onRemoved', 'onChanged', 'onMoved'].forEach(ev =>
      chrome.bookmarks[ev].addListener(() => loaded && load()));
  }

  return { load };
})();

// ==================== INIT ====================
QuickLinks.load();
Bookmarks.load();
Activity.render();
Daily.load();
// refresh when coming back to an already-open tab
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { Activity.render(); Daily.load(); }
});
