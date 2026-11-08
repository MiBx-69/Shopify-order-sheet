"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import Logo from "./Logo";

export default function LoginForm({ denied }: { denied: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(
    denied ? "This account does not have access to the order sheet. Please sign in with an authorized account or contact your administrator." : ""
  );
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { error } = await createSupabaseBrowser().auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setError("Email or password is incorrect.");
      setBusy(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="login">
      <form className="login-card" onSubmit={submit}>
        <div style={{ marginBottom: "8px" }}>
          <Logo size={44} showText subtitle="Sign in to access your store orders" />
        </div>

        <label className="field wide">
          <span>Email Address</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            autoComplete="username"
            required
            autoFocus
          />
        </label>

        <label className="field wide">
          <span>Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••••••"
            autoComplete="current-password"
            required
          />
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button className="btn full" disabled={busy}>
          {busy ? "Signing in…" : "Sign In"}
        </button>
      </form>
    </main>
  );
}
