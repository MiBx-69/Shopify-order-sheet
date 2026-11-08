"use client";

import { useMemo, useState } from "react";
import { compareSizes } from "@/lib/sizes";
import { csvLine } from "@/lib/csv";

export type SummaryRow = { product_name: string; size: string; qty: number };

export default function SummaryPivot({ rows, loading }: { rows: SummaryRow[]; loading: boolean }) {
  const [by, setBy] = useState<"name" | "total">("name");

  const { sizes, products, grand, colTotals } = useMemo(() => {
    const sizeSet = new Set<string>();
    const map = new Map<string, { cells: Record<string, number>; total: number }>();
    const col: Record<string, number> = {};
    let grand = 0;
    for (const r of rows) {
      sizeSet.add(r.size);
      const p = map.get(r.product_name) ?? { cells: {}, total: 0 };
      p.cells[r.size] = (p.cells[r.size] ?? 0) + r.qty;
      p.total += r.qty;
      map.set(r.product_name, p);
      col[r.size] = (col[r.size] ?? 0) + r.qty;
      grand += r.qty;
    }
    const products = [...map.entries()].map(([name, v]) => ({ name, ...v }));
    products.sort((a, b) => (by === "total" ? b.total - a.total : a.name.localeCompare(b.name)));
    return { sizes: [...sizeSet].sort(compareSizes), products, grand, colTotals: col };
  }, [rows, by]);

  const exportCsv = () => {
    const lines = [csvLine(["Product", ...sizes, "Total"])];
    for (const p of products) lines.push(csvLine([p.name, ...sizes.map((s) => p.cells[s] ?? ""), p.total]));
    lines.push(csvLine(["Total", ...sizes.map((s) => colTotals[s] ?? ""), grand]));
    const blob = new Blob(["\uFEFF" + lines.join("")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `product-size-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="sheet-wrap" aria-busy={loading}>
      <div className="pivot-bar">
        <div className="pivot-stats">
          <span className="pivot-stat-item">
            Total Pieces: <span className="pivot-stat-badge">{grand.toLocaleString()}</span>
          </span>
          <span className="pivot-stat-item">
            Products: <span className="pivot-stat-badge">{products.length.toLocaleString()}</span>
          </span>
        </div>

        <button className="btn small export" onClick={exportCsv} disabled={!rows.length}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <polyline points="7 10 12 15 17 10" />
            <line x1="12" y1="15" x2="12" y2="3" />
          </svg>
          Export summary CSV
        </button>
      </div>

      {rows.length > 0 && (
        <table className={loading ? "sheet pivot dim" : "sheet pivot"}>
          <thead>
            <tr>
              <th className="gutter" aria-label="Row index">#</th>
              <th className="col-product">
                <button onClick={() => setBy("name")}>
                  Product name <span className="arrow">{by === "name" ? "▲" : ""}</span>
                </button>
              </th>
              {sizes.map((s) => (
                <th key={s} className="col-cell">
                  <span className="th-static">{s}</span>
                </th>
              ))}
              <th className="col-cell total">
                <button onClick={() => setBy("total")}>
                  Total <span className="arrow">{by === "total" ? "▼" : ""}</span>
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {products.map((p, i) => (
              <tr key={p.name}>
                <td className="gutter">{i + 1}</td>
                <td className="col-product">{p.name}</td>
                {sizes.map((s) => (
                  <td key={s} className="col-cell">
                    {p.cells[s] ? <strong>{p.cells[s]}</strong> : "—"}
                  </td>
                ))}
                <td className="col-cell total">{p.total}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="gutter" />
              <td className="col-product">Grand Total</td>
              {sizes.map((s) => (
                <td key={s} className="col-cell">
                  {colTotals[s] ?? "—"}
                </td>
              ))}
              <td className="col-cell total">{grand}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {!loading && rows.length === 0 && (
        <div className="state">
          <p>No products to summarize with current filters.</p>
          <p className="hint">Note: Cancelled orders are automatically excluded from the product summary.</p>
        </div>
      )}
    </div>
  );
}
