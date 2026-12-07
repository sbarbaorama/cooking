# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The owner and their family. They use it in the home kitchen while cooking (tablet or phone propped on the counter, hands busy), at the supermarket with the shopping list on the phone, and at the PC to import recipes, plan the week's menu and prepare events. Phone, tablet and PC carry equal weight.

## Product Purpose

A personal, offline-first recipe book for home cooking: collect recipes from anywhere (pasted text, links, web search, bookmarklet, Android share), cook from them, and run the household's food logistics around them — pantry, shopping list, weekly menu, special-occasion events. Success is that the family reaches for it instead of browser tabs, screenshots and paper lists.

## Positioning

One private recipe book that knows what is in the house: recipes, pantry, shopping and menu share the same ingredient understanding (Italian singular/plural, generic names, aisle grouping, seasonal produce, calorie estimates), and the data lives on the family's own devices and private GitHub repository, not a service.

## Operating Context

- Cooking: recipe detail with scalable servings, tickable ingredients, step timers, full-screen cooking mode (one step per screen, screen kept on).
- Shopping: list grouped by aisle, sent over WhatsApp, shared with a family member's phone.
- Planning: weekly lunch/dinner menu with auto-fill styles; Eventi section for special-occasion menus with a reorderable preparation schedule and start times.
- Importing: Italian recipe sites (GialloZafferano, Cookist, Cookaround, Misya…), pasted text, Android share target.
- Installed as a PWA on Android, tablet and PC; works offline.

## Capabilities and Constraints

- Plain HTML/CSS/JavaScript ES modules, no build step, no dependencies; served by GitHub Pages; fonts bundled locally for offline use.
- Light and dark themes already supported.
- Sections: Ricette, Dispensa, Spesa, Menu, Eventi, Altro (settings, sync, backup, stats).
- Interface language: Italian.

## Brand Commitments

None binding on the visual side: the user confirmed (2026-12-07) that name, icon, palette and navigation layout may all change in a redesign. Only functions and content must be preserved.

## Evidence on Hand

- Sample recipes in `js/samples.js`; real data lives in the user's private repository and is not in this codebase.
- No food photography ships with the app; recipe photos are the user's own, optional per recipe. Do not invent claims or external users.

## Product Principles

1. Usable with messy hands and a glance: the cooking path must read at a distance.
2. One ingredient truth across recipes, pantry, shopping and menu.
3. Private and offline by default; nothing depends on a service being up.
4. Fast capture: getting a recipe in must be easier than bookmarking it.
