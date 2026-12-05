import { createServerClient } from "@supabase/ssr";
import { NextRequest, NextResponse } from "next/server";

// Refreshes the Supabase session cookie and keeps signed-out visitors on /login.
// Roles are checked inside each route (src/lib/auth.ts). Webhooks (HMAC verified) and /api/cron (bearer CRON_SECRET) are excluded.
export async function middleware(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return new NextResponse("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.", { status: 500 });
  }

  let res = NextResponse.next({ request: req });
  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = req.nextUrl.pathname;
  if (!user && path !== "/login") {
    if (path.startsWith("/api/")) {
      return NextResponse.json({ error: "Please sign in." }, { status: 401 });
    }
    const redirect = NextResponse.redirect(new URL("/login", req.url));
    res.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return res;
}

export const config = {
  matcher: ["/((?!api/webhooks|api/cron|_next/static|_next/image|favicon.ico).*)"],
};
