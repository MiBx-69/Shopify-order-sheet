import { supabaseAdmin } from "./supabase/admin";

export const REPORT_TZ = process.env.APP_TIMEZONE || "Asia/Dhaka";

export type MonthRow = {
  period: string;
  orders: number;
  delivered: number;
  returned: number;
  cancelled: number;
  pending: number;
  order_value: number;
  discount_total: number;
  custom_orders: number;
  real_orders: number;
  custom_amount: number;
  real_amount: number;
  refund_total: number;
};

export type DayRow = {
  day: string;
  orders: number;
  delivered: number;
  returned: number;
  cancelled: number;
  order_value: number;
  discount_total: number;
};

export type DiscountedOrder = {
  order_id: string;
  order_name: string;
  ordered_at: string;
  discount_kind: "custom" | "real" | "both";
  discount_total: number;
  custom_discount_amount: number;
  real_discount_amount: number;
  discount_reason: string | null;
  discount_codes: string | null;
  order_total: number;
  currency: string | null;
  delivery_state: string;
};

const num = (v: unknown) => Number(v ?? 0) || 0;

export const validMonth = (m: string | null): m is string => !!m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);

export function currentMonth(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: REPORT_TZ }).slice(0, 7);
}

export async function loadMonths(months = 12): Promise<MonthRow[]> {
  const { data, error } = await supabaseAdmin().rpc("report_monthly", { p_tz: REPORT_TZ, p_months: months });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    period: String(r.period),
    orders: num(r.orders),
    delivered: num(r.delivered),
    returned: num(r.returned),
    cancelled: num(r.cancelled),
    pending: num(r.pending),
    order_value: num(r.order_value),
    discount_total: num(r.discount_total),
    custom_orders: num(r.custom_orders),
    real_orders: num(r.real_orders),
    custom_amount: num(r.custom_amount),
    real_amount: num(r.real_amount),
    refund_total: num(r.refund_total),
  }));
}

export async function loadDays(month: string): Promise<DayRow[]> {
  const { data, error } = await supabaseAdmin().rpc("report_daily", { p_month: month, p_tz: REPORT_TZ });
  if (error) throw new Error(error.message);
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    day: String(r.day),
    orders: num(r.orders),
    delivered: num(r.delivered),
    returned: num(r.returned),
    cancelled: num(r.cancelled),
    order_value: num(r.order_value),
    discount_total: num(r.discount_total),
  }));
}

/** Every discounted, not cancelled order placed in the month (newest first). */
export async function loadDiscounted(month: string): Promise<DiscountedOrder[]> {
  const [y, m] = month.split("-").map(Number);
  // A day of slack on both sides, then the exact month is cut in the same time zone below.
  const from = new Date(Date.UTC(y, m - 1, 1) - 86_400_000).toISOString();
  const to = new Date(Date.UTC(y, m, 1) + 86_400_000).toISOString();
  const out: DiscountedOrder[] = [];
  for (let start = 0; start < 20_000; start += 1000) {
    const { data, error } = await supabaseAdmin()
      .from("order_summary")
      .select(
        "order_id, order_name, ordered_at, discount_kind, discount_total, custom_discount_amount, real_discount_amount, discount_reason, discount_codes, order_total, currency, delivery_state"
      )
      .neq("discount_kind", "none")
      .neq("delivery_state", "cancelled")
      .gte("ordered_at", from)
      .lte("ordered_at", to)
      .order("ordered_at", { ascending: false })
      .range(start, start + 999);
    if (error) throw new Error(error.message);
    const chunk = (data ?? []) as unknown as DiscountedOrder[];
    out.push(...chunk);
    if (chunk.length < 1000) break;
  }
  return out
    .filter((o) => new Date(o.ordered_at).toLocaleString("sv-SE", { timeZone: REPORT_TZ }).slice(0, 7) === month)
    .map((o) => ({
      ...o,
      discount_total: num(o.discount_total),
      custom_discount_amount: num(o.custom_discount_amount),
      real_discount_amount: num(o.real_discount_amount),
      order_total: num(o.order_total),
    }));
}
