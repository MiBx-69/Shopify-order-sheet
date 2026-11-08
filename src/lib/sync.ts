import { supabaseAdmin } from "./supabase/admin";
import { shopifyGraphQL } from "./shopify";
import { ORDERS_PAGE, ORDER_BY_ID } from "./queries";
import { GqlOrder, mapOrder } from "./mapping";

/** Replace all lines of one order (handles edits, removed items, cancellations). */
export async function upsertOrder(order: GqlOrder): Promise<number> {
  const sb = supabaseAdmin();
  const rows = mapOrder(order);
  const ids = rows.map((r) => r.shopify_line_id);

  // Drop lines that no longer exist on this order.
  let del = sb.from("order_lines").delete().eq("order_id", order.id);
  if (ids.length) del = del.not("shopify_line_id", "in", `(${ids.map((i) => `"${i}"`).join(",")})`);
  const { error: delErr } = await del;
  if (delErr) throw new Error(`Supabase delete failed: ${delErr.message}`);

  if (rows.length) {
    const { error } = await sb.from("order_lines").upsert(rows, { onConflict: "shopify_line_id" });
    if (error) throw new Error(`Supabase upsert failed: ${error.message}`);
  }
  return rows.length;
}

export async function deleteOrder(orderGid: string) {
  const { error } = await supabaseAdmin().from("order_lines").delete().eq("order_id", orderGid);
  if (error) throw new Error(`Supabase delete failed: ${error.message}`);
}

export async function fetchOrder(orderGid: string): Promise<GqlOrder | null> {
  const data = await shopifyGraphQL<{ order: GqlOrder | null }>(ORDER_BY_ID, { id: orderGid });
  return data.order;
}

export type PageResult = { orders: number; lines: number; nextCursor: string | null; done: boolean };

/** Sync one page of orders (newest first). `search` is a Shopify order search query. */
export async function syncPage(cursor: string | null, search?: string): Promise<PageResult> {
  const data = await shopifyGraphQL<{
    orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: GqlOrder[] };
  }>(ORDERS_PAGE, { cursor, query: search || null });

  let lines = 0;
  for (const node of data.orders.nodes) {
    // Orders with many line items are re-fetched with a bigger line window.
    const order = node.lineItems.pageInfo?.hasNextPage ? (await fetchOrder(node.id)) ?? node : node;
    lines += await upsertOrder(order);
  }
  const { hasNextPage, endCursor } = data.orders.pageInfo;
  return {
    orders: data.orders.nodes.length,
    lines,
    nextCursor: hasNextPage ? endCursor : null,
    done: !hasNextPage,
  };
}
