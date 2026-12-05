import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { currentMonth, loadDays, loadDiscounted, loadMonths, validMonth } from "@/lib/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?month=YYYY-MM : last 12 months, the days of the chosen month, and its discounted orders. */
export async function GET(req: NextRequest) {
  const auth = await requireRole("viewer");
  if (!auth.ok) return auth.response;
  try {
    const m = req.nextUrl.searchParams.get("month");
    const month = validMonth(m) ? m : currentMonth();
    const [months, days, discounted] = await Promise.all([loadMonths(12), loadDays(month), loadDiscounted(month)]);
    return NextResponse.json({ month, months, days, discounted });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
