import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { STATUS_IDS } from "@/lib/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** PATCH { order_ids: string[], status?: string, note?: string }  (staff and admin) */
export async function PATCH(req: NextRequest) {
  const auth = await requireRole("staff");
  if (!auth.ok) return auth.response;

  const body = (await req.json().catch(() => null)) as {
    order_ids?: unknown;
    status?: unknown;
    note?: unknown;
  } | null;
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  const ids = Array.isArray(body.order_ids) ? body.order_ids : [];
  if (!ids.length || ids.length > 200 || !ids.every((i) => typeof i === "string" && i.startsWith("gid://shopify/Order/"))) {
    return NextResponse.json({ error: "Choose between 1 and 200 orders." }, { status: 400 });
  }

  const patch: Record<string, unknown> = {};
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !STATUS_IDS.includes(body.status)) {
      return NextResponse.json({ error: "Unknown status." }, { status: 400 });
    }
    patch.status = body.status;
  }
  if (body.note !== undefined) {
    if (typeof body.note !== "string" || body.note.length > 1000) {
      return NextResponse.json({ error: "Notes can be up to 1000 characters." }, { status: 400 });
    }
    patch.note = body.note.trim() || null;
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }

  const stamp = {
    updated_by: auth.user.id,
    updated_by_name: auth.user.full_name || auth.user.email,
    updated_at: new Date().toISOString(),
  };
  const rows = (ids as string[]).map((order_id) => ({ order_id, ...patch, ...stamp }));

  const { error } = await supabaseAdmin().from("order_meta").upsert(rows, { onConflict: "order_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
