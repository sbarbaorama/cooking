// Avvio dell'app, navigazione e sincronizzazione automatica
import * as store from './store.js';
import { sync, isConfigured, NET_ERROR } from './github.js';
import { recipesView, recipeView, editView, importView } from './views.js';
import { pantryView, shoppingView, planView, settingsView } from './views-home.js';
import { debounce, toast, esc, confirmDialog, leaveGuard } from './utils.js';
import { initServiceWorker } from './version.js';
import { findSharedUrl } from './parser.js';
import { eventsView, newEventView, eventView, eventShopView, eventMenuView } from './events.js';
import { setBack } from './backlink.js';
import { ic } from './icons.js';

const viewEl = document.getElementById('view');
let currentKey = '';

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const qi = h.indexOf('?');
  const path = qi >= 0 ? h.slice(0, qi) : h;
  const params = Object.fromEntries(new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : ''));
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), params };
}

const NAV_OF = { '': 'recipes', r: 'recipes', edit: 'recipes', new: 'recipes', import: 'recipes', pantry: 'pantry', shopping: 'shopping', plan: 'plan', events: 'events', ev: 'events', settings: 'settings' };

function route({ keepScroll = false } = {}) {
  const { parts, params } = parseHash();
  const [p0 = '', p1, p2] = parts;
  const key = parts.join('/');
  const y = window.scrollY;
  const el = document.createElement('div');
  viewEl.replaceChildren(el);
  if (!keepScroll) document.getElementById('modal-root').innerHTML = '';
  // Il "torna all'evento" vale solo finché si resta tra evento e ricette
  if (!['r', 'edit', 'new', 'import', 'ev'].includes(p0)) setBack(null);
  let target = NAV_OF[p0] || 'recipes';
  // Sul telefono Eventi non ha una voce propria: sta dentro "Menu ed eventi"
  if (target === 'events' && !document.querySelector('[data-nav=events]')?.offsetParent) target = 'plan';
  document.querySelectorAll('[data-nav]').forEach((a) => {
    const on = a.dataset.nav === target;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  try {
    switch (p0) {
      case '': recipesView(el); break;
      case 'r': recipeView(el, p1); break;
      case 'edit': editView(el, p1); break;
      case 'new': editView(el, null); break;
      case 'import': importView(el, params); break;
      case 'pantry': pantryView(el); break;
      case 'shopping': shoppingView(el); break;
      case 'plan': planView(el); break;
      case 'events': if (p1 === 'new') newEventView(el, params); else eventsView(el); break;
      case 'ev':
        if (p2 === 'spesa') eventShopView(el, p1);
        else if (p2 === 'menu') eventMenuView(el, p1);
        else eventView(el, p1);
        break;
      case 'settings': settingsView(el); break;
      default: recipesView(el);
    }
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="empty"><span class="big">${ic('alert')}</span><p>Questa pagina non si è aperta. I tuoi dati non sono stati toccati: torna alle ricette e riprova.</p>
      <p><a class="btn primary" href="#/">Torna alle ricette</a></p>
      <details class="small muted"><summary>Dettagli tecnici</summary><code>${esc(String(e.message || e))}</code></details></div>`;
  }
  const title = { '': 'Ricette', r: 'Ricetta', edit: 'Modifica', new: 'Nuova ricetta', import: 'Aggiungi ricetta', pantry: 'Dispensa', shopping: 'Spesa', plan: 'Menu', events: 'Eventi', ev: 'Evento', settings: 'Altro' }[p0];
  document.title = title ? `${title} · Ricettario` : 'Ricettario';
  updateSyncUI();
  if (keepScroll && key === currentKey) window.scrollTo(0, y);
  else window.scrollTo(0, 0);
  currentKey = key;
}

/** Ridisegna la schermata dopo una sincronizzazione, ma non mentre si sta scrivendo. */
let lastTouch = 0;
document.addEventListener('pointerdown', () => { lastTouch = Date.now(); }, true);

function softRerender() {
  // Non ridisegnare sotto il dito: se si è appena toccato lo schermo, riprova tra poco
  if (Date.now() - lastTouch < 2500) { clearTimeout(softRerender.t); softRerender.t = setTimeout(softRerender, 2500); return; }
  const { parts } = parseHash();
  if (['edit', 'new', 'import'].includes(parts[0]) || (parts[0] === 'events' && parts[1] === 'new')) return;
  const a = document.activeElement;
  if (a && viewEl.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  if (document.querySelector('#modal-root .modal, .cook')) return;
  route({ keepScroll: true });
}

// ===== Stato della sincronizzazione =====
function updateSyncUI() {
  const dot = document.getElementById('sync-dot');
  const label = document.getElementById('sync-label');
  const m = store.state.meta;
  let cls = '', txt = 'Solo locale';
  if (isConfigured()) {
    if (store.state.syncing) { cls = 'busy'; txt = 'Sincronizzo…'; }
    else if (m.lastError) { cls = 'err'; txt = 'Errore di sincronizzazione'; }
    else if (m.dirty) { cls = 'dirty'; txt = 'Modifiche da inviare'; }
    else { cls = 'ok'; txt = 'Sincronizzato'; }
  }
  dot.className = 'sync-dot ' + cls;
  label.textContent = txt;
  // Copie dello stato dentro le schermate (es. intestazione della Spesa, visibile anche sul telefono)
  document.querySelectorAll('[data-sync-dot]').forEach((d) => { d.className = 'sync-dot ' + cls; });
  document.querySelectorAll('[data-sync-label]').forEach((l) => { l.textContent = txt; });
  document.getElementById('sync-btn').title = m.lastError || 'Sincronizza con GitHub';
  // Puntino su "Altro" (barra in basso del telefono): errore o modifiche non ancora inviate
  const alt = document.querySelector('.nav [data-nav="settings"]');
  alt?.classList.toggle('attn', cls === 'err' || cls === 'dirty');
  alt?.classList.toggle('attn-err', cls === 'err');
  alt?.setAttribute('aria-label', cls === 'err' ? 'Altro: errore di sincronizzazione' : cls === 'dirty' ? 'Altro: modifiche da inviare' : 'Altro');
}

function updateBadge() {
  const n = store.list('shopping').filter((i) => !i.checked).length;
  const b = document.getElementById('shop-badge');
  b.hidden = !n;
  b.textContent = n;
  b.setAttribute('aria-hidden', 'true');
  // Lo screen reader legge "Spesa, 4 da comprare" invece di "Spesa4"
  b.closest('a')?.setAttribute('aria-label', n ? `Spesa, ${n} da comprare` : 'Spesa');
}

let lastErrShown = '';
/** Errore di sincronizzazione in parole semplici, con l'azione per rimediare. */
function showSyncError(e) {
  const msg = e instanceof TypeError ? NET_ERROR : e.message;
  const fixable = /Altro → Sincronizzazione/.test(msg);
  toast(msg, 7000, fixable ? { label: 'Apri impostazioni', fn: () => { location.hash = '#/settings?focus=gh'; } } : null);
}
async function autoSync({ quiet = true } = {}) {
  if (!isConfigured() || !store.state.settings.autoSync || !navigator.onLine) return;
  try {
    await sync();
    lastErrShown = '';
  } catch (e) {
    console.warn('Sincronizzazione non riuscita:', e);
    if (!quiet || e.message !== lastErrShown) { showSyncError(e); lastErrShown = e.message; }
  }
}
const autoSyncSoon = debounce(() => autoSync(), 2500);

document.getElementById('sync-btn').addEventListener('click', async () => {
  if (!isConfigured()) { location.hash = '#/settings'; return; }
  try { await sync(); toast('Sincronizzato ✓'); } catch (e) { showSyncError(e); }
});

// ===== Condivisione da Android (share target) =====
function handleShareTarget() {
  const sp = new URLSearchParams(location.search);
  if (!sp.has('share_url') && !sp.has('share_text') && !sp.has('share_title')) return;
  const text = sp.get('share_text') || '';
  const url = findSharedUrl(sp.get('share_url')) || findSharedUrl(text);
  // Se insieme al link arriva anche del testo (es. una selezione), lo si tiene come riserva
  const rest = text.replace(/https?:\/\/\S+/g, '').trim();
  const hash = url
    ? `#/import?url=${encodeURIComponent(url)}&auto=1${rest.length > 150 ? `&alt=${encodeURIComponent(rest.slice(0, 6000))}` : ''}`
    : `#/import?text=${encodeURIComponent(text)}`;
  history.replaceState(null, '', location.pathname + hash);
}

// ===== Avvio =====
async function start() {
  await store.load();
  handleShareTarget();
  store.subscribe((kind) => {
    updateSyncUI();
    updateBadge();
    if (kind === 'data') softRerender();
  });
  store.onLocalChange(autoSyncSoon);
  window.addEventListener('hashchange', async (e) => {
    // Modifiche non salvate (editor): chiedi prima di cambiare schermata
    if (e.oldURL && e.newURL !== e.oldURL && leaveGuard.dirty?.()) {
      const target = location.hash;
      history.replaceState(history.state, '', e.oldURL);
      if (!(await confirmDialog('Hai modifiche non salvate. Uscire senza salvarle?', 'Esci senza salvare', true))) return;
      leaveGuard.dirty = null;
      location.hash = target;
      return;
    }
    route();
  });
  window.addEventListener('sync-ui', updateSyncUI);
  window.addEventListener('beforeunload', (e) => { if (leaveGuard.dirty?.()) { e.preventDefault(); e.returnValue = ''; } });
  route();
  updateSyncUI();
  updateBadge();

  // Scorciatoia: "/" per cercare
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
      const q = document.getElementById('q');
      if (q) { e.preventDefault(); q.focus(); }
    }
  });

  window.addEventListener('online', () => autoSync());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && Date.now() - (store.state.meta.lastSync || 0) > 30000) autoSync();
  });
  setInterval(() => { if (document.visibilityState === 'visible' && (store.state.meta.dirty || Date.now() - (store.state.meta.lastSync || 0) > 300000)) autoSync(); }, 60000);
  autoSync();

  initServiceWorker();
}

start();
