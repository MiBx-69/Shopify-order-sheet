---
name: deploy-vercel
description: Use when deploying, setting environment variables, registering webhooks or debugging production.
---

# Deploy to Vercel

1. Push the repo to GitHub, import it in Vercel (framework: Next.js, no config needed).
2. Add every variable from `.env.example` in Project Settings > Environment Variables. The two `NEXT_PUBLIC_SUPABASE_*` values are required at build time.
3. Deploy, sign in as admin, open Team, press Register Shopify webhooks once.
4. Open the app, press Sync from Shopify for the first import.

Notes: `/api/sync` sets `maxDuration = 60`. If the plan caps lower, the UI simply calls it again with the saved cursor. Set `APP_URL` so webhooks register with the right public URL.
