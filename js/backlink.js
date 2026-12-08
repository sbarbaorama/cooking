// Da dove si è arrivati a una ricetta: serve a tornare all'evento invece che all'elenco,
// e a collegare al menu la ricetta creata da un "piatto libero".
// { ev, title } = si è aperta una ricetta dalla pagina di un evento
// { ev, title, course, dish } = si sta creando la ricetta di un piatto libero
import { esc } from './utils.js';
import { ic } from './icons.js';

const K = 'ricettario.back';

export function getBack() {
  try { return JSON.parse(sessionStorage.getItem(K)) || null; } catch { return null; }
}

export function setBack(ctx) {
  if (ctx) sessionStorage.setItem(K, JSON.stringify(ctx));
  else sessionStorage.removeItem(K);
}

/** Pulsante "← Nome evento", oppure quello predefinito se non si arriva da un evento. */
export function backButton(fallbackHref, fallbackLabel) {
  const b = getBack();
  return b?.ev
    ? `<a class="btn ghost" href="#/ev/${b.ev}">${ic('arrow-left')}${esc(b.title || 'Evento')}</a>`
    : `<a class="btn ghost" href="${fallbackHref}">${fallbackLabel}</a>`;
}

