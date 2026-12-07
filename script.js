// Core page: master clock (anime.js createTimer), rolling-digit clock, keyboard.
const { createTimer, animate, stagger } = anime;
const pad2 = n => String(n).padStart(2, '0');

// Other widgets register here to run once per second: clockHooks.push(now => …)
const clockHooks = [];

// ==================== ROLLING DIGITS ====================
// <div class="roller" data-roller> gets one .slot per character; changed
// characters roll: old slides up and fades, new rises from below.
function setRoller(el, text, { duration = 550 } = {}) {
  while (el.children.length < text.length) {
    const slot = document.createElement('span');
    slot.className = 'slot';
    el.appendChild(slot);
  }
  [...text].forEach((ch, i) => {
    const slot = el.children[i];
    if (slot.dataset.v === ch) return;
    const first = slot.dataset.v === undefined;
    slot.dataset.v = ch;
    slot.classList.toggle('sep', ch === ':');
    const nu = document.createElement('span');
    nu.textContent = ch;
    const old = slot.lastElementChild;
    slot.appendChild(nu);
    if (first) return;
    if (old) animate(old, { y: ['0%', '-100%'], opacity: [1, 0], duration, ease: 'outExpo', onComplete: () => old.remove() });
    animate(nu, { y: ['100%', '0%'], opacity: [0, 1], duration, ease: 'outExpo', delay: i * 40 });
  });
}

// ==================== HERO CLOCK ====================
const hmEl = document.getElementById('time');
const secEl = document.getElementById('time-sec');
const ticksEl = document.getElementById('ticks');
const dayFillEl = document.getElementById('day-fill');
const dayPctEl = document.getElementById('day-pct');

// 60 second ticks
ticksEl.innerHTML = '<i></i>'.repeat(60);
const ticks = [...ticksEl.children];

let lastSec = -1, lastMin = -1;

function onSecond(now) {
  const s = now.getSeconds();
  setRoller(secEl, pad2(s), { duration: 400 });

  // light ticks up to the current second; new minute → sweep them off
  if (s === 0) {
    // colour comes from the .on class; the wave only animates opacity/scale and ends at 1
    ticks.forEach((t, i) => t.classList.toggle('on', i === 0));
    animate(ticks, { opacity: [0, 1], scaleY: [1.8, 1], delay: stagger(8, { from: 'last' }), duration: 350, ease: 'outQuad' });
  } else {
    ticks.forEach((t, i) => t.classList.toggle('on', i <= s));
    animate(ticks[s], { scaleY: [2.4, 1], duration: 500, ease: 'outElastic(1, .5)' });
  }

  if (now.getMinutes() !== lastMin) {
    lastMin = now.getMinutes();
    onMinute(now);
  }
  clockHooks.forEach(fn => fn(now));
}

function onMinute(now) {
  setRoller(hmEl, `${pad2(now.getHours())}:${pad2(now.getMinutes())}`);
  const h = now.getHours();
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
  document.getElementById('greeting').innerHTML = `good ${part}, <em>nyan</em>`;
  document.getElementById('date').textContent = now
    .toLocaleDateString('en-GB', { weekday: 'long', day: '2-digit', month: 'short' })
    .replace(',', '');
  document.getElementById('daily-name').textContent =
    `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}.md`;
}

// master clock: one anime.js timer for the whole page.
// frameRate 30 keeps CPU low; rAF pauses it automatically in background tabs.
createTimer({
  duration: 1000,
  loop: true,
  frameRate: 30,
  onUpdate: () => {
    const now = new Date();
    const dayP = (now - new Date(now).setHours(0, 0, 0, 0)) / 864e5;
    dayFillEl.style.transform = `scaleX(${dayP})`;
    if (now.getSeconds() !== lastSec) {
      lastSec = now.getSeconds();
      dayPctEl.textContent = `${Math.floor(dayP * 100)}% of day`;
      onSecond(now);
    }
  },
});

// first paint without roll, then a staggered intro of the digits
(function intro() {
  const now = new Date();
  onMinute(now);
  setRoller(secEl, pad2(now.getSeconds()));
  animate('.hero-card .slot span', { y: ['110%', '0%'], opacity: [0, 1], delay: stagger(70), duration: 900, ease: 'outExpo' });
  animate(ticks, { scaleY: [0, 1], opacity: [0, 1], delay: stagger(8), duration: 400, ease: 'outQuad' });
})();

// ==================== KEYBOARD ====================
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { document.activeElement?.blur(); return; }
  const typing = e.target.matches('input, textarea, [contenteditable]');
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;

  if (e.key === '/') { e.preventDefault(); document.querySelector('.search-input').focus(); }
  else if (e.key === 'b') { e.preventDefault(); document.querySelector('.bm-search').focus(); }
  else if (/^[1-9]$/.test(e.key)) {
    const item = document.querySelectorAll('#dock .dock-item')[e.key - 1];
    if (item) location.href = item.href;
  }
});
