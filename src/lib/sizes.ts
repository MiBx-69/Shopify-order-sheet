const ORDER = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "2XL", "3XL", "4XL", "5XL", "6XL"];
export const NO_SIZE = "—";

/** Sorts sizes the way a person expects: XS, S, M, L, XL, 2XL, then numbers, then the rest. */
export function compareSizes(a: string, b: string): number {
  if (a === NO_SIZE) return b === NO_SIZE ? 0 : 1;
  if (b === NO_SIZE) return -1;
  const ia = ORDER.indexOf(a.toUpperCase());
  const ib = ORDER.indexOf(b.toUpperCase());
  if (ia >= 0 && ib >= 0) return ia - ib;
  if (ia >= 0) return -1;
  if (ib >= 0) return 1;
  const na = parseFloat(a);
  const nb = parseFloat(b);
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return a.localeCompare(b, undefined, { numeric: true });
}
