// Componenti condivisi: immagini, finestre, lista della spesa, timer, modalità cucina
import * as store from './store.js';
import * as db from './db.js';
import { esc, uid, fmtQty, toast, now, dialogFocus, minToText, thumbFace, recipeTint, miniTile } from './utils.js';
import { parseIngredient, formatIngredient, findTimes, isGroupHeader } from './parser.js';
import { tokens, ingredientName, prepareHave, findHave, aisleOf } from './match.js';
import { isConfigured, downloadDataUrl } from './github.js';
import { ic } from './icons.js';

// ===== Immagini =====
const imgCache = new Map();

/** Attributi <img> per una foto: URL esterno oppure foto salvata su GitHub ("gh:percorso"). */
export function imgTag(src, alt = '') {
  if (!src) return '';
  if (src.startsWith('gh:')) return `<img data-gh="${esc(src.slice(3))}" alt="${esc(alt)}">`;
  return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`;
}

/** Carica nelle <img data-gh> le foto salvate localmente o su GitHub. */
export function hydrateImages(root) {
  root.querySelectorAll('img[data-gh]').forEach(async (img) => {
    const path = img.dataset.gh;
    try {
      let url = imgCache.get(path) || (await db.get('img:' + path));
      if (!url && isConfigured()) { url = await downloadDataUrl(path); await db.set('img:' + path, url); }
      if (url) { imgCache.set(path, url); img.src = url; } else img.remove();
    } catch { img.remove(); }
  });
}

/** Ridimensiona una foto scelta dall'utente e la salva (verrà caricata su GitHub alla prossima sincronizzazione). */
export async function storePhoto(file) {
  const bmp = await createImageBitmap(file);
  const max = 1200;
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.8);
  const path = `images/${uid()}.jpg`;
  await db.set('img:' + path, dataUrl);
  imgCache.set(path, dataUrl);
  store.state.meta.pendingImages = [...(store.state.meta.pendingImages || []), path];
  await store.saveMeta();
  return 'gh:' + path;
}

export function thumb(r, cls = 'thumb') {
  return `<div class="${cls} ${recipeTint(r)}">${thumbFace(r)}${imgTag(r.image)}</div>`;
}

// ===== Finestre =====
export function openModal(html, { onClose } = {}) {
  const root = document.getElementById('modal-root');
  root.innerHTML = `<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = root.firstElementChild;
  const title = back.querySelector('h2');
  if (title) { title.id = 'modal-title'; back.firstElementChild.setAttribute('aria-labelledby', 'modal-title'); }
  let release = null;
  const close = () => { if (!release) return; release(); release = null; root.innerHTML = ''; onClose && onClose(); };
  release = dialogFocus(back.firstElementChild, { onEscape: close });
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  return { el: back.firstElementChild, close };
}

/** Finestra per scegliere una ricetta (o scrivere un piatto libero). */
export function pickRecipe(title = 'Scegli una ricetta', { allowFree = true, inWeek = new Set() } = {}) {
  return new Promise((resolve) => {
    let result = null;
    // Le più cucinate prima, poi in ordine alfabetico
    const recipes = store.list('recipes').sort((a, b) => (b.cookedCount || 0) - (a.cookedCount || 0) || a.title.localeCompare(b.title, 'it'));
    const m = openModal(`
      <header><h2>${esc(title)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <div class="mbody">
        <div class="search"><input type="search" id="pick-q" placeholder="Cerca${allowFree ? ' o scrivi un piatto' : ' una ricetta'}" aria-label="Cerca ricetta${allowFree ? ' o scrivi un piatto' : ''}" autocomplete="off" enterkeyhint="done"></div>
        ${allowFree ? '<p class="small muted pick-tip">Invio sceglie la prima ricetta; se non ce ne sono, usa quello che hai scritto.</p>' : ''}
        <ul class="pick-list" id="pick-list"></ul>
      </div>
      <footer><button class="btn" data-act="random">${ic('dice')}A caso</button><span class="grow"></span><button class="btn" data-close>Annulla</button></footer>`,
    { onClose: () => resolve(result) });
    const q = m.el.querySelector('#pick-q');
    const listEl = m.el.querySelector('#pick-list');
    const meta = (r) => {
      const t = r.totalTime || ((r.prepTime || 0) + (r.cookTime || 0));
      return [r.category, t ? minToText(t) : '', r.lastCooked ? `ultima volta ${new Date(r.lastCooked).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}` : ''].filter(Boolean).join(' · ');
    };
    let found = [];
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      found = recipes.filter((r) => !s || r.title.toLowerCase().includes(s)).slice(0, 40);
      listEl.innerHTML = found.map((r) => `<li><button data-id="${r.id}">${miniTile(r)}<span class="pick-t">${esc(r.title)}${inWeek.has(r.id) ? ' <span class="chip sm">già in settimana</span>' : ''}<span class="small muted">${esc(meta(r))}</span></span></button></li>`).join('') +
        (allowFree && s ? `<li><button data-free="1">${ic('pencil')}Scrivi solo “${esc(q.value.trim())}”<span class="small muted">senza collegare una ricetta</span></button></li>` : '') +
        (!found.length && !s ? '<li class="muted small">Nessuna ricetta salvata.</li>' : '') +
        (!found.length && s && !allowFree ? '<li class="muted small">Nessuna ricetta con questo nome.</li>' : '');
    };
    draw();
    q.addEventListener('input', draw);
    q.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const s = q.value.trim();
      if (found.length && !(e.shiftKey && allowFree && s)) { result = { recipe: found[0] }; m.close(); }
      else if (allowFree && s) { result = { free: s }; m.close(); }
    });
    setTimeout(() => q.focus(), 50);
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.id) { result = { recipe: store.get('recipes', b.dataset.id) }; m.close(); }
      else if (b.dataset.free) { result = { free: q.value.trim() }; m.close(); }
      else if (b.dataset.act === 'random' && recipes.length) { result = { recipe: recipes[Math.floor(Math.random() * recipes.length)] }; m.close(); }
    });
  });
}

// ===== Lista della spesa =====
const UNIT_NORM = {
  g: ['g', 1], gr: ['g', 1], grammi: ['g', 1], grammo: ['g', 1], kg: ['g', 1000], hg: ['g', 100], etti: ['g', 100], etto: ['g', 100], mg: ['g', 0.001],
  ml: ['ml', 1], cl: ['ml', 10], dl: ['ml', 100], l: ['ml', 1000], lt: ['ml', 1000], litri: ['ml', 1000], litro: ['ml', 1000],
  cucchiaio: ['cucchiai', 1], cucchiai: ['cucchiai', 1], cucchiaino: ['cucchiaini', 1], cucchiaini: ['cucchiaini', 1],
  spicchio: ['spicchi', 1], spicchi: ['spicchi', 1], fetta: ['fette', 1], fette: ['fette', 1],
};
export function normUnit(u) {
  const k = (u || '').toLowerCase().replace(/\.$/, '');
  return UNIT_NORM[k] || [k, 1];
}

export function shoppingText(it) {
  let q = '';
  if (it.qty != null) {
    let v = it.qty, u = it.unit || '';
    if (u === 'g' && v >= 1000) { v /= 1000; u = 'kg'; }
    if (u === 'ml' && v >= 1000) { v /= 1000; u = 'l'; }
    q = `${fmtQty(v)}${u ? ' ' + u : ''} `;
  }
  return `${q}${it.name}${it.extra ? ` (+ ${it.extra})` : ''}`;
}

/**
 * Aggiunge righe di ingredienti alla lista della spesa, sommando le quantità dello stesso prodotto.
 * Salta gli ingredienti "sempre in casa" e, se richiesto, quelli già in dispensa.
 */
export function addToShopping(lines, { recipe = null, factor = 1, skipPantry = true } = {}) {
  const S = prepareHave(store.state.data.prefs.staples.map((name) => ({ name })));
  const H = skipPantry ? prepareHave(store.list('pantry')) : [];
  const items = store.list('shopping');
  const touched = [];
  let added = 0, skipped = 0;
  for (const line of lines) {
    const p = parseIngredient(line);
    if (p.header || !p.raw) continue;
    const name = ingredientName(p) || p.raw;
    const tok = tokens(name);
    if (recipe && tok.length && (findHave(tok, S) || findHave(tok, H))) { skipped++; continue; }
    const key = tok.join(' ');
    const [unit, mult] = normUnit(p.unit);
    const qty = p.qty != null ? p.qty * mult * factor : null;
    const ex = key && items.find((i) => !i.checked && i.key === key);
    if (ex) {
      if (qty != null && ex.qty != null && ex.unit === unit) ex.qty += qty;
      else if (qty != null) ex.extra = [ex.extra, `${fmtQty(qty)} ${unit}`.trim()].filter(Boolean).join(' + ');
      if (recipe && !(ex.recipes || []).includes(recipe.title)) ex.recipes = [...(ex.recipes || []), recipe.title];
      touched.push(ex);
    } else {
      const it = { name, qty, unit: qty != null ? unit : '', key, aisle: aisleOf(name), checked: false, recipes: recipe ? [recipe.title] : [] };
      items.push(it);
      touched.push(it);
    }
    added++;
  }
  if (touched.length) store.upsertMany('shopping', touched);
  return { added, skipped };
}

/**
 * Aggiunge alla spesa prodotti già calcolati ({ name, key, qty, unit, extra }), sommandoli a quelli presenti.
 * `label` compare sotto il prodotto ("per …").
 */
export function addShoppingItems(list, label = '') {
  const items = store.list('shopping');
  const touched = [];
  for (const n of list) {
    const ex = n.key && items.find((i) => !i.checked && i.key === n.key);
    if (ex) {
      if (n.qty != null && ex.qty != null && ex.unit === n.unit) ex.qty += n.qty;
      else if (n.qty != null) ex.extra = [ex.extra, `${fmtQty(n.qty)} ${n.unit}`.trim()].filter(Boolean).join(' + ');
      if (n.extra) ex.extra = [ex.extra, n.extra].filter(Boolean).join(' + ');
      if (label && !(ex.recipes || []).includes(label)) ex.recipes = [...(ex.recipes || []), label];
      if (!touched.includes(ex)) touched.push(ex);
    } else {
      const it = { name: n.name, qty: n.qty, unit: n.qty != null ? n.unit : '', key: n.key, aisle: aisleOf(n.name), checked: false, recipes: label ? [label] : [] };
      if (n.extra) it.extra = n.extra;
      items.push(it);
      touched.push(it);
    }
  }
  if (touched.length) store.upsertMany('shopping', touched);
  return touched.length;
}

// ===== Timer =====
const timers = [];
let tick = null;
let audioCtx = null;

function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(audioCtx.destination);
      g.gain.setValueAtTime(0.0001, t + i * 0.35); g.gain.exponentialRampToValueAtTime(0.4, t + i * 0.35 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.35 + 0.25);
      o.start(t + i * 0.35); o.stop(t + i * 0.35 + 0.3);
    }
  } catch {}
  if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
}

function fmtClock(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}

// I timer sopravvivono a un ricaricamento della pagina: salviamo l'ora di fine
const TIMERS_KEY = 'timers';
function saveTimers() {
  try { localStorage.setItem(TIMERS_KEY, JSON.stringify(timers.map(({ id, key, label, end, seconds }) => ({ id, key, label, end, seconds })))); } catch {}
}
const timerKey = (seconds, label) => `${seconds}|${label}`;

function drawTimers() {
  const el = document.getElementById('timers');
  el.innerHTML = timers.map((t) => {
    const left = (t.end - now()) / 1000;
    return `<div class="timer ${t.ringing ? 'ring' : ''} ${t.flash ? 'flash' : ''}" data-id="${t.id}" role="timer">
      <div class="timer-txt"><b class="timer-time">${t.ringing ? 'Tempo scaduto' : fmtClock(left)}</b><span class="timer-lab">${esc(t.label)}</span></div>
      ${t.ringing ? '' : '<button data-t="add" aria-label="Aggiungi un minuto">+1′</button>'}
      <button data-t="x" aria-label="${t.ringing ? 'Ferma la suoneria' : 'Annulla il timer'}">${t.ringing ? 'Ferma' : ic('x')}</button></div>`;
  }).join('');
  // Le durate nel testo mostrano il conto alla rovescia del loro timer
  document.querySelectorAll('.timer-link').forEach((b) => {
    const t = timers.find((x) => x.key === timerKey(+b.dataset.timer, b.dataset.label));
    b.classList.toggle('running', !!t);
    if (t) b.dataset.left = t.ringing ? 'scaduto' : fmtClock((t.end - now()) / 1000);
    else delete b.dataset.left;
  });
}

function ring(t) {
  t.ringing = true;
  beep();
  t.ringInt = setInterval(beep, 4000);
  // Annuncio per chi usa lo screen reader
  const live = document.getElementById('timer-announce');
  if (live) live.textContent = `Tempo scaduto: ${t.label}`;
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('Timer finito', { body: t.label, icon: 'icons/icon-192.png' }); } catch {}
  }
}

function loop() {
  for (const t of timers) if (!t.ringing && now() >= t.end) ring(t);
  drawTimers();
  if (!timers.length) { clearInterval(tick); tick = null; }
}

export function startTimer(seconds, label) {
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
  const key = timerKey(seconds, label);
  const same = timers.find((t) => t.key === key && !t.ringing);
  if (same) {
    // Un secondo tocco non crea un timer doppio: evidenzia quello che sta già correndo
    same.flash = true;
    setTimeout(() => { same.flash = false; drawTimers(); }, 900);
    drawTimers();
    return;
  }
  timers.push({ id: uid(), key, label, seconds, end: now() + seconds * 1000, ringing: false });
  saveTimers();
  if (!tick) tick = setInterval(loop, 500);
  loop();
}

/** Ripristina i timer salvati (dopo un ricaricamento o se il sistema ha chiuso l'app). */
function restoreTimers() {
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(TIMERS_KEY) || '[]'); } catch {}
  // Quelli scaduti da più di un'ora non servono più
  for (const t of saved) if (t && t.end > now() - 3600e3) timers.push({ ...t, ringing: false });
  if (timers.length) { saveTimers(); tick = setInterval(loop, 500); setTimeout(loop, 0); }
}
restoreTimers();

document.addEventListener('click', (e) => {
  const b = e.target.closest('#timers button');
  if (!b) return;
  const id = b.closest('.timer').dataset.id;
  const i = timers.findIndex((t) => t.id === id);
  if (i < 0) return;
  if (b.dataset.t === 'add') timers[i].end += 60000;
  else {
    const [t] = timers.splice(i, 1);
    clearInterval(t.ringInt);
    // Annullare un timer che corre si può ancora disfare (mani bagnate, tocco sbagliato)
    if (!t.ringing) {
      toast(`Timer annullato: ${t.label}`, 6000, { label: 'Annulla', fn: () => {
        timers.push({ ...t, ringInt: null }); saveTimers(); if (!tick) tick = setInterval(loop, 500); loop();
      } });
    }
  }
  saveTimers();
  loop();
});

/** Etichetta del timer: il passaggio e l'inizio della frase che contiene la durata ("Passo 2 · Cuoci gli spaghetti"). */
const STOP = /^(a|al|allo|alla|ai|agli|alle|in|nel|nella|il|lo|la|i|gli|le|l|di|del|della|da|dal|per|con|e|ed|un|uno|una|poi|quindi)$/i;
function timerLabel(text, index, stepNo) {
  const sentence = text.slice(0, index).split(/[.;!?]\s+/).pop();
  const words = sentence.replace(/[(),:]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4);
  while (words.length && STOP.test(words[words.length - 1].replace(/[’']$/, ''))) words.pop();
  const head = stepNo ? `Passo ${stepNo}` : 'Timer';
  return words.length ? `${head} · ${words.join(' ')}` : head;
}

/** Testo di un passaggio con le durate trasformate in pulsanti timer. */
export function stepHTML(text, stepNo) {
  const times = findTimes(text);
  if (!times.length) return esc(text);
  let out = '', pos = 0;
  for (const t of times) {
    out += esc(text.slice(pos, t.index));
    out += `<button class="timer-link" data-timer="${t.seconds}" data-label="${esc(timerLabel(text, t.index, stepNo))}" aria-label="Avvia un timer di ${esc(t.text)}">${ic('clock')}${esc(t.text)}</button>`;
    pos = t.index + t.length;
  }
  return out + esc(text.slice(pos));
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-timer]');
  if (!b) return;
  e.stopPropagation();
  startTimer(+b.dataset.timer, b.dataset.label || 'Timer');
});

// ===== Modalità cucina =====
let wakeLock = null;
/** Tiene lo schermo acceso; restituisce false se il dispositivo non lo permette. */
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); return true; }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    return !on ? true : false;
  } catch { return false; }
}

const COOK_KEY = 'cook-step';
const COOK_HINT = 'cook-hint-seen';

export function cookMode(r, factor = 1, { ticked = new Set(), onClose } = {}) {
  const steps = r.steps.filter((s) => s.trim());
  // Numerazione dei soli passaggi, senza contare i titoli di sezione
  const stepNo = [];
  let nSteps = 0;
  for (const s of steps) stepNo.push(isGroupHeader(s) ? 0 : ++nSteps);
  // Riprende dal passaggio a cui eri rimasto (stessa ricetta, nelle ultime 6 ore)
  let i = 0;
  try {
    const saved = JSON.parse(sessionStorage.getItem(COOK_KEY) || localStorage.getItem(COOK_KEY) || 'null');
    if (saved && saved.id === r.id && Date.now() - saved.at < 6 * 3600e3 && saved.i < steps.length) i = saved.i;
  } catch {}
  const resumed = i > 0;
  let moved = false;
  let showIngs = false;
  const opener = document.activeElement;
  const el = document.createElement('div');
  el.className = 'cook';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `Modalità cucina: ${r.title}`);
  document.body.appendChild(el);
  let awake = true;
  keepAwake(true).then((ok) => { awake = ok; if (!ok && el.isConnected) draw(); });
  const onVis = () => { if (document.visibilityState === 'visible' && el.isConnected) keepAwake(true); };
  document.addEventListener('visibilitychange', onVis);

  // Il tasto Indietro del telefono chiude la modalità cucina invece di uscire dalla ricetta
  history.pushState({ cook: r.id }, '', location.href);
  let ownEntry = true;
  const onPop = () => { ownEntry = false; close(); };
  window.addEventListener('popstate', onPop);

  const ings = r.ingredients.map(parseIngredient);
  const ingToks = ings.map((p) => (p.header ? [] : tokens(ingredientName(p))));
  const stepIngs = (text) => {
    const st = tokens(text);
    return ings.map((p, k) => k).filter((k) => ingToks[k].length && ingToks[k].some((t) => st.includes(t)));
  };
  const save = () => {
    const v = JSON.stringify({ id: r.id, i, at: Date.now() });
    try { sessionStorage.setItem(COOK_KEY, v); localStorage.setItem(COOK_KEY, v); } catch {}
  };
  const ingList = (idx, cls) => `<ul class="${cls}">${idx.map((k) => ings[k].header
    ? `<li class="h">${esc(ings[k].name)}</li>`
    : `<li><label><input type="checkbox" data-ing="${k}" ${ticked.has(k) ? 'checked' : ''}><span>${esc(formatIngredient(ings[k], factor))}</span></label></li>`).join('')}</ul>`;
  const allIdx = ings.map((p, k) => k);

  const draw = (focusNext = false) => {
    const last = i >= steps.length;
    const header = !last && isGroupHeader(steps[i]);
    const here = !last && !header ? stepIngs(steps[i]) : [];
    const hint = !localStorage.getItem(COOK_HINT);
    const pct = steps.length ? Math.min(100, (Math.min(i + 1, steps.length) / steps.length) * 100) : 100;
    el.innerHTML = `
      <div class="cook-top">
        <button class="btn icon" data-c="close" aria-label="Chiudi la modalità cucina">${ic('x')}</button>
        <div class="t">${esc(r.title)}</div>
        <button class="btn cook-ings-btn ${showIngs ? 'on' : ''}" data-c="ings" aria-expanded="${showIngs}">${ic('list')}Ingredienti</button>
      </div>
      <div class="cook-progress" role="progressbar" aria-label="Avanzamento" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${Math.min(i + 1, steps.length)}"><div style="width:${pct}%"></div></div>
      <div class="cook-main ${showIngs ? 'with-ings' : ''}">
        <div class="cook-body" aria-live="polite">
          ${last ? `<div class="center"><div class="cook-done">${ic('check-circle')}</div><h1>Buon appetito!</h1>
              <p class="muted">Vuoi segnare la ricetta come cucinata?</p>
              <div class="row" style="justify-content:center"><button class="btn primary" data-c="cooked">${ic('check')}Sì, l'ho cucinata</button><button class="btn" data-c="close">Chiudi</button></div></div>`
          : header ? `<div class="cook-step-n">Sezione</div><div class="cook-step"><b>${esc(steps[i])}</b></div>`
          : `<div class="cook-step-n">Passaggio ${stepNo[i]} di ${nSteps}</div>${resumed && !moved ? `<p class="cook-resume small">Ripreso da dove eri rimasto. <button class="linkbtn" data-c="restart">Ricomincia dall’inizio</button></p>` : ''}<div class="cook-step">${stepHTML(steps[i], stepNo[i])}</div>
             ${here.length ? `<div class="cook-here"><div class="cook-here-t">In questo passaggio</div>${ingList(here, 'cook-here-list')}</div>` : ''}`}
          ${!awake && !last ? '<p class="cook-nowake">Questo dispositivo non permette di tenere lo schermo acceso: toccalo ogni tanto, o allunga lo spegnimento automatico nelle impostazioni.</p>' : ''}
          ${hint && !last ? `<p class="cook-hint small muted">Scorri a sinistra o a destra, oppure usa le frecce ← → della tastiera, per cambiare passaggio.</p>` : ''}
        </div>
        <aside class="cook-ings" aria-label="Tutti gli ingredienti"><div class="cook-here-t">Tutti gli ingredienti${factor !== 1 ? ' (dosi ricalcolate)' : ''}</div>${ingList(allIdx, 'cook-all-list')}</aside>
      </div>
      <div class="cook-nav">
        <button class="btn" data-c="prev" ${i === 0 ? 'disabled' : ''}>${ic('arrow-left')}Indietro</button>
        ${last ? '' : `<button class="btn primary" data-c="next">${i === steps.length - 1 ? 'Fine' : 'Avanti' + ic('arrow-right')}</button>`}
      </div>`;
    save();
    if (focusNext) (el.querySelector('[data-c=next]') || el.querySelector('[data-c=cooked]') || el.querySelector('[data-c=close]'))?.focus();
  };
  const go = (d) => {
    const n = i + d;
    if (n < 0 || n > steps.length) return;
    i = n; moved = true;
    if (d > 0) localStorage.setItem(COOK_HINT, '1');
    draw(true);
  };
  const close = () => {
    if (!el.isConnected) return;
    el.remove();
    keepAwake(false);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('hashchange', onHash);
    window.removeEventListener('popstate', onPop);
    if (ownEntry) { ownEntry = false; history.back(); }
    onClose?.();
    opener?.focus?.();
  };
  // Cambio di schermata: la voce di cronologia della modalità cucina resta, non tornare indietro
  const onHash = () => { ownEntry = false; close(); };
  window.addEventListener('hashchange', onHash);
  const onKey = (e) => {
    if (e.target.closest?.('input, textarea')) return;
    if (e.key === 'ArrowRight' || (e.key === ' ' && !e.target.closest?.('button'))) { go(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'Escape') close();
    else if (e.key === 'Tab') {
      // Il focus resta dentro la modalità cucina
      const f = [...el.querySelectorAll('button:not([disabled]), input')].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { f[f.length - 1].focus(); e.preventDefault(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { f[0].focus(); e.preventDefault(); }
    }
  };
  document.addEventListener('keydown', onKey);
  el.addEventListener('change', (e) => {
    const cb = e.target.closest('[data-ing]');
    if (!cb) return;
    const k = +cb.dataset.ing;
    cb.checked ? ticked.add(k) : ticked.delete(k);
    el.querySelectorAll(`[data-ing="${k}"]`).forEach((x) => { x.checked = cb.checked; });
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    const c = b.dataset.c;
    if (c === 'close') close();
    else if (c === 'ings') { showIngs = !showIngs; draw(); el.querySelector('[data-c=ings]').focus(); if (showIngs) el.querySelector('.cook-ings').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else if (c === 'restart') { moved = true; i = 0; draw(true); }
    else if (c === 'next') go(1);
    else if (c === 'prev') go(-1);
    else if (c === 'cooked') { markCooked(r); try { sessionStorage.removeItem(COOK_KEY); localStorage.removeItem(COOK_KEY); } catch {} close(); }
  });
  // Scorrimento orizzontale sul telefono
  // Conta solo uno scorrimento chiaramente orizzontale, e non dentro l'elenco ingredienti che scorre
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => {
    if (e.target.closest('.cook-ings, input, label')) { x0 = null; return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go(dx < 0 ? 1 : -1);
  });
  draw(true);
}

export function markCooked(r) {
  const cur = store.get('recipes', r.id);
  if (!cur) return;
  cur.cookedCount = (cur.cookedCount || 0) + 1;
  cur.lastCooked = now();
  store.upsert('recipes', cur);
  toast('Segnata come cucinata');
}
