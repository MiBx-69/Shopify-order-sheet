import { createClient, SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/** Server-side only. Uses the service key and bypasses RLS. Never import in client components. */
export function supabaseAdmin(): SupabaseClient {
  if (!client) {
    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    // Accepts the new "secret" key (sb_secret_...) or the legacy service_role key.
    const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_KEY;
    if (!url) throw new Error("Missing environment variable: NEXT_PUBLIC_SUPABASE_URL");
    if (!key) throw new Error("Missing environment variable: SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_KEY)");
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}
