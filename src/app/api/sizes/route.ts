import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;

  const { data, error } = await supabaseAdmin().from("order_line_sizes").select("size, lines").limit(300);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ sizes: data ?? [] });
}
