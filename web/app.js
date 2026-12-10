// Murder Mystery Agent: the page. It never sees the killer; the case lives in a sealed token only the server can open.
// The visitor's API key stays in sessionStorage (this tab only) and goes out only to this site's /api/* functions.
import { DEMO, demoApi, unasked } from './demo.js?v=3';

const $ = (s, root = document) => root.querySelector(s);
const app = $('#app');
const KEY = 'mystery-agent:key';
const GAME = 'mystery-agent:game';
const DEFAULT_SETUP = { environment: 'A Victorian country manor', cast: 5, guesses: 3, questions: 15 };
const RANGES = { cast: [3, 8], guesses: [1, 5], questions: [5, 30] };
const GHOST_HEIGHTS = [172, 183, 165, 188, 169, 177, 160, 185];
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

const fresh = (setup = DEFAULT_SETUP, lamp = { x: 460, y: 190 }) => ({
  screen: 'setup', demo: false, setup: { ...setup }, token: null, case: null, guessesLeft: 0, questionsLeft: 0,
  cur: null, log: {}, visited: [], wrong: [], accusing: false, result: null, busy: null, note: null, error: null, lamp,
});
const saved = JSON.parse(sessionStorage.getItem(GAME) || 'null');
let S = saved && saved.screen === 'game' ? { ...fresh(), ...saved, busy: null, note: null, accusing: false } : fresh(saved?.setup);

const persist = () => sessionStorage.setItem(GAME, JSON.stringify({ ...S, busy: null, note: null, error: null }));
const apiKey = () => sessionStorage.getItem(KEY) || '';
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const dots = (n, total) => Array.from({ length: total }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
const suspect = (id) => S.case.suspects[id - 1];
const lastWord = (name) => name.trim().split(/\s+/).pop();

async function api(name, body, withKey = true) {
  if (S.demo) return demoApi(name, body, S);
  const headers = { 'content-type': 'application/json' };
  if (withKey) headers['x-anthropic-key'] = apiKey();
  const res = await fetch('/api/' + name, { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

/* ---------- The wall ---------- */
function ticks() {
  return '<div class="ticks">' + [160, 170, 180, 190].map((c) => `<i style="--c:${c}" data-l="${c} CM"></i>`).join('') + '</div><div class="floor"></div>';
}
function people() {
  if (S.screen !== 'game') return GHOST_HEIGHTS.slice(0, S.setup.cast).map((h, i) => ({ id: i + 1, h, label: '', ghost: true }));
  return S.case.suspects.map((s) => ({ id: s.id, h: s.heightCm, label: lastWord(s.name), name: s.name, role: s.publicRole }));
}
function sil(p, lit, fx) {
  const sel = S.cur === p.id;
  const cls = ['sil', p.ghost ? 'ghost' : '', sel ? 'sel' : '', S.cur && !sel ? 'back' : '', S.wrong.includes(p.id) ? 'out' : '',
    sel && fx?.t === 'select' && !reduceMotion ? 'step' : ''].join(' ');
  const inner = `<i class="hd"></i><i class="bd"></i><b class="plac"><em>${p.ghost ? '?' : p.id}</em><span>${esc(p.label)}</span></b>`;
  if (lit || p.ghost || S.result) return `<div class="${cls}" style="--h:${p.h}" ${lit ? '' : `data-id="${p.id}"`}>${inner}</div>`;
  const label = `Question ${p.name}, ${p.role}${S.wrong.includes(p.id) ? ' (cleared)' : ''}`;
  return `<button class="${cls}" style="--h:${p.h}" data-act="pick" data-id="${p.id}" aria-label="${esc(label)}" ${S.busy ? 'disabled' : ''}>${inner}</button>`;
}
function victimCard() {
  if (S.screen !== 'game') return '';
  return `<button class="victim" data-act="notes" aria-label="Case notes"><i class="pin"></i>
    <svg viewBox="0 0 120 50" aria-hidden="true"><circle cx="14" cy="22" r="8"/><path d="M22 23 L74 26 M40 24 L52 8 M44 25 L58 42 M74 26 L100 12 M74 26 L104 40"/></svg>
    <b>${esc(S.case.victim.name)}</b><small>The victim</small></button>`;
}
function wall(fx) {
  const list = people();
  const layer = (lit) => `<div class="layer ${lit ? 'litl' : 'base'}" ${lit ? 'aria-hidden="true"' : ''}>${ticks()}<div class="row" style="--n:${list.length}">${list.map((p) => sil(p, lit, fx)).join('')}</div></div>`;
  const end = S.result ? (S.result.correct ? 'won' : 'lost') : '';
  return `<div class="wall ${S.accusing ? 'acc' : ''} ${end}" id="wall" style="--lx:${S.lamp.x}px;--ly:${S.lamp.y}px">
    ${layer(false)}${layer(true)}${victimCard()}<svg class="strings" id="strings" aria-hidden="true"></svg><div class="lamp"></div></div>`;
}

/** At the end the lamp stops following the cursor and settles on the killer. */
function lockLampOnKiller() {
  const w = $('#wall'), hd = $(`.layer.base [data-id="${S.result.reveal.id}"] .hd`);
  if (!w || !hd) return;
  const box = w.getBoundingClientRect(), r = hd.getBoundingClientRect();
  setLamp(r.left + r.width / 2 - box.left, r.top + r.height - box.top + 40);
}

/** A red string from the victim's pin to the head of everyone you've questioned. */
function drawStrings(fx) {
  const svg = $('#strings'), w = $('#wall'), pin = $('.victim .pin');
  if (!svg || !w || !pin) return;
  const box = w.getBoundingClientRect(), p = pin.getBoundingClientRect();
  const px = p.left + p.width / 2 - box.left, py = p.top + p.height / 2 - box.top;
  svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
  svg.innerHTML = S.visited.map((id) => {
    const hd = $(`.layer.base [data-id="${id}"] .hd`);
    if (!hd) return '';
    const r = hd.getBoundingClientRect();
    const cls = ['string', fx?.t === 'select' && fx.id === id && !reduceMotion ? 'draw' : '', S.wrong.includes(id) ? 'cut' : '',
      S.result?.correct && S.result.reveal.id === id ? 'hot' : ''].join(' ');
    return `<path class="${cls}" pathLength="1" d="M${px.toFixed(1)} ${py.toFixed(1)} L${(r.left + r.width / 2 - box.left).toFixed(1)} ${(r.top + r.height / 2 - box.top).toFixed(1)}"/>`;
  }).join('');
}

/* ---------- Screens ---------- */
function setupScreen() {
  const s = S.setup;
  const num = (name, label) => `<div class="field"><label for="f-${name}">${label}</label><input id="f-${name}" name="${name}" type="number" inputmode="numeric" min="${RANGES[name][0]}" max="${RANGES[name][1]}" value="${s[name]}" required></div>`;
  return `<header class="top"><span><b>Murder Mystery Agent</b> · every suspect is played by Claude</span></header>${wall()}
  <section class="slate">
    <div class="who"><small>New case</small><h2>Who's in the lineup?</h2><p>Set the scene. Claude writes the crime, the clues and every suspect.</p></div>
    <form class="intake" id="setup" autocomplete="off">
      <div class="field"><label for="f-key">Your Anthropic API key</label><input id="f-key" name="key" type="password" value="${esc(apiKey())}" placeholder="sk-ant-…" required>
        <p class="hint">It stays in this tab and only goes to this site's game functions, which pass it to Anthropic and keep nothing. A whole game costs a cent or two on Claude Haiku 5.5.
        <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener">Get a key</a>${apiKey() ? ' · <button type="button" data-act="forget">Forget my key</button>' : ''}</p></div>
      <div class="field"><label for="f-env">The setting</label><input id="f-env" name="environment" maxlength="120" value="${esc(s.environment)}" placeholder="A snowed-in mountain lodge" required></div>
      <div class="nums">${num('cast', 'Suspects')}${num('guesses', 'Guesses')}${num('questions', 'Questions')}</div>
      ${S.error ? `<p class="err" role="alert">${esc(S.error)}</p>` : ''}
      <div><button class="go">Open the case</button></div>
      <div class="field"><p class="hint">No key yet? <button type="button" data-act="demo">Play the demo case</button>. It's a ready-made case with scripted answers, free and instant.</p></div>
    </form>
  </section>`;
}

function loadingScreen() {
  return `<header class="top"><span><b>Murder Mystery Agent</b> · ${esc(S.setup.environment)}</span></header>${wall()}
  <section class="slate"><div class="who"><small>Watson is on his way</small><h2>Building the case</h2><p><span id="elapsed">0s</span></p></div>
    <div><div class="lines"><div class="l small"><span>Claude</span><p>Writing ${S.setup.cast} suspects, their secrets and alibis, the crime scene and the clues that give the killer away. This takes up to half a minute.</p></div></div></div></section>`;
}

const label = (m) => (m.from === 'you' ? 'You' : m.from === 'sherlock' ? 'Holmes' : suspect(S.cur).name);

function gameScreen(fx) {
  const c = S.case;
  const top = `<header class="top"><span>${S.demo ? '<em class="tag">Demo</em>' : ''}<b>${esc(c.victim.name)}</b> · ${esc(c.location)} · ${esc(c.timeOfDeath)}</span>
    <span class="meters"><span>Guesses<span class="pips">${dots(S.guessesLeft, S.setup.guesses)}</span></span>
    <span>Questions<span class="count">${S.questionsLeft}</span><span class="bars">${dots(S.questionsLeft, S.setup.questions)}</span></span>
    <button class="textbtn ${fx?.t === 'confirm-new' ? 'warn' : ''}" data-act="${fx?.t === 'confirm-new' ? 'new' : 'confirm-new'}">${fx?.t === 'confirm-new' ? 'Drop this case?' : 'New case'}</button></span></header>`;
  let who, body;
  if (S.result) {
    const k = suspect(S.result.reveal.id);
    who = `<div class="who verdict ${S.result.correct ? 'won' : 'lost'}"><small>${S.result.correct ? 'The lamp found them' : 'Out of guesses'}</small><h2>${S.result.correct ? 'Case closed' : 'Unsolved'}</h2>
      <p>It was ${esc(k.name)}.</p><small class="role">${esc(k.publicRole)}</small><button class="go sod" data-act="new">${S.demo ? 'Play a real case' : 'New case'}</button></div>`;
    body = `<div class="truth"><span class="kicker">The truth</span><p>${esc(S.result.reveal.solution)}</p></div>`;
  } else if (S.accusing) {
    who = `<div class="who"><small>The lamp is red</small><h2>Click the killer</h2><p>${S.guessesLeft} guess${S.guessesLeft === 1 ? '' : 'es'} left.</p><button class="go ghost" data-act="mode">Cancel</button></div>`;
    body = `<div>${note()}</div>`;
  } else if (S.cur) {
    const s = suspect(S.cur), log = S.log[S.cur] || [], shown = log.slice(-4);
    const lines = shown.map((m, i) => `<div class="l ${m.from === 'suspect' ? '' : 'y'} ${i < shown.length - 2 ? 'old' : ''}"><span>${esc(label(m))}</span><p>${esc(m.text)}</p></div>`).join('');
    const wait = S.busy ? `<div class="l wait" aria-live="polite"><span>${S.busy === 'holmes' ? 'Holmes' : esc(s.name)}</span><p><i></i><i></i><i></i></p></div>` : '';
    const out = S.questionsLeft <= 0;
    who = `<div class="who"><small>Now questioning</small><h2>${esc(s.name)}</h2><p>${esc(s.publicRole)}</p><button class="go" data-act="mode" ${S.busy ? 'disabled' : ''}>Name the killer</button></div>`;
    body = `<div><div class="lines">${lines}${wait}</div>${note()}
      ${out ? '<div class="note">No questions left. Name the killer.</div>'
        : S.demo ? demoAsk(log)
        : `<form class="ask" id="ask"><input name="q" maxlength="500" placeholder="Ask in your own words…" autocomplete="off" aria-label="Your question" ${S.busy || !log.length ? 'disabled' : ''}>
           <button class="a" ${S.busy || !log.length ? 'disabled' : ''}>Ask ↵</button><button class="s" type="button" data-act="holmes" ${S.busy || !log.length ? 'disabled' : ''}>Holmes asks</button></form>`}</div>`;
  } else {
    who = `<div class="who"><small>The case</small><h2>Who do you want to question?</h2><p>Sweep the lamp. Click a suspect.</p></div>`;
    body = `<div><div class="lines"><div class="l"><span>Watson</span><p>${esc(c.watson)}</p></div>
      <div class="l small"><span>Clues</span><p>${esc(c.clues)}</p></div></div>${note()}</div>`;
  }
  return `${top}${wall(fx)}<section class="slate">${who}${body}</section>`;
}
/** The demo can't answer anything, so it offers its prepared questions instead of a text box. */
function demoAsk(log) {
  const left = unasked(S.cur, log), off = S.busy || !log.length ? 'disabled' : '';
  if (!left.length) return '<div class="note">That\'s all they\'ll say in the demo. Try someone else, or name the killer.</div>';
  return `<div class="ask">${left.map((q) => `<button class="q" data-act="demo-q" data-q="${esc(q)}" ${off}>${esc(q)}</button>`).join('')}
    <button class="s" type="button" data-act="holmes" ${off}>Holmes asks</button></div>
    <p class="hint demo-hint">In a real game you ask anything, in your own words.</p>`;
}
const note = () => (S.note ? `<div class="note" role="alert">${esc(S.note)}</div>` : '');

/* ---------- Render and wire ---------- */
let sweep = 0, elapsedTimer = 0;
function render(fx) {
  cancelAnimationFrame(sweep); clearInterval(elapsedTimer);
  app.innerHTML = S.screen === 'game' ? gameScreen(fx) : S.screen === 'loading' ? loadingScreen() : setupScreen();
  if (S.result) lockLampOnKiller(); else wireLamp();
  if (S.screen === 'game') {
    if (fx?.t === 'select') {
      drawStrings(null);
      setTimeout(() => drawStrings(fx), reduceMotion ? 0 : 420);
    } else drawStrings(fx);
  }
  if (S.screen === 'loading') startLoading();
  if (fx?.focus) $('#ask input')?.focus();
  persist();
}

function setLamp(x, y) {
  S.lamp = { x: Math.round(x), y: Math.round(y) };
  const w = $('#wall');
  if (w) { w.style.setProperty('--lx', S.lamp.x + 'px'); w.style.setProperty('--ly', S.lamp.y + 'px'); }
}
function wireLamp() {
  const w = $('#wall');
  if (!w || S.screen === 'loading') return;
  const move = (e) => { const r = w.getBoundingClientRect(), p = e.touches ? e.touches[0] : e; setLamp(p.clientX - r.left, p.clientY - r.top); };
  w.addEventListener('pointermove', move);
  w.addEventListener('touchstart', move, { passive: true });
}
function startLoading() {
  const t0 = performance.now(), w = $('#wall');
  const tick = (t) => {
    const k = (t - t0) / 1000, box = w.getBoundingClientRect();
    if (!reduceMotion) setLamp(box.width / 2 + Math.sin(k * 0.9) * box.width * 0.36, box.height * 0.45 + Math.cos(k * 1.4) * box.height * 0.18);
    sweep = requestAnimationFrame(tick);
  };
  sweep = requestAnimationFrame(tick);
  elapsedTimer = setInterval(() => { const e = $('#elapsed'); if (e) e.textContent = Math.round((performance.now() - t0) / 1000) + 's'; }, 1000);
}

/* ---------- Actions ---------- */
async function openCase(form) {
  const f = new FormData(form);
  const clamp = (name) => Math.min(RANGES[name][1], Math.max(RANGES[name][0], Math.round(Number(f.get(name)) || DEFAULT_SETUP[name])));
  sessionStorage.setItem(KEY, String(f.get('key')).trim());
  S.setup = { environment: String(f.get('environment')).trim() || DEFAULT_SETUP.environment, cast: clamp('cast'), guesses: clamp('guesses'), questions: clamp('questions') };
  S.error = null; S.screen = 'loading'; render();
  try {
    const r = await api('new-case', { environment: S.setup.environment, cast: S.setup.cast, guesses: S.setup.guesses });
    S = { ...fresh(S.setup, S.lamp), screen: 'game', token: r.token, case: r.case, guessesLeft: r.guessesLeft, questionsLeft: S.setup.questions };
    render();
  } catch (e) {
    S.screen = 'setup'; S.error = e.message; render();
  }
}

async function select(id) {
  if (S.accusing) return accuse(id);
  S.cur = id; S.note = null;
  if (!S.visited.includes(id)) S.visited.push(id);
  const needsGreeting = !S.log[id]?.length;
  if (needsGreeting) S.busy = 'suspect';
  render({ t: 'select', id });
  if (!needsGreeting) return;
  try {
    const r = await api('ask', { token: S.token, suspectId: id, history: [] });
    S.log[id] = [{ from: 'suspect', text: r.reply }];
  } catch (e) { S.note = e.message; }
  S.busy = null;
  render({ focus: S.cur === id });
}

async function ask(question, from) {
  const id = S.cur, history = S.log[id];
  S.note = null;
  try {
    if (from === 'sherlock') {
      S.busy = 'holmes'; render();
      question = (await api('question', { token: S.token, suspectId: id, history })).question;
    }
    S.log[id] = [...history, { from, text: question }];
    S.busy = 'suspect'; render();
    const r = await api('ask', { token: S.token, suspectId: id, history, question });
    S.log[id] = [...S.log[id], { from: 'suspect', text: r.reply }];
    S.questionsLeft -= 1;
  } catch (e) {
    S.log[id] = history;
    S.note = e.message;
  }
  S.busy = null;
  render({ focus: true });
}

async function accuse(id) {
  if (S.wrong.includes(id)) { S.note = `${suspect(id).name} is already cleared.`; return render(); }
  S.busy = 'accuse'; S.note = null; render();
  try {
    const r = await api('accuse', { token: S.token, suspectId: id }, false);
    S.token = r.token; S.guessesLeft = r.guessesLeft; S.accusing = false;
    if (!r.correct) { S.wrong.push(id); S.note = `Not ${suspect(id).name}. ${r.guessesLeft} guess${r.guessesLeft === 1 ? '' : 'es'} left.`; }
    if (r.over) {
      S.result = { correct: r.correct, reveal: r.reveal };
      S.cur = r.reveal.id;
      if (!S.visited.includes(r.reveal.id)) S.visited.push(r.reveal.id);
    }
  } catch (e) { S.note = e.message; }
  S.busy = null;
  render();
}

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const act = el.dataset.act, id = Number(el.dataset.id);
  if (S.busy && act !== 'forget') return;
  if (act === 'pick') select(id);
  else if (act === 'holmes') ask(null, 'sherlock');
  else if (act === 'mode') { S.accusing = !S.accusing; S.note = null; render(); }
  else if (act === 'notes') { S.cur = null; S.accusing = false; render(); }
  else if (act === 'confirm-new') { render({ t: 'confirm-new' }); setTimeout(() => $('[data-act="new"].textbtn') && render(), 3000); }
  else if (act === 'demo') { S = { ...fresh(S.setup, S.lamp), demo: true, screen: 'game', setup: { ...DEMO.setup }, token: 'demo', case: DEMO.case, guessesLeft: DEMO.setup.guesses, questionsLeft: DEMO.setup.questions }; render(); }
  else if (act === 'demo-q') ask(el.dataset.q, 'you');
  else if (act === 'new') { S = fresh(S.demo ? DEFAULT_SETUP : S.setup, S.lamp); render(); }
  else if (act === 'forget') { sessionStorage.removeItem(KEY); render(); }
});
app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (S.busy) return;
  if (e.target.id === 'setup') openCase(e.target);
  if (e.target.id === 'ask') { const q = e.target.q.value.trim(); if (q) ask(q, 'you'); }
});
app.addEventListener('input', (e) => {
  if (e.target.name !== 'cast' || S.screen !== 'setup') return;
  const n = Number(e.target.value);
  if (Number.isInteger(n) && n >= RANGES.cast[0] && n <= RANGES.cast[1] && n !== S.setup.cast) {
    S.setup.cast = n;
    $('#wall').outerHTML = wall();
    wireLamp();
  }
});
addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.accusing) { S.accusing = false; render(); } });
let resizeFrame = 0;
addEventListener('resize', () => { cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(() => drawStrings(null)); });
document.fonts.ready.then(() => drawStrings(null));

render();
