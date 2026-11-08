# Project rules

Follow `AGENTS.md` at the repo root. Short version:

- Next.js 15 App Router, TypeScript strict, no extra UI libraries unless asked.
- One Shopify line item = one `order_lines` row. Status and note are per order in `order_meta`.
- Every API route calls `requireRole(...)` first. Secrets stay on the server.
- Schema changes go in `supabase/schema.sql` (idempotent, safe to re-run).
- Run `npm run typecheck` and `npm run build` before saying a change is done.
- Keep the UI a plain, dense, spreadsheet-style table.
