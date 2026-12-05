"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import { DELIVERY_STATES, DISCOUNT_FILTERS, STATUSES, deliveryLabel, discountLabel, statusLabel } from "@/lib/status";
import { money, timeAgo } from "@/lib/format";
import SummaryPivot, { SummaryRow } from "./SummaryPivot";
import ReportView from "./ReportView";
import Logo from "./Logo";

type Role = "admin" | "staff" | "viewer";

type Row = {
  shopify_line_id: string;
  order_id: string;
  order_name: string;
  product_name: string | null;
  size: string | null;
  quantity: number;
  is_custom_item: boolean;
  from_draft_order: boolean;
  customer_name: string | null;
  ordered_at: string | null;
  cancelled_at: string | null;
  status: string;
  note: string | null;
  status_by: string | null;
  status_at: string | null;
  discount_kind: "none" | "custom" | "real" | "both";
  discount_total: number;
  discount_reason: string | null;
  discount_codes: string | null;
  order_total: number;
  currency: string | null;
  delivery_state: string;
};

type SortKey =
  | "order_number" | "product_name" | "size" | "quantity" | "customer_name" | "ordered_at"
  | "status" | "delivery_state" | "order_total" | "discount_total";
type Live = "connecting" | "live" | "offline";

const PAGE_SIZE = 100;

const FILTERS = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft orders" },
  { id: "custom", label: "Custom items" },
  { id: "cancelled", label: "Cancelled" },
] as const;

const COLUMNS: { key: SortKey | null; label: string; cls: string }[] = [
  { key: "order_number", label: "Order ID", cls: "col-order" },
  { key: "product_name", label: "Product name", cls: "col-product" },
  { key: "size", label: "Size", cls: "col-size" },
  { key: "quantity", label: "Qty", cls: "col-qty" },
  { key: "customer_name", label: "Customer", cls: "col-customer" },
  { key: "ordered_at", label: "Date", cls: "col-date" },
  { key: "status", label: "Status", cls: "col-status" },
  { key: "delivery_state", label: "Delivery", cls: "col-delivery" },
  { key: "order_total", label: "Total", cls: "col-total" },
  { key: "discount_total", label: "Discount", cls: "col-discount" },
  { key: null, label: "Note", cls: "col-note" },
  { key: null, label: "Type", cls: "col-tags" },
];

function formatDate(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function Highlight({ text, terms }: { text: string | null; terms: string[] }) {
  if (!text) return <span className="empty-cell" />;
  if (!terms.length) return <>{text}</>;
  const pattern = new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return (
    <>
      {text.split(pattern).map((part, i) =>
        i % 2 === 1 ? <mark key={i}>{part}</mark> : <Fragment key={i}>{part}</Fragment>
      )}
    </>
  );
}

export default function SheetApp({ user }: { user: { name: string; email: string; role: Role } }) {
  const router = useRouter();
  const canEdit = user.role === "admin" || user.role === "staff";
  const isAdmin = user.role === "admin";

  const [view, setView] = useState<"orders" | "summary" | "report">("orders");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [status, setStatus] = useState("");
  const [size, setSize] = useState("");
  const [discount, setDiscount] = useState("");
  const [state, setState] = useState("");
  const [health, setHealth] = useState<{ lastWebhook: { value: string; updated_at: string } | null } | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sort, setSort] = useState<SortKey>("order_number");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<SummaryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [sizes, setSizes] = useState<{ size: string; lines: number }[]>([]);
  const [syncMsg, setSyncMsg] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [live, setLive] = useState<Live>("connecting");
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ orderId: string; value: string } | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const silentRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelEdit = useRef(false);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2600);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(q);
      setPage(1);
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  // "/" jumps to search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "SELECT" && tag !== "TEXTAREA") {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const buildParams = useCallback(
    (extra: Record<string, string> = {}) => {
      const params = new URLSearchParams({ q: debouncedQ, filter, sort, dir, ...extra });
      if (status) params.set("status", status);
      if (size) params.set("size", size);
      if (discount) params.set("discount", discount);
      if (state) params.set("state", state);
      if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
      if (to) params.set("to", new Date(`${to}T23:59:59.999`).toISOString());
      return params;
    },
    [debouncedQ, filter, sort, dir, status, size, discount, state, from, to]
  );

  useEffect(() => {
    const load = () =>
      fetch("/api/health")
        .then((r) => r.json())
        .then((d) => !d.error && setHealth(d))
        .catch(() => {});
    load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [reloadKey]);

  useEffect(() => {
    fetch("/api/sizes")
      .then((r) => r.json())
      .then((d) => setSizes(d.sizes ?? []))
      .catch(() => {});
  }, [reloadKey]);

  // Orders table
  useEffect(() => {
    if (view !== "orders") return;
    const ctrl = new AbortController();
    const params = buildParams({ page: String(page), pageSize: String(PAGE_SIZE) });
    if (!silentRef.current) setLoading(true);
    silentRef.current = false;
    fetch(`/api/lines?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setRows(d.rows);
        setTotal(d.total);
        setError("");
        setLoading(false);
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setError(e.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [view, buildParams, page, reloadKey]);

  // Product x size summary
  useEffect(() => {
    if (view !== "summary") return;
    const ctrl = new AbortController();
    if (!silentRef.current) setLoading(true);
    silentRef.current = false;
    fetch(`/api/summary?${buildParams()}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((d) => {
        if (d.error) throw new Error(d.error);
        setSummary(d.rows);
        setError("");
        setLoading(false);
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setError(e.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [view, buildParams, reloadKey]);

  // Realtime: new and changed orders appear without a refresh.
  useEffect(() => {
    const sb = createSupabaseBrowser();
    const newRows = new Set<string>();
    const newOrders = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    const flush = () => {
      timer = null;
      silentRef.current = true;
      setReloadKey((k) => k + 1);
      if (newRows.size) {
        const ids = new Set(newRows);
        setFresh((prev) => new Set([...prev, ...ids]));
        setTimeout(() => setFresh((prev) => new Set([...prev].filter((x) => !ids.has(x)))), 6000);
        const names = [...newOrders];
        notify(names.length <= 3 ? `New: ${names.join(", ")}` : `${names.length} new orders`);
        newRows.clear();
        newOrders.clear();
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(flush, 800);
    };

    const channel = sb.channel("sheet-live");
    (async () => {
      const { data } = await sb.auth.getSession();
      if (cancelled) return;
      sb.realtime.setAuth(data.session?.access_token ?? null);
      channel
        .on("postgres_changes", { event: "*", schema: "public", table: "order_lines" }, (p) => {
          if (p.eventType === "INSERT") {
            const row = p.new as { shopify_line_id: string; order_name: string };
            newRows.add(row.shopify_line_id);
            newOrders.add(row.order_name);
          }
          schedule();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "order_meta" }, schedule)
        .on("postgres_changes", { event: "*", schema: "public", table: "order_info" }, schedule)
        .subscribe((s) => {
          setLive(s === "SUBSCRIBED" ? "live" : "offline");
        });
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      sb.removeChannel(channel);
    };
  }, [notify]);

  const toggleSort = (key: SortKey) => {
    if (sort === key) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(key);
      setDir(key === "product_name" || key === "customer_name" || key === "status" ? "asc" : "desc");
    }
    setPage(1);
  };

  const copy = useCallback(
    (value: string | null) => {
      if (!value) return;
      navigator.clipboard?.writeText(value).then(() => notify(`Copied: ${value}`));
    },
    [notify]
  );

  const saveMeta = async (orderId: string, patch: { status?: string; note?: string }) => {
    const before = rows;
    const local: Partial<Row> = { status_by: user.name, status_at: new Date().toISOString() };
    if (patch.status !== undefined) local.status = patch.status;
    if (patch.note !== undefined) local.note = patch.note.trim() || null;
    setRows((rs) => rs.map((r) => (r.order_id === orderId ? { ...r, ...local } : r)));
    try {
      const res = await fetch("/api/meta", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_ids: [orderId], ...patch }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Save failed");
    } catch (e) {
      setRows(before);
      notify(`Could not save: ${(e as Error).message}`);
    }
  };

  const commitNote = (row: Row) => {
    if (cancelEdit.current) {
      cancelEdit.current = false;
      return;
    }
    if (editing && editing.value.trim() !== (row.note ?? "")) saveMeta(row.order_id, { note: editing.value });
    setEditing(null);
  };

  const runSync = async () => {
    setSyncing(true);
    let cursor: string | null = null;
    let orders = 0;
    try {
      for (;;) {
        setSyncMsg(`Syncing… ${orders} orders`);
        const r: Response = await fetch("/api/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cursor }),
        });
        const d: { error?: string; orders: number; cursor: string | null; done: boolean } = await r.json();
        if (d.error) throw new Error(d.error);
        orders += d.orders;
        cursor = d.cursor;
        if (d.done) break;
      }
      setSyncMsg(`Synced ${orders} orders`);
      setReloadKey((k) => k + 1);
    } catch (e) {
      setSyncMsg(`Sync failed: ${(e as Error).message}`);
    } finally {
      setSyncing(false);
    }
  };

  const signOut = async () => {
    await createSupabaseBrowser().auth.signOut();
    router.replace("/login");
    router.refresh();
  };

  const clearAll = () => {
    setQ("");
    setFilter("all");
    setStatus("");
    setSize("");
    setDiscount("");
    setState("");
    setFrom("");
    setTo("");
    setPage(1);
  };

  const terms = debouncedQ.toLowerCase().split(/\s+/).filter(Boolean);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = Boolean(q || size || status || discount || state || from || to || filter !== "all");
  const firstRow = (page - 1) * PAGE_SIZE;
  const exportHref = (format: "csv" | "xlsx") => `/api/export?${buildParams({ format })}`;

  const userInitials = (user.name || user.email)
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <main className="shell">
      {/* ── Topbar ── */}
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-group">
            <Logo size={32} showText subtitle="Order Sheet" />
          </div>

          <div className="tabs" role="tablist" aria-label="View">
            <button
              role="tab"
              aria-selected={view === "orders"}
              className={view === "orders" ? "tab on" : "tab"}
              onClick={() => setView("orders")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <line x1="3" y1="6" x2="3.01" y2="6" />
                <line x1="3" y1="12" x2="3.01" y2="12" />
                <line x1="3" y1="18" x2="3.01" y2="18" />
              </svg>
              Orders
            </button>
            <button
              role="tab"
              aria-selected={view === "summary"}
              className={view === "summary" ? "tab on" : "tab"}
              onClick={() => setView("summary")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
              </svg>
              Product summary
            </button>
            <button
              role="tab"
              aria-selected={view === "report"}
              className={view === "report" ? "tab on" : "tab"}
              onClick={() => setView("report")}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="20" x2="18" y2="10" />
                <line x1="12" y1="20" x2="12" y2="4" />
                <line x1="6" y1="20" x2="6" y2="14" />
              </svg>
              Monthly report
            </button>
          </div>
        </div>

        <div className="sync">
          {syncMsg && <span className="sync-msg">{syncMsg}</span>}
          {isAdmin && (
            <>
              <button className="btn small secondary" onClick={runSync} disabled={syncing} title="Fetch new and edited orders from Shopify">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ animation: syncing ? "spin 1s linear infinite" : "none" }}>
                  <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                </svg>
                {syncing ? "Syncing…" : "Sync from Shopify"}
              </button>
              <Link className="btn small secondary" href="/admin" title="Manage team and settings">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
                Team
              </Link>
            </>
          )}

          <div className="user-badge" title={user.email}>
            <span className="user-avatar">{userInitials}</span>
            <span>{user.name}</span>
            <span className={`role-tag ${user.role}`}>{user.role}</span>
          </div>

          <button className="btn small secondary" onClick={signOut} title="Sign out of account">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            Sign out
          </button>
        </div>
      </header>

      {/* ── Toolbar & Filters ── */}
      <section className={view === "report" ? "controls hidden" : "controls"} aria-label="Search and filters">
        <div className="search">
          <svg className="search-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search order ID, product name, size, customer or note..."
            autoComplete="off"
            spellCheck={false}
          />
          <span className="search-kbd">/</span>
        </div>

        <div className="segmented" role="group" aria-label="Order type">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              className={filter === f.id ? "seg on" : "seg"}
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                setPage(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="filter-group">
          <label className="field">
            <span>Status</span>
            <select value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))}>
              <option value="">Any</option>
              {STATUSES.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Size</span>
            <select value={size} onChange={(e) => (setSize(e.target.value), setPage(1))}>
              <option value="">Any</option>
              {sizes.map((s) => (
                <option key={s.size} value={s.size}>
                  {s.size} ({s.lines})
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Delivery</span>
            <select value={state} onChange={(e) => (setState(e.target.value), setPage(1))}>
              <option value="">Any</option>
              {DELIVERY_STATES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Discount</span>
            <select value={discount} onChange={(e) => (setDiscount(e.target.value), setPage(1))}>
              <option value="">Any</option>
              {DISCOUNT_FILTERS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>From</span>
            <input type="date" value={from} onChange={(e) => (setFrom(e.target.value), setPage(1))} />
          </label>

          <label className="field">
            <span>To</span>
            <input type="date" value={to} onChange={(e) => (setTo(e.target.value), setPage(1))} />
          </label>
        </div>

        <div className="controls-actions">
          {hasFilters && (
            <button className="link" onClick={clearAll} title="Reset all search and filters">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
              Clear filters
            </button>
          )}

          {view === "orders" && (
            <details className="export-menu">
              <summary className="btn small export" title="Export the currently filtered rows">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                Export
              </summary>
              <div className="export-pop">
                <a href={exportHref("xlsx")} download>Excel (.xlsx) <small>with yellow / red discounts</small></a>
                <a href={exportHref("csv")} download>CSV <small>plain text</small></a>
              </div>
            </details>
          )}
        </div>
      </section>

      {/* ── Main View Content ── */}
      {view === "report" ? (
        <ReportView reloadKey={reloadKey} />
      ) : view === "summary" ? (
        <>
          <SummaryPivot rows={summary} loading={loading} />
          {error && (
            <div className="state error">
              <p>Could not load summary: {error}</p>
            </div>
          )}
        </>
      ) : (
        <div className="sheet-wrap" aria-busy={loading}>
          <table className="sheet">
            <thead>
              <tr>
                <th className="gutter" aria-label="Row index">#</th>
                {COLUMNS.map((c) => (
                  <th
                    key={c.label}
                    className={c.cls}
                    aria-sort={c.key && sort === c.key ? (dir === "asc" ? "ascending" : "descending") : "none"}
                  >
                    {c.key ? (
                      <button onClick={() => toggleSort(c.key as SortKey)}>
                        {c.label}
                        <span className="arrow">{sort === c.key ? (dir === "asc" ? "▲" : "▼") : ""}</span>
                      </button>
                    ) : (
                      <span className="th-static">{c.label}</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className={loading ? "dim" : ""}>
              {rows.map((r, i) => {
                const sameOrder = i > 0 && rows[i - 1].order_id === r.order_id;
                const isEditing = editing?.orderId === r.order_id && !sameOrder;

                return (
                  <tr
                    key={r.shopify_line_id}
                    className={`${sameOrder ? "" : "group-start"}${fresh.has(r.shopify_line_id) ? " fresh" : ""}${
                      r.discount_kind === "custom" ? " disc-row-custom" : r.discount_kind !== "none" ? " disc-row-real" : ""
                    }`}
                  >
                    <td className="gutter">{firstRow + i + 1}</td>

                    {/* Order ID */}
                    <td
                      className={sameOrder ? "col-order repeat" : "col-order"}
                      onClick={() => copy(r.order_name)}
                      title="Click to copy order ID"
                    >
                      <Highlight text={r.order_name} terms={terms} />
                    </td>

                    {/* Product Name (Full width & readable) */}
                    <td
                      className="col-product"
                      onClick={() => copy(r.product_name)}
                      title={r.product_name || undefined}
                    >
                      <Highlight text={r.product_name} terms={terms} />
                    </td>

                    {/* Size */}
                    <td className="col-size">
                      {r.size ? <span><Highlight text={r.size} terms={terms} /></span> : "—"}
                    </td>

                    {/* Quantity */}
                    <td className="col-qty">{r.quantity}</td>

                    {/* Customer */}
                    <td className="col-customer" title={r.customer_name || undefined}>
                      <Highlight text={r.customer_name} terms={terms} />
                    </td>

                    {/* Date */}
                    <td className="col-date">{formatDate(r.ordered_at)}</td>

                    {/* Status */}
                    <td className="col-status">
                      {sameOrder ? null : canEdit ? (
                        <select
                          className={`pill s-${r.status}`}
                          value={r.status}
                          aria-label={`Status for ${r.order_name}`}
                          title={r.status_by ? `${statusLabel(r.status)} · ${r.status_by}` : undefined}
                          onChange={(e) => saveMeta(r.order_id, { status: e.target.value })}
                        >
                          {STATUSES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className={`pill s-${r.status}`}>{statusLabel(r.status)}</span>
                      )}
                    </td>

                    {/* Delivery */}
                    <td className="col-delivery">
                      {sameOrder ? null : <span className={`pill d-${r.delivery_state}`}>{deliveryLabel(r.delivery_state)}</span>}
                    </td>

                    {/* Order total */}
                    <td className="col-total">{sameOrder ? null : money(r.order_total, r.currency)}</td>

                    {/* Discount: yellow = custom (typed by staff), red = code / automatic */}
                    <td className="col-discount">
                      {sameOrder || r.discount_kind === "none" ? null : (
                        <div className={`disc ${r.discount_kind}`} title={r.discount_reason ?? r.discount_codes ?? undefined}>
                          <span className="disc-top">
                            <strong>{money(r.discount_total, r.currency)}</strong>
                            <span className={`disc-chip ${r.discount_kind}`}>{discountLabel(r.discount_kind)}</span>
                          </span>
                          {r.discount_reason ? (
                            <em className="disc-reason">{r.discount_reason}</em>
                          ) : r.discount_codes ? (
                            <span className="disc-code">{r.discount_codes}</span>
                          ) : null}
                        </div>
                      )}
                    </td>

                    {/* Note */}
                    <td
                      className={`col-note${canEdit && !sameOrder ? " editable" : ""}`}
                      title={r.note ?? undefined}
                      onClick={() => {
                        if (canEdit && !sameOrder && !isEditing) {
                          setEditing({ orderId: r.order_id, value: r.note ?? "" });
                        }
                      }}
                    >
                      {sameOrder ? null : isEditing ? (
                        <input
                          className="note-input"
                          autoFocus
                          value={editing.value}
                          onChange={(e) => setEditing({ orderId: r.order_id, value: e.target.value })}
                          onBlur={() => commitNote(r)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitNote(r);
                            if (e.key === "Escape") {
                              cancelEdit.current = true;
                              setEditing(null);
                            }
                          }}
                        />
                      ) : r.note ? (
                        <span>{r.note}</span>
                      ) : canEdit ? (
                        <span className="note-placeholder">+ Add note</span>
                      ) : null}
                    </td>

                    {/* Type Tags */}
                    <td className="col-tags">
                      {r.from_draft_order && <span className="tag draft">Draft</span>}
                      {r.is_custom_item && <span className="tag custom">Custom</span>}
                      {r.cancelled_at && <span className="tag cancelled">Cancelled</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {!loading && !error && rows.length === 0 && (
            <div className="state">
              <p>{hasFilters ? "No orders match the selected filters." : "No orders found in the sheet yet."}</p>
              {hasFilters ? (
                <button className="btn small secondary" onClick={clearAll}>
                  Clear all filters
                </button>
              ) : isAdmin ? (
                <button className="btn small" onClick={runSync} disabled={syncing}>
                  Sync from Shopify
                </button>
              ) : (
                <p className="hint">An admin can run the first sync from the header button.</p>
              )}
            </div>
          )}

          {error && (
            <div className="state error">
              <p>Could not load rows: {error}</p>
              <p className="hint">Check the Supabase keys in your environment and that supabase/schema.sql has been run.</p>
            </div>
          )}
        </div>
      )}

      {/* ── Statusbar ── */}
      <footer className="statusbar">
        <div className="status-left">
          <span className={`live live-${live}`} title="Supabase Realtime WebSocket Connection">
            <i /> {live === "live" ? "Live updates active" : live === "connecting" ? "Connecting..." : "Offline"}
          </span>
          {health?.lastWebhook && (
            <span title={`Last Shopify event: ${health.lastWebhook.value}`}>Shopify: {timeAgo(health.lastWebhook.updated_at)}</span>
          )}
          {view === "orders" ? (
            <span>
              <strong>{total.toLocaleString()}</strong> {total === 1 ? "line item" : "line items"}
              {loading ? " · Loading..." : ""}
            </span>
          ) : view === "summary" ? (
            <span>Cancelled orders are automatically excluded</span>
          ) : (
            <span>Monthly report · times in Asia/Dhaka</span>
          )}
        </div>

        {view === "orders" && (
          <div className="pager">
            <button className="btn small secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 18 9 12 15 6" />
              </svg>
              Previous
            </button>
            <span>
              Page {page} of {pages}
            </span>
            <button className="btn small secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>
              Next
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        )}
      </footer>

      {toast && (
        <div className="toast" role="status">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          {toast}
        </div>
      )}
    </main>
  );
}
