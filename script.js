/* ============================================================
   SEEKR — script.js (deployed version)
   Calls /api/search on your own server — no API key in frontend
   ============================================================ */
'use strict';

/* ── State ── */
let currentQuery  = '';
let currentFilter = 'all';
let suggIdx       = -1;
let recentSearches = JSON.parse(localStorage.getItem('shodh_recent') || '[]');

/* ── DOM ── */
const homePage       = document.getElementById('home-page');
const resultsPage    = document.getElementById('results-page');
const homeInput      = document.getElementById('home-input');
const resInput       = document.getElementById('res-input');
const homeSugg       = document.getElementById('home-sugg');
const resSugg        = document.getElementById('res-sugg');
const homeClearBtn   = document.getElementById('home-clear-btn');
const recentWrap     = document.getElementById('recent-wrap');
const recChips       = document.getElementById('rec-chips');
const recClearBtn    = document.getElementById('rec-clear-btn');
const rgrid          = document.getElementById('rgrid');
const rmeta          = document.getElementById('rmeta');
const loadingState   = document.getElementById('loading-state');
const loadingText    = document.getElementById('loading-text');
const errorState     = document.getElementById('error-state');
const errorMsg       = document.getElementById('error-msg');
const noresultsState = document.getElementById('noresults-state');
const retryBtn       = document.getElementById('retry-btn');
const voiceOverlay   = document.getElementById('voice-overlay');
const vstatus        = document.getElementById('vstatus');
const vclose         = document.getElementById('vclose');
const rlogo          = document.getElementById('rlogo');
const ftabs          = document.querySelectorAll('.ftab');

/* ══════════════════════════════════════
   THEME
══════════════════════════════════════ */
function initTheme() {
  const t = localStorage.getItem('shodh_theme') || 'light';
  document.documentElement.setAttribute('data-theme', t);
  syncThemeIcons(t);
}
function syncThemeIcons(t) {
  const icon = t === 'dark' ? '☀️' : '🌙';
  document.getElementById('theme-btn').textContent     = icon;
  document.getElementById('res-theme-btn').textContent = icon;
}
function toggleTheme() {
  const cur  = document.documentElement.getAttribute('data-theme');
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem('shodh_theme', next);
  syncThemeIcons(next);
}
document.getElementById('theme-btn').addEventListener('click', toggleTheme);
document.getElementById('res-theme-btn').addEventListener('click', toggleTheme);

/* ══════════════════════════════════════
   PARTICLES
══════════════════════════════════════ */
(function initParticles() {
  const canvas = document.getElementById('bg-canvas');
  const ctx    = canvas.getContext('2d');
  let W, H, pts;
  function resize() { W = canvas.width = innerWidth; H = canvas.height = innerHeight; }
  resize();
  window.addEventListener('resize', () => { resize(); spawn(); });
  function spawn() {
    pts = Array.from({ length: Math.floor(W * H / 14000) }, () => ({
      x: Math.random() * W, y: Math.random() * H,
      r: Math.random() * 2 + .5,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      o: Math.random() * .45 + .1,
    }));
  }
  spawn();
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const col  = dark ? '160,150,255' : '91,78,248';
    pts.forEach(p => {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${col},${p.o})`; ctx.fill();
      p.x += p.vx; p.y += p.vy;
      if (p.x < -5) p.x = W + 5; if (p.x > W + 5) p.x = -5;
      if (p.y < -5) p.y = H + 5; if (p.y > H + 5) p.y = -5;
    });
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const dx = pts[i].x - pts[j].x, dy = pts[i].y - pts[j].y;
        const d  = Math.sqrt(dx * dx + dy * dy);
        if (d < 90) {
          ctx.beginPath(); ctx.moveTo(pts[i].x, pts[i].y);
          ctx.lineTo(pts[j].x, pts[j].y);
          ctx.strokeStyle = `rgba(${col},${(1 - d / 90) * .1})`;
          ctx.lineWidth = .5; ctx.stroke();
        }
      }
    }
    requestAnimationFrame(draw);
  }
  draw();
})();

/* ══════════════════════════════════════
   TYPING PLACEHOLDER
══════════════════════════════════════ */
(function typingPlaceholder() {
  const phs = [
    'Search the web…', 'Try "best JavaScript frameworks"…',
    'Find a recipe…',  'Look up a movie…',
    'Search for "AI tools 2025"…', 'Explore technology news…',
  ];
  let pi = 0, ci = 0, del = false, wait = false;
  function type() {
    if (document.activeElement === homeInput) { setTimeout(type, 120); return; }
    const w = phs[pi];
    if (wait) { wait = false; setTimeout(type, 1800); return; }
    if (!del) {
      ci++; homeInput.placeholder = w.slice(0, ci);
      if (ci === w.length) { del = true; wait = true; }
      setTimeout(type, 75);
    } else {
      ci--; homeInput.placeholder = w.slice(0, ci);
      if (ci === 0) { del = false; pi = (pi + 1) % phs.length; }
      setTimeout(type, 38);
    }
  }
  type();
})();

/* ══════════════════════════════════════
   HELPERS
══════════════════════════════════════ */
function escH(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function hilite(text, q) {
  if (!q) return escH(text);
  const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&') + ')', 'gi');
  return escH(text).replace(re, '<mark>$1</mark>');
}
function getDomain(url) { try { return new URL(url).hostname.replace('www.',''); } catch { return url; } }
function getFavicon(url) { try { return `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=32`; } catch { return ''; } }

/* ══════════════════════════════════════
   RECENT SEARCHES
══════════════════════════════════════ */
function saveRecent(q) {
  if (!q.trim()) return;
  recentSearches = [q, ...recentSearches.filter(r => r !== q)].slice(0, 8);
  localStorage.setItem('shodh_recent', JSON.stringify(recentSearches));
}
function renderRecent() {
  if (!recentSearches.length) { recentWrap.style.display = 'none'; return; }
  recentWrap.style.display = 'block';
  recChips.innerHTML = recentSearches
    .map(r => `<button class="rec-chip">${escH(r)}</button>`)
    .join('');
  recChips.querySelectorAll('.rec-chip').forEach((btn, i) => {
    btn.addEventListener('click', () => doSearch(recentSearches[i]));
  });
}
recClearBtn.addEventListener('click', () => {
  recentSearches = [];
  localStorage.removeItem('shodh_recent');
  renderRecent();
});

/* ══════════════════════════════════════
   SUGGESTIONS
══════════════════════════════════════ */
const QUICK = [
  'youtube','wikipedia','github','reddit','stackoverflow','chatgpt','amazon',
  'flipkart','netflix','spotify','instagram','facebook','twitter','linkedin',
  'google','openai','anthropic','figma','notion','slack','discord','airbnb',
  'booking','uber','swiggy','zomato','bbc news','techcrunch','the verge',
  'hacker news','product hunt','apple','microsoft','samsung','tesla','nasa',
  'imdb','goodreads','quora','medium','substack','dev.to','kaggle','arxiv',
];
function buildSugg(query, box) {
  if (!query.trim()) { closeSugg(box); return; }
  const ql = query.toLowerCase();
  const matches = QUICK.filter(s => s.includes(ql)).slice(0, 7);
  if (!matches.length) { closeSugg(box); return; }
  box.innerHTML = matches
    .map((m, i) => `<div class="sugg-item${i === suggIdx ? ' sel' : ''}" data-val="${escH(m)}">${hilite(m, query)}</div>`)
    .join('');
  box.querySelectorAll('.sugg-item').forEach(item => {
    item.addEventListener('mousedown', e => {
      e.preventDefault();
      const val = item.dataset.val;
      homeInput.value = val; resInput.value = val;
      closeSugg(box); doSearch(val);
    });
  });
  suggIdx = -1;
  box.classList.add('open');
}
function closeSugg(box) { box.classList.remove('open'); suggIdx = -1; }
function moveSugg(box, dir) {
  const items = box.querySelectorAll('.sugg-item');
  if (!items.length) return;
  items.forEach(i => i.classList.remove('sel'));
  suggIdx = (suggIdx + dir + items.length + 1) % (items.length + 1) - 1;
  if (suggIdx >= 0) {
    items[suggIdx].classList.add('sel');
    const v = items[suggIdx].dataset.val;
    homeInput.value = v; resInput.value = v;
  }
}

/* ══════════════════════════════════════
   PAGE NAVIGATION
══════════════════════════════════════ */
function showHome() {
  homePage.style.display    = 'flex';
  resultsPage.style.display = 'none';
  homeInput.value = '';
  homeClearBtn.style.display = 'none';
  closeSugg(homeSugg);
  renderRecent();
  homeInput.focus();
}
function showResults() {
  homePage.style.display    = 'none';
  resultsPage.style.display = 'block';
}
function showState(which) {
  loadingState.style.display    = which === 'loading'    ? 'block' : 'none';
  errorState.style.display      = which === 'error'      ? 'block' : 'none';
  noresultsState.style.display  = which === 'noresults'  ? 'block' : 'none';
  rgrid.style.display           = which === 'results'    ? 'grid'  : 'none';
}
rlogo.addEventListener('click', showHome);

/* ══════════════════════════════════════
   FILTER TABS
══════════════════════════════════════ */
ftabs.forEach(tab => {
  tab.addEventListener('click', () => {
    ftabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    currentFilter = tab.dataset.filter;
    if (currentQuery) doSearch(currentQuery, true);
  });
});

/* ══════════════════════════════════════
   SEARCH — calls your own server proxy
══════════════════════════════════════ */
async function doSearch(query, refilter = false) {
  if (!query.trim()) return;
  currentQuery = query.trim();
  if (!refilter) saveRecent(currentQuery);

  resInput.value = currentQuery;
  showResults();
  closeSugg(homeSugg);
  closeSugg(resSugg);
  showState('loading');
  loadingText.textContent = `Searching the web for "${currentQuery}"…`;
  rmeta.textContent = '';

  try {
    const res = await fetch('/api/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: currentQuery, filter: currentFilter }),
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);

    const results = data.results || [];
    if (!results.length) { showState('noresults'); rmeta.textContent = ''; return; }

    renderResults(results);

  } catch (err) {
    showState('error');
    errorMsg.textContent = err.message || 'Something went wrong. Please try again.';
    rmeta.textContent = '';
  }
}

/* ══════════════════════════════════════
   RENDER RESULTS
══════════════════════════════════════ */
function renderResults(results) {
  rmeta.textContent = `About ${results.length} result${results.length !== 1 ? 's' : ''}`;
  rgrid.innerHTML = '';
  results.forEach((site, i) => {
    const card = document.createElement('div');
    card.className = 'rcard';
    card.style.animationDelay = `${i * 0.045}s`;
    card.innerHTML = `
      <div class="ctop">
        <img class="cfav" src="${escH(getFavicon(site.url))}" alt="" loading="lazy" onerror="this.style.display='none'">
        <span class="cdomain">${escH(getDomain(site.url))}</span>
      </div>
      <a class="ctitle" href="${escH(site.url)}" target="_blank" rel="noopener noreferrer">
        ${hilite(site.title || '', currentQuery)}
      </a>
      <div class="curl">${escH(site.url)}</div>
      <div class="cdesc">${hilite(site.description || '', currentQuery)}</div>
      <div class="cfoot">
        <span class="cbadge">${escH(site.category || 'web')}</span>
        <a class="copenbtn" href="${escH(site.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>
      </div>
    `;
    rgrid.appendChild(card);
  });
  showState('results');
}

/* ══════════════════════════════════════
   LUCKY SEARCH
══════════════════════════════════════ */
async function luckySearch() {
  const q = homeInput.value.trim();
  if (!q) return;
  currentQuery = q;
  saveRecent(q);
  resInput.value = q;
  showResults();
  showState('loading');
  loadingText.textContent = `Finding the best result for "${q}"…`;
  rmeta.textContent = '';
  try {
    const res  = await fetch('/api/lucky', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q }),
    });
    const data = await res.json();
    if (data.url) window.open(data.url, '_blank');
    doSearch(q);
  } catch { doSearch(q); }
}

/* ══════════════════════════════════════
   VOICE SEARCH
══════════════════════════════════════ */
function startVoice(targetInput) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { alert('Voice search requires Chrome or Edge.'); return; }
  const r = new SR();
  r.lang = 'en-US'; r.interimResults = true;
  voiceOverlay.style.display = 'flex';
  vstatus.textContent = 'Listening…';
  r.onresult = e => {
    const t = e.results[0][0].transcript;
    vstatus.textContent = `"${t}"`;
    targetInput.value = t;
    if (e.results[0].isFinal) {
      setTimeout(() => { voiceOverlay.style.display = 'none'; doSearch(t); }, 500);
    }
  };
  r.onerror = () => { vstatus.textContent = 'Could not hear you.'; setTimeout(() => { voiceOverlay.style.display='none'; }, 1400); };
  r.onend   = () => { setTimeout(() => { voiceOverlay.style.display='none'; }, 400); };
  r.start();
}
document.getElementById('home-voice-btn').addEventListener('click', () => startVoice(homeInput));
document.getElementById('res-voice-btn').addEventListener('click',  () => startVoice(resInput));
vclose.addEventListener('click', () => { voiceOverlay.style.display = 'none'; });

/* ══════════════════════════════════════
   HOME INPUT EVENTS
══════════════════════════════════════ */
homeInput.addEventListener('input', () => {
  const v = homeInput.value;
  homeClearBtn.style.display = v ? 'flex' : 'none';
  buildSugg(v, homeSugg);
});
homeInput.addEventListener('keydown', e => {
  if (e.key === 'Enter')     { closeSugg(homeSugg); doSearch(homeInput.value); }
  if (e.key === 'Escape')    { homeInput.value=''; homeClearBtn.style.display='none'; closeSugg(homeSugg); }
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSugg(homeSugg, 1); }
  if (e.key === 'ArrowUp')   { e.preventDefault(); moveSugg(homeSugg, -1); }
});
homeInput.addEventListener('focus', () => { renderRecent(); if (homeInput.value) buildSugg(homeInput.value, homeSugg); });
homeInput.addEventListener('blur',  () => setTimeout(() => closeSugg(homeSugg), 150));
homeClearBtn.addEventListener('click', () => {
  homeInput.value = ''; homeClearBtn.style.display='none'; closeSugg(homeSugg); homeInput.focus();
});
document.getElementById('search-btn').addEventListener('click', () => doSearch(homeInput.value));
document.getElementById('lucky-btn').addEventListener('click',  luckySearch);
retryBtn.addEventListener('click', () => { if (currentQuery) doSearch(currentQuery); });

/* ══════════════════════════════════════
   RESULTS INPUT EVENTS
══════════════════════════════════════ */
resInput.addEventListener('input',   () => buildSugg(resInput.value, resSugg));
resInput.addEventListener('keydown', e => {
  if (e.key === 'Enter')     { closeSugg(resSugg); doSearch(resInput.value); }
  if (e.key === 'Escape')    { resInput.value = currentQuery; closeSugg(resSugg); }
  if (e.key === 'ArrowDown') { e.preventDefault(); moveSugg(resSugg, 1); }
  if (e.key === 'ArrowUp')   { e.preventDefault(); moveSugg(resSugg, -1); }
});
resInput.addEventListener('blur', () => setTimeout(() => closeSugg(resSugg), 150));

/* ══════════════════════════════════════
   KEYBOARD SHORTCUTS
══════════════════════════════════════ */
document.addEventListener('keydown', e => {
  if (e.key === '/' && document.activeElement !== homeInput && document.activeElement !== resInput && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    if (homePage.style.display !== 'none') homeInput.focus();
    else resInput.focus();
  }
  if (e.key === 'Escape') {
    if (voiceOverlay.style.display !== 'none') { voiceOverlay.style.display='none'; return; }
    if (resultsPage.style.display !== 'none' && document.activeElement !== resInput) showHome();
  }
});

/* ══════════════════════════════════════
   INIT
══════════════════════════════════════ */
initTheme();
showHome();
