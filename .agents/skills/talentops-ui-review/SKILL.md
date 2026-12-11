---
name: talentops-ui-review
description: Review or change Cognition Talent Ops frontend UI and copy against the brand spec and AI-tells checklist. Use when editing anything under frontend/src, adding a page, or before a demo.
---

# Talent Ops UI review

1. Read `docs/DESIGN.md` (tokens, type scale, layout, copy rules) and `docs/AI_TELLS.md`.
2. Use only theme tokens from `frontend/src/index.css` and the shared `Table`, `PageHeader`, `Button` components; no new font sizes, colors, or radii.
3. Run the gates:
   ```bash
   cd frontend && npx tsc -b && npx oxlint && npm run check:copy && npm run check:contrast && npm run build
   cd backend && uv run pytest -q
   ```
4. With backend on :8000 and `npm run dev`, run `npm run smoke` (every route × every role, no console errors, key numbers present).
5. Screenshot every page at 1280px and 1440px as People Ops Admin and Leadership. Check each against `docs/AI_TELLS.md`; any hit is a defect.
6. Copy: no visible sentence over 80 characters; no paragraph under a page title; definitions go in `title` tooltips.
