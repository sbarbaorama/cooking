// Schermate delle ricette: elenco, dettaglio, modifica, importazione
import * as store from './store.js';
import { esc, toast, minToText, fmtDate, confirmDialog, recipeEmoji, debounce, shareWhatsApp, fieldError, leaveGuard, thumbFace, recipeTint, refreshView } from './utils.js';
import {
  parseIngredient, formatIngredient, isGroupHeader, blankRecipe, parseRecipeText, fetchRecipeFromUrl,
  recipeFromBookmarklet, recipeToText, cleanRecipeUrl, asSectionLine,
} from './parser.js';
import { normText, tokens, ingredientName, prepareHave, findHave } from './match.js';
import { imgTag, hydrateImages, storePhoto, addToShopping, stepHTML, cookMode, markCooked, openModal } from './ui.js';
import { SAMPLE_RECIPES } from './samples.js';
import { seasonInfo, monthName } from './season.js';
import { webSearchPanel } from './websearch.js';
import { estimateKcal, recipeKcal } from './nutrition.js';
import { getBack, setBack, backButton } from './backlink.js';
import { ic } from './icons.js';

const listState = { q: '', tag: '', cat: '', sort: 'recent', fav: false, season: false, open: false };
let draft = null;

/** Elimina la ricetta subito, con "Annulla" nell'avviso al posto della conferma. */
function deleteRecipe(r) {
  const copy = structuredClone(store.get('recipes', r.id) || r);
  store.remove('recipes', r.id);
  // L'avviso va mostrato dopo il cambio di schermata, che chiude gli avvisi con azione
  window.addEventListener('hashchange', () => {
    toast(`“${r.title}” eliminata`, 7000, { label: 'Annulla', fn: () => { store.upsert('recipes', copy); location.hash = `#/r/${r.id}`; } });
  }, { once: true });
  location.hash = '#/';
}

export function setDraft(r) { draft = r; }

const totalTime = (r) => r.totalTime || ((r.prepTime || 0) + (r.cookTime || 0)) || null;

// ===================== ELENCO =====================
export function recipesView(el) {
  const all = store.list('recipes');
  if (!all.length) {
    el.innerHTML = `
      <div class="empty">
        <span class="big">${ic('book')}</span>
        <h1>Il tuo ricettario è vuoto</h1>
        <p>Incolla una ricetta trovata online, importala da un link o scrivila a mano.</p>
        <div class="row" style="justify-content:center">
          <a class="btn primary" href="#/import">＋ Aggiungi la prima ricetta</a>
          <button class="btn" data-act="samples">Carica ricette di esempio</button>
        </div>
        <p class="small mt">Usi più dispositivi? <a href="#/settings">Collega il tuo repository GitHub</a> per sincronizzarli.</p>
      </div>`;
    el.querySelector('[data-act=samples]').onclick = () => { loadSamples(); recipesView(el); };
    return;
  }

  const cats = [...new Set(all.map((r) => r.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
  const tagCount = {};
  all.forEach((r) => (r.tags || []).forEach((t) => (tagCount[t] = (tagCount[t] || 0) + 1)));
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1]).slice(0, 24).map((x) => x[0]);

  el.innerHTML = `
    <div class="page-head">
      <h1>Le mie ricette <span class="muted small" id="count"></span></h1>
      <button class="btn" data-act="random" title="Una ricetta a caso">${ic('dice')}Ispirami</button>
    </div>
    <div class="lib-filters ${listState.open ? 'open' : ''}" id="lib">
    <div class="toolbar">
      <div class="search"><input type="search" id="q" placeholder="Cerca ricette o ingredienti" aria-label="Cerca ricette per nome, ingrediente o tag" aria-keyshortcuts="/" value="${esc(listState.q)}" autocomplete="off"><kbd class="kbd-hint" title="Premi / per cercare">/</kbd></div>
      <button class="btn filter-toggle" id="ftoggle" aria-expanded="${listState.open}" aria-controls="fset">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtri<span class="fcount" id="fcount"></span></button>
      <div class="filter-set" id="fset">
      <select id="cat" aria-label="Categoria"><option value="">Tutte le categorie</option>${cats.map((c) => `<option ${c === listState.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
      <select id="sort" aria-label="Ordina">
        ${[['recent', 'Più recenti'], ['az', 'A → Z'], ['rating', 'Più votate'], ['cooked', 'Più cucinate'], ['time', 'Più veloci'], ['kcal', 'Meno caloriche'], ['forgotten', 'Da riscoprire']]
          .map(([v, l]) => `<option value="${v}" ${v === listState.sort ? 'selected' : ''}>${l}</option>`).join('')}
      </select>
      <button class="btn ${listState.fav ? 'on' : ''}" id="fav" title="Solo preferite">${ic('star')}Preferite</button>
      <button class="btn ${listState.season ? 'on' : ''}" id="season" title="Ricette con frutta e verdura di ${monthName()}">${ic('leaf')}Di stagione</button>
      </div>
    </div>
    ${tags.length ? `<div class="chips tag-row ${listState.allTags ? 'all' : ''}" id="tags">${tags.map((t, i) => `<button class="chip ${t === listState.tag ? 'on' : ''} ${i >= 8 && t !== listState.tag ? 'more-tag' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}${tags.length > 8 ? `<button class="chip tag-more" aria-expanded="${!!listState.allTags}">${listState.allTags ? 'Meno tag' : `+ altri ${tags.length - 8}`}</button>` : ''}</div>` : ''}
    </div>
    <div class="recipe-grid" id="grid"></div>
    <a class="fab" href="#/import" aria-label="Aggiungi ricetta" title="Aggiungi ricetta">＋</a>`;

  const grid = el.querySelector('#grid');
  const draw = () => {
    const q = normText(listState.q);
    let rs = all.filter((r) => {
      if (listState.fav && !r.favorite) return false;
      if (listState.cat && r.category !== listState.cat) return false;
      if (listState.tag && !(r.tags || []).includes(listState.tag)) return false;
      if (listState.season && !seasonInfo(r).seasonal) return false;
      if (q) {
        const hay = normText([r.title, r.category, r.cuisine, (r.tags || []).join(' '), r.ingredients.join(' ')].join(' '));
        return q.split(' ').every((w) => hay.includes(w));
      }
      return true;
    });
    const by = {
      recent: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
      az: (a, b) => a.title.localeCompare(b.title, 'it'),
      rating: (a, b) => (b.rating || 0) - (a.rating || 0) || (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0),
      cooked: (a, b) => (b.cookedCount || 0) - (a.cookedCount || 0),
      time: (a, b) => (totalTime(a) || 9999) - (totalTime(b) || 9999),
      forgotten: (a, b) => (a.lastCooked || 0) - (b.lastCooked || 0),
      kcal: (a, b) => (recipeKcal(a).kcal || 9999) - (recipeKcal(b).kcal || 9999),
    };
    rs.sort(by[listState.sort] || by.recent);
    const nf = [listState.cat, listState.tag, listState.fav, listState.season, listState.sort !== 'recent'].filter(Boolean).length;
    el.querySelector('#fcount').textContent = nf ? nf : '';
    el.querySelector('#count').textContent = `(${rs.length}${rs.length !== all.length ? ' di ' + all.length : ''})`;
    grid.innerHTML = rs.length ? rs.map(card).join('') : `<div class="empty" style="grid-column:1/-1">Nessuna ricetta corrisponde ai filtri.
      ${listState.q.trim() ? `<div class="mt"><a class="btn" href="#/import?web=name&q=${encodeURIComponent(listState.q.trim())}">${ic('search')}Cerca “${esc(listState.q.trim())}” sul web</a></div>` : ''}</div>`;
    hydrateImages(grid);
  };
  draw();

  el.querySelector('#q').addEventListener('input', debounce((e) => { listState.q = e.target.value; draw(); }, 120));
  el.querySelector('#cat').onchange = (e) => { listState.cat = e.target.value; draw(); };
  el.querySelector('#sort').onchange = (e) => { listState.sort = e.target.value; draw(); };
  el.querySelector('#fav').onclick = (e) => { listState.fav = !listState.fav; e.currentTarget.classList.toggle('on', listState.fav); draw(); };
  el.querySelector('#season').onclick = (e) => {
    listState.season = !listState.season; e.currentTarget.classList.toggle('on', listState.season); draw();
    if (listState.season && !all.some((r) => seasonInfo(r).seasonal)) toast(`Nessuna ricetta con frutta e verdura di ${monthName()}`);
  };
  el.querySelector('#ftoggle').onclick = (e) => {
    listState.open = !listState.open;
    el.querySelector('#lib').classList.toggle('open', listState.open);
    e.currentTarget.setAttribute('aria-expanded', listState.open);
  };
  el.querySelector('#tags')?.addEventListener('click', (e) => {
    const more = e.target.closest('.tag-more');
    if (more) {
      listState.allTags = !listState.allTags;
      more.closest('.tag-row').classList.toggle('all', listState.allTags);
      more.setAttribute('aria-expanded', listState.allTags);
      more.textContent = listState.allTags ? 'Meno tag' : `+ altri ${more.parentElement.querySelectorAll('.more-tag').length}`;
      return;
    }
    const b = e.target.closest('[data-tag]');
    if (!b) return;
    listState.tag = listState.tag === b.dataset.tag ? '' : b.dataset.tag;
    el.querySelectorAll('#tags .chip').forEach((c) => c.classList.toggle('on', c.dataset.tag === listState.tag));
    draw();
  });
  el.querySelector('[data-act=random]').onclick = () => {
    const pool = all.filter((r) => r.rating !== 1);
    const r = pool[Math.floor(Math.random() * pool.length)];
    if (r) location.hash = '#/r/' + r.id;
  };
}

/** Primo carattere visibile (un'emoji può essere fatta di più caratteri). */
function firstGrapheme(s) {
  if (!s) return '';
  try { return [...new Intl.Segmenter('it', { granularity: 'grapheme' }).segment(s)][0].segment; } catch { return [...s][0]; }
}

function card(r) {
  const t = totalTime(r);
  return `<a class="rcard" href="#/r/${r.id}">
    <div class="thumb ${recipeTint(r)}">${thumbFace(r)}${imgTag(r.image)}${r.favorite ? '<span class="fav">' + ic('star-fill') + '</span>' : ''}</div>
    <div class="body">
      <div class="title">${esc(r.title || 'Senza titolo')}</div>
      <div class="meta">
        ${t ? `<span>${ic('clock')}${minToText(t)}</span>` : ''}
        ${r.rating ? `<span class="rate" aria-label="${r.rating} stelle">${ic('star-fill').repeat(r.rating)}</span>` : ''}
        ${r.category ? `<span>${esc(r.category)}</span>` : ''}
        ${(() => { const k = recipeKcal(r); return k.kcal ? `<span title="${k.estimated ? 'Stima dagli ingredienti' : 'Calorie a porzione'}">${ic('flame')}${k.estimated ? '≈' : ''}${k.kcal} kcal</span>` : ''; })()}
        ${seasonInfo(r).seasonal ? '<span class="season" title="Di stagione" aria-label="Di stagione">' + ic('leaf') + '</span>' : ''}
      </div>
    </div></a>`;
}

// ===== Titoli unici =====
/** Chiave di confronto dei titoli: ignora maiuscole, accenti, punteggiatura e spazi in più. */
export const titleKey = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Ricetta (diversa da exceptId) che ha già questo titolo. */
export function findByTitle(title, exceptId = null) {
  const k = titleKey(title);
  return k ? store.list('recipes').find((x) => x.id !== exceptId && titleKey(x.title) === k) : null;
}

/** Primo titolo libero: "Titolo (2)", "Titolo (3)"… */
export function uniqueTitle(title, exceptId = null) {
  if (!findByTitle(title, exceptId)) return title;
  const base = title.replace(/\s*\(\d+\)$/, '');
  for (let n = 2; ; n++) if (!findByTitle(`${base} (${n})`, exceptId)) return `${base} (${n})`;
}

/** Titolo per una copia: "X (copia)", poi "X (copia 2)", "X (copia 3)"… */
function copyTitle(title) {
  const base = title.replace(/\s*\(copia(?: \d+)?\)$/, '');
  if (!findByTitle(`${base} (copia)`)) return `${base} (copia)`;
  for (let n = 2; ; n++) if (!findByTitle(`${base} (copia ${n})`)) return `${base} (copia ${n})`;
}

export function loadSamples() {
  const items = SAMPLE_RECIPES.filter((r) => !findByTitle(r.title))
    .map((r) => ({ ...blankRecipe(), ...structuredClone(r), tags: [...(r.tags || []), 'esempio'] }));
  if (!items.length) { toast('Le ricette di esempio sono già nel ricettario'); return; }
  store.upsertMany('recipes', items);
  toast(`${items.length} ricette di esempio aggiunte`);
}

// ===================== DETTAGLIO =====================
const detailState = { id: null, servings: null, done: new Set(), stepsDone: new Set() };

export function recipeView(el, id) {
  const r = store.get('recipes', id);
  if (!r) { el.innerHTML = '<div class="empty"><span class="big">' + ic('help') + '</span>Ricetta non trovata. <a href="#/">Torna all’elenco</a></div>'; return; }
  if (detailState.id !== id) Object.assign(detailState, { id, servings: r.servings || 4, done: new Set(), stepsDone: new Set() });
  const factor = r.servings ? detailState.servings / r.servings : 1;
  const S = prepareHave(store.state.data.prefs.staples.map((name) => ({ name })));
  const H = prepareHave(store.list('pantry'));
  const t = totalTime(r);
  const si = seasonInfo(r);
  const est = estimateKcal(r);

  const ingHTML = r.ingredients.map((line, i) => {
    const p = parseIngredient(line);
    if (p.header) return `<li class="group">${esc(p.name)}</li>`;
    const tok = tokens(ingredientName(p));
    const have = tok.length && (findHave(tok, H) ? 'in dispensa' : findHave(tok, S) ? 'sempre in casa' : '');
    return `<li class="${detailState.done.has(i) ? 'done' : ''}"><label class="ing-row"><input type="checkbox" data-ing="${i}" ${detailState.done.has(i) ? 'checked' : ''}>
      <span>${esc(formatIngredient(p, factor))}</span></label>${have ? `<span class="have chip ok">✓ ${have}</span>` : ''}</li>`;
  }).join('');

  let n = 0;
  const stepsHTML = r.steps.map((s, i) => {
    if (isGroupHeader(s)) return `<li style="padding-left:0;counter-increment:none" class="no-counter"><h3 style="color:var(--accent)">${esc(s)}</h3></li>`;
    n++;
    return `<li data-step="${i}" class="${detailState.stepsDone.has(i) ? 'done' : ''}">${stepHTML(s, n)}</li>`;
  }).join('');

  el.innerHTML = `
    <div class="page-head no-print">
      ${backButton('#/', ic('arrow-left') + 'Ricette')}
      <span class="grow"></span>
      <button class="btn primary" data-act="cook" ${r.steps.length ? '' : 'disabled'}>${ic('chef')}Inizia a cucinare</button>
      <a class="btn" href="#/edit/${r.id}">Modifica</a>
      <button class="btn icon" data-act="more" aria-label="Altre azioni">⋯</button>
    </div>
    <div class="detail-hero">
      <div class="photo ${r.image ? '' : `no-photo ${recipeTint(r)}`}">${thumbFace(r)}${imgTag(r.image, r.title)}
        ${r.image ? '' : '<label class="photo-add no-print">' + ic('camera') + 'Aggiungi una foto<input type="file" accept="image/*" id="photo-in" hidden></label>'}</div>
      <div>
        <h1>${esc(r.title || 'Senza titolo')}</h1>
        <div class="row no-print">
          <span class="stars" id="stars">${[1, 2, 3, 4, 5].map((v) => `<button data-star="${v}" class="${v <= (r.rating || 0) ? 'on' : ''}" aria-label="${v === 1 ? '1 stella' : `${v} stelle`}" aria-pressed="${v === (r.rating || 0)}">${ic(v <= (r.rating || 0) ? 'star-fill' : 'star')}</button>`).join('')}</span>
          <button class="btn sm ${r.favorite ? 'on' : ''}" data-act="fav">${ic(r.favorite ? 'heart-fill' : 'heart')}Preferita</button>
        </div>
        ${r.description ? `<p>${esc(r.description)}</p>` : ''}
        <p class="facts-line">
          ${t ? `<span>${ic('clock')}${minToText(t)}</span>` : ''}
          ${r.difficulty ? `<span>${esc(r.difficulty[0].toUpperCase() + r.difficulty.slice(1))}</span>` : ''}
          ${r.calories ? `<span>${r.calories} kcal a porzione</span>`
            : est.perServing ? `<button class="linkbtn kcal-btn" data-act="kcal" aria-label="Circa ${est.perServing} kcal a porzione: come è calcolata">≈ ${est.perServing} kcal${est.coverage < 0.6 ? ' ?' : ''} ⓘ</button>` : ''}
        </p>
        <details class="rinfo">
          <summary>Dettagli${[r.category, r.cuisine].filter(Boolean).length ? `<span class="muted"> · ${esc([r.category, r.cuisine].filter(Boolean).join(' · '))}</span>` : ''}</summary>
          ${(r.tags || []).length ? `<div class="chips">${r.tags.map((x) => `<span class="chip">#${esc(x)}</span>`).join('')}</div>` : ''}
          ${si.inSeason.length ? `<p class="season-note ${si.seasonal ? '' : 'part'}">${ic('leaf')}<b>${si.seasonal ? 'Di stagione' : 'In parte di stagione'}</b> a ${monthName()}: ${esc(si.inSeason.join(', '))}${si.outSeason.length ? `<br><span class="muted">Fuori stagione: ${esc(si.outSeason.join(', '))}</span>` : ''}</p>`
            : si.outSeason.length ? `<p class="season-note part">${ic('leaf')}Fuori stagione a ${monthName()}: ${esc(si.outSeason.join(', '))}</p>` : ''}
          ${r.prepTime || r.cookTime ? `<p class="small mt">${[r.prepTime && `Preparazione ${minToText(r.prepTime)}`, r.cookTime && `cottura ${minToText(r.cookTime)}`].filter(Boolean).join(', ')}.</p>` : ''}
          <p class="small muted mt">
            ${r.cookedCount ? `Cucinata ${r.cookedCount} ${r.cookedCount === 1 ? 'volta' : 'volte'}, l’ultima il ${fmtDate(r.lastCooked)}.` : 'Non ancora cucinata.'}
            <button class="btn sm ghost no-print" data-act="cooked">${ic('check')}L’ho cucinata</button>
            ${r.source ? `<br>Fonte: <a href="${esc(r.source)}" target="_blank" rel="noopener noreferrer">${esc(shortUrl(r.source))}</a>` : ''}
          </p>
        </details>
      </div>
    </div>
    <div class="detail-cols">
      <section class="card">
        <div class="row" style="margin-bottom:8px"><h2 class="grow" style="margin:0">Ingredienti</h2>
          <div class="servings no-print"><button data-sv="-1" aria-label="Meno porzioni">−</button><span>${detailState.servings} ${detailState.servings === 1 ? 'porzione' : 'porzioni'}</span><button data-sv="1" aria-label="Più porzioni">＋</button></div>
        </div>
        <ul class="ing-list">${ingHTML || '<li class="muted">Nessun ingrediente.</li>'}</ul>
        <div class="row mt no-print ing-shop"><button class="btn sm" data-act="shop">Aggiungi alla spesa</button></div>
      </section>
      <section class="card">
        <h2>Preparazione</h2>
        <ol class="steps">${stepsHTML || '<li class="muted">Nessun passaggio.</li>'}</ol>
        ${r.notes ? `<h2 class="mt">Note</h2><div class="notes">${esc(r.notes)}</div>` : ''}
      </section>
    </div>
    <div class="cook-bar no-print">
      <button class="btn primary" data-act="cook" ${r.steps.length ? '' : 'disabled'}>${ic('chef')}Inizia a cucinare</button>
      <button class="btn" data-act="shop">Aggiungi alla spesa</button>
    </div>`;
  hydrateImages(el);
  el.querySelector('#photo-in')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      r.image = await storePhoto(f);
      store.upsert('recipes', r);
      toast('Foto aggiunta');
      rerender();
    } catch (err) { console.error(err); toast('Impossibile leggere la foto'); }
  });

  // Ridisegna su un contenitore nuovo, così i gestori di eventi non si accumulano
  const rerender = () => { const y = window.scrollY; const fresh = el.cloneNode(false); el.replaceWith(fresh); recipeView(fresh, id); window.scrollTo(0, y); };
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, input, li[data-step]');
    if (!b || !el.contains(b)) return;
    if (b.dataset.star) {
      const before = r.rating || 0;
      r.rating = before === +b.dataset.star ? 0 : +b.dataset.star; // toccare di nuovo la stessa stella toglie il voto
      store.upsert('recipes', r); rerender();
      if (!r.rating) toast('Voto tolto', 5000, { label: 'Annulla', fn: () => { r.rating = before; store.upsert('recipes', r); refreshView(); } });
    }
    else if (b.dataset.sv) { detailState.servings = Math.max(1, detailState.servings + +b.dataset.sv); rerender(); }
    else if (b.dataset.ing != null) { const i = +b.dataset.ing; detailState.done.has(i) ? detailState.done.delete(i) : detailState.done.add(i); b.closest('li').classList.toggle('done'); }
    else if (b.dataset.step != null && !e.target.closest('button')) { const i = +b.dataset.step; detailState.stepsDone.has(i) ? detailState.stepsDone.delete(i) : detailState.stepsDone.add(i); b.classList.toggle('done'); }
    else if (b.dataset.act === 'fav') { r.favorite = !r.favorite; store.upsert('recipes', r); rerender(); }
    else if (b.dataset.act === 'cooked') { markCooked(r); rerender(); }
    else if (b.dataset.act === 'cook') cookMode(r, factor, {
      ticked: detailState.done, // le spunte sono le stesse in pagina e in modalità cucina
      onClose: () => el.querySelectorAll('input[data-ing]').forEach((cb) => { const on = detailState.done.has(+cb.dataset.ing); cb.checked = on; cb.closest('li').classList.toggle('done', on); }),
    });
    else if (b.dataset.act === 'shop') {
      const { added, skipped } = addToShopping(r.ingredients, { recipe: r, factor });
      toast(added ? `${added} ${added === 1 ? 'ingrediente aggiunto' : 'ingredienti aggiunti'} alla spesa${skipped ? ` (${skipped} già in casa)` : ''}` : 'Hai già tutto in casa!');
    } else if (b.dataset.act === 'more') moreMenu(r, factor);
    else if (b.dataset.act === 'kcal') kcalDialog(r);
  });
}

/** Dettaglio della stima delle calorie, riga per riga. */
export function kcalDialog(r) {
  const e = estimateKcal(r);
  const sv = Math.max(1, r.servings || 4);
  openModal(`
    <header><h2>Calorie stimate</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody stack">
      <div class="kcal-big"><b>≈ ${e.perServing} kcal</b><span class="muted small">a porzione · ${e.total} kcal in tutto per ${sv} ${sv === 1 ? 'porzione' : 'porzioni'}</span></div>
      <table class="kcal-table">${e.items.map((x) => `<tr class="${x.known ? '' : 'unk'}"><td>${esc(x.line)}</td><td>${x.known ? (x.kcal ? Math.round(x.kcal) + ' kcal' : '—') : '?'}</td></tr>`).join('')}</table>
      ${e.unknown.length ? `<p class="small" style="margin:0">${ic('help')} <b>Non conteggiati</b> (ingrediente non in tabella o quantità non chiara): la stima è ${e.coverage >= 0.6 ? 'probabilmente un po’ più bassa del reale' : '<b>poco affidabile</b>'}.</p>` : ''}
      <p class="small muted" style="margin:0">Valori medi da tabelle nutrizionali; per i pesci interi e i molluschi si considera il peso con lische e gusci, per l’olio di frittura solo quello assorbito. Se conosci il valore esatto, inseriscilo in <b>Modifica → Calorie</b>: avrà la precedenza.</p>
    </div>`);
}

function shortUrl(u) { try { const x = new URL(u); return x.hostname.replace(/^www\./, ''); } catch { return u; } }

async function moreMenu(r, factor) {
  const m = openModal(`
    <header><h2>${esc(r.title)}</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
    <div class="mbody"><ul class="pick-list">
      <li><button data-m="plan">${ic('calendar')}Aggiungi al menu della settimana</button></li>
      <li><button data-m="event">${ic('sparkles')}Aggiungi a un evento</button></li>
      <li><button data-m="wa">${ic('chat')}Invia su WhatsApp</button></li>
      <li><button data-m="share">${ic('share')}Condividi / copia testo</button></li>
      <li><button data-m="print">${ic('printer')}Stampa</button></li>
      <li><button data-m="dup">${ic('copy')}Duplica</button></li>
      <li><button data-m="del" style="color:var(--danger)">${ic('trash')}Elimina</button></li>
    </ul></div>`);
  m.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    m.close();
    const act = b.dataset.m;
    if (act === 'wa') shareWhatsApp(recipeToText(r));
    else if (act === 'share') {
      const text = recipeToText(r);
      if (navigator.share) { try { await navigator.share({ title: r.title, text }); return; } catch (err) { if (err.name === 'AbortError') return; } }
      try { await navigator.clipboard.writeText(text); toast('Ricetta copiata negli appunti'); } catch { toast('Impossibile copiare'); }
    } else if (act === 'print') { document.querySelector('.rinfo')?.setAttribute('open', ''); setTimeout(() => window.print(), 200); }
    else if (act === 'dup') {
      const copy = { ...structuredClone(r), id: undefined, title: copyTitle(r.title), cookedCount: 0, lastCooked: null };
      delete copy.createdAt;
      store.upsert('recipes', copy);
      location.hash = '#/edit/' + copy.id;
    } else if (act === 'del') {
      deleteRecipe(r);
    } else if (act === 'event') {
      const { eventAddDialog } = await import('./events.js');
      eventAddDialog(r);
    } else if (act === 'plan') {
      const { planAddDialog } = await import('./views-home.js');
      planAddDialog(r);
    }
  });
}

// ===================== MODIFICA =====================
export function editView(el, id) {
  const isNew = !id;
  const r = isNew ? { ...blankRecipe(), ...(draft || {}) } : structuredClone(store.get('recipes', id) || {});
  const fromImport = isNew && !!draft && !draft._fromDish;
  delete r._fromDish;
  draft = null;
  if (!isNew && !r.id) { el.innerHTML = '<div class="empty">Ricetta non trovata.</div>'; return; }
  const back = getBack();
  const forDish = isNew && back?.dish ? back : null; // ricetta di un piatto libero di un evento
  const cancelHref = forDish ? '#/ev/' + forDish.ev : '#/';
  /** Dopo il salvataggio: se la ricetta nasce da un piatto libero, la collega al menu e torna all'evento. */
  let leaving = false;
  const done = (saved) => {
    leaving = true;
    if (forDish) {
      const ev = store.get('events', forDish.ev);
      const dish = ev?.courses.find((c) => c.id === forDish.course)?.dishes.find((d) => d.id === forDish.dish);
      if (dish) {
        dish.recipeId = saved.id; delete dish.title; delete dish.buy;
        store.upsert('events', ev);
        setBack({ ev: ev.id, title: ev.title });
        toast('Ricetta salvata e collegata al menu ✓');
        location.hash = '#/ev/' + ev.id;
        return;
      }
    }
    location.hash = '#/r/' + saved.id;
  };

  const all = store.list('recipes');
  const cats = [...new Set(['Antipasti', 'Primi', 'Secondi', 'Contorni', 'Dolci', 'Piatti unici', 'Lievitati', 'Salse', 'Bevande', ...all.map((x) => x.category).filter(Boolean)])];
  const dup = isNew && r.source && all.find((x) => x.source === r.source && titleKey(x.title) !== titleKey(r.title));

  el.innerHTML = `
    <div class="page-head">
      <a class="btn ghost" href="${isNew ? cancelHref : '#/r/' + r.id}">${ic('arrow-left')}Annulla</a>
      <h1>${isNew ? 'Nuova ricetta' : 'Modifica ricetta'}</h1>
      <button class="btn primary" data-act="save">Salva</button>
    </div>
    ${fromImport ? `<div class="card mb" style="background:var(--ok-soft);border-color:transparent">Ricetta importata: controlla i campi e premi <b>Salva</b>.${r._partial ? ' <br><b>Attenzione:</b> la pagina non conteneva dati strutturati, il riconoscimento potrebbe essere impreciso.' : ''}</div>` : ''}
    ${dup ? `<div class="card mb" style="background:var(--warn-soft);border-color:transparent">${ic('alert')} Hai già una ricetta importata dallo stesso link: <a href="#/r/${dup.id}">${esc(dup.title)}</a></div>` : ''}
    <form id="form" class="stack" autocomplete="off" novalidate>
      <div class="card stack">
        <label class="field"><span>Titolo *</span><input type="text" name="title" required value="${esc(r.title)}" placeholder="Es. Spaghetti alla carbonara"></label>
        <div class="title-dup" id="title-dup" role="alert" hidden></div>
        <div class="field emoji-field"><span id="emoji-lab">Simbolo nella miniatura</span>
          <div class="emoji-pick" role="radiogroup" aria-labelledby="emoji-lab">
            ${['', '🍝', '🍕', '🥗', '🍲', '🍗', '🥩', '🐟', '🍳', '🥦', '🍰', '🍞', '🍹', '🧀', '🍋'].map((e) => `<button type="button" role="radio" data-emoji="${e}" aria-checked="${(r.emoji || '') === e}" ${e ? `aria-label="${e}"` : ''}>${e || 'Iniziali'}</button>`).join('')}
            <input type="text" name="emoji" value="${esc(r.emoji || '')}" maxlength="8" aria-label="Altro simbolo (emoji)" placeholder="altro">
          </div></div>
        <label class="field"><span>Descrizione</span><textarea name="description" rows="2" style="min-height:60px">${esc(r.description)}</textarea></label>
        <div class="grid-form">
          <label class="field"><span>Porzioni</span><input type="number" name="servings" min="1" max="99" value="${esc(r.servings || 4)}"></label>
          <label class="field"><span>Preparazione (min)</span><input type="number" name="prepTime" min="0" value="${esc(r.prepTime ?? '')}"></label>
          <label class="field"><span>Cottura (min)</span><input type="number" name="cookTime" min="0" value="${esc(r.cookTime ?? '')}"></label>
          <label class="field"><span>Totale (min)</span><input type="number" name="totalTime" min="0" value="${esc(r.totalTime ?? '')}"></label>
          <label class="field"><span>Difficoltà</span><select name="difficulty">${['', 'molto facile', 'facile', 'media', 'difficile'].map((d) => `<option value="${d}" ${d === r.difficulty ? 'selected' : ''}>${d || '—'}</option>`).join('')}</select></label>
          <label class="field"><span>Categoria</span><input type="text" name="category" list="cats" value="${esc(r.category)}"><datalist id="cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></label>
          <label class="field"><span>Cucina</span><input type="text" name="cuisine" value="${esc(r.cuisine)}" placeholder="Italiana, romana…"></label>
          <label class="field"><span>Calorie (kcal/porz.)</span><input type="number" name="calories" min="0" value="${esc(r.calories ?? '')}" placeholder="automatico">
            <small class="kcal-hint" id="kcal-hint"></small></label>
        </div>
        <label class="field"><span>Tag (separati da virgola)</span><input type="text" name="tags" value="${esc((r.tags || []).join(', '))}" placeholder="veloce, vegetariana, estate"></label>
      </div>
      <div class="card stack">
        <label class="field"><span>Ingredienti — uno per riga. Per una sezione scrivi una riga che finisce con “:” (es. “Per decorare:”): non viene contata come ingrediente</span>
          <textarea name="ingredients" rows="10" placeholder="320 g di spaghetti&#10;150 g di guanciale&#10;4 tuorli&#10;Pecorino romano 50 g&#10;Pepe nero q.b.">${esc(r.ingredients.join('\n'))}</textarea></label>
        <label class="field"><span>Preparazione — un passaggio per riga</span>
          <textarea name="steps" rows="10">${esc(r.steps.join('\n'))}</textarea></label>
        <label class="field"><span>Note personali</span><textarea name="notes" rows="3" style="min-height:70px" placeholder="Varianti, consigli, cosa cambiare la prossima volta…">${esc(r.notes)}</textarea></label>
      </div>
      <div class="card stack">
        <label class="field"><span>Foto (link a un’immagine)</span><input type="url" name="image" value="${esc(r.image?.startsWith('gh:') ? '' : r.image)}" placeholder="https://…"></label>
        <div class="row"><label class="btn">${ic('camera')}Scatta o scegli una foto<input type="file" accept="image/*" id="photo" hidden></label>
          <span class="muted small" id="photo-info">${r.image?.startsWith('gh:') ? 'Foto personale salvata' : ''}</span>
          ${r.image ? '<button type="button" class="btn sm ghost danger" data-act="nophoto">Rimuovi foto</button>' : ''}</div>
        <div id="photo-prev" style="max-width:260px;border-radius:12px;overflow:hidden">${imgTag(r.image)}</div>
        <label class="field"><span>Fonte (link alla ricetta originale)</span><input type="url" name="source" value="${esc(r.source)}" placeholder="https://…"></label>
      </div>
      <div class="row">
        <button class="btn primary" type="submit">Salva ricetta</button>
        <a class="btn" href="${isNew ? cancelHref : '#/r/' + r.id}">Annulla</a>
        <span class="grow"></span>
        ${isNew ? '' : '<button type="button" class="btn danger" data-act="del">' + ic('trash') + 'Elimina</button>'}
      </div>
    </form>`;
  hydrateImages(el);

  const form = el.querySelector('#form');
  let image = r.image || '';
  const emojiInp = form.emoji;
  const markEmoji = () => el.querySelectorAll('[data-emoji]').forEach((b) => b.setAttribute('aria-checked', b.dataset.emoji === firstGrapheme(emojiInp.value.trim())));
  el.querySelector('.emoji-pick').addEventListener('click', (e) => { const b = e.target.closest('[data-emoji]'); if (b) { emojiInp.value = b.dataset.emoji; markEmoji(); } });
  emojiInp.addEventListener('input', markEmoji);
  form.image.addEventListener('change', () => { image = form.image.value.trim(); el.querySelector('#photo-prev').innerHTML = imgTag(image); });
  el.querySelector('#photo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      image = await storePhoto(f);
      form.image.value = '';
      el.querySelector('#photo-info').textContent = 'Foto pronta (verrà salvata su GitHub alla sincronizzazione)';
      el.querySelector('#photo-prev').innerHTML = imgTag(image);
      hydrateImages(el);
    } catch (err) { toast('Impossibile leggere la foto'); console.error(err); }
  });

  // Avviso immediato se il titolo è già usato da un'altra ricetta
  const dupBox = el.querySelector('#title-dup');
  const checkTitle = () => {
    const other = findByTitle(form.title.value, r.id);
    form.title.classList.toggle('invalid', !!other);
    dupBox.hidden = !other;
    if (other) {
      dupBox.innerHTML = `${ic('alert')} Hai già una ricetta chiamata <a href="#/r/${other.id}">${esc(other.title)}</a>. Per salvare questa scegli un nome diverso, ad esempio <button type="button" class="linklike" data-suggest>${esc(uniqueTitle(form.title.value.trim(), r.id))}</button>.`;
    }
    return other;
  };
  form.title.addEventListener('input', debounce(checkTitle, 150));

  // Stima delle calorie mentre si scrivono ingredienti e porzioni
  const kcalHint = el.querySelector('#kcal-hint');
  const updateKcal = () => {
    const e = estimateKcal({ ingredients: form.ingredients.value.split('\n').map((l) => l.trim()).filter(Boolean), servings: +form.servings.value || 4 });
    if (!e.perServing) { kcalHint.innerHTML = ''; return; }
    kcalHint.innerHTML = `Stima: <b>≈ ${e.perServing}</b>${e.coverage < 1 ? ` <span title="${esc(e.unknown.join('\n'))}">(${Math.round(e.coverage * 100)}% ingredienti)</span>` : ''} · <button type="button" class="linklike" data-usekcal="${e.perServing}">usa</button>`;
  };
  form.ingredients.addEventListener('input', debounce(updateKcal, 300));
  form.servings.addEventListener('input', debounce(updateKcal, 300));
  kcalHint.addEventListener('click', (e) => { const b = e.target.closest('[data-usekcal]'); if (b) { e.preventDefault(); form.calories.value = b.dataset.usekcal; } });
  updateKcal();
  dupBox.addEventListener('click', (e) => {
    if (!e.target.closest('[data-suggest]')) return;
    form.title.value = e.target.closest('[data-suggest]').textContent;
    checkTitle();
    form.title.focus();
  });
  checkTitle();

  /** Il titolo esiste già: si sceglie cosa fare (non si salvano due ricette con lo stesso nome). */
  const askDuplicate = (other, out) => {
    const alt = uniqueTitle(out.title, r.id);
    const m = openModal(`
      <header><h2>Nome già usato</h2><button class="btn ghost icon" data-close aria-label="Chiudi">${ic('x')}</button></header>
      <div class="mbody stack">
        <p style="margin:0">Nel ricettario c’è già <b>${esc(other.title)}</b>${other.category ? ` (${esc(other.category)})` : ''}. Due ricette non possono avere lo stesso nome.</p>
        <ul class="pick-list">
          <li><button data-c="rename">${ic('pencil')}Salva come “${esc(alt)}”</button></li>
          <li><button data-c="edit">${ic('type')}Scegli un altro nome</button></li>
          ${isNew ? `<li><button data-c="replace">${ic('repeat')}Sostituisci la ricetta esistente<span class="small muted">Mantiene voti, preferita e volte cucinata</span></button></li>` : ''}
          <li><button data-c="open">${forDish ? ic('plate') + 'Usa la ricetta esistente nel menu' : ic('book') + 'Apri la ricetta esistente'}</button></li>
        </ul>
      </div>`);
    m.el.addEventListener('click', (e) => {
      const c = e.target.closest('[data-c]')?.dataset.c;
      if (!c) return;
      m.close();
      if (c === 'rename') { form.title.value = alt; save(); }
      else if (c === 'edit') { checkTitle(); form.title.focus(); form.title.select(); }
      else if (c === 'open') done(other);
      else if (c === 'replace') {
        const keep = { id: other.id, createdAt: other.createdAt, rating: other.rating, favorite: other.favorite, cookedCount: other.cookedCount, lastCooked: other.lastCooked };
        const merged = { ...out, ...keep, title: other.title, image: out.image || other.image, notes: [other.notes, out.notes].filter(Boolean).join('\n\n') };
        store.upsert('recipes', merged);
        toast('Ricetta sostituita ✓');
        done(merged);
      }
    });
  };

  const num = (v) => (v === '' || v == null ? null : Math.max(0, Math.round(+v)) || null);
  const save = () => {
    const f = new FormData(form);
    const title = String(f.get('title') || '').trim();
    if (!title) { fieldError(form.title, 'Dai un nome alla ricetta per salvarla.'); return; }
    const out = {
      ...r,
      title,
      description: String(f.get('description') || '').trim(),
      servings: num(f.get('servings')) || 4,
      prepTime: num(f.get('prepTime')), cookTime: num(f.get('cookTime')), totalTime: num(f.get('totalTime')),
      difficulty: f.get('difficulty') || '', category: String(f.get('category') || '').trim(), cuisine: String(f.get('cuisine') || '').trim(),
      calories: num(f.get('calories')),
      tags: [...new Set(String(f.get('tags') || '').split(',').map((t) => t.trim().toLowerCase().replace(/^#/, '')).filter(Boolean))],
      ingredients: String(f.get('ingredients') || '').split('\n').map((l) => l.trim()).filter(Boolean).map(asSectionLine),
      steps: String(f.get('steps') || '').split('\n').map((l) => l.trim()).filter(Boolean),
      notes: String(f.get('notes') || '').trim(),
      emoji: firstGrapheme(String(f.get('emoji') || '').trim()),
      image, source: String(f.get('source') || '').trim(),
    };
    delete out._partial;
    const other = findByTitle(title, r.id);
    if (other) { askDuplicate(other, out); return; }
    store.upsert('recipes', out);
    if (!forDish) toast('Ricetta salvata ✓');
    done(out);
  };
  // Avviso prima di uscire con modifiche non salvate (vedi app.js)
  const snap = () => [...new FormData(form)].filter(([, v]) => typeof v === 'string').map(([k, v]) => `${k}=${v}`).join('\n') + '|' + image;
  const initial = fromImport ? '' : snap(); // una ricetta importata e non ancora salvata conta come modifica
  leaveGuard.dirty = () => el.isConnected && !leaving && snap() !== initial;
  form.addEventListener('submit', (e) => { e.preventDefault(); save(); });
  el.querySelector('[data-act=save]').onclick = save;
  el.querySelector('[data-act=nophoto]')?.addEventListener('click', (e) => { image = ''; form.image.value = ''; el.querySelector('#photo-prev').innerHTML = ''; e.currentTarget.remove(); el.querySelector('#photo-info').textContent = ''; });
  el.querySelector('[data-act=del]')?.addEventListener('click', async () => {
    leaving = true;
    deleteRecipe(r);
  });
}

// ===================== IMPORTAZIONE =====================
const importState = { tab: 'paste', text: '', url: '', alt: '', web: {} };

export function importView(el, params = {}) {
  // Dati arrivati dal bookmarklet o dalla condivisione Android
  if (params.bm) {
    try {
      const r = recipeFromBookmarklet(JSON.parse(params.bm));
      history.replaceState(null, '', location.pathname + location.search + '#/import');
      draft = r; location.hash = '#/new'; return;
    } catch (e) { console.error(e); toast('Dati del bookmarklet non validi'); }
  }
  if (params.url || params.text) history.replaceState(null, '', location.pathname + location.search + '#/import');
  if (params.url) { importState.tab = 'url'; importState.url = params.url; importState.alt = params.alt || ''; }
  if (params.text) { importState.tab = 'paste'; importState.text = params.text; }
  if (params.web) {
    history.replaceState(null, '', location.pathname + location.search + '#/import');
    importState.tab = 'web';
    importState.web = { mode: params.web, q: params.q || '', ings: (params.ing || '').split(',').map((x) => x.trim()).filter(Boolean) };
  }

  el.innerHTML = `
    <div class="page-head">${backButton('#/', ic('arrow-left') + 'Ricette')}<h1>${getBack()?.dish ? 'Ricetta per il menu' : 'Aggiungi ricetta'}</h1></div>
    <div class="import-top">
      <div class="tabs tabs-3" role="tablist" aria-label="Come aggiungere la ricetta">
        ${[['paste', ic('clipboard') + 'Incolla testo'], ['url', ic('link') + 'Da un link'], ['web', ic('search') + 'Cerca sul web']].map(([k, l]) =>
          `<button role="tab" id="tab-${k}" aria-controls="tab" data-tab="${k}" aria-selected="${importState.tab === k}" class="${importState.tab === k ? 'on' : ''}">${l}</button>`).join('')}
      </div>
      <a class="btn" href="#/new" data-manual>Scrivi a mano</a>
    </div>
    <div id="tab" role="tabpanel" aria-labelledby="tab-${importState.tab}"></div>`;
  let tabEl = el.querySelector('#tab');

  const drawTab = () => {
    el.querySelectorAll('[data-tab]').forEach((b) => { const on = b.dataset.tab === importState.tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    tabEl.setAttribute('aria-labelledby', `tab-${importState.tab}`);
    if (importState.tab === 'web') {
      const fresh = tabEl.cloneNode(false); tabEl.replaceWith(fresh); tabEl = fresh;
      webSearchPanel(tabEl, importState.web, {
        onLink: (url) => { importState.tab = 'url'; importState.url = url; drawTab(); if (url) tabEl.querySelector('[data-act=fetch]').click(); },
      });
      return;
    }
    if (importState.tab === 'paste') {
      tabEl.innerHTML = `
        <div class="card stack">
          <p class="muted lead-p">Incolla la ricetta copiata da un sito, un messaggio o un documento: titolo, ingredienti e passaggi vengono riconosciuti da soli.</p>
          <textarea id="paste" rows="6" class="autogrow" placeholder="Incolla qui la ricetta" aria-label="Testo della ricetta">${esc(importState.text)}</textarea>
          <div class="row sticky-actions">
            <button class="btn primary" data-act="parse">Riconosci la ricetta</button>
            ${navigator.clipboard?.readText ? '<button class="btn" data-act="clip">Incolla dagli appunti</button>' : ''}
          </div>
        </div>`;
      const ta = tabEl.querySelector('#paste');
      // Il riquadro cresce con il testo, così il pulsante resta vicino
      const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.6) + 'px'; };
      ta.addEventListener('input', () => { importState.text = ta.value; grow(); });
      if (ta.value) requestAnimationFrame(grow);
      tabEl.querySelector('[data-act=parse]').onclick = () => {
        if (!ta.value.trim()) { fieldError(ta, 'Il riquadro è vuoto: incolla il testo della ricetta, oppure usa “Incolla dagli appunti”.'); return; }
        const urlOnly = ta.value.trim().match(/^https?:\/\/\S+$/);
        if (urlOnly) { importState.tab = 'url'; importState.url = urlOnly[0]; drawTab(); tabEl.querySelector('[data-act=fetch]').click(); return; }
        draft = parseRecipeText(ta.value);
        importState.text = '';
        location.hash = '#/new';
      };
      tabEl.querySelector('[data-act=clip]')?.addEventListener('click', async () => {
        try { ta.value = await navigator.clipboard.readText(); importState.text = ta.value; grow(); } catch { toast('Permesso negato: incolla con Ctrl+V o tieni premuto'); }
      });
    } else {
      tabEl.innerHTML = `
        <div class="card stack">
          <p class="muted lead-p">Incolla il link di una pagina con una ricetta (GialloZafferano, Cookist, Fatto in casa da Benedetta, BBC Good Food, ecc.).</p>
          <div class="add-row"><input type="url" id="url" placeholder="https://www.sito.it/ricetta…" value="${esc(importState.url)}"><button class="btn primary" data-act="fetch">Importa</button></div>
          <div class="small muted" id="status"></div>
          <details class="small"><summary>Come funziona e alternative</summary>
            <p>La pagina viene scaricata tramite un servizio “proxy” pubblico (configurabile nelle impostazioni) perché i browser non permettono di leggere direttamente altri siti. Se un sito non funziona:</p>
            <ul>
              <li><b>Su PC:</b> usa il pulsante “Salva nel Ricettario” da trascinare nei preferiti (vedi <a href="#/settings">Altro → Importazione</a>).</li>
              <li><b>Su Android:</b> installa l’app, poi dal browser usa <i>Condividi → Ricettario</i>.</li>
              <li>Oppure seleziona e copia il testo della ricetta e usa “Incolla testo”.</li>
            </ul>
          </details>
        </div>`;
      const inp = tabEl.querySelector('#url');
      const status = tabEl.querySelector('#status');
      const go = async () => {
        const url = cleanRecipeUrl(inp.value);
        if (!/^https?:\/\/[^/]+\.[^/]+/.test(url)) { fieldError(inp, url ? 'Questo non sembra un link: deve iniziare con https:// (es. https://www.giallozafferano.it/…).' : 'Incolla il link della pagina con la ricetta.', inp.closest('.add-row')); return; }
        inp.value = url;
        importState.url = url;
        const btn = tabEl.querySelector('[data-act=fetch]');
        btn.disabled = true;
        status.className = 'import-status';
        status.innerHTML = `<span class="spin"></span> Scarico la pagina da <b>${esc(new URL(url).hostname.replace(/^www\./, ''))}</b>… su rete mobile può volerci qualche secondo.`;
        try {
          draft = await fetchRecipeFromUrl(url, store.state.settings.proxy);
          importState.url = ''; importState.alt = '';
          location.hash = '#/new';
        } catch (e) {
          console.warn('Importazione non riuscita', e.url, e.details);
          status.className = 'import-status err';
          status.innerHTML = `<b>${ic('alert')} ${esc(e.message)}</b>
            <div class="small muted">Link usato: <span class="mono">${esc(e.url || url)}</span></div>
            ${e.details?.length ? `<details class="small"><summary>Dettagli tecnici</summary><ul>${e.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></details>` : ''}
            <div class="row">
              <button class="btn sm primary" data-act="retry">${ic('refresh')}Riprova</button>
              ${importState.alt ? '<button class="btn sm" data-act="usealt">Usa il testo condiviso</button>' : ''}
              <button class="btn sm" data-act="topaste">Incolla il testo</button>
            </div>
            <div class="small muted"><b>Dal telefono:</b> apri la ricetta in Chrome (non dall’app Google), tieni premuto sul testo, seleziona ingredienti e preparazione e usa <i>Condividi → Ricettario</i>: l’app legge direttamente il testo, senza scaricare la pagina.</div>`;
          status.querySelector('[data-act=retry]').onclick = go;
          status.querySelector('[data-act=usealt]')?.addEventListener('click', () => { draft = { ...parseRecipeText(importState.alt), source: url }; importState.alt = ''; location.hash = '#/new'; });
          status.querySelector('[data-act=topaste]').onclick = () => { importState.tab = 'paste'; drawTab(); };
        } finally { btn.disabled = false; }
      };
      tabEl.querySelector('[data-act=fetch]').onclick = go;
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
      if (params.url && params.auto) { params.auto = false; go(); }
    }
  };
  el.querySelector('.tabs').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tab]');
    if (!b) return;
    importState.tab = b.dataset.tab;
    drawTab();
  });
  el.querySelector('[data-manual]').addEventListener('click', () => { draft = null; });
  drawTab();
}
