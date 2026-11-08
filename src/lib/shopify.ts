import { required } from "./env";

const API_VERSION = process.env.SHOPIFY_API_VERSION || "2026-04";

let cached: { token: string; expiresAt: number } | null = null;

export function shopDomain(): string {
  return required("SHOPIFY_STORE").replace(/^https?:\/\//, "").replace(/\/$/, "");
}

async function getToken(): Promise<string> {
  if (process.env.SHOPIFY_ADMIN_TOKEN) return process.env.SHOPIFY_ADMIN_TOKEN;
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const res = await fetch(`https://${shopDomain()}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: required("SHOPIFY_CLIENT_ID"),
      client_secret: required("SHOPIFY_CLIENT_SECRET"),
    }),
  });
  if (!res.ok) {
    throw new Error(`Shopify token request failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in?: number };
  cached = {
    token: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 86_399) * 1000,
  };
  return cached.token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal Admin GraphQL client with throttle-aware retries. */
export async function shopifyGraphQL<T>(
  query: string,
  variables: Record<string, unknown> = {},
  attempt = 0
): Promise<T> {
  const token = await getToken();
  const res = await fetch(`https://${shopDomain()}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });

  if ((res.status === 429 || res.status >= 500) && attempt < 5) {
    await sleep(1500 * (attempt + 1));
    return shopifyGraphQL<T>(query, variables, attempt + 1);
  }
  if (!res.ok) throw new Error(`Shopify GraphQL HTTP ${res.status}: ${await res.text()}`);

  const json = (await res.json()) as {
    data?: T;
    errors?: { message: string; extensions?: { code?: string } }[];
  };
  if (json.errors?.length) {
    const throttled = json.errors.some((e) => e.extensions?.code === "THROTTLED");
    if (throttled && attempt < 5) {
      await sleep(2000 * (attempt + 1));
      return shopifyGraphQL<T>(query, variables, attempt + 1);
    }
    throw new Error(`Shopify GraphQL error: ${json.errors.map((e) => e.message).join("; ")}`);
  }
  return json.data as T;
}
