---
name: Ricettario — Maiolica di Vietri
version: 1
source: css/styles.css, js/utils.js, index.html, icons/icon.svg, fonts/
direction: .impeccable/surfaces/index-html.md
recorded: 2026-12-08
sidecar: .impeccable/design.json
colors:
  light:
    bg: "#f3f5f9"
    surface: "#ffffff"
    surface-2: "#eaeef6"
    border: "#dde3ee"
    text: "#13254d"
    muted: "#55607a"
    brand: "#1d4796"
    brand-2: "#2a5bb8"
    accent: "#1d4796"
    accent-2: "#163a7c"
    accent-soft: "#e4ebf8"
    action: "#f2b705"
    action-2: "#ffc61a"
    on-action: "#13254d"
    olive: "#257a4b"
    olive-soft: "#e1f1e7"
    ok-ink: "#1d5c38"
    lemon-soft: "#fdf3cf"
    warn: "#8a5d00"
    timer-ink: "#6b4a00"
    danger: "#b3261e"
    danger-soft: "#fadcd8"
    on-accent: "#ffffff"
    today: "#1d4796"
  dark:
    bg: "#0b1330"
    surface: "#121d42"
    surface-2: "#1a2756"
    border: "#22305a"
    text: "#e8edf8"
    muted: "#9aa8c8"
    brand: "#0f1a3e"
    brand-2: "#24387a"
    accent: "#8fb0f0"
    accent-2: "#b3c9f5"
    accent-soft: "#1d2c60"
    action: "#f2b705"
    action-2: "#ffc61a"
    on-action: "#13254d"
    olive: "#6fcf97"
    olive-soft: "#15352a"
    lemon-soft: "#3a3110"
    warn: "#f2c94c"
    danger: "#f2827a"
    danger-soft: "#42201d"
    on-accent: "#0b1330"
    today: "#f2b705"
typography:
  display: { family: "Bricolage Grotesque", file: "fonts/bricolage-grotesque-latin*.woff2", weights: "200-800 variable" }
  ui: { family: "Manrope", file: "fonts/manrope-latin*.woff2", weights: "200-800 variable" }
  body: { size: 16px, line-height: 1.55 }
  h1: { family: display, size: 2.1rem, phone: 1.7rem, phone-band: 1.6rem, weight: 700, tracking: -0.025em }
  h2: { family: display, size: 1.3rem, weight: 650, tracking: -0.015em }
  h3: { family: ui, size: 1.02rem, weight: 700 }
  card-title: { family: display, size: 1.08rem, weight: 600, clamp: 3 }
  group-label: { family: ui, size: 0.75-0.8rem, weight: 700, tracking: 0.08-0.1em, case: upper }
  meta: { family: ui, size: 0.78rem, weight: 500 }
rounded:
  pill: 99px
  xl: 24px
  card: 16px
  day: 18px
  control: 12px
  sm: 10px
  tile-mini: 5px
shadow:
  rest: "0 1px 2px rgba(19,37,77,.06), 0 4px 16px -8px rgba(19,37,77,.16)"
  hover: "0 12px 28px -14px rgba(19,37,77,.35)"
  lg: "0 18px 50px -12px rgba(19,37,77,.35)"
layout:
  nav-w: 240px
  bottom-h: 64px
  breakpoint-phone: "max-width: 899px"
  content-max: 1220px
---

# Ricettario — Maiolica di Vietri

Bianco smaltato e blu cobalto. È prima di tutto un'app di lavoro (cucina, supermercato, PC); la Costiera vive nel colore e in un unico motivo a piastrella, mai in ornamenti. Rifiuta il vecchio aspetto crema + serif + terracotta.

Questo documento descrive l'app com'è stata costruita (css/styles.css, js/utils.js, index.html, icons/icon.svg). Dove il contratto di direzione e il codice divergono, vale il codice.

## 1. Palette

Tutti i colori passano dalle variabili in `:root` (inizio di `css/styles.css`). Il tema scuro si attiva con `prefers-color-scheme: dark` oppure con `data-theme="dark"`; i due blocchi hanno valori identici e vanno tenuti allineati.

| Ruolo | Variabile | Chiaro | Scuro |
|---|---|---|---|
| Fondo smaltato | `--bg` | #f3f5f9 | #0b1330 |
| Superficie | `--surface` | #ffffff | #121d42 |
| Superficie 2 (schede, segmenti, vuoti) | `--surface-2` | #eaeef6 | #1a2756 |
| Filo | `--border` | #dde3ee | #22305a |
| Inchiostro | `--text` | #13254d | #e8edf8 |
| Testo secondario | `--muted` | #55607a | #9aa8c8 |
| Cobalto (guscio) | `--brand` / `--nav-bg` | #1d4796 | #0f1a3e |
| Evidenza (testo, bordi, attivo) | `--accent` / `--sea` | #1d4796 | #8fb0f0 |
| Evidenza tenue | `--accent-soft` / `--sea-soft` | #e4ebf8 | #1d2c60 |
| Giallo azione | `--action` | #f2b705 | #f2b705 |
| Testo sul giallo | `--on-action` | #13254d | #13254d |
| Verde ramina (fatto) | `--olive` / `--ok` | #257a4b | #6fcf97 |
| Ramina tenue | `--olive-soft` | #e1f1e7 | #15352a |
| Limone tenue (note, timer, avvisi) | `--lemon-soft` / `--warn-soft` | #fdf3cf | #3a3110 |
| Avviso | `--warn` | #8a5d00 | #f2c94c |
| Errore | `--danger` / `--danger-soft` | #b3261e / #fadcd8 | #f2827a / #42201d |
| Oggi (menu) | `--today` | cobalto | giallo |

`--sea`, `--lemon`, `--ok`, `--warn-soft` sono alias storici: nei nuovi componenti usare `--accent`, `--action`, `--olive`, `--lemon-soft`.

## 2. Ruoli dei colori

- **Cobalto = il guscio.** Barra laterale su PC, fascia d'intestazione sul telefono, icona dell'app, `theme-color`. Nel contenuto il cobalto è solo testo d'evidenza, chip attivi, numeri dei passaggi, linguette attive; non riempie superfici di contenuto.
- **Giallo = solo azioni.** `--action` con testo `--on-action` (blu notte, mai bianco) su ciò che si preme per fare qualcosa: `.btn.primary`, `.fab`, pulsante dell'avviso con azione, pulsante della barra di aggiornamento, conteggio filtri. Eccezioni ammesse e già presenti: il pallino/badge di notifica (Spesa, "Altro" con modifiche da inviare), l'icona della voce attiva nella barra laterale, le stelle del voto, "oggi" nel tema scuro. Un solo pulsante giallo per vista.
- **Verde ramina = fatto.** Caselle spuntate (ingredienti, spesa, modalità cucina), passaggi completati, "in casa", chip rapidi della spesa, barra di compatibilità della dispensa, nota di stagione. Mai per un'azione.
- **Rosso** solo per errori ed eliminazioni (`.btn.danger`, `.shop-del:hover`, timer che suona).

## 3. Tipografia

- **Bricolage Grotesque** (variabile 200–800, `--serif`) per titoli: h1 700 con interlinea 1.15 e spaziatura −0.025em; h2 650; titoli delle schede ricetta 600; numeri grandi (contatore spesa, versione, calorie, statistiche).
- **Manrope** (variabile 200–800, `--font`) per tutta l'interfaccia: corpo 16px / 1.55, pulsanti 600 (primario 800), meta 0.78rem 500.
- Etichette di gruppo in maiuscoletto Manrope 700, 0.75–0.8rem, spaziatura 0.08–0.1em: reparti della spesa, Pranzo/Cena nel menu, gruppi di "Altro", etichette dei campi. Etichettano un gruppo di contenuti; non stanno sopra un titolo come occhiello.
- Caratteri inclusi in `fonts/` con `unicode-range` latin e latin-ext, precaricati in `index.html`. Nessun carattere di sistema per i titoli.
- Cifre tabellari (`tabular-nums`) per timer, orari del programma, calorie.

## 4. Forme e ombre

- Raggi: pillola 99px (chip, badge, contatore porzioni); 24px modali; 18px giorno del menu e portate; 16px schede (`--radius`), linguette, timer; 14px righe della spesa, segmenti; 12px pulsanti e campi; 10px pulsanti piccoli e voci del menu (`--radius-sm`); caselle di spunta 6px quadrate "come piastrelle".
- Ombre morbide tinte di blu notte: `--shadow` a riposo, `--shadow-hover` al passaggio, `--shadow-lg` per elementi sospesi (timer, modali, barra di aggiornamento). Nel tema scuro le ombre diventano nere. Niente ombre dure sfalsate.
- Bordo a filo 1px `--border` su tutte le superfici bianche.

## 5. Componenti

**Pulsanti (`.btn`).** Superficie bianca, filo, 12px, min 42px, Manrope 600. `primary`: giallo pieno, testo blu notte 800. `ghost`: trasparente. `sm`: 34px, 10px. `on`: evidenza tenue con testo cobalto. `danger`: solo colore del testo. Il pulsante WhatsApp (`.btn.wa`) è secondario: superficie bianca con l'icona verde, non giallo. Pressione `scale(.97)`; focus anello 2px cobalto con scostamento 2px. Nella fascia cobalto del telefono i pulsanti non primari diventano vetro bianco (12% di fondo, 28% di bordo).

**Chip (`.chip`).** Pillola bianca con filo, 0.85rem. `on`: cobalto pieno, testo `--on-accent`. Stati: `ok` ramina tenue, `miss` rosso tenue, `warn` limone tenue, `quick` ramina tenue (aggiunta rapida della spesa). Nei chip del menu e nella scelta ricetta il nome è preceduto dalla mini piastrella da 20px (28px nell'elenco di scelta).

**Linguette e segmenti (`.tabs`, `.seg`).** Binario `--surface-2` con padding 4–5px; la voce attiva è una superficie bianca con testo cobalto e `--shadow`. Sotto 560px le linguette a tre voci vanno in griglia e il testo va a capo; con quattro voci si dispongono su due righe.

**Schede ricetta (`.rcard`).** Superficie, filo, 16px, `--shadow`; al passaggio si alzano di 3px. Miniatura 4:3 (foto o piastrella), corpo 12/14px, titolo Bricolage fino a 3 righe, meta in fondo. Griglia `auto-fill minmax(240px)`, due colonne sotto 520px.

**Lista della spesa.** Colonna max 780px. In alto il contatore (numero Bricolage cobalto 1.7rem). Gruppi per reparto con etichetta maiuscola cobalto e filo che chiude la riga. Ogni voce è una riga bianca a 14px, alta almeno 52px, tutta toccabile; casella quadrata che diventa ramina con la spunta; voce presa barrata in `--muted`; eliminazione in una colonna da 48px separata da un filo. Sul telefono il campo di aggiunta è sospeso sopra la barra in basso, con i chip rapidi che compaiono al focus.

**Settimana (`.week`, `.day`).** Giorni come schede da 18px; 7 colonne da 1200px, altrimenti `auto-fill minmax(190px)`. Oggi: bordo e anello di 1px in `--today`. Voci (`.plan-item`) su `--accent-soft` (pranzo) e `--surface-2` (cena), nomi fino a 3 righe con la mini piastrella davanti. Slot vuoto: bordo tratteggiato che al passaggio diventa cobalto. Sotto 760px etichetta del pasto a sinistra e voci a destra.

**Barra in basso (telefono, < 900px).** Superficie bianca, 64px + area sicura, filo superiore. Cinque voci: icona disegnata 22px in una capsula 54×30, etichetta 0.75rem 600. Attiva: capsula `--accent-soft`, icona ed etichetta cobalto 800. Badge giallo sulla Spesa. Nella vista ricetta la barra lascia il posto alla barra "Inizia a cucinare".

**Barra laterale (PC, ≥ 900px).** 240px, cobalto con il motivo a piastrella tenue (7%) che sfuma verso il basso. Marchio (icona 38px + "Ricettario" Bricolage + "Cucina di casa"). Voci 14px di raggio, testo bianco al 78%; attiva: vetro bianco 16%, testo bianco 700, icona gialla. In fondo il pulsante di sincronizzazione con pallino di stato e la versione.

**Fascia d'intestazione (telefono).** Il primo `.page-head` di ogni vista diventa una fascia cobalto a filo dei bordi (min 96px, area sicura in alto) con titolo bianco 1.6rem. Il motivo a piastrella (13% di bianco) compare a destra: sfumatura `linear-gradient(90deg, cobalto 42%, trasparente 80%)` sopra il motivo.

**Icone.** Disegnate in SVG 24×24, tratto 1.8, estremità arrotondate, `currentColor` (navigazione, pulsanti, eliminazione).

## 6. La firma: la piastrella

La piastrella di maiolica a quattro petali (quattro ellissi a tratto, bottone centrale) è l'unico motivo decorativo dell'app. Compare in tre forme:

1. **Icona dell'app** (`icons/icon.svg`): petali bianchi su cobalto, bottone giallo.
2. **Motivo del guscio** (`--motif`, `--motif-soft`): petali bianchi al 13% (fascia del telefono) e al 7% (barra laterale), modulo 56px.
3. **Miniatura delle ricette senza foto** (`.tint-0/1/2` → `--tile-img`, modulo SVG 28px):
   - `tint-0` cobalto: smalto #fbfbf9, petali cobalto, bottone giallo, quarti d'angolo ramina;
   - `tint-1` ramina: fondo #e7f3ec, petali ramina, bottone cobalto;
   - `tint-2` giallo: fondo `--lemon-soft`, petali #c48f00, bottone cobalto;
   - ognuna ha la sua versione scura (fondi #16224f, #12302a, #2e2810; petali `--accent`/`--olive`/giallo scuri).

Regole:
- Il colore viene da `recipeTint(r)` (js/utils.js): hash di categoria (o titolo) modulo 3. Tutte le ricette di una categoria hanno lo stesso colore.
- Dimensione del modulo per contesto (`--tile-s`): scheda ricetta 76px sul telefono e 112px su PC; suggerimenti dispensa 38px; miniatura eventi 21px; dettaglio senza foto 44px (fascia alta 110px); mini piastrella 20px (28px nella scelta ricetta).
- Se la ricetta ha un'emoji scelta, `thumbFace(r)` la mette sopra la piastrella su un quadratino di smalto bianco con anello cobalto (`.face`). Per la mini piastrella invece `miniTile(r)` mostra l'emoji al posto della piastrella.
- La foto vince sempre sulla piastrella.
- La piastrella non si usa come sfondo di superfici di contenuto, pulsanti o sezioni: solo icona, guscio, miniature e il biglietto del menu stampabile in stile Vietri/festivo.

## 7. Movimento

Comparsa della vista solo in opacità (0.25s; un `transform` sposterebbe le barre fisse). Transizioni 0.15s su colore e bordo. Schede che si alzano di 3px, foto che si ingrandisce del 4%. `prefers-reduced-motion` azzera animazioni e transizioni.

## 8. Da fare e da non fare

- Fare: un solo giallo per vista, sulla cosa da fare; verde solo quando qualcosa è fatto; superfici bianche con filo su fondo smaltato.
- Fare: aggiungere colori come variabili in entrambi i blocchi scuri.
- Non fare: testo bianco sul giallo; giallo come decorazione; cobalto pieno dentro il contenuto (schede, sezioni).
- Non fare: occhielli o etichette sopra i titoli; emoji o glifi Unicode come icone dell'interfaccia; ombre dure sfalsate; caratteri di sistema per i titoli.

## 9. Questioni aperte (non ancora risolte)

- **Glifi residui**: le icone dell'interfaccia sono ora SVG disegnati (`js/icons.js`, funzione `ic(nome)`, tratto 1.8 come la navigazione). Restano come testo il "+" del pulsante flottante, il ⋯ delle azioni e il ▸ dei riepiloghi in "Altro"; le frecce → nel testo descrittivo e le emoji nei messaggi WhatsApp sono contenuto. Le emoji scelte dall'utente per una ricetta restano.
- **Manca la scheda "Stasera" su Ricette**: la storia del contratto ("vede cosa cucinare stasera") non ha ancora un elemento in apertura.
- **L'etichetta "Menu ed eventi"** nella barra in basso va su due righe.
- **Colori fuori variabile**: #13254d, #b8c6e6, #f2b705, #e1f1e7 scritti a mano in eventi (`.ev-hero`, `.ev-shopcard`, `.ev-tag`), timer, barra di aggiornamento e biglietto del menu; ombra di `.shop-add` in rgba(20,30,40); verde WhatsApp in due valori diversi (#1a9e55, #25d366).
- **Giallo decorativo**: i numeri di `.ev-nums` sono gialli senza essere azioni.
- **Occhielli**: `.ev-kicker` sopra il titolo dell'evento e il numero del passaggio "come occhiello" in modalità cucina; difetti presenti, non regole.
