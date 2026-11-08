"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";

type U = { id: string; email: string; full_name: string | null; role: "admin" | "staff" | "viewer"; active: boolean };
type HookResult = { topic: string; error?: string; userErrors?: { message: string }[]; webhookSubscription?: { id: string } | null };

const ROLE_LABEL = { admin: "Admin", staff: "Staff", viewer: "View only" } as const;

export default function AdminApp() {
  const [users, setUsers] = useState<U[]>([]);
  const [meId, setMeId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [form, setForm] = useState({ email: "", full_name: "", role: "staff", password: "" });
  const [pwFor, setPwFor] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [hooks, setHooks] = useState<HookResult[] | null>(null);
  const [hooksBusy, setHooksBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/users");
    const d = await r.json();
    if (!r.ok) return setErr(d.error || "Could not load users.");
    setUsers(d.users);
    setMeId(d.meId);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const call = async (method: string, body: unknown) => {
    setErr("");
    setMsg("");
    const r = await fetch("/api/admin/users", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!r.ok) {
      setErr(d.error || "Something went wrong.");
      return false;
    }
    if (d.message) setMsg(d.message);
    await load();
    return true;
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (await call("POST", form)) setForm({ email: "", full_name: "", role: "staff", password: "" });
  };

  const registerHooks = async () => {
    setHooksBusy(true);
    const r = await fetch("/api/admin/register-webhooks", { method: "POST" });
    const d = await r.json();
    setHooks(r.ok ? d.results : [{ topic: "Request", error: d.error }]);
    setHooksBusy(false);
  };

  return (
    <main className="shell admin">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-group">
            <div className="brand-icon">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <h1>Team & System Settings</h1>
          </div>
        </div>

        <Link className="btn small secondary" href="/">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Back to Sheet
        </Link>
      </header>

      {err && <p className="form-error" role="alert">{err}</p>}
      {msg && <p className="form-ok" role="status">{msg}</p>}

      {/* People Section */}
      <section className="panel">
        <h2>Team Members</h2>
        <div className="sheet-wrap flat">
          <table className="sheet users">
            <thead>
              <tr>
                <th className="col-customer"><span className="th-static">Name</span></th>
                <th className="col-product"><span className="th-static">Email</span></th>
                <th className="col-status"><span className="th-static">Role</span></th>
                <th className="col-status"><span className="th-static">Access Status</span></th>
                <th className="col-note"><span className="th-static">Password</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.active ? "" : "inactive"}>
                  <td className="col-customer">
                    <strong>{u.full_name || "—"}</strong>
                  </td>
                  <td className="col-product">{u.email}</td>
                  <td className="col-status">
                    <select
                      className="pill s-packed"
                      value={u.role}
                      disabled={u.id === meId}
                      aria-label={`Role for ${u.email}`}
                      onChange={(e) => call("PATCH", { id: u.id, role: e.target.value })}
                    >
                      {Object.entries(ROLE_LABEL).map(([id, label]) => (
                        <option key={id} value={id}>{label}</option>
                      ))}
                    </select>
                  </td>
                  <td className="col-status">
                    {u.id === meId ? (
                      <span className="role-tag admin">You (Current)</span>
                    ) : (
                      <button className="link" onClick={() => call("PATCH", { id: u.id, active: !u.active })}>
                        {u.active ? "Deactivate" : "Activate"}
                      </button>
                    )}
                  </td>
                  <td className="col-note">
                    {pwFor === u.id ? (
                      <span style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                        <input
                          type="password"
                          className="note-input"
                          style={{ width: "130px" }}
                          value={pw}
                          minLength={10}
                          placeholder="New password"
                          onChange={(e) => setPw(e.target.value)}
                        />
                        <button
                          className="btn small"
                          onClick={async () => {
                            if (await call("PATCH", { id: u.id, password: pw })) {
                              setPwFor(null);
                              setPw("");
                              setMsg("Password changed successfully.");
                            }
                          }}
                        >
                          Save
                        </button>
                      </span>
                    ) : (
                      <button className="link" onClick={() => (setPwFor(u.id), setPw(""))}>
                        Reset password
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add a person */}
      <section className="panel">
        <h2>Add Team Member</h2>
        <form className="add-form" onSubmit={create}>
          <label className="field" style={{ minWidth: "160px" }}>
            <span>Full Name</span>
            <input value={form.full_name} placeholder="e.g. Arif Hossain" onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </label>
          <label className="field" style={{ minWidth: "200px" }}>
            <span>Email</span>
            <input type="email" required placeholder="user@example.com" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="field">
            <span>Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.entries(ROLE_LABEL).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="field" style={{ minWidth: "180px" }}>
            <span>Password (10+ chars)</span>
            <input type="password" minLength={10} placeholder="Password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <button className="btn">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            Add Member
          </button>
        </form>
        <p className="hint">
          <strong>Permissions:</strong> Admin has full access. Staff can view, search, export, and edit status/notes. View only is read-only.
        </p>
      </section>

      {/* Shopify Webhooks */}
      <section className="panel">
        <h2>Shopify Live Updates (Webhooks)</h2>
        <p className="hint">
          Subscribes to store order events. Ensures new orders and edits sync to your database instantaneously.
        </p>
        <div style={{ marginTop: "14px" }}>
          <button className="btn small secondary" onClick={registerHooks} disabled={hooksBusy}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
            </svg>
            {hooksBusy ? "Checking Webhooks…" : "Check / Register Webhooks"}
          </button>
        </div>

        {hooks && (
          <ul className="hook-list">
            {hooks.map((h) => {
              const rawProblem = h.error || h.userErrors?.map((x) => x.message).join("; ");
              const isAlreadyRegistered = rawProblem && /already been taken/i.test(rawProblem);
              const problem = isAlreadyRegistered ? null : rawProblem;
              const label = isAlreadyRegistered ? "Active (already registered)" : "Registered & Active";

              return (
                <li key={h.topic} className={problem ? "bad" : "good"}>
                  <span>
                    <strong>{h.topic}</strong>
                  </span>
                  <span>{problem ? problem : `✓ ${label}`}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
