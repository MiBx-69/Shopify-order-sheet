---
name: auth-and-roles
description: Use when changing login, roles (admin, staff, view only), the Team page, middleware, or RLS policies.
---

# Auth and roles

- Login is Supabase Auth (email + password) through `@supabase/ssr` cookies. `src/middleware.ts` refreshes the session and redirects signed-out visitors to `/login`.
- Authorization lives in `src/lib/auth.ts`. A signed-in person only has access if they have an **active** row in `sheet_users`. Roles rank viewer < staff < admin.
- Every route handler starts with `const auth = await requireRole("viewer" | "staff" | "admin"); if (!auth.ok) return auth.response;`. Never skip it.
- Page components call `getCurrentUser()` and redirect. Do not trust role data sent from the browser.
- People are created from `/admin` (API: `/api/admin/users`). New logins need a 10+ character password. An email that already exists in Supabase Auth is granted access without changing its password.
- Admins cannot change their own role or access (prevents locking out the last admin).
- RLS: `order_lines`, `order_meta`, `sheet_users` have RLS on. Only `authenticated` users who pass `sheet_is_active_user()` can select (needed for realtime). The anon role must have no access. Views use `security_invoker = true` and are revoked from anon.
- `sheet_users` has no trigger on `auth.users` on purpose: the same Supabase project may hold other apps' users, and they must not get access automatically.
