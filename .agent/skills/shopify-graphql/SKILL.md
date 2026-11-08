---
name: shopify-graphql
description: Use when changing how Shopify orders are queried, mapped (size, draft order, custom item) or when GraphQL errors, throttling or missing scopes appear.
---

# Shopify GraphQL

Files: `src/lib/shopify.ts` (client), `src/lib/queries.ts` (queries), `src/lib/mapping.ts` (rows).

## Steps to add a field
1. Add the field to `ORDER_FIELDS` or `LINE_FIELDS` in `queries.ts`.
2. Extend `GqlOrder` / `GqlLineItem` and `OrderLineRow` in `mapping.ts`, and map it in `mapOrder`.
3. Add the column to `supabase/schema.sql` plus a migration.

## Facts to keep
- Max query cost is 1000. Orders x lineItems multiply, so pages are 10 orders and 25 lines. Orders with more lines are re-fetched alone with 100 lines.
- Draft order orders have `sourceName = "shopify_draft_order"`.
- Custom items have `custom = true` and usually `variant = null`.
- Use `currentQuantity` for live quantity (excludes edits and refunds). Cancelled orders use `quantity`.
- Size order of precedence: variant option named like "size", line item property named like "size", `variantTitle`, then parsed from the title (`parseSizeFromTitle`).
- Auth: `SHOPIFY_ADMIN_TOKEN`, or client credentials (`SHOPIFY_CLIENT_ID` + `SHOPIFY_CLIENT_SECRET`).
- Scopes required: `read_orders`, `read_draft_orders`, `read_products` (for variant & sizes), `read_customers` (for customer name).
- API version comes from `SHOPIFY_API_VERSION`. If Shopify says the version is unsupported, bump it.
- `read_orders` only returns the last 60 days. `read_all_orders` is needed for full history.
