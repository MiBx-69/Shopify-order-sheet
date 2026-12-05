/** Money for display. Falls back to "1,234 BDT" if the currency code is unknown to the browser. */
export function money(value: number | string | null | undefined, currency?: string | null): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "";
  const opts = { minimumFractionDigits: 0, maximumFractionDigits: 2 };
  if (currency) {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency, ...opts }).format(n);
    } catch {
      return `${n.toLocaleString("en-US", opts)} ${currency}`;
    }
  }
  return n.toLocaleString("en-US", opts);
}

export const pct = (part: number, whole: number) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : "0%");

export function monthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
