---
name: sheet-ui
description: Use when changing the table UI, columns, search, filters, sorting or styling in src/app.
---

# Sheet UI

Goal: it should feel like a spreadsheet. Dense rows, grid lines, sticky header, row numbers, no cards.

## Add a column
1. Add it to `COLUMNS` and the `Row` type in `src/app/page.tsx`, and render a `<td>`.
2. If sortable, add the key to `SORTABLE` in `src/lib/filters.ts`.
3. If searchable, add it to the generated `search_text` expression in the schema.
4. Add a width class in `globals.css` (`.col-name`). The table uses `table-layout: fixed`.

## Conventions
- Searching, filtering and sorting rules are in `src/lib/filters.ts` (shared with export and summary). Do not duplicate them in a route.
- Search is debounced (200ms), AND across words, highlights matches with `<mark>`.
- Filters: type tabs, size, date range. Any filter change resets to page 1.
- Colors come from CSS variables in `:root` with a dark-mode override. Do not hardcode colors in components.
- Keep keyboard focus visible and respect `prefers-reduced-motion`.
- Empty and error states say what happened and what to do next.
