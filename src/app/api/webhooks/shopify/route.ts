import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { deleteOrder, fetchOrder, touchSyncState, upsertOrder } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function checkSecret(raw: string, header: string, secret: string): boolean {
  try {
    const digest = crypto.createHmac("sha256", secret.trim()).update(raw, "utf8").digest("base64");
    const a = Buffer.from(digest);
    const b = Buffer.from(header.trim());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function validHmac(raw: string, header: string | null): boolean {
  if (!header) return false;
  // Accepts the app's Client Secret (for API-registered webhooks)
  // or the Webhook Signing Secret from Shopify notifications settings
  const secrets = [
    process.env.SHOPIFY_CLIENT_SECRET,
    process.env.SHOPIFY_WEBHOOK_SECRET,
    process.env.SHOPIFY_ADMIN_TOKEN,
  ].filter(Boolean) as string[];

  if (!secrets.length) return false;
  return secrets.some((sec) => checkSecret(raw, header, sec));
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const hmac = req.headers.get("x-shopify-hmac-sha256");

  if (!validHmac(raw, hmac)) {
    console.error("Shopify webhook rejected: Invalid signature.");
    return new NextResponse("Invalid signature", { status: 401 });
  }

  const topic = req.headers.get("x-shopify-topic") || "";
  const payload = JSON.parse(raw) as { admin_graphql_api_id?: string; id?: number; order_id?: number | string };

  // orders/* payloads carry the order itself. refunds/*, fulfillments/* and fulfillment_events/*
  // carry the order id in order_id, so a refund or a "delivered" event refreshes its order too.
  const gid = topic.startsWith("orders/")
    ? payload.admin_graphql_api_id || (payload.id ? `gid://shopify/Order/${payload.id}` : null)
    : payload.order_id
      ? `gid://shopify/Order/${payload.order_id}`
      : null;
  if (!gid) return NextResponse.json({ ok: true, skipped: "no order id", topic });

  try {
    if (topic === "orders/delete") {
      await deleteOrder(gid);
    } else {
      // Webhook payloads are REST-shaped, so re-read the order through GraphQL.
      const order = await fetchOrder(gid);
      if (order) await upsertOrder(order);
    }
    await touchSyncState("last_webhook", topic);
    return NextResponse.json({ ok: true, topic });
  } catch (e) {
    // 500 makes Shopify retry the delivery.
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
