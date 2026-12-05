import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { syncPage, touchSyncState } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAYS_BACK = Number(process.env.RECONCILE_DAYS || 3);

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") || "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

/**
 * Safety net for missed webhooks (Vercel Cron calls this with "Authorization: Bearer $CRON_SECRET").
 * Re-reads every order Shopify changed in the last few days. Rows are upserted, so running it twice is harmless.
 */
export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Set CRON_SECRET to enable this route." }, { status: 500 });
  }
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const since = new Date(Date.now() - DAYS_BACK * 86_400_000).toISOString();
  const started = Date.now();
  let cursor: string | null = null;
  let orders = 0;
  let done = false;

  try {
    while (Date.now() - started < 50_000) {
      const r = await syncPage(cursor, `updated_at:>=${since}`);
      orders += r.orders;
      cursor = r.nextCursor;
      if (r.done) {
        done = true;
        break;
      }
    }
    await touchSyncState("last_reconcile", `${orders} orders${done ? "" : " (partial)"}`);
    return NextResponse.json({ ok: true, done, orders, since });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
