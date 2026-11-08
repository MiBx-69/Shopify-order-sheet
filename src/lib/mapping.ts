export type GqlLineItem = {
  id: string;
  title: string;
  variantTitle: string | null;
  quantity: number;
  currentQuantity: number;
  custom?: boolean;
  variant: { id: string; selectedOptions: { name: string; value: string }[] } | null;
  customAttributes: { key: string; value: string | null }[];
};

export type GqlOrder = {
  id: string;
  name: string;
  createdAt: string;
  cancelledAt: string | null;
  sourceName: string | null;
  customer: { displayName: string } | null;
  lineItems: { pageInfo?: { hasNextPage: boolean }; nodes: GqlLineItem[] };
};

export type OrderLineRow = {
  shopify_line_id: string;
  order_id: string;
  order_name: string;
  order_number: number | null;
  line_index: number;
  product_name: string;
  variant_title: string | null;
  size: string | null;
  quantity: number;
  is_custom_item: boolean;
  from_draft_order: boolean;
  source_name: string | null;
  customer_name: string | null;
  ordered_at: string;
  cancelled_at: string | null;
  updated_at: string;
};

// "Shirt - L", "Cargo Pant (32)", "Hoodie / XL" -> trailing size token.
const TRAILING_SIZE =
  /(?:^|[\s\-–—/|(,:])(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|\d{2}(?:\.\d)?)\)?\s*$/i;
// "Size: L", "size - XL", "size M"
const LABELED_SIZE = /\bsize\s*[:\-]?\s*([A-Za-z0-9.]+)/i;

export function parseSizeFromTitle(title: string): string | null {
  const labeled = title.match(LABELED_SIZE);
  if (labeled) return labeled[1].toUpperCase();
  const trailing = title.match(TRAILING_SIZE);
  return trailing ? trailing[1].toUpperCase() : null;
}

export function deriveSize(li: GqlLineItem): string | null {
  const fromOption = li.variant?.selectedOptions.find((o) => /size/i.test(o.name))?.value;
  if (fromOption) return fromOption;

  const fromProps = li.customAttributes.find((a) => /size/i.test(a.key))?.value;
  if (fromProps) return fromProps;

  if (li.variantTitle && !/^default title$/i.test(li.variantTitle)) return li.variantTitle;

  return parseSizeFromTitle(li.title);
}

export function mapOrder(order: GqlOrder): OrderLineRow[] {
  const isDraft = order.sourceName === "shopify_draft_order";
  const digits = order.name.replace(/\D/g, "");
  const orderNumber = digits ? Number(digits) : null;
  const now = new Date().toISOString();
  const rows: OrderLineRow[] = [];

  order.lineItems.nodes.forEach((li, index) => {
    // Cancelled orders keep their original quantity so they stay readable.
    const qty = order.cancelledAt ? li.quantity : li.currentQuantity;
    if (qty <= 0) return; // removed via order edit or fully refunded

    rows.push({
      shopify_line_id: li.id,
      order_id: order.id,
      order_name: order.name,
      order_number: orderNumber,
      line_index: index,
      product_name: li.title,
      variant_title: li.variantTitle,
      size: deriveSize(li),
      quantity: qty,
      is_custom_item: Boolean(li.custom) || li.variant === null,
      from_draft_order: isDraft,
      source_name: order.sourceName,
      customer_name: order.customer?.displayName ?? null,
      ordered_at: order.createdAt,
      cancelled_at: order.cancelledAt,
      updated_at: now,
    });
  });
  return rows;
}
