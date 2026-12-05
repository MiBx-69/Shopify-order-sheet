import { NextRequest, NextResponse } from "next/server";
import { shopifyGraphQL } from "@/lib/shopify";
import { WEBHOOK_CREATE } from "@/lib/queries";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Orders keep the sheet current; refunds and fulfillment events keep Delivered / Returned current.
const TOPICS = [
  "ORDERS_CREATE",
  "ORDERS_UPDATED",
  "ORDERS_EDITED",
  "ORDERS_CANCELLED",
  "ORDERS_PAID",
  "ORDERS_FULFILLED",
  "ORDERS_PARTIALLY_FULFILLED",
  "ORDERS_DELETE",
  "REFUNDS_CREATE",
  "FULFILLMENTS_CREATE",
  "FULFILLMENTS_UPDATE",
  "FULFILLMENT_EVENTS_CREATE",
];

const GET_WEBHOOKS = `
  query GetWebhooks {
    webhookSubscriptions(first: 100) {
      edges {
        node {
          id
          topic
          endpoint {
            ... on WebhookHttpEndpoint {
              callbackUrl
            }
          }
        }
      }
    }
  }
`;

const WEBHOOK_DELETE = `
  mutation WebhookDelete($id: ID!) {
    webhookSubscriptionDelete(id: $id) {
      deletedWebhookSubscriptionId
      userErrors {
        field
        message
      }
    }
  }
`;

type WebhookNode = {
  id: string;
  topic: string;
  endpoint: { callbackUrl?: string };
};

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

  try {
    // 1. Fetch existing app webhooks to prevent duplicate or conflicting registrations
    const existingData = await shopifyGraphQL<{
      webhookSubscriptions: { edges: { node: WebhookNode }[] };
    }>(GET_WEBHOOKS);

    const existingList = existingData?.webhookSubscriptions?.edges?.map((e) => e.node) ?? [];

    for (const topic of TOPICS) {
      const match = existingList.find((w) => w.topic === topic);

      // If already registered to the exact same URL, it is already active
      if (match && match.endpoint?.callbackUrl === url) {
        results.push({
          topic,
          active: true,
          webhookSubscription: { id: match.id, topic },
          userErrors: [],
        });
        continue;
      }

      // If registered to an old/different URL, delete the old one first
      if (match) {
        try {
          await shopifyGraphQL(WEBHOOK_DELETE, { id: match.id });
        } catch {
          /* ignore delete error and continue to create */
        }
      }

      // Create subscription for the new URL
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
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
