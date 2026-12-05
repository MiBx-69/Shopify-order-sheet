# AGENTS.md

Project: **Shopify Order Sheet**. Next.js 15 (App Router, TypeScript) + Supabase (database, auth, realtime) + Shopify Admin GraphQL. Shows each order line item as one spreadsheet-style row, with a product x size summary, internal order status and notes, CSV export and role-based login.

## Commands
- `npm run dev` start, `npm run typecheck` check types, `npm run build` production build
- `npm run backfill` import all Shopify orders into Supabase

## Rules
- One order **line item = one row** in `order_lines`. Primary key is the Shopify line item GID.
- Order-level money, discount kind (custom = yellow, real = red), reason and Shopify delivery live in `order_info`, written by the Shopify sync (`mapOrderInfo`). `delivery_state` is calculated in the `order_summary` view.
- Status and note live in `order_meta` (one row per order). The Shopify sync must never write to it.
- Browsers read through API routes. Every route starts with `requireRole(...)` from `src/lib/auth.ts`. Roles: viewer < staff < admin.
- Server-only secrets: `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_KEY`), Shopify tokens. Never import `src/lib/supabase/admin.ts` or `src/lib/shopify.ts` in client components.
- The only browser use of Supabase is login and realtime (`src/lib/supabase/browser.ts`, anon key). RLS must keep anon with no access.
- Shopify GraphQL cost limit is 1000 per query. Keep `PAGE_ORDERS` x `PAGE_LINES` small in `src/lib/queries.ts`.
- Webhooks re-fetch the order through GraphQL before upserting. Do not trust the REST-shaped payload.
- Draft order = `sourceName === "shopify_draft_order"`. Custom item = `lineItem.custom`.
- Search, filters and sort are defined once in `src/lib/filters.ts` and shared by `/api/lines`, `/api/export` and `/api/summary` (the `summarize_lines` function takes the same discount and state filters). Keep them in sync.
- Schema changes go in `supabase/schema.sql`, written to be safe to re-run. If you add a column to `order_lines`, the `sheet_rows` view must be recreated.
- The UI stays plain and sheet-like: grid lines, sticky header, dense rows. No card layouts, no decoration.

## Skills
`.agent/skills/*/SKILL.md`: shopify-graphql, supabase-order-sync, sheet-ui, auth-and-roles, order-workflow, deploy-vercel.
