import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole } from "@/lib/auth";
import { applyFilters, applySort, parseFilters, type Filters } from "@/lib/filters";
import { csvLine } from "@/lib/csv";
import { deliveryLabel, discountLabel, statusLabel } from "@/lib/status";
import { ExcelJS, FILL, solid, styleHeader, toBuffer } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_ROWS = 100_000;
const TZ = process.env.APP_TIMEZONE || "Asia/Dhaka";

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16) : "";

const HEADERS = [
  "Order ID",
  "Product name",
  "Size",
  "Qty",
  "Customer",
  "Date",
  "Type",
  "Status",
  "Delivery",
  "Order total",
  "Discount type",
  "Discount amount",
  "Discount reason / code",
  "Note",
];

type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** Order level values (total, discount) are written once per order, on the first row of that order. */
function cells(r: R, first: boolean): (string | number | null)[] {
  const type = [r.from_draft_order ? "Draft" : "", r.is_custom_item ? "Custom" : "", r.cancelled_at ? "Cancelled" : ""]
    .filter(Boolean)
    .join(" + ");
  const hasDiscount = r.discount_kind && r.discount_kind !== "none";
  return [
    r.order_name,
    r.product_name,
    r.size,
    r.quantity,
    r.customer_name,
    fmt(r.ordered_at),
    type,
    statusLabel(r.status),
    deliveryLabel(r.delivery_state),
    first ? Number(r.order_total) : null,
    first && hasDiscount ? discountLabel(r.discount_kind) : null,
    first && hasDiscount ? Number(r.discount_total) : null,
    first && hasDiscount ? r.discount_reason || r.discount_codes || "" : null,
    r.note,
  ];
}

async function* allRows(filters: Filters, sp: URLSearchParams): AsyncGenerator<R[]> {
  for (let start = 0; start < MAX_ROWS; start += 1000) {
    let query = supabaseAdmin().from("sheet_rows").select("*");
    query = applyFilters(query, filters);
    query = applySort(query, sp.get("sort"), sp.get("dir"));
    const { data, error } = await query.range(start, start + 999);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as R[];
    yield rows;
    if (rows.length < 1000) break;
  }
}

/** GET ?format=csv|xlsx plus the same filters and sort as the sheet. */
export async function GET(req: NextRequest) {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;

  const sp = req.nextUrl.searchParams;
  const filters = parseFilters(sp);
  const day = new Date().toISOString().slice(0, 10);

  if (sp.get("format") === "xlsx") {
    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "Order Sheet";
      const ws = wb.addWorksheet("Orders");
      ws.columns = HEADERS.map((h, i) => ({
        header: h,
        width: [12, 40, 8, 6, 22, 17, 16, 11, 11, 13, 15, 14, 34, 30][i],
      }));
      const seen = new Set<string>();
      for await (const rows of allRows(filters, sp)) {
        for (const r of rows) {
          const first = !seen.has(r.order_id);
          seen.add(r.order_id);
          const row = ws.addRow(cells(r, first));
          const kind = r.discount_kind as string;
          if (kind && kind !== "none") {
            const isCustom = kind === "custom";
            row.fill = solid(isCustom ? FILL.customRow : FILL.realRow);
            for (const c of [11, 12, 13]) row.getCell(c).fill = solid(isCustom ? FILL.customCell : FILL.realCell);
          }
        }
      }
      ws.getColumn(10).numFmt = "#,##0.00";
      ws.getColumn(12).numFmt = "#,##0.00";
      styleHeader(ws);

      const legend = wb.addWorksheet("Legend");
      legend.addRow(["Yellow", "Custom discount typed by staff (draft order / order edit)"]).getCell(1).fill = solid(FILL.customCell);
      legend.addRow(["Red", "Discount code or automatic discount"]).getCell(1).fill = solid(FILL.realCell);
      legend.addRow(["Note", "Order total and discount are shown once per order, on its first row."]);
      legend.getColumn(1).width = 10;
      legend.getColumn(2).width = 70;

      return new NextResponse(await toBuffer(wb), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="orders-${day}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  }

  // CSV: streamed, UTF-8 with BOM so Excel reads Bangla names.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        controller.enqueue(enc.encode("\uFEFF" + csvLine(HEADERS)));
        const seen = new Set<string>();
        for await (const rows of allRows(filters, sp)) {
          let chunk = "";
          for (const r of rows) {
            const first = !seen.has(r.order_id);
            seen.add(r.order_id);
            chunk += csvLine(cells(r, first));
          }
          controller.enqueue(enc.encode(chunk));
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
      "Content-Disposition": `attachment; filename="orders-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
