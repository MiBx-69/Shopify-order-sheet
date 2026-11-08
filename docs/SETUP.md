# Setup guide

## 1. Supabase

1. Create a project (or use your existing one).
2. SQL Editor > New query > paste `supabase/schema.sql` > Run. You can run it again whenever the file changes.
3. Project Settings > API: copy **Project URL**, the **publishable** key (`sb_publishable_...`) and the **secret** key (`sb_secret_...`). The older anon and service_role keys work too.
   The secret key stays on the server only. Never put `NEXT_PUBLIC_` in front of it, and never paste it in chat or commit it.
4. Authentication > Users > **Add user**: your email and a strong password, tick Auto confirm.
5. Back in SQL Editor, run the commented snippet at the bottom of `schema.sql` (uncomment it, put your email in) to make that user the first admin.
6. Recommended: Authentication > Sign In / Providers > turn **off** "Allow new users to sign up". Staff are added from the Team page inside the app.
7. Realtime: `schema.sql` already adds the tables to the realtime publication. If Live stays Offline, check Database > Replication that `order_lines` and `order_meta` are enabled.

## 2. Shopify access

Shopify no longer lets you create new legacy custom apps from the store admin in most stores, so there are two paths. Use whichever your store offers.

### Path A: Dev Dashboard app (recommended)

1. Go to the Shopify Dev Dashboard, create an app, install it on your store.
2. Scopes: `read_orders`, `read_draft_orders`, `read_products`, `read_customers`. Add `read_all_orders` if you need orders older than 60 days (it needs approval from Shopify).
3. Copy the **Client ID** and **Client secret** into `SHOPIFY_CLIENT_ID` / `SHOPIFY_CLIENT_SECRET`.
   Leave `SHOPIFY_ADMIN_TOKEN` empty. The app fetches a token itself and refreshes it.
4. Set `SHOPIFY_WEBHOOK_SECRET` to the same Client secret.

### Path B: Legacy custom app (if your store still has it)

1. Settings > Apps and sales channels > Develop apps > Create an app.
2. Configure Admin API scopes: `read_orders`, `read_draft_orders`, `read_products`, `read_customers` (and `read_all_orders` if available). Install, reveal the Admin API access token (`shpat_...`).
3. Put it in `SHOPIFY_ADMIN_TOKEN`. Put the app's **API secret key** in `SHOPIFY_WEBHOOK_SECRET`.

`SHOPIFY_STORE` is the `.myshopify.com` domain, for example `my-store.myshopify.com`.

## 3. Environment variables

Copy `.env.example` to `.env.local` for local work. On Vercel add the same variables under Project Settings > Environment Variables.
Names: use `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` as the Supabase dashboard shows them (the `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_KEY` names work too). Remove `APP_USER` / `APP_PASSWORD` from the first version, login now uses Supabase Auth. `SUPABASE_JWKS_URL` and the `@supabase/server` package are not needed.

## 4. First import

Run the app and press **Sync from Shopify**, or run `npm run backfill`. It is safe to run again any time.

## 5. Live updates (webhooks)

After deploying, sign in as admin, open **Team**, press **Register Shopify webhooks** once.

This registers `orders/create`, `orders/updated`, `orders/edited`, `orders/cancelled`, `orders/delete`. The response lists each topic and any errors.

Manual alternative (Settings > Notifications > Webhooks): create the same topics, format JSON, URL `https://your-app.vercel.app/api/webhooks/shopify`, and copy the signing secret shown there into `SHOPIFY_WEBHOOK_SECRET`.

## Troubleshooting

| Problem | Fix |
|---|---|
| "Could not load rows" | Check `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, and that `schema.sql` ran |
| Sync says access denied for orders | Missing `read_orders` scope, or reinstall the app after adding scopes |
| Only 60 days of orders | Request `read_all_orders` scope |
| Login works but "does not have access" | The user has no row in `sheet_users`. Add them on the Team page, or run the first-admin snippet |
| Live indicator says Offline | Check realtime is enabled for `order_lines` and `order_meta`, and that you ran the latest `schema.sql` |
| Webhook returns 401 | `SHOPIFY_WEBHOOK_SECRET` does not match the secret that signs the webhook |
| Size column empty on custom items | Put the size in the title ("Shirt - L"), in a line item property named Size, or tell the agent to extend `parseSizeFromTitle` in `src/lib/mapping.ts` |
| GraphQL "query cost exceeds" | Lower `PAGE_ORDERS` / `PAGE_LINES` in `src/lib/queries.ts` |
| Unknown API version error | Set `SHOPIFY_API_VERSION` to a currently supported version |
| Sync times out on Vercel | Press Sync again, it resumes safely. Or run `npm run backfill` locally |
