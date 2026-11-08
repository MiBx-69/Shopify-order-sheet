---
name: order-workflow
description: Use when changing order status, notes, the product summary tab, CSV export, or realtime behaviour.
---

# Order workflow features

**Status and notes**
- Table `order_meta` (one row per order). Statuses are defined in `src/lib/status.ts` and in the CHECK constraint in `schema.sql`; change both together.
- Written only through `PATCH /api/meta` (staff and admin). It accepts `order_ids` (array, up to 200), so bulk actions need no new route.
- UI saves optimistically and rolls back with a toast on failure.

**Product summary**
- SQL function `summarize_lines` groups `sheet_rows` by product and size, excludes cancelled orders, and applies the same filters as the table. `/api/summary` pages through PostgREST's 1000-row limit.
- `SummaryPivot.tsx` builds the matrix client-side. Size order comes from `src/lib/sizes.ts`.

**Export**
- `/api/export` streams CSV in 1000-row chunks with a UTF-8 BOM. `src/lib/csv.ts` quotes cells and defuses formula injection. Date time zone comes from `APP_TIMEZONE`.

**Realtime**
- `SheetApp.tsx` subscribes to `postgres_changes` on `order_lines` and `order_meta` with the user's session. Events are batched for 800 ms, then the current view reloads silently. Inserted rows get a 6 second highlight.
- The tables must be in the `supabase_realtime` publication (handled in `schema.sql`).
