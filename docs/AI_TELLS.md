# AI tells checklist

Patterns that make an internal tool read as machine-generated. Each entry: the tell, where v1 had it, the fix. Sources: better-react-web-ui `ai-slop-detection.md`, `copy-editing-sweeps.md`, `complex-table-ux.md`; anti-slop-engineering `ui-and-copy-discipline`, `house-tell-guard`; anti-slop-writing doctrine.

## Copy

| # | Tell | v1 example | Fix |
|---|---|---|---|
| C1 | Page lede that explains the page | "What needs a decision today, and how far reported hiring numbers are from what the records support." | Title + count line |
| C2 | Restating what the UI already shows | "Records that disagree across the recruiting pipeline, offer log, offer letters, and HR events. Choose the correct value; the decision updates trusted numbers everywhere." | Remove; the compare table and radio options show it |
| C3 | Meta/demo disclaimers in the DOM | "Role preview for the demo. Fields are masked by the server; there is no sign-in." | Remove; README covers it |
| C4 | Data-caveat footnotes | "Filled counts come from the plan file and cannot be checked against HR…" | Column header tooltip on "Filled" |
| C5 | Inline definitions with "=" | "Committed = active candidates plus accepted offers…" | Tooltip on "Committed" |
| C6 | Role descriptions under a selector | "Full access to people, recruiting, compensation, and resolutions." | Remove |
| C7 | "Suggested because: …" sentences | "Suggested because: Offer log has an explicit status and close date." | "Suggested" tag; reason as tooltip |
| C8 | Abstract adjectives ("trusted", "supported by records") | "Hires supported by records" | Name the source: "Offer log accepted" |
| C9 | Encouraging empty states | "Resolve an issue and it will appear here." | "No decisions yet" |
| C10 | Parenthetical qualifiers in labels | "Status (records)" | Two columns: "Pipeline", "Offer log" |

## Visual

| # | Tell | v1 example | Fix |
|---|---|---|---|
| V1 | Metric-hero row: 4 equal boxes, big number, small label | Overview, Hiring Plan, Reports KPI strips | Overview: one hire bridge (52 → 43 → 0) that shows the gap; elsewhere put totals in table footers |
| V2 | Identical stacked tables with the same header style | Overview's four tables | One primary block per page; secondary blocks visually lighter |
| V3 | Uppercase tracked section labels | "NEEDS A DECISION", "BY DEPARTMENT" | Sentence-case 15px headings |
| V4 | Serif display titles on an "anti-SaaS" off-white (2nd-order reflex) | Source Serif H1s | Sans titles (brand uses sans headings) |
| V5 | Inconsistent table type/indent | Hiring Plan department cell is a `<button>`; mixed 12/13/14px cells; badges inline with names | Single `Table` component; links not buttons |
| V6 | Badge soup (status pill next to every name) | "Marketing L5 [Critical]" | Status column with a colored dot + word |
| V7 | Coverage bars as decoration | Bar next to a ratio that already says 0.42× | Keep bar only where it replaces the number |
| V8 | Off-brand fonts | Inter / Source Serif / Plex Mono | Geist / Newsreader / Geist Mono |
| V9 | Generic square favicon/logo | Outlined square | Cognition logomark |
| V10 | Middle-dot run-on subtitles | "253 open issues · 16 critical · 58 of 86…" | Labelled numbers with spacing, or a small table |
| V11 | Colored numbers with no key | Red/blue values in tables | Black values; color only on a labelled status or a chart legend |
| V12 | Unlabelled card strip | Five boxes of numbers for the hires chain | Table with a Step column, a bar per row, "Review N →" links |

## Interaction

| # | Tell | Fix |
|---|---|---|
| I1 | Controls that look clickable but don't act (whole table row hover without link) | Hover only on rows that navigate |
| I2 | One-at-a-time workflow for 52 identical issues | Bulk resolve per check |
| I3 | Static demo data with no way to change inputs | Sources page: upload a corrected file, re-run checks, show what changed |
| I4 | Native `title` tooltips (slow, often never shown) behind a help cursor | Custom tooltip on hover and keyboard focus |
| I5 | Invented metric names | "Committed", "Coverage" | Recruiting terms: Starting soon, Interviewing, Per open seat |
| I6 | Every page shown to every role | Leadership sees Sources | Sidebar and API both filtered by role |
