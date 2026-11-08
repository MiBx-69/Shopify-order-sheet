import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { applyFilters, applySort, parseFilters } from "@/lib/filters";
import { csvLine } from "@/lib/csv";
import { statusLabel } from "@/lib/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_ROWS = 100_000;
const TZ = process.env.APP_TIMEZONE || "Asia/Dhaka";

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16) : "";

/** Streams the current filter + sort as a CSV file (UTF-8 with BOM so Excel reads Bangla names). */
export async function GET(req: NextRequest) {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const filters = parseFilters(sp);
  const enc = new TextEncoder();
  const filename = `orders-${new Date().toISOString().slice(0, 10)}.csv`;

  const stream = new ReadableStream({
    async start(controller) {
      try {
        controller.enqueue(
          enc.encode(
            "\uFEFF" +
              csvLine(["Order ID", "Product name", "Size", "Qty", "Customer", "Date", "Type", "Status", "Note"])
          )
        );
        for (let start = 0; start < MAX_ROWS; start += 1000) {
          let query = supabaseAdmin().from("sheet_rows").select("*");
          query = applyFilters(query, filters);
          query = applySort(query, sp.get("sort"), sp.get("dir"));
          const { data, error } = await query.range(start, start + 999);
          if (error) throw new Error(error.message);
          const rows = data ?? [];
          let chunk = "";
          for (const r of rows) {
            const type = [
              r.from_draft_order ? "Draft" : "",
              r.is_custom_item ? "Custom" : "",
              r.cancelled_at ? "Cancelled" : "",
            ]
              .filter(Boolean)
              .join(" + ");
            chunk += csvLine([
              r.order_name,
              r.product_name,
              r.size,
              r.quantity,
              r.customer_name,
              fmt(r.ordered_at),
              type,
              statusLabel(r.status),
              r.note,
            ]);
          }
          controller.enqueue(enc.encode(chunk));
          if (rows.length < 1000) break;
        }
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });

  return new NextResponse(stream, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
