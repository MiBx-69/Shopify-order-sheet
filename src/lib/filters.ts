import { DELIVERY_IDS, DISCOUNT_IDS, STATUS_IDS } from "./status";

export type Filters = {
  terms: string[];
  type: "all" | "draft" | "custom" | "cancelled";
  status: string | null;
  discount: "any" | "custom" | "real" | "none" | null;
  state: string | null;
  size: string | null;
  from: string | null;
  to: string | null;
};

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
const validDate = (v: string | null) => (v && !Number.isNaN(Date.parse(v)) ? v : null);

export function parseFilters(sp: URLSearchParams): Filters {
  const terms = (sp.get("q") || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 8)
    .map(escapeLike);
  const rawType = sp.get("filter");
  const type = rawType === "draft" || rawType === "custom" || rawType === "cancelled" ? rawType : "all";
  const rawStatus = sp.get("status");
  const rawDiscount = sp.get("discount");
  const rawState = sp.get("state");
  return {
    terms,
    type,
    status: rawStatus && STATUS_IDS.includes(rawStatus) ? rawStatus : null,
    discount: rawDiscount && DISCOUNT_IDS.includes(rawDiscount) ? (rawDiscount as Filters["discount"]) : null,
    state: rawState && DELIVERY_IDS.includes(rawState) ? rawState : null,
    size: sp.get("size") || null,
    from: validDate(sp.get("from")),
    to: validDate(sp.get("to")),
  };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Applies the shared filters to a query on the sheet_rows view. */
export function applyFilters(query: any, f: Filters): any {
  // Every word must appear somewhere: order id, product, size, customer, status or note.
  for (const t of f.terms) query = query.ilike("search_all", `%${t}%`);
  if (f.type === "draft") query = query.eq("from_draft_order", true);
  if (f.type === "custom") query = query.eq("is_custom_item", true);
  if (f.type === "cancelled") query = query.not("cancelled_at", "is", null);
  if (f.status) query = query.eq("status", f.status);
  if (f.state) query = query.eq("delivery_state", f.state);
  if (f.discount === "any") query = query.neq("discount_kind", "none");
  if (f.discount === "none") query = query.eq("discount_kind", "none");
  if (f.discount === "custom") query = query.in("discount_kind", ["custom", "both"]);
  if (f.discount === "real") query = query.in("discount_kind", ["real", "both"]);
  if (f.size) query = query.eq("size", f.size);
  if (f.from) query = query.gte("ordered_at", f.from);
  if (f.to) query = query.lte("ordered_at", f.to);
  return query;
}

export const SORTABLE = new Set([
  "ordered_at",
  "order_number",
  "product_name",
  "size",
  "quantity",
  "customer_name",
  "status",
  "delivery_state",
  "order_total",
  "discount_total",
]);

export function applySort(query: any, sortParam: string | null, dirParam: string | null): any {
  const key = sortParam && SORTABLE.has(sortParam) ? sortParam : "order_number";
  query = query.order(key, { ascending: dirParam === "asc", nullsFirst: false });
  if (key !== "order_number") query = query.order("order_number", { ascending: false });
  return query.order("line_index", { ascending: true }).order("shopify_line_id", { ascending: true });
}
/* eslint-enable @typescript-eslint/no-explicit-any */
