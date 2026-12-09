// Countdown: the next event big and ticking (rolling digits), the others listed.
// Uses ask, esc, p2 (shared globals) and setRoller / clockHooks from script.js.
// Stored in localStorage.countdowns = [{name, at: ms, allDay}], sorted soonest first.

const Countdown = (() => {
  const KEY = 'countdowns', DAY = 864e5;
  const body = document.getElementById('cd-body');
  let events = JSON.parse(localStorage.getItem(KEY) || '[]');
  let big = null, unit = null, lastMinute = -1, lastSig = '';

  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const save = () => {
    events.sort((a, b) => a.at - b.at);
    localStorage.setItem(KEY, JSON.stringify(events));
  };
  // an event counts as over once its day (all-day) or its minute has passed
  const endOf = e => e.allDay ? e.at + DAY : e.at + 60e3;

  // "2027-03-15", "15/03/2027", "15.03.2027", "15/03" (next one), each with optional "14:30"
  function parseWhen(s) {
    s = s.trim();
    const time = s.match(/(\d{1,2}):(\d{2})\s*$/);
    const datePart = time ? s.slice(0, time.index).trim() : s;
    let y, m, d, m2;
    if ((m2 = datePart.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, m, d] = m2.map(Number);
    else if ((m2 = datePart.match(/^(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?$/))) {
      [, d, m, y] = m2.map(Number);
      if (y && y < 100) y += 2000;
    } else return null;
    const now = new Date();
    if (!y) {   // no year: the next time this date comes round
      y = now.getFullYear();
      if (new Date(y, m - 1, d, 23, 59) < now) y++;
    }
    const dt = new Date(y, m - 1, d, time ? +time[1] : 0, time ? +time[2] : 0);
    if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;   // e.g. 31/02
    return { at: dt.getTime(), allDay: !time };
  }

  const fmtDate = e => new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(new Date(e.at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).toLowerCase()
    + (e.allDay ? '' : ' ' + new Date(e.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  const daysLeft = e => Math.round((startOfDay(e.at) - startOfDay(Date.now())) / DAY);
  const short = e => { const n = daysLeft(e); return n <= 0 ? 'today' : n === 1 ? 'tmrw' : `${n}d`; };

  function render() {
    const now = Date.now();
    const before = events.length;
    events = events.filter(e => endOf(e) > startOfDay(now));   // drop finished ones from earlier days
    if (events.length !== before) save();
    const upcoming = events.filter(e => endOf(e) > now);
    if (!upcoming.length) {
      body.innerHTML = '<p class="cd-msg">no countdowns yet. Click + to add one.</p>';
      big = null; lastSig = ''; return;
    }
    const [next, ...rest] = upcoming;
    // skip the rebuild (and the digit roll-in) when nothing visible changed
    const sig = upcoming.map(e => e.at + e.name + short(e)).join('|');
    if (sig === lastSig && big) return tick();
    lastSig = sig;
    body.innerHTML = `
      <div class="cd-next">
        <div class="cd-next-name"><span class="cd-edit" data-edit="${next.at}" title="click to edit">${esc(next.name)}<small>${fmtDate(next)}</small></span>
          <button class="cd-del" data-at="${next.at}" title="remove">×</button></div>
        <div class="cd-count"><div class="cd-big roller" id="cd-big"></div><span class="cd-unit" id="cd-unit"></span></div>
      </div>
      <ol class="cd-list">${rest.map(e => `<li><span class="cd-edit" data-edit="${e.at}" title="${esc(fmtDate(e))} · click to edit">${esc(e.name)}</span><b>${short(e)}</b>
        <button class="cd-del" data-at="${e.at}" title="remove">×</button></li>`).join('')}</ol>`;
    big = document.getElementById('cd-big');
    unit = document.getElementById('cd-unit');
    tick();
  }

  // big number: calendar days left ("12 days"), then "tomorrow" / "today"
  function tick() {
    if (!big) return;
    const next = events.find(e => endOf(e) > Date.now());
    if (!next) return render();
    const n = Math.max(0, daysLeft(next));
    unit.textContent = n === 0 ? 'days · today' : n === 1 ? 'day · tomorrow' : 'days';
    big.parentElement.classList.toggle('cd-today', n === 0);
    const text = String(n);
    if (big.dataset.text === text) return;   // only changes at midnight
    big.dataset.text = text;
    if (big.children.length !== text.length) big.innerHTML = '';   // width changed (e.g. 10 → 9)
    setRoller(big, text, { duration: 400 });
  }

  // event → the text you'd type, e.g. "15/03/2027" or "15/03/2027 14:30"
  const asInput = e => {
    const d = new Date(e.at);
    return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` + (e.allDay ? '' : ` ${p2(d.getHours())}:${p2(d.getMinutes())}`);
  };

  // two prompts (name, then date); prefilled when editing. Returns {name, at, allDay} or null.
  async function promptEvent(old) {
    const name = await ask({ title: old ? 'edit countdown' : 'new countdown', placeholder: 'what? e.g. thesis deadline', value: old?.name || '' });
    if (!name) return null;
    let value = old ? asInput(old) : '';
    for (;;) {
      const v = await ask({ title: `when is "${name}"?`, placeholder: '15/03/2027 or 15/03/2027 14:30', value,
        hint: 'day/month/year (or yyyy-mm-dd). Leave out the year for the next one. Add a time for an exact countdown.' });
      if (v === null) return null;
      const when = parseWhen(v);
      if (when && endOf(when) > Date.now()) return { name, ...when };
      value = v;   // invalid or in the past: ask again, keeping what was typed
    }
  }

  body.addEventListener('click', async e => {
    const del = e.target.closest('.cd-del');
    const edit = e.target.closest('[data-edit]');
    const at = del ? del.dataset.at : edit?.dataset.edit;
    if (!at) return;
    const find = () => events.findIndex(x => String(x.at) === at);
    if (find() < 0) return;
    if (del) { events.splice(find(), 1); save(); lastSig = ''; return render(); }
    const updated = await promptEvent(events[find()]);
    if (!updated) return;
    const j = find();   // look again: the list may have changed while the dialog was open
    if (j >= 0) events[j] = updated; else events.push(updated);
    save(); lastSig = ''; render();
  });

  document.getElementById('cd-add').addEventListener('click', async () => {
    const ev = await promptEvent();
    if (!ev) return;
    events.push(ev);
    save(); lastSig = ''; render();
  });

  clockHooks.push(now => {
    if (now.getMinutes() !== lastMinute) { lastMinute = now.getMinutes(); render(); }   // list + cleanup
    else tick();
  });

  render();
  return { render };
})();
