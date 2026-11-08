import { NextResponse } from "next/server";
import { createSupabaseServer } from "./supabase/server";
import { supabaseAdmin } from "./supabase/admin";

export type Role = "admin" | "staff" | "viewer";

export type SheetUser = {
  id: string;
  email: string;
  full_name: string | null;
  role: Role;
  active: boolean;
};

const RANK: Record<Role, number> = { viewer: 1, staff: 2, admin: 3 };

/** The signed-in user, only if they also have an active row in sheet_users. */
export async function getCurrentUser(): Promise<SheetUser | null> {
  const sb = await createSupabaseServer();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) return null;

  const { data } = await supabaseAdmin().from("sheet_users").select("*").eq("id", user.id).maybeSingle();
  if (!data || !data.active) return null;
  return data as SheetUser;
}

export type AuthResult = { ok: true; user: SheetUser } | { ok: false; response: NextResponse };

/** Use at the top of every API route: `const auth = await requireRole("staff"); if (!auth.ok) return auth.response;` */
export async function requireRole(min: Role): Promise<AuthResult> {
  const user = await getCurrentUser();
  if (!user) {
    return { ok: false, response: NextResponse.json({ error: "Please sign in." }, { status: 401 }) };
  }
  if (RANK[user.role] < RANK[min]) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Your role cannot do this." }, { status: 403 }),
    };
  }
  return { ok: true, user };
}
