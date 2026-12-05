import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { parseFilters } from "@/lib/filters";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SummaryRow = { product_name: string; size: string; qty: number };

/** Product x size totals for the current filters (cancelled orders are never counted). */
export async function GET(req: NextRequest) {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;

  try {
    const f = parseFilters(req.nextUrl.searchParams);
    const args = {
      p_terms: f.terms,
      p_type: f.type === "cancelled" ? "none" : f.type,
      p_status: f.status,
      p_size: f.size,
      p_from: f.from,
      p_to: f.to,
      p_discount: f.discount,
      p_state: f.state,
    };

    // PostgREST returns at most 1000 rows per request, so page through the result.
    const rows: SummaryRow[] = [];
    for (let start = 0; start < 50_000; start += 1000) {
      const { data, error } = await supabaseAdmin()
        .rpc("summarize_lines", args)
        .range(start, start + 999);
      if (error) throw new Error(error.message);
      const chunk = (data ?? []) as SummaryRow[];
      rows.push(...chunk.map((r) => ({ ...r, qty: Number(r.qty) })));
      if (chunk.length < 1000) break;
    }
    return NextResponse.json({ rows });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
