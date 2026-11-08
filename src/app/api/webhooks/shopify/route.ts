import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { deleteOrder, fetchOrder, upsertOrder } from "@/lib/sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validHmac(raw: string, header: string | null): boolean {
  const secret = process.env.SHOPIFY_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const digest = crypto.createHmac("sha256", secret).update(raw, "utf8").digest("base64");
  const a = Buffer.from(digest);
  const b = Buffer.from(header);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!validHmac(raw, req.headers.get("x-shopify-hmac-sha256"))) {
    return new NextResponse("Invalid signature", { status: 401 });
  }

  const topic = req.headers.get("x-shopify-topic") || "";
  const payload = JSON.parse(raw) as { admin_graphql_api_id?: string; id?: number };
  const gid = payload.admin_graphql_api_id || (payload.id ? `gid://shopify/Order/${payload.id}` : null);
  if (!gid) return NextResponse.json({ ok: true, skipped: "no order id" });

  try {
    if (topic === "orders/delete") {
      await deleteOrder(gid);
    } else {
      // Webhook payloads are REST-shaped, so re-read the order through GraphQL.
      const order = await fetchOrder(gid);
      if (order) await upsertOrder(order);
    }
    return NextResponse.json({ ok: true, topic });
  } catch (e) {
    // 500 makes Shopify retry the delivery.
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
