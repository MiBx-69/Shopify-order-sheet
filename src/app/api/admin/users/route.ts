import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { requireRole, Role } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ROLES: Role[] = ["admin", "staff", "viewer"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function findAuthUserId(email: string): Promise<string | null> {
  const sb = supabaseAdmin();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const hit = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 1000) break;
  }
  return null;
}

export async function GET() {
  const auth = await requireRole("admin");
  if (!auth.ok) return auth.response;
  const { data, error } = await supabaseAdmin().from("sheet_users").select("*").order("created_at");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ users: data ?? [], meId: auth.user.id });
}

/** POST { email, full_name, role, password }  Creates a login, or grants an existing account access. */
export async function POST(req: NextRequest) {
  const auth = await requireRole("admin");
  if (!auth.ok) return auth.response;

  const b = (await req.json().catch(() => ({}))) as Record<string, string>;
  const email = (b.email || "").trim().toLowerCase();
  const role = b.role as Role;
  if (!EMAIL.test(email)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  if (!ROLES.includes(role)) return NextResponse.json({ error: "Choose a role." }, { status: 400 });

  const sb = supabaseAdmin();
  let userId: string | null = null;
  let created = false;

  if ((b.password || "").length >= 10) {
    const { data, error } = await sb.auth.admin.createUser({
      email,
      password: b.password,
      email_confirm: true,
      user_metadata: { full_name: b.full_name || "" },
    });
    if (error && !/already|registered|exists/i.test(error.message)) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (data?.user) {
      userId = data.user.id;
      created = true;
    }
  }
  if (!userId) {
    userId = await findAuthUserId(email);
    if (!userId) {
      return NextResponse.json(
        { error: "New people need a password of at least 10 characters." },
        { status: 400 }
      );
    }
  }

  const { error } = await sb
    .from("sheet_users")
    .upsert({ id: userId, email, full_name: b.full_name || null, role, active: true }, { onConflict: "id" });
  if (error) {
    if (created) await sb.auth.admin.deleteUser(userId);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    message: created
      ? "Login created."
      : "This email already had an account. Access granted, password unchanged.",
  });
}

/** PATCH { id, role?, active?, password? } */
export async function PATCH(req: NextRequest) {
  const auth = await requireRole("admin");
  if (!auth.ok) return auth.response;

  const b = (await req.json().catch(() => ({}))) as {
    id?: string;
    role?: Role;
    active?: boolean;
    password?: string;
  };
  if (!b.id) return NextResponse.json({ error: "Missing user." }, { status: 400 });
  if (b.id === auth.user.id && (b.role !== undefined || b.active !== undefined)) {
    return NextResponse.json({ error: "You cannot change your own role or access." }, { status: 400 });
  }

  const sb = supabaseAdmin();
  const patch: Record<string, unknown> = {};
  if (b.role !== undefined) {
    if (!ROLES.includes(b.role)) return NextResponse.json({ error: "Unknown role." }, { status: 400 });
    patch.role = b.role;
  }
  if (b.active !== undefined) patch.active = Boolean(b.active);
  if (Object.keys(patch).length) {
    const { error } = await sb.from("sheet_users").update(patch).eq("id", b.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (b.password !== undefined) {
    if (b.password.length < 10) {
      return NextResponse.json({ error: "Passwords need at least 10 characters." }, { status: 400 });
    }
    const { error } = await sb.auth.admin.updateUserById(b.id, { password: b.password });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
