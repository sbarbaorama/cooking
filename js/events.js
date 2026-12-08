// Eventi: il menu di un'occasione speciale (brunch, cena, festa…), con la sua spesa e il menu da condividere
import * as store from './store.js';
import { esc, uid, now, toast, confirmDialog, isoDate, fmtQty, minToText, recipeEmoji, shareWhatsApp, WA_ICON } from './utils.js';
import { parseIngredient, isGroupHeader } from './parser.js';
import { tokens, ingredientName, prepareHave, findHave, aisleOf, AISLE_ORDER, normText } from './match.js';
import { normUnit, addShoppingItems, shoppingText, pickRecipe, openModal, thumb, hydrateImages } from './ui.js';
import { profile } from './menu.js';
import { setBack } from './backlink.js';
import { setDraft } from './views.js';
import { ic } from './icons.js';

const fresh = (el) => { const n = el.cloneNode(false); el.replaceWith(n); return n; };

// ===== Tipi di occasione e esigenze degli ospiti =====
export const KINDS = {
  brunch: { label: 'Brunch', icon: 'coffee', courses: ['Salato', 'Dolce', 'Frutta', 'Bevande'], time: '11:30' },
  cena: { label: 'Cena', icon: 'wine', courses: ['Antipasto', 'Primo', 'Secondo', 'Contorno', 'Dolce'], time: '20:00' },
  aperitivo: { label: 'Aperitivo', icon: 'cocktail', courses: ['Stuzzichini', 'Taglieri', 'Drink'], time: '19:00' },
  compleanno: { label: 'Compleanno', icon: 'cake', courses: ['Buffet salato', 'Torta', 'Bevande'], time: '16:30' },
  feste: { label: 'Natale e feste', icon: 'tree', courses: ['Antipasti', 'Primo', 'Secondo', 'Contorni', 'Dolci'], time: '13:00' },
  libero: { label: 'Da zero', icon: 'pencil', courses: ['Piatti'], time: '' },
};

const DIETS = [
  ['veg', 'Vegetariani', 'vegetariano', 'vegetariani'],
  ['vegan', 'Vegani', 'vegano', 'vegani'],
  ['gf', 'Senza glutine', 'senza glutine', 'senza glutine'],
  ['lf', 'Senza lattosio', 'senza lattosio', 'senza lattosio'],
];

const GLUTEN = /\b(farin(?!a di (?:riso|mais|ceci|mandorl|cocco|grano saraceno|castagn|lenticch))|pasta|pane|pangrattat|semol|orzo|farro|cuscus|couscous|biscott|brise|sfogli|frolla|cracker|grissin|piadin|crostin|focacc|seitan|bulgur|lievito madre|birra|cornett|brioche|pan di spagna|savoiard|tortill|gnocch|spaghett|penne|fusill|lasagn|tagliatell|raviol|tortellin|panettone|pandoro|colomba|wafer|cereali)/;
const DAIRY = /\b(latte(?! di (?:cocco|mandorl|soia|riso|avena))|burro|panna|formagg|parmigian|grana|pecorin|mozzarell|ricott|mascarpon|yogurt|besciamell|stracchin|gorgonzol|fontin|scamorz|provol|burrat|stracciatell|emmental|asiago|taleggio|philadelphia|caciocavall|crescenza|squacquerone)/;
const ANIMAL = /\b(uov|uova|tuorl|album|miele|gelatina|colla di pesce)/;

function recipeHay(r) {
  return normText([r.title, (r.ingredients || []).filter((l) => !isGroupHeader(l)).join(' ')].join(' '));
}

/** Avvisi di un piatto rispetto alle esigenze degli ospiti (es. ['glutine']). */
function dishWarnings(r, diets) {
  if (!r) return [];
  const h = recipeHay(r);
  const p = profile(r);
  const out = [];
  if ((diets.veg || diets.vegan) && (p.meat || p.fish)) out.push(p.meat ? 'carne' : 'pesce');
  else if (diets.vegan && (DAIRY.test(h) || ANIMAL.test(h))) out.push('non vegano');
  if (diets.gf && GLUTEN.test(h)) out.push('glutine');
  if (diets.lf && !diets.vegan && DAIRY.test(h)) out.push('lattosio');
  return out;
}

/** Il piatto va bene per quell'esigenza? */
function dishFits(r, key) {
  const h = recipeHay(r);
  const p = profile(r);
  if (key === 'veg') return !p.meat && !p.fish;
  if (key === 'vegan') return !p.meat && !p.fish && !DAIRY.test(h) && !ANIMAL.test(h);
  if (key === 'gf') return !GLUTEN.test(h);
  if (key === 'lf') return !DAIRY.test(h);
  return true;
}

// ===== Utilità =====
const allDishes = (ev) => ev.courses.flatMap((c) => c.dishes);
const recipeOf = (d) => (d.recipeId ? store.get('recipes', d.recipeId) : null);
const toMin = (t) => { const m = /^(\d{1,2})[:.](\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
const fmtMin = (m) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
const dateObj = (ev) => (ev.date ? new Date(ev.date + 'T00:00') : null);
const daysTo = (ev) => (ev.date ? Math.round((dateObj(ev) - new Date(isoDate(new Date()) + 'T00:00')) / 86400000) : null);
const isPast = (ev) => ev.date && ev.date < isoDate(new Date());

function longDate(ev, { weekday = true } = {}) {
  const d = dateObj(ev);
  if (!d) return 'Data da decidere';
  return d.toLocaleDateString('it-IT', { weekday: weekday ? 'long' : undefined, day: 'numeric', month: 'long', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function whenText(ev) {
  const n = daysTo(ev);
  if (n == null) return '';
  if (n === 0) return 'oggi';
  if (n === 1) return 'domani';
  if (n > 1) return `tra ${n} giorni`;
  return '';
}

/** Etichetta usata nella lista della spesa ("per Brunch con amici 13/12"). */
function shopLabel(ev) {
  const d = dateObj(ev);
  return d ? `${ev.title} ${d.getDate()}/${d.getMonth() + 1}` : ev.title;
}

function dishMeta(d, r) {
  if (!r) return d.buy ? 'da comprare' : 'piatto libero';
  const base = r.servings || d.servings;
  const f = base ? d.servings / base : 1;
  return `${Math.abs(f - 1) < 0.01 ? 'dose della ricetta' : `×${(Math.round(f * 10) / 10).toLocaleString('it-IT')} della ricetta`} · ${d.servings} ${d.servings === 1 ? 'porzione' : 'porzioni'}`;
}

function dietChips(ev) {
  return DIETS.filter(([k]) => ev.diets?.[k]).map(([k, , one, many]) => {
    const n = ev.diets[k];
    return `<span class="chip ${k === 'gf' || k === 'lf' ? 'warn' : 'ok'}">${n} ${n === 1 ? one : many}</span>`;
  }).join('');
}

function newEvent(base = {}) {
  const kind = base.kind || 'brunch';
  return {
    title: '', kind, date: '', time: KINDS[kind].time, guests: 6, diets: {}, note: '', shoppedAt: null,
    courses: KINDS[kind].courses.map((name) => ({ id: uid(), name, dishes: [] })),
    ...base,
  };
}

function saveEvent(ev) { store.upsert('events', ev); }

// ===================== ELENCO =====================
export function switchTabs(active) {
  return `<div class="tabs switch no-print" role="tablist">
    <a href="#/plan" role="tab" aria-selected="${active === 'week'}" class="${active === 'week' ? 'on' : ''}">${ic('calendar')}Settimana</a>
    <a href="#/events" role="tab" aria-selected="${active === 'events'}" class="${active === 'events' ? 'on' : ''}">${ic('sparkles')}Eventi</a></div>`;
}

export function eventsView(el) {
  const all = store.list('events');
  const upcoming = all.filter((e) => !isPast(e)).sort((a, b) => (a.date || '9999') .localeCompare(b.date || '9999') || (a.time || '').localeCompare(b.time || ''));
  const past = all.filter(isPast).sort((a, b) => b.date.localeCompare(a.date));

  const progress = (ev) => {
    const total = ev.courses.length;
    const filled = ev.courses.filter((c) => c.dishes.length).length;
    return { total, filled, dishes: allDishes(ev).length };
  };
  const hero = (ev) => {
    const p = progress(ev);
    const w = whenText(ev);
    return `<a class="ev-hero" href="#/ev/${ev.id}">
      <div class="row"><span class="ev-kicker grow">${esc(KINDS[ev.kind]?.label || 'Evento')}</span>${w ? `<span class="ev-pill">${w}</span>` : ''}</div>
      <span class="ev-title">${esc(ev.title)}</span>
      <span class="ev-sub">${esc(cap(longDate(ev)))}${ev.time ? ` · ${esc(ev.time)}` : ''} · ${ev.guests} ospiti</span>
      <div class="chips">
        <span class="ev-tag">${p.dishes} ${p.dishes === 1 ? 'piatto' : 'piatti'} in ${p.filled} ${p.filled === 1 ? 'portata' : 'portate'}</span>
        ${p.dishes ? (ev.shoppedAt ? '<span class="ev-tag ok">Spesa fatta ✓</span>' : '<span class="ev-tag warn">Spesa da fare</span>') : ''}
      </div></a>`;
  };
  const card = (ev) => {
    const p = progress(ev);
    const w = whenText(ev);
    return `<a class="ev-card" href="#/ev/${ev.id}">
      <div class="row"><span class="ev-name grow">${ic(KINDS[ev.kind]?.icon || 'sparkles')}${esc(ev.title)}</span><span class="small muted">${ev.date ? esc(longDate(ev, { weekday: false })) : 'senza data'} · ${ev.guests} ospiti</span></div>
      <div class="meter"><div style="width:${p.total ? Math.round((p.filled / p.total) * 100) : 0}%"></div></div>
      <span class="small muted">${p.filled === p.total && p.total ? `Menu completo · ${p.dishes} piatti` : `Menu da completare: ${p.filled} portate su ${p.total}`}${w ? ` · ${w}` : ''}</span></a>`;
  };

  el.innerHTML = `
    <div class="page-head"><h1>Eventi</h1>${upcoming.length ? '<a class="btn primary" href="#/events/new">＋ Nuovo evento</a>' : ''}</div>
    ${switchTabs('events')}
    ${upcoming.length ? `<h2 class="ev-section">In programma</h2><div class="ev-list">${hero(upcoming[0])}${upcoming.slice(1).map(card).join('')}</div>`
      : `<div class="empty"><span class="big">${ic('sparkles')}</span><b>Nessun evento in programma</b><br>Un brunch, una cena con amici, un compleanno: crea il menu, calcola la spesa per tutti gli ospiti e condividilo.<div class="mt"><a class="btn primary" href="#/events/new">＋ Crea il primo evento</a></div></div>`}
    ${past.length ? `<h2 class="ev-section">Passati</h2><div class="ev-list">${past.map((ev) => `
      <div class="ev-past">
        <a class="grow" href="#/ev/${ev.id}"><b>${esc(ev.title)}</b><span class="small muted">${esc(longDate(ev, { weekday: false }))} · ${ev.guests} ospiti · ${allDishes(ev).length} piatti</span>
          ${ev.note ? `<span class="ev-note">“${esc(ev.note)}”</span>` : ''}</a>
        <a class="btn sm" href="#/events/new?from=${ev.id}">Riusa</a>
      </div>`).join('')}</div>` : ''}`;
}

// ===================== NUOVO EVENTO =====================
function dietPickerHTML(diets) {
  return DIETS.map(([k, label]) => {
    const n = diets[k] || 0;
    return n
      ? `<span class="chip on ev-diet">${label}<button type="button" data-dm="${k}" aria-label="Meno ${label.toLowerCase()}">−</button><b>${n}</b><button type="button" data-dp="${k}" aria-label="Più ${label.toLowerCase()}">+</button></span>`
      : `<button type="button" class="chip" data-dp="${k}">＋ ${label}</button>`;
  }).join('');
}

/** Gestisce i clic sulle esigenze; restituisce true se ha cambiato qualcosa. */
function dietClick(e, diets) {
  const p = e.target.closest('[data-dp]'), m = e.target.closest('[data-dm]');
  if (p) { diets[p.dataset.dp] = (diets[p.dataset.dp] || 0) + 1; return true; }
  if (m) { diets[m.dataset.dm] = Math.max(0, (diets[m.dataset.dm] || 0) - 1); if (!diets[m.dataset.dm]) delete diets[m.dataset.dm]; return true; }
  return false;
}

export function newEventView(el, params = {}) {
  const src = params.from ? store.get('events', params.from) : null;
  const ev = src
    ? newEvent({ title: src.title.replace(/\s+\d{4}$/, ''), kind: src.kind, time: src.time, guests: src.guests, diets: { ...src.diets } })
    : newEvent();
  let kind = src ? 'riusa' : ev.kind;

  const draw = () => {
    el.innerHTML = `
      <div class="page-head"><a class="btn ghost" href="#/events">Annulla</a><h1>${src ? 'Riusa un evento' : 'Nuovo evento'}</h1></div>
      <form class="card stack ev-form" autocomplete="off">
        ${src ? `<div class="ev-reuse">${ic('repeat')} Riparti dal menu di <b>${esc(src.title)}</b> (${esc(longDate(src, { weekday: false }))}): ${allDishes(src).length} piatti in ${src.courses.length} portate.${src.note ? `<br><span class="ev-note">“${esc(src.note)}”</span>` : ''}</div>` : ''}
        <label class="field"><span>Nome</span><input type="text" name="title" required maxlength="80" placeholder="Es. Brunch con amici" value="${esc(ev.title)}"></label>
        <div class="ev-when">
          <label class="field"><span>Data</span><input type="date" name="date" value="${esc(ev.date)}"></label>
          <label class="field"><span>Ora</span><input type="time" name="time" value="${esc(ev.time)}"></label>
          <label class="field"><span>Ospiti</span><input type="number" name="guests" min="1" max="200" value="${ev.guests}"></label>
        </div>
        ${src ? '' : `<div><div class="opt-lab">Che occasione è?</div>
          <div class="kind-grid">${Object.entries(KINDS).map(([k, x]) => `<button type="button" class="kind ${kind === k ? 'on' : ''}" data-kind="${k}"><b>${ic(x.icon)}${x.label}</b><span>${x.courses.join(' · ')}</span></button>`).join('')}</div>
          ${store.list('events').some(isPast) || store.list('events').length ? '<a class="small" href="#/events">oppure riusa un evento passato →</a>' : ''}</div>`}
        <div><div class="opt-lab">Esigenze degli ospiti</div><div class="chips" id="diets">${dietPickerHTML(ev.diets)}</div></div>
        <div class="row"><span class="grow"></span><button class="btn primary" type="submit">${src ? 'Crea e modifica il menu' : 'Crea evento e scegli i piatti'}</button></div>
      </form>`;
  };
  draw();
  const form = () => el.querySelector('form');
  const readForm = () => {
    const f = new FormData(form());
    ev.title = String(f.get('title') || '').trim();
    ev.date = String(f.get('date') || '');
    ev.time = String(f.get('time') || '');
    ev.guests = Math.max(1, Math.min(200, parseInt(f.get('guests'), 10) || 1));
  };
  el.addEventListener('click', (e) => {
    const k = e.target.closest('[data-kind]');
    if (k) {
      readForm();
      const prevDefault = KINDS[kind]?.time;
      kind = k.dataset.kind;
      if (!ev.time || ev.time === prevDefault) ev.time = KINDS[kind].time;
      if (!ev.title) form().title.placeholder = `Es. ${KINDS[kind].label === 'Da zero' ? 'Festa in giardino' : KINDS[kind].label + ' con amici'}`;
      draw();
      return;
    }
    if (dietClick(e, ev.diets)) el.querySelector('#diets').innerHTML = dietPickerHTML(ev.diets);
  });
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    readForm();
    if (!ev.title) { form().title.focus(); toast('Dai un nome all’evento'); return; }
    if (src) {
      // Stessi piatti; le porzioni pensate "per tutti" seguono il nuovo numero di ospiti
      ev.kind = src.kind;
      ev.courses = src.courses.map((c) => ({ id: uid(), name: c.name, dishes: c.dishes.map((d) => ({ ...d, id: uid(), servings: d.servings === src.guests ? ev.guests : d.servings })) }));
    } else {
      ev.kind = kind;
      ev.courses = KINDS[kind].courses.map((name) => ({ id: uid(), name, dishes: [] }));
    }
    saveEvent(ev);
    location.hash = '#/ev/' + ev.id;
  });
}

// ===================== PAGINA DELL'EVENTO =====================
const MAKE_AHEAD = /torta|crostat|tiramis|semifredd|panna cotta|cheesecake|biscott|budin|mousse|gelat|ragu|brodo|marmellat|confettur|terrin|vitello tonnato|parfait|zuppa inglese|charlotte|salame di cioccolato/;

/** Programma di preparazione: si cucina una cosa alla volta, ma cotture e riposi possono sovrapporsi.
 *  Dati personalizzati in ev.prep: order (ordine), day (giorno: 0, -1, -2), at (inizio fissato, minuti), dur ({ tot, active }). */
const DAY_MIN = -2; // si può anticipare fino a due giorni prima
const AHEAD_START = 17 * 60; // il giorno prima si comincia nel pomeriggio
const TABLE = 15; // apparecchiare e preparare da bere

/** Durata totale e tempo di lavoro attivo (il resto è cottura o riposo, in cui si può fare altro). */
function prepDur(ev, r) {
  const own = ev.prep?.dur?.[r.id];
  const p = r.prepTime || 0, c = r.cookTime || 0;
  let tot = r.totalTime || (p + c) || 0;
  let active = p || (tot ? Math.max(10, Math.round(tot * 0.4 / 5) * 5) : 0);
  if (!tot) { tot = 30; active = 20; }
  active = Math.min(active, tot);
  if (own?.tot) tot = own.tot;
  if (own?.active != null) active = own.active;
  return { tot, active: Math.min(active, tot), auto: !own?.tot && own?.active == null, known: !!(r.totalTime || p || c) };
}

function prepPlan(ev) {
  const P = ev.prep || {};
  const items = [];
  const seen = new Set();
  for (const d of allDishes(ev)) {
    const r = recipeOf(d);
    if (!r || seen.has(r.id)) continue;
    seen.add(r.id);
    const dur = prepDur(ev, r);
    const ahead = MAKE_AHEAD.test(normText(`${r.title} ${r.category || ''}`)) || dur.tot >= 240;
    items.push({ r, ...dur, day: ahead ? -1 : 0, pin: P.at?.[r.id] ?? null });
  }
  // Ordine automatico: prima ciò che richiede più tempo
  items.sort((a, b) => (a.day < 0 ? 0 : b.tot - a.tot));
  for (const x of items) if (P.day?.[x.r.id] != null) x.day = Math.max(DAY_MIN, Math.min(0, P.day[x.r.id]));
  if (P.order) { const pos = (x) => { const i = P.order.indexOf(x.r.id); return i < 0 ? Infinity : i; }; items.sort((a, b) => pos(a) - pos(b)); }

  const start = toMin(ev.time);
  const groups = [];
  for (let day = DAY_MIN; day <= 0; day++) {
    const list = items.filter((x) => x.day === day);
    const from = P.from?.[day] ?? null; // ora di inizio dei lavori scelta per quel giorno
    let busyUntil = null;
    if (from != null || day < 0 || start == null) {
      // In avanti dall'ora di inizio: uno dopo l'altro, si attacca appena finito il lavoro attivo
      let t = from ?? (day < 0 ? AHEAD_START : 9 * 60);
      for (const x of list) { x.at = x.pin ?? t; t = Math.max(t, x.at + x.active); }
      busyUntil = t;
    } else {
      // Il giorno stesso: all'indietro dall'ora dell'evento, tutto pronto per l'inizio
      let free = start - TABLE - 5; // prima di apparecchiare
      for (let i = list.length - 1; i >= 0; i--) {
        const x = list[i];
        x.at = x.pin ?? Math.floor(Math.min(start - x.tot, free - x.active) / 5) * 5;
        free = Math.min(free, x.at);
      }
    }
    for (const x of list) x.end = x.at + x.tot;
    list.sort((a, b) => a.at - b.at);
    // Controlli: lavoro attivo sovrapposto, piatto pronto dopo l'inizio, troppo presto
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      x.warn = [];
      const clash = list.find((y, j) => j !== i && y.at <= x.at && x.at < y.at + y.active && (y.at < x.at || j < i));
      if (clash) x.warn.push(`mentre prepari ${clash.r.title}`);
      if (day === 0 && start != null && x.end > start) x.warn.push(`pronto alle ${fmtMin(x.end)}, dopo l’inizio`);
      if (x.at < 0 || x.at >= 24 * 60) x.warn.push('orario fuori dalla giornata');
      else if (day === 0 && x.at < 6 * 60) x.warn.push('molto presto: anticipalo al giorno prima?');
    }
    // Apparecchiare: 20 minuti prima, o appena finito di cucinare se si è in ritardo
    const table = day === 0 && start != null ? Math.max(start - TABLE - 5, busyUntil ?? 0) : null;
    groups.push({ day, items: list, from, first: list.length ? list[0].at : from, table });
  }
  const custom = !!(P.order || (P.at && Object.keys(P.at).length) || (P.from && Object.keys(P.from).length));
  return { groups, start, custom, flat: groups.flatMap((g) => g.items) };
}

const fmtT = (m) => fmtMin(((m % 1440) + 1440) % 1440);

function prepHTML(ev) {
  const { groups, start, custom, flat } = prepPlan(ev);
  if (!flat.length) return '<p class="small muted" style="margin:0">Aggiungi delle ricette: qui comparirà l’ordine in cui prepararle, calcolato dai loro tempi.</p>';
  const d = dateObj(ev);
  const dayName = (x) => x.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric' }).toUpperCase();
  const LABEL = { '-2': 'DUE GIORNI PRIMA', '-1': 'IL GIORNO PRIMA' };
  const row = (x, g, i) => {
    const first = i === 0, last = i === g.items.length - 1;
    const canUp = !(first && g.day === DAY_MIN), canDown = !(last && g.day === 0);
    const upTitle = first ? (g.day === -1 ? 'Sposta a due giorni prima' : 'Sposta al giorno prima') : 'Sposta prima';
    const downTitle = last ? (g.day === -1 ? 'Sposta al giorno dell’evento' : 'Sposta al giorno dopo') : 'Sposta dopo';
    const passive = x.tot - x.active;
    return `<div class="prep-row ${x.warn.length ? 'clash' : ''}" data-rid="${x.r.id}">
      <button class="prep-time" data-act="preptime" title="Cambia orario e durata">${fmtT(x.at)}${x.pin != null ? '<i aria-label="orario fissato">' + ic('pin') + '</i>' : ''}</button>
      <span class="grow"><a href="#/r/${x.r.id}">${esc(x.r.title)}</a>
        <span class="small muted prep-dur">${minToText(x.tot)}${passive > 0 ? ` · ${minToText(x.active)} di lavoro` : ''}${x.auto && !x.known ? ' (stima)' : ''} · pronto alle ${fmtT(x.end)}</span>
        ${x.warn.map((w) => `<span class="small prep-warn">${ic('alert')}${esc(w)}</span>`).join('')}</span>
      <span class="prep-ctl no-print"><button data-act="preptime" title="Cambia orario e durata" aria-label="Cambia orario e durata">${ic('clock')}</button><button data-pm="-1" ${canUp ? '' : 'disabled'} title="${upTitle}" aria-label="${upTitle}">${ic(first && canUp ? 'arrow-top' : 'arrow-up')}</button><button data-pm="1" ${canDown ? '' : 'disabled'} title="${downTitle}" aria-label="${downTitle}">${ic(last && canDown ? 'arrow-bottom' : 'arrow-down')}</button></span></div>`;
  };
  let h = '';
  for (const g of groups) {
    const shopRow = g.day === -1 && !ev.shoppedAt && allDishes(ev).length;
    if (!g.items.length && !shopRow) continue;
    if (g.day < 0) h += `<div class="prep-head">${d ? dayName(new Date(d.getTime() + g.day * 86400000)) + ' · ' : ''}${LABEL[g.day]}</div>`;
    else h += `<div class="prep-head">${d ? dayName(d) + ' · ' : ''}${start != null ? `${KINDS[ev.kind]?.label.toUpperCase() || 'EVENTO'} ALLE ${ev.time}` : 'IL GIORNO DELL’EVENTO'}</div>`;
    if (g.items.length) h += `<button class="linkbtn prep-start no-print" data-act="prepfrom" data-day="${g.day}">${ic('alarm')}Inizio lavori: <b>${fmtT(g.first)}</b>${g.from != null ? ' ' + ic('pin') : ' (calcolato)'} · cambia</button>`;
    if (shopRow) h += `<div class="prep-row"><b class="prep-time">—</b><span><a href="#/ev/${ev.id}/spesa">Fai la spesa per l’evento</a></span></div>`;
    h += g.items.map((x, i) => row(x, g, i)).join('');
    if (g.table != null && g.items.length) h += `<div class="prep-row"><b class="prep-time">${fmtT(g.table)}</b><span>Apparecchia e prepara da bere</span></div>`;
  }
  return h + `<p class="small muted" style="margin:10px 0 0">${custom
    ? 'Ordine e orari scelti da te. <button class="linkbtn" data-act="prepreset">Ripristina il calcolo automatico</button>'
    : 'Calcolato per una persona che cucina una cosa alla volta: cotture e riposi si sovrappongono, il lavoro attivo no. Tocca l’orario per cambiarlo, con ↑ e ↓ cambi ordine e giorno.'}</p>`;
}

/** Sposta una ricetta nel programma: dentro il suo giorno, oppure al giorno prima/dopo se è in cima/in fondo. */
function movePrep(ev, rid, dir) {
  const { groups } = prepPlan(ev);
  const g = groups.find((x) => x.items.some((i) => i.r.id === rid));
  if (!g) return false;
  const i = g.items.findIndex((x) => x.r.id === rid);
  const j = i + dir;
  const at = { ...(ev.prep?.at || {}) };
  delete at[rid]; // chi si sposta perde l'orario fissato, e così il vicino con cui si scambia
  if (j >= 0 && j < g.items.length) { delete at[g.items[j].r.id]; [g.items[i], g.items[j]] = [g.items[j], g.items[i]]; }
  else {
    const to = groups.find((x) => x.day === g.day + dir);
    if (!to) return false;
    const [x] = g.items.splice(i, 1);
    if (dir < 0) to.items.push(x); else to.items.unshift(x);
  }
  const flat = groups.flatMap((x) => x.items.map((it) => ({ id: it.r.id, day: x.day })));
  ev.prep = { ...ev.prep, order: flat.map((x) => x.id), day: Object.fromEntries(flat.map((x) => [x.id, x.day])), at };
  return true;
}

/** Ora in cui si cominciano le preparazioni di un giorno: i piatti si susseguono da lì. */
function prepFromDialog(ev, day) {
  const g = prepPlan(ev).groups.find((x) => x.day === day);
  return new Promise((resolve) => {
    let changed = false;
    const m = openModal(`
      <header><h2>Inizio lavori</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <form class="mbody stack" autocomplete="off">
        <label class="field"><span>A che ora cominci a cucinare?</span><input type="time" name="from" value="${g?.first != null ? fmtT(g.first) : '14:00'}"></label>
        <p class="small muted" style="margin:0">I piatti si susseguono da quest’ora, uno dopo l’altro. ${day === 0 ? 'Con il calcolo automatico, invece, si parte all’indietro dall’ora dell’evento perché tutto sia pronto all’ultimo momento.' : 'In automatico si comincia alle 17:00.'}</p>
      </form>
      <footer><button class="btn ghost" data-act="auto">Calcolo automatico</button><span class="grow"></span><button class="btn" data-close>Annulla</button><button class="btn primary" data-act="ok">Salva</button></footer>`,
    { onClose: () => resolve(changed) });
    const f = m.el.querySelector('form');
    const set = (v) => {
      const from = { ...(ev.prep?.from || {}) };
      if (v == null) delete from[day]; else from[day] = v;
      ev.prep = { ...ev.prep, from };
      // Con un'ora di inizio i piatti seguono l'ordine: gli orari fissati a mano di quel giorno decadono
      if (v != null && ev.prep.at && g) { ev.prep.at = { ...ev.prep.at }; for (const x of g.items) delete ev.prep.at[x.r.id]; }
      saveEvent(ev); changed = true; m.close();
    };
    m.el.querySelector('[data-act=auto]').onclick = () => set(null);
    const ok = () => { const v = toMin(f.from.value); if (v == null) { f.from.focus(); return; } set(v); };
    m.el.querySelector('[data-act=ok]').onclick = ok;
    f.onsubmit = (e) => { e.preventDefault(); ok(); };
  });
}

/** Orario di inizio e durata di una ricetta nel programma. Restituisce true se ha cambiato qualcosa. */
function prepTimeDialog(ev, rid) {
  const x = prepPlan(ev).flat.find((i) => i.r.id === rid);
  if (!x) return Promise.resolve(false);
  const r = x.r;
  return new Promise((resolve) => {
    let changed = false;
    const m = openModal(`
      <header><h2>${esc(r.title)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <form class="mbody stack" autocomplete="off">
        <div class="ev-when">
          <label class="field"><span>Inizio</span><input type="time" name="at" value="${fmtT(x.at)}"></label>
          <label class="field"><span>Durata (min)</span><input type="number" name="tot" min="5" max="2880" step="5" value="${x.tot}"></label>
          <label class="field"><span>Lavoro (min)</span><input type="number" name="active" min="0" max="2880" step="5" value="${x.active}"></label>
        </div>
        <p class="small muted" style="margin:0">Il <b>lavoro</b> è il tempo in cui sei impegnato ai fornelli; il resto (cottura in forno, lievitazione, riposo in frigo) lascia libero di preparare altro. Pronto alle <b id="pt-end">${fmtT(x.end)}</b>.</p>
        ${x.pin != null ? '<p class="small" style="margin:0">' + ic('pin') + ' Orario fissato da te: gli altri piatti si organizzano attorno.</p>' : ''}
        <label class="row small"><input type="checkbox" name="save"> Aggiorna anche i tempi della ricetta</label>
      </form>
      <footer><button class="btn ghost" data-act="auto">Calcola in automatico</button><span class="grow"></span><button class="btn" data-close>Annulla</button><button class="btn primary" data-act="ok">Salva</button></footer>`,
    { onClose: () => resolve(changed) });
    const f = m.el.querySelector('form');
    const upd = () => { const a = toMin(f.at.value); m.el.querySelector('#pt-end').textContent = a != null ? fmtT(a + (+f.tot.value || 0)) : '—'; };
    f.addEventListener('input', upd);
    const P = () => (ev.prep = { ...ev.prep, at: { ...(ev.prep?.at || {}) }, dur: { ...(ev.prep?.dur || {}) } });
    m.el.querySelector('[data-act=auto]').onclick = () => {
      const p = P(); delete p.at[rid]; delete p.dur[rid];
      saveEvent(ev); changed = true; m.close();
    };
    const ok = () => {
      const p = P();
      const tot = Math.max(5, Math.round(+f.tot.value || x.tot));
      const active = Math.min(tot, Math.max(0, Math.round(+f.active.value || 0)));
      if (tot !== x.tot || active !== x.active) p.dur[rid] = { tot, active };
      const at = toMin(f.at.value);
      if (at != null && at !== x.at) {
        // Il piatto si mette in fila in base al nuovo orario, così gli altri si organizzano prima e dopo
        const groups = prepPlan(ev).groups; // orari attuali degli altri, prima di fissare questo
        p.at[rid] = at;
        const g = groups.find((y) => y.items.some((i) => i.r.id === rid));
        const others = g.items.filter((i) => i.r.id !== rid);
        const k = others.findIndex((i) => i.at > at);
        others.splice(k < 0 ? others.length : k, 0, x);
        g.items = others;
        const flat = groups.flatMap((y) => y.items.map((i) => ({ id: i.r.id, day: y.day })));
        p.order = flat.map((y) => y.id);
        p.day = Object.fromEntries(flat.map((y) => [y.id, y.day]));
      }
      if (f.save.checked) {
        store.upsert('recipes', { ...r, prepTime: active || null, cookTime: tot - active || null, totalTime: tot });
        delete p.dur[rid];
      }
      saveEvent(ev); changed = true; m.close();
    };
    m.el.querySelector('[data-act=ok]').onclick = ok;
    f.onsubmit = (e) => { e.preventDefault(); ok(); };
  });
}

export function eventView(el, id) {
  const ev = store.get('events', id);
  if (!ev) { el.innerHTML = '<div class="empty"><span class="big">' + ic('help') + '</span>Evento non trovato.<br><a href="#/events">Torna agli eventi</a></div>'; return; }
  const shop = eventShopping(ev);
  const toBuy = shop.filter((i) => !i.have).length;
  const inHouse = shop.filter((i) => i.have).length;
  const activeDiets = DIETS.filter(([k]) => ev.diets?.[k]);
  const recipes = allDishes(ev).map(recipeOf).filter(Boolean);
  setBack({ ev: ev.id, title: ev.title }); // dalle ricette aperte qui si torna all'evento

  el.innerHTML = `
    ${switchTabs('events')}
    <header class="ev-head">
      <div class="grow">
        <span class="ev-kicker accent">${esc([KINDS[ev.kind]?.label, longDate(ev), ev.time && `ore ${ev.time}`].filter(Boolean).join(' · '))}</span>
        <h1>${esc(ev.title)}</h1>
        <div class="row">
          <div class="servings"><button data-g="-1" aria-label="Meno ospiti">−</button><span>${ev.guests} ${ev.guests === 1 ? 'ospite' : 'ospiti'}</span><button data-g="1" aria-label="Più ospiti">＋</button></div>
          ${dietChips(ev)}
          ${activeDiets.length && recipes.length ? `<span class="small muted">${activeDiets.map(([k, , one]) => `${recipes.filter((r) => dishFits(r, k)).length}/${recipes.length} piatti ${one === 'vegetariano' ? 'vegetariani' : one === 'vegano' ? 'vegani' : one}`).join(' · ')}</span>` : ''}
        </div>
      </div>
      <div class="row ev-actions">
        <button class="btn" data-act="edit">Modifica</button>
        <a class="btn" href="#/events/new?from=${ev.id}">${ic('repeat')}Riusa</a>
        <a class="btn" href="#/ev/${ev.id}/menu">${ic('mail')}Condividi menu</a>
        <a class="btn primary" href="#/ev/${ev.id}/spesa">${ic('cart')}Aggiungi alla spesa</a>
      </div>
    </header>
    <div class="ev-cols">
      <section class="ev-courses" aria-label="Portate">
        ${ev.courses.map((c) => `
          <div class="course" data-c="${c.id}">
            <div class="course-head"><h2>${esc(c.name)}</h2><span class="small muted">${c.dishes.length ? `${c.dishes.length} ${c.dishes.length === 1 ? 'piatto' : 'piatti'}` : ''}</span>
              <button class="btn ghost icon sm" data-act="delcourse" title="Elimina la portata" aria-label="Elimina la portata ${esc(c.name)}">${ic('x')}</button></div>
            ${c.dishes.map((d) => {
              const r = recipeOf(d);
              const warns = dishWarnings(r, ev.diets || {});
              return `<div class="dish" data-d="${d.id}">
                ${r ? thumb(r, 'ev-thumb') : `<div class="ev-thumb">${ic(d.buy ? 'bag' : 'plate')}</div>`}
                <div class="grow"><div class="dish-title">${r ? `<a href="#/r/${r.id}">${esc(r.title)}</a>` : `<button class="linkbtn" data-act="free" title="Crea o collega la ricetta">${esc(d.title || '?')}</button>`}</div>
                  <div class="small muted">${esc(dishMeta(d, r))}</div>
                  ${warns.length ? `<div class="chips dish-warn">${warns.map((w) => `<span class="chip warn sm-chip">${esc(w)}</span>`).join('')}</div>` : ''}</div>
                <div class="dish-ctl">
                  ${r ? `<button data-sv="-1" title="Meno porzioni" aria-label="Meno porzioni">−</button><button data-sv="1" title="Più porzioni" aria-label="Più porzioni">＋</button>`
                    : `<button data-act="buy" class="${d.buy ? 'on' : ''}" title="${d.buy ? 'Non è da comprare' : 'Da comprare già pronto'}" aria-label="Da comprare">${ic('bag')}</button>`}
                  <button data-act="deldish" title="Togli dal menu" aria-label="Togli dal menu">${ic('x')}</button>
                </div></div>`;
            }).join('')}
            <button class="add-dish" data-act="adddish">＋ Aggiungi piatto</button>
          </div>`).join('')}
        <button class="course add-course" data-act="addcourse">＋ Aggiungi portata</button>
      </section>
      <aside class="ev-side">
        <div class="ev-shopcard">
          <span class="ev-kicker">Spesa per l’evento</span>
          ${shop.length ? `<div class="row ev-nums"><div><b>${toBuy}</b>da comprare</div><div><b>${inHouse}</b>già in casa</div></div>
            <span class="small">Quantità calcolate per le porzioni di ogni piatto e sommate tra le ricette.${ev.shoppedAt ? ' Già aggiunta alla lista ✓' : ''}</span>
            <a href="#/ev/${ev.id}/spesa">Rivedi e aggiungi →</a>` : '<span class="small">Aggiungi i piatti: qui vedrai cosa comprare per tutti gli ospiti.</span>'}
        </div>
        <div class="card"><h2 class="ev-h2">Programma di preparazione</h2>${prepHTML(ev)}</div>
        <div class="card"><h2 class="ev-h2">${isPast(ev) ? 'Com’è andata?' : 'Note'}</h2>
          <textarea id="ev-note" rows="3" placeholder="${isPast(ev) ? 'Cosa è piaciuto, cosa rifare, quanto è avanzato… Lo ritroverai quando riusi l’evento.' : 'Chi porta cosa, allergie, idee per la tavola…'}">${esc(ev.note || '')}</textarea></div>
      </aside>
    </div>`;
  hydrateImages(el);

  const redraw = () => eventView(fresh(el), id);
  el.querySelector('#ev-note').addEventListener('change', (e) => { ev.note = e.target.value.trim(); saveEvent(ev); toast('Nota salvata'); });
  el.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-g]');
    if (g) {
      const old = ev.guests;
      ev.guests = Math.max(1, ev.guests + +g.dataset.g);
      for (const d of allDishes(ev)) if (d.servings === old) d.servings = ev.guests;
      saveEvent(ev);
      redraw();
      return;
    }
    const sv = e.target.closest('[data-sv]');
    const dishEl = e.target.closest('[data-d]');
    const course = ev.courses.find((c) => c.id === e.target.closest('[data-c]')?.dataset.c);
    const dish = dishEl && course?.dishes.find((d) => d.id === dishEl.dataset.d);
    if (sv && dish) { dish.servings = Math.max(1, dish.servings + +sv.dataset.sv); saveEvent(ev); redraw(); return; }
    const pm = e.target.closest('[data-pm]');
    if (pm) { if (movePrep(ev, pm.closest('[data-rid]').dataset.rid, +pm.dataset.pm)) { saveEvent(ev); redraw(); } return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (!a) return;
    if (a === 'deldish' && dish) { course.dishes = course.dishes.filter((d) => d !== dish); saveEvent(ev); redraw(); }
    else if (a === 'buy' && dish) { dish.buy = !dish.buy; saveEvent(ev); redraw(); }
    else if (a === 'free' && dish) { if (await freeDishDialog(ev, course, dish)) redraw(); }
    else if (a === 'prepfrom') { if (await prepFromDialog(ev, +e.target.closest('[data-day]').dataset.day)) redraw(); }
    else if (a === 'prepreset') { ev.prep = ev.prep?.dur ? { dur: ev.prep.dur } : undefined; if (!ev.prep) delete ev.prep; saveEvent(ev); redraw(); }
    else if (a === 'preptime') { if (await prepTimeDialog(ev, e.target.closest('[data-rid]').dataset.rid)) redraw(); }
    else if (a === 'adddish' && course) {
      const res = await pickRecipe(`${course.name}: aggiungi un piatto`);
      if (res?.recipe) course.dishes.push({ id: uid(), recipeId: res.recipe.id, servings: ev.guests });
      else if (res?.free) course.dishes.push({ id: uid(), title: res.free, servings: ev.guests, buy: false });
      else return;
      saveEvent(ev);
      redraw();
    } else if (a === 'delcourse' && course) {
      if (course.dishes.length && !(await confirmDialog(`Eliminare la portata “${course.name}” e ${course.dishes.length === 1 ? 'il suo piatto' : `i suoi ${course.dishes.length} piatti`}?`, 'Elimina', true))) return;
      ev.courses = ev.courses.filter((c) => c !== course);
      saveEvent(ev);
      redraw();
    } else if (a === 'addcourse') {
      const name = await askText('Nuova portata', 'Nome della portata', { placeholder: 'Es. Antipasti, Formaggi, Caffè…' });
      if (!name) return;
      ev.courses.push({ id: uid(), name, dishes: [] });
      saveEvent(ev);
      redraw();
    } else if (a === 'edit') {
      if (await editEventDialog(ev)) redraw();
    }
  });
}

/** Piatto libero: scrivere la ricetta, importarla, cercarla sul web o collegarne una già salvata. */
function freeDishDialog(ev, course, dish) {
  return new Promise((resolve) => {
    let acting = false;
    const m = openModal(`
      <header><h2>${esc(dish.title)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <div class="mbody stack">
        <p class="small muted" style="margin:0">È un piatto libero, senza ricetta. Aggiungi la ricetta: verrà collegata al menu e i suoi ingredienti entreranno nella spesa dell’evento.</p>
        <ul class="pick-list">
          <li><button data-f="write">${ic('pencil')}Scrivi la ricetta<span class="small muted">Si apre l’editor con il nome già compilato</span></button></li>
          <li><button data-f="import">${ic('clipboard')}Incolla o importa da un link</button></li>
          <li><button data-f="web">${ic('search')}Cerca “${esc(dish.title)}” sul web</button></li>
          <li><button data-f="link">${ic('book')}Usa una ricetta che hai già</button></li>
          <li><button data-f="rename">${ic('type')}Rinomina il piatto</button></li>
        </ul>
      </div>`, { onClose: () => { if (!acting) resolve(false); } });
    m.el.addEventListener('click', async (e) => {
      const f = e.target.closest('[data-f]')?.dataset.f;
      if (!f) return;
      acting = true;
      m.close();
      const pending = { ev: ev.id, title: ev.title, course: course.id, dish: dish.id };
      if (f === 'write') { setBack(pending); setDraft({ title: dish.title, servings: dish.servings, _fromDish: true }); location.hash = '#/new'; resolve(false); }
      else if (f === 'import') { setBack(pending); location.hash = '#/import'; resolve(false); }
      else if (f === 'web') { setBack(pending); location.hash = `#/import?web=name&q=${encodeURIComponent(dish.title)}`; resolve(false); }
      else if (f === 'link') {
        const res = await pickRecipe(`Ricetta per “${dish.title}”`, { allowFree: false });
        if (!res?.recipe) { resolve(false); return; }
        dish.recipeId = res.recipe.id; delete dish.title; delete dish.buy;
        saveEvent(ev);
        toast('Ricetta collegata ✓');
        resolve(true);
      } else if (f === 'rename') {
        const name = await askText('Rinomina il piatto', 'Nome del piatto', { value: dish.title, ok: 'Salva' });
        if (name) { dish.title = name; saveEvent(ev); }
        resolve(!!name);
      }
    });
  });
}

function askText(title, label, { placeholder = '', value = '', ok: okLabel = 'Aggiungi' } = {}) {
  return new Promise((resolve) => {
    let val = null;
    const m = openModal(`
      <header><h2>${esc(title)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <form class="mbody"><label class="field"><span>${esc(label)}</span><input type="text" id="ask" maxlength="60" placeholder="${esc(placeholder)}" value="${esc(value)}"></label></form>
      <footer><button class="btn" data-close>Annulla</button><button class="btn primary" id="ask-ok">${esc(okLabel)}</button></footer>`, { onClose: () => resolve(val) });
    const inp = m.el.querySelector('#ask');
    const ok = () => { val = inp.value.trim() || null; m.close(); };
    m.el.querySelector('#ask-ok').onclick = ok;
    m.el.querySelector('form').onsubmit = (e) => { e.preventDefault(); ok(); };
    setTimeout(() => inp.focus(), 50);
  });
}

function editEventDialog(ev) {
  return new Promise((resolve) => {
    let changed = false;
    const diets = { ...(ev.diets || {}) };
    const m = openModal(`
      <header><h2>Modifica evento</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <form class="mbody stack" id="ev-edit">
        <label class="field"><span>Nome</span><input type="text" name="title" required maxlength="80" value="${esc(ev.title)}"></label>
        <div class="ev-when two">
          <label class="field"><span>Data</span><input type="date" name="date" value="${esc(ev.date || '')}"></label>
          <label class="field"><span>Ora</span><input type="time" name="time" value="${esc(ev.time || '')}"></label>
        </div>
        <div><div class="opt-lab">Esigenze degli ospiti</div><div class="chips" id="diets">${dietPickerHTML(diets)}</div></div>
      </form>
      <footer><button class="btn ghost danger" data-del>Elimina evento</button><span class="grow"></span><button class="btn" data-close>Annulla</button><button class="btn primary" data-ok>Salva</button></footer>`,
    { onClose: () => resolve(changed) });
    m.el.addEventListener('click', async (e) => {
      if (dietClick(e, diets)) { m.el.querySelector('#diets').innerHTML = dietPickerHTML(diets); return; }
      if (e.target.closest('[data-ok]')) {
        const f = new FormData(m.el.querySelector('form'));
        const title = String(f.get('title') || '').trim();
        if (!title) { toast('Il nome non può essere vuoto'); return; }
        Object.assign(ev, { title, date: String(f.get('date') || ''), time: String(f.get('time') || ''), diets });
        saveEvent(ev);
        changed = true;
        m.close();
      } else if (e.target.closest('[data-del]')) {
        m.close();
        if (await confirmDialog(`Eliminare l’evento “${ev.title}”? Le ricette restano nel ricettario.`, 'Elimina', true)) {
          const copy = structuredClone(ev);
          store.remove('events', ev.id);
          location.hash = '#/events';
          toast('Evento eliminato', 5000, { label: 'Annulla', fn: () => { store.upsert('events', copy); location.hash = '#/ev/' + copy.id; } });
        }
      }
    });
    m.el.querySelector('form').onsubmit = (e) => { e.preventDefault(); m.el.querySelector('[data-ok]').click(); };
  });
}

// ===================== SPESA DELL'EVENTO =====================
/**
 * Ingredienti di tutto il menu: quantità riportate alle porzioni di ogni piatto e sommate tra le ricette.
 * `have` dice se c'è già in casa ('pantry' = in dispensa, 'staple' = sempre in casa).
 */
function eventShopping(ev) {
  const S = prepareHave(store.state.data.prefs.staples.map((name) => ({ name })));
  const H = prepareHave(store.list('pantry'));
  const map = new Map();
  for (const d of allDishes(ev)) {
    const r = recipeOf(d);
    if (!r) {
      if (d.buy && d.title) map.set('free:' + d.id, { key: tokens(d.title).join(' ') || 'free:' + d.id, name: d.title, qty: null, unit: '', extras: [], from: ['già pronto'], have: null });
      continue;
    }
    const factor = r.servings ? d.servings / r.servings : 1;
    for (const line of r.ingredients || []) {
      const p = parseIngredient(line);
      if (p.header || !p.raw) continue;
      const name = ingredientName(p) || p.raw;
      const tok = tokens(name);
      const key = tok.join(' ') || normText(name);
      if (!key) continue;
      const [unit, mult] = normUnit(p.unit);
      const qty = p.qty != null ? p.qty * mult * factor : null;
      let it = map.get(key);
      if (!it) {
        it = { key, name, qty: null, unit: '', extras: [], from: [], have: tok.length ? (findHave(tok, S) ? 'staple' : findHave(tok, H) ? 'pantry' : null) : null };
        map.set(key, it);
      }
      if (qty != null) {
        if (it.qty == null && !it.extras.length) { it.qty = qty; it.unit = unit; }
        else if (it.qty != null && it.unit === unit) it.qty += qty;
        else {
          const ex = it.extras.find((x) => x.unit === unit);
          if (ex) ex.qty += qty; else it.extras.push({ qty, unit });
        }
      }
      if (!it.from.includes(r.title)) it.from.push(r.title);
    }
  }
  return [...map.values()].map((it) => ({ ...it, qty: it.qty != null ? roundQty(it.qty, it.unit) : null, extra: it.extras.map((x) => `${fmtQty(roundQty(x.qty, x.unit))} ${x.unit}`.trim()).join(' + ') }));
}

/** Arrotonda le quantità grandi a valori comodi da comprare (es. 1237 g → 1250 g). */
function roundQty(q, unit) {
  if ((unit === 'g' || unit === 'ml') && q > 50) return Math.ceil(q / (q > 500 ? 50 : 10)) * (q > 500 ? 50 : 10);
  if (!unit && q > 1) return Math.ceil(q - 0.05);
  return Math.round(q * 100) / 100;
}

const shopSel = new Map(); // id evento → Set delle chiavi escluse/incluse a mano

export function eventShopView(el, id) {
  const ev = store.get('events', id);
  if (!ev) { el.innerHTML = '<div class="empty">Evento non trovato.<br><a href="#/events">Torna agli eventi</a></div>'; return; }
  const items = eventShopping(ev);
  if (!shopSel.has(id)) shopSel.set(id, new Set(items.filter((i) => !i.have).map((i) => i.key)));
  const sel = shopSel.get(id);
  const buy = items.filter((i) => !i.have);
  const home = items.filter((i) => i.have);
  const n = items.filter((i) => sel.has(i.key)).length;
  const row = (i) => `<label class="shop-item ${sel.has(i.key) ? '' : 'off'}" data-k="${esc(i.key)}">
      <input type="checkbox" ${sel.has(i.key) ? 'checked' : ''}>
      <span class="txt">${esc(shoppingText(i))}<span class="from">${i.have === 'pantry' ? 'in dispensa · ' : i.have === 'staple' ? 'sempre in casa · ' : ''}${esc(i.from.join(', '))}</span></span></label>`;
  const groups = (list) => {
    const g = {};
    for (const it of list) (g[aisleOf(it.name)] ||= []).push(it);
    return AISLE_ORDER.filter((a) => g[a]).map((a) => `<div class="shop-group"><h3>${esc(a)}</h3>${g[a].map(row).join('')}</div>`).join('');
  };

  el.innerHTML = `
    <div class="page-head"><a class="btn icon" href="#/ev/${ev.id}" aria-label="Torna all’evento">‹</a><h1>Spesa per l’evento</h1></div>
    <p class="muted" style="margin-top:-12px">${esc(ev.title)} · ${ev.guests} ${ev.guests === 1 ? 'persona' : 'persone'}${ev.date ? ' · ' + esc(longDate(ev)) : ''}</p>
    ${items.length ? `
      <div class="ev-stats"><div class="card"><b>${buy.length}</b> da comprare</div><div class="card ok"><b>${home.length}</b> già in casa</div></div>
      ${groups(buy)}
      ${home.length ? `<details class="ev-home"${home.some((i) => sel.has(i.key)) ? ' open' : ''}><summary>${home.length} ${home.length === 1 ? 'prodotto' : 'prodotti'} già in casa (${esc(home.slice(0, 3).map((i) => i.name.toLowerCase()).join(', '))}${home.length > 3 ? '…' : ''})</summary>
        <p class="small muted">Non vengono aggiunti alla lista: spunta quelli di cui ti serve una scorta in più.</p>${groups(home)}</details>` : ''}
      <div class="ev-bar">
        <button class="btn primary" data-act="add" ${n ? '' : 'disabled'}>${ic('cart')}Aggiungi ${n} ${n === 1 ? 'prodotto' : 'prodotti'} alla spesa</button>
        <span class="small muted">Nella lista saranno segnati «per ${esc(shopLabel(ev))}»</span>
      </div>`
    : `<div class="empty"><span class="big">${ic('cart')}</span>Il menu non ha ancora ricette.<br><a href="#/ev/${ev.id}">Aggiungi i piatti</a></div>`}`;

  el.addEventListener('change', (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    if (e.target.checked) sel.add(k); else sel.delete(k);
    eventShopView(fresh(el), id);
  });
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')?.dataset.act !== 'add') return;
    const chosen = items.filter((i) => sel.has(i.key));
    const count = addShoppingItems(chosen, shopLabel(ev));
    ev.shoppedAt = now();
    saveEvent(ev);
    shopSel.delete(id);
    location.hash = '#/ev/' + ev.id;
    toast(`${count} ${count === 1 ? 'prodotto aggiunto' : 'prodotti aggiunti'} alla spesa`, 5000, { label: 'Apri la lista', fn: () => { location.hash = '#/shopping'; } });
  });
}

// ===================== MENU DA CONDIVIDERE =====================
const CARD_STYLES = [['classico', 'Classico'], ['rustico', 'Rustico'], ['festivo', 'Festivo']];
let cardStyle = null;

function dishName(d) { return recipeOf(d)?.title || d.title || ''; }

function menuText(ev) {
  const lines = [`🍽️ *${ev.title}*`];
  const when = [ev.date && cap(longDate(ev)), ev.time && `ore ${ev.time}`].filter(Boolean).join(' · ');
  if (when) lines.push(`_${when}_`);
  for (const c of ev.courses.filter((x) => x.dishes.length)) {
    lines.push('', `*${c.name}*`, ...c.dishes.map((d) => `• ${dishName(d)}`));
  }
  const notes = DIETS.filter(([k]) => ev.diets?.[k]).map(([, , one]) => one);
  if (notes.length) lines.push('', `_Pensato anche per chi mangia ${notes.join(' e ')}: chiedete pure!_`);
  return lines.join('\n');
}

export function eventMenuView(el, id) {
  const ev = store.get('events', id);
  if (!ev) { el.innerHTML = '<div class="empty">Evento non trovato.<br><a href="#/events">Torna agli eventi</a></div>'; return; }
  const style = cardStyle || { brunch: 'classico', aperitivo: 'rustico', compleanno: 'festivo', feste: 'festivo' }[ev.kind] || 'classico';
  const courses = ev.courses.filter((c) => c.dishes.length);
  const diets = DIETS.filter(([k]) => ev.diets?.[k]).map(([, , one]) => one);
  el.innerHTML = `
    <div class="page-head no-print"><a class="btn icon" href="#/ev/${ev.id}" aria-label="Torna all’evento">‹</a><h1>Menu da condividere</h1></div>
    <div class="menu-wrap">
      <article class="menu-card ${style}">
        <span class="mc-when">${esc([ev.date && longDate(ev).toUpperCase(), ev.time].filter(Boolean).join(' · '))}</span>
        <h2>${esc(ev.title)}</h2>
        <span class="mc-orn" aria-hidden="true">${style === 'festivo' ? '✶ ✶ ✶' : style === 'rustico' ? '~ ❦ ~' : '✦ ✦ ✦'}</span>
        ${courses.length ? courses.map((c) => `<div class="mc-course"><span>${esc(c.name)}</span><p>${c.dishes.map((d) => esc(dishName(d))).join(' · ')}</p></div>`).join('')
          : '<p class="muted">Il menu è ancora vuoto.</p>'}
        ${diets.length ? `<em>Pensato anche per chi mangia ${esc(diets.join(' e '))}</em>` : ''}
      </article>
      <div class="chips no-print" style="justify-content:center">${CARD_STYLES.map(([k, l]) => `<button class="chip ${k === style ? 'on' : ''}" data-style="${k}">${l}</button>`).join('')}</div>
      <div class="row no-print" style="justify-content:center">
        <button class="btn wa" data-act="wa">${WA_ICON} Invia su WhatsApp</button>
        <button class="btn" data-act="copy">Copia testo</button>
        <button class="btn" data-act="print">${ic('printer')}Stampa / PDF</button>
      </div>
    </div>`;
  el.addEventListener('click', async (e) => {
    const s = e.target.closest('[data-style]');
    if (s) { cardStyle = s.dataset.style; eventMenuView(fresh(el), id); return; }
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'wa') shareWhatsApp(menuText(ev));
    else if (a === 'copy') { try { await navigator.clipboard.writeText(menuText(ev)); toast('Menu copiato negli appunti'); } catch { toast('Impossibile copiare'); } }
    else if (a === 'print') window.print();
  });
}

// ===================== DA UNA RICETTA =====================
/** Finestra "aggiungi questa ricetta a un evento". */
export function eventAddDialog(r) {
  const events = store.list('events').filter((e) => !isPast(e)).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  if (!events.length) { toast('Nessun evento in programma: creane uno nella sezione Eventi', 4000); return; }
  const m = openModal(`
    <header><h2>Aggiungi a un evento</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody stack">
      <div><b>${esc(recipeEmoji(r))} ${esc(r.title)}</b></div>
      <label class="field"><span>Evento</span><select id="ev-sel">${events.map((e) => `<option value="${e.id}">${esc(e.title)}${e.date ? ' · ' + esc(longDate(e, { weekday: false })) : ''}</option>`).join('')}</select></label>
      <label class="field"><span>Portata</span><select id="ev-course"></select></label>
    </div>
    <footer><button class="btn" data-close>Annulla</button><button class="btn primary" id="ev-ok">Aggiungi</button></footer>`);
  const sel = m.el.querySelector('#ev-sel'), cs = m.el.querySelector('#ev-course');
  const fill = () => { const ev = store.get('events', sel.value); cs.innerHTML = ev.courses.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join(''); };
  fill();
  sel.onchange = fill;
  m.el.querySelector('#ev-ok').onclick = () => {
    const ev = store.get('events', sel.value);
    const c = ev.courses.find((x) => x.id === cs.value);
    if (!c) return;
    c.dishes.push({ id: uid(), recipeId: r.id, servings: ev.guests });
    saveEvent(ev);
    m.close();
    toast(`Aggiunta a “${ev.title}”`, 4000, { label: 'Apri', fn: () => { location.hash = '#/ev/' + ev.id; } });
  };
}
