"use client";

import { useEffect, useState } from "react";
import type { DayRow, DiscountedOrder, MonthRow } from "@/lib/report";
import { deliveryLabel, discountLabel } from "@/lib/status";
import { money, monthLabel, pct } from "@/lib/format";

type Data = { month: string; months: MonthRow[]; days: DayRow[]; discounted: DiscountedOrder[] };

const nowMonth = () => new Date().toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).slice(0, 7);

export default function ReportView({ reloadKey }: { reloadKey: number }) {
  const [month, setMonth] = useState(nowMonth());
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    fetch(`/api/report?month=${month}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setData(d);
        setError("");
        setLoading(false);
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setError(e.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [month, reloadKey]);

  const cur = data?.months.find((m) => m.period === month);
  const currency = data?.discounted[0]?.currency ?? "BDT";
  const fm = (n: number) => money(n, currency);

  return (
    <div className="sheet-wrap report" aria-busy={loading}>
      <div className="report-bar">
        <label className="field">
          <span>Month</span>
          <input type="month" value={month} max={nowMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </label>
        <h2 className="report-title">{monthLabel(month)}</h2>
        <div className="report-actions">
          <a className="btn small export" href={`/api/report/export?month=${month}`} download>
            Export Excel
          </a>
          <button className="btn small secondary" onClick={() => window.print()}>
            Print / PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="state error">
          <p>Could not load the report: {error}</p>
          <p className="hint">Run the latest supabase/schema.sql, then use “Sync from Shopify” once so older orders get their totals and discounts.</p>
        </div>
      )}

      {!error && (
        <>
          <div className="kpis">
            <div className="kpi"><span>Orders</span><strong>{cur?.orders ?? 0}</strong></div>
            <div className="kpi good"><span>Delivered</span><strong>{cur?.delivered ?? 0}</strong><em>{pct(cur?.delivered ?? 0, cur?.orders ?? 0)}</em></div>
            <div className="kpi bad"><span>Returned</span><strong>{cur?.returned ?? 0}</strong><em>{pct(cur?.returned ?? 0, cur?.orders ?? 0)}</em></div>
            <div className="kpi"><span>Cancelled</span><strong>{cur?.cancelled ?? 0}</strong></div>
            <div className="kpi"><span>Pending / shipped</span><strong>{cur?.pending ?? 0}</strong></div>
            <div className="kpi"><span>Order value</span><strong>{fm(cur?.order_value ?? 0)}</strong><em>after refunds {fm((cur?.order_value ?? 0) - (cur?.refund_total ?? 0))}</em></div>
            <div className="kpi custom"><span>Custom discounts</span><strong>{cur?.custom_orders ?? 0} orders</strong><em>{fm(cur?.custom_amount ?? 0)}</em></div>
            <div className="kpi real"><span>Code / auto discounts</span><strong>{cur?.real_orders ?? 0} orders</strong><em>{fm(cur?.real_amount ?? 0)}</em></div>
          </div>

          <p className="hint report-note">
            Delivered and returned are counted for orders placed in the month. Cancelled orders are not part of order value or discounts.
            Custom / code amounts are exact for fixed discounts and worked out from the subtotal for percentage discounts.
          </p>

          <h3 className="report-h">Last 12 months</h3>
          <table className="sheet report-table">
            <thead>
              <tr>
                <th>Month</th><th className="num">Orders</th><th className="num">Delivered</th><th className="num">Returned</th>
                <th className="num">Cancelled</th><th className="num">Order value</th><th className="num">Discount</th>
                <th className="num">Custom</th><th className="num">Code / auto</th>
              </tr>
            </thead>
            <tbody>
              {data?.months.map((m) => (
                <tr key={m.period} className={m.period === month ? "picked" : ""} onClick={() => setMonth(m.period)} title="Click to open this month">
                  <td>{monthLabel(m.period)}</td>
                  <td className="num">{m.orders}</td>
                  <td className="num">{m.delivered} <small>{pct(m.delivered, m.orders)}</small></td>
                  <td className="num">{m.returned} <small>{pct(m.returned, m.orders)}</small></td>
                  <td className="num">{m.cancelled}</td>
                  <td className="num">{fm(m.order_value)}</td>
                  <td className="num">{fm(m.discount_total)}</td>
                  <td className="num cell-custom">{m.custom_orders} · {fm(m.custom_amount)}</td>
                  <td className="num cell-real">{m.real_orders} · {fm(m.real_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h3 className="report-h">Orders with a discount in {monthLabel(month)}</h3>
          <table className="sheet report-table">
            <thead>
              <tr>
                <th>Order</th><th>Date</th><th>Type</th><th className="num">Discount</th><th>Reason</th><th>Code / automatic</th>
                <th className="num">Order total</th><th>Delivery</th>
              </tr>
            </thead>
            <tbody>
              {data?.discounted.map((o) => (
                <tr key={o.order_id} className={o.discount_kind === "custom" ? "disc-row-custom" : "disc-row-real"}>
                  <td className="col-order">{o.order_name}</td>
                  <td>{new Date(o.ordered_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Asia/Dhaka" })}</td>
                  <td><span className={`disc-chip ${o.discount_kind}`}>{discountLabel(o.discount_kind)}</span></td>
                  <td className="num"><strong>{money(o.discount_total, o.currency)}</strong></td>
                  <td>{o.discount_reason ?? <span className="empty-cell">—</span>}</td>
                  <td>{o.discount_codes ?? <span className="empty-cell">—</span>}</td>
                  <td className="num">{money(o.order_total, o.currency)}</td>
                  <td><span className={`pill d-${o.delivery_state}`}>{deliveryLabel(o.delivery_state)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && data && data.discounted.length === 0 && <div className="state"><p>No discounted orders this month.</p></div>}

          <h3 className="report-h">Day by day</h3>
          <table className="sheet report-table">
            <thead>
              <tr>
                <th>Date</th><th className="num">Orders</th><th className="num">Delivered</th><th className="num">Returned</th>
                <th className="num">Cancelled</th><th className="num">Order value</th><th className="num">Discount</th>
              </tr>
            </thead>
            <tbody>
              {data?.days.map((d) => (
                <tr key={d.day}>
                  <td>{new Date(`${d.day}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })}</td>
                  <td className="num">{d.orders}</td><td className="num">{d.delivered}</td><td className="num">{d.returned}</td>
                  <td className="num">{d.cancelled}</td><td className="num">{fm(d.order_value)}</td><td className="num">{fm(d.discount_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
