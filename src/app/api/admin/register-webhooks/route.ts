import { NextRequest, NextResponse } from "next/server";
import { shopifyGraphQL } from "@/lib/shopify";
import { WEBHOOK_CREATE } from "@/lib/queries";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOPICS = ["ORDERS_CREATE", "ORDERS_UPDATED", "ORDERS_EDITED", "ORDERS_CANCELLED", "ORDERS_DELETE"];

/** POST (admin only). Registers the order webhooks that point at /api/webhooks/shopify. */
export async function POST(req: NextRequest) {
  const auth = await requireRole("admin");
  if (!auth.ok) return auth.response;

  let base = (process.env.APP_URL || req.nextUrl.origin).trim().replace(/\/$/, "");
  if (!/^https?:\/\//i.test(base)) {
    base = `https://${base}`;
  }
  const url = `${base}/api/webhooks/shopify`;
  const results: unknown[] = [];

  for (const topic of TOPICS) {
    try {
      const data = await shopifyGraphQL<{
        webhookSubscriptionCreate: {
          webhookSubscription: { id: string; topic: string } | null;
          userErrors: { field: string[]; message: string }[];
        };
      }>(WEBHOOK_CREATE, { topic, url });
      results.push({ topic, ...data.webhookSubscriptionCreate });
    } catch (e) {
      results.push({ topic, error: (e as Error).message });
    }
  }
  return NextResponse.json({ callbackUrl: url, results });
}
