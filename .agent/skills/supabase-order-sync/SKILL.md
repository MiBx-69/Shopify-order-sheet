---
name: supabase-order-sync
description: Use when touching the Supabase schema, order sync, webhooks, backfill, or search performance.
---

# Supabase order sync

- Table `order_lines` (see `supabase/schema.sql`). Primary key `shopify_line_id`. `search_text` is a generated lowercase column with a `pg_trgm` GIN index, so `ilike '%term%'` is fast.
- `upsertOrder` (`src/lib/sync.ts`) deletes lines no longer on the order, then upserts the rest. Use it for every write so edits stay correct.
- Webhook: `/api/webhooks/shopify` verifies `x-shopify-hmac-sha256` with `SHOPIFY_WEBHOOK_SECRET` over the raw body, then re-fetches the order. Return 500 on failure so Shopify retries.
- Backfill: `/api/sync` runs ~40s per call and returns a cursor; the UI loops until `done`. `npm run backfill` does the same locally.
- Migrations: create `supabase/migrations/<timestamp>_<name>.sql` and mirror the change in `schema.sql`.
- RLS is enabled. Server code uses the service key. Browsers only read through realtime, allowed by the `sheet_is_active_user()` policies. See the auth-and-roles skill.
- The app reads from the `sheet_rows` view (order lines joined with status and note), not from `order_lines` directly.
