export const STATUSES = [
  { id: "new", label: "New" },
  { id: "packed", label: "Packed" },
  { id: "shipped", label: "Shipped" },
  { id: "hold", label: "On hold" },
  { id: "issue", label: "Issue" },
] as const;

export type StatusId = (typeof STATUSES)[number]["id"];
export const STATUS_IDS: string[] = STATUSES.map((s) => s.id);
export const statusLabel = (id: string) => STATUSES.find((s) => s.id === id)?.label ?? id;
