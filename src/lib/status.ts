export const STATUSES = [
  { id: "new", label: "New" },
  { id: "packed", label: "Packed" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "returned", label: "Returned" },
  { id: "hold", label: "On hold" },
  { id: "issue", label: "Issue" },
] as const;

export type StatusId = (typeof STATUSES)[number]["id"];
export const STATUS_IDS: string[] = STATUSES.map((s) => s.id);
export const statusLabel = (id: string) => STATUSES.find((s) => s.id === id)?.label ?? id;

/** Final delivery state of an order (calculated in the order_summary view). */
export const DELIVERY_STATES = [
  { id: "pending", label: "Pending" },
  { id: "shipped", label: "Shipped" },
  { id: "delivered", label: "Delivered" },
  { id: "returned", label: "Returned" },
  { id: "cancelled", label: "Cancelled" },
] as const;
export const DELIVERY_IDS: string[] = DELIVERY_STATES.map((s) => s.id);
export const deliveryLabel = (id: string) => DELIVERY_STATES.find((s) => s.id === id)?.label ?? id;

export const DISCOUNT_FILTERS = [
  { id: "any", label: "Any discount" },
  { id: "custom", label: "Custom (yellow)" },
  { id: "real", label: "Code / automatic (red)" },
  { id: "none", label: "No discount" },
] as const;
export const DISCOUNT_IDS: string[] = DISCOUNT_FILTERS.map((d) => d.id);

export const discountLabel = (kind: string) =>
  kind === "custom" ? "Custom" : kind === "real" ? "Code / auto" : kind === "both" ? "Custom + code" : "";
