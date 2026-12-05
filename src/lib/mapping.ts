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

type Money = { shopMoney: { amount: string } } | null;

export type GqlDiscountApplication = {
  __typename: string;
  value?: { __typename?: string; amount?: string; percentage?: number } | null;
  code?: string;
  title?: string;
  description?: string | null;
};

export type GqlOrder = {
  id: string;
  name: string;
  createdAt: string;
  cancelledAt: string | null;
  sourceName: string | null;
  customer: { displayName: string } | null;
  displayFinancialStatus?: string | null;
  displayFulfillmentStatus?: string | null;
  returnStatus?: string | null;
  currencyCode?: string | null;
  subtotalPriceSet?: Money;
  totalPriceSet?: Money;
  totalDiscountsSet?: Money;
  totalRefundedSet?: Money;
  discountCodes?: string[];
  discountApplications?: { nodes: GqlDiscountApplication[] };
  fulfillments?: { status: string | null; displayStatus: string | null; deliveredAt: string | null }[];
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

export type OrderInfoRow = {
  order_id: string;
  order_name: string;
  ordered_at: string;
  cancelled_at: string | null;
  financial_status: string | null;
  fulfillment_status: string | null;
  shopify_delivery: "none" | "in_transit" | "delivered";
  return_status: string | null;
  currency: string | null;
  subtotal: number;
  order_total: number;
  refund_total: number;
  discount_total: number;
  custom_discount_amount: number;
  real_discount_amount: number;
  discount_kind: "none" | "custom" | "real" | "both";
  discount_reason: string | null;
  discount_codes: string | null;
  updated_at: string;
};

const money = (m: Money | undefined) => {
  const n = Number(m?.shopMoney?.amount ?? 0);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const unique = (list: (string | null | undefined)[]) =>
  [...new Set(list.map((x) => (x ?? "").trim()).filter(Boolean))];

const IN_TRANSIT = new Set(["IN_TRANSIT", "OUT_FOR_DELIVERY", "ATTEMPTED_DELIVERY", "READY_FOR_PICKUP", "CONFIRMED"]);

/**
 * Custom discount  = ManualDiscountApplication (staff typed it on a draft order / order edit). Shown yellow.
 * Real discount    = discount code, automatic discount or script. Shown red.
 * Reason           = the text the staff wrote on a manual discount (description, else title).
 */
export function mapOrderInfo(order: GqlOrder): OrderInfoRow {
  const apps = order.discountApplications?.nodes ?? [];
  const manual = apps.filter((a) => a.__typename === "ManualDiscountApplication");
  const real = apps.filter((a) => a.__typename !== "ManualDiscountApplication");

  const discountTotal = money(order.totalDiscountsSet);
  const subtotal = money(order.subtotalPriceSet);
  const beforeDiscount = subtotal + discountTotal;

  // Amount of the manual part: fixed amounts are exact, percentages are worked out from the
  // subtotal before discount. If both kinds exist the code/automatic part is the remainder.
  let customAmount = 0;
  for (const a of manual) {
    if (a.value?.amount !== undefined) customAmount += Number(a.value.amount) || 0;
    else if (typeof a.value?.percentage === "number") customAmount += (beforeDiscount * a.value.percentage) / 100;
  }
  customAmount = Math.min(Math.round(customAmount * 100) / 100, discountTotal);

  let kind: OrderInfoRow["discount_kind"] = "none";
  if (manual.length && real.length) kind = "both";
  else if (manual.length) kind = "custom";
  else if (real.length || (order.discountCodes ?? []).length) kind = "real";
  else if (discountTotal > 0) kind = "custom"; // money off with no named application: treated as manual

  if (kind === "custom" && !manual.length) customAmount = discountTotal;
  const realAmount = kind === "none" ? 0 : Math.max(0, Math.round((discountTotal - customAmount) * 100) / 100);

  const reasons = unique(manual.map((a) => a.description || a.title));
  const codes = unique([
    ...(order.discountCodes ?? []),
    ...real.map((a) => a.code ?? a.title),
  ]);

  const fulfillments = order.fulfillments ?? [];
  let delivery: OrderInfoRow["shopify_delivery"] = "none";
  if (fulfillments.some((f) => f.displayStatus === "DELIVERED" || f.deliveredAt)) delivery = "delivered";
  else if (fulfillments.some((f) => f.displayStatus && IN_TRANSIT.has(f.displayStatus))) delivery = "in_transit";

  return {
    order_id: order.id,
    order_name: order.name,
    ordered_at: order.createdAt,
    cancelled_at: order.cancelledAt,
    financial_status: order.displayFinancialStatus ?? null,
    fulfillment_status: order.displayFulfillmentStatus ?? null,
    shopify_delivery: delivery,
    return_status: order.returnStatus ?? null,
    currency: order.currencyCode ?? null,
    subtotal,
    order_total: money(order.totalPriceSet),
    refund_total: money(order.totalRefundedSet),
    discount_total: discountTotal,
    custom_discount_amount: kind === "none" ? 0 : customAmount,
    real_discount_amount: realAmount,
    discount_kind: kind,
    discount_reason: reasons.length ? reasons.join(" · ").slice(0, 500) : null,
    discount_codes: codes.length ? codes.join(", ").slice(0, 300) : null,
    updated_at: new Date().toISOString(),
  };
}
