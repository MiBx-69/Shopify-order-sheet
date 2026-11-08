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
          <h1>Team and setup</h1>
        </div>
        <Link className="btn small linkbtn" href="/">
          Back to sheet
        </Link>
      </header>

      {err && <p className="form-error" role="alert">{err}</p>}
      {msg && <p className="form-ok" role="status">{msg}</p>}

      <section className="panel">
        <h2>People</h2>
        <div className="sheet-wrap flat">
          <table className="sheet users">
            <thead>
              <tr>
                <th className="col-customer"><span className="th-static">Name</span></th>
                <th className="col-product"><span className="th-static">Email</span></th>
                <th className="col-status"><span className="th-static">Role</span></th>
                <th className="col-status"><span className="th-static">Access</span></th>
                <th className="col-note"><span className="th-static">Password</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.active ? "" : "inactive"}>
                  <td className="col-customer">{u.full_name || "—"}</td>
                  <td className="col-product">{u.email}</td>
                  <td className="col-status">
                    <select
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
                      <span className="muted">You</span>
                    ) : (
                      <button className="link" onClick={() => call("PATCH", { id: u.id, active: !u.active })}>
                        {u.active ? "Turn off" : "Turn on"}
                      </button>
                    )}
                  </td>
                  <td className="col-note">
                    {pwFor === u.id ? (
                      <span className="inline-form">
                        <input type="password" value={pw} minLength={10} placeholder="New password" onChange={(e) => setPw(e.target.value)} />
                        <button
                          className="btn small"
                          onClick={async () => {
                            if (await call("PATCH", { id: u.id, password: pw })) {
                              setPwFor(null);
                              setPw("");
                              setMsg("Password changed.");
                            }
                          }}
                        >
                          Save
                        </button>
                      </span>
                    ) : (
                      <button className="link" onClick={() => (setPwFor(u.id), setPw(""))}>
                        Set new password
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>Add a person</h2>
        <form className="add-form" onSubmit={create}>
          <label className="field"><span>Name</span>
            <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          </label>
          <label className="field"><span>Email</span>
            <input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="field"><span>Role</span>
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              {Object.entries(ROLE_LABEL).map(([id, label]) => (
                <option key={id} value={id}>{label}</option>
              ))}
            </select>
          </label>
          <label className="field"><span>Password (10+ characters)</span>
            <input type="password" minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          <button className="btn">Add person</button>
        </form>
        <p className="hint">
          Admin can do everything. Staff can change status and notes. View only can search, filter and export.
          If the email already has a Supabase account, leave the password empty to give that account access.
        </p>
      </section>

      <section className="panel">
        <h2>Shopify live updates</h2>
        <p className="hint">Registers the order webhooks for this site. Run it once after deploying, and again if you change the site address.</p>
        <button className="btn" onClick={registerHooks} disabled={hooksBusy}>
          {hooksBusy ? "Registering…" : "Register Shopify webhooks"}
        </button>
        {hooks && (
          <ul className="hook-list">
            {hooks.map((h) => {
              const rawProblem = h.error || h.userErrors?.map((x) => x.message).join("; ");
              const isAlreadyRegistered = rawProblem && /already been taken/i.test(rawProblem);
              const problem = isAlreadyRegistered ? null : rawProblem;
              const label = isAlreadyRegistered ? "active (already registered)" : "registered";
              return (
                <li key={h.topic} className={problem ? "bad" : "good"}>
                  <strong>{h.topic}</strong> {problem ? problem : label}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
