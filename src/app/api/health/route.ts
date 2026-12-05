import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** When did Shopify last send us an event, and when did the safety-net sync last run? */
export async function GET() {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;
  const { data, error } = await supabaseAdmin().from("sync_state").select("key, value, updated_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const by = Object.fromEntries((data ?? []).map((r) => [r.key, r]));
  return NextResponse.json({
    lastWebhook: by.last_webhook ?? null,
    lastReconcile: by.last_reconcile ?? null,
  });
}
