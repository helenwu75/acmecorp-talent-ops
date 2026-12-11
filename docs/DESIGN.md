# Design spec

Source of truth for how Talent Ops looks and reads. Measured from cognition.com's production CSS and pages (Dec 2026); docs.devin.ai (Mintlify) noted where it differs.

## Brand tokens (measured)

| Token | cognition.com value | Talent Ops use |
|---|---|---|
| `--color-background` | `#f7f6f5` | Page background |
| `--color-surface` | `#fff` | Tables, panels |
| `--color-text-primary` | `#000` | All primary text |
| `--color-text-secondary` | `#191919` at 56% (= `#7b7a7a`, 3.96:1) | **Darkened to 68% (`#60605f`, 5.83:1)** to meet WCAG AA at 12–13px |
| `--color-border` | `#000` at 6% (`#e8e7e6`) | Hairline rules; 10% (`#dedddc`) for table row rules |
| `--color-button` | `#191919` | Primary button fill (square corners) |
| `--color-accent` | `#2200ff` (7.75:1) | Active nav, links, selected row marker, "supported" values |
| `--color-error` | `#fa5050` (3.07:1) | Bars/dots only, never text |
| status text | `#c4262e` crit · `#a16207` warn · `#0f7a3d` ok | Text-safe (≥4.5:1); amber/green values exist in site CSS |
| radius | buttons 0; site uses .375rem on a few panels | 0 on buttons, inputs, panels; 2px max on tags |

docs.devin.ai uses Inter + Paper Mono and `#317cff`; we follow cognition.com, the company brand, not the docs theme.

## Type

| Role | cognition.com | Talent Ops (licensed alternative) |
|---|---|---|
| Headings, nav, UI labels | NB International Pro (commercial) | **Geist** (OFL), medium, tracking −0.02em on titles |
| Body prose | STK Bureau Serif (commercial) | **Newsreader** (OFL), used only for rare prose (empty states, letter text) |
| Data, IDs, provenance | Geist Mono | **Geist Mono** (same font) |

Scale (px): page title 28 / section 15 medium / body and **all table cells 13** / table headers 12 medium secondary / meta 12. One size per role; no per-table overrides. Numbers use tabular figures and right alignment. Sentence case everywhere; no uppercase tracked labels.

## Layout

- Left rail like cognition.com: logomark + "Talent Ops", plain-text nav, active item = accent text + 2px accent bar at the left edge. Full-height 1px vertical rule separates rail and content.
- Content max width 1280px. Page header = title + one data line (counts), no explanatory paragraph.
- Tables: white surface, 1px border, header row on surface with bottom rule, row rules at 10%, 36px rows, 12px horizontal cell padding, first column never indented differently from the rest, no buttons inside cells (links only).
- Buttons: primary black fill / white text; secondary 1px black outline; text buttons for tertiary. Square.
- Logo: Cognition logomark from cognition.com (`docs/brand/cognition-logomark.svg`), `currentColor`.

## Copy rules

1. Every visible sentence must earn its place; prefer a label, a number, or a column to a sentence.
2. Page headers carry counts, not descriptions ("253 open · 16 critical").
3. Definitions live in column-header tooltips (`title`), not paragraphs.
4. No disclaimers about the demo, the server, sign-in, or data provenance in the UI. Provenance is shown per value (file · row · column).
5. Empty states: what's empty, nothing else ("No open issues").
6. Labels name the source of a number ("Pipeline", "Offer log", "Letter", "HR"), not adjectives like "trusted".
