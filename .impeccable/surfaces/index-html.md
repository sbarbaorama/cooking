---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["css/styles.css"]
---

# Ricettario — intera app (Ricette, Spesa, Menu, Dispensa, Eventi, Altro)

Mode: Operate. Audience: owner and family, at the kitchen counter, at the supermarket, at the PC. Task: find a recipe, cook it, shop, plan the week. Constraint: plain HTML/CSS/JS, offline fonts, light and dark themes, Italian copy. Redesign requested 2026-12-08: Mediterranean colours, interface closer to professional apps; nothing of the old look is binding.

## Direction contract

THESIS: Maiolica di Vietri: glazed white and cobalt, a working app first; the Costiera lives in colour and one tile motif, never in ornament. Refuses the cream + serif + terracotta default the app had.

OWN-WORLD: cobalt #1d4796 shell (phone header band, PC sidebar), cool glazed ground #f3f5f9 with white surfaces and hairline #dde3ee borders, ink #13254d. Yellow #f2b705 with navy text only on things you can press to act. Verdigris green #257a4b for done states (ticked, in cart). Dark: night blue #0b1330 ground, #121d42 surfaces, yellow for today and actions. Type: Bricolage Grotesque for headings, Manrope for UI. Drawn SVG icons.

STORY: the visitor sees what to cook tonight, finds a recipe, ticks the shopping list in the aisle and plans the week, without the theme getting in the way.

FIRST VIEWPORT: phone: cobalt band with the screen title and its context line; content on glazed white below; white bottom bar, active item cobalt on a pale tile. PC: cobalt sidebar, title in navy Bricolage on the ground, content grid.

FORM: picked card Maiolica di Vietri (IMPECCABLE’S PICK, my rank 1 of 7, first hand); seed:1eb75e9b96a171ce. Signature move: four-petal maiolica tile as the thumbnail of every recipe without a photo, tinted per category (yellow, verdigris, cobalt), and as a faint motif in the header band.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
