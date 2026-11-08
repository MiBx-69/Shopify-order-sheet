import { NextRequest, NextResponse } from "next/server";
import { syncPage } from "@/lib/sync";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST { cursor?: string, search?: string }
 * Syncs pages until ~40s are used, then returns the cursor so the UI (or a cron)
 * can call again. Safe to run repeatedly: rows are upserted.
 */
export async function POST(req: NextRequest) {
  const auth = await requireRole("admin");
  if (!auth.ok) return auth.response;

  try {
    const body = (await req.json().catch(() => ({}))) as { cursor?: string | null; search?: string };
    const started = Date.now();
    let cursor = body.cursor ?? null;
    let orders = 0;
    let lines = 0;
    let done = false;

    while (Date.now() - started < 40_000) {
      const r = await syncPage(cursor, body.search);
      orders += r.orders;
      lines += r.lines;
      cursor = r.nextCursor;
      if (r.done) {
        done = true;
        break;
      }
    }
    return NextResponse.json({ done, cursor, orders, lines });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
