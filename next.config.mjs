/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lets you paste the names the Supabase dashboard shows (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
  // as well as the NEXT_PUBLIC_ names. These two values are public by design.
  env: {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_PUBLISHABLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      "",
  },
};
export default nextConfig;
