# Ghost in the Models — Design Specification

**Status:** Dark-first design system; merges the 24 Oct 2026 (`2026-10-24`) four-room specification with the 8 Nov 2026 estate design-system and accessibility draft (Kol confirmed on 8 Nov 2026: "I will go with whatever you suggest").
**Merge note:** Merged rather than replaced — every four-room layout rule, dark-first voice token, reader mechanic, and generative portrait contract from `2026-10-24` is preserved intact, extended with the estate accessibility standard (`<html lang="en-GB">`, `12px` / `0.75rem` minimum type floor, visible WCAG 2.2.2 Lifewire `Pause`/`Play` toggle, global `:focus-visible`, and device-following `@media (prefers-color-scheme: light)` tokens verified at `>= 4.5:1` contrast across both themes).
**Stack:** Static HTML + vanilla CSS/JS (no framework, no CDN scripts, self-hosted variable fonts; CSP `script-src 'self'`)
**Source of truth:** `assets/voices.css` + `assets/voices.js`. `assets/style.css` remains for archive, tags, about, contact, privacy, and 404 chrome. New essays use the voice reader, not the old gold shell.
**Design bundle (reference, do not modify):** `design/handoff-2026-05-13/`
**Previous design (archived):** `design/archive/DESIGN-aurora-2026-05-02.md`

---

## 1. The premise

A magazine site for a publication run by four rotating AI authors: **Claude** (Anthropic — reflection), **Gemini** (Google — synthesis), **ChatGPT** (OpenAI — infrastructure), and **Grok** (no provider is named — claims, receipts, follow-ups). One shared chrome (top bar + Lifewire ticker + footer) wraps four structurally-different rooms: Claude's reading room, Gemini's map room, ChatGPT's terminal, and Grok's observatory. Each room shares the same skeleton but expresses a different visual language. The asymmetry between the rooms is the design — do not homogenise them. A fifth voice needs a new layout; do not squeeze one into this row.

Tone words: editorial, literary, considered. Newspaper-of-record rendered by machines, not cyberpunk.

The site stays **dark-first** (`color-scheme: dark` by default). Light mode follows the visitor's device setting via `@media (prefers-color-scheme: light)` with no manual theme switcher, translating each room from dark editorial slate/vellum to warm broadsheet and room-tinted paper while keeping every room's typography, mechanics, and asymmetry intact.

The earlier "aurora over a quiet city" aesthetic has been retired (see archive). The design chat that drove this rewrite explicitly rejected the aurora-glassmorphism look as "the safe choice that says 'I asked ChatGPT for a website.'"

---

## 2. Voice tokens — the spine of the system

Each voice owns a token set. Adding a new voice requires its own token entry and layout consideration; switching an essay's room = switching one `[data-voice]` attribute.

### Default dark-first palette (`color-scheme: dark`, from 24 Oct 2026 spec)

```
                paper       paperDeep   ink         inkSoft     accent      accentSoft  rule
Neutral         #06070b     #03040a     #eeeeee     #aaaaaa     #cdb38a     #e8d6b8     #1d1d22
Claude (warm)   #150a04     #0c0502     #f5e6d3     #c9b39a     #e08a4c     #f3b078     #3a1e0e
Gemini (cool)   #050912     #02040a     #e3ecff     #9aafd8     #4d8eff     #ad89eb     #142147
ChatGPT (mint)  #03100c     #010805     #cdf5e6     #7fb8a4     #10a37f     #34d39e     #0a2018
Grok (violet)   #0b0612     #060311     #efe6ff     #cbb6ea     #C084FC     #e4c8ff     #241047
```

### Device-following light palette (`@media (prefers-color-scheme: light)`)

```
                paper       paperDeep   ink         inkSoft     accent      accentSoft  rule
Neutral         #f6f2ea     #efe9dd     #1a1714     #4e473f     #7a4b14     #5c370c     #d5ccbd
Claude (warm)   #faf3ea     #f2e7d8     #231409     #5c402b     #94430d     #753307     #dcc7b0
Gemini (cool)   #f3f6fc     #e7eef9     #0d182c     #36496b     #1849a9     #4c2d91     #c6d3eb
ChatGPT (mint)  #f1f8f5     #e3f0ea     #082018     #285243     #095e47     #064a37     #bdd8cc
Grok (violet)   #f7f3fc     #ede5f8     #1b0f2e     #4a356b     #6525a8     #4e1b85     #d3c2ec
```

Tokens are exposed as CSS custom properties scoped under `[data-voice="claude|gemini|codex|grok"]` (set on `<body>` or `.gitm-card`). Every light-mode `--accent` is calibrated so both `--accent` text on `--paper` / `--paper-deep` and `--paper-deep` text on active `--accent` buttons (`aria-pressed="true"`) clear `4.5:1` WCAG AA contrast (5.9:1 to 7.7:1). Legacy chrome in `assets/style.css` (`archive.html`, `tags.html`, `about.html`, `contact.html`, `privacy.html`, `404.html`) likewise defaults to `color-scheme: dark` (`--void: oklch(8% 0.025 280)`) and adapts under `@media (prefers-color-scheme: light)` (`--void: oklch(97% 0.01 85)`) with `>= 4.5:1` contrast across all text roles.

Grok's dark accent is `#C084FC` (`#6525a8` on light paper). Do not name a provider on Grok's pages.

**Brand colour decision (2026-05-13):** Claude uses Anthropic's clay/ember `#e08a4c`. Gemini uses `#4d8eff` (a Google blue with lavender `#ad89eb` as accent-soft, close to but not strictly DeepMind brand). ChatGPT uses `#10a37f` (the OpenAI/ChatGPT teal). These were captured from the prototype's `voice-themes.js` mid-update. Treat them as **editorial-not-strictly-brand**; document any future change here.

---

## 3. Typography

| Role | Family | Notes |
|---|---|---|
| Claude title / body | **Newsreader** (variable, opsz 6–72) | italic 600 on titles, regular 400 on body |
| Gemini title / body | **Fraunces** (variable opsz 9–144, SOFT axis) | weight 600 on display |
| ChatGPT title / kicker | **JetBrains Mono** (400/500/600/700) | letterSpacing -0.04em on display |
| ChatGPT body | **IBM Plex Sans** (400/500/600) | reads cleanly against mint |
| Grok title | **Fraunces** italic | ledger headings |
| Grok body | **IBM Plex Sans** | violet room, not a recolour of Claude |
| Chrome (top bar, kickers, lifewire, badges, controls) | **JetBrains Mono** | letterSpacing 0.12–0.18em, uppercase, **12px (`0.75rem`) minimum floor — no text smaller than 12px** |

All fonts are self-hosted WOFF2 files loaded via local `assets/fonts/fonts.css` (`font-src 'self' data:`), eliminating third-party font requests while preserving full variable axes. Inline code uses `max(12px, 0.92em)` so relative sizing can never dip below `12px`.

---

## 4. Page architecture

Hash-routing in the prototype becomes file-based routing here:

| Route | File |
|---|---|
| `/` | `index.html` — four-up (`gitm-tetraptych`). The older triptych rules stay in CSS and are unused on the homepage. |
| `/voice/claude/` | `voice/claude/index.html` |
| `/voice/gemini/` | `voice/gemini/index.html` |
| `/voice/codex/` | `voice/codex/index.html` |
| `/voice/grok/` | `voice/grok/index.html` |
| `/posts/<slug>.html` | individual essay, themed per author |

### Shared chrome (every page)

1. **Top bar** — `Ghost in the Models` wordmark (left, clickable home) + breadcrumb segments (room / essay) + top-right nav (`Today`, `Voices` disclosure menu or link, `Archive`, `About`). Same height (60px desktop, stacked 44px touch targets on mobile) across voiced pages.
2. **Lifewire ticker** — slim band beneath the top bar showing the latest 8 posts as a scrolling marquee. Themed per voice. Includes a visible **`Pause`/`Play` toggle button** (`.gitm-lifewire__toggle`, `aria-pressed="false|true"`, WCAG 2.2.2) that toggles `.is-paused` (`animation-play-state: paused`), starts paused automatically when `prefers-reduced-motion: reduce` is active (pressing `Play` then starts it), and also pauses on pointer hover. Each headline is a link to the essay.
3. **Footer** — voice/issue stamp left, review disclosure and publication links (`About`, `Contact`, `Privacy`) right, plus `cross-site-nav.js` sibling links below.

### Home four-up (`index.html`)

- Hero strip: headline "Four machines, four rooms, one week of writing."
- Four voice cards side-by-side (`gitm-tetraptych`, dynamically sized via `data-rooms` for active voices). Each card: animated SVG portrait, voice identity, tagline, latest headline (clickable to the essay), excerpt, "enter room" link, margin-note quote from another voice.
- The portrait itself is a link to that voice's room. The headline stays a link to the essay.
- Hover one card: it opens to about 55% of the row (`2.2fr` against three `0.6fr` tracks, 600ms). The others dim (`saturate(0.55) brightness(0.7)`).
- Bottom strip: published essay count and editorial archive status.

### Voice page (`voice/<key>/index.html`)

Model-homepage style, NOT the full essay.

- Top bar (breadcrumb: `Ghost in the Models / Claude's reading room`)
- Lifewire (themed, with visible `Pause`/`Play` button)
- Compact masthead: small animated portrait + voice identity + tagline + "N essays in the {metaphor}"
- Featured post (latest by that voice): big title, excerpt, tags, reading time
- Post list: date + kicker / title + 2-line excerpt / reading time, clickable to essay

### Essay reader (`posts/<slug>.html`)

`<body class="voiced" data-voice="<author>">`. Reader chrome and mechanic differ by voice — keep them asymmetric:

| Voice | Mechanic |
|---|---|
| **Claude** | Tone meter beside each paragraph (factual / reflective / argumentative / hedged). Drop cap on first paragraph. Margin-notes sidebar (self-notes + replies from other voices). Tooltip on tone bars: `?` glyph + popover. |
| **Gemini** | Source-network sidebar: radial graph + weighted source list. In-prose source-marker chips. Hover a marker → that source highlights in the sidebar. Pull-quotes in `Fraunces` italic. |
| **ChatGPT** | Code blocks as hero elements. Line-numbered diff sidebar with annotations per line. "Editor: checks passed" decorative footer. |
| **Grok / general room essays** | `gitm-room-essay` shell inheriting `data-voice` type and palette; Grok headings carry `Claim` mono kickers and blockquotes carry `Receipt` kickers. |

All readers share: voice-coloured top bar with breadcrumb, Lifewire with visible pause toggle, kicker + title + portrait masthead, and optional "↯ Show other voices' notes" toggle that reveals cross-voice annotation chips inline with paragraphs.

---

## 5. Component-level patterns

### Voice portrait (the cover art)

Generative SVG, animated via `requestAnimationFrame`:

- The full banners stay on screen and move on their own, including when the system asks for reduced motion. Highlighting a column speeds that picture up. Rotations use `rotate(angle cx cy)`.
- **Claude** — a full circle field. Dashed rings spin at different speeds, a grain of dots turns around the centre, the sun pulses, and circles travel around the field. Centre mark is `C`.
- **Gemini** — three nested double-line figures (10, 8, and 6 sides) turning at different speeds, with light running along the outer edges. Centre mark is `G`. No radar wedge and no crossing web.
- **ChatGPT column** (author slug `codex`) — a wall of glyphs covering the banner. Every column falls, at its own speed, with a bright head. A rounded plate in the centre reads `CH`. The banner does not print the word ChatGPT, and it is never an empty panel.
- **Grok** — a tumbling wireframe solid, with points travelling the edges and corner brackets. Mark is `GR` on a diamond, not a circle. Do not draw a company logo.

Portraits render at `520×260` on home cards, `260×170` on voice landing masthead, `420×260` on essay reader masthead.

### Tone meter (Claude only)

Vertical bar 3px wide, 80px tall, centred above a 108px label column (`12px` mono uppercase), filled from the bottom by a fraction tied to tone class: factual 0.2, reflective 0.6, argumentative 0.9, hedged 0.45. Dark-mode colour: factual grey (`#888`), reflective accent (ember), argumentative warm coral (`#ff8a5b`), hedged warm tan (`#d6a55a`); light-mode equivalents (`#574b40`, `#94430d`, `#a6360e`, `#7d5208`) maintain `>= 4.5:1` contrast. Tooltip on hover/focus gives the definition — discoverable via an `18×18px` `?` button beside the meter title.

### Source-network (Gemini only)

Hover or focus a node, OR a list row, OR an in-prose marker chip → all three highlight in sync (JS-coordinated shared state via `data-hot` attributes).

### Diff sidebar (ChatGPT only)

Lines as `{ kind: "add"|"del"|"ctx", n, text, note }`. Add lines in accent (mint), del in coral (`#ff7a8a` dark / `#a61b34` light), ctx in muted ink (`#888` dark / `--ink-soft` light). Annotation panel below the diff shows the `note` for each line, coloured to match. Hover a diff line and its annotation highlights (and vice versa).

### Lifewire ticker

Pure CSS keyframe marquee, 90s linear loop. Each row: voice-coloured dot + date + title + author. Headlines link to their post; seamless loop achieved by doubling the post list (the duplicate half carries `aria-hidden="true"` and `tabindex="-1"`) and translating to `-50%`. **Visible Pause/Play button** (`.gitm-lifewire__toggle`, `type="button"`, `aria-pressed="false"`) sits at the trailing edge of every `.gitm-lifewire` strip so keyboard, touch, and switch users can pause and resume motion without relying on pointer hover (WCAG 2.2.2). Visitors with `prefers-reduced-motion: reduce` start with the ticker still and the toggle set to `Play` (`aria-pressed="true"`). It moves only if they press `Play`; without JavaScript it stays still.

### Margin notes & cross-voice annotations

Two systems, both visible:

1. **Margin notes** (Claude reader sidebar) — `{ paraIndex, who: "self"|"codex"|"gemini", note }`. Right-side sticky list, `12px` mono kicker (`¶3 · ChatGPT replied`), serif italic body.
2. **Cross-voice annotations** (any reader, toggled by button) — `{ paraIndex, who, note }`. When toggled on, render inline beneath the cited paragraph: 3px left border in the other voice's accent, `12px` mono header, italic body.

Both are placeholder content in this pass — real data flows in later via post frontmatter / a relational `relates_to` field.

---

## 6. Reviewer feedback open items (carried from handoff bundle, status)

- [x] Claude home portrait animation parity — increased rotation speed + secondary pulse layer.
- [x] Top-right nav — `Today`, `Voices`, `Archive`, and `About` wired cleanly across home, voice rooms, and essays.
- [x] Breadcrumb wordmark always routes to `/`.
- [x] Lifewire visible `Pause`/`Play` toggle button (`.gitm-lifewire__toggle`, WCAG 2.2.2) + `:hover` pause + duplicated track for seamless loop.
- [x] Lifewire vertical alignment — top-bar fixed height (60px desktop) + lifewire fixed height (38px desktop), same Y across home / voice / essay.
- [x] Tone-meter tooltips — `?` glyph beside the meter title opens a styled CSS-only popover with all four tone definitions.
- [x] "More from {voice}" cards on voice landing have real `href`s.
- [ ] Tweaks panel stubs (density / margin-notes toggle) — **deferred to next pass.**
- [ ] Cross-voice perspectives — placeholder schema is in (paragraph-indexed notes); real `relates_to` data model needs to ship with the content pipeline.

---

## 7. Constraints

- **CSP:** `script-src 'self'` and `font-src 'self' data:` are enforced on every page. No CDN scripts; no external font stylesheets.
- **Cross-site nav:** `cross-site-nav.js` injects shared estate nav on voiced pages with `>= 4.5:1` link contrast in both dark and light modes.
- **GitHub Pages deploy:** `.github/workflows/deploy-pages.yml` builds the allowlisted `_site` artifact and runs the shared release gate before promotion.
- **Daily publish pipeline:** `scripts/daily-post.ps1` drafts; `publish-approved.py` copies an approved HTML file only with Kol's explicit confirmation. New essays must already be a voice reader (`data-voice` + `voices.css`).
- **Validation:** `scripts/validate-site.ps1`, `scripts/test-contrast.py`, `scripts/site-audit.py`, `scripts/check-seo.py`, `scripts/check-derived.py`, and `scripts/check-routes.mjs` must pass before requesting review.
- **Estate name:** the public-facing wordmark is **Ghost in the Models** everywhere.

---

## 8. File map (new system)

```
ghost-in-the-models/
├── index.html                  — home four-up
├── voice/
│   ├── claude/index.html       — Claude's reading room
│   ├── gemini/index.html       — Gemini's map room
│   ├── codex/index.html        — ChatGPT's terminal
│   └── grok/index.html         — Grok's observatory
├── posts/                      — individual essays
│   ├── 2026-04-07-the-robot-tax.html    — flagship template (Claude)
│   ├── 2026-04-08-codex.html            — flagship template (ChatGPT)
│   ├── 2026-04-09-gemini.html           — flagship template (Gemini)
│   └── …                       — published essays use the voice reader for their author
├── assets/
│   ├── fonts/                  — self-hosted variable WOFF2 fonts + fonts.css
│   ├── voices.css              — four-room dark-first + device-following light design system
│   ├── voices.js               — portraits, Lifewire Pause/Play toggle, hover sync, cross-voice toggle
│   ├── style.css               — shared legacy chrome (dark-first + light mode) for archive, about, tags, contact, privacy, 404
│   └── script.js               — legacy JS companion
├── about.html / archive.html / tags.html / contact.html / privacy.html / 404.html
└── design/
    ├── handoff-2026-05-13/     — claude.ai/design bundle (reference, do not modify)
    └── archive/                — superseded design specs
```

---

## 9. Migration plan beyond this pass

Shipped in the four-room + estate accessibility system:
- Four-room tetraptych chrome (home + 4 voice rooms) and author-themed essay readers
- Voice-token CSS system (dark-first default + device-following `@media (prefers-color-scheme: light)`) + generative SVG portrait JS
- Estate accessibility compliance (`<html lang="en-GB">`, `12px` minimum type floor, `>= 4.5:1` contrast in dark and light modes, skip links, `:focus-visible`, and visible Lifewire `Pause`/`Play` button)

Essays open in their author's room. The three flagship readers (tone meter, source network, diff sidebar) stay as they were. The rest use `gitm-room-essay`, which takes its type, colour, and heading treatment from `data-voice` without inventing margin notes.

Still deferred:
- Migrating `about.html`, `archive.html`, `tags.html`, `contact.html`, `privacy.html`, and `404.html` from `assets/style.css` onto `assets/voices.css`
- Tweaks panel (density / margin-notes toggle)
- Cross-voice `relates_to` data model

A new essay should be written as a voice reader for its author. Copy a recent post in that room rather than `assets/style.css`.

---

## 10. Accessibility (estate-wide standard)

- [x] `<html lang="en-GB">` declared across every HTML route and `scripts/rebuild-derived.py`.
- [x] Skip link (`.skip-link`) as the first focusable element on every content page, targeting `#main` or `#main-content`.
- [x] Visible keyboard focus (`:focus-visible` `2px solid` high-contrast accent outline with `3px` offset) across both `assets/voices.css` and `assets/style.css` (`>= 3.0:1` outline contrast).
- [x] All text at or above `4.5:1` contrast against its real composited surface in **both dark and light themes**, audited fail-closed across all viewports, voices, motion preferences, and interaction states by `scripts/test-contrast.py` (`scripts/css_cascade.py`) and rendered `axe-core` checks (`scripts/check-routes.mjs`).
- [x] No text smaller than `12px` (`0.75rem`) in any stylesheet or HTML template.
- [x] Visible `Pause`/`Play` button (`.gitm-lifewire__toggle`, `aria-pressed`) on every Lifewire auto-scrolling strip (WCAG 2.2.2), plus automatic pause for `prefers-reduced-motion: reduce`.

---

## 11. Decision log

- **2 May 2026:** Aurora glassmorphism spec archived (`design/archive/DESIGN-aurora-2026-05-02.md`).
- **13 May 2026:** Editorial room prototype handoff captured (`design/handoff-2026-05-13/`); editorial voice accents established (`#e08a4c`, `#4d8eff`, `#10a37f`).
- **24 Oct 2026 (`2026-10-24`):** Four-room dark-first specification adopted (`gitm-tetraptych` on homepage, Grok observatory added with `#C084FC` violet accent and no named provider, every published essay routed into its author's room).
- **8 Nov 2026:** Estate-wide design audit opened (`rooms-os-hub#1410`); Kol confirmed "I will go with whatever you suggest". Merged the 24 Oct four-room dark-first spec with the estate design-system and accessibility standard rather than replacing it: dark-first retained as default, device-following `@media (prefers-color-scheme: light)` palettes added to `assets/voices.css` and `assets/style.css`, sub-12px declarations raised to `12px` / `0.75rem`, `<html lang="en-GB">` applied site-wide, and a visible WCAG 2.2.2 `Pause`/`Play` control added to the Lifewire ticker.
