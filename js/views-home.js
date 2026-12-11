// Schermate: dispensa e suggerimenti, lista della spesa, menu settimanale, impostazioni
import * as store from './store.js';
import {
  esc, toast, confirmDialog, isoDate, addDays, startOfWeek, DAY_NAMES, fmtDateTime, download, miniTile, now, WA_ICON, shareWhatsApp, refreshView, normPhone, fmtQty,
} from './utils.js';
import { suggest, tokens, aisleOf, AISLE_ORDER } from './match.js';
import { parseIngredient } from './parser.js';
import { STYLES, styleCounts, fillWeek, suggestFor, profile } from './menu.js';
import { thumb, hydrateImages, addToShopping, shoppingText, pickRecipe, openModal, normUnit } from './ui.js';
import { isConfigured, sync, testConnection, guessDevice, NET_ERROR } from './github.js';
import { loadSamples } from './views.js';
import { appVersion, checkForUpdate, forceUpdate } from './version.js';
import { switchTabs } from './events.js';
import { ic } from './icons.js';

const fresh = (el) => { const n = el.cloneNode(false); el.replaceWith(n); return n; };
const daysTo = (d) => (d ? Math.round((new Date(d + 'T00:00') - new Date(isoDate(new Date()) + 'T00:00')) / 86400000) : null);
const isExpiring = (p) => p.expiry && daysTo(p.expiry) <= 3;

const COMMON = ['uova', 'latte', 'burro', 'farina', 'zucchero', 'pasta', 'riso', 'pomodori', 'passata di pomodoro', 'cipolle', 'aglio',
  'patate', 'carote', 'zucchine', 'parmigiano', 'mozzarella', 'pollo', 'tonno in scatola', 'limoni', 'pane', 'prosciutto cotto', 'yogurt',
  'panna', 'basilico', 'prezzemolo', 'ceci', 'lenticchie', 'pangrattato', 'lievito', 'spinaci'];

// ===================== DISPENSA =====================
const pantryState = { tab: 'cook', required: new Set(), extras: [], maxMissing: 'any' };

export function pantryView(el) {
  const pantry = store.list('pantry');
  // Dispensa vuota alla prima apertura: si parte dal riempirla
  if (!pantryState.seen) { pantryState.seen = true; if (!pantry.length) pantryState.tab = 'pantry'; }
  el.innerHTML = `
    <div class="page-head"><h1>Dispensa</h1></div>
    <div class="tabs tabs-3" role="tablist" aria-label="Dispensa">
      <button data-tab="cook" class="${pantryState.tab === 'cook' ? 'on' : ''}">${ic('chef')}Cosa cucino?</button>
      <button data-tab="pantry" class="${pantryState.tab === 'pantry' ? 'on' : ''}">${ic('jar')}In dispensa <span class="tab-n">${pantry.length}</span></button>
      <button data-tab="staples" class="${pantryState.tab === 'staples' ? 'on' : ''}">${ic('home')}Sempre in casa</button>
    </div>
    <div id="tab"></div>`;
  el.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) { pantryState.tab = b.dataset.tab; pantryView(fresh(el)); }
  });
  const tab = el.querySelector('#tab');
  if (pantryState.tab === 'cook') cookTab(tab, el);
  else if (pantryState.tab === 'pantry') pantryTab(tab, el);
  else staplesTab(tab);
}

function cookTab(tab, root) {
  const pantry = store.list('pantry');
  const recipes = store.list('recipes');
  const have = [...pantry.map((p) => ({ name: p.name, expiring: isExpiring(p) })), ...pantryState.extras.map((name) => ({ name }))];
  const names = [...new Set([...pantry.map((p) => p.name), ...pantryState.extras])];

  tab.innerHTML = `
    <div class="card stack">
      <div class="add-row"><input type="text" id="extra" placeholder="Hai anche… (es. zucchine)" aria-label="Aggiungi un ingrediente che hai"><button class="btn" data-act="extra">＋</button></div>
      ${names.length ? `<div><div class="small muted mb" style="margin-bottom:6px">Tocca gli ingredienti che vuoi <b>usare per forza</b>:</div>
        <div class="chips">${names.map((n) => {
          const p = pantry.find((x) => x.name === n);
          const exp = p && isExpiring(p);
          return `<button class="chip ${pantryState.required.has(n) ? 'on' : exp ? 'warn' : ''}" data-req="${esc(n)}">${exp ? ic('alarm') : ''}${esc(n)}${pantryState.extras.includes(n) ? ` <span class="x" data-rmextra="${esc(n)}">×</span>` : ''}</button>`;
        }).join('')}</div></div>`
        : ''}
      <div class="row small"><span class="muted">Mostra ricette con</span>
        <select id="maxmiss" style="width:auto;min-height:34px;padding:4px 8px">
          ${[['0', 'tutto disponibile'], ['1', 'al massimo 1 mancante'], ['2', 'al massimo 2 mancanti'], ['any', 'anche se manca qualcosa']].map(([v, l]) => `<option value="${v}" ${v === pantryState.maxMissing ? 'selected' : ''}>${l}</option>`).join('')}
        </select></div>
    </div>
    <div class="section-title"><h2>Ricette suggerite</h2><span class="muted small" id="nres"></span>
      ${names.length ? `<a class="btn sm" href="#/import?web=ing&ing=${encodeURIComponent((pantryState.required.size ? [...pantryState.required] : names.slice(0, 4)).join(','))}" title="Cerca sul web ricette con ${pantryState.required.size ? 'gli ingredienti scelti' : 'alcuni ingredienti della dispensa'}">${ic('search')}Cerca sul web</a>` : ''}</div>
    <div id="res"></div>`;

  const res = tab.querySelector('#res');
  let results = have.length ? suggest(recipes, have, store.state.data.prefs.staples, { required: [...pantryState.required] }) : [];
  if (pantryState.maxMissing !== 'any') results = results.filter((x) => x.missing <= +pantryState.maxMissing);
  else results = results.filter((x) => x.have > 0);
  tab.querySelector('#nres').textContent = results.length ? `${results.length} trovate` : '';

  if (!recipes.length) res.innerHTML = '<div class="empty">Non hai ancora ricette salvate. <a href="#/import">Aggiungine una</a>.</div>';
  else if (!have.length) res.innerHTML = '<div class="empty"><span class="big">' + ic('jar') + '</span>Dimmi cosa hai in casa e ti suggerisco cosa cucinare: scrivilo qui sopra, oppure aggiungilo nella scheda <b>In dispensa</b>.</div>';
  else if (!results.length) res.innerHTML = '<div class="empty"><span class="big">' + ic('help') + '</span>Nessuna ricetta corrisponde. Prova ad allargare il filtro o ad aggiungere ingredienti.</div>';
  else {
    res.innerHTML = results.slice(0, 60).map((x) => {
      const pct = Math.round(x.score * 100);
      const miss = x.detail.filter((d) => d.status === 'missing').map((d) => d.name);
      const exp = x.detail.filter((d) => d.expiring).map((d) => d.name);
      return `<div class="sugg">
        <a href="#/r/${x.recipe.id}" style="display:contents;color:inherit;text-decoration:none">${thumb(x.recipe)}
        <div class="grow">
          <div style="font-weight:650">${esc(x.recipe.title)}</div>
          <div class="meter ${pct < 50 ? 'low' : pct < 100 ? 'mid' : ''}"><div style="width:${pct}%"></div></div>
          <div class="small muted">Hai ${x.have} di ${x.have + x.missing} ingredienti${miss.length ? ` · manca: <span style="color:var(--danger)">${esc(miss.slice(0, 5).join(', '))}${miss.length > 5 ? '…' : ''}</span>` : ' · <b style="color:var(--ok)">hai tutto!</b>'}</div>
          ${exp.length ? `<div class="small" style="color:var(--warn)">${ic('alarm')} Usa ${esc(exp.join(', '))} in scadenza</div>` : ''}
        </div></a>
        <div class="row" style="flex-direction:column;align-items:flex-end;gap:4px">
          <span class="pct">${pct}%</span>
          ${miss.length ? `<button class="btn sm" data-shop="${x.recipe.id}" title="Aggiungi i mancanti alla spesa" aria-label="Aggiungi i mancanti alla spesa">${ic('cart')}</button>` : ''}
        </div>
      </div>`;
    }).join('');
    hydrateImages(res);
  }

  const addExtra = () => {
    const inp = tab.querySelector('#extra');
    const vals = inp.value.split(',').map((s) => s.trim()).filter(Boolean);
    for (const v of vals) if (!pantryState.extras.includes(v)) pantryState.extras.push(v);
    pantryView(fresh(root));
  };
  tab.querySelector('[data-act=extra]').onclick = addExtra;
  tab.querySelector('#extra').addEventListener('keydown', (e) => { if (e.key === 'Enter') addExtra(); });
  tab.querySelector('#maxmiss').onchange = (e) => { pantryState.maxMissing = e.target.value; pantryView(fresh(root)); };
  tab.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rmextra]');
    if (rm) { e.stopPropagation(); pantryState.extras = pantryState.extras.filter((x) => x !== rm.dataset.rmextra); pantryState.required.delete(rm.dataset.rmextra); pantryView(fresh(root)); return; }
    const c = e.target.closest('[data-req]');
    if (c) { const n = c.dataset.req; pantryState.required.has(n) ? pantryState.required.delete(n) : pantryState.required.add(n); pantryView(fresh(root)); return; }
    const s = e.target.closest('[data-shop]');
    if (s) {
      const x = results.find((y) => y.recipe.id === s.dataset.shop);
      const lines = x.detail.filter((d) => d.status === 'missing').map((d) => d.line);
      const { added } = addToShopping(lines, { recipe: x.recipe });
      toast(`${added} ${added === 1 ? 'ingrediente aggiunto' : 'ingredienti aggiunti'} alla spesa`);
    }
  });
}

function pantryTab(tab, root) {
  const items = store.list('pantry');
  const names = new Set(items.map((p) => tokens(p.name).join(' ')));
  const common = COMMON.filter((c) => !names.has(tokens(c).join(' ')));
  const groups = {};
  for (const p of items) (groups[aisleOf(p.name)] ||= []).push(p);
  const expiring = items.filter(isExpiring);

  tab.innerHTML = `
    <div class="card stack">
      <div class="add-row"><input type="text" id="add" placeholder="Es. uova, latte, zucchine" aria-label="Cosa hai in casa (più cose separate da virgola)"><button class="btn primary" data-act="add">Aggiungi</button></div>
      ${common.length ? `<div><div class="small muted" style="margin-bottom:6px">Aggiunta rapida:</div><div class="chips">${common.slice(0, 18).map((c) => `<button class="chip" data-quick="${esc(c)}">＋ ${esc(c)}</button>`).join('')}</div></div>` : ''}
    </div>
    ${expiring.length ? `<div class="card mt" style="background:var(--warn-soft);border-color:transparent">${ic('alarm')} <b>In scadenza:</b> ${expiring.map((p) => `${esc(p.name)} (${expiryText(p.expiry)})`).join(', ')}.
      <a href="#/pantry" data-gotocook>Vedi cosa cucinare</a></div>` : ''}
    ${items.length ? AISLE_ORDER.filter((a) => groups[a]).map((a) => `
      <div class="shop-group"><h3>${esc(a)}</h3>
        ${groups[a].sort((x, y) => (x.expiry || '9').localeCompare(y.expiry || '9') || x.name.localeCompare(y.name, 'it')).map((p) => `
          <div class="shop-item" data-id="${p.id}">
            <div class="txt">${esc(p.name)}${p.expiry ? ` <span class="chip ${isExpiring(p) ? 'warn' : ''}" style="font-size:.74rem;padding:1px 8px">${expiryText(p.expiry)}</span>` : ''}</div>
            <input type="date" value="${esc(p.expiry || '')}" data-exp title="Scadenza (facoltativa)" style="width:auto;min-height:34px;padding:4px 6px;font-size:.85rem">
            <button class="btn sm ghost" data-del title="Rimuovi" aria-label="Rimuovi">${ic('x')}</button>
          </div>`).join('')}
      </div>`).join('') : '<div class="empty"><span class="big">' + ic('jar') + '</span>La dispensa è vuota.</div>'}
    ${items.length ? '<div class="row mt"><button class="btn sm danger" data-act="clear">Svuota dispensa</button></div>' : ''}`;

  const add = (vals) => {
    const cur = store.list('pantry');
    const toAdd = [];
    for (const v of vals) {
      const name = v.trim().toLowerCase();
      if (!name) continue;
      const k = tokens(name).join(' ');
      if (cur.some((p) => tokens(p.name).join(' ') === k) || toAdd.some((p) => tokens(p.name).join(' ') === k)) continue;
      toAdd.push({ name, expiry: null });
    }
    if (toAdd.length) store.upsertMany('pantry', toAdd);
    pantryView(fresh(root));
    setTimeout(() => document.getElementById('add')?.focus(), 30);
  };
  const inp = tab.querySelector('#add');
  tab.querySelector('[data-act=add]').onclick = () => add(inp.value.split(','));
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(inp.value.split(',')); });
  tab.addEventListener('click', async (e) => {
    const q = e.target.closest('[data-quick]');
    if (q) return add([q.dataset.quick]);
    if (e.target.closest('[data-gotocook]')) { e.preventDefault(); pantryState.tab = 'cook'; pantryView(fresh(root)); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const it = store.get('pantry', d.closest('[data-id]').dataset.id);
      if (it) removeWithUndo([it], `${it.name} tolto dalla dispensa`, 'pantry');
      pantryView(fresh(root)); return;
    }
    if (e.target.closest('[data-act=clear]') && (await confirmDialog('Svuotare tutta la dispensa? Potrai annullare subito dopo.', 'Svuota', true))) {
      removeWithUndo(store.list('pantry'), 'Dispensa svuotata', 'pantry');
      pantryView(fresh(root));
    }
  });
  tab.addEventListener('change', (e) => {
    if (!e.target.matches('[data-exp]')) return;
    const p = store.get('pantry', e.target.closest('[data-id]').dataset.id);
    p.expiry = e.target.value || null;
    store.upsert('pantry', p);
    pantryView(fresh(root));
  });
}

function expiryText(d) {
  const n = daysTo(d);
  if (n < 0) return `scaduto da ${-n} g`;
  if (n === 0) return 'scade oggi';
  if (n === 1) return 'scade domani';
  return `scade tra ${n} g`;
}

function staplesTab(tab) {
  const staples = store.state.data.prefs.staples;
  tab.innerHTML = `
    <div class="card stack">
      <p class="muted" style="margin:0">Ingredienti che hai praticamente sempre: non vengono considerati “mancanti” nei suggerimenti e non finiscono nella lista della spesa quando aggiungi una ricetta.</p>
      <div class="add-row"><input type="text" id="st" placeholder="Es. zucchero, aceto, farina…"><button class="btn primary" data-act="add">Aggiungi</button></div>
      <div class="chips">${staples.map((s) => `<span class="chip">${esc(s)}<button class="x" data-rm="${esc(s)}" aria-label="Rimuovi">×</button></span>`).join('') || '<span class="muted">Nessuno.</span>'}</div>
    </div>`;
  const inp = tab.querySelector('#st');
  const add = () => {
    const vals = inp.value.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (!vals.length) return;
    store.setPrefs({ staples: [...new Set([...staples, ...vals])] });
    staplesTab(fresh(tab));
  };
  tab.querySelector('[data-act=add]').onclick = add;
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  tab.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]');
    if (b) {
      const before = [...staples];
      store.setPrefs({ staples: staples.filter((s) => s !== b.dataset.rm) });
      toast(`${b.dataset.rm} tolto da “Sempre in casa”`, 6000, { label: 'Annulla', fn: () => { store.setPrefs({ staples: before }); refreshView(); } });
      staplesTab(fresh(tab));
    }
  });
}

// ===================== SPESA =====================
const shopState = { group: true, pinned: new Set(), market: null };
const shopKey = (name) => tokens(name).join(' ');

/** Prodotti suggeriti per l'aggiunta rapida: i più comprati, poi quelli comuni. */
function quickItems(todo) {
  const freq = store.state.data.prefs.shopFreq || {};
  const inList = new Set(todo.map((i) => shopKey(i.name)));
  const out = [], seen = new Set();
  const names = [...Object.entries(freq).sort((a, b) => b[1] - a[1]).map((x) => x[0]), ...COMMON];
  for (const n of names) {
    const k = shopKey(n);
    if (!k || inList.has(k) || seen.has(k)) continue;
    seen.add(k); out.push(n);
    if (out.length >= 6) break;
  }
  return out;
}

/** Ricorda quante volte si aggiunge a mano un prodotto (per i suggerimenti rapidi). */
function countAdds(vals) {
  const freq = { ...(store.state.data.prefs.shopFreq || {}) };
  for (const v of vals) {
    const p = parseIngredient(v);
    const name = (p.name || v).toLowerCase().trim();
    if (name && name.length < 40) freq[name] = (freq[name] || 0) + 1;
  }
  // Tiene solo i 60 più frequenti
  store.setPrefs({ shopFreq: Object.fromEntries(Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 60)) });
}

/** Elimina elementi della lista con la possibilità di annullare. */
/**
 * Regola unica per eliminare: un elemento singolo si toglie subito con "Annulla" nell'avviso;
 * le azioni su tutto (svuota) chiedono conferma e poi offrono comunque "Annulla".
 */
function removeWithUndo(list, msg, coll = 'shopping') {
  const copies = list.map((i) => structuredClone(i));
  store.removeMany(coll, list.map((i) => i.id));
  toast(msg, 6000, { label: 'Annulla', fn: () => { store.upsertMany(coll, copies); refreshView(); } });
}

const DEL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

// Le righe spuntate durante la visita restano al loro posto (barrate) finché non si lascia la Spesa,
// così la lista non si sposta sotto il dito.
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#/shopping')) shopState.pinned.clear(); });

export function shoppingView(el) {
  const items = store.list('shopping');
  const pinned = shopState.pinned;
  const toBuy = items.filter((i) => !i.checked);
  const inMarket = (i) => !shopState.market || (shopState.market === 'none' ? !i.market : i.market === shopState.market);
  const shown = items.filter((i) => (!i.checked || pinned.has(i.id)) && inMarket(i));
  const done = items.filter((i) => i.checked && !pinned.has(i.id) && inMarket(i));
  const inCart = items.filter((i) => i.checked).length;
  const wa = store.state.settings.wa || {};
  const row = (it) => `<div class="shop-item ${it.checked ? 'checked' : ''}" data-id="${it.id}">
      <label class="shop-check"><input type="checkbox" ${it.checked ? 'checked' : ''}>
        <span class="txt">${esc(shoppingText(it))}${it.recipes?.length ? `<span class="from">per ${esc(it.recipes.join(', '))}</span>` : ''}</span></label>
      ${marketButton(it)}
      <button class="shop-edit" data-edit aria-label="Modifica ${esc(it.name)}" title="Modifica">${ic('pencil')}</button>
      <button class="shop-del" data-del aria-label="Togli ${esc(it.name)} dalla lista" title="Togli dalla lista">${DEL_ICON}</button></div>`;
  let list = '';
  if (shopState.group) {
    const g = {};
    for (const it of shown) (g[it.aisle || aisleOf(it.name)] ||= []).push(it);
    list = AISLE_ORDER.filter((a) => g[a]).map((a) => `<section class="shop-group"><h2>${esc(a)}</h2>${g[a].map(row).join('')}</section>`).join('');
  } else list = `<section class="shop-group">${shown.map(row).join('')}</section>`;
  const quick = quickItems(toBuy);
  const countText = (n, c = 0) => (n ? `<b>${n}</b> da comprare` : 'Niente da comprare') + (c ? ` · ${c} nel carrello` : '');

  el.innerHTML = `
    <div class="page-head shop-head"><h1>Lista della spesa</h1>
      <button class="sync-pill" data-act="sync" title="Stato della sincronizzazione: tocca per sincronizzare"><span class="sync-dot" data-sync-dot></span><span data-sync-label></span></button>
    </div>
    <div class="shop-bar">
      <p class="shop-count" data-count aria-live="polite">${countText(toBuy.length, inCart)}</p>
      <button class="btn sm ${shopState.group ? 'on' : ''}" data-act="group" aria-pressed="${shopState.group}" title="Dividi la lista per reparto">Reparti</button>
      ${toBuy.length ? `<button class="btn sm wa" data-act="wa" title="Manda la lista su WhatsApp">${WA_ICON}<span>${wa.phone ? `A ${esc(wa.name || 'contatto preferito')}` : 'WhatsApp'}</span></button>` : ''}
      <button class="btn sm icon" data-act="more" aria-label="Altre azioni per la lista" title="Altre azioni">⋯</button>
    </div>
    ${marketFilter(items)}
    <div class="shop-add">
      <div class="add-row"><input type="text" id="add" placeholder="Aggiungi un prodotto" aria-label="Aggiungi un prodotto alla lista" autocomplete="off" enterkeyhint="done"><button class="btn primary" data-act="add">Aggiungi</button></div>
      ${quick.length ? `<div class="chips quick-chips" aria-label="Aggiungi al volo">${quick.map((n) => `<button class="chip quick" data-quick="${esc(n)}">＋ ${esc(n)}</button>`).join('')}</div>` : ''}
    </div>
    ${shown.length ? list : `<div class="empty"><span class="big">${ic('cart')}</span>${done.length ? 'Hai preso tutto!' : shopState.market ? 'Nessun prodotto per questo supermercato.' : 'La lista è vuota.'}${done.length ? '' : '<div class="row mt" style="justify-content:center"><button class="btn sm" data-act="fromplan">Dal menu della settimana</button><button class="btn sm" data-act="fromrecipe">Da una ricetta</button></div>'}</div>`}
    ${done.length ? `<section class="shop-done"><h2>Nel carrello <span class="muted">(${done.length})</span></h2>
        <div class="row"><button class="btn sm" data-act="topantry">Sposta in dispensa</button><button class="btn sm ghost" data-act="cleardone">Togli dalla lista</button></div>
        <div class="shop-group">${done.map(row).join('')}</div></section>` : ''}`;

  window.dispatchEvent(new Event('sync-ui'));
  const redraw = () => shoppingView(fresh(el));
  const inp = el.querySelector('#add');
  const add = () => {
    const vals = inp.value.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    if (!vals.length) return;
    addToShopping(vals, { skipPantry: false });
    countAdds(vals);
    redraw();
    setTimeout(() => document.getElementById('add')?.focus(), 30);
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
  el.addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    const rowEl = e.target.closest('[data-id]');
    const it = store.get('shopping', rowEl.dataset.id);
    const wasDone = it.checked && !pinned.has(it.id);
    it.checked = e.target.checked;
    store.upsert('shopping', it);
    if (wasDone) { pinned.delete(it.id); redraw(); return; }
    // Resta al suo posto: cambia solo l'aspetto della riga e il conteggio
    if (it.checked) pinned.add(it.id);
    rowEl.classList.toggle('checked', it.checked);
    const c = el.querySelector('[data-count]');
    if (c) { const all = store.list('shopping'); c.innerHTML = countText(all.filter((i) => !i.checked).length, all.filter((i) => i.checked).length); }
  });
  el.addEventListener('click', async (e) => {
    const mkb = e.target.closest('[data-market]');
    if (mkb) { pickMarket(store.get('shopping', mkb.closest('[data-id]').dataset.id), redraw); return; }
    const mf = e.target.closest('[data-filter]');
    if (mf) { shopState.market = mf.dataset.filter === 'all' ? null : mf.dataset.filter; redraw(); return; }
    const ed = e.target.closest('[data-edit]');
    if (ed) { editShopItem(store.get('shopping', ed.closest('[data-id]').dataset.id), redraw); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      const it = store.get('shopping', del.closest('[data-id]').dataset.id);
      pinned.delete(it.id);
      removeWithUndo([it], `“${it.name}” tolto dalla lista`);
      redraw();
      return;
    }
    const q = e.target.closest('[data-quick]');
    if (q) { addToShopping([q.dataset.quick], { skipPantry: false }); countAdds([q.dataset.quick]); toast(`${q.dataset.quick} aggiunto`); redraw(); return; }
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const a = b.dataset.act;
    const todo = store.list('shopping').filter((i) => !i.checked);
    if (a === 'add') add();
    else if (a === 'sync') document.getElementById('sync-btn')?.click();
    else if (a === 'group') { shopState.group = !shopState.group; redraw(); }
    else if (a === 'wa') shareWhatsApp(shoppingMessage(todo), wa.phone);
    else if (a === 'more') shopMoreMenu(items, todo, wa, redraw);
    else if (a === 'cleardone') { removeWithUndo(done, `${done.length} ${done.length === 1 ? 'prodotto tolto' : 'prodotti tolti'} dalla lista`); redraw(); }
    else if (a === 'topantry') {
      const cur = store.list('pantry');
      const toAdd = [];
      for (const it of done) {
        const k = shopKey(it.name);
        if (k && !cur.some((p) => shopKey(p.name) === k) && !toAdd.some((p) => shopKey(p.name) === k)) toAdd.push({ name: it.name.toLowerCase(), expiry: null });
      }
      if (toAdd.length) store.upsertMany('pantry', toAdd);
      const copies = done.map((i) => structuredClone(i));
      store.removeMany('shopping', done.map((i) => i.id));
      toast(`${toAdd.length} ${toAdd.length === 1 ? 'prodotto aggiunto' : 'prodotti aggiunti'} alla dispensa`, 5000, { label: 'Annulla', fn: () => {
        if (toAdd.length) store.removeMany('pantry', toAdd.map((p) => p.id));
        store.upsertMany('shopping', copies);
        refreshView();
      } });
      redraw();
    } else if (a === 'fromrecipe') await addFromRecipe(redraw);
    else if (a === 'fromplan') { await shopFromWeek(startOfWeek(new Date())); redraw(); }
  });
}

const MARKETS = [
  { id: 'esselunga', name: 'Esselunga' },
  { id: 'eurospin', name: 'Eurospin' },
  { id: 'iper', name: 'Iper' },
  { id: 'lidl', name: 'Lidl' },
];
const MARKET_BY_ID = Object.fromEntries(MARKETS.map((m) => [m.id, m]));

/** Logo del supermercato, ridotto per stare nelle righe (img/markets, altezza 44 px). */
function marketBadge(id) {
  return `<img class="mk-logo" src="img/markets/${id}.png" alt="" aria-hidden="true">`;
}

/** Icona da toccare su ogni voce: mostra il supermercato scelto, o un cerchio vuoto. */
function marketButton(it) {
  const m = MARKET_BY_ID[it.market];
  const label = m ? `Supermercato: ${m.name}. Cambia` : 'Scegli il supermercato';
  return `<button class="shop-mk" data-market aria-label="${esc(label)}" title="${esc(label)}">${m ? marketBadge(it.market) : '<span class="mk-empty" aria-hidden="true"></span>'}</button>`;
}

/** Filtro della lista per supermercato; compare quando almeno una voce ha un supermercato. */
function marketFilter(items) {
  if (!items.some((i) => i.market) && !shopState.market) return '';
  const chip = (val, label, badge = '') => {
    const on = val === 'all' ? !shopState.market : shopState.market === val;
    return `<button class="chip ${on ? 'on' : ''}" data-filter="${val}" aria-pressed="${on}">${badge}${esc(label)}</button>`;
  };
  return `<div class="chips shop-filter" role="group" aria-label="Filtra per supermercato">${chip('all', 'Tutti')}${MARKETS.map((m) => chip(m.id, m.name, marketBadge(m.id))).join('')}</div>`;
}

/** Finestra per scegliere dove si compra una voce. */
function pickMarket(it, redraw) {
  const m = openModal(`
    <header><h2>Dove compri «${esc(it.name)}»?</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody"><ul class="pick-list">
      ${MARKETS.map((mk) => `<li><button data-m="${mk.id}" ${it.market === mk.id ? 'aria-current="true"' : ''}>${marketBadge(mk.id)}${esc(mk.name)}</button></li>`).join('')}
      <li><button data-m="">Nessun supermercato</button></li>
    </ul></div>`);
  m.el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    it.market = b.dataset.m;
    store.upsert('shopping', it);
    m.close();
    redraw();
  });
}

const SHOP_UNITS = ['g', 'kg', 'ml', 'l', 'cucchiai', 'cucchiaini', 'pezzi', 'spicchi', 'fette'];

/** Finestra per cambiare nome, quantità, unità e reparto di un prodotto della lista. */
function editShopItem(it, redraw) {
  const m = openModal(`
    <header><h2>Modifica prodotto</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <form class="mbody stack" id="shop-edit" autocomplete="off" novalidate>
      <label class="field"><span>Prodotto</span><input type="text" name="name" value="${esc(it.name)}" enterkeyhint="done"></label>
      <div class="row">
        <label class="field" style="flex:1 1 120px"><span>Quantità</span><input type="text" name="qty" inputmode="decimal" value="${it.qty != null ? fmtQty(it.qty) : ''}" placeholder="es. 500"></label>
        <label class="field" style="flex:1 1 120px"><span>Unità</span><input type="text" name="unit" list="shop-units" value="${esc(it.unit || '')}" placeholder="es. g"></label>
      </div>
      <datalist id="shop-units">${SHOP_UNITS.map((u) => `<option value="${u}">`).join('')}</datalist>
      <label class="field"><span>Reparto</span><select name="aisle">${AISLE_ORDER.map((a) => `<option ${a === (it.aisle || aisleOf(it.name)) ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
      <div class="row mt"><button class="btn primary" type="submit">Salva</button><button class="btn ghost" type="button" data-close>Annulla</button></div>
    </form>`);
  m.el.querySelector('#shop-edit').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get('name') || '').trim();
    if (!name) { toast('Scrivi il nome del prodotto'); return; }
    const key = tokens(name).join(' ');
    const clash = store.list('shopping').find((i) => i.id !== it.id && !i.checked && i.key === key);
    if (clash) { toast(`“${clash.name}” è già nella lista`); return; }
    const rawQty = String(fd.get('qty') || '').trim().replace(',', '.');
    const typedQty = rawQty === '' ? null : Number(rawQty);
    if (typedQty !== null && !(typedQty > 0)) { toast('La quantità deve essere un numero maggiore di zero'); return; }
    const [unit, mult] = normUnit(String(fd.get('unit') || '').trim());
    it.name = name;
    it.key = key;
    it.qty = typedQty === null ? null : typedQty * mult;
    it.unit = typedQty === null ? '' : unit;
    it.aisle = String(fd.get('aisle') || aisleOf(name));
    store.upsert('shopping', it);
    m.close();
    redraw();
    toast('Prodotto modificato');
  });
}

async function addFromRecipe(redraw) {
  const res = await pickRecipe('Aggiungi ingredienti di…', { allowFree: false });
  if (res?.recipe) { const { added } = addToShopping(res.recipe.ingredients, { recipe: res.recipe }); toast(`${added} ${added === 1 ? 'ingrediente aggiunto' : 'ingredienti aggiunti'}`); redraw(); }
}

/** Azioni secondarie della lista: aggiunte in blocco, invio e pulizia. */
function shopMoreMenu(items, todo, wa, redraw) {
  const m = openModal(`
    <header><h2>Lista della spesa</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody"><ul class="pick-list">
      <li><button data-m="fromplan">${ic('calendar')}Aggiungi dal menu della settimana</button></li>
      <li><button data-m="fromrecipe">${ic('book')}Aggiungi gli ingredienti di una ricetta</button></li>
      ${todo.length && wa.phone ? '<li><button data-m="wa-any">' + ic('chat') + 'Invia a un altro contatto o gruppo</button></li>' : ''}
      ${todo.length ? '<li><button data-m="copy">' + ic('clipboard') + 'Copia la lista</button></li>' : ''}
      ${todo.length && navigator.share ? '<li><button data-m="share">' + ic('share') + 'Condividi con altre app</button></li>' : ''}
      ${wa.phone ? '' : '<li><button data-m="wa-set">' + ic('star') + 'Imposta un contatto WhatsApp preferito</button></li>'}
      ${items.length ? '<li><button data-m="clearall" style="color:var(--danger)">' + ic('trash') + 'Svuota tutta la lista</button></li>' : ''}
    </ul></div>`);
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.close();
    const act = b.dataset.m;
    if (act === 'fromplan') { await shopFromWeek(startOfWeek(new Date())); redraw(); }
    else if (act === 'fromrecipe') await addFromRecipe(redraw);
    else if (act === 'wa-any') shareWhatsApp(shoppingMessage(todo));
    else if (act === 'copy') {
      try { await navigator.clipboard.writeText(shoppingMessage(todo)); toast('Lista copiata negli appunti'); } catch { toast('Impossibile copiare'); }
    } else if (act === 'share') {
      const text = shoppingMessage(todo);
      try { await navigator.share({ title: 'Lista della spesa', text }); } catch (err) {
        if (err.name !== 'AbortError') { try { await navigator.clipboard.writeText(text); toast('Lista copiata negli appunti'); } catch { toast('Impossibile condividere'); } }
      }
    } else if (act === 'wa-set') location.hash = '#/settings?focus=wa';
    else if (act === 'clearall') {
      if (!(await confirmDialog(`${items.length === 1 ? 'Togliere l’unico prodotto' : `Togliere tutti i ${items.length} prodotti`} dalla lista? Potrai annullare subito dopo.`, 'Svuota', true))) return;
      shopState.pinned.clear(); removeWithUndo(items, 'Lista svuotata'); redraw();
    }
  });
}

const AISLE_EMOJI = {
  'Frutta e verdura': '🥬', 'Carne e pesce': '🐟', 'Salumi e formaggi': '🧀', 'Latte, uova e frigo': '🥚', 'Pane e forno': '🥖',
  'Pasta, riso e cereali': '🍝', 'Dispensa': '🫙', 'Bevande': '🍷', 'Surgelati': '❄️', 'Altro': '🧺',
};

/** Testo della lista per WhatsApp: grassetto per i reparti (*…*), una riga per prodotto. */
function shoppingMessage(todo) {
  const date = new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  const line = (i) => `▢ ${shoppingText(i)}`;
  let body;
  if (shopState.group) {
    const g = {};
    for (const it of todo) (g[it.aisle || aisleOf(it.name)] ||= []).push(it);
    body = AISLE_ORDER.filter((a) => g[a]).map((a) => `${AISLE_EMOJI[a] || '•'} *${a}*\n${g[a].map(line).join('\n')}`).join('\n\n');
  } else body = todo.map(line).join('\n');
  return `🛒 *Lista della spesa*\n_${date}_\n\n${body}\n\n${todo.length} ${todo.length === 1 ? 'prodotto' : 'prodotti'} · dal Ricettario`;
}

async function shopFromWeek(weekStart) {
  const from = isoDate(weekStart), to = isoDate(addDays(weekStart, 6));
  const today = isoDate(new Date());
  const entries = store.list('plan').filter((p) => p.date >= from && p.date <= to && p.date >= (from > today ? from : today) && p.recipeId);
  if (!entries.length) { toast('Nessuna ricetta in programma per i prossimi giorni di questa settimana'); return; }
  let total = 0;
  for (const p of entries) {
    const r = store.get('recipes', p.recipeId);
    if (!r) continue;
    const factor = p.servings && r.servings ? p.servings / r.servings : 1;
    total += addToShopping(r.ingredients, { recipe: r, factor }).added;
  }
  toast(`${total} ${total === 1 ? 'ingrediente aggiunto' : 'ingredienti aggiunti'} da ${entries.length} ${entries.length === 1 ? 'pasto' : 'pasti'}`);
}

// ===================== MENU SETTIMANALE =====================
const MEALS = [['pranzo', 'Pranzo'], ['cena', 'Cena']];
const planState = { week: startOfWeek(new Date()), scrolled: false };
const planPrefs = () => ({ meals: 'both', style: 'varieta', ...(store.state.settings.planPrefs || {}) });

export function planView(el) {
  const ws = planState.week;
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const from = isoDate(days[0]), to = isoDate(days[6]);
  const today = isoDate(new Date());
  const entries = store.list('plan').filter((p) => p.date >= from && p.date <= to);
  const prevFrom = isoDate(addDays(ws, -7)), prevTo = isoDate(addDays(ws, -1));
  const prevEntries = entries.length ? [] : store.list('plan').filter((p) => p.date >= prevFrom && p.date <= prevTo);
  const fmt = (d) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });

  el.innerHTML = `
    <div class="page-head"><h1>Menu della settimana</h1>
      <div class="row nowrap week-nav">
        <button class="btn icon" data-w="-1" aria-label="Settimana precedente">‹</button>
        <button class="btn" data-w="0">${fmt(days[0])} – ${fmt(days[6])}</button>
        <button class="btn icon" data-w="1" aria-label="Settimana successiva">›</button>
      </div>
    </div>
    ${switchTabs('week')}
    <div class="row mb">
      <button class="btn primary" data-act="auto">Compila automaticamente</button>
      <button class="btn" data-act="shop">Crea lista della spesa</button>
      ${prevEntries.length || entries.length ? '<button class="btn icon" data-act="more" aria-label="Altre azioni del menu">⋯</button>' : ''}
    </div>
    <p class="small muted drag-hint">Trascina un piatto su un altro giorno o pasto per spostarlo.</p>
    <div class="week">${days.map((d, i) => {
      const iso = isoDate(d);
      return `<div class="day ${iso === today ? 'today' : ''}"><h2><span>${DAY_NAMES[i]}</span><span class="muted">${d.getDate()}</span></h2>
        ${MEALS.map(([k, label]) => `<div class="meal-slot" data-slot="${iso}|${k}"><div class="lab">${label}</div>
          ${entries.filter((p) => p.date === iso && p.meal === k).map((p) => {
            const r = p.recipeId && store.get('recipes', p.recipeId);
            const name = r ? r.title : (p.title || '?');
            return `<div class="plan-item" data-id="${p.id}" draggable="true">${r ? `<a href="#/r/${r.id}" draggable="false">${miniTile(r)}${esc(r.title)}</a>` : `<span class="free">${esc(name)}</span>`}${r ? `<button data-swap title="Proponi un altro piatto" aria-label="Cambia ${esc(name)} con un altro piatto">${ic('refresh')}</button>` : ''}<button data-del title="Togli dal menu" aria-label="Togli ${esc(name)} dal menu">${ic('x')}</button><button class="pi-more" data-pmore aria-label="Azioni per ${esc(name)}">⋯</button></div>`;
          }).join('')}
          <button class="add-slot" data-add="${iso}|${k}" aria-label="Aggiungi ${label.toLowerCase()} di ${DAY_NAMES[i].toLowerCase()}">＋ Aggiungi</button></div>`).join('')}
      </div>`;
    }).join('')}</div>`;

  const redraw = () => planView(fresh(el));
  // Sul telefono la settimana corrente si apre sul giorno di oggi
  if (!planState.scrolled && matchMedia('(max-width: 760px)').matches) {
    planState.scrolled = true;
    const t = el.querySelector('.day.today');
    if (t && t.previousElementSibling) setTimeout(() => t.scrollIntoView({ block: 'start' }), 0);
  }
  // Trascinamento (PC): sposta un piatto su un altro giorno o pasto
  let dragId = null;
  el.addEventListener('dragstart', (e) => {
    const it = e.target.closest?.('.plan-item');
    if (!it) return;
    dragId = it.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', dragId);
    it.classList.add('dragging');
  });
  el.addEventListener('dragend', () => { dragId = null; el.querySelectorAll('.dragging, .drop-on').forEach((x) => x.classList.remove('dragging', 'drop-on')); });
  el.addEventListener('dragover', (e) => {
    const slot = dragId && e.target.closest('[data-slot]');
    if (!slot) return;
    e.preventDefault();
    el.querySelectorAll('.drop-on').forEach((x) => x !== slot && x.classList.remove('drop-on'));
    slot.classList.add('drop-on');
  });
  el.addEventListener('drop', (e) => {
    const slot = dragId && e.target.closest('[data-slot]');
    if (!slot) return;
    e.preventDefault();
    const [date, meal] = slot.dataset.slot.split('|');
    const p = store.get('plan', dragId);
    if (p && (p.date !== date || p.meal !== meal)) { store.upsert('plan', { ...p, date, meal }); redraw(); }
  });
  el.addEventListener('click', async (e) => {
    const w = e.target.closest('[data-w]');
    if (w) { planState.week = +w.dataset.w === 0 ? startOfWeek(new Date()) : addDays(planState.week, 7 * +w.dataset.w); redraw(); return; }
    const del = e.target.closest('[data-del]');
    if (del) {
      const p = store.get('plan', del.closest('[data-id]').dataset.id);
      if (p) removeWithUndo([p], 'Piatto tolto dal menu', 'plan');
      redraw(); return;
    }
    const pm = e.target.closest('[data-pmore]');
    if (pm) { if (await planItemMenu(pm.closest('[data-id]').dataset.id, days, entries)) redraw(); return; }
    const swap = e.target.closest('[data-swap]');
    if (swap) { swapMeal(swap.closest('[data-id]').dataset.id, entries); redraw(); return; }
    const add = e.target.closest('[data-add]');
    if (add) {
      const [date, meal] = add.dataset.add.split('|');
      const res = await pickRecipe(`${DAY_NAMES[(new Date(date + 'T00:00').getDay() + 6) % 7]} – ${meal}`, { inWeek: new Set(entries.map((p) => p.recipeId).filter(Boolean)) });
      if (res?.recipe) store.upsert('plan', { date, meal, recipeId: res.recipe.id, servings: res.recipe.servings });
      else if (res?.free) store.upsert('plan', { date, meal, title: res.free });
      redraw();
      return;
    }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'shop') await shopFromWeek(ws);
    else if (a === 'more') {
      const m = openModal(`
        <header><h2>Menu della settimana</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
        <div class="mbody"><ul class="pick-list">
          ${prevEntries.length ? `<li><button data-m="copy-prev">${ic('clipboard')}Copia la settimana scorsa (${prevEntries.length} ${prevEntries.length === 1 ? 'pasto' : 'pasti'})</button></li>` : ''}
          ${entries.length ? '<li><button data-m="clear" style="color:var(--danger)">' + ic('trash') + 'Svuota questa settimana</button></li>' : ''}
        </ul></div>`);
      const pick = await new Promise((res) => { m.el.addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (b) { m.close(); res(b.dataset.m); } }); });
      return act(pick);
    }
    else return act(a);
  });
  async function act(a) {
    if (a === 'copy-prev') {
      const copies = prevEntries.map(({ id, createdAt, updatedAt, ...rest }) => ({ ...rest, date: isoDate(addDays(new Date(rest.date + 'T00:00'), 7)) }));
      store.upsertMany('plan', copies);
      toast(`${copies.length} ${copies.length === 1 ? 'pasto copiato' : 'pasti copiati'} dalla settimana scorsa`, 6000,
        { label: 'Annulla', fn: () => { store.removeMany('plan', copies.map((c) => c.id)); refreshView(); } });
      redraw();
    }
    else if (a === 'clear') { if (await confirmDialog('Togliere tutti i pasti di questa settimana? Potrai annullare subito dopo.', 'Svuota', true)) { removeWithUndo(entries, 'Settimana svuotata', 'plan'); redraw(); } }
    else if (a === 'auto') { if (await autoFillDialog(days, entries)) redraw(); }
  }
}

/** Azioni di un piatto del menu (telefono): apri, cambia, sposta, togli. Restituisce true se ha cambiato qualcosa. */
function planItemMenu(id, days, entries) {
  const p = store.get('plan', id);
  if (!p) return Promise.resolve(false);
  const r = p.recipeId && store.get('recipes', p.recipeId);
  const name = r ? r.title : (p.title || '?');
  const m = openModal(`
    <header><h2>${esc(name)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody stack">
      <ul class="pick-list">
        ${r ? `<li><button data-m="open">${ic('book')}Apri la ricetta</button></li><li><button data-m="swap">${ic('refresh')}Proponi un altro piatto</button></li>` : ''}
        <li><button data-m="del" style="color:var(--danger)">${ic('x')}Togli dal menu</button></li>
      </ul>
      <div><div class="opt-lab">Sposta a</div>
        <div class="row nowrap"><select id="mv-day" aria-label="Giorno">${days.map((d, i) => `<option value="${isoDate(d)}" ${isoDate(d) === p.date ? 'selected' : ''}>${DAY_NAMES[i]} ${d.getDate()}</option>`).join('')}</select>
        <select id="mv-meal" aria-label="Pasto">${MEALS.map(([k, l]) => `<option value="${k}" ${k === p.meal ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <button class="btn primary" data-m="move">Sposta</button></div></div>
    </div>`);
  return new Promise((resolve) => {
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const act = b.dataset.m;
      if (act === 'move') {
        const date = m.el.querySelector('#mv-day').value, meal = m.el.querySelector('#mv-meal').value;
        m.close();
        if (date === p.date && meal === p.meal) return resolve(false);
        store.upsert('plan', { ...p, date, meal });
        toast(`Spostato a ${m.el.querySelector('#mv-day').selectedOptions[0].text.toLowerCase()}, ${meal}`);
        return resolve(true);
      }
      m.close();
      if (act === 'open') { location.hash = '#/r/' + r.id; resolve(false); }
      else if (act === 'swap') { swapMeal(id, entries); resolve(true); }
      else if (act === 'del') { removeWithUndo([p], 'Piatto tolto dal menu', 'plan'); resolve(true); }
    });
  });
}

/** Finestra "Compila automaticamente": quali pasti e che tipo di menu. Restituisce true se ha aggiunto qualcosa. */
function autoFillDialog(days, entries) {
  return new Promise((resolve) => {
    const recipes = store.list('recipes');
    if (!recipes.length) { toast('Aggiungi prima qualche ricetta'); resolve(false); return; }
    const counts = styleCounts(recipes);
    const prefs = planPrefs();
    const today = isoDate(new Date());
    const isos = days.map(isoDate);
    const free = (meal) => isos.filter((d) => d >= today && !entries.some((p) => p.date === d && p.meal === meal)).length;
    let done = false;
    const m = openModal(`
      <header><h2>Compila il menu</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <div class="mbody stack">
        <div><div class="opt-lab">Quali pasti</div>
          <div class="seg" data-g="meals">
            ${[['both', 'Pranzi e cene', free('pranzo') + free('cena')], ['cena', 'Solo cene', free('cena')], ['pranzo', 'Solo pranzi', free('pranzo')]]
              .map(([v, l, n]) => `<button type="button" data-v="${v}" class="${prefs.meals === v ? 'on' : ''}">${l}<small>${n} liberi</small></button>`).join('')}
          </div></div>
        <div><div class="opt-lab">Che tipo di menu</div>
          <div class="style-grid" data-g="style">
            ${Object.entries(STYLES).map(([k, st]) => `<button type="button" data-v="${k}" class="style-opt ${prefs.style === k ? 'on' : ''}" ${counts[k] ? '' : 'disabled'}>
              <span class="ico">${ic(st.icon)}</span><b>${st.label}</b><span class="small muted">${st.hint}</span><span class="cnt">${counts[k]} ${counts[k] === 1 ? 'ricetta' : 'ricette'}</span></button>`).join('')}
          </div></div>
        <p class="small muted" style="margin:0">Riempie solo i pasti vuoti${isos[6] >= today ? (isos[0] < today ? ', da oggi a domenica' : '') : ''}. A pranzo preferisce i primi, a cena i secondi; sceglie ricette ben votate, di stagione e non cucinate di recente, evitando di ripeterle nella settimana.</p>
        <p class="fill-warn small" data-warn role="status" hidden></p>
      </div>
      <footer><button class="btn" data-close>Annulla</button><button class="btn primary" data-go>Compila</button></footer>`,
    { onClose: () => resolve(done) });
    const sel = { ...prefs };
    // Avvisa prima di compilare se le ricette del tipo scelto non bastano a coprire i pasti liberi
    const warnEl = m.el.querySelector('[data-warn]');
    const updateWarn = () => {
      const slots = sel.meals === 'both' ? free('pranzo') + free('cena') : free(sel.meals);
      const have = counts[sel.style] || 0;
      warnEl.hidden = !(slots && have < slots);
      if (!warnEl.hidden) warnEl.textContent = `Hai ${have} ${have === 1 ? 'ricetta' : 'ricette'} di questo tipo per ${slots} pasti liberi: alcune si ripeteranno. Aggiungi altre ricette o scegli un altro tipo di menu.`;
    };
    updateWarn();
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-g] [data-v]');
      if (b && !b.disabled) {
        const g = b.closest('[data-g]').dataset.g;
        sel[g] = b.dataset.v;
        b.closest('[data-g]').querySelectorAll('[data-v]').forEach((x) => x.classList.toggle('on', x === b));
        updateWarn();
        return;
      }
      if (!e.target.closest('[data-go]')) return;
      store.saveSettings({ planPrefs: sel });
      planState.style = sel.style;
      const meals = sel.meals === 'both' ? ['pranzo', 'cena'] : [sel.meals];
      const { add, empty, repeated } = fillWeek(recipes, { days: isos, meals, style: sel.style, existing: entries, fromDate: today });
      if (add.length) {
        store.upsertMany('plan', add);
        done = true;
        const st = STYLES[sel.style];
        toast(`${add.length} ${add.length === 1 ? 'pasto aggiunto' : 'pasti aggiunti'} · ${st.label}${empty ? ` · ${empty} restano vuoti: servono più ricette di questo tipo` : repeated ? ` · ${repeated} ${repeated === 1 ? 'ricetta si ripete' : 'ricette si ripetono'}: aggiungine altre di questo tipo` : ''}`, 6000,
          { label: 'Annulla', fn: () => { store.removeMany('plan', add.map((p) => p.id)); refreshView(); } });
      } else toast(empty ? 'Non ci sono abbastanza ricette di questo tipo' : 'Non ci sono pasti vuoti da riempire', 4000);
      m.close();
    });
  });
}

/** Sostituisce un piatto del menu con un altro consigliato (stesso stile dell'ultima compilazione). */
function swapMeal(id, entries) {
  const item = store.get('plan', id);
  if (!item) return;
  const recipes = store.list('recipes');
  const style = planState.style || planPrefs().style;
  const others = entries.filter((p) => p.id !== id && p.recipeId);
  const ctx = { style, used: new Set([item.recipeId, ...others.map((p) => p.recipeId)]), mainsByDay: new Map(), recipesByDay: new Map(), mainCount: {}, prevMain: null };
  for (const p of others) {
    const r = store.get('recipes', p.recipeId);
    if (!r) continue;
    const pr = profile(r);
    ctx.mainsByDay.set(p.date, [...(ctx.mainsByDay.get(p.date) || []), pr.main]);
    ctx.recipesByDay.set(p.date, [...(ctx.recipesByDay.get(p.date) || []), r.id]);
    ctx.mainCount[pr.main] = (ctx.mainCount[pr.main] || 0) + 1;
  }
  ctx.recipesByDay.set(item.date, [...(ctx.recipesByDay.get(item.date) || []), item.recipeId]);
  const r = suggestFor(recipes, item, ctx);
  if (!r || r.id === item.recipeId) { toast(`Nessun’altra ricetta adatta (${STYLES[style].label})`); return; }
  const prev = { ...item };
  store.upsert('plan', { ...item, recipeId: r.id, servings: r.servings, title: undefined });
  toast(r.title, 5000, { label: 'Annulla', fn: () => { store.upsert('plan', prev); refreshView(); } });
}

/** Finestra "aggiungi questa ricetta al menu". */
export function planAddDialog(r) {
  const ws = startOfWeek(new Date());
  const days = [...Array(14)].map((_, i) => addDays(ws, i)).filter((d) => isoDate(d) >= isoDate(new Date()));
  const m = openModal(`
    <header><h2>Aggiungi al menu</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody stack">
      <div><b>${esc(r.title)}</b></div>
      <label class="field"><span>Giorno</span><select id="pd">${days.map((d) => `<option value="${isoDate(d)}">${DAY_NAMES[(d.getDay() + 6) % 7]} ${d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</option>`).join('')}</select></label>
      <label class="field"><span>Pasto</span><select id="pm">${MEALS.map(([k, l]) => `<option value="${k}" ${k === 'cena' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </div>
    <footer><button class="btn" data-close>Annulla</button><button class="btn primary" id="pok">Aggiungi</button></footer>`);
  m.el.querySelector('#pok').onclick = () => {
    store.upsert('plan', { date: m.el.querySelector('#pd').value, meal: m.el.querySelector('#pm').value, recipeId: r.id, servings: r.servings });
    m.close();
    toast('Aggiunta al menu');
  };
}

// ===================== IMPOSTAZIONI =====================
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });

/** Parametri dopo "?" nell'indirizzo (#/settings?setup=…). */
function hashParams() {
  const h = location.hash, i = h.indexOf('?');
  return Object.fromEntries(new URLSearchParams(i >= 0 ? h.slice(i + 1) : ''));
}

/** Link che apre l'app su un altro dispositivo con utente e repository già compilati (senza token). */
function setupLink() {
  const g = store.state.settings.gh;
  const data = btoa(unescape(encodeURIComponent(JSON.stringify({ o: g.owner, r: g.repo, b: g.branch, p: g.path }))));
  return location.origin + location.pathname + '#/settings?setup=' + encodeURIComponent(data);
}

export function settingsView(el) {
  const s = store.state.settings, meta = store.state.meta;
  const params = hashParams();
  let g = s.gh, incoming = null;
  if (params.setup) {
    try {
      const d = JSON.parse(decodeURIComponent(escape(atob(params.setup))));
      if (d.o && d.r) { incoming = d; g = { ...s.gh, owner: d.o, repo: d.r, branch: d.b || 'main', path: d.p || 'ricettario.json' }; }
    } catch { toast('Link di configurazione non valido'); }
  }
  const wa = s.wa || {};
  const recipes = store.list('recipes');
  const appUrl = location.origin + location.pathname;
  const bookmarklet = `javascript:(()=>{const L=[...document.querySelectorAll('script[type="application/ld+json"]')].map(s=>s.textContent).filter(t=>/Recipe/.test(t));const m=document.querySelector('meta[property="og:image"]');const sel=String(getSelection());const p={u:location.href,t:document.title,i:m?m.content:'',l:L,s:sel||(L.length?'':document.body.innerText.slice(0,12000))};window.open('${appUrl}#/import?bm='+encodeURIComponent(JSON.stringify(p)),'_blank')})()`;
  const theme = (() => { try { return localStorage.getItem('theme') || ''; } catch { return ''; } })();
  const standalone = matchMedia('(display-mode: standalone)').matches;

  el.innerHTML = `
    <div class="page-head"><h1>Altro</h1></div>
    ${incoming ? `<div class="card mb" style="background:var(--sea-soft);border-color:transparent">${ic('info')} <b>Configurazione ricevuta</b> per il repository <code>${esc(incoming.o)}/${esc(incoming.r)}</code>.
      Ho già compilato i campi qui sotto: incolla il <b>tuo token</b> GitHub (vedi “Come configurarla” più sotto) e premi <b>Salva</b>.</div>` : ''}

    <h2 class="group-h">Famiglia e condivisione</h2>
    <div class="card stack">
      <h3>${ic('users')}Lista condivisa in famiglia</h3>
      <p class="small" style="margin:0">Se anche un’altra persona usa il Ricettario collegato allo <b>stesso repository</b>, ricette, dispensa, menu e lista della spesa restano allineati su entrambi i telefoni: quando uno spunta un prodotto al supermercato, l’altro lo vede dopo pochi secondi.</p>
      ${isConfigured() ? `
      <ol class="small" style="margin:0;padding-left:20px">
        <li>Su GitHub, nel repository <code>${esc(s.gh.repo)}</code>, vai su <i>Settings → Collaborators</i> e invita l’account GitHub dell’altra persona (oppure usate lo stesso account).</li>
        <li>L’altra persona crea il <b>suo</b> token fine-grained (stessi permessi: <i>Contents: Read and write</i> solo su quel repository). È meglio non condividere il tuo.</li>
        <li>Mandale il link qui sotto: aprendolo, l’app si configura da sola e le chiede solo il token.</li>
      </ol>
      <div class="row">
        <button class="btn wa" data-act="setup-wa">${WA_ICON} Invia il link su WhatsApp</button>
        <button class="btn" data-act="setup-copy">Copia il link</button>
      </div>
      <p class="small muted" style="margin:0">Il link contiene solo utente e nome del repository, mai il token.</p>`
      : '<p class="small muted" style="margin:0">Prima collega la sincronizzazione (in “Dati e sincronizzazione”, qui sotto): poi qui troverai il link da mandare all’altra persona.</p>'}
    </div>

    <div class="card stack" id="wa-card">
      <h3>${ic('chat')}WhatsApp</h3>
      <p class="muted small" style="margin:0">Scegli a chi mandare di solito la lista della spesa: il pulsante WhatsApp aprirà direttamente la sua chat. Per mandarla a un gruppo o a qualcun altro resta disponibile il pulsante “altro contatto”.</p>
      <div class="grid-form">
        <label class="field"><span>Nome</span><input type="text" id="wa-name" value="${esc(wa.name || '')}" placeholder="Es. Marta"></label>
        <label class="field"><span>Numero di telefono</span><input type="tel" id="wa-phone" value="${esc(wa.phone || '')}" placeholder="333 123 4567" inputmode="tel"></label>
      </div>
      <div class="row"><button class="btn primary" data-act="wa-save">Salva contatto</button>
        ${wa.phone ? '<button class="btn" data-act="wa-test">Prova</button><button class="btn ghost danger" data-act="wa-clear">Rimuovi</button>' : ''}
        <span class="small muted">Senza prefisso internazionale viene usato +39. Il contatto resta salvato solo su questo dispositivo.</span></div>
    </div>


    <h2 class="group-h">Dati e sincronizzazione</h2>
    <div class="card stack" id="gh-card">
      <h3>${ic('cloud')}Sincronizzazione tra dispositivi</h3>
      <p class="muted small" style="margin:0">I dati sono salvati sul dispositivo e, se configuri GitHub, anche in un file <code>${esc(g.path || 'ricettario.json')}</code> nel tuo repository privato: così ritrovi tutto su PC, tablet e telefono.</p>
      <div class="small ${meta.lastError ? '' : 'muted'}" id="ghstatus" style="${meta.lastError ? 'color:var(--danger)' : ''}">
        ${isConfigured() ? `Ultima sincronizzazione: ${fmtDateTime(meta.lastSync)}${meta.dirty ? ' · modifiche locali da inviare' : ''}${meta.lastError ? `<br>Ultimo tentativo non riuscito: ${esc(meta.lastError)}` : ''}` : 'Non ancora collegata: i dati restano solo su questo dispositivo.'}
      </div>
      ${isConfigured() ? '<div class="row"><button class="btn primary" data-act="sync">' + ic('refresh') + 'Sincronizza ora</button></div>' : ''}
      <details class="gh-setup" id="gh-setup" ${isConfigured() && !incoming && !meta.lastError ? '' : 'open'}>
      <summary>${isConfigured() ? 'Impostazioni di collegamento a GitHub' : 'Collega GitHub'}</summary>
      <form id="gh" class="grid-form" autocomplete="off">
        <label class="field"><span>Utente / organizzazione</span><input type="text" name="owner" value="${esc(g.owner)}" placeholder="il-tuo-utente"></label>
        <label class="field"><span>Repository dati (privato)</span><input type="text" name="repo" value="${esc(g.repo)}" placeholder="ricettario-dati"></label>
        <label class="field"><span>Branch</span><input type="text" name="branch" value="${esc(g.branch)}"></label>
        <label class="field"><span>File</span><input type="text" name="path" value="${esc(g.path)}"></label>
        <label class="field" style="grid-column:1/-1"><span>Token di accesso</span>
          <input type="password" name="token" value="${esc(g.token)}" placeholder="github_pat_…" autocomplete="off" aria-describedby="token-help">
          <small class="field-help" id="token-help">Token “fine-grained” con il permesso <b>Contents: Read and write</b>, solo su questo repository.</small></label>
        <label class="field"><span>Nome di questo dispositivo</span><input type="text" name="deviceName" value="${esc(s.deviceName)}" placeholder="${esc(guessDevice())}"></label>
        <label class="check" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="autoSync" ${s.autoSync ? 'checked' : ''}> Sincronizza automaticamente</label>
      </form>
      <div class="row">
        <button class="btn primary" data-act="save">Salva</button>
        <button class="btn" data-act="test">Verifica connessione</button>
      </div>
      <details class="small"><summary>Come configurarla (5 minuti)</summary>
        <ol>
          <li>Su GitHub crea un <b>nuovo repository privato</b>, ad esempio <code>ricettario-dati</code> (puoi lasciarlo vuoto, ma spunta “Add a README” così ha già un branch <code>main</code>).</li>
          <li>Vai su <i>Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token</i>.</li>
          <li>In <i>Repository access</i> scegli <b>Only select repositories</b> e seleziona solo il repository dei dati.</li>
          <li>In <i>Permissions → Repository permissions</i> imposta <b>Contents: Read and write</b>. Scegli una scadenza (es. 1 anno).</li>
          <li>Copia il token, incollalo qui sopra con utente e nome del repository, premi <b>Salva</b> e poi <b>Verifica connessione</b>.</li>
          <li>Ripeti la configurazione su ogni dispositivo (il token resta salvato solo sul dispositivo, non nel repository).</li>
        </ol>
        <p>Il file è un normale JSON leggibile: GitHub conserva la cronologia di ogni modifica, quindi puoi sempre recuperare una versione precedente.</p>
      </details>
      </details>
    </div>

    <div class="card stack">
      <h3>${ic('archive')}Backup</h3>
      <div class="row">
        <button class="btn" data-act="export">${ic('download')}Esporta tutto (JSON)</button>
        <label class="btn">${ic('upload')}Importa backup<input type="file" accept=".json,application/json" id="importfile" hidden></label>
        <button class="btn" data-act="samples">${ic('book')}Aggiungi ricette di esempio</button>
      </div>
      <p class="small muted" style="margin:0">L’importazione unisce i dati del file a quelli esistenti (non cancella nulla).</p>
    </div>
    <div class="card stack">
      <h3>${ic('chart')}Statistiche</h3>
      <div class="kpis">
        <div class="kpi"><b>${recipes.length}</b><span class="small muted">ricette</span></div>
        <div class="kpi"><b>${recipes.filter((r) => r.favorite).length}</b><span class="small muted">preferite</span></div>
        <div class="kpi"><b>${recipes.reduce((a, r) => a + (r.cookedCount || 0), 0)}</b><span class="small muted">volte ai fornelli</span></div>
        <div class="kpi"><b>${store.list('pantry').length}</b><span class="small muted">in dispensa</span></div>
      </div>
      ${topCooked(recipes)}
    </div>


    <h2 class="group-h">App</h2>
    <div class="card stack" id="ver-card">
      <h3>${ic('phone')}App e aspetto</h3>
      <div class="ver-box">
        <div><span class="small muted">Versione installata</span><b id="ver-num">…</b></div>
        <div class="row">
          <button class="btn" data-act="ver-check">${ic('refresh')}Controlla aggiornamenti</button>
          <button class="btn ghost" data-act="ver-force" title="Riscarica l’app dal server">Forza aggiornamento</button>
        </div>
      </div>
      <p class="small muted" style="margin:0">L’app si aggiorna da sola: quando pubblichi una versione nuova compare l’avviso <b>Aggiorna</b>. “Forza aggiornamento” riscarica tutti i file dell’app; ricette, spesa e impostazioni restano al loro posto.</p>
      ${standalone ? '<p class="small muted" style="margin:0">' + ic('check') + ' Stai usando l’app installata.</p>' : `<div class="row"><button class="btn" data-act="install">${ic('download')}Installa l’app</button>
        <span class="small muted">Su Android: menu ⋮ di Chrome → “Installa app” / “Aggiungi a schermata Home”. Su PC: icona di installazione nella barra degli indirizzi.</span></div>`}
      <label class="field" style="max-width:260px"><span>Tema</span><select id="theme">
        <option value="" ${!theme ? 'selected' : ''}>Automatico</option><option value="light" ${theme === 'light' ? 'selected' : ''}>Chiaro</option><option value="dark" ${theme === 'dark' ? 'selected' : ''}>Scuro</option></select></label>
    </div>

    <div class="card stack">
      <h3>${ic('globe')}Importare ricette dal web</h3>
      <p class="small" style="margin:0"><b>Su PC:</b> trascina questo pulsante nella barra dei preferiti. Quando sei su una pagina con una ricetta, cliccalo: la ricetta si apre nel Ricettario pronta da salvare (puoi anche selezionare prima il testo da importare).</p>
      <div><a class="bookmarklet" href="${esc(bookmarklet)}" data-bm-hint>🍝 Salva nel Ricettario</a></div>
      <p class="small" style="margin:0"><b>Su Android:</b> installa l’app (vedi sopra), poi in Chrome apri una ricetta e usa <i>Condividi → Ricettario</i>.</p>
    </div>


    <details class="card adv">
      <summary><h2 class="group-h">Avanzate</h2></summary>
      <div class="stack">
        <label class="field"><span>Proxy per scaricare le pagine delle ricette ({url} viene sostituito con il link)</span><input type="text" id="proxy" value="${esc(s.proxy)}"></label>
        <div class="row"><button class="btn danger" data-act="wipe">Cancella i dati da questo dispositivo</button>
        <span class="small muted">I dati su GitHub non vengono toccati.</span></div>
      </div>
    </details>
    <p class="small muted center">Ricettario · i tuoi dati restano tuoi</p>`;

  if (!isConfigured()) {
    // Finché la sincronizzazione non è configurata, è la prima cosa da fare: la sezione va in cima
    const hs = [...el.querySelectorAll(':scope > h2.group-h')];
    const fam = hs.find((h) => h.textContent.startsWith('Famiglia')), dati = hs.find((h) => h.textContent.startsWith('Dati'));
    if (fam && dati) { const move = [dati]; for (let n = dati.nextElementSibling; n && !n.matches('h2.group-h, details'); n = n.nextElementSibling) move.push(n); fam.before(...move); }
  }
  el.querySelector('[data-bm-hint]')?.addEventListener('click', (e) => { e.preventDefault(); toast('Trascina questo pulsante nella barra dei preferiti del browser: non va cliccato qui.', 6000); });
  const form = el.querySelector('#gh');
  const readForm = () => {
    const f = new FormData(form);
    return {
      gh: {
        owner: String(f.get('owner')).trim(), repo: String(f.get('repo')).trim(), branch: String(f.get('branch')).trim() || 'main',
        path: String(f.get('path')).trim() || 'ricettario.json', token: String(f.get('token')).trim(),
      },
      deviceName: String(f.get('deviceName')).trim(), autoSync: !!f.get('autoSync'),
    };
  };
  const status = el.querySelector('#ghstatus');
  const redraw = () => settingsView(fresh(el));
  appVersion().then((v) => { const n = el.querySelector('#ver-num'); if (n) n.textContent = v || 'non disponibile'; });
  if (params.focus === 'ver') setTimeout(() => el.querySelector('#ver-card')?.scrollIntoView({ block: 'start' }), 50);
  if (params.focus === 'gh') setTimeout(() => { el.querySelector('#gh-setup')?.setAttribute('open', ''); el.querySelector('#gh-card')?.scrollIntoView({ block: 'start' }); }, 50);
  if (params.focus === 'wa') setTimeout(() => { el.querySelector('#wa-card')?.scrollIntoView({ block: 'start' }); el.querySelector(wa.phone ? '#wa-phone' : '#wa-name')?.focus(); }, 50);

  el.querySelector('#proxy').addEventListener('change', (e) => store.saveSettings({ proxy: e.target.value.trim() || store.DEFAULT_SETTINGS.proxy }));
  el.querySelector('#theme').addEventListener('change', (e) => {
    const v = e.target.value;
    try { v ? localStorage.setItem('theme', v) : localStorage.removeItem('theme'); } catch {}
    if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme;
  });
  el.querySelector('#importfile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !Array.isArray(data.recipes)) throw new Error('formato');
      const merged = store.mergeData(store.state.data, data);
      store.replaceData(merged, { dirty: true });
      store.state.meta.localChangedAt = now();
      toast(`Backup importato: ${store.list('recipes').length} ricette totali`);
      redraw();
    } catch { toast('File non valido'); }
  });

  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) return;
    if (a === 'ver-check') {
      e.target.closest('button').disabled = true;
      const r = await checkForUpdate();
      e.target.closest('button').disabled = false;
      toast(r === 'found' ? 'Nuova versione trovata: premi “Aggiorna” in basso' : r === 'offline' ? 'Sei offline: riprova con la connessione' : `Hai già l’ultima versione (${await appVersion() || '—'}) ✓`, 4000);
      return;
    }
    if (a === 'ver-force') {
      if (await confirmDialog('Riscaricare l’app dal server? Ricette, spesa e impostazioni non vengono toccate.', 'Aggiorna ora')) forceUpdate();
      return;
    }
    if (a === 'wa-save') {
      const phone = el.querySelector('#wa-phone').value.trim();
      const name = el.querySelector('#wa-name').value.trim();
      if (phone && normPhone(phone).length < 8) { toast('Numero non valido'); return; }
      await store.saveSettings({ wa: phone ? { phone, name } : {} });
      toast(phone ? 'Contatto WhatsApp salvato' : 'Contatto rimosso');
      redraw();
    } else if (a === 'wa-clear') { await store.saveSettings({ wa: {} }); toast('Contatto rimosso'); redraw(); }
    else if (a === 'wa-test') shareWhatsApp('Ciao! Da adesso ti mando la lista della spesa da qui 🛒', wa.phone);
    else if (a === 'setup-wa' || a === 'setup-copy') {
      const link = setupLink();
      if (a === 'setup-wa') shareWhatsApp(`Ho collegato il Ricettario per condividere ricette e lista della spesa 🍝\nApri questo link e inserisci il tuo token GitHub:\n${link}`);
      else { try { await navigator.clipboard.writeText(link); toast('Link copiato'); } catch { toast('Impossibile copiare'); } }
    } else if (a === 'save') {
      await store.saveSettings(readForm());
      if (params.setup) history.replaceState(null, '', location.pathname + location.search + '#/settings');
      toast('Impostazioni salvate');
      if (isConfigured()) { try { await sync(); toast('Sincronizzato ✓'); } catch (err) { toast(err.message, 5000); } }
      redraw();
    } else if (a === 'test') {
      await store.saveSettings(readForm());
      status.innerHTML = ic('hourglass') + ' Verifico…';
      status.style.color = '';
      try {
        const r = await testConnection();
        status.innerHTML = `${ic('check-circle')} Connessione riuscita. Repository ${r.private ? 'privato' : '<b style="color:var(--danger)">PUBBLICO (attenzione: i dati sarebbero visibili a tutti)</b>'}.
          ${r.canPush === false ? '<br><b style="color:var(--danger)">Il token non ha il permesso di scrittura.</b>' : ''}
          ${r.exists ? `<br>Trovato il file dati con ${r.recipes} ricette.` : '<br>Il file dati verrà creato alla prima sincronizzazione.'}`;
      } catch (err) { status.innerHTML = `${ic('alert')} ${esc(err instanceof TypeError ? NET_ERROR : err.message)}`; status.style.color = 'var(--danger)'; }
    } else if (a === 'sync') {
      try { const r = await sync(); toast(r.pushed ? 'Sincronizzato ✓ (dati inviati)' : 'Sincronizzato ✓ (già aggiornato)'); } catch (err) { toast(err.message, 5000); }
      redraw();
    } else if (a === 'install') {
      if (installEvt) { installEvt.prompt(); installEvt = null; }
      else toast('Usa il menu del browser: “Installa app” o “Aggiungi a schermata Home”', 4500);
    } else if (a === 'export') {
      download(`ricettario-backup-${isoDate(new Date())}.json`, store.serialize(store.state.data));
    } else if (a === 'samples') { loadSamples(); redraw(); }
    else if (a === 'wipe') {
      const warn = store.state.meta.dirty && isConfigured() ? ' Ci sono modifiche non ancora inviate a GitHub che andranno perse.' : !isConfigured() ? ' Non hai configurato GitHub: i dati andranno persi definitivamente (esporta prima un backup).' : '';
      if (await confirmDialog(`Cancellare tutti i dati salvati su questo dispositivo?${warn}`, 'Cancella', true)) {
        store.replaceData(store.emptyData(), { dirty: false });
        store.state.meta.lastSync = 0;
        await store.saveMeta();
        toast('Dati locali cancellati');
        redraw();
      }
    }
  });
}

function topCooked(recipes) {
  const top = recipes.filter((r) => r.cookedCount).sort((a, b) => b.cookedCount - a.cookedCount).slice(0, 5);
  if (!top.length) return '';
  return `<div class="small"><b>Le più cucinate:</b> ${top.map((r) => `<a href="#/r/${r.id}">${esc(r.title)}</a> (${r.cookedCount})`).join(' · ')}</div>`;
}
