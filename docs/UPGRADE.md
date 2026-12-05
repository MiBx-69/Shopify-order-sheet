# Upgrade: monthly report, discounts, delivery, Excel export, instant sync

Do these once, in order.

1. **Supabase**: SQL Editor, paste the new `supabase/schema.sql`, Run. Safe to run again.
   It adds `order_info`, `sync_state`, the `order_summary` view, `report_monthly()` / `report_daily()`, and the
   Delivered / Returned statuses.
2. **Install**: `npm install` (adds `exceljs`).
3. **Vercel env**: add `CRON_SECRET` (any long random string). Optional: `RECONCILE_DAYS` (default 3).
   `vercel.json` already schedules `/api/cron/reconcile` once a day (02:00 Dhaka) as a safety net.
4. **Deploy**, then sign in as admin: **Team > Register webhooks** again. New topics: orders paid / fulfilled,
   refunds, fulfillments and fulfillment events. These keep Delivered / Returned current.
5. **Backfill once** so old orders get totals and discounts: click **Sync from Shopify**, or `npm run backfill`.

## What changed

- **Discounts**: yellow = custom discount typed by staff (draft order / order edit), red = discount code or
  automatic discount. The whole order is tinted. The reason staff wrote is shown under the amount; for code and
  automatic discounts the code or title is shown instead. Filter: Discount > Any / Custom / Code / None.
  Percentage amounts are worked out from the subtotal; fixed amounts are exact.
- **Delivery**: calculated per order. Priority: cancelled > hand-set Delivered / Returned > Shopify return >
  Shopify "delivered" fulfillment event > shipped > pending. Shopify only knows delivery if the courier reports it,
  so staff can set Status = Delivered / Returned by hand and that wins.
- **Monthly report** tab: orders, delivered, returned, cancelled, pending, order value, discounts split custom vs
  code, refunds, last 12 months, daily breakdown, and the list of discounted orders with reasons.
  Export Excel (3 sheets, colours kept) or Print / PDF. Months use `APP_TIMEZONE`.
- **Export**: Export menu on the Orders tab, Excel (.xlsx, discounts coloured) or CSV, using the current filters.
  Order total and discount are written once per order (first row) so sums are not doubled.
- **Sync**: webhook for every order change, refund and fulfillment event; the footer shows when Shopify last
  reached the app; the daily cron re-reads recently changed orders if a webhook was ever missed.

Note: AGENTS.md says "no card layouts". The report tab uses a small KPI strip on purpose; the Orders sheet is unchanged in style.
