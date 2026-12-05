import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { currentMonth, loadDays, loadDiscounted, loadMonths, REPORT_TZ, validMonth } from "@/lib/report";
import { discountLabel, deliveryLabel } from "@/lib/status";
import { ExcelJS, FILL, solid, styleHeader, toBuffer } from "@/lib/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 1000 : 0);

/** GET ?month=YYYY-MM : Excel report with Monthly, Daily and Discounted orders sheets. */
export async function GET(req: NextRequest) {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;
  try {
    const m = req.nextUrl.searchParams.get("month");
    const month = validMonth(m) ? m : currentMonth();
    const [months, days, discounted] = await Promise.all([loadMonths(12), loadDays(month), loadDiscounted(month)]);

    const wb = new ExcelJS.Workbook();
    wb.creator = "Order Sheet";

    const ms = wb.addWorksheet("Monthly");
    ms.columns = [
      { header: "Month", width: 10 },
      { header: "Orders", width: 9 },
      { header: "Delivered", width: 11 },
      { header: "Delivered %", width: 12 },
      { header: "Returned", width: 10 },
      { header: "Returned %", width: 12 },
      { header: "Cancelled", width: 10 },
      { header: "Pending / shipped", width: 17 },
      { header: "Order value", width: 14 },
      { header: "Discount total", width: 14 },
      { header: "Custom discount orders", width: 22 },
      { header: "Custom discount amount", width: 22 },
      { header: "Code / auto discount orders", width: 26 },
      { header: "Code / auto discount amount", width: 26 },
      { header: "Refunded", width: 12 },
      { header: "Net after refunds", width: 17 },
    ];
    for (const r of months) {
      const row = ms.addRow([
        r.period, r.orders, r.delivered, pct(r.delivered, r.orders), r.returned, pct(r.returned, r.orders),
        r.cancelled, r.pending, r.order_value, r.discount_total,
        r.custom_orders, r.custom_amount, r.real_orders, r.real_amount,
        r.refund_total, r.order_value - r.refund_total,
      ]);
      row.getCell(11).fill = solid(FILL.customCell);
      row.getCell(12).fill = solid(FILL.customCell);
      row.getCell(13).fill = solid(FILL.realCell);
      row.getCell(14).fill = solid(FILL.realCell);
    }
    for (const c of [4, 6]) ms.getColumn(c).numFmt = "0.0%";
    for (const c of [9, 10, 12, 14, 15, 16]) ms.getColumn(c).numFmt = "#,##0.00";
    styleHeader(ms);

    const ds = wb.addWorksheet(`Daily ${month}`);
    ds.columns = [
      { header: "Date", width: 12 }, { header: "Orders", width: 9 }, { header: "Delivered", width: 11 },
      { header: "Returned", width: 10 }, { header: "Cancelled", width: 10 },
      { header: "Order value", width: 14 }, { header: "Discount total", width: 14 },
    ];
    for (const d of days) ds.addRow([d.day, d.orders, d.delivered, d.returned, d.cancelled, d.order_value, d.discount_total]);
    for (const c of [6, 7]) ds.getColumn(c).numFmt = "#,##0.00";
    styleHeader(ds);

    const os = wb.addWorksheet(`Discounts ${month}`);
    os.columns = [
      { header: "Order ID", width: 12 }, { header: "Date", width: 17 }, { header: "Discount type", width: 15 },
      { header: "Discount amount", width: 16 }, { header: "Reason", width: 40 }, { header: "Code / automatic", width: 24 },
      { header: "Order total", width: 14 }, { header: "Delivery", width: 11 },
    ];
    for (const o of discounted) {
      const row = os.addRow([
        o.order_name,
        new Date(o.ordered_at).toLocaleString("sv-SE", { timeZone: REPORT_TZ }).slice(0, 16),
        discountLabel(o.discount_kind),
        o.discount_total,
        o.discount_reason ?? "",
        o.discount_codes ?? "",
        o.order_total,
        deliveryLabel(o.delivery_state),
      ]);
      const custom = o.discount_kind === "custom";
      row.fill = solid(custom ? FILL.customRow : FILL.realRow);
      for (const c of [3, 4, 5]) row.getCell(c).fill = solid(custom ? FILL.customCell : FILL.realCell);
    }
    for (const c of [4, 7]) os.getColumn(c).numFmt = "#,##0.00";
    styleHeader(os);

    return new NextResponse(await toBuffer(wb), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="sales-report-${month}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
